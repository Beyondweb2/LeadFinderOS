/* ============================================================
   AGREEMENT v8: THE WEBSITE GUARANTEE (Paul, 2026-12-10) — billing and the results email.
   Proves: new sign-ups sign v8 on csa_v8_delivery terms; the first monthly is 30 days after the Go-Live Date
   (site_first_live_at) and nothing is scheduled before go-live; the 5.8 six-week fallback still applies; Stripe is only
   moved to that date (fake Stripe, no real customer); the v8 results email offers NO refund; and a v7.1 client's
   rules, words and dates are exactly as before.
   Run: npx tsx scripts/agreement-v8-billing.test.ts
   ============================================================ */
import { readFileSync } from 'node:fs';
import { planPaymentStart, OPTION_B_TIMING, accessDateEmail } from '../supabase/functions/_shared/client-terms.ts';
import {
  COMMERCIAL_TERMS_V7, COMMERCIAL_TERMS_V8, commercialTermsFor, continuingModeFor, isOptionBTerms, paymentStart, timelineActions, timelineView, ukDayAtHourIso, type TimelineFacts,
} from '../src/lib/clientTimeline.ts';
import {
  MONTHLY_START_V7_WORDS, MONTHLY_START_V8_WORDS, V7_GUARANTEE, agreementVersionForPlan, cardSavedNoticeForPlan, guaranteeForPlan, guaranteeForSigned, monthlyStartWordsFor,
} from '../src/lib/paymentPlans.ts';
import { FINDABLE_DELIVERY_GUARANTEE, FINDABLE_GUARANTEE } from '../src/lib/findableOffer.ts';
import { PUBLIC_AGREEMENT_VERSION, SIGNABLE_VERSIONS } from '../src/lib/clientAgreement.ts';
import { resultsEmailParagraphs, type ResultsCopyInput } from '../src/lib/remeasureResults.ts';
import { agreementKeyPointsFor, signedV7 } from '../src/lib/welcomePackHtml.ts';

let failures = 0;
const ok = (c: boolean, m: string) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) failures++; };
const read = (p: string) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

const LEAD = '22222222-2222-4222-8222-222222222222';
const base: TimelineFacts = {
  terms: COMMERCIAL_TERMS_V8, route: 'build', initialPaidAt: '2026-12-11T10:00:00Z', accessDate: '2026-12-12',
  resultsSentAt: null, guaranteeCeasedAt: null, recurringPaymentsNeeded: 11,
};

console.log('── 1. NEW SIGN-UPS SIGN v8 ──');
ok(agreementVersionForPlan('complete') === 'v8' && agreementVersionForPlan('six') === 'v8' && agreementVersionForPlan('complete_upfront') === 'v8', 'Complete and Essential sign v8');
ok(agreementVersionForPlan('legacy_twelve') === 'v5', 'the old staff plan still signs v5');
ok(SIGNABLE_VERSIONS.join() === 'v5,v8' && PUBLIC_AGREEMENT_VERSION === 'v8', 'v7.1 can no longer be signed; v8 is public');
ok(commercialTermsFor('v8') === COMMERCIAL_TERMS_V8 && isOptionBTerms(COMMERCIAL_TERMS_V8), 'v8 is agreement-first, on its own terms');
ok(commercialTermsFor('v7.1') === COMMERCIAL_TERMS_V7, 'v7.1 keeps its terms');
ok(continuingModeFor(COMMERCIAL_TERMS_V8, 'build') === 'optional', 'v8 Build: hosting after the plan is optional, as v7');

console.log('── 2. THE STRIPE LINE AND THE CARD NOTICE ──');
ok(guaranteeForPlan('complete', FINDABLE_GUARANTEE) === FINDABLE_DELIVERY_GUARANTEE, 'the checkout line for a new sale is the website guarantee');
ok(guaranteeForPlan('legacy_twelve', FINDABLE_GUARANTEE) === FINDABLE_GUARANTEE, 'the staff plan keeps v5 words');
ok(cardSavedNoticeForPlan('complete').includes(MONTHLY_START_V8_WORDS) && !cardSavedNoticeForPlan('complete').includes('refund window'), 'the card notice says 30 days after go-live, never a refund window');
ok(read('supabase/functions/findable-checkout/index.ts').includes('guaranteeForPlan(plan, FINDABLE_GUARANTEE)'), 'findable-checkout builds the line from guaranteeForPlan');

console.log('── 3. THE FIRST MONTHLY: 30 DAYS AFTER GO-LIVE ──');
{
  const notLive = paymentStart(base);
  ok(notLive.day === null, 'not live: no Payment Start Date, Stripe keeps its hold');
  ok(timelineActions(base, '2026-12-15T10:00:00Z').some((a) => a.kind === 'site_not_live'), 'not live: Paul sees "website not live yet"');
  const live = { ...base, siteLiveAt: '2026-12-16T14:00:00Z' };
  const ps = paymentStart(live);
  ok(ps.day === '2027-01-15' && ps.basis === 'go_live', `live 16 Dec → first monthly 15 Jan (got ${ps.day}, ${ps.basis})`);
  ok(!timelineActions(live, '2026-12-17T10:00:00Z').some((a) => a.kind === 'site_not_live'), 'live: the not-live action goes');
  ok(paymentStart({ ...live, resultsSentAt: '2027-02-20T10:00:00Z' }).day === '2027-01-15', 'the four-week results do not move the date');
  ok(timelineView(live, '2026-12-17T10:00:00Z').refundWindowEndDay === null, 'no results-based refund window is shown for v8');
  const ceased = paymentStart({ ...base, guaranteeCeasedAt: '2027-01-12T09:00:00Z', guaranteeCeasedReason: 'x' });
  ok(ceased.basis === 'fallback' && ceased.day === '2027-01-23', `5.8: the six-week fallback applies (got ${ceased.day})`);
  /* A v7 client with the same facts and no baseline: unchanged (nothing scheduled, no go-live rule). */
  const v7 = paymentStart({ ...live, terms: COMMERCIAL_TERMS_V7 });
  ok(v7.day === null && v7.basis === null, 'a v7 client is never put on the go-live rule');
}

console.log('── 4. STRIPE IS MOVED TO THAT DATE (fake subscription) ──');
{
  const live = { ...base, siteLiveAt: '2026-12-16T14:00:00Z' };
  const sub = { id: 'sub_v8', status: 'trialing', trial_end: 1_900_000_000, cancel_at: null, metadata: { lead_id: LEAD, payment_timing: OPTION_B_TIMING } };
  const plan = planPaymentStart(live, LEAD, sub, '2026-12-17T10:00:00Z');
  ok(plan.ok && plan.day === '2027-01-15' && plan.trialEndSec === Math.floor(Date.parse(ukDayAtHourIso('2027-01-15')) / 1000), 'the trial ends on the Payment Start Date at the UK charge hour');
  const refused = planPaymentStart(base, LEAD, sub, '2026-12-17T10:00:00Z');
  ok(!refused.ok, 'before go-live the scheduler refuses to set any date');
  const cs = read('supabase/functions/_shared/client-terms.ts');
  ok(cs.includes('.in("commercial_terms", [COMMERCIAL_TERMS_V7, COMMERCIAL_TERMS_V8])'), 'the daily cron covers v8 clients');
  ok(cs.includes('site_first_live_at'), 'the facts read the go-live stamp');
}

console.log('── 5. THE RESULTS EMAIL MAKES NO REFUND OFFER TO A v8 CLIENT ──');
{
  const i: ResultsCopyInput = {
    businessName: 'ZZ QA Plumbing', town: null, beforeNamed: 5, beforeAnswered: 60, afterNamed: 5, afterAnswered: 60, questions: 20,
    wentUp: false, withinNoise: false, documentUrl: 'https://example.test/r', paymentPlan: 'complete', v3Terms: true, monthlyStartsOn: '15 January 2027',
  };
  const v8 = resultsEmailParagraphs({ ...i, deliveryGuarantee: true }).join('\n');
  ok(!/refund|claim|money back/i.test(v8), 'v8, number not up: no refund, no claim');
  ok(v8.includes('30 days after your new website went live') && !v8.includes("If you don't claim"), 'v8: the monthly is dated from go-live');
  const v7 = resultsEmailParagraphs({ ...i, refundWindowDays: 7 }).join('\n');
  ok(/refund everything you have paid us/.test(v7) && v7.includes("If you don't claim"), 'a v7.1 client still gets their claim, word for word');
  const rr = read('supabase/functions/_shared/remeasure-results.ts');
  ok(rr.includes('deliveryGuarantee: !!v3 && isV8Terms(v3.facts.terms)'), 'the sender marks v8 clients from their stamped terms');
}

console.log('── 6. A v7.1 CLIENT STAYS EXACTLY AS THEY ARE ──');
ok(guaranteeForSigned('v7.1', 'complete', FINDABLE_GUARANTEE) === V7_GUARANTEE && monthlyStartWordsFor('v7.1') === MONTHLY_START_V7_WORDS, 'v7.1 words unchanged');
ok(guaranteeForSigned('v8', 'complete', FINDABLE_GUARANTEE) === FINDABLE_DELIVERY_GUARANTEE && monthlyStartWordsFor('v8') === MONTHLY_START_V8_WORDS, 'v8 words are v8');
ok(signedV7('v7.1', 'complete') && !signedV7('v8', 'complete'), 'a v8 Complete client is not read as v7');
ok(agreementKeyPointsFor({ route: 'build', version: 'v8', paymentPlan: 'complete' }).some((p) => p.startsWith(FINDABLE_DELIVERY_GUARANTEE)), 'the v8 welcome pack carries the website guarantee');
ok(!agreementKeyPointsFor({ route: 'build', version: 'v7.1', paymentPlan: 'complete' }).some((p) => p.startsWith(FINDABLE_DELIVERY_GUARANTEE)), 'the v7.1 welcome pack does not');
ok(accessDateEmail({ businessName: 'X', accessDay: '2026-12-12', resultsTargetDay: '2027-01-09', v8: true }).text.includes('30 days after your new website goes live'), 'the v8 Access Date email dates the monthly from go-live');
ok(accessDateEmail({ businessName: 'X', accessDay: '2026-12-12', resultsTargetDay: '2027-01-09', v7: true }).text.includes('refund window'), 'the v7 Access Date email is unchanged');

ok(read('src/lib/agreementPageHtml.ts').includes('No monthly payment is taken until ${MONTHLY_START_V8_WORDS}.'), 'the signed page tells a v8 client the monthly waits for go-live, never a refund window');

console.log('── 7. THE DATABASE ACCEPTS v8, ADDITIVELY ──');
{
  const m = read('supabase/migrations/20270106090000_agreement_v8_website_guarantee.sql');
  ok(m.includes("'csa_v8_delivery'") && m.includes("'go_live'") && m.includes("agreement_version <> 'v8' or payment_plan in"), 'v8 terms, basis and signatures are allowed');
  ok(!/\b(delete|update|truncate|drop table|drop column)\b/i.test(m.replace(/--.*$/gm, '')), 'no row is changed or removed');
}

if (failures) { console.error(`\n${failures} FAILURE(S)`); process.exit(1); }
console.log('\nall v8 billing checks pass');
