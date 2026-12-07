import { isPlausibleUkMobile } from './smsStatus.ts';
import { companyTypeOf, isCompanyTypeTarget } from './companyType.ts';
import type { CompaniesHouseCheckRow } from './companiesHouse.ts';
import type { SiteRiskFinding, StoredSiteRisk } from './siteRisk.ts';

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
   "Site risk: high" mixes both: a slow page or a missing header can make it medium/high-ish, and plugin versions are noise. Security finding
   = Yes only when a stored finding is one of: WordPress core out of date (medium or high — a patch-level gap, level low, is not said),
   no HTTPS ('no-https' only: plain http with https not answering), a certificate error, hidden spam / redirect scripts (signs of a
   hack), the site down, or a Google Web Risk flag. NOT counted: slow, missing security headers, outdated plugins, http-without-redirect.
   A lead we never checked is 'unknown' (in neither Yes nor No). View only — nothing is sent, queued or skipped. */
export type SecurityKind = 'wordpress' | 'https' | 'certificate' | 'hidden_spam' | 'redirect_script' | 'down' | 'google_warning';
export const SECURITY_KIND_LABELS: Record<SecurityKind, string> = {
  wordpress: 'Out-of-date WordPress', https: 'No HTTPS', certificate: 'Certificate error', hidden_spam: 'Spam / hacked content',
  redirect_script: 'Spam / hacked content', down: 'Site down', google_warning: 'Google warning',
};
export function isSecurityFinding(f: SiteRiskFinding): boolean {
  switch (f.kind) {
    case 'wordpress': return f.level === 'high' || f.level === 'medium';
    case 'https': return f.id === 'no-https';
    case 'certificate': case 'hidden_spam': case 'redirect_script': case 'google_warning': case 'down': return true;
    default: return false;
  }
}
/** Stored findings split into the real security ones and everything else (SEO / content / speed / hygiene). */
export function splitFindings(risk: StoredSiteRisk | null | undefined): { security: SiteRiskFinding[]; other: SiteRiskFinding[] } {
  const all: SiteRiskFinding[] = risk?.site_risk_findings?.findings ?? [];
  return { security: all.filter(isSecurityFinding), other: all.filter((f) => !isSecurityFinding(f)) };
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
