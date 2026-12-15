/* ============================================================
   SITE RISK, ONCE PER LEAD (2026-12-15, fix/site-risk-once-per-lead). A restart loop made ~72,000 Google Web Risk calls a day.
   Pins: every scan try is recorded and skipped next time (all three pickers + the cron); Google's verdict is read from the database
   cache before any call; a hard daily cap is taken in the database before any call; over the cap = not run, logged; the key never leaves a header.

   Run: npx tsx scripts/site-risk-once.test.ts
   ============================================================ */
import fs from 'node:fs';
import path from 'node:path';

let failures = 0;
const ok = (c: boolean, m: string) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) failures++; };
const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), 'utf8');

const bf = read('supabase/functions/site-risk-backfill/index.ts');
const fx = read('supabase/functions/_shared/site-risk-fetch.ts');
const mig = read('supabase/migrations/20270107090000_web_risk_cache_cap_attempts.sql');

console.log('once per lead');
ok(/async function crawlOne[\s\S]{0,200}noteAttempt\(leadId, r === "ok" \? "ok" : "couldnt_check"\)/.test(bf), 'every crawl try writes an attempt row, failures as couldnt_check');
ok((bf.match(/triedSet\(service,/g) ?? []).length === 3, 'the stored phase, the unchecked picker and the new-lead sweep all skip tried leads');
ok(/if \(error\) return new Set\(ids\)/.test(bf), 'an unreadable attempts table means skip, never spend');
ok(mig.includes('and not exists (select 1 from public.site_risk_attempts a where a.lead_id = l.id)') && (mig.match(/site_risk_attempts a where a\.lead_id/g) ?? []).length === 3, 'the cron no longer counts a tried lead as backlog');

console.log('cache + daily cap');
ok(fx.includes('WEB_RISK_DAILY_CAP = 2_000') && fx.includes('WEB_RISK_CACHE_DAYS = 30'), 'cap 2,000 a day, cache 30 days');
ok(fx.indexOf('rpc/web_risk_claim') > 0 && fx.indexOf('rpc/web_risk_claim') < fx.indexOf('webrisk.googleapis.com'), 'the database cache + allowance are asked BEFORE Google');
ok(/if \(!claim\) return null;/.test(fx), 'database cannot answer = no Google call');
ok(/claim\.allowed !== true\) \{ console\.warn\(/.test(fx), 'over the cap = not run, logged');
ok(fx.includes('web_risk_cache?on_conflict=host'), 'a Google answer is stored per host');
ok(!/uris:search\?[^`"']*key=/.test(fx), 'the key is still only in a header');
ok(mig.includes('where web_risk_daily_calls.calls < p_cap') && mig.includes('refused = refused + 1'), 'the cap is atomic in the database and counts refusals');
ok(/revoke all on public\.web_risk_cache from anon, authenticated/.test(mig) && /enable row level security/.test(mig), 'new tables are service-role only');

console.log(failures ? `\n${failures} FAILED` : '\nall passed');
process.exit(failures ? 1 : 0);
