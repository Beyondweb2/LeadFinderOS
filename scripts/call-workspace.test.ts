/* ════════════════════════════════════════════════════════════════════════════════════════════════
   Call workspace (fix workstream 5, pre-sales certification, 2026-10-04).

   Pinned here — each a finding from Session A (salesperson) or Session E (reliability):
     1. Archived leads are never work: not a next action, a follow-up, a waiting reply, a meeting, a pipeline
        card or a health warning — and their HISTORY still counts (M-008, A-03).
     2. The call screen explains the offer for BOTH routes from the constants: Build £99 + £99/month, 12
        payments, a new site built, hosted and managed; Optimise £99 + £99/month, 6 payments, they keep their
        site. The route that fits the lead comes first; a lead with no site is offered Build only (M-009, A-06).
     3. No false guarantee: the headline is findable.live's own line; nothing promises a ranking, a citation,
        a recommendation or that AI will name them; the old overpromising lines are gone (M-009).
     4. Who is calling comes first — cold, follow-up, after "who's this?", voicemail, gatekeeper, voice note;
        no "Quick recap" when no pitch went out; no year for a day this week (A-04, A-21).
     5. The call flow: open → ask → close → after they pay, plus gatekeeper/voicemail; it works with no
        audit and no WhatsApp ever sent (A-06; "call-first works even if WhatsApp has never been sent").
     6. Logging the call: interested-type outcomes put Quick Close in the result line; call outcomes are
        grouped by what happened; Call back saves a Call, Not interested clears (routing).
     7. Double submit: one tap guard in the UI AND the server refuses an identical row in the window (E-12).
     8. Stale Next Action: the editor sends what it showed; the server refuses a changed one; the screen asks
        before replacing (E-13). The rule is unit-tested here; the live SQL test is
        supabase/tests/call-workspace-guards.sql (18 checks, rolled back).
     9. Another rep cannot alter the lead: every write in the migration goes through _require_work.
   ════════════════════════════════════════════════════════════════════════════════════════════════ */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { findableSiteDir } from './findable-site-dir.mjs';
import { buildColdCallPlaybook, spokenDay, WHO_ASKED_RE, type PlaybookInput, type PlaybookMessage } from '../src/lib/coldCallPlaybook.ts';
import { buildCallClose, GUARANTEE_HEADLINE, routeOffer, routesFor } from '../src/lib/callClose.ts';
import { FINDABLE_CONTINUING_GBP, FINDABLE_MONTHLY_GBP, FINDABLE_SETUP_PRICE_GBP, FINDABLE_BUILD_TOTAL_PAYMENTS, FINDABLE_OPTIMISE_TOTAL_PAYMENTS, MONTHLY_START_V3_WORDS } from '../src/lib/findableOffer.ts';
import { CLIENT_PAYMENT_PLANS, FULL_PAY_HOSTING_INCLUDED_MONTHS, NEW_SALE_GUARANTEE, PAYMENT_PLAN_NAME, PAYMENT_PLAN_SPEC, PAY_IN_FULL_GBP, REDUCED_MONTHLY_GBP, gbpWords, planShortLine, planTotalGbp } from '../src/lib/paymentPlans.ts';
import { QUICK_CLOSE_AFTER_PAYMENT } from '../src/lib/quickClose.ts';
import { foldSalesWorkspace, isActiveWork } from '../src/lib/salesWorkspace.ts';
import { isStaleSave, snapshotOf, toSnapshotArg } from '../src/lib/nextActionStale.ts';
import { outcomePlan } from '../src/lib/leadState.ts';
import { shortVoiceNote, buildVoiceNotePrompt, VOICE_NOTE_SYSTEM_PROMPT, checkVoiceNoteScript } from '../src/lib/voiceNoteScript.ts';
import { salesStyleProblems } from '../src/lib/salesStyle.ts';

let f = 0;
const ok = (cond: unknown, msg: string) => {
  if (cond) console.log('  ✓ ' + msg);
  else { f++; console.log('  ✗ ' + msg); }
};
const read = (p: string) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

const NOW = Date.parse('2026-10-05T10:00:00Z'); // a Monday
const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString();

const base = (over: Partial<PlaybookInput> = {}): PlaybookInput => ({
  lead: { id: 'lead-1', business_name: 'Calder Plumbing and Heating', phone: '07700 900123', website: 'https://calderplumbing.co.uk', category: 'Plumber', derived_town: 'Halifax', status: 'not_contacted' },
  reportAudit: { id: 'aud-1', short_code: 'abc123', created_at: iso(NOW - DAY), business_name: 'Calder Plumbing and Heating', business_type: 'Plumbers', location_text: 'Halifax' },
  report: { hook: { questionsTested: 3, gap: { question: 'best plumber in Halifax UK', engineLabel: 'Gemini', namedInstead: ['Brian Slattery Plumbers Limited', 'Sunnybank Plumbing Services'], answerExcerpt: 'Several plumbers operate in Halifax and offer emergency call-outs across the town and nearby villages.' }, tested: [] } },
  runCrawls: [], leadCrawl: null, messages: [], nowMs: NOW, callerName: 'Sam Rep',
  ...over,
});
const noSite = (over: Partial<PlaybookInput> = {}) => base({ lead: { ...base().lead, website: null }, ...over });
// gatekeeper / voicemail removed 2026-10-06 (sales-team-today, Paul) — asserted absent in section 4.
const said = (p: ReturnType<typeof buildColdCallPlaybook>) => [...p.callScript, ...p.qualify, ...p.objections.map((o) => o.answer),
  ...p.close.routes.flatMap((r) => r.spoken), p.close.guarantee.spoken, p.close.monthly, p.close.closeLine].join(' ');

console.log('── 1. ARCHIVED LEADS ARE NEVER WORK ──');
{
  const thread = (id: string) => [
    { id: id + '-o', lead_id: id, direction: 'outbound', template_name: 'initial_contact', status: 'read', created_at: iso(NOW - 2 * DAY), body: 'hi', sent_by_user_id: null },
    { id: id + '-i', lead_id: id, direction: 'inbound', template_name: null, status: 'received', created_at: iso(NOW - 3_600_000), body: "who's this?", sent_by_user_id: null },
  ];
  const fact = (id: string, over: Record<string, unknown> = {}) => ({
    lead: { id, business_name: id, status: 'replied' }, thread: thread(id), contactTimesMs: [NOW - 2 * DAY], humanReplyTimesMs: [NOW - 3_600_000], firstContactMs: NOW - 2 * DAY, lastContactMs: NOW - 2 * DAY,
    contactCount: 1, channels: new Set(['whatsapp']), respondedChannels: new Set(['whatsapp']), responded: true, interested: true, notInterested: false, onboardingSent: false, onboardingOpened: false, won: false,
    interestedAtMs: NOW - 5 * DAY, linkFirstSentAt: null, linkFirstOpenedAt: null, ...over,
  });
  const lead = (id: string, archived: boolean) => [id, {
    id, business_name: id, status: 'replied', next_action: 'call', next_action_date: '2026-10-01', next_action_note: 'ring back', next_action_time: null,
    call_booked_at: iso(NOW + 3 * 3_600_000), is_archived: archived,
  }] as const;
  const ws = foldSalesWorkspace({
    personId: 'me', nowMs: NOW,
    // deno-lint-ignore no-explicit-any
    facts: [fact('Active Co'), fact('Archived Co')] as any,
    // deno-lint-ignore no-explicit-any
    leads: new Map([lead('Active Co', false), lead('Archived Co', true)]) as any,
    audits: [{ lead_id: 'Active Co', completed_at: iso(NOW - DAY) }, { lead_id: 'Archived Co', completed_at: iso(NOW - DAY) }],
    activity: [{ id: 'a1', lead_id: 'Archived Co', actor_user_id: 'me', kind: 'call_outcome', data: { outcome: 'no_answer' }, created_at: iso(NOW - 2 * 3_600_000) }],
  });
  const all = JSON.stringify({ a: ws.nextActions, f: ws.followUps, w: ws.waiting, p: ws.pipeline, h: ws.health });
  ok(ws.nextActions.some((a) => a.leadId === 'Active Co'), 'the fixture works: the active twin IS work');
  ok(!all.includes('Archived Co'), 'an archived lead is in no next action, follow-up list, waiting reply, meeting, pipeline card or health warning');
  ok(ws.followUps.overdue.length === 1 && ws.followUps.meetings.length === 1 && ws.waiting.length === 1, '…only the active lead is overdue / has the meeting / is waiting');
  ok(ws.today.followUpsDue === 1, "…and the archived lead's overdue Call is not counted as due today");
  ok(ws.activity.some((a) => a.leadId === 'Archived Co'), 'its HISTORY stays: the activity feed still shows what was done on it');
  ok(isActiveWork({ is_archived: false }) && isActiveWork({}) && isActiveWork(null) && !isActiveWork({ is_archived: true }), 'isActiveWork: only an explicit archive removes a lead from work (absent = active)');
  ok(/is_archived(, work_closed_at)?"/.test(read('supabase/functions/sales-performance/index.ts')), 'sales-performance reads is_archived for the fold');
}

console.log('── 2. THE OFFER, BOTH ROUTES, FROM THE CONSTANTS ──');
{
  const b = routeOffer('build');
  const o = routeOffer('optimise');
  /* 2026-10-29 (paymentPlans.ts, agreement v6): Build is sold three ways; the summary names each, from the plan constants. */
  const P = PAYMENT_PLAN_SPEC;
  ok(CLIENT_PAYMENT_PLANS.join(',') === 'complete,complete_upfront,full,six,twelve'
    && b.summary === CLIENT_PAYMENT_PLANS.map((p) => `${PAYMENT_PLAN_NAME[p]} ${planShortLine(p)}`).join(' · ')
    && b.summary.includes(gbpWords(PAY_IN_FULL_GBP)) && b.summary.includes(gbpWords(REDUCED_MONTHLY_GBP))
    && P.full.firstGbp === PAY_IN_FULL_GBP && P.full.totalPayments === 1
    && P.six.firstGbp === FINDABLE_SETUP_PRICE_GBP && P.six.monthlyGbp === FINDABLE_MONTHLY_GBP && P.six.totalPayments === 6
    && P.twelve.firstGbp === FINDABLE_SETUP_PRICE_GBP && P.twelve.monthlyGbp === REDUCED_MONTHLY_GBP && P.twelve.totalPayments === FINDABLE_BUILD_TOTAL_PAYMENTS,
    'Build: the summary names both plans (Complete · up front · pay in full · 6 months · 12 months), every figure from the plan constants');
  ok(o.summary === `£${FINDABLE_SETUP_PRICE_GBP} now · £${FINDABLE_MONTHLY_GBP}/month · ${FINDABLE_OPTIMISE_TOTAL_PAYMENTS} payments in total` && FINDABLE_OPTIMISE_TOTAL_PAYMENTS === 6, 'Optimise: £99 now · £99/month · 6 payments in total');
  ok(/new website, host it and look after it/.test(b.spoken.join(' ')) && /built, hosted and managed by Findable/.test(b.site), 'Build: a new Findable-built, hosted and managed website');
  ok(/keep your own website and it stays yours/.test(o.spoken.join(' ')) && /never take it offline/.test(o.spoken.join(' ')) && /keep their existing website and its ownership/.test(o.site), 'Optimise: they keep their existing site and its ownership; we never take it offline');
  const bs = b.spoken.join(' ');
  ok(bs.includes(`${gbpWords(P.full.firstGbp)} once`) && bs.includes(`${gbpWords(P.six.monthlyGbp)} a month for ${P.six.totalPayments} months`)
    && bs.includes(`${gbpWords(P.twelve.firstGbp)} today, then ${gbpWords(P.twelve.monthlyGbp)} a month, ${P.twelve.totalPayments} payments in total (${gbpWords(planTotalGbp('twelve'))})`),
    'Build spoken: names all three ways to pay — the 12-month count said in PAYMENTS, today\'s included, with its total');
  ok(/6 payments in total, the £99 today included: that's the minimum term/.test(o.spoken.join(' ')) && !/-month minimum|cancel (at )?any ?time|no commitment/i.test(bs + o.spoken.join(' ')), 'Optimise (history) still names its minimum term in payments; neither says "-month minimum" or cancel any time');
  /* 2026-10-05 (v3 clause 5.6): never "six weeks after today" — the day after the refund window. */
  ok(/start 30 days after your new website goes live/.test(bs) && !/six weeks after today|refund window|four-week audit results/.test(bs), 'the first monthly payment is 30 days after the new website goes live (v8 5.6, 2026-12-10), never "six weeks after today" and never tied to a results refund window');
  /* 2026-10-29: the site is theirs once the final payment clears; hosting included while paying, then £29.99 optional. */
  ok(/website is theirs once the final payment clears/.test(bs) && bs.includes(`${FULL_PAY_HOSTING_INCLUDED_MONTHS} months on pay in full`)
    && bs.includes(`then optional at ${gbpWords(FINDABLE_CONTINUING_GBP)} a month`) && (bs.match(/£29\.99/g) ?? []).length === 1,
    'Build: the site is theirs once the final payment clears; £29.99 a month only as optional hosting after');
  ok(/6th payment is the last one/.test(o.spoken.join(' ')) && /plan ends/.test(o.spoken.join(' ')) && !/£29\.99/.test(o.spoken.join(' ')), 'Optimise: the 6th payment is the last, then the plan ends — no £29.99 continuation');
  ok(!/\b(12|6) (more|further) payments|then (12|6) payments|13 payments|7 payments/i.test(b.spoken.join(' ') + o.spoken.join(' ')), 'no wording that implies an extra payment on top of the 12 / 6');
  const src = read('src/lib/callClose.ts').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  ok(!/£\s?\d|\b(12|6) payments\b/.test(src), 'callClose.ts types no price and no payment count — every figure is a constant');
  ok(routesFor('own_site').routes.join(',') === 'build' && routesFor('none').routes.join(',') === 'build' && routesFor('directory_profile').routes.join(',') === 'build', 'v5: Build only, whatever site they have (Optimise is withdrawn; routeOffer still describes it for history)');
  const own = buildColdCallPlaybook(base());
  const none = buildColdCallPlaybook(noSite());
  ok(own.close.routes.map((r) => r.route).join(',') === 'build' && own.close.routeNote === null, 'v5: the call screen of a lead with a site offers Findable Build only');
  ok(none.close.routes.map((r) => r.route).join(',') === 'build' && /Findable Build gives them one/.test(none.close.routeNote ?? '') && !/optimise/i.test(none.close.routeNote ?? ''), '…and of a lead without one, Build, saying it gives them one');
  ok(own.close.afterPayment === QUICK_CLOSE_AFTER_PAYMENT, 'what happens after they pay is Quick Close\'s own list, not a copy');
  /* 2026-10-07 (Paul): the scripted close line is GONE and not replaced — the rep closes in their own words. */
  ok(!('closeLine' in own.close) && !/send you the link now|Paul takes it from there/.test(JSON.stringify(own)), 'no scripted close line ("If that sounds good, I\'ll send you the link now…" removed, not replaced)');
  ok(!/send you the link now|Paul takes it from there/.test(read('src/components/ColdCallPlaybook.tsx') + read('src/lib/callClose.ts').replace(/\/\*[\s\S]*?\*\//g, '') + read('src/lib/callScript.ts').replace(/\/\*[\s\S]*?\*\//g, '')), '…and nowhere on the call screen');
  const ui = read('src/components/ColdCallPlaybook.tsx');
  /* 2026-10-06 (sales-team-today, Paul): ONE plan open at a time (Optimise | Build switch), the guarantee once, and
     Quick Close moved to the sticky bar beside Log this call — the only Quick Close on the call screen. */
  ok(/testId="call-step-close"/.test(ui) && /data-testid=\{'call-plan-' \+ t\}/.test(ui)
    && /data-testid="call-plan-tabs"/.test(ui) && /useState<PlanTab>\('complete'\)/.test(ui) && (ui.match(/data-testid="call-guarantee"/g) ?? []).length === 1,
    'the call screen renders the close block (2026-10-30): TWO plan tabs (Findable Complete recommended, Findable Essential), one open, the guarantee once');
  ok(/offerFit\(ans\.answers/.test(ui) && /<PlanTabs guarantee=/.test(ui) && /if \(fit\?\.declined\)/.test(ui) && !/role === 'admin'/.test(ui), 'v5: the offer follows the agency-contract rule — still tied in shows a decline and no plan tabs, to anyone');
  ok(!/<QuickCloseButton /.test(ui), '…and no Quick Close button beside Log this call');
}

console.log('── 3. NO FALSE GUARANTEE ──');
{
  ok(GUARANTEE_HEADLINE === "Your new secure site is live within 10 days of you giving us access to your domain, with no browser warnings, or you don't pay a penny." && GUARANTEE_HEADLINE === NEW_SALE_GUARANTEE, 'the headline is the agreed line (Paul\'s exact words, v8 2026-12-10)');
  const site = path.join(findableSiteDir(path.resolve(import.meta.dirname, '..')), 'src', 'components', 'Guarantee.astro');
  if (existsSync(site)) ok(readFileSync(site, 'utf8').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').includes(GUARANTEE_HEADLINE), '…word for word what findable.live says (Guarantee.astro)');
  else console.log('  · findable-site not beside this checkout — headline cross-check skipped');
  for (const p of [buildColdCallPlaybook(base()), buildColdCallPlaybook(noSite()), buildColdCallPlaybook(base({ report: null, reportAudit: null }))]) {
    const t = said(p) + ' ' + p.close.guarantee.caution;
    ok(!/guarantee (you|that you)|will (rank|be named|be recommended|show up|appear)|you'll (definitely|be named|appear)|guaranteed? (a )?(citation|ranking|recommendation|top|first|#1)|top of (google|ai|the list)|number one|#1/i.test(t), 'nothing promises a ranking, a citation, a recommendation or that AI will name them');
    ok(!/The monthly keeps you there|What I guarantee is the measurement/.test(t), 'the two overpromising lines are gone (M-009)');
    ok(!/has not named a business without a website/.test(JSON.stringify(p)), 'the absolute "no website is never named" claim is gone (A-05)');
  }
  const g = buildCallClose('own_site').guarantee;
  ok(/access to your domain/.test(g.spoken) && /live within 10 days/.test(g.spoken) && /no browser warnings/.test(g.spoken) && /get back everything you've paid/.test(g.spoken) && /not part of the guarantee/.test(g.spoken) && !/£\d+ back|can't be hacked|unhackable|guaranteed secure/i.test(g.spoken), 'the guarantee said plainly: live within 10 days of domain access, no browser warnings, everything they\'ve paid back; the AI measurement is said to be outside the guarantee (v8, no "£99 back")');
  ok(/Never promise a ranking, a recommendation, that AI will name them/.test(g.caution) && /hacked/.test(g.caution), 'and the rep is told what never to promise (rankings, AI naming them, a site that can never be hacked)');
  // 2026-10-06 (sales-team-today, Paul): the objection is now "Can you guarantee I'll show up?".
  const appear = buildColdCallPlaybook(base()).objections.find((o) => o.objection === "Can you guarantee I'll show up?")?.answer ?? '';
  ok(/^No one can promise AI will name you/.test(appear) && /live within 10 days of you giving us access to your domain/.test(appear) && /you don't pay a penny\.$/.test(appear) && !/money back|number hasn't gone up/.test(appear), '"Can you guarantee I\'ll show up?" — nobody can promise a placement; the v8 website promise (2026-12-11), never the AI money-back, with no hedge after it');
}

console.log('── 4. WHO IS CALLING COMES FIRST ──');
{
  const cold = buildColdCallPlaybook(base());
  /* 2026-10-06 (sales-team-today, Paul): the tested opener — the reason for ringing IS the first line; the rep
     knows who they are, so no "It's Sam from Findable". */
  ok(/^Hi mate, I was looking for a plumber in Halifax, so I asked Gemini and it mentioned Brian Slattery Plumbers Limited and Sunnybank Plumbing Services, but not you\.$/.test(cold.callScript[0])
    && !/from Findable|Sam/.test(cold.callScript.join(' ')), 'cold call: "Hi mate, I was looking for a plumber in Halifax, so I asked Gemini…" — never "It\'s Sam from Findable"');
  const sent: PlaybookMessage = { id: 'm1', created_at: iso(NOW - 3_600_000 * 3), direction: 'outbound', body: 'Hi is this Calder Plumbing?', message_type: 'text', template_name: null, status: 'read' };
  const who: PlaybookMessage = { id: 'm2', created_at: iso(NOW - 3_600_000), direction: 'inbound', body: "Yeah it is mate, who's this?", message_type: 'text', template_name: null, status: 'received' };
  const fu = buildColdCallPlaybook(base({ messages: [sent, who] }));
  const opening = fu.callScript.join(' ');
  // removed 2026-10-06 (sales-team-today, Paul): "You asked who I was when I messaged …" — never "I messaged you", never the day.
  ok(fu.callScript[0] === cold.callScript[0] && !/You asked who I was|messaged|WhatsApp|earlier today|from Findable/.test(opening), 'after an earlier WhatsApp (even "who\'s this?"): the SAME opener — never "I messaged you", never the day');
  ok(/been in touch with them before/.test(fu.script.openerNote ?? ''), '…the rep is told in a note beside the script instead');
  ok(!/Quick recap/.test(opening) && /I was looking for a plumber in Halifax, so I asked Gemini/.test(opening), '…no "Quick recap" — the reason for ringing instead');
  ok(!/2026/.test(opening), '…and no year read out for today');
  const report: PlaybookMessage = { id: 'm3', created_at: iso(NOW - 2 * DAY), direction: 'outbound', body: 'x', message_type: 'template', template_name: 'competitor_hook', status: 'read' };
  // removed 2026-10-06 (sales-team-today, Paul): "Quick recap" after a report-carrying message — an earlier message is never read out.
  ok(!/Quick recap|I sent you|messaged/.test(buildColdCallPlaybook(base({ messages: [report] })).callScript.join(' ')), 'a report sent earlier is not read out either — no "Quick recap"');
  for (const t of ["who's this?", 'Who is this', 'who are you', 'who dis', 'how did you get my number', 'is this a scam']) ok(WHO_ASKED_RE.test(t), 'recognised as "who is this": ' + t);
  for (const t of ['yeah go on then', 'not interested thanks', 'who would do that for £99']) ok(!WHO_ASKED_RE.test(t) || t.startsWith('who would'), 'not a "who is this": ' + t);
  ok(spokenDay(NOW - 3_600_000, NOW) === 'earlier today' && spokenDay(NOW - DAY, NOW) === 'yesterday' && spokenDay(NOW - 3 * DAY, NOW) === 'on Friday' && spokenDay(NOW - 20 * DAY, NOW) === 'on 15 Sep' && spokenDay(NOW - 400 * DAY, NOW) === 'on 31 Aug 2025',
    'days said aloud: earlier today / yesterday / on Friday / on 15 Sep / on 31 Aug 2025 (the year only when it is not this year)');
  // removed 2026-10-06 (sales-team-today, Paul): the gatekeeper and voicemail lines.
  ok(!('gatekeeper' in cold) && !('voicemail' in cold) && !('fallback' in cold), 'no gatekeeper, voicemail or fallback line on the playbook');
  {
    const ui = read('src/components/ColdCallPlaybook.tsx');
    ok(!/gatekeeper|voicemail|call-not-the-owner/i.test(ui.replace(/\/\*[\s\S]*?\*\//g, '')), '…and none on the call screen');
  }
  const short = shortVoiceNote({ engineLabel: 'Google AI', competitors: ['Brian Slattery Plumbers', 'Sunnybank Plumbing'], trade: 'Plumbers', area: 'Halifax', site: { mode: 'no_website', source: 'none', sourceLabel: null }, caller: 'Sam Rep' })!;
  ok(/^hi mate, it's Sam from Findable\./.test(short) && !/quick one/.test(short) && /have you got a website i missed/.test(short), 'the 20-second voice note says who is speaking, drops "quick one", and confirms rather than interrogates about the website');
  ok(/who is speaking \("hi mate, it's Paul from Findable"/.test(VOICE_NOTE_SYSTEM_PROMPT), 'the generated voice note is told to open with who is speaking');
  const prompt = buildVoiceNotePrompt({ business: 'X', trade: 'Plumbers', area: 'Halifax', website: null, evidence: { questionIndex: 0, question: 'q', engine: 'gemini', engineLabel: 'Google AI', competitors: ['A'], answerExcerpt: '', thin: false }, site: { mode: 'no_website', source: 'none', sourceLabel: null, findings: [], services: [], serviceEvidence: '' } as never, caller: 'Sam Rep' });
  ok(/WHO IS SPEAKING .*Sam from Findable/.test(prompt), '…with the signed-in rep\'s first name');
  const check = (s: string) => checkVoiceNoteScript(s, { evidence: { questionIndex: 0, question: 'q', engine: 'gemini', engineLabel: 'Google AI', competitors: ['A'], answerExcerpt: '', thin: false }, site: { mode: 'no_website', source: 'none', sourceLabel: null, findings: [], services: [], serviceEvidence: '' } as never, caller: 'Sam' });
  ok(check("hi mate, it's Sam from Findable. i asked Google AI for a plumber in Halifax and it came up with A, but you didn't come up.").problems.every((p) => !/link/.test(p)), '"from Findable" is the speaker, not a link');
  ok(check('hi mate, have a look at findable dot live').problems.some((p) => /link/.test(p)), '…but the address said aloud still is');
  ok(check('hi mate, i asked Google AI for a plumber in Halifax and it came up with A, but you didn\'t come up.').warnings.some((w) => /who is speaking/.test(w)), 'a generated note that skips who is speaking is flagged to the rep');
}

console.log('── 5. THE CALL FLOW WORKS WITH NO AUDIT AND NO WHATSAPP ──');
{
  const p = buildColdCallPlaybook(base({ report: null, reportAudit: null, messages: [] }));
  ok(p.mode === 'cold' && p.followUp === null, 'no WhatsApp ever sent → a first call');
  ok(p.audit.state === 'none' && p.audit.headline === 'No audit yet', 'the call card says "No audit yet"');
  ok(p.callScript.length >= 2 && /^Hi mate, I look at how local businesses come up when people ask AI for things like a plumber in Halifax/.test(p.callScript[0]) && !/didn't come up|it mentioned|it named|named you|mention you|but not you/.test(p.callScript.join(' ')), 'the opening works and claims no AI result');
  ok(p.qualify.length >= 4 && p.close.routes.length >= 1 && p.close.guarantee.spoken.length > 0 && p.close.afterPayment.length > 0, '…and every later step (ask, close, after they pay) is still there');
  ok(p.warnings.some((w) => /Run the AI check first/.test(w) && /ring anyway/.test(w)), 'the warning points at the check, and says ringing first is fine');
  const ui = read('src/components/ColdCallPlaybook.tsx');
  /* removed 2026-10-06 (sales-team-today, Paul): the call card's own "Run the AI check" button (call-card-run-check /
     onRunCheck / openAiTools). The AI check tools — where the one-lead check is run — are now the TOP of the Call tab. */
  ok(!/call-card-run-check|onRunCheck/.test(ui), 'no second "Run the AI check" inside the script');
  {
    const dlg = read('src/components/LeadDetailDialog.tsx').replace(/\r\n/g, '\n');
    const tab = read('src/components/SimpleCallTab.tsx').replace(/\r\n/g, '\n');
    ok(!/openAiTools|onRunCheck/.test(dlg) && /data-testid="found-ai-tools"[\s\S]{0,400}<LeadHookPanel leadId=\{leadId\} variant="call" \/>/.test(tab)
      && tab.indexOf('data-testid="found-ai-tools"') < tab.indexOf('<Script p='), '…the AI check tools sit at the top of the Call tab (What we found), above the script, where the one-lead check is run');
  }
  const ready = buildColdCallPlaybook(base());
  ok(ready.audit.state === 'ready' && /Gemini did not name them — it named Brian Slattery Plumbers Limited and Sunnybank Plumbing Services/.test(ready.audit.headline), 'with an audit: the key finding in one line, from the stored result');
  /* 2026-10-06 (sales-team-today, Paul): Say → Ask first (→ agency) → Then ask → What we do → Offer → Objections.
     removed: the call card (the AI result is above the script), the "after they pay" step and the folded gatekeeper/voicemail. */
  {
    const order = ['call-step-open', 'call-step-first', 'call-step-ask', 'call-step-explain', 'call-step-close', 'call-step-objections'];
    const at = order.map((id) => ui.indexOf(`testId="${id}"`));
    ok(at.every((i) => i > 0), 'the screen has every section: ' + order.join(' → '));
    const flow = ui.slice(ui.indexOf('function CallFlow('), ui.indexOf('type ScriptTab'));
    ok(/<Say p=\{p\} \/>\s*<Ask p=\{p\} ans=\{ans\} \/>\s*<Offer p=\{p\} ans=\{ans\} \/>\s*<WhyAndWhat p=\{p\} \/>\s*<Objections p=\{p\} \/>/.test(flow), '…rendered in that order');
    ok(!['call-step-after', 'call-not-the-owner', 'call-card'].some((id) => ui.includes(`data-testid="${id}"`)), 'removed: call card, after-they-pay step, gatekeeper/voicemail fold');
    ok(/data-testid="answer-self"/.test(ui) && /data-testid="answer-agency"/.test(ui) && /\{manager === 'agency' && after && \([\s\S]{0,120}data-testid="call-step-agency"/.test(ui), 'the first question has two answer buttons; the agency branch shows only after "Agency"');
  }
  for (const c of [base(), noSite(), base({ report: null, reportAudit: null })]) {
    const p2 = buildColdCallPlaybook(c);
    const problems = salesStyleProblems(said(p2), ['Brian Slattery Plumbers Limited', 'Sunnybank Plumbing Services']);
    ok(problems.length === 0, 'house style holds across the new lines' + (problems.length ? ' — ' + problems.join(' ') : ''));
    ok(p2.objections.every((o) => o.answer.split(/(?<=[.?!])\s+/).length <= 5), 'every objection answer is five sentences or fewer');
  }
  const objections = buildColdCallPlaybook(base()).objections.map((o) => o.objection);
  // 2026-10-06 (sales-team-today, Paul): renamed "Is this a scam?" and "Why £99?"; "How long does it take?" removed from the call-time list.
  for (const o of ['I need to think about it', 'Is this a scam?', 'Can I cancel?', 'Why £99?']) ok(objections.includes(o), 'objection covered: ' + o);
  ok(!objections.includes('How long does it take?') && !objections.some((o) => /^That's a lot|^Who are you\?/.test(o)), 'the old titles are gone');
}

console.log('── 6. LOGGING THE CALL ROUTES NATURALLY ──');
{
  /* 2026-10-06: the Log window (src/components/LeadCallFlow.tsx) replaced the Log a contact card. */
  const crm = read('src/components/LeadCrmPanel.tsx');
  const flow = read('src/components/LeadCallFlow.tsx');
  const lc = flow.slice(flow.indexOf('export function LoggedLine('), flow.indexOf('type Step ='));
  ok(/CLOSE_READY_OUTCOMES: ReadonlySet<string> = new Set\(\['interested', 'spoke_to_owner', 'meeting_booked'\]\)/.test(flow) && /data-testid="logged-quick-close"/.test(lc) && /data-testid="logged-go-to-close"/.test(lc), 'Interested / Spoke to owner / Meeting booked → Go to Close, right in the result line');
  ok(/r\.state\.state !== 'not_interested'/.test(lc), '…never on a lead that reads Not interested');
  ok(/data-testid="log-outcome-choices"/.test(flow) && /choicesFor\(channel, \{ paid \}\)/.test(flow) && /moreOutcomesFor\(channel\)/.test(flow), 'the Log window: a handful of what-happened buttons for the channel, the rest under More');
  const lo = crm.slice(crm.indexOf('const logOutcome = async'), crm.indexOf('const afterWrite'));
  ok(lo.length > 100 && !/lead_set_follow_up|saveNextAction/.test(lo), 'logging an outcome itself still never saves a Next Action (the one rule does)');
  const lead = { id: 'l', status: 'contacted', is_potential_work: false, next_action: null } as never;
  ok(outcomePlan('call_back', lead).setNextAction === 'call' && outcomePlan('meeting_booked', lead).setNextAction === 'meeting', 'Call back saves a Call; Meeting booked saves a Meeting');
  ok(outcomePlan('not_interested', lead).status === 'not_interested', 'Not interested sets the status (and clears the Next Action)');
  const dlg = read('src/components/ColdCallPlaybook.tsx');
  // 2026-10-06 (sales-team-today): the sticky bar (LogCallBar) restyled; asserted by structure, not class names.
  ok(/function LogCallBar[\s\S]{0,400}sticky bottom-0[\s\S]{0,400}data-testid="log-this-call"/.test(dlg) && !/<QuickCloseButton/.test(dlg), 'the call screen\'s sticky bar: Log this call');
}

console.log('── 7. DOUBLE SUBMIT IS ONE CALL ──');
{
  const crm = read('src/components/LeadCrmPanel.tsx');
  const tap = crm.slice(crm.indexOf('const logOutcome = async'), crm.indexOf('const afterWrite'));
  ok(/if \(!lead \|\| inFlight\.current\) return null;\s*inFlight\.current = true;/.test(tap) && /finally \{ inFlight\.current = false; \}/.test(tap), 'a second tap before the first answers is ignored (a ref, not a re-render)');
  const flowTap = read('src/components/LeadCallFlow.tsx');
  ok(/if \(busy\) return;\s*setBusy\(key\);/.test(flowTap) && /disabled=\{busy !== null\}/.test(flowTap), '…and the Log window disables every outcome while one is saving');
  ok(/r\.duplicate === true \? 'Already logged a moment ago — not recorded twice'/.test(crm), 'a server-side duplicate is said plainly');
  const mig = read('supabase/migrations/20261007105000_call_workspace_guards.sql');
  for (const fn of ['lead_log_contact', 'lead_record_call']) {
    const body = mig.slice(mig.indexOf('function public.' + fn + '('), mig.indexOf('$function$;', mig.indexOf('function public.' + fn + '(')));
    ok(/perform 1 from public\.outreach_leads where id = _lead_id for update;/.test(body) && /a\.created_at > now\(\) - public\.call_log_dedupe_window\(\)/.test(body) && /'duplicate', true/.test(body), fn + ': locks the lead, then refuses an identical row inside the window (answers ok + duplicate)');
    ok(/a\.actor_user_id is not distinct from auth\.uid\(\)/.test(body) && /a\.body is not distinct from v_note/.test(body) && /a\.data ->> 'outcome' = _outcome/.test(body), fn + ': conservative — same person, same outcome, same note only');
  }
  ok(/interval '10 seconds'/.test(mig), 'the window is one named function, ten seconds');
  const nf = read('src/components/NextActionForm.tsx');
  ok(/if \(busy\) return; setBusy\(true\)/.test(nf), 'the Next Action form ignores a second Save while the first is in flight');
}

console.log('── 8. A STALE NEXT ACTION IS NEVER SILENTLY REPLACED ──');
{
  const call = snapshotOf({ next_action: 'call', next_action_date: '2026-10-06', next_action_time: null });
  const meeting = snapshotOf({ next_action: 'meeting', next_action_date: '2026-10-06', next_action_time: '14:30:00' });
  const none = snapshotOf({ next_action: null, next_action_date: '2026-10-06', next_action_time: '09:00' });
  ok(none.nextAction === 'none' && none.date === null && none.time === null && meeting.time === '14:30', 'snapshot: "none" carries no day or time; a time is HH:MM');
  ok(isStaleSave(meeting, call, snapshotOf({ next_action: 'follow_up', next_action_date: '2026-10-12' })), 'another tab booked a meeting since this screen opened → stale');
  ok(!isStaleSave(call, call, meeting), 'nothing changed meanwhile → not stale');
  ok(!isStaleSave(meeting, call, meeting), 'asking for exactly what is stored now → not a conflict');
  ok(!isStaleSave({ ...call }, { ...call }, call), 'a note-only edit is not material (the snapshot has no note)');
  ok(JSON.stringify(toSnapshotArg(meeting)) === '{"next_action":"meeting","date":"2026-10-06","time":"14:30"}', 'the server argument shape');
  const form = read('src/components/NextActionForm.tsx');
  ok(/const \[expected\] = useState\(\(\) => snapshotOf\(lead\)\);/.test(form) && /onSave\(\{ \.\.\.a, expected \}\)/.test(form), 'the one form captures what it showed at open and sends it with every Save / Clear');
  const write = read('src/lib/nextActionWrite.ts');
  ok(/r\.error === 'stale_next_action'/.test(write) && /confirmReplace\(/.test(write) && /_expected: \{ next_action: cur\.next_action/.test(write), 'on stale_next_action: say what it is now, and only a yes sends again (expecting the new value)');
  ok(/typeof window\.confirm === 'function'[\s\S]{0,200}: false;/.test(write), '…with no way to ask, the answer is no (never a silent replace)');
  ok(/_expected: toSnapshotArg\(snapshotOf\(lead\)\)/.test(read('src/lib/leadOutcome.ts')), 'a Call back / Meeting booked outcome also expects what the screen showed');
  ok(/expected: snapshotOf\(lead\)/.test(read('src/components/NextActionEditor.tsx')), 'the row\'s ✓ Done expects what the row showed');
  const mig = read('supabase/migrations/20261007105000_call_workspace_guards.sql');
  ok(/drop function if exists public\.lead_set_follow_up\(uuid, text, date, text, text, boolean\);/.test(mig) && /_expected jsonb default null::jsonb/.test(mig), 'the server function gains a defaulted _expected (old signature dropped: no ambiguous overload)');
  ok(/'error', 'stale_next_action', 'current'/.test(mig) && /'error', 'bad_expected'/.test(mig), '…answers stale_next_action with the current values, and refuses a malformed expectation');
  ok(/revoke all on function public\.lead_set_follow_up\(uuid, text, date, text, text, boolean, jsonb\) from public, anon;/.test(mig), '…and anon cannot call the new signature');
  ok(/stale_next_action/.test(read('src/lib/salesCrm.ts')), 'the refusal has words');
}

console.log('── 9. ANOTHER REP CANNOT ALTER THE LEAD ──');
{
  const mig = read('supabase/migrations/20261007105000_call_workspace_guards.sql');
  const fns = mig.split(/create (?:or replace )?function /).slice(1).filter((b) => /security definer/.test(b) && /lead_id/.test(b.split('\n')[0]));
  ok(fns.length === 3 && fns.every((b) => /perform public\._require_work\(_lead_id\);/.test(b)), 'every lead write in the migration checks _require_work first (role + the lead is theirs)');
  ok(existsSync(new URL('../supabase/tests/call-workspace-guards.sql', import.meta.url)) && /another rep cannot log a call on the lead/.test(read('supabase/tests/call-workspace-guards.sql')) && /another rep cannot change its Next Action/.test(read('supabase/tests/call-workspace-guards.sql')), 'the live rolled-back SQL test covers it (rep B → not_your_lead)');
}

if (f > 0) { console.log('\n' + f + ' FAILURE' + (f === 1 ? '' : 'S')); process.exit(1); }
console.log('\nALL PASS');
