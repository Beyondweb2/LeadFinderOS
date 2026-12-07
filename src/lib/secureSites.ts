import { isPlausibleUkMobile } from './smsStatus.ts';
import { companyTypeOf, isCompanyTypeTarget } from './companyType.ts';
import type { CompaniesHouseCheckRow } from './companiesHouse.ts';
import type { SiteRiskFinding, StoredSiteRisk } from './siteRisk.ts';
import { wpMajorBehind } from './siteCheckReport.ts';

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
export interface PlainFinding { level: 'high' | 'medium'; text: string }
const RANK = { high: 1, medium: 0 } as const;

/** Every high / medium finding as the one plain line it already carries, high first; plugin findings fold into one line. Low ones are
 *  only counted. Nothing is invented: a line exists only for a stored finding. */
export function plainFindings(risk: StoredSiteRisk | null | undefined): { lines: PlainFinding[]; minor: number } {
  const all: SiteRiskFinding[] = risk?.site_risk_findings?.findings ?? [];
  const keep = all.filter((f): f is SiteRiskFinding & { level: 'high' | 'medium' } => f.level === 'high' || f.level === 'medium');
  const lines: PlainFinding[] = keep.filter((f) => f.kind !== 'plugin').map((f) => ({ level: f.level, text: f.text }));
  const plugins = keep.filter((f) => f.kind === 'plugin');
  if (plugins.length) lines.push({ level: plugins.some((p) => p.level === 'high') ? 'high' : 'medium', text: plugins.length === 1 ? 'One add-on (plugin) is out of date.' : `${plugins.length} add-ons (plugins) are out of date.` });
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
export const SECURITY_KIND_LABELS: Record<SecurityKind, string> = {
  wordpress: 'Out-of-date WordPress', https: 'No HTTPS', certificate: 'Certificate error', hidden_spam: 'Spam / hacked content',
  redirect_script: 'Spam / hacked content', google_warning: 'Google warning',
};
/** `checkedAt` = when the check ran (site_risk_at); the WordPress rule counts years from it. */
export function isSecurityFinding(f: SiteRiskFinding, checkedAt: string = new Date().toISOString(), wpVersion?: string | null): boolean {
  switch (f.kind) {
    case 'wordpress': {
      const v = /WordPress\s+([0-9]+(?:\.[0-9]+)*)/i.exec(f.text)?.[1] ?? wpVersion ?? null;
      const latest = /current version is ([0-9]+(?:\.[0-9]+)*)/i.exec(f.text)?.[1] ?? null;
      return !!v && !!latest && wpMajorBehind(v, latest, checkedAt);
    }
    case 'https': return f.id === 'no-https';
    case 'certificate': case 'hidden_spam': case 'redirect_script': case 'google_warning': return true;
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
export function securityFindingState(risk: StoredSiteRisk | null | undefined): 'yes' | 'no' | 'unknown' {
  if (!risk?.site_risk || !risk.site_risk_findings) return 'unknown';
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
/** SITE DOWN is its own filter: the site did not answer / showed a server error when checked (can be a passing blip, so never inside Security finding). */
export function siteDownState(risk: StoredSiteRisk | null | undefined): 'yes' | 'no' | 'unknown' {
  if (!risk?.site_risk || !risk.site_risk_findings) return 'unknown';
  return (risk.site_risk_findings.findings ?? []).some((f) => f.kind === 'down') ? 'yes' : 'no';
}
export function siteDownMatches(risk: StoredSiteRisk | null | undefined, f: YesNoFilter): boolean {
  if (f === 'all') return true;
  return siteDownState(risk) === f;
}
