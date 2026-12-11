/* ════════════════════════════════════════════════════════════════════════════════════════════════
   Cold Call Playbook v1 (2026-09-23) — the assembly, and the promise that opening it spends nothing.

   Pinned here:
     1. The AI-first opening names REAL competitors when the stored answer has them, and names
        nobody when it does not — never a placeholder.
     2. Website findings come from siteFindings.ts (strongest first, with proof); a clean site says
        so honestly instead of padding.
     3. A junk / map-card / missing excerpt is not quoted.
     4. WhatsApp history makes it a FOLLOW-UP (no "never spoken" intro); none makes it a COLD call.
     5. No usable report → no link, said plainly.
     6. STRUCTURAL: the data hook and the panel contain no write, no invoke, no rpc — so opening the
        playbook cannot start an audit, a crawl, an Apify run, a model call or a send.
   ════════════════════════════════════════════════════════════════════════════════════════════════ */
import { readFileSync } from 'node:fs';
import {
  buildColdCallPlaybook,
  type PlaybookInput,
  type PlaybookMessage,
  type PlaybookReport,
} from '../src/lib/coldCallPlaybook.ts';
import { resolveSiteFindingsDetailed } from '../src/lib/siteFindings.ts';
import { CRAWL_CHECK_VERSION, type CrawlSignals } from '../src/lib/crawlCheck.ts';
import { SITE_EVIDENCE_VERSION, type SiteEvidence } from '../src/lib/siteEvidence.ts';
import { planSpoken } from '../src/lib/planTerms.ts';
import { NEW_SALE_GUARANTEE, PAYMENT_PLAN_SPEC, REDUCED_MONTHLY_GBP, gbpWords, plansSpoken, threeWaysSpoken } from '../src/lib/paymentPlans.ts';
import { FINDABLE_CONTINUING_GBP } from '../src/lib/findableOffer.ts';
import { salesStyleProblems } from '../src/lib/salesStyle.ts';
import { BRIDGE_LINE, DISCOVERY_QUESTIONS, FIRST_QUESTION, MAX_SPOKEN_FINDINGS, NO_STRONG_ISSUE_LINE } from '../src/lib/callScript.ts';

let f = 0;
const ok = (cond: unknown, msg: string) => {
  if (cond) console.log('  ✓ ' + msg);
  else { f++; console.log('  ✗ ' + msg); }
};

const NOW = Date.parse('2026-09-23T10:00:00Z');
const DAY = 86_400_000;

const CLEAN: CrawlSignals = {
  homeUrl: 'https://acmelocks.co.uk/', fetchFailed: false, searchBlocked: [], readableAs: 'OAI-SearchBot',
  clientRendered: { flagged: false, visibleChars: 4000, htmlBytes: 30000, appShell: false },
  missingH1: true, noJsonLd: true, duplicates: null, thinPages: 0,
};
const THIN: CrawlSignals = {
  ...CLEAN, thinPages: 1, thinPageUrls: ['https://acmelocks.co.uk/'],
  checkedPages: [{ url: 'https://acmelocks.co.uk/', kind: 'other', words: 82, hasH1: true, readable: true }],
};
const SITEMAP_EVIDENCE: SiteEvidence = {
  version: SITE_EVIDENCE_VERSION,
  findings: [{
    kind: 'sitemap_wrong_domain', severity: 5, certainty: 'observed', tier: 'A', pageUrl: null,
    evidence: { observed: ['https://old-acme-site.com/services'], source: 'https://acmelocks.co.uk/sitemap.xml', subject: 'acmelocks.co.uk', counted: { matched: 34, of: 40 } },
    summary: 'sitemap lists another domain',
  }],
};

const crawl = (signals: CrawlSignals, ageDays = 1, evidence: SiteEvidence | null = null) => ({
  result: { version: CRAWL_CHECK_VERSION, signals, ...(evidence ? { evidence, evidenceVersion: SITE_EVIDENCE_VERSION } : {}) },
  createdAtMs: NOW - ageDays * DAY,
});

const REAL_EXCERPT = 'Several local locksmith services operate in Royal Tunbridge Wells and cater to both commercial and domestic clients. Many offer 24/7 emergency response and free quotes for lock changes.';

const gapReport = (namedInstead: string[], answerExcerpt = REAL_EXCERPT): PlaybookReport => ({
  hook: {
    questionsTested: 2,
    gap: { question: 'locksmith for businesses in Tunbridge Wells UK', engineLabel: 'Gemini', namedInstead, answerExcerpt },
    tested: [],
  },
});

const base = (over: Partial<PlaybookInput> = {}): PlaybookInput => ({
  lead: { id: 'lead-1', business_name: 'Acme Locksmiths Tunbridge Wells', phone: '07700 900123', website: 'https://acmelocks.co.uk', category: 'Locksmith', derived_town: 'Tunbridge Wells', status: 'contacted' },
  reportAudit: { id: 'aud-1', short_code: 'jgwsvw', created_at: new Date(NOW - 1 * DAY).toISOString(), business_name: 'Acme Locksmiths Tunbridge Wells', business_type: 'Locksmiths', location_text: 'Tunbridge Wells' },
  report: gapReport(['LockRite Locksmiths Tunbridge Wells', 'LockFit Tunbridge Wells', 'TN Locksmith', 'S.J. Osborne & Son']),
  runCrawls: [],
  leadCrawl: crawl(THIN),
  messages: [],
  nowMs: NOW,
  ...over,
});

const allText = (p: ReturnType<typeof buildColdCallPlaybook>): string => JSON.stringify(p);

console.log('── 1. NOT NAMED + REAL COMPETITORS ──');
{
  const p = buildColdCallPlaybook(base());
  const opening = p.opening.join(' ');
  ok(p.mode === 'cold', 'no messages → NEW COLD CALL');
  // 2026-10-06 (sales-team-today, Paul): no "Hi, is that …?" check — the reason for ringing IS the opener.
  ok(/^Hi mate, I was looking for a locksmith in Tunbridge Wells, so I asked Gemini and it mentioned /.test(p.opening[0]) && !/is that|from Findable/i.test(opening),
    "opens with Paul's tested line: the search, the engine, the names (never \"is that …?\", never \"from Findable\")");
  ok(opening.includes('LockRite Locksmiths Tunbridge Wells') && opening.includes('LockFit Tunbridge Wells') && opening.includes('TN Locksmith'),
    'the opening names the first three REAL competitors from the stored answer');
  ok(!opening.includes('S.J. Osborne'), 'and only three — the fourth stays in the evidence box');
  ok(p.evidence.competitors.length === 4, 'the evidence box lists them all (up to the cap)');
  ok(/it mentioned .*, but not you\./.test(opening), 'says the business did not come up — the AI result leads');
  ok(!/build (you )?(a )?websites?/i.test(opening), 'the opening does NOT lead with "I build websites"');
  ok(p.evidence.question === 'locksmith for businesses in Tunbridge Wells UK' && p.evidence.engine === 'Gemini' && p.evidence.named === false,
    'the exact question, the engine and the result are shown');
  ok(p.reportUrl === 'https://findable.live/r/jgwsvw', 'the short report link is the one offered');
  ok(p.context.auditDate === '22 Sep 2026', 'the AI result carries its date');
}
{
  const p = buildColdCallPlaybook(base({ report: gapReport(['Acme Locksmiths', 'LockFit Tunbridge Wells']) }));
  ok(!p.evidence.competitors.some((n) => /^acme/i.test(n)), 'the business is never listed as its own competitor');
}

console.log('── 2. NOT NAMED + NO COMPETITORS ──');
{
  const p = buildColdCallPlaybook(base({ report: gapReport([]) }));
  const opening = p.opening.join(' ');
  ok(!/mentioned/i.test(opening), 'no "it mentioned …" when there are no names');
  ok(/didn't come up in the answer it gave/.test(opening), 'a safe line that needs no names');
  ok(p.evidence.competitors.length === 0 && /do not name any/.test(p.evidence.competitorsNote ?? ''), 'the evidence box says not to name anyone');
  ok(!/local firms|other businesses like|competitors such as/i.test(allText(p)), 'no generic stand-in for real names');
}

console.log('── 3. STRONG WEBSITE EVIDENCE ──');
{
  const p = buildColdCallPlaybook(base({ leadCrawl: crawl(THIN, 1, SITEMAP_EVIDENCE) }));
  ok(p.findings[0]?.kind === 'sitemap_wrong_domain', 'the sitemap-on-another-domain finding leads (the strongest, checkable one)');
  ok(p.findings[0].proof.some((l) => l.includes('https://old-acme-site.com/services')), 'its proof is the VERBATIM offending URL');
  ok(p.findings[0].proof.some((l) => l.includes('34 of 40')), 'with the count behind it');
  ok(p.findings.length <= 3, 'never more than three findings');
  /* 2026-10-15 (the ONE website check, src/lib/websiteCheck.ts): the explanation names the issue by its own title. */
  ok(p.explain.some((l) => /The main thing I noticed on your site: The list of your pages that Google reads points at a different website/.test(l)), 'the verbal explanation starts from the strongest finding');
  ok(p.explain.some((l) => /could be contributing/.test(l)), 'and is hedged — "could be contributing"');
  /* The WhatsApp {{6}} keeps its own (narrower) template rule; the strongest point is the same one. */
  /* 2026-10-22: resolveSiteFindingsDetailed judges freshness on the REAL clock (crawlCheck CRAWL_FRESH_MS, 30 days), not
     the playbook's fixed NOW — a crawl dated from NOW went stale at 10:00 UTC on 22 Oct and this check failed. Dated from
     today, so it tests the property (same strongest finding), never the calendar. */
  const wa = resolveSiteFindingsDetailed(true, [], { ...crawl(THIN, 1, SITEMAP_EVIDENCE), createdAtMs: Date.now() - DAY });
  ok(!!wa && wa.kinds[0] === p.findings[0]?.kind, 'the strongest finding is the one the WhatsApp site findings lead with too');
}
{
  const p = buildColdCallPlaybook(base());
  ok(p.findings[0]?.kind === 'thin_pages', 'a thin homepage leads the issues');
  ok(p.findings[0].proof.some((l) => l.includes('https://acmelocks.co.uk/')), 'its proof is the page it was read on');
  ok(p.findings[0].title === 'Homepage light on detail' && !/service page/.test(allText(p)),
    'a thin HOMEPAGE is called the homepage, never "one of the service pages"');
}
{
  const svc: CrawlSignals = { ...CLEAN, thinPages: 1, thinPageUrls: ['https://acmelocks.co.uk/lock-changes/'] };
  const p = buildColdCallPlaybook(base({ leadCrawl: crawl(svc) }));
  ok(p.findings.some((x) => x.kind === 'thin_pages' && x.title === 'Key pages light on detail' && x.proof.some((l) => l.includes('/lock-changes/'))), 'a thin SERVICE page is said as a key page, with the page');
}

console.log('── 4. NO STRONG WEBSITE EVIDENCE ──');
{
  /* 2026-10-15: a homepage with no main heading is a real, evidenced issue under the AI Visibility standard (headings);
     no structured data stays a MINOR point, never a finding read out. */
  const p = buildColdCallPlaybook(base({ leadCrawl: crawl({ ...CLEAN, missingH1: false }) }));
  ok(p.findings.length === 0, 'no structured data alone is NOT padded in as a finding');
  ok(/no serious issue/i.test(p.findingsNote ?? ''), 'it says so honestly');
  const h1 = buildColdCallPlaybook(base({ leadCrawl: crawl(CLEAN) }));
  ok(h1.findings.length === 1 && h1.findings[0].kind === 'missing_h1', 'a homepage with no H1 is one real issue, evidenced');
}
{
  const p = buildColdCallPlaybook(base({ leadCrawl: crawl(THIN, 45) }));
  ok(p.findings.length > 0 && p.context.crawlStale && p.warnings.some((w) => /more than 30 days old/.test(w)), 'a stale check is still shown everywhere the same, flagged as possibly out of date');
}
{
  const p = buildColdCallPlaybook(base({ leadCrawl: null }));
  ok(p.findings.length === 0 && /Nobody has checked this website yet/.test(p.findingsNote ?? '') && !/Crawl site/.test(p.findingsNote ?? ''), 'no crawl → says so plainly, with no pointer at an admin-only button');
}
{
  const p = buildColdCallPlaybook(base({ lead: { ...base().lead, website: null } }));
  ok(p.findings.length === 0 && /No website found/.test(p.findingsNote ?? ''), 'no website → no findings, and the right conversation');
}

console.log('── 5. MISSING / UNUSABLE EXCERPT ──');
{
  const p = buildColdCallPlaybook(base());
  ok(!!p.evidence.excerpt && p.evidence.excerpt.startsWith('Several local locksmith'), 'a real prose answer is quoted');
}
{
  const p = buildColdCallPlaybook(base({ report: gapReport(['LockFit Tunbridge Wells'], '') }));
  ok(p.evidence.excerpt === null && /No answer text/.test(p.evidence.excerptNote ?? ''), 'missing excerpt → none quoted, and said so');
}
{
  const map = '![](https://maps.gstatic.com/tactile/pane/default_geocode-1x.png) The Royal Locksmiths 5.0 stars rating Closes 10 PM';
  const p = buildColdCallPlaybook(base({ report: gapReport(['LockFit Tunbridge Wells'], map) }));
  ok(p.evidence.excerpt === null && /map card/.test(p.evidence.excerptNote ?? ''), 'a Gemini map card is not presented as a quote');
}

console.log('── 6. WHATSAPP HISTORY = FOLLOW-UP ──');
{
  const messages: PlaybookMessage[] = [
    { id: 'm1', created_at: '2026-09-19T16:00:07Z', direction: 'outbound', body: '[initial_contact]', template_name: 'initial_contact', status: 'read', message_type: 'template' },
    { id: 'm2', created_at: '2026-09-23T00:22:29Z', direction: 'inbound', body: 'Sorry mate I lost my phone', template_name: null, status: 'received', message_type: 'text' },
  ];
  const p = buildColdCallPlaybook(base({ messages }));
  const opening = p.opening.join(' ');
  ok(p.mode === 'follow_up', 'existing history → FOLLOW-UP');
  // Days are said the way a person says them (Session A A-04, 2026-10-04): 19 Sep, four days before NOW, is "on Saturday" — never the year.
  /* removed 2026-10-06 (sales-team-today, Paul): the script never says "I messaged you" or the day of the
     earlier message — the rep is told in a NOTE beside the script instead. */
  ok(!/messaged|WhatsApp|Saturday|on \w+day|2026/i.test(opening), 'the opening never mentions the earlier message or its day');
  ok(/^Hi mate, I was looking for /.test(p.opening[0]), 'a follow-up opens with the same tested line');
  ok(/been in touch with them before/.test(p.script.openerNote ?? ''), 'the rep is told, beside the script, that they have been in touch before');
  ok(buildColdCallPlaybook(base()).script.openerNote === null, '…and a first contact carries no such note');
  ok(p.followUp?.lastInbound?.text === 'Sorry mate I lost my phone', 'their last reply is surfaced');
  ok(!!p.followUp?.lastOutbound?.text && !/^\[initial_contact\]$/.test(p.followUp.lastOutbound.text), 'what was said is rendered as words, not a template slug');
  ok(/replied last/.test(p.followUp?.continuation ?? ''), 'a sensible continuation point');
  ok(p.followUp?.reportSentAt === null, 'no report link was sent — and it says so rather than implying one');
  ok(p.followUp!.sentCount === 1 && p.followUp!.receivedCount === 1, 'counts, not a transcript dump');
}
{
  const messages: PlaybookMessage[] = [
    { id: 'm1', created_at: '2026-09-19T16:00:00Z', direction: 'outbound', body: 'hi', template_name: 'competitor_hook', status: 'delivered', message_type: 'template' },
  ];
  const p = buildColdCallPlaybook(base({ messages }));
  ok(p.followUp?.reportSentAt === '2026-09-19T16:00:00Z', 'a report-carrying template is recognised as "report sent"');
  ok(/had a chance to look/.test(p.followUp?.continuation ?? ''), 'and the continuation asks whether they looked at it');
}

console.log('── 7. NO MESSAGE HISTORY = COLD CALL ──');
{
  const p = buildColdCallPlaybook(base({ messages: [] }));
  ok(p.mode === 'cold' && p.followUp === null && p.context.whatsappStatus === 'No WhatsApp contact yet', 'cold, with no follow-up box');
  const failedOnly: PlaybookMessage[] = [{ id: 'm1', created_at: '2026-09-19T16:00:00Z', direction: 'outbound', body: 'x', template_name: 'initial_contact', status: 'failed', message_type: 'template' }];
  const q = buildColdCallPlaybook(base({ messages: failedOnly }));
  ok(q.mode === 'cold' && /never delivered/.test(q.context.whatsappStatus), 'a send that never delivered is still a first contact');
}

console.log('── 8. NO USABLE PUBLIC REPORT ──');
{
  const p = buildColdCallPlaybook(base({ reportAudit: null, report: null }));
  ok(p.reportUrl === null && /No usable public report/.test(p.reportNote ?? ''), 'no link invented');
  ok(p.evidence.kind === 'none', 'no AI evidence claimed');
  ok(!/mentioned|didn't come up/.test(p.opening.join(' ')), 'the opening does not claim an AI result it does not have');
  ok(p.warnings.some((w) => /No AI result is stored/.test(w)), 'and warns before the call');
  const r = buildColdCallPlaybook(base({ reportAudit: null, report: null, auditRunning: true }));
  ok(/still running/.test(r.reportNote ?? ''), 'an audit in flight is named as such');
}

console.log('── 9. FRESHNESS ──');
{
  const p = buildColdCallPlaybook(base({ reportAudit: { ...base().reportAudit!, created_at: new Date(NOW - 50 * DAY).toISOString() } }));
  ok(p.context.auditStale && p.warnings.some((w) => /more than 30 days old/.test(w)), 'an old AI result is flagged');
  ok(!/ earlier,/.test(p.opening.join(' ')), 'and the opening stops saying "earlier"');
}

console.log('── 10. OFFER AND CLAIMS ──');
{
  const p = buildColdCallPlaybook(base({ leadCrawl: crawl(THIN, 1, SITEMAP_EVIDENCE) }));
  const text = allText(p);
  ok(p.offer.lines[0] === planSpoken(), 'the offer comes from planTerms.ts (v5: Findable Build, the one plan): ' + planSpoken());
  ok(p.offer.lines[1] === NEW_SALE_GUARANTEE && !/AI visibility or you get your money back/.test(text), 'the offer\'s second line is the v8 website guarantee (paymentPlans.ts NEW_SALE_GUARANTEE, both plans), never the old AI visibility one');
  /* 2026-10-29 (v6): three ways to pay, from threeWaysSpoken (constants). The 12-month plan is said in PAYMENTS;
     "6 months" is the name of a plan, never a minimum term in months. */
  ok(p.offer.monthly.includes(threeWaysSpoken()) && p.offer.monthly.includes(`${PAYMENT_PLAN_SPEC.twelve.totalPayments} payments in total`) && /Findable Build/.test(p.offer.monthly)
    && !/optimise|minimum term of \d+ months|-month minimum|cancel (at )?any ?time/i.test(p.offer.monthly) && !/check current offer/i.test(text),
    'v6: Build\'s three ways to pay from the constants (12-month plan in payments); no Optimise, no months-as-minimum-term, no cancel any time; no "check current offer"');
  ok(!/optimise/i.test(JSON.stringify(p.offer) + JSON.stringify(p.objections) + JSON.stringify(p.close.routes)), 'v5: nothing in the offer, the objections or the close sells, quotes or recommends Optimise');
  /* 2026-10-29: £29.99 appears ONLY as Build's optional hosting after the payments; £49.99 ONLY as the 12-month plan's monthly. */
  const cont = gbpWords(FINDABLE_CONTINUING_GBP).replace(/[.£]/g, (c) => '\\' + c);
  const contOk = new RegExp(cont + ' a month (for hosting and maintenance )?only if|optional at ' + cont + ' a month', 'g');
  const reduced = new RegExp('then ' + gbpWords(REDUCED_MONTHLY_GBP).replace(/[.£]/g, (c) => '\\' + c) + ' (a month|× ' + (PAYMENT_PLAN_SPEC.twelve.totalPayments - 1) + ')', 'g');
  const stripped = text.replace(contOk, '').replace(reduced, '');
  ok(FINDABLE_CONTINUING_GBP === 29.99 && REDUCED_MONTHLY_GBP === 49.99 && !/£9\.99/.test(text) && !/£29\.99|£49\.99/.test(stripped) && contOk.test(text),
    'no stale or invented price anywhere (£29.99 only as Build\'s optional hosting after; £49.99 only as the 12-month plan\'s monthly)');
  ok(!/Optimise[^.]*£29\.99|carries on at £29\.99 a month for monitoring/.test(text), 'Optimise is never followed by £29.99');
  ok(!/guarantee (you|that you)|will (rank|be named|show up)|you'll definitely/i.test(text), 'no guaranteed outcome anywhere');
  ok(!/is why you (don't|do not|aren't)|caused|because of your (site|website)/i.test(text), 'no website finding is stated as the cause');
  const objections = p.objections.map((o) => o.objection);
  /* 2026-10-06 (sales-team-today, Paul): the short list a rep can use DURING a call, exactly, in this order.
     The long 2026-09-30 list (website guy, rank on Google, SEO company, …) was removed deliberately. */
  const EXPECTED = ['Why £99?', 'How much is it?', 'I already have an agency', 'My agency controls the website / domain', 'I need to think about it',
    'Is this a scam?', 'Can I cancel?', "Can you guarantee I'll show up?", 'Why pay monthly?', 'Can you just improve my current website?', 'Just send me something', "I'm busy right now"];
  for (const o of EXPECTED) ok(objections.includes(o), 'objection covered: ' + o);
  ok(JSON.stringify(objections) === JSON.stringify(EXPECTED), 'the objection list is exactly the call-time list, in order');
  ok(!objections.some((o) => /Why six payments\?|What happens after\?|Why 12 payments\?/.test(o)), 'the objection list keeps its call-time shape (the old "Why 12 payments?" is gone)');
  const ans = (t: string) => p.objections.find((o) => o.objection === t)?.answer ?? '';
  /* v6 (2026-10-29): the minimum term is all the payments in the plan; hosting after only if they want it. */
  ok(/minimum term is all the payments in your plan, today's included/.test(ans('Can I cancel?')) && /Pay in full is one payment/.test(ans('Can I cancel?'))
    && /final payment clears the website is yours/.test(ans('Can I cancel?')) && !/6 if we work on yours|6th payment|optimise|cancel (at )?any ?time/i.test(ans('Can I cancel?'))
    && /only if you want it: you can cancel that with 30 days' notice/.test(ans('Can I cancel?')) && /everything you've paid/.test(ans('Can I cancel?')),
    '"Can I cancel?": the minimum term is every payment in the plan; the site theirs at the final payment; hosting only if they want it, cancellable with notice; no Optimise');
  ok(/not something we offer/.test(ans('Can you just improve my current website?')) && /keep your web address/.test(ans('Can you just improve my current website?')),
    '"Can you just improve my current website?": not offered — a new website, and they keep their web address');
  ok(/^There are two plans\./.test(ans('Why pay monthly?')) && ans('Why pay monthly?').includes(plansSpoken()) && ans('Why pay monthly?').includes(threeWaysSpoken()) && /On Essential only the way you pay changes/.test(ans('Why pay monthly?')),
    '"Why pay monthly?": two plans, Complete first, then Essential\'s three ways to pay (from the constants)');
  ok(/^No one can promise AI will name you/.test(ans("Can you guarantee I'll show up?")) && /live within 10 days/.test(ans("Can you guarantee I'll show up?")) && /you don't pay a penny\.$/.test(ans("Can you guarantee I'll show up?")),
    '"Can you guarantee …?": nobody can promise a placement; the v8 website promise (2026-12-11)');
}

console.log('── 11. OPENING THE PLAYBOOK TRIGGERS NOTHING ──');
{
  const read = (p: string) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
  const files = ['src/hooks/useColdCallPlaybook.ts', 'src/components/ColdCallPlaybook.tsx', 'src/lib/coldCallPlaybook.ts'];
  for (const file of files) {
    const src = read(file).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    ok(!/functions\s*\.\s*invoke|\.rpc\s*\(/.test(src), file + ': no edge-function invoke, no rpc (no audit, crawl, Apify, model or send)');
    ok(!/\.(insert|update|upsert|delete)\s*\(/.test(src), file + ': no database write');
    ok(!/\bfetch\s*\(/.test(src), file + ': no raw fetch');
    ok(!/create-ai-audit|crawl-check|send-whatsapp|process-whatsapp|openai|apify/i.test(src), file + ': names no spending endpoint');
  }
  /* 2026-10-07: the call screen SAVES the answers the rep taps (who runs the site, the contract, jobs, areas, the
     decision maker) — through fn quick-close's save / save_call only, on a tap or a blur, never on open. */
  {
    const ui = read('src/components/ColdCallPlaybook.tsx').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    const calls = [...ui.matchAll(/invokeEdge\(\s*'([a-z-]+)'/g)].map((m) => m[1]);
    ok(calls.length > 0 && calls.every((c) => c === 'quick-close'), 'the call screen talks only to fn quick-close');
    ok(/mode: 'save', answers:/.test(ui) && /mode: 'save_call', quiet: true, call:/.test(ui) && !/mode: '(generate_link|share_link|send_to_paul)'/.test(ui), '…only to save answers (never a link, a share or a send)');
    ok(!/useEffect\([^)]*\b(saveAnswer|saveCall)\b/.test(ui), '…and never on open (no save inside an effect)');
  }
  const hook = read('src/hooks/useColdCallPlaybook.ts');
  ok((hook.match(/\.select\(/g) ?? []).length >= 5, 'the loader is SELECTs');
  ok(/enabled:\s*enabled && !!leadId/.test(hook), 'and loads only while the panel is open');
  const inbox = read('src/pages/Inbox.tsx');
  const outreach = read('src/components/OutreachTable.tsx') + read('src/components/LeadDetailDialog.tsx');
  ok(!/<ColdCallPlaybookButton/.test(inbox) && /Prospect/.test(inbox),
    'Inbox: no second copy of the script on the header (UI cleanup 2026-09-29) — the Prospect button opens the workspace whose Scripts tab is the same panel');
  ok(/Send WhatsApp message[\s\S]{0,1800}setPlaybookLeadId\(lead\.id\)/.test(read('src/components/OutreachTable.tsx')),
    'Outreach: an icon beside the contact buttons');
  ok(/ColdCallPlaybookSheet/.test(outreach) && /SimpleCallTab/.test(outreach), 'Outreach opens the same shared panel (the row sheet, and inline in the prospect workspace Scripts tab)');
}

console.log('── 12. SIMPLIFIED PLAYBOOK (Paul, 2026-09-27) ──');
{
  // ONE call script, built from the pieces, nothing invented.
  const p = buildColdCallPlaybook(base({ leadCrawl: crawl(THIN, 1, SITEMAP_EVIDENCE) }));
  const script = p.callScript.join(' ');
  ok(p.callScript.length >= 4 && /^Hi mate, I was looking for /.test(p.callScript[0]), "the call script is one read that opens with Paul's tested line (2026-10-06)");
  ok(script.includes('LockRite Locksmiths Tunbridge Wells') && script.includes('LockFit Tunbridge Wells') && script.includes('TN Locksmith') && !script.includes('S.J. Osborne'),
    'it names the first three competitors from THAT result, no more');
  ok(/Hi mate, I was looking for a locksmith in Tunbridge Wells, so I asked Gemini and it mentioned/.test(script), 'it names the engine that was actually asked (Gemini is said as Gemini), and the search plainly');
  /* 2026-10-15 (Paul): the website issues are a LIST — one short line each, the strongest first — never a sentence. */
  /* 2026-10-19 (Paul): "I looked into why this could be happening and I found an issue / multiple issues with your site…". */
  ok(/I looked into why this could be happening and I found (?:an issue|multiple issues) with your site that could be preventing you from being recommended\./.test(script) && !/a few potential reasons/.test(script)
    && p.script.found.lines[0] === 'The list of your pages that Google reads points at a different website'
    && !/that's why/i.test(script), 'it carries the real issues (strongest first) as short lines, never "that\'s why"');
  ok(p.script.found.lines.length <= 5, 'never more than CALL_SCRIPT_ISSUE_LINES issue lines shown; the rest on a tap');
  void MAX_SPOKEN_FINDINGS;
  // Plain words, not "AI visibility" (Session A, 2026-10-04: jargon to a plumber).
  ok(script.includes(BRIDGE_LINE) && !/AI visibility/.test(script), 'the Findable line (BRIDGE_LINE) is inside the script, in plain words');
  /* removed 2026-10-06 (sales-team-today, Paul): the "Is now OK …?" line and the report fallback ("I'll WhatsApp
     you the report") — the script ends on the offer to explain, and `fallback` is gone from the playbook. */
  ok(/I'm happy to explain what I'd change to give you a better chance of showing up in those answers\.$/.test(script) && !('fallback' in p) && !/If they'd rather|Is now OK/.test(script),
    'it ends on the offer to explain; there is no fallback line');
  ok(!('gatekeeper' in p) && !('voicemail' in p), 'removed 2026-10-06 (sales-team-today, Paul): no gatekeeper and no voicemail lines');
  ok(JSON.stringify(p.qualify) === JSON.stringify([FIRST_QUESTION, ...DISCOVERY_QUESTIONS]) && FIRST_QUESTION === 'Do you manage the website yourself, or does an agency do it?',
    'the questions: FIRST_QUESTION always first, then the discovery questions');
  {
    const clean = buildColdCallPlaybook(base({ leadCrawl: crawl({ ...CLEAN, missingH1: false }) }));
    ok(clean.script.found.lines.length === 0 && /say nothing about the site/.test(clean.script.found.note ?? '') && /do not invent one/.test(clean.script.found.note ?? '') && clean.script.found.checklist === null && clean.script.opener.length === 1,
      'completed, no serious site issue → NOTHING said about the site, no "why" line, no checklist (Paul, 2026-10-19), no invented fault');
    void NO_STRONG_ISSUE_LINE;
  }
  ok((script.match(/but not you/g) ?? []).length === 1, 'the AI miss is said once, not repeated as a separate explanation');

  // Follow-up: picks up where it left off.
  const msgs: PlaybookMessage[] = [
    { id: 'm1', created_at: new Date(NOW - 3 * DAY).toISOString(), direction: 'outbound', body: 'Hi', message_type: 'text', template_name: null, status: 'read' },
    { id: 'm2', created_at: new Date(NOW - 2 * DAY).toISOString(), direction: 'inbound', body: 'Yeah go on then', message_type: 'text', template_name: null, status: 'received' },
  ];
  const fu = buildColdCallPlaybook(base({ messages: msgs }));
  // removed 2026-10-06 (sales-team-today, Paul): the follow-up script no longer refers to the WhatsApp or their reply.
  ok(fu.mode === 'follow_up' && /^Hi mate, I was looking for /.test(fu.callScript[0]) && !/WhatsApp|messaged|getting back to me/.test(fu.callScript.join(' ')) && /been in touch/.test(fu.script.openerNote ?? ''),
    'follow-up: the same opener — no WhatsApp, no "getting back to me"; the rep gets a note instead');

  // A directory profile is not their website.
  const prof = buildColdCallPlaybook(base({
    lead: { id: 'lead-fb', business_name: 'Firebeard Electrical', phone: '07700 900456', website: 'https://tradehq.co.uk/firebeardelectrical', category: 'Electrician', derived_town: 'Shrewsbury', status: 'replied' },
    reportAudit: { id: 'aud-fb', short_code: 'abcdef', created_at: new Date(NOW - DAY).toISOString(), business_name: 'Firebeard Electrical', business_type: 'Electricians', location_text: 'Shrewsbury' },
    report: { hook: { questionsTested: 1, gap: { question: 'emergency electrician in Shrewsbury UK who can come today', engineLabel: 'Google AI', namedInstead: ['Able Group (Shrewsbury Service)', 'Shrewsbury Emergency Electricians', 'Whitfield Plumbing & Electrical'], answerExcerpt: REAL_EXCERPT }, tested: [] } },
    leadCrawl: crawl(THIN),
  }));
  ok(prof.site.source === 'directory_profile' && prof.site.label === 'TradeHQ', 'a TradeHQ website is classified as a directory profile');
  ok(prof.findings.length === 0 && /only a TradeHQ profile/.test(prof.findingsNote ?? ''), 'its crawl is never offered as website findings');
  const ps = prof.callScript.join(' ');
  ok(/could only find your TradeHQ profile/.test(ps) && !/your site|your website is/i.test(ps.replace(/website of your own|one of your own/g, '')), 'the script says "just your TradeHQ profile", never "your site"');
  // "My website is fine" objection removed 2026-10-06 (sales-team-today, Paul); the profile truth now lives in what we found.
  ok(prof.script.found.lines.some((l) => /belongs to TradeHQ/.test(l)) && /Never call the profile their website/.test(prof.script.found.note ?? ''), 'what we found says truthfully that the profile page is TradeHQ\'s');
  ok(ps.includes('Able Group (Shrewsbury Service)') && /asked Gemini/.test(ps), 'the profile lead keeps its exact engine and competitors');

  // "How much" is the canonical offer sentence itself (2026-10-06); 2026-10-29 it names all three ways to pay.
  const howMuch = p.objections.find((o) => o.objection === 'How much is it?')?.answer ?? '';
  ok(howMuch === planSpoken() && howMuch.includes(threeWaysSpoken()) && /12 payments in total/.test(howMuch) && !/optimise/i.test(howMuch) && /£29\.99 a month for hosting and maintenance only if you want us to keep looking after it/.test(howMuch),
    '"How much is it?" names Findable Build three ways to pay, £29.99 after only if they want hosting (v6)');
  ok(/Once your final payment clears the site's yours/.test(howMuch) && /site is theirs once the final payment clears/.test(p.offer.monthly) && /final payment clears the website is yours/.test(p.objections.find((o) => o.objection === 'Can I cancel?')?.answer ?? ''),
    'the ownership line: on Build the site is theirs once the final payment clears');

  // The panel: the new hierarchy, the old A–H headings gone.
  const ui = readFileSync(new URL('../src/components/ColdCallPlaybook.tsx', import.meta.url), 'utf8');
  /* 2026-10-06 (sales-team-today, Paul): SCAN → SAY → ASK → LOG → CLOSE. The sections a rep glances at mid-call. */
  for (const t of ['title="Call script"', 'title="Ask first"', 'title="Then ask"', 'title="What we do"', 'title="Offer"', 'title="Objections"', "'Call script'", "'Voice note'"]) ok(ui.includes(t), 'panel shows: ' + t);
  /* removed 2026-10-06 (sales-team-today, Paul): the second copy of the AI result (AI opportunity / Audit evidence /
     report links), "What I'd talk about", "Questions they may ask", the source links and the coaching blocks. */
  for (const t of ['AI opportunity', "What I'd talk about", 'Questions they may ask', 'Audit evidence', 'Open report', 'Copy report link',
    'CallEvidence', 'AiOpportunity', 'TalkAbout', 'AuditEvidence', 'ReportLinks', 'WhyItMatters(', 'function WhatWeDo', 'HowWeBuild', 'SourceNote', 'VoiceCoaching']) ok(!ui.includes(t), 'removed block gone: ' + t);
  for (const t of ['How to explain it', 'Transition to Findable', 'Offer / next step', 'letter="A"']) ok(!ui.includes(t), 'old block gone: ' + t);
  ok(!/<a [^>]*href=\{?["'`]?https?:/.test(ui.replace(/href=\{'tel:'/g, '')) && !/\.sourceUrl|source\.url/.test(ui), 'removed 2026-10-06 (sales-team-today, Paul): no research source links on the call screen');
  // removed 2026-10-06 (sales-team-today, Paul): the LinkedIn and Email tabs — only Call script and Voice note remain.
  ok(/const tabs: Array<\[ScriptTab, string\]> = \[\['call', 'Call script'\], \['voice', 'Voice note'\]\];/.test(ui) && /type ScriptTab = 'call' \| 'voice';/.test(ui) && !/'linkedin'|'email'/.test(ui),
    'the script tabs are exactly Call script and Voice note (no LinkedIn, no Email)');
  /* 2026-10-19 (Paul): the voice note is BUILT from the same playbook (voiceNoteFromCall.ts) — no generating, no edge call. */
  {
    const vn = readFileSync(new URL('../src/components/VoiceNoteScriptButton.tsx', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    /* 2026-10-23: the Inbox dialog generates (GeneratedVoiceNote); the call screen's tab is still the instant playbook note. */
    const callTab = vn.includes('export function GeneratedVoiceNote') ? vn.slice(vn.indexOf('export function VoiceNoteFromCall'), vn.indexOf('export function GeneratedVoiceNote')) : '';
    ok(/\{tab === 'voice' && <VoiceNoteScriptBody leadId=\{leadId\} playbook=\{p\} \/>\}/.test(ui) && /voiceNoteFromCall\(p\)/.test(callTab) && !!callTab && !/invokeEdge|voice-note-script'|functions\.invoke/.test(callTab),
      'the Voice note tab shows the note built from the call script\'s playbook (no model call, no edge function)');
  }
  /* The AI result is no longer inside the playbook body: it is the ONE summary above it (LeadHookPanel 'call' →
     HookVisibilityView), which still reads the Inbox card's scored results and labels an older check. */
  ok(!/useHookVisibility\(leadId\)/.test(ui), 'the inline playbook carries no second copy of the AI result');
  {
    const hv = readFileSync(new URL('../src/components/HookVisibilityView.tsx', import.meta.url), 'utf8');
    ok(/score\.shape !== 'six'/.test(hv) && /Older quick check/.test(hv) && /variant\?: 'inline' \| 'call'/.test(hv), 'the AI result above the script (HookVisibilityView, variant call) labels an older check format');
  }
  ok(/const \[open, setOpen\] = useState<number \| null>\(null\);/.test(ui) && /aria-expanded=\{open === i\}/.test(ui) && /data-testid="objection-answer"/.test(ui),
    'objections are closed until opened, one answer open at a time');
  ok(!/onSend|doSend|send-whatsapp/.test(ui), 'the panel has no send action');
  const vn = readFileSync(new URL('../src/components/VoiceNoteScriptButton.tsx', import.meta.url), 'utf8');
  ok(/export function VoiceNoteScriptBody/.test(vn) && /<GeneratedVoiceNote leadId=\{leadId\} \/>/.test(vn), 'the call tab keeps the playbook body; the Inbox dialog writes the next thing to say (Paul, 2026-10-23)');
}

console.log('── 13. HOUSE STYLE (Paul, 2026-09-30) ──');
{
  const cases = [
    base({ leadCrawl: crawl(THIN, 1, SITEMAP_EVIDENCE) }),
    base({ report: gapReport([]) }),
    base({ report: null }),
    base({ lead: { id: 'lead-n', business_name: 'No Site Locks', phone: '07700 900999', website: null, category: 'Locksmith', derived_town: 'Tunbridge Wells', status: 'new' }, leadCrawl: null }),
    base({ reportAudit: { id: 'aud-old', short_code: 'oldold', created_at: new Date(NOW - 60 * DAY).toISOString(), business_name: 'Acme Locksmiths Tunbridge Wells', business_type: 'Locksmiths', location_text: 'Tunbridge Wells UK' } }),
    base({ messages: [{ id: 'm1', created_at: new Date(NOW - 3 * DAY).toISOString(), direction: 'outbound', body: 'Hi', message_type: 'text', template_name: null, status: 'read' }] }),
  ];
  const rivals = ['LockRite Locksmiths Tunbridge Wells', 'LockFit Tunbridge Wells', 'TN Locksmith', 'S.J. Osborne & Son'];
  for (const [i, input] of cases.entries()) {
    const p = buildColdCallPlaybook(input);
    const said = p.callScript.join(' ') + ' ' + p.objections.map((o) => o.answer).join(' ');
    const problems = salesStyleProblems(said, rivals);
    ok(problems.length === 0, 'case ' + (i + 1) + ': no filler, no fake rapport' + (problems.length ? ' — ' + problems.join(' ') : ''));
    ok(!/Have you got a minute|How are you|caught you at a bad time|I came across/i.test(said), 'case ' + (i + 1) + ': no permission-asking before the reason for ringing');
    ok(!/\bUK\b/.test(p.callScript.join(' ')) && !/for businesses in/.test(p.callScript.join(' ')), 'case ' + (i + 1) + ': the search is said as trade + town, never the audit query (no "UK", no qualifiers)');
    // 2026-10-06 (sales-team-today, Paul): no name first — the reason for ringing IS the first line.
    ok(/^Hi mate, I (was looking for|look at how)/.test(p.callScript[0] ?? ''), 'case ' + (i + 1) + ': the reason for ringing IS the first line (no name, no company, no earlier message)');
    ok(!/from Findable|I messaged you|quicker to explain on the phone/i.test(said) && !/WhatsApp/.test(p.callScript.join(' ')) && !/\b(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\b/.test(p.callScript.join(' ')),
      'case ' + (i + 1) + ': never "from Findable", "I messaged you", a weekday or "quicker to explain on the phone"');
    ok(p.objections.every((o) => o.answer.split(/(?<=[.?!])\s+/).length <= 5), 'case ' + (i + 1) + ': every objection answer is five sentences or fewer');
    ok(!/\bi asked\b/.test(p.callScript.join(' ')), 'case ' + (i + 1) + ': "I" is never lower-cased mid-sentence');
    ok(p.callScript.every((l) => l.length <= 320), 'case ' + (i + 1) + ': no line of the script runs past ~50 words');
  }
}

if (f > 0) { console.log('\n' + f + ' FAILURE' + (f === 1 ? '' : 'S')); process.exit(1); }
console.log('\nALL PASS');
