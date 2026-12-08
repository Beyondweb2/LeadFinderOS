import { isPlausibleUkMobile } from './smsStatus.ts';
import { companyTypeOf, isCompanyTypeTarget } from './companyType.ts';
import type { CompaniesHouseCheckRow } from './companiesHouse.ts';
import type { SiteRiskFinding, StoredSiteRisk } from './siteRisk.ts';
import { wpMajorBehind, wpReleaseYear } from './siteCheckReport.ts';

/* ══ SECURE SITES OUTREACH (2026-12-07, feat/secure-sites-pipeline) — security-pain outreach that needs no AI audit ══
   Team-only view helpers: the Outreach filters (WordPress yes/no, UK mobile 07 yes/no, Ltd / LLP only) and the plain-English
   findings list. ⛔ View filters only: nothing here sends, queues or skips a lead. Facts come from the stored site risk
   (siteRisk.ts) and the stored Companies House check (companyType.ts); a lead we could not read is "unknown", never a guess. */

export type YesNoFilter = 'all' | 'yes' | 'no';
export const YES_NO_VALUES: readonly YesNoFilter[] = ['all', 'yes', 'no'];
export const isYesNoFilter = (v: unknown): v is YesNoFilter => v === 'all' || v === 'yes' || v === 'no';

/** Is the lead's site WordPress? 'unknown' when the site was never risk-checked, or could not be read (nothing to say). */
export function wordPressState(risk: StoredSiteRisk | null | undefined): 'yes' | 'no' | 'unknown' {
  const f = risk?.site_risk_findings;
  if (!risk?.site_risk || !f) return 'unknown';
  return f.wordpress ? 'yes' : 'no';
}
/** "Yes" keeps only WordPress sites, "No" only sites we read that are not WordPress. An unchecked site is in neither. */
export function wordPressMatches(risk: StoredSiteRisk | null | undefined, f: YesNoFilter): boolean {
  if (f === 'all') return true;
  const s = wordPressState(risk);
  return s === (f === 'yes' ? 'yes' : 'no');
}

/** UK mobile (07…): the same plausibility test the cold-WhatsApp guard and the SMS button use. */
export function ukMobileMatches(phone: string | null | undefined, f: YesNoFilter): boolean {
  if (f === 'all') return true;
  return isPlausibleUkMobile(phone) === (f === 'yes');
}

/** Strong, active Ltd / PLC / LLP from the STORED Companies House check (never a fresh lookup). Unchecked = not kept. */
export function isLtdOrLlpLead(lead: { id?: string | null; address?: string | null; place_id?: string | null }, rows: ReadonlyMap<string, CompaniesHouseCheckRow>): boolean {
  const pid = lead.place_id ?? null;
  if (!pid) return false;
  return companyTypeOf(isCompanyTypeTarget({ id: pid, address: lead.address ?? null }), rows.get(pid) ?? null, false).isLtdOrLlp;
}

/* ── the plain-English findings, for the lead panel and the Outreach hover ── */
export interface PlainFinding { level: 'high' | 'medium'; text: string; label: string }
const RANK = { high: 1, medium: 0 } as const;

/** Every high / medium finding as the one plain line it already carries, high first; plugin findings fold into one line. Low ones are
 *  only counted. Nothing is invented: a line exists only for a stored finding. */
export function plainFindings(risk: StoredSiteRisk | null | undefined): { lines: PlainFinding[]; minor: number } {
  const all: SiteRiskFinding[] = risk?.site_risk_findings?.findings ?? [];
  const keep = all.filter((f): f is SiteRiskFinding & { level: 'high' | 'medium' } => f.level === 'high' || f.level === 'medium');
  const lines: PlainFinding[] = keep.filter((f) => f.kind !== 'plugin').map((f) => ({ level: f.level, text: f.text, label: findingLabel(f) }));
  const plugins = keep.filter((f) => f.kind === 'plugin');
  if (plugins.length) lines.push({ level: plugins.some((p) => p.level === 'high') ? 'high' : 'medium', text: plugins.length === 1 ? 'One add-on (plugin) is out of date.' : `${plugins.length} add-ons (plugins) are out of date.`, label: 'Out-of-date plugins' });
  lines.sort((a, b) => RANK[b.level] - RANK[a.level]);
  return { lines, minor: all.length - keep.length };
}

/* ── SECURITY FINDING (2026-12-07, feat/security-finding-filter) — a REAL security problem, not an SEO / content note ──
   Yes ONLY for: no HTTPS ('no-https'), a certificate error, hidden spam / redirect script (signs of a hack), a Google Web Risk flag, or
   WordPress that is CLEARLY out of date by the SAME rule the check page and report use (siteCheckReport.wpMajorBehind: a full major version
   behind AND the branch released 3+ years before the check). Fixed 2026-12-07 after Paul's spot-check: the first version trusted the stored
   level, which calls 6.8.13 beside 7.1.5 "high" (a whole major number behind, though 6.8 is from 2025 and still patched), so SEO-only sites
   showed Yes. NOT counted: slow, missing headers, outdated plugins, http-without-redirect, a WordPress gap that rule does not say, and
   "site down" (its own filter, siteDownState). A lead we never checked is 'unknown' (in neither Yes nor No). View only. */
export type SecurityKind = 'wordpress' | 'https' | 'certificate' | 'hidden_spam' | 'redirect_script' | 'google_warning';
/* WHAT A VISITOR ACTUALLY SEES (2026-12-07, fix/site-risk-accuracy): "Not secure" = plain http, no HTTPS on the server; "Security warning page" = the browser's
   full-page warning for a broken / expired / wrong-name certificate; "Error page" = the site answers with a 5xx or a 403 (not a security finding). */
export const SECURITY_KIND_LABELS: Record<SecurityKind, string> = {
  wordpress: 'Out-of-date WordPress', https: 'Not secure', certificate: 'Security warning page', hidden_spam: 'Spam / hacked content',
  redirect_script: 'Spam / hacked content', google_warning: 'Google warning',
};
/** The visitor-facing label of one stored finding (any kind). Old stored rows (before the labels) read the same: they carry the same ids. */
export function findingLabel(f: SiteRiskFinding): string {
  if (f.id === 'certificate-www') return 'Security warning on one address only';
  if (f.kind === 'down') return f.id === 'error-page' || /error page|server error/i.test(f.text) ? 'Error page' : 'Site down';
  if (f.id === 'http-no-redirect') return 'No redirect to HTTPS';
  if (f.kind === 'https') return SECURITY_KIND_LABELS.https;
  if (f.kind === 'certificate') return SECURITY_KIND_LABELS.certificate;
  if (f.kind === 'hidden_spam' || f.kind === 'redirect_script') return 'Spam / hacked content';
  if (f.kind === 'google_warning') return 'Google warning';
  if (f.kind === 'wordpress') return 'Out-of-date WordPress';
  if (f.kind === 'plugin') return 'Out-of-date plugin';
  if (f.kind === 'slow') return 'Slow';
  if (f.kind === 'headers') return 'Missing security headers';
  return f.kind;
}
/** The three things a visitor can meet, from the stored findings: "Not secure", "Security warning page", "Error page" (in that order, none repeated). */
export function visitorLabels(risk: StoredSiteRisk | null | undefined): string[] {
  const want = ['Not secure', 'Security warning page', 'Error page'];
  const have = new Set((risk?.site_risk_findings?.findings ?? []).map(findingLabel));
  return want.filter((w) => have.has(w));
}
/** `checkedAt` = when the check ran (site_risk_at); the WordPress rule counts years from it. */
export function isSecurityFinding(f: SiteRiskFinding, checkedAt: string = new Date().toISOString(), wpVersion?: string | null): boolean {
  switch (f.kind) {
    case 'wordpress': {
      const v = /WordPress\s+([0-9]+(?:\.[0-9]+)*)/i.exec(f.text)?.[1] ?? wpVersion ?? null;
      const latest = /current version is ([0-9]+(?:\.[0-9]+)*)/i.exec(f.text)?.[1] ?? null;
      return !!v && !!latest && wpMajorBehind(v, latest, checkedAt);
    }
    case 'https': return f.id === 'no-https';
    case 'certificate': return f.id !== 'certificate-www'; /* one address warns, the other works: a weaker finding of its own, not a Yes */
    case 'hidden_spam': case 'redirect_script': case 'google_warning': return true;
    default: return false;
  }
}
/** Stored findings split into the real security ones and everything else (SEO / content / speed / hygiene / site down). */
export function splitFindings(risk: StoredSiteRisk | null | undefined): { security: SiteRiskFinding[]; other: SiteRiskFinding[] } {
  const all: SiteRiskFinding[] = risk?.site_risk_findings?.findings ?? [];
  const at = risk?.site_risk_at ?? new Date().toISOString();
  const wpv = risk?.site_risk_findings?.wordpress?.version ?? null;
  const isSec = (f: SiteRiskFinding) => isSecurityFinding(f, at, wpv);
  return { security: all.filter(isSec), other: all.filter((f) => !isSec(f)) };
}
/** A lead whose check could not be completed (the page crashes the worker): its stored findings are not trusted. */
export const couldntCheck = (risk: StoredSiteRisk | null | undefined): boolean => !!risk?.site_risk_findings?.couldntCheck;
export function securityFindingState(risk: StoredSiteRisk | null | undefined): 'yes' | 'no' | 'unknown' {
  if (!risk?.site_risk || !risk.site_risk_findings || couldntCheck(risk)) return 'unknown';
  return splitFindings(risk).security.length ? 'yes' : 'no';
}
export function securityFindingMatches(risk: StoredSiteRisk | null | undefined, f: YesNoFilter): boolean {
  if (f === 'all') return true;
  return securityFindingState(risk) === f;
}
/** Short labels of the security problems found (de-duplicated), for the panel's one-line summary. */
export function securityLabels(risk: StoredSiteRisk | null | undefined): string[] {
  return [...new Set(splitFindings(risk).security.map((f) => SECURITY_KIND_LABELS[f.kind as SecurityKind]).filter(Boolean))];
}
/* ── WORDPRESS RISK (2026-12-08, feat/wordpress-risk-tier) — the honest second tier ──
   The site runs WordPress AND (at least one out-of-date plugin OR core a whole major version behind the current one), but it is NOT a
   Security finding (that always wins). Never: non-WordPress, "couldn't check", a site that did not answer, an unchecked site. Facts only
   from the stored findings. View only: sends nothing. */
export function wordPressRisk(risk: StoredSiteRisk | null | undefined): { reason: string } | null {
  if (!risk?.site_risk || !risk.site_risk_findings || couldntCheck(risk)) return null;
  if (!risk.site_risk_findings.wordpress) return null;
  if (securityFindingState(risk) !== 'no') return null; /* a Security finding wins: that lead is in the red tier */
  if (siteDownState(risk) === 'yes') return null; /* did not answer / error page: never in either tier */
  const all: SiteRiskFinding[] = risk.site_risk_findings.findings ?? [];
  const plugins = all.filter((f) => f.kind === 'plugin');
  const reasons: string[] = [];
  const core = all.find((f) => f.kind === 'wordpress');
  if (core) {
    const v = /WordPress\s+([0-9]+(?:\.[0-9]+)*)/i.exec(core.text)?.[1] ?? risk.site_risk_findings.wordpress.version ?? null;
    const latest = /current version is ([0-9]+(?:\.[0-9]+)*)/i.exec(core.text)?.[1] ?? null;
    const maj = (x: string | null) => (x ? Number(/^(\d+)/.exec(x)?.[1]) : NaN);
    if (v && latest && maj(v) < maj(latest)) reasons.push(`WordPress ${v.split('.').slice(0, 2).join('.')}, current ${latest.split('.').slice(0, 2).join('.')}`);
  }
  if (plugins.length) reasons.push(plugins.length === 1 ? '1 plugin out of date' : `${plugins.length} plugins out of date`);
  return reasons.length ? { reason: reasons.join('; ') } : null;
}
/** THE OUTREACH BADGE (2026-12-08): red ONLY when Security finding = Yes, worded as what a visitor sees ("Not secure", "Warning page",
 *  "Old WordPress (2021)"); everything else is a grey "Minor notes". Display only: same stored data, same Security finding rule as the
 *  "Ready to message" view. A check that couldn't finish returns null (the caller keeps the old pill for it). */
export function riskBadgeView(risk: StoredSiteRisk | null | undefined): { tone: 'red' | 'amber' | 'grey'; label: string; reason?: string } | null {
  if (!risk?.site_risk || !risk.site_risk_findings || couldntCheck(risk)) return null;
  const sec = splitFindings(risk).security;
  if (!sec.length) {
    const wp = wordPressRisk(risk);
    if (wp) return { tone: 'amber', label: 'WordPress risk', reason: wp.reason };
  }
  if (!sec.length) return { tone: 'grey', label: (risk.site_risk_findings.findings ?? []).length ? 'Minor notes' : 'No notes' };
  const words = (f: SiteRiskFinding): string => {
    if (f.kind === 'certificate') return 'Warning page';
    if (f.kind === 'wordpress') {
      const v = /WordPress\s+([0-9]+(?:\.[0-9]+)*)/i.exec(f.text)?.[1] ?? risk.site_risk_findings?.wordpress?.version ?? null;
      const y = v ? wpReleaseYear(v) : null;
      return y ? `Old WordPress (${y})` : 'Old WordPress';
    }
    return SECURITY_KIND_LABELS[f.kind as SecurityKind] ?? findingLabel(f);
  };
  const labels = [...new Set(sec.map(words))];
  return { tone: 'red', label: labels.length > 1 ? `${labels[0]} +${labels.length - 1}` : labels[0] };
}
/** ⛔ security_finding_reengage {{2}} SUGGESTION (2026-12-08): the lead's most serious REAL security finding in plain words, as a clause that
 *  follows "…noticed" (e.g. "your website shows visitors a "Not secure" warning"). Only a finding that counts as Security finding Yes
 *  (splitFindings().security); '' when there is none (unchecked, "couldn't check", or only SEO / speed notes). Never says "hacked".
 *  The sender sees it pre-filled in the Inbox and can edit it before sending; the server cleans whatever is sent (cleanNeededItem). */
export function securityFindingSentence(risk: StoredSiteRisk | null | undefined): string {
  if (!risk?.site_risk || !risk.site_risk_findings || couldntCheck(risk)) return '';
  const kinds = new Set(splitFindings(risk).security.map((f) => f.kind));
  if (kinds.has('google_warning')) return 'Google is showing a safety warning for your website';
  if (kinds.has('hidden_spam') || kinds.has('redirect_script')) return 'your website has spam content or a redirect script hidden in it';
  if (kinds.has('certificate')) return 'your website shows visitors a security warning page';
  if (kinds.has('https')) return 'your website shows visitors a "Not secure" warning';
  if (kinds.has('wordpress')) return 'your website runs a very old version of WordPress';
  return '';
}
/** SITE DOWN is its own filter: the site did not answer / showed a server error when checked (can be a passing blip, so never inside Security finding). */
export function siteDownState(risk: StoredSiteRisk | null | undefined): 'yes' | 'no' | 'unknown' {
  if (!risk?.site_risk || !risk.site_risk_findings || couldntCheck(risk)) return 'unknown';
  return (risk.site_risk_findings.findings ?? []).some((f) => f.kind === 'down') ? 'yes' : 'no';
}
export function siteDownMatches(risk: StoredSiteRisk | null | undefined, f: YesNoFilter): boolean {
  if (f === 'all') return true;
  return siteDownState(risk) === f;
}
