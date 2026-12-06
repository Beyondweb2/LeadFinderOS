/* BULK "CHECK SITE RISK" + THE NEW-LEAD PATHS (2026-12-06, fix/site-check-paths). */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { BULK_CHECK_MAX, isComputeLimit, pickSiteCheckTargets, runBulkSiteChecks } from '../src/lib/bulkSiteCheck.ts';

let f = 0;
const ok = (c: boolean, l: string) => { if (!c) f++; console.log(`${c ? 'PASS' : 'FAIL'} ${l}`); };
const ROOT = path.resolve(import.meta.dirname, '..');
const read = (p: string) => readFileSync(path.join(ROOT, p), 'utf8');
const noSleep = async () => {};

console.log('which leads are checked');
const picked = pickSiteCheckTargets([{ id: 'a', website: 'https://a.co.uk' }, { id: 'b', website: '' }, { id: 'a', website: 'https://a.co.uk' }, { id: 'c', website: 'c.com' }, { id: 'd', website: null }]);
ok(picked.ids.join(',') === 'a,c' && picked.noWebsite === 2, 'only leads with a website, each once; no-website leads are counted, not queued');
const many = Array.from({ length: BULK_CHECK_MAX + 25 }, (_, i) => ({ id: `l${i}`, website: `https://s${i}.co.uk` }));
const pm = pickSiteCheckTargets(many);
ok(pm.ids.length === BULK_CHECK_MAX && pm.overMax === 25, 'one press queues at most BULK_CHECK_MAX; the rest are counted');

console.log('pacing and the compute limit');
let running = 0; let peak = 0;
const r1 = await runBulkSiteChecks(['1', '2', '3', '4', '5', '6'], async () => { running++; peak = Math.max(peak, running); await new Promise((r) => setTimeout(r, 5)); running--; }, { sleep: noSleep });
ok(r1.done === 6 && r1.failed === 0 && peak <= 2, `six checks, never more than 2 at once (peak ${peak})`);
const seen: string[] = [];
const err546 = Object.assign(new Error('compute'), { status: 546 });
const r2 = await runBulkSiteChecks(['x', 'y'], async (id) => { seen.push(id); if (id === 'x' && seen.filter((s) => s === 'x').length === 1) throw err546; }, { sleep: noSleep, concurrency: 1 });
ok(r2.done === 2 && seen.join(',') === 'x,x,y', 'a lead that hits the compute limit is tried once more after a pause, then done');
const r3 = await runBulkSiteChecks(['h'], async () => { throw err546; }, { sleep: noSleep });
ok(r3.tooHeavy === 1 && r3.done === 0 && r3.failed === 0, 'still too heavy after the retry: counted as too heavy, never an error that stops the rest');
const r4 = await runBulkSiteChecks(['p', 'q'], async (id) => { if (id === 'p') throw new Error('boom'); }, { sleep: noSleep, concurrency: 1 });
ok(r4.failed === 1 && r4.done === 1, 'an ordinary failure on one lead does not stop the next');
let stopAt = 0; const r5 = await runBulkSiteChecks(['1', '2', '3', '4'], async () => { stopAt++; }, { sleep: noSleep, concurrency: 1, cancelled: () => stopAt >= 2 });
ok(stopAt === 2 && r5.done === 2, 'cancel stops the queue');
ok(isComputeLimit(err546) && isComputeLimit({ code: 'WORKER_RESOURCE_LIMIT' }) && !isComputeLimit(new Error('nope')), 'compute-limit detection');
const prog: number[] = []; await runBulkSiteChecks(['1', '2', '3'], async () => {}, { sleep: noSleep, onProgress: (d) => prog.push(d) });
ok(prog.join(',') === '1,2,3', 'progress reports each finished lead');

console.log('wiring: EVERY add path queues the check (found 2026-12-06: 105 of 111 leads added in one Find Leads batch were never checked)');
const hook = read('src/hooks/useFindLeadsBulkAdd.ts');
ok(/queueNewLeadSiteCheck/.test(hook) && /outcome === 'created'/.test(hook), 'Find Leads / Coverage bulk add queues a check for each created lead');
const outreach = read('src/hooks/useOutreach.ts');
ok((outreach.match(/queueNewLeadSiteCheck\(/g) ?? []).length >= 3, 'single add, sales add and CSV import queue it too');
const table = read('src/components/OutreachTable.tsx');
ok(/data-testid="bulk-check-site-risk"/.test(table) && /runBulkSiteChecks/.test(table) && /pickSiteCheckTargets/.test(table), 'Outreach has the bulk Check site risk button');
ok(/Check site risk \(/.test(table), 'its label shows how many are selected');

console.log(f ? `\n${f} FAILED` : '\nall passed');
process.exit(f ? 1 : 0);
