/* OUTREACH + AUSTRALIA FIXES (2026-11-30, Paul): the "Failed to fetch" toasts, the Sydney filter, Australian leads in the queue,
   and the prospect-only lift for the Web devs / agencies campaign. Pure rules plus source pins. Nothing here can message anyone. */
import { readFileSync } from 'node:fs';
import { LEAD_WRITE_CONCURRENCY, runLimited } from '../src/lib/runLimited.ts';
import { AU_ONLY_CITIES, leadMatchesLocation, stateQuery } from '../src/lib/locationFilter.ts';
import { prospectOnlyLead, prospectOnlyTemplateRefusal } from '../src/lib/prospectOnly.ts';
import { AU_ALWAYS_REFUSED_WORDS, prospectOnlyLiftedFor } from '../src/lib/prospectOnlyLift.ts';
import { prospectOnlyPlan } from '../src/lib/replyMove.ts';

let f = 0;
const ok = (c: unknown, m: string) => { if (!c) { f++; console.log('  FAIL ' + m); } else console.log('  PASS ' + m); };
const read = (p: string) => readFileSync(p, 'utf8').replace(/\r\n/g, '\n');

console.log('1. lead writes run a few at a time');
await (async () => {
  let running = 0; let peak = 0;
  const tasks = Array.from({ length: 1400 }, (_, i) => async () => {
    running++; peak = Math.max(peak, running);
    await new Promise((r) => setTimeout(r, 0));
    running--;
    if (i === 7) throw new Error('Failed to fetch');
    return i;
  });
  const res = await runLimited(tasks);
  ok(peak <= LEAD_WRITE_CONCURRENCY && LEAD_WRITE_CONCURRENCY === 6, `1,400 writes never more than 6 at once (peak ${peak})`);
  ok(res.length === 1400 && res.filter((r) => r.status === 'fulfilled').length === 1399, 'every write runs; one failure does not stop the rest');
  ok(res[7].status === 'rejected' && res[8].status === 'fulfilled' && (res[8] as PromiseFulfilledResult<number>).value === 8, 'results in task order');
  ok((await runLimited([])).length === 0, 'nothing to do: nothing');
})();
{
  const t = read('src/components/OutreachTable.tsx');
  ok(!/writes\.push\(/.test(t) && /writeTasks\.push\(\(\) => Promise\.resolve\(onUpdateLead\(id, patch\)\)\)/.test(t), 'Queue for WhatsApp collects its writes instead of firing them');
  ok(/void runLimited\(writeTasks\)/.test(t) && /await runLimited\(writeTasks\)/.test(t), '…and runs them a few at a time (single and split)');
  ok(/if \(lead && lead\.status === markStatus && lead\.line_type === lineType\) return;/.test(t), 'a lead already marked the same way is not written again');
  ok(/runLimited\(followupWrites\)/.test(t) && /runLimited\(ids\.map\(\(id\) => \(\) => onUpdateLead\(id, \{ product: value \}/.test(t), 'the follow-up queue and Set product too');
}

console.log('2. the City, postcode, area box');
{
  const syd = { country: 'Australia', address: '3/45 Crown St, Surry Hills NSW 2010, Australia', search_location: 'Sydney', derived_town: 'Surry Hills' };
  const sydCbd = { country: 'Australia', address: '1 George St, Sydney NSW 2000, Australia', search_location: null, derived_town: 'Sydney' };
  const bris = { country: 'Australia', address: '52 Prospect St, Fortitude Valley QLD 4006, Australia', search_location: 'Brisbane', derived_town: 'Fortitude Valley' };
  const ukSydneySt = { country: 'UK', address: '5 Sydney St, London SW3 6PU, UK', search_location: 'Kensington and Chelsea', derived_town: 'London' };
  const ukPerth = { country: 'UK', address: '10 High St, Perth PH1 5TJ, UK', search_location: 'Perth', derived_town: 'Perth' };
  const perthWa = { country: 'Australia', address: '1 Hay St, Perth WA 6000, Australia', search_location: 'Perth', derived_town: 'Perth' };
  const ukVictoriaRd = { country: 'UK', address: '2 Victoria Rd, Leeds LS6 1AA, UK', search_location: 'Leeds', derived_town: 'Leeds' };
  const melb = { country: 'Australia', address: '12 Smith St, Richmond VIC 3121, Australia', search_location: 'Melbourne', derived_town: 'Richmond' };
  ok(leadMatchesLocation(syd, 'sydney') && leadMatchesLocation(sydCbd, 'Sydney'), '"sydney" finds a Sydney suburb (by its search) and the CBD');
  ok(!leadMatchesLocation(ukSydneySt, 'sydney'), '…and not a UK lead on Sydney St');
  ok(!leadMatchesLocation(bris, 'sydney'), '…and not Brisbane');
  ok(leadMatchesLocation(syd, 'nsw') && leadMatchesLocation(sydCbd, 'New South Wales') && !leadMatchesLocation(bris, 'nsw'), 'a state finds that state\'s leads');
  ok(leadMatchesLocation(bris, 'QLD') && !leadMatchesLocation(ukSydneySt, 'qld'), 'QLD: Brisbane yes, UK no');
  ok(leadMatchesLocation(ukPerth, 'perth') && leadMatchesLocation(perthWa, 'perth'), 'Perth is a UK place too: both');
  ok(leadMatchesLocation(melb, 'victoria') && leadMatchesLocation(ukVictoriaRd, 'victoria'), '"victoria": the state and the UK street');
  ok(leadMatchesLocation(ukSydneySt, 'london') && leadMatchesLocation(ukSydneySt, 'sw3') && leadMatchesLocation(ukSydneySt, 'kensington'), 'UK text search unchanged, and the search location now counts');
  ok(leadMatchesLocation(ukSydneySt, '') && leadMatchesLocation(syd, '   '), 'empty: everything');
  ok(stateQuery('wa') === 'WA' && stateQuery('sydney') === null && AU_ONLY_CITIES.includes('sydney') && !AU_ONLY_CITIES.includes('perth'), 'the words');
  const t = read('src/components/OutreachTable.tsx');
  ok(/result = result\.filter\(\(lead\) => leadMatchesLocation\(lead as never, locationFilter\)\);/.test(t), 'Outreach uses the one rule');
}

console.log('3. Australian mobiles can go through the queue, only while Australia is switched on');
{
  const q = read('supabase/functions/process-whatsapp-queue/index.ts');
  ok(/const QUEUE_MARKETS: readonly Market\[\] = \["UK", "AU"\];/.test(q), 'the queue\'s markets are the UK and Australia (not Malaysia / Singapore)');
  ok(/if \(heldCountryOff\(countrySettings, rowMarket\(r\)\)\) return false;/.test(q), "Australia's own switch still holds every Australian lead while it is off");
  ok(/const queueMarketsNow = QUEUE_MARKETS\.filter\(\(m\) => channelOn\(countrySettings, m, "whatsapp"\) && !restingAbroad\(m, coldNow\[m\]\)\);/.test(q) && /coldAllowanceLeft\(queueMarketsNow\.map\(/.test(q), '…and its allowance only counts while it is on and not resting');
  ok(/windowOpenForDigits\(/.test(q) && /rowMarket\(r\) === "AU" && !rowTz\(r\)/.test(q), "each lead's own state zone; no state = held");
}

console.log('4. prospect-only lifted for replies in the Web devs / agencies campaign only');
{
  ok(prospectOnlyLiftedFor({ report_style: 'leadfinderos' }) && !prospectOnlyLiftedFor({ report_style: 'findable' }) && !prospectOnlyLiftedFor(null) && !prospectOnlyLiftedFor({}), 'only a LeadFinderOS-style campaign; absent = no lift');
  const close = 'Here it is, your town is ready, free 7 days: leadfinderos.com/?ref=wa-town';
  ok(!AU_ALWAYS_REFUSED_WORDS.test(close) && !AU_ALWAYS_REFUSED_WORDS.test('Sign up at leadfinderos.com and join free'), 'the leadfinderos.com link and "sign up" are allowed');
  ok(['It is £99 a month', 'Only $49', 'our price is', 'money back guarantee', 'findable.live/agree/x', 'go to checkout'].every((t) => AU_ALWAYS_REFUSED_WORDS.test(t)), 'a price, the guarantee and a Findable link never');
  ok(["or you don't pay a penny", "you get back everything you've paid"].every((t) => AU_ALWAYS_REFUSED_WORDS.test(t)), 'the v8 promise words are refused too (2026-12-11: the guarantee no longer says "money back")');
  const plan = { move: 'answer', guide: 'Tell them to sign up free at leadfinderos.com', fixedText: null, points: [], autoDraft: true } as never;
  ok((prospectOnlyPlan(plan, { prospectOnly: true }) as { noDraft?: boolean }).noDraft === true, 'every other campaign: a sign-up draft is still Needs you');
  ok((prospectOnlyPlan(plan, { prospectOnly: true, prospectOnlyLifted: true }) as { noDraft?: boolean; allowPrice?: boolean }).noDraft !== true, 'web devs: the sign-up draft stays a draft');
  ok((prospectOnlyPlan(plan, { prospectOnly: true, prospectOnlyLifted: true }) as { allowPrice?: boolean }).allowPrice === false, '…and may still not state a price');
  const priced = { move: 'answer', guide: 'It is £99 a month', fixedText: null, points: [], autoDraft: true } as never;
  ok((prospectOnlyPlan(priced, { prospectOnly: true, prospectOnlyLifted: true }) as { noDraft?: boolean }).noDraft === true, 'web devs: a Findable price is still Needs you');
  ok(prospectOnlyLead({ country: 'Australia' }), 'the Australian lead itself is still prospect-only (Quick Close, checkout, the report, link templates)');
  ok(prospectOnlyTemplateRefusal({ name: 'findable_signup_link', vars: ['greeting', 'signup_url'] }, '+61412345678', new Set()) !== null, 'a Findable sign-up template never goes to Australia');
  const ai = read('supabase/functions/ai-reply-drafts/index.ts');
  ok((ai.match(/campaignLifted\(service, /g) ?? []).length === 2 && /prospectOnlyLifted: lf\.prospectOnlyLifted/.test(ai), 'AI drafts and bulk send read the campaign');
  const bd = read('src/lib/bulkDraftRule.ts');
  ok(/f\.prospectOnlyLifted === true \? AU_ALWAYS_REFUSED_WORDS : AU_REFUSED_WORDS/.test(bd), 'bulk send: the narrower words only for the lifted campaign');
  for (const fn of ['findable-checkout', 'quick-close', 'render-audit-report', 'send-more-info']) {
    ok(!/prospectOnlyLiftedFor/.test(read(`supabase/functions/${fn}/index.ts`)), `${fn} keeps the full rule`);
  }
}

if (f) { console.log(`\n${f} FAILED`); process.exit(1); }
console.log('\nALL PASS');
