/* COMPANY TYPE (2026-12-06): Ltd / LLP / Not found from the stored Companies House check, and the "Ltd/LLP only" filter. */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { companyTypeOf, isCompanyTypeTarget, passesCompanyTypeFilter } from '../src/lib/companyType.ts';

let f = 0;
const ok = (c: boolean, l: string) => { if (!c) f++; console.log(`${c ? 'PASS' : 'FAIL'} ${l}`); };
const ROOT = path.resolve(import.meta.dirname, '..');
const row = (match: 'strong' | 'possible' | 'none', type: string | null, status: string | null = 'active') => ({ match, company_type: type, company_status: status });

console.log('which results are looked up');
ok(isCompanyTypeTarget({ id: 'p1', address: '4 Market St, Wisbech PE13 1AB, UK' }), 'a UK result with a place id is');
ok(!isCompanyTypeTarget({ id: 'p1', address: '12 Rue de Rivoli, Paris, France' }), 'a non-UK result is not');
ok(!isCompanyTypeTarget({ id: '', address: 'Wisbech PE13 1AB' }) && !isCompanyTypeTarget({ id: 'p1', address: '' }), 'no place id or no address: not');

console.log('what the pill says');
ok(companyTypeOf(true, row('strong', 'ltd'), false).label === 'Ltd', 'strong + ltd = Ltd');
ok(companyTypeOf(true, row('strong', 'private-limited-guarant-nsc'), false).label === 'Ltd', 'limited by guarantee = Ltd');
ok(companyTypeOf(true, row('strong', 'llp'), false).label === 'LLP', 'strong + llp = LLP');
ok(companyTypeOf(true, row('strong', 'plc'), false).label === 'PLC', 'plc = PLC');
ok(companyTypeOf(true, row('strong', 'limited-partnership'), false).label === 'Other company', 'a limited partnership is "Other company", never Ltd');
ok(companyTypeOf(true, row('none', null, null), false).label === 'Not found', 'no match = Not found');
ok(companyTypeOf(true, row('possible', 'ltd'), false).label === 'Possible match' && !companyTypeOf(true, row('possible', 'ltd'), false).isLtdOrLlp, 'a possible match is never shown as Ltd');
ok(companyTypeOf(true, row('strong', 'ltd', 'dissolved'), false).label === 'Not found', 'a company no longer trading is not shown as Ltd');
ok(companyTypeOf(true, null, true).label === 'Checking…' && companyTypeOf(true, null, false).label === 'Not checked', 'no row yet: Checking… / Not checked');
ok(companyTypeOf(false, null, false).label === '—', 'a non-UK result shows a dash');

console.log('the filter');
const all = [row('strong', 'ltd'), row('strong', 'llp'), row('strong', 'plc'), row('strong', 'limited-partnership'), row('possible', 'ltd'), row('none', null, null), null]
  .map((r) => companyTypeOf(true, r, false));
ok(all.filter((v) => passesCompanyTypeFilter(false, v)).length === all.length, 'off keeps every result');
ok(all.filter((v) => passesCompanyTypeFilter(true, v)).map((v) => v.label).join(',') === 'Ltd,LLP,PLC', 'on keeps only a strong Ltd, LLP or PLC');
ok(passesCompanyTypeFilter(true, companyTypeOf(true, null, true)) === false, 'on: a result still being checked is not shown yet');

console.log('wiring (source checks)');
const table = readFileSync(path.join(ROOT, 'src/components/LeadsTable.tsx'), 'utf8');
ok(/useCompaniesHouseChecks/.test(table) && /isCompanyTypeTarget/.test(table) && /passesCompanyTypeFilter/.test(table), 'Find Leads reads the check, the target rule and the filter');
ok(/Ltd \/ LLP only/.test(table) && /Company type/.test(table), 'Find Leads has the column and the "Ltd / LLP only" filter');
ok(/ltdLlpOnly/.test(table) && /setLtdLlpOnly\(false\)/.test(table), '"Show all" clears the filter');
const facts = readFileSync(path.join(ROOT, 'src/components/ProspectFacts.tsx'), 'utf8');
ok(/CompanyTypeCell/.test(facts), 'the lead panel shows the company type');
const hook = readFileSync(path.join(ROOT, 'src/hooks/useCompaniesHouseChecks.ts'), 'utf8');
ok(/readStored/.test(hook), 'stored checks are read first (a lead is not looked up twice)');
const fn = readFileSync(path.join(ROOT, 'supabase/functions/companies-house-check/index.ts'), 'utf8');
ok(/isChCheckFresh\(cached/.test(fn) && /companies_house_checks/.test(fn) && !/outreach_leads/.test(fn), 'the function serves the cache first and never writes a lead');

console.log(f ? `\n${f} FAILED` : '\nall passed');
process.exit(f ? 1 : 0);
