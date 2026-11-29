/* ============================================================
   SPLIT ACROSS TEMPLATES — Queue WhatsApp (Paul, 2026-11-29; docs/queue-template-split.md).

   Pins:
     · the split rule (src/lib/queueTemplateSplit.ts): 2–3 different templates, counts that add up to the
       selection exactly, even split 50/50 (odd one to the first), random — not list order;
     · every selected lead lands in exactly one group, none dropped, none twice;
     · the dialog queues each group through the ordinary handleQueueForWhatsApp with that group's
       template, so the checks and the queue are the one-template batch's (nothing new reaches the sender);
     · the confirm step lists every template's count before anything is queued;
     · the record is the lead's stored whatsapp_template (no second copy), and nothing in the sender changed;
     · the old hidden splits stay gone (initial-opener-select.test.ts still holds).

   Run: npx tsx scripts/queue-template-split.test.ts
   ============================================================ */
import fs from 'node:fs';
import path from 'node:path';
import { assignSplit, evenCounts, NOT_SPLITTABLE, shuffled, splitProblem, SPLIT_MAX_TEMPLATES } from '../src/lib/queueTemplateSplit.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');

let pass = 0, fail = 0;
const ok = (c: unknown, msg: string) => { if (c) { pass++; console.log('  ✓ ' + msg); } else { fail++; console.log('  ✗ ' + msg); } };

/* A seeded rng so the random tests are repeatable. */
const seeded = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };

console.log('\n── even split ──');
ok(JSON.stringify(evenCounts(10, 2)) === '[5,5]', '10 over 2 → 5/5');
ok(JSON.stringify(evenCounts(7, 2)) === '[4,3]', '7 over 2 → 4/3 (odd one to the first)');
ok(JSON.stringify(evenCounts(10, 3)) === '[4,3,3]', '10 over 3 → 4/3/3');
ok(JSON.stringify(evenCounts(2, 2)) === '[1,1]', '2 over 2 → 1/1');
ok(evenCounts(5, 0).length === 0, 'no groups → nothing');

console.log('\n── what makes a split invalid ──');
ok(splitProblem(['a'], [5], 5) !== null, 'one template is not a split');
ok(splitProblem(['a', ''], [3, 2], 5) !== null, 'an empty group is refused');
ok(splitProblem(['a', 'a'], [3, 2], 5) !== null, 'the same template twice is refused');
ok(splitProblem(['a', 'b', 'c', 'd'], [1, 1, 1, 1], 4) !== null, `more than ${SPLIT_MAX_TEMPLATES} is refused`);
ok(splitProblem(['a', 'b'], [3, 3], 5) !== null, 'counts over the selection are refused');
ok(splitProblem(['a', 'b'], [2, 2], 5) !== null, 'counts under the selection are refused (no lead silently left out)');
ok(splitProblem(['a', 'b'], [5, 0], 5) !== null, 'a group of 0 is refused');
ok(splitProblem(['a', 'b'], [2.5, 2.5], 5) !== null, 'fractions are refused');
ok(splitProblem(['a', 'b'], [NaN, 5], 5) !== null, 'an empty count box is refused');
ok(splitProblem(['a', 'b'], [3, 2], 5) === null, 'two templates, 3 + 2 of 5 → fine');
ok(splitProblem(['a', 'b', 'c'], [1, 1, 3], 5) === null, 'three templates, set counts → fine');

console.log('\n── every lead in exactly one group ──');
const ids = Array.from({ length: 101 }, (_, i) => `lead-${i}`);
const g = assignSplit(ids, ['t1', 't2', 't3'], [50, 30, 21], seeded(7));
const flat = g.flatMap((x) => x.ids);
ok(g.map((x) => x.ids.length).join('/') === '50/30/21', 'each group gets exactly its count');
ok(flat.length === ids.length && new Set(flat).size === ids.length, 'no lead dropped, none twice');
ok(ids.every((id) => flat.includes(id)), 'every selected lead is in a group');
ok(g.map((x) => x.template).join(',') === 't1,t2,t3', 'groups keep the chosen templates in order');
let threw = false; try { assignSplit(ids, ['t1', 't1'], [50, 51], seeded(1)); } catch { threw = true; }
ok(threw, 'an invalid split never produces a plan');

console.log('\n── random, not list order ──');
const two = assignSplit(ids.slice(0, 100), ['A', 'B'], [50, 50], seeded(42));
const firstHalfInA = two[0].ids.filter((id) => Number(id.split('-')[1]) < 50).length;
ok(firstHalfInA > 10 && firstHalfInA < 40, `group A is not just the top of the list (${firstHalfInA}/50 from the first half)`);
const again = assignSplit(ids.slice(0, 100), ['A', 'B'], [50, 50], seeded(43));
ok(again[0].ids.join() !== two[0].ids.join(), 'a different draw gives a different deal');
ok(shuffled([1, 2, 3], seeded(3)).sort().join() === '1,2,3', 'the shuffle keeps every item');
/* Over many draws each lead lands in A about half the time. */
const inA = new Map<string, number>();
const rng = seeded(99);
for (let r = 0; r < 2000; r++) for (const id of assignSplit(ids.slice(0, 10), ['A', 'B'], [5, 5], rng)[0].ids) inA.set(id, (inA.get(id) ?? 0) + 1);
const rates = ids.slice(0, 10).map((id) => (inA.get(id) ?? 0) / 2000);
ok(rates.every((x) => x > 0.42 && x < 0.58), `each position gets A about half the time (${rates.map((x) => x.toFixed(2)).join(' ')})`);

console.log('\n── the leaf is pure and the no-reply follow-up stays out ──');
const leaf = read('src/lib/queueTemplateSplit.ts');
ok(!/^import /m.test(leaf), 'queueTemplateSplit.ts imports nothing');
ok(NOT_SPLITTABLE.has('contact_followup'), 'contact_followup (its own lane) is not splittable');
ok(!/openerTemplateFor|openerVariantFor|opener_arm/.test(leaf), 'no lead-id hash (the 2026-09-22 split stays gone)');

console.log('\n── the dialog uses the ordinary queue path ──');
const ot = read('src/components/OutreachTable.tsx');
const splitFn = ot.slice(ot.indexOf('const handleQueueSplit = async'), ot.indexOf('// Archive selected leads'));
ok(splitFn.length > 100, 'handleQueueSplit exists');
ok(/handleQueueForWhatsApp\(g\.template, \{ crossOwnerConfirmed: true, callCampaignConfirmed: true, only: g\.ids, inSplit: true \}\)/.test(splitFn), 'each group goes through handleQueueForWhatsApp with its own template and leads');
ok(/contactScopeCheck\(/.test(splitFn) && /callCampaignLeads\(/.test(splitFn), 'the owner check and the call-campaign question are asked for the whole split first');
ok(/ownerCheck\.needsConfirm && !opts\.crossOwnerConfirmed/.test(splitFn), 'a cross-owner split is refused without the confirm');
ok(/splitTemplateRefusal/.test(splitFn), 'a blocked / stale / manual template refuses the whole split');
ok(!/\.update\(|\.insert\(|functions\.invoke|sales_queue_opener/.test(splitFn), 'the split itself writes nothing and calls no sender');
const handler = ot.slice(ot.indexOf('const handleQueueForWhatsApp = async'), ot.indexOf('const splitTemplateLabel'));
ok(/whatsapp_template: template,/.test(handler), 'each lead stores the template of ITS group (the record the stats read)');
ok(/const batchSet = new Set\(batchIds\)/.test(handler) && !/selectedIds\.has\(l\.id\)/.test(handler), 'every check in the handler reads the group, not the whole selection');
ok(/mode: 'contact_check', phones/.test(handler), 'the contact-history / opt-out check still runs per group');
ok(/if \(opts\.inSplit\) return null;/.test(handler), 'contact_followup never runs inside a split');
ok(/handleSalesQueue\(template, !!opts\.callCampaignConfirmed, opts\.only, !!opts\.inSplit\)/.test(handler), 'salespeople: each group goes through sales_queue_opener with its template');
const sales = ot.slice(ot.indexOf('const handleSalesQueue = async'), ot.indexOf('const handleQueueForWhatsApp = async'));
ok(/\(only \?\? Array\.from\(selectedIds\)\)/.test(sales) && /salesQueueOpener\(ids, template/.test(sales), 'the salesperson path queues only the group');

console.log('\n── the confirm step shows the split before queueing ──');
ok(/data-testid="queue-split-confirm"/.test(ot) && /data-testid="queue-split-row"/.test(ot), 'a confirm step lists each template and its count');
ok(/onClick=\{openSplitConfirm\}/.test(ot) && /Review split…/.test(ot), 'the dialog button opens the confirm step, it never queues directly');
ok(/setSplitPlan\(assignSplit\(Array\.from\(selectedIds\), splitTemplates, splitCountsNow, cryptoRng\(\)\)\)/.test(ot), 'the plan is drawn once, with crypto randomness, and that plan is queued');
ok(/handleQueueSplit\(splitPlan, \{ crossOwnerConfirmed: selectionOwners\.needsConfirm \}\)/.test(ot), 'the confirm queues the plan it showed');
ok(/c\?\.split\) void handleQueueSplit\(c\.split/.test(ot), 'the call-campaign question resumes the same split');
ok(/data-testid="queue-split-short-note"/.test(ot), 'the short opener’s send-time swap is said in the confirm step');

console.log('\n── nothing else in V1 changed ──');
ok(!/queueTemplateSplit/.test(read('supabase/functions/process-whatsapp-queue/index.ts')), 'the queue sender is untouched');
ok(!/queueTemplateSplit/.test(read('src/lib/adminIntelligence.ts')), 'the template stats are untouched (they read the sent template_name)');

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
