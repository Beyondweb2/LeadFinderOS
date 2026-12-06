import { isUkAddress, type CompaniesHouseCheckRow } from './companiesHouse.ts';

/* ══ COMPANY TYPE — Ltd / LLP / Not found (Find Leads and the lead panel, 2026-12-06, branch feat/company-type) ═══
   Reads the stored Companies House check (companies_house_checks, one row per Google place id, the cache that already
   exists: strong kept 90 days, possible 30, not found 14). It adds NO new lookup rules — the match is the one in
   src/lib/companiesHouse.ts.

   ⛔ MACHINE MATCH, NEVER A FACT. "Ltd" / "LLP" is shown only for a STRONG match on an ACTIVE company. A possible match is
      "Possible" and is NOT counted as Ltd/LLP by the filter. "Not found" is never "not registered": sole traders and
      companies trading under another name have no record.
   ⛔ Display and filtering only. Nothing here allows or blocks a call, a message or a campaign. */

export type CompanyTypeKind = 'ltd' | 'llp' | 'plc' | 'other' | 'possible' | 'not_found' | 'checking' | 'unavailable' | 'skipped';

export interface CompanyTypeView {
  kind: CompanyTypeKind;
  /** The words on the pill. */
  label: string;
  /** True for a strong, active Ltd, PLC or LLP — what the "Ltd/LLP only" filter keeps. */
  isLtdOrLlp: boolean;
}

/** Companies House company_type codes: a company limited by shares or guarantee. */
const CH_LTD = new Set([
  'ltd', 'private-limited-guarant-nsc', 'private-limited-guarant-nsc-limited-exemption', 'private-limited-shares-section-30-exemption',
]);
const CH_PLC = new Set(['plc', 'old-public-company']);

/** Which results are looked up: any UK result with a place id (a result with a website too — the type is useful either way). */
export function isCompanyTypeTarget(lead: { id?: string | null; address?: string | null }): boolean {
  return !!lead.id && isUkAddress(lead.address);
}

export function companyTypeOf(
  isTarget: boolean,
  row: Pick<CompaniesHouseCheckRow, 'match' | 'company_status' | 'company_type'> | null | undefined,
  checking: boolean,
): CompanyTypeView {
  const v = (kind: CompanyTypeKind, label: string, isLtdOrLlp = false): CompanyTypeView => ({ kind, label, isLtdOrLlp });
  if (!isTarget) return v('skipped', '—');
  if (!row) return checking ? v('checking', 'Checking…') : v('unavailable', 'Not checked');
  if (row.match === 'none') return v('not_found', 'Not found');
  if (row.match === 'possible') return v('possible', 'Possible match');
  if (String(row.company_status ?? '').toLowerCase() !== 'active') return v('not_found', 'Not found');
  const t = String(row.company_type ?? '').toLowerCase();
  if (t === 'llp') return v('llp', 'LLP', true);
  if (CH_LTD.has(t)) return v('ltd', 'Ltd', true);
  if (CH_PLC.has(t)) return v('plc', 'PLC', true);
  return v('other', 'Other company');
}

/** "Ltd/LLP only" off keeps everything; on keeps only a strong, active Ltd, PLC or LLP. Nothing else is ever hidden by anything but this switch. */
export function passesCompanyTypeFilter(ltdLlpOnly: boolean, view: CompanyTypeView): boolean {
  return !ltdLlpOnly || view.isLtdOrLlp;
}
