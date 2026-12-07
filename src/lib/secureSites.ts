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
