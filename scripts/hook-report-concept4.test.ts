/* ════════════════════════════════════════════════════════════════════════════════════════════════
   CONCEPT 4 · HOOK AUDIT HYBRID — the six-answer quick report (Paul, 2026-10-06).

   Pins: the answer clean-up (map/listing chrome removed, the AI's own words kept, never a word
   written), the ~500-character excerpt and its fallback, 3 × 2 = 6 scoring, the rival count across
   the misses (normalised, de-duplicated, withheld runs give no count), the website states, the 6/6
   positive state, the CTA/footer left exactly as every other hook report prints it, and every other
   report type untouched by the new layout.
   The fixtures below are SHAPED like real stored answers (measured on the 20 six-answer hooks); the
   business names are invented.
   ════════════════════════════════════════════════════════════════════════════════════════════════ */
import { answerExcerpt, cleanAnswerBlocks } from '../src/lib/answerText.ts';
import { buildReportData } from '../src/lib/auditReport.ts';
import { renderReportHtml as renderReportHtmlLive, quickEngineTone, quickReplyOrder, ownNameVariants, QUICK_ANSWER_CHARS, QUICK_MAX_RIVALS } from '../src/lib/aiAuditReportHtml.ts';
const renderReportHtml = (d: Parameters<typeof renderReportHtmlLive>[0]) => renderReportHtmlLive(d, { sixAnswerQuickLayout: true }); // Concept 4 is switched off in production; these tests fence the preserved page
import { initialHookStateV2 } from '../src/lib/hookScore.ts';
import { buildHookReportSummary, countDistinctBusinesses, normaliseRivalName } from '../src/lib/hookAudit.ts';
import { NEW_SALE_GUARANTEE, V8_CLAIM_SENTENCE } from '../src/lib/paymentPlans.ts';
import { buildFaultLines, isGenericSchemaGap } from '../src/lib/crawlCheck.ts';
import type { SiteEvidenceFinding } from '../src/lib/siteEvidence.ts';

let failures = 0;
function ok(cond: unknown, label: string) { if (!cond) failures++; console.log(`${cond ? 'PASS' : 'FAIL'} ${label}`); }
const text = (html: string) => html.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ')
  .replace(/&#39;|&rsquo;/g, '’').replace(/&amp;/g, '&').replace(/&hellip;/g, '…').replace(/&#10005;/g, '✕').replace(/&#10003;/g, '✓').replace(/\s+/g, ' ');

/* ── Real-shaped answers ─────────────────────────────────────────────────────────────────────── */
const GEMINI_MAP = [
  '![](https://maps.gstatic.com/tactile/pane/default_geocode-1x.png) ',
  '',
  'Ridge Roofing Ltd',
  '',
  '4.8 stars rating 4.8 ![](https://www.gstatic.com/gemini/maps/star.png)   · £1-£3,000',
  '',
  '📍 Roofing contractor',
  '',
  'Closed · Opens 9:00 AM Thu',
  '',
  'Ridge Roofing Ltd Click to open side panel for more information is a professional roofing contractor in Leeds, providing commercial and residential roof repairs.',
  '',
  '*   **Services Offered:** Handles general roof repairs, maintenance, and full installations.',
  '    ',
  '*   **Location:** Based on Park Road, offering local expertise across the area.',
  '',
  'ridgeroofing.co.uk',
  '',
  '![](https://maps.gstatic.com/tactile/pane/default_geocode-1x.png) ',
  '',
  'Slate Masters',
  '',
  '4.9 stars rating 4.9 ![](https://www.gstatic.com/gemini/maps/star.png)  ',
  '',
  '📍 Roofing contractor',
  '',
  'Open',
  '',
  'Slate Masters Click to open side panel for more information operates around the clock, making it a reliable option for urgent or out-of-hours repairs in north Leeds and the surrounding villages, with a strong local reputation for fast response.',
].join('\n');
const CHATGPT_STRIP = '*   Map data is currently unavailable![](https://images.openai.com/static-rsc-1/abc) **Ridge Roofing Ltd** 4.9Roofing contractorOpen![](https://images.openai.com/static-rsc-1/def) **Slate Masters** 5.0Roofing contractorOpen\n    \n    If you need a roofer in Leeds, these are well-reviewed local options:\n    \n    *   Ridge Roofing Ltd — **24/7**, Leeds LS6. **0113 000 0000** \\[1\\]\n        \n    *   Slate Masters — strong reviews for leak repairs.\n        \n    \n    ### My practical shortlist\n    \n    Get **3 quotes** before you decide.';
const MAP_ONLY = '![](https://maps.gstatic.com/x.png)\n\nRidge Roofing Ltd\n\n4.8 stars rating 4.8 ![](https://www.gstatic.com/gemini/maps/star.png)\n\n📍 Roofing contractor\n\nOpen';

/* ── A. Clean-up: chrome removed, words kept ─────────────────────────────────────────────────── */
{
  const ex = answerExcerpt(GEMINI_MAP, QUICK_ANSWER_CHARS)!;
  const joined = ex ? ex.blocks.map((b) => b.text).join(' ') : '';
  ok(!!ex, 'A: a map-heavy Google AI answer is CLEANED, not discarded');
  ok(!/click to open side panel/i.test(joined), 'A: "Click to open side panel" removed');
  ok(!/stars? rating|gstatic|📍|Opens 9:00|^Open$/i.test(joined) && !ex.blocks.some((b) => /^(open|closed)\b/i.test(b.text)), 'A: ratings, map pins, open/closed lines and images removed');
  ok(!/ridgeroofing\.co\.uk/.test(joined), 'A: a bare source-domain chip is removed');
  ok(/is a professional roofing contractor in Leeds, providing commercial and residential roof repairs\./.test(joined), 'A: the real sentence is preserved word for word');
  ok(/Ridge Roofing Ltd is a professional/.test(joined), 'A: the business name is preserved (the card title above it is dropped, not the name in the sentence)');
  ok(ex.blocks.filter((b) => b.text === 'Ridge Roofing Ltd').length === 0, 'A: the listing title line is not duplicated');
  ok(ex.blocks.some((b) => b.kind === 'li' && /^Services Offered: Handles general roof repairs/.test(b.text)), 'A: bullets keep their words, markdown bold removed');
  const gpt = answerExcerpt(CHATGPT_STRIP, QUICK_ANSWER_CHARS)!;
  const gj = gpt.blocks.map((b) => b.text).join(' ');
  ok(!/Map data is currently unavailable|images\.openai|4\.9Roofing/.test(gj), 'A: ChatGPT’s map strip is removed');
  ok(/If you need a roofer in Leeds, these are well-reviewed local options:/.test(gj) && !/\[1\]/.test(gj), 'A: ChatGPT prose kept, citation markers removed');
  /* No fabrication: every word of every excerpt exists in the stored answer. */
  for (const [label, raw] of [['Google AI', GEMINI_MAP], ['ChatGPT', CHATGPT_STRIP]] as const) {
    const e = answerExcerpt(raw, QUICK_ANSWER_CHARS)!;
    const rawWords = new Set(raw.toLowerCase().match(/[a-z0-9£]+/g) ?? []);
    const extra = e.blocks.flatMap((b) => b.text.toLowerCase().match(/[a-z0-9£]+/g) ?? []).filter((w) => !rawWords.has(w));
    ok(extra.length === 0, `A: ${label} excerpt adds no word that is not in the stored answer${extra.length ? ` (${extra.join(', ')})` : ''}`);
  }
}

/* ── B. Length, cut and fallback ─────────────────────────────────────────────────────────────── */
{
  const long = Array.from({ length: 30 }, (_, i) => `Sentence number ${i + 1} describes a local roofer and the repairs they handle across the city.`).join(' ');
  const ex = answerExcerpt(long, 500)!;
  const len = ex.blocks.reduce((t, b) => t + b.text.length, 0);
  ok(len <= 500 && len > 200, `B: the excerpt is about 500 characters (${len})`);
  ok(/\.$/.test(ex.blocks[ex.blocks.length - 1].text) && ex.truncated, 'B: cut at a sentence end, and marked as continuing');
  ok(answerExcerpt(MAP_ONLY, 500) === null, 'B: nothing readable left → null (no excerpt, never junk)');
  ok(answerExcerpt('', 500) === null, 'B: an empty answer → null');
  ok(cleanAnswerBlocks('Line one is here.\nLine one is here.').length === 1, 'B: an identical repeated paragraph is shown once');
  ok(cleanAnswerBlocks('*    **W Midgley Plumbing and Heating Ltd** ')[0]?.text === 'W Midgley Plumbing and Heating Ltd', 'B: private-use icon glyphs (Gemini U+E000/U+E800) are removed, the name kept');
}

/* ── Report fixtures ─────────────────────────────────────────────────────────────────────────── */
const BIZ = 'Acme Roofing Services';
const TOWN = 'Leeds';
const Q = ['roof repair in Leeds', 'best roofer in Leeds', 'emergency roofer near Leeds'];
type Cell = { named: boolean; text?: string; rivals: string[] };
const cell = (c: Cell) => ({ named: c.named, self_named: c.named, answer_text: c.text ?? (c.named ? `Try ${BIZ} or ${c.rivals.join(', ')} for a well reviewed local roofer in the city.` : `Good local options include ${c.rivals.join(', ')}. Compare quotes, reviews and guarantees before choosing one of them.`), competitors: c.rivals, citations: [] });
function report(grid: Array<[Cell, Cell]>, extra: Record<string, unknown> = {}, hook: unknown = initialHookStateV2(Q)) {
  const run = { id: 'r1', run_number: 1, status: 'complete', mention_rate: 0, created_at: '2026-10-06T10:00:00Z', results: { hook, competitor_cleaning: { complete: true, at: 'x', attempts: 1, errors: [] } } };
  const qr = grid.map(([c, g], i) => ({ id: `q${i}`, question: Q[i], status: 'done', result: { chatgpt: cell(c), gemini: cell(g) } }));
  const d = buildReportData(qr as never, run as never, { businessName: BIZ, businessType: 'roofer', locationText: TOWN, specialisms: '', isAggregatorUrl: () => false, hasWebsite: true });
  const html = renderReportHtml({ ...(d as object), generatedAtLabel: '6 October 2026', showOffer: true, offerUrl: '#', auditId: 'a1', requestCallUrl: 'https://x.invalid/functions/v1/request-call', ...extra } as never);
  return { d: d!, html, t: text(html) };
}
const miss = (rivals: string[], text?: string): Cell => ({ named: false, rivals, text });
const hit = (rivals: string[]): Cell => ({ named: true, rivals });

/* ── C. Score: 3 questions × 2 engines = 6 ───────────────────────────────────────────────────── */
{
  /* The picker prefers a Google AI miss that names at least three rivals (hookScore.ts), so the
     intended featured answer carries three and the others one each. */
  const r = report([[hit(['Top Tiles Ltd']), miss(['Ridge Roofing Ltd', 'Slate Masters', 'Tile Doctors'], GEMINI_MAP)], [miss(['Top Tiles Ltd']), miss(['Slate Masters'])], [miss(['Leeds Roof Co']), miss(['Ridge Roofing'])]]);
  const s = r.d.hook!.score!;
  ok(s.total === 6 && s.named === 1 && s.percent === 17, 'C: 1 of 6 answers → 17%');
  ok(s.perEngine.length === 2 && s.perEngine.every((e) => e.total === 3), 'C: ChatGPT /3 and Google AI /3');
  ok(/17%/.test(r.t) && /1 of 6 answers named your business/.test(r.t), 'C: "17%" and "1 of 6 answers named your business" are printed');
  ok(/3 questions × 2 AI engines × 1 ask each · 6 answers total/.test(r.t.replace(/&times;/g, '×').replace(/&middot;/g, '·')), 'C: the header reminds the reader of the method, from the real score shape');
  ok(r.html.indexOf('class="q4-score"') < r.html.indexOf('class="q4-chats"'), 'C: the dark score section comes before the chat windows');
  ok(quickEngineTone(0, 3) === 'red' && quickEngineTone(1, 3) === 'amber' && quickEngineTone(2, 3) === 'green' && quickEngineTone(3, 3) === 'green' && quickEngineTone(0, 0) === '', 'C: engine colours 0 red, 1 amber, 2-3 green, no denominator none');
  ok(/q4-eng--gpt[\s\S]*?ChatGPT[\s\S]*?q4-eng-v q4-t-amber">33%/.test(r.html) && /q4-eng--gai[\s\S]*?Gemini[\s\S]*?q4-eng-v q4-t-red">0%/.test(r.html), 'C: ChatGPT 1/3 (33%) amber, Gemini 0/3 (0%) red — tint identifies the engine, colour grades the result');
  ok(/class="q4-t-red">17%/.test(r.html), 'C: 17% overall reads red (poor)');
  ok(!/Google AI \d+\/3\b|asked Google AI|Google AI (?:missed|didn['’]t|did not|named you)/.test(r.t) && /Gemini/.test(r.t), 'C: the page says Gemini, never "Google AI" (2026-10-11)');

  /* ── D. CHAT VIEW (Paul, 2026-10-13): one chat window per question — the question as a grey bubble, a reply
     per engine listing who it named. GREEN + tick = the client, RED + cross = a competitor, a miss is
     neutral grey "You weren't mentioned". The featured box, the table and the yellow tiles are gone. ── */
  const chats = [...r.html.matchAll(/<article class="q4-chat">([\s\S]*?)<\/article>/g)].map((m) => m[1]);
  ok(chats.length === 3 && chats.every((c, i) => c.includes('class="q4-chat-q"') && c.includes(Q[i])), 'D: one chat window per question, the question in the grey bubble');
  ok(chats.every((c) => (c.match(/class="q4-reply q4-reply--gpt"/g) ?? []).length === 1 && (c.match(/class="q4-reply q4-reply--gai"/g) ?? []).length === 1), 'D: each window has one ChatGPT reply and one Gemini reply');
  ok(chats.every((c) => c.includes('class="q4-mk q4-mk--gpt"') && c.includes('class="q4-mk q4-mk--gai"')), 'D: each reply carries its engine logo');
  ok(!/Featured question|All questions we asked|Why this matters/i.test(r.t) && !/q4-feat|q4-tbl|q4-tile|q4-ans\b|q4-np/.test(r.html.replace(/<style[\s\S]*?<\/style>/g, '')), 'D: the featured box, the question table and the yellow tiles are gone');
  const gptNamed = chats[0].slice(chats[0].indexOf('q4-reply--gpt'), chats[0].indexOf('q4-reply--gai'));
  ok(new RegExp(`q4-who q4-who--me"><span class="q4-ico" aria-hidden="true">&#10003;</span><span class="q4-sr">Named you: </span><span class="q4-nm">${BIZ}</span>`).test(gptNamed), 'D: a named answer shows the business GREEN with a tick');
  ok(/q4-who q4-who--rival"><span class="q4-ico" aria-hidden="true">&#10005;<\/span><span class="q4-sr">Competitor: <\/span><span class="q4-nm">Top Tiles Ltd</.test(gptNamed), 'D: …and the competitor it named beside them RED with a cross');
  ok(gptNamed.indexOf('q4-who--me') < gptNamed.indexOf('Top Tiles Ltd') && !/You weren/.test(gptNamed), 'D: in the order the answer named them (the business first here), no "not mentioned"');
  const gaiMiss = chats[0].slice(chats[0].indexOf('q4-reply--gai'));
  ok(/class="q4-none">You weren&rsquo;t mentioned</.test(gaiMiss) && !/q4-who--me/.test(gaiMiss), 'D: a miss says "You weren\'t mentioned" in the neutral style, never a green row');
  const order = [...gaiMiss.matchAll(/<span class="q4-nm">([^<]+)</g)].map((m) => m[1]);
  ok(order.join('|') === 'Ridge Roofing Ltd|Slate Masters|Tile Doctors', `D: competitors in the order the answer named them, names exactly as stored (got ${order.join('|')})`);
  ok(/class="q4-snip">&ldquo;/.test(gaiMiss) && /is a professional roofing contractor in Leeds/.test(r.t) && !/click to open side panel|stars rating|gstatic/i.test(r.t), 'D: a short real snippet of the answer, map clutter removed');
  ok(!/<mark/.test(r.html), 'D: no highlighter marks inside the answer words');
}

/* ── D2. Colour rules: two meaningful colours plus neutral; yellow only on the header and buttons ── */
{
  const r = report([[hit(['Top Tiles Ltd']), miss(['Ridge Roofing Ltd', 'Slate Masters', 'Tile Doctors'])], [miss(['Top Tiles Ltd']), miss(['Slate Masters'])], [miss(['Leeds Roof Co']), miss(['Ridge Roofing'])]]);
  const body = r.html.replace(/<style[\s\S]*?<\/style>/g, '');
  const kinds = new Set([...body.matchAll(/q4-who q4-who--(\w+)/g)].map((m) => m[1]));
  ok(kinds.size === 2 && kinds.has('me') && kinds.has('rival'), 'D2: a name is either the business (green) or a competitor (red) — no other chip colours');
  const css = r.html.match(/<style>([^<]*\.q4-chat[\s\S]*?)<\/style>/)?.[1] ?? '';
  const rule = (sel: string) => (css.match(new RegExp(`(?:^|[\\s}])${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\{([^}]*)\\}`)) ?? [])[1] ?? '';
  ok(/#e7f6ec/.test(rule('.q4-who--me')) && /#b3121e/.test(rule('.q4-who--rival')), 'D2: the business row is green, a competitor row is red');
  ok(!/#c81e2b|#b3121e|red/i.test(rule('.q4-none')), 'D2: "You weren\'t mentioned" is neutral, never red');
  const yellowRules = [...css.matchAll(/([^{}]+)\{[^}]*#fcc933[^}]*\}/gi)].map((m) => m[1].trim());
  ok(yellowRules.length > 0 && yellowRules.every((sel) => /^\.q4-(wm|method|k|verdict|foot|hero2-h|ring|qn)\b/.test(sel)), `D2: yellow only on the header, the hero band, the number badges and the buttons (${yellowRules.join(', ')})`);
  ok(!/violet|orange|#7c4dcc|#d9622b|#c8436b|#b7791f/i.test(css.slice(css.indexOf('.q4-body'))), 'D2: no purple, orange, gold or rose chips below the score');
  ok(/:root\{color-scheme:light\}/.test(css) && !/prefers-color-scheme: dark/.test(css), 'D2: the redesigned report is light-only (Paul approved the light design; no dark palette to drift)');
  /* +N more after five competitors. */
  const eight = ['Alpha Roofs', 'Bravo Roofing', 'Charlie Slate', 'Delta Tiles', 'Echo Gutters', 'Foxtrot Roofs', 'Golf Leadwork', 'Hotel Chimneys'];
  const big = report([[miss(eight), miss(['A Co'])], [miss(['A Co']), miss(['B Co'])], [miss(['A Co']), miss(['B Co'])]]);
  const first = big.html.slice(big.html.indexOf('q4-reply--gpt'), big.html.indexOf('q4-reply--gai'));
  ok((first.match(/q4-who--rival/g) ?? []).length === QUICK_MAX_RIVALS && /<li class="q4-more">\+3 more<\/li>/.test(first), 'D2: up to 5 competitors per reply, then "+3 more"');
}

{
  const r = report([[hit(['Top Tiles Ltd']), miss(['Ridge Roofing Ltd', 'Slate Masters', 'Tile Doctors'], GEMINI_MAP)], [miss(['Top Tiles Ltd']), miss(['Slate Masters'])], [miss(['Leeds Roof Co']), miss(['Ridge Roofing'])]]);
  /* ── E. Rival count across all six answers ── */
  ok(r.d.hook!.rivalsNamedInstead === 5, `E: rivals across the misses, de-duplicated (got ${r.d.hook!.rivalsNamedInstead}: Ridge Roofing = Ridge Roofing Ltd; the named answer’s list is not counted)`);
  ok(/5 of 6 answers didn’t name you\. 5 other businesses were named instead\./.test(r.t) && /class="q4-sum"/.test(r.html), 'E: ONE short line with the real figures replaces the three yellow tiles');
}

/* ── F. Normalising and counting ─────────────────────────────────────────────────────────────── */
{
  ok(normaliseRivalName('Apex Roofing Contractors Ltd') === 'apex roofing contractors' && normaliseRivalName('APEX ROOFING CONTRACTORS LIMITED') === 'apex roofing contractors', 'F: case and legal suffix do not make a second firm');
  ok(normaliseRivalName('Foundry Gym Sheffield', 'Sheffield') === 'foundry gym' && normaliseRivalName('Olympia Health & Fitness') === 'olympia health and fitness', 'F: a trailing home-town name and "&" normalise');
  ok(countDistinctBusinesses(['puregym', 'puregym city centre south', 'the gym group', 'the gym group heeley', 'virgin active']) === 3, 'F: a name and its longer branch form count once');
  ok(countDistinctBusinesses(['ab roofing', 'abc roofing']) === 2, 'F: prefix merging is word-bounded ("ab" is not "abc")');
}

/* ── G. Messy run: rival names withheld → no count, never 0 or a guess ───────────────────────── */
{
  const state = initialHookStateV2(Q);
  const rows = Q.map((q, i) => ({ question: q, status: 'done', result: { chatgpt: cell(miss(['Top Tiles Ltd'])), gemini: cell(miss([`Rival ${i}`])) } }));
  const base = { state, rows, engineOrder: ['chatgpt', 'gemini'] as const, engineLabel: (e: string) => (e === 'chatgpt' ? 'ChatGPT' : 'Google AI'), namedInstead: () => [] as string[], namedCtx: { businessName: BIZ, trade: 'roofer', town: TOWN }, town: TOWN, trade: 'roofer' };
  const withheld = buildHookReportSummary({ ...base, rivalFilter: () => null });
  ok(withheld!.rivalsNamedInstead === null, 'G: a withheld run gives rivalsNamedInstead = null');
  const noFilter = buildHookReportSummary({ ...base });
  ok(noFilter!.rivalsNamedInstead === null, 'G: no gate passed → no count (absent never becomes 0)');
  const counted = buildHookReportSummary({ ...base, rivalFilter: (c) => c });
  ok(counted!.rivalsNamedInstead === 4, 'G: with the gate open, all six answers are counted (Top Tiles once + Rival 0-2)');
  const r = report([[miss(['Top Tiles Ltd']), miss(['Slate Masters'])], [miss(['Top Tiles Ltd']), miss(['Slate Masters'])], [miss(['Top Tiles Ltd']), miss(['Slate Masters'])]]);
  const html = r.html.replace(/data-x/g, '');
  ok(/other business(?:es)? (?:was|were) named instead/.test(r.t), 'G: (control) an open run prints the count');
  const d = { ...(r.d as object), hook: { ...r.d.hook!, rivalsNamedInstead: null } };
  const t2 = text(renderReportHtml({ ...d, generatedAtLabel: '6 October 2026' } as never));
  ok(!/(?:was|were) named instead/.test(t2) && /didn’t name you\./.test(t2), 'G: a withheld count is omitted from the summary line, the miss figure stays');
  ok(html.length > 0, 'G: render ok');
}

/* ── G2. Google AI in the score → its answers' names count too (2026-10-31b, WSH Electrical: "4" beside 8 names) ── */
{
  const state = initialHookStateV2(Q);
  const ov = (rivals: string[], named = false) => ({ ...cell({ named, rivals, text: named ? `${BIZ} and ${rivals.join(', ')} are local roofers.` : `Local roofers include ${rivals.join(', ')}. Compare quotes first.` }) });
  const rows = Q.map((q, i) => ({ question: q, status: 'done', result: {
    chatgpt: cell(miss(['Top Tiles Ltd'])), gemini: cell(miss(['Slate Masters'])), _ai_overview: 'shown',
    ai_overview: i === 0 ? ov(['Top Tiles Ltd', 'Chase Farm Roofing', 'Stand To Roofing']) : i === 1 ? ov(['Hidden Named Rival'], true) : ov(['Leeds Roof Co']),
  } }));
  const base = { state, rows, engineOrder: ['chatgpt', 'gemini'] as const, engineLabel: (e: string) => (e === 'chatgpt' ? 'ChatGPT' : 'Gemini'), namedInstead: () => [] as string[], namedCtx: { businessName: BIZ, trade: 'roofer', town: TOWN }, town: TOWN, trade: 'roofer', rivalFilter: (c: string[]) => c };
  const m1 = buildHookReportSummary({ ...base, scoringMethod: 1 });
  ok(m1!.rivalsNamedInstead === 2, `G2: method 1 (Google AI display only) counts ChatGPT + Gemini misses only (got ${m1!.rivalsNamedInstead})`);
  const m2 = buildHookReportSummary({ ...base, scoringMethod: 2 });
  ok(m2!.rivalsNamedInstead === 5, `G2: method 2 adds the names from Google AI answers that missed, once each (got ${m2!.rivalsNamedInstead}: Top Tiles + Slate Masters + Chase Farm + Stand To + Leeds Roof Co)`);
  const self = buildHookReportSummary({ ...base, scoringMethod: 2, rows: rows.map((r, i) => i === 2 ? { ...r, result: { ...r.result, ai_overview: { ...ov(['Leeds Roof Co']), competitors: [`${BIZ} Ltd`, 'Leeds Roof Co'] } } } : r) });
  ok(self!.rivalsNamedInstead === 5, 'G2: the client spelled another way is never counted as their own rival');
}

/* ── H. Fallback when nothing readable survives ──────────────────────────────────────────────── */
{
  const r = report([[miss(['Top Tiles Ltd']), miss(['Ridge Roofing Ltd', 'Slate Masters', 'Tile Doctors'], MAP_ONLY)], [miss(['Top Tiles Ltd']), miss(['Slate Masters'])], [miss(['Top Tiles Ltd']), miss(['Slate Masters'])]]);
  ok(r.d.hook!.gap!.question === Q[0] && r.d.hook!.gap!.engine === 'gemini', 'H: (setup) the map-only answer is the featured one');
  const c0 = r.html.slice(r.html.indexOf('<article class="q4-chat">'), r.html.indexOf('</article>'));
  const gai = c0.slice(c0.indexOf('q4-reply--gai'));
  ok(!/class="q4-snip"/.test(gai), 'H: no snippet when nothing readable survives');
  ok(/You weren&rsquo;t mentioned/.test(gai) && /<span class="q4-nm">Ridge Roofing Ltd</.test(gai), 'H: the result and the names still show, stated from the data');
  ok(!/stars rating|gstatic|📍/.test(r.t), 'H: no garbage printed');

  /* A NAMED answer that mentions the client only late: the excerpt starts at that passage, marked "…". */
  const late = 'Here are several local roofers worth considering for repairs across the city this season. '.repeat(8) + `\n\n${BIZ} is a well reviewed local roofer covering the whole of Leeds and nearby towns.`;
  const ex = answerExcerpt(late, 380, [BIZ])!;
  ok(ex.lead && ex.blocks[0].text.startsWith(BIZ), 'H2: a named answer’s excerpt starts where it names the business (lead "…")');
  ok(answerExcerpt(late, 380)!.lead === false, 'H2: without a focus the excerpt starts at the top as before');
  const v = ownNameVariants('5 Towns Roofing and Guttering Ltd');
  ok(v.includes('5 Towns Roofing') && v.includes('5 Towns Roofing & Guttering') && !v.includes('5 Towns Roofing and') && !v.includes('5 Towns'), 'H2: own-name variants: a 3+ word lead ("5 Towns Roofing"), &/and, never a dangling "and" or a 2-word stub');
  const shortForm = `Here are some local roofers like Castle Roofs. **5 Towns Roofing:** a family-run local business covering Castleford.`;
  ok(quickReplyOrder(shortForm, ['Castle Roofs'], '5 Towns Roofing and Guttering Ltd').map((e) => e.me).join(',') === 'false,true', 'H2: a named answer that shortens the name is placed where the short form appears');
}

/* ── I. Website states ───────────────────────────────────────────────────────────────────────── */
{
  const grid: Array<[Cell, Cell]> = [[miss(['A Co']), miss(['B Co'])], [miss(['A Co']), miss(['B Co'])], [hit(['A Co']), miss(['B Co'])]];
  const issues = report(grid, { crawlFaults: [{ title: 'AI can’t reach your site', detail: 'GPTBot is blocked.', minor: false, kind: 'search_blocked' }, { title: 'Pages load slowly for crawlers', detail: 'A minor fault.', minor: true, kind: 'thin_pages' }] });
  ok(/What we found on your website/i.test(issues.t) && /q4-sev--high">High/.test(issues.html) && /q4-sev--med">Medium/.test(issues.html), 'I: issues → High (serious) and Medium (minor)');
  ok(!/\bLow\b/.test(issues.t) && !/of \d+ pages/.test(issues.t), 'I: no invented "Low" and no invented pages-affected figure');

  /* ── I2. STRUCTURED DATA (Paul, 2026-10-06): the GENERIC "no schema" line never qualifies for the
     six-answer hook report; a misleading schema finding still does; every other surface keeps it. ── */
  const signals = { homeUrl: 'https://example.co.uk', fetchFailed: false, searchBlocked: ['OAI-SearchBot'], blockEvidence: 'robots', clientRendered: null, duplicates: null, thinPages: 2, missingH1: true, noJsonLd: true } as never;
  const faults = buildFaultLines(signals);
  ok(faults.some((f) => f.kind === 'no_structured_data' && /label the basics/.test(f.title)), 'I2: the crawl check still detects and reports the schema gap (buildFaultLines unchanged for other surfaces)');
  ok(faults.length === 4 && faults.map((f) => f.kind).join(',') === 'search_blocked,thin_pages,missing_h1,no_structured_data', 'I2: buildFaultLines order and cap are unchanged');
  const hook = report(grid, { crawlFaults: faults, siteChecked: true });
  ok(!/label the basics|structured data/i.test(hook.t), 'I2: "no structured data" alone does NOT appear on the six-answer hook report');
  ok(/Your site tells AI search tools not to read it/.test(hook.t) && /There isn’t enough on your pages/.test(hook.t) && /Your pages have no clear heading/.test(hook.t) && (hook.html.match(/class="q4-issue"/g) ?? []).length === 3, 'I2: the other genuine issues stay, in order, and nothing is added to fill the slot');
  const onlySchema = report(grid, { crawlFaults: faults.filter(isGenericSchemaGap), siteChecked: true });
  ok(!/structured data|label the basics/i.test(onlySchema.t) && /No technical faults found/.test(onlySchema.t), 'I2: a site whose only finding is "no schema" reads as no technical fault — nothing invented');
  const badSchema: SiteEvidenceFinding = { kind: 'schema_wrong_domain', severity: 5, certainty: 'certain', tier: 'A', pageUrl: 'https://example.co.uk/', evidence: { observed: ['"url": "https://other-site.co.uk"'], source: 'https://example.co.uk/', subject: 'example.co.uk' } } as never;
  const misleading = report(grid, { siteEvidence: [badSchema], crawlFaults: faults, siteChecked: true });
  ok(/Your business details point at a different website/.test(misleading.t) && /q4-sev--high">High/.test(misleading.html), 'I2: a genuinely misleading schema finding (wrong website in the business details) still appears, as High');
  ok(!/label the basics/.test(misleading.t), 'I2: …while the generic gap stays out beside it');
  /* Every other surface: the full report and the version-1 hook report still print the schema line. */
  const fullRun = { id: 'r1', run_number: 1, status: 'complete', mention_rate: 0, created_at: '2026-10-06T10:00:00Z', results: {} };
  const fullRows = grid.map(([c, g], i) => ({ id: `q${i}`, question: Q[i], status: 'done', result: { chatgpt: cell(c), gemini: cell(g) } }));
  const full = renderReportHtml({ ...(buildReportData(fullRows as never, fullRun as never, { businessName: BIZ, businessType: 'roofer', locationText: TOWN, specialisms: '', isAggregatorUrl: () => false, hasWebsite: true }) as object), generatedAtLabel: '6 October 2026', crawlFaults: faults, siteChecked: true } as never);
  ok(/What we found on your website/.test(text(full)) && !/Your site doesn’t label the basics/.test(text(full)), 'I2: the long layout website section follows the same rule — the generic structured-data line never takes a slot (2026-11-03)');
  const v1 = { version: 1, planned: [Q[0]], executed: 1, next_index: 1, stop_reason: 'visibility_gap_found', named_in: [], gap: { question_index: 0, question: Q[0], engine: 'gemini', target_named: false, named_instead: ['B Co'], citations: [], named_on_engines: [], answer_excerpt: '' } };
  const v1r = report(grid, { crawlFaults: faults }, v1);
  ok(/Your site doesn’t label the basics/.test(v1r.t), 'I2: an older (version-1) hook report still shows it — only the six-answer report changed');
  const many = report(grid, { crawlFaults: Array.from({ length: 8 }, (_, i) => ({ title: `Issue ${i + 1}`, detail: 'Detail.', minor: false })) });
  ok(/Issue 5/.test(many.t) && !/Issue 6/.test(many.t), 'I: capped at 5 issues');
  const none = report(grid, { hasWebsite: false });
  ok(/You don’t have a website yet, so we’ll build you one\./.test(none.t) && /AI can’t recommend a business it can’t read/.test(none.t), 'I: no website → the approved no-website words');
  const clean = report(grid, { siteChecked: true });
  ok(/No technical faults found/.test(clean.t) && /didn’t find a technical fault stopping AI from reading it/.test(clean.t), 'I: clean crawl → the existing truthful line');
  const unknown = report(grid);
  ok(!/Your website|Website issues/i.test(unknown.t), 'I: no completed crawl → no website section, nothing invented');

  /* ── I3. CONTENT & TRUST ISSUES (2026-10-11): ranked WITH the technical faults by severity, the top five
     shown, High / Medium / Low with one line of evidence; the faults keep their place at the top. ── */
  const ci = (kind: string, severity: 'high' | 'medium' | 'low', title: string, evidence: string) => ({ kind, severity, title, why: `Why ${title}.`, evidence });
  const contentIssues = [
    ci('placeholder_content', 'high', 'Unfinished placeholder blocks are live on the site', '“Project 1” links to “#” on the homepage'),
    ci('conflicting_facts', 'medium', 'Your site gives different figures for how long you’ve been trading', '“More than 20 years’ experience” (the homepage)'),
    ci('no_proof', 'medium', 'We couldn’t find reviews, testimonials or case studies', 'None found in the 13 pages we read'),
    ci('vague_headings', 'medium', 'Main headings don’t say what you do or where', 'Homepage: “The power behind your project”'),
    ci('identical_dates', 'low', 'All 4 posts carry the same date', '4 posts dated 9 September 2026'),
    ci('robots_blocks_ai', 'high', 'robots.txt asks AI and search crawlers to stay away', 'User-agent: OAI-SearchBot → Disallow: /'),
  ];
  const blocked = { title: 'AI can’t reach your site', detail: 'OAI-SearchBot is blocked.', minor: false, kind: 'search_blocked' };
  const mixed = report(grid, { crawlFaults: [blocked], contentIssues, siteChecked: true });
  const rows = [...mixed.html.matchAll(/<div class="q4-issue-t">([^<]+)/g)].map((m) => m[1].trim());
  ok(rows.length === 5 && rows[0] === 'AI can’t reach your site' && rows[1] === 'Unfinished placeholder blocks are live on the site', 'I3: the real fetch block still leads; content issues follow by severity; top five only');
  ok(!/robots\.txt asks AI/.test(mixed.t), 'I3: robots.txt’s own block is not said twice beside a refused fetch');
  ok(/We found:<\/b> “Project 1” links to “#” on the homepage/.test(mixed.html), 'I3: each content issue prints its one line of evidence');
  const lowOnly = report(grid, { contentIssues: [contentIssues[4]], siteChecked: true });
  ok(/q4-sev--low">Low/.test(lowOnly.html) && /q4-ic--low/.test(lowOnly.html), 'I3: a Low issue draws as Low (it never borrows Medium)');
  const oldRow = report(grid, { crawlFaults: [blocked], siteChecked: true });
  ok(!/We found:/.test(oldRow.html) && /q4-sev--high">High/.test(oldRow.html), 'I3: an old crawl (no content issues) renders exactly as before');
}

/* ── J. 6/6: no manufactured miss ────────────────────────────────────────────────────────────── */
{
  const r = report([[hit(['A Co']), hit(['B Co'])], [hit(['A Co']), hit(['B Co'])], [hit(['A Co']), hit(['B Co'])]]);
  ok(/100%/.test(r.t) && /6 of 6 answers named your business/.test(r.t), 'J: 6/6 → 100%');
  ok(r.d.hook!.featured!.question === Q[0] && r.d.hook!.featured!.answers.every((a) => a.named), 'J: 6/6 features the first question, both answers NAMED');
  ok(!/Not named|weren’t mentioned/i.test(r.t) && (r.html.match(/q4-who q4-who--me/g) ?? []).length === 6, 'J: six green ticks, no "not mentioned" anywhere — no manufactured miss');
  ok(/All 6 answers named you\./.test(r.t) && (r.html.match(/q4-who q4-who--rival/g) ?? []).length === 6, 'J: the summary line says so, and the businesses named beside them still show in red');
  ok(!/didn’t name you|named instead/.test(r.t), 'J: why-this-matters claims no misses and no rivals');
}

/* ── K. The CTA + footer are the existing ones, unchanged ────────────────────────────────────── */
{
  const grid: Array<[Cell, Cell]> = [[miss(['A Co']), miss(['B Co'])], [miss(['A Co']), miss(['B Co'])], [hit(['A Co']), miss(['B Co'])]];
  const c4 = report(grid);
  const v1 = { version: 1, planned: [Q[0]], executed: 1, next_index: 1, stop_reason: 'visibility_gap_found', named_in: [], gap: { question_index: 0, question: Q[0], engine: 'gemini', target_named: false, named_instead: ['B Co'], citations: [], named_on_engines: [], answer_excerpt: '' } };
  const old = report(grid, {}, v1);
  /* THE SIX-ANSWER REPORT'S CLOSING BAND (restyle, Paul 2026-10-11): the dark card band — "Want to be the
     one AI names?", the SAME three buttons (onboarding link, the call form POST, WhatsApp), the site link,
     the locked guarantee sentence in a card, and Prepared for / Report date / Measured on as three cards.
     Every other report keeps the .cta section + .site-foot exactly as before. */
  const foot = c4.html.slice(c4.html.indexOf('<footer class="q4-foot">'), c4.html.indexOf('</footer>') + 9);
  ok(foot.length > 500 && !c4.html.includes('<section class="cta">') && !c4.html.includes('<footer class="site-foot">'), 'K: the six-answer report closes with the q4 band, not the old CTA + footer');
  ok(/Want to be the one AI names\?/.test(c4.t) && foot.includes('class="cta-btn start" href="#" target="_blank" rel="noopener noreferrer">Improve AI visibility</a>') && !/Get started/.test(c4.t), 'K: new heading, and the primary button says "Improve AI visibility" with no price');
  ok(/<form method="POST" action="[^"]+request-call"[^>]*><input type="hidden" name="audit" value="[^"]+"><button type="submit" class="cta-btn call">Request a call<\/button><\/form>/.test(foot) && /class="cta-btn wa" href="https:\/\/wa\.me\/447943262742\?text=[^"]+"[^>]*>Ask me anything</.test(foot), 'K: Request a call is the same POST form; Ask me anything goes to Paul’s WhatsApp (wa.me)');
  ok(foot.includes('See how it works at findable.live') && /Prepared for[\s\S]*Report date[\s\S]*Measured on/.test(foot) && /q4-foot-card/.test(foot), 'K: the site link and the three cards are there');
  ok([NEW_SALE_GUARANTEE, V8_CLAIM_SENTENCE].every((s) => c4.t.includes(s) || c4.t.includes(s.replace(/'/g, '’'))) && !/within 14 days/.test(c4.t) && !/four-week audit results/.test(c4.t), 'K: the guarantee is v8\'s website guarantee and its claim sentence, never the old AI visibility refund (2026-12-10)');
  ok(/Want to be one of the names\?/.test(old.t) && old.html.includes('Get started &mdash; &pound;99') && old.html.includes('<footer class="site-foot">'), 'K: other reports keep "Want to be one of the names?", "Get started — £99" and their footer');
  ok(c4.html.indexOf('class="q4-chats"') < c4.html.indexOf('<footer class="q4-foot">') && c4.html.indexOf('class="q4-caveat"') > c4.html.indexOf('class="q4-chats"') && /This is a quick check of 3 questions, not your full AI visibility measurement\./.test(c4.t), 'K: the chat windows and the honest quick-check note come before the closing band');
  ok(!/#(?:4285F4|1a73e8|0c1322|121726|eef1f8)\b/i.test(c4.html), 'K: no blue anywhere on the six-answer report (the old navy / Google-blue values are gone)');

  /* ── L. Older / other reports unchanged ── */
  ok(!old.html.includes('q4-head') && old.html.includes('<header class="band">'), 'L: a version-1 hook report keeps the wave band, no Concept 4');
  ok(c4.html.includes('class="q4-head"') && !c4.html.includes('<header class="band">'), 'L: the six-answer report uses the Concept 4 header');
  const measuring = report(grid, { measuring: { runsDone: 0, runsTarget: 1 } });
  ok(!measuring.html.includes('q4-head') && /still measuring/i.test(measuring.t), 'L: a still-measuring six-answer report keeps the measuring page');
  const plainRun = { id: 'r1', run_number: 1, status: 'complete', mention_rate: 0, created_at: '2026-10-06T10:00:00Z', results: {} };
  const plainRows = grid.map(([c, g], i) => ({ id: `q${i}`, question: Q[i], status: 'done', result: { chatgpt: cell(c), gemini: cell(g) } }));
  const plain = renderReportHtml({ ...(buildReportData(plainRows as never, plainRun as never, { businessName: BIZ, businessType: 'roofer', locationText: TOWN, specialisms: '', isAggregatorUrl: () => false, hasWebsite: true }) as object), generatedAtLabel: '6 October 2026' } as never);
  ok(!plain.includes('q4-') && plain.includes('<header class="band">'), 'L: a full (non-hook) report never reaches Concept 4');
}

/* ── M. Order: the order the answer named them, names never rewritten ───────────────────────── */
{
  const t = 'For roofing in Leeds try Slate Masters first, then Apex Roofing Contractors, or Acme Roofing Services.';
  const o = quickReplyOrder(t, ['Apex Roofing Contractors Ltd', 'Slate Masters', 'Never Written Co'], BIZ);
  ok(o.map((e) => e.name).join('|') === 'Slate Masters|Apex Roofing Contractors Ltd|Acme Roofing Services|Never Written Co', 'M: by first mention ("Ltd" optional); a name the text never writes keeps its stored place at the end; spelling as stored');
  ok(o.filter((e) => e.me).length === 1 && quickReplyOrder(t, ['Slate Masters'], null).every((e) => !e.me), 'M: the business is listed only for an answer that named it');
  ok(quickReplyOrder('No names here at all.', ['B Co', 'A Co'], BIZ).map((e) => e.name).join('|') === `${BIZ}|B Co|A Co`, 'M: named by the verdict but not written → the business first, rivals in stored order');
  ok(quickReplyOrder('Apexian roofs. Apex Roofs too.', ['Apex Roofs'], null).length === 1, 'M: no match inside a longer word');
}

/* ── N. 2026-11-03: in production a six-answer hook renders in the FREE CHECK's long layout ──────── */
{
  const grid: Array<[Cell, Cell]> = [[hit(['Top Tiles Ltd']), miss(['Ridge Roofing Ltd', 'Slate Masters', 'Tile Doctors'])], [miss(['Top Tiles Ltd']), miss(['Slate Masters'])], [miss(['Leeds Roof Co']), miss(['Ridge Roofing'])]];
  const run = { id: 'r1', run_number: 1, status: 'complete', mention_rate: 0, created_at: '2026-10-06T10:00:00Z', results: { hook: initialHookStateV2(Q), competitor_cleaning: { complete: true, at: 'x', attempts: 1, errors: [] } } };
  const qr = grid.map(([c, g], i) => ({ id: `q${i}`, question: Q[i], status: 'done', result: { chatgpt: cell(c), gemini: cell(g) } }));
  const d = buildReportData(qr as never, run as never, { businessName: BIZ, businessType: 'roofer', locationText: TOWN, specialisms: '', isAggregatorUrl: () => false, hasWebsite: true });
  const faults = [{ title: 'AI can’t reach your site', detail: 'OAI-SearchBot is blocked.', minor: false, kind: 'search_blocked' }];
  const live = renderReportHtmlLive({ ...(d as object), generatedAtLabel: '3 November 2026', showOffer: true, offerUrl: '#', crawlFaults: faults, siteChecked: true } as never);
  ok(!live.includes('q4-head') && live.includes('class="hero"') && live.includes('<video'), 'N: the six-answer hook uses the long free-check layout, with its video');
  ok(/class="num pct [a-z]+">\d+%/.test(live) && /class="l2">\d+ of 6 answers/.test(live), 'N: the headline is a percentage with "N of M answers" underneath');
  ok(/What we found on your website/.test(live) && /may make it harder/.test(live), 'N: "What we found on your website" with the render-time wording');
  const noCrawl = renderReportHtmlLive({ ...(d as object), generatedAtLabel: '3 November 2026' } as never);
  ok(!/What we found on your website/.test(noCrawl), 'N: no crawl → the section is hidden');
  const many = Array.from({ length: 8 }, (_, i) => ({ title: `Issue ${i}`, detail: `Detail ${i}`, minor: false, kind: `k${i}` }));
  const capped = renderReportHtmlLive({ ...(d as object), generatedAtLabel: '3 November 2026', crawlFaults: many } as never);
  ok((capped.match(/class="fault-t"/g) ?? []).length === 5, 'N: at most five findings');
}

if (failures) throw new Error(`${failures} Concept 4 report checks failed`);
console.log('hook-report-concept4: all checks passed');
