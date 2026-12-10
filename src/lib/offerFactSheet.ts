/* ════════════════════════════════════════════════════════════════════════════════════════════════
   THE OFFER FACT SHEET — the ONLY things a reply draft may say about the offer (Paul, 2026-10-20).

   Versioned (FACT_SHEET_VERSION). 🔴 2026-10-29: built from Client Service Agreement v6 (src/lib/clientAgreement.ts), the
   agreement every new sale on the three payment plans signs (paymentPlans.ts). Where Paul's brief and the agreement differ, the agreement wins and the difference is listed in
   FACT_SHEET_CONFLICTS for Paul to decide. scripts/offer-fact-sheet.test.ts pins every figure to the agreement text.

   ⛔ A draft may state an offer fact ONLY from an entry here with status 'live'. Anything else (a question the
      sheet does not answer) is "Needs you" (replyMove.ts). Never "unlimited", never monthly audits or a fixed amount
      of monthly work (v5 2.6 / 2.7 only say regular review and that we MAY give monthly updates).
   ⛔ CASE STUDIES ARE DRAFTS. None is used in a reply until Paul approves it with permission, evidence and the exact
      quote (caseStudyUsable). Today none is.
   ⛔ The guarantee line is quoted word for word (GUARANTEE_LINE) and never reworded into a ranking, citation or
      recommendation promise.

   Pure and edge-reachable: relative imports with .ts, no Deno, no DOM.
   ════════════════════════════════════════════════════════════════════════════════════════════════ */
import {
  FINDABLE_SETUP_PRICE_GBP, FINDABLE_MONTHLY_GBP, FINDABLE_CONTINUING_GBP,
  FINDABLE_CONTACT_EMAIL, REMEASURE_WEEKS_STANDARD,
} from './findableOffer.ts';
import { COMPLETE_UPFRONT_GBP, COMPLETE_UPFRONT_MONTHS, FULL_PAY_HOSTING_INCLUDED_MONTHS, NEW_SALE_GUARANTEE, NEW_SALE_MONTHLY_START_WORDS, PAYMENT_PLAN_SPEC, PAY_IN_FULL_GBP, REDUCED_MONTHLY_GBP, completeUpfrontSavingGbp, planTotalGbp } from './paymentPlans.ts';

const COMPLETE = PAYMENT_PLAN_SPEC.complete, FULL = PAYMENT_PLAN_SPEC.full, SIX = PAYMENT_PLAN_SPEC.six, TWELVE = PAYMENT_PLAN_SPEC.twelve;

export const FACT_SHEET_VERSION = '2026-12-10.1';
/** The agreement this sheet follows. A new agreement version needs a new sheet version (the test checks). */
export const FACT_SHEET_AGREEMENT = 'v8';

/** Paul's guarantee line, word for word (both plans). v8 5.3 (2026-12-10): the WEBSITE guarantee, byte-locked to findable.live.
 *  ⛔ Never an AI visibility, ranking or "can't be hacked" promise: AI visibility work is included, never guaranteed. */
export const GUARANTEE_LINE = NEW_SALE_GUARANTEE;
/** THE CONFIDENCE LINE (Paul, 2026-10-20): said only when they ask about price, whether it works, "the catch", who we are,
 *  the guarantee, or sound unsure, and in the voice note. NEVER in the first pitch. The guarantee words are GUARANTEE_LINE
 *  verbatim; never "100%" or "if I fail". The refund is everything they have paid (v6 5.4, GUARANTEE_REFUND). */
export const CONFIDENCE_LINE = `I'm confident enough in it that it's backed by a guarantee: ${GUARANTEE_LINE.charAt(0).toLowerCase()}${GUARANTEE_LINE.slice(1)}`;
/** What the guarantee pays back (v8 5.4): everything paid, and they can end the agreement. */
export const GUARANTEE_REFUND = `If it isn't live by then, you get back everything you've paid us and you can cancel.`;

/** The ONE way a reply names the measured engines. v5 2.2 says "ChatGPT and Google AI / Gemini"; the drafter says
 *  "Gemini" (never "google ai"). See FACT_SHEET_CONFLICTS: engine-wording. */
export const ENGINE_WORDING = 'ChatGPT and Gemini';

export type FactTopic =
  | 'price' | 'monthly_start' | 'term' | 'cancel' | 'guarantee' | 'measurement' | 'domain' | 'ownership'
  | 'after_term' | 'build_time' | 'client_needs' | 'changes' | 'what_we_do' | 'provider';

export interface Fact {
  topic: FactTopic;
  /** What a reply may say, in Paul's register. Sentence case; the drafter tidies capitals anyway. */
  say: string;
  /** Where it comes from: the v5 clause(s), or 'paul' for Paul's own operational word (not in the agreement). */
  source: string;
  status: 'live' | 'draft';
  /** Answered, but Paul should look before it goes (a contract-exit question): the conversation is flagged "Needs you". */
  paulLooks?: boolean;
}

const gbp = (n: number) => (Number.isInteger(n) ? `£${n}` : `£${n.toFixed(2)}`);

export const FACT_SHEET: readonly Fact[] = [
  { topic: 'price', status: 'live', source: 'v8 3.1',
    say: `There are two plans. Findable Complete is ${gbp(COMPLETE.monthlyGbp)} a month, ${COMPLETE.totalPayments} payments in total, and on top of the website and the before and after it covers your Google reviews, your Google profile, directories, changes within reason and regular checks. It can also be paid up front: ${gbp(COMPLETE_UPFRONT_GBP)} once for the ${COMPLETE_UPFRONT_MONTHS} months, which saves ${gbp(completeUpfrontSavingGbp())}. Findable Essential is the AI optimised website with the before and after check: ${gbp(FULL.firstGbp)} once, or ${gbp(SIX.monthlyGbp)} a month for ${SIX.totalPayments} months, or ${gbp(TWELVE.firstGbp)} to start then ${gbp(TWELVE.monthlyGbp)} a month, ${TWELVE.totalPayments} payments in total.` },
  { topic: 'monthly_start', status: 'live', source: 'v8 5.6',
    say: `The monthly payment only starts ${NEW_SALE_MONTHLY_START_WORDS}, so nothing more is taken until your new site is up and running.` },
  { topic: 'term', status: 'live', source: 'v8 4.1',
    say: `Complete is ${COMPLETE.totalPayments} monthly payments. On Essential's monthly options the minimum is all the payments in your plan (${SIX.totalPayments} or ${TWELVE.totalPayments}). The first payment counts and it's not a cancel any time plan. Essential paid in full is one payment and that's it.` },
  { topic: 'cancel', status: 'live', source: 'v8 4.2, 5.4', paulLooks: true,
    say: `On the monthly plans ending early leaves the rest of the plan's payments due. The exception is the guarantee: if your new site isn't live within 10 days of you giving us access to your domain, you get back everything you've paid and it ends there.` },
  { topic: 'guarantee', status: 'live', source: 'v8 5.3, 5.4, 5.10',
    say: `${GUARANTEE_LINE} ${GUARANTEE_REFUND} AI visibility work is included too: we count how many AI answers name you before we start and again after ${REMEASURE_WEEKS_STANDARD} weeks on the same questions, but that is for your information, not part of the guarantee.` },
  { topic: 'measurement', status: 'live', source: 'v8 2.2, 5.10',
    say: `We ask 20 real customer style questions, 3 times each, on ${ENGINE_WORDING}, then ask the same ones again about ${REMEASURE_WEEKS_STANDARD} weeks later.` },
  { topic: 'domain', status: 'live', source: 'v6 9.1',
    say: `Your domain is always yours. We'd just need you to be able to point it at the new site or move it over.` },
  { topic: 'ownership', status: 'live', source: 'v6 4.3, 8.1, 8.4',
    say: `The site becomes yours once your final payment clears (straight away on pay in full). Your domain, logo and photos stay yours the whole time.` },
  { topic: 'after_term', status: 'live', source: 'v6 9.2, 9A.2, 9A.5',
    say: `Hosting is included while you're paying (${FULL_PAY_HOSTING_INCLUDED_MONTHS} months on pay in full). After that nothing carries on by itself. If you want us to keep hosting it there's an optional ${gbp(FINDABLE_CONTINUING_GBP)} a month, and I'll remind you before it ends.` },
  { topic: 'build_time', status: 'live', source: 'paul',
    say: `The build usually takes a few days once we have what we need from you.` },
  { topic: 'client_needs', status: 'live', source: 'v6 7.1, 1.6',
    say: `Just the services and areas you want to be found for, access to point or move your domain, and manager access on your Google Business Profile.` },
  { topic: 'changes', status: 'live', source: 'v7 2.10, 16.6',
    say: `On Complete, small changes to the site are included within reason, things like text, prices, hours or photos, not a rebuild. Just email me at ${FINDABLE_CONTACT_EMAIL}.` },
  { topic: 'what_we_do', status: 'live', source: 'v8 2.1, Schedule 1',
    say: `We build you a new secure site on your own domain, set up so AI tools and Google can clearly see what you do and where, then measure before and after.` },
  { topic: 'provider', status: 'live', source: 'v6 1.6, 7.2', paulLooks: true,
    say: `If someone else looks after your site that's fine, as long as you're free to leave them. If you're tied into a contract we can't take you on.` },
];

/** The live answer for a topic, or null (null = the sheet does not say it → Needs you). */
export function factFor(topic: FactTopic): Fact | null {
  return FACT_SHEET.find((f) => f.topic === topic && f.status === 'live') ?? null;
}

/* ── case studies: DRAFT until Paul approves each one ─────────────────────────────────────────── */

export interface CaseStudy {
  id: string;
  /** What Paul's brief names. Never used in a reply while any approval field is missing. */
  label: string;
  status: 'draft' | 'approved';
  /** Written permission from the client to use their name / result (v5 8.9 allows naming a client unless they object). */
  permission: string | null;
  /** Where the number or claim is recorded (an audit id, a report, a screenshot). */
  evidence: string | null;
  /** The exact words a reply may use, approved by Paul. */
  quote: string | null;
}

export const CASE_STUDIES: readonly CaseStudy[] = [
  { id: 'ablm', label: 'ABLM: 0 to 3 of 18 named, all Gemini, on town pages (one client, evidence not proof)', status: 'draft', permission: null, evidence: null, quote: null },
  { id: 'mcl', label: 'MCLocksmiths: moved off a £69/month rented site (service ended early)', status: 'draft', permission: null, evidence: null, quote: null },
  { id: 'bs4', label: 'BS4 Electrical: site owner, still a client', status: 'draft', permission: null, evidence: null, quote: null },
  { id: 'review', label: 'One good client review (not chosen yet)', status: 'draft', permission: null, evidence: null, quote: null },
];

/** ⛔ POSITIVE: usable only when approved AND every approval field is filled. */
export function caseStudyUsable(c: CaseStudy): boolean {
  return c.status === 'approved' && !!c.permission?.trim() && !!c.evidence?.trim() && !!c.quote?.trim();
}
/** The approved case studies a draft may use. Empty today: a draft says nothing about past results. */
export const usableCaseStudies = (): CaseStudy[] => CASE_STUDIES.filter(caseStudyUsable);

/* ── what the sheet means for the drafter ─────────────────────────────────────────────────────── */

/** The sheet as the model sees it: live facts only, never a draft case study. */
export function factSheetForPrompt(topics?: readonly FactTopic[]): string {
  const rows = FACT_SHEET.filter((f) => f.status === 'live' && (!topics || topics.includes(f.topic)));
  return rows.map((f) => `- ${f.topic}: ${f.say}`).join('\n');
}

/** Money figures the sheet allows a draft to state (the checker warns on any other £ figure). */
export const SHEET_MONEY = [FINDABLE_SETUP_PRICE_GBP, FINDABLE_MONTHLY_GBP, FINDABLE_CONTINUING_GBP, PAY_IN_FULL_GBP, COMPLETE_UPFRONT_GBP, completeUpfrontSavingGbp(), REDUCED_MONTHLY_GBP, planTotalGbp('six'), planTotalGbp('twelve'), planTotalGbp('complete')].map(gbp);

/* ── gaps and conflicts, for Paul (shown in the report and docs) ──────────────────────────────── */

export const FACT_SHEET_CONFLICTS: readonly { id: string; brief: string; agreement: string; sheetSays: string }[] = [
  { id: 'monthly-start', brief: 'first monthly 30 days after go-live', agreement: 'v8 5.6: 30 days after the Go-Live Date; the six-week fallback only if the guarantee does not apply (5.8)', sheetSays: 'only starts 30 days after your new website goes live' },
  { id: 'term-words', brief: 'two plans', agreement: 'v7 4.1: Complete 12 payments; Essential monthly options the payments in the plan (6 or 12); pay in full is one payment', sheetSays: 'Complete is 12 monthly payments; Essential all the payments in your plan' },
  { id: 'guarantee-line', brief: 'the website guarantee (Paul, 2026-12-10)', agreement: 'v8 5.3 / 5.4: live within 10 days of domain access with no browser warnings, or a refund of all payments made; 6.2 no AI result is promised', sheetSays: 'the line, then "everything you\'ve paid"' },
  { id: 'engine-wording', brief: 'one engine wording', agreement: 'v5 2.2 / 5.2: "ChatGPT and Google AI / Gemini"; code since 2026-10-19 also counts Google AI (AI Overview) for new clients; the drafter says "Gemini" and flags "google ai"', sheetSays: ENGINE_WORDING },
  { id: 'build-time', brief: 'build usually takes a few days', agreement: 'not in v5', sheetSays: 'usually a few days (marked as Paul\'s word)' },
  { id: 'reminder-12', brief: 'reminder before hosting ends', agreement: 'v6 9A.5 promises a reminder before the Plan Period ends; fn month12-reminder covers v5 Build only today (not the six plan or pay in full)', sheetSays: 'I\'ll remind you before it ends' },
  { id: 'case-studies', brief: 'ABLM, MCL, BS4, one review', agreement: 'v5 8.9 allows naming a client unless they object', sheetSays: 'none used until Paul approves each with permission, evidence and quote' },
];
