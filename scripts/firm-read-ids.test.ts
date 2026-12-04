/* The firm-reading step's ids (fix/audit-firm-reading, 2026-12-04). Caterfix Kitchens (report 9xe76f): a one-question
   audit whose three answers shared one row uuid; gpt-4o returned ONE entry under an id that matched none of them,
   every retry, and the receipt counted it as "1 cleaned". src/lib/firmReadIds.ts gives the model short ids and only
   accepts ids that map back to the batch. This also pins the screen flag for an unread answer. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { FIRMS_UNREAD_TEXT, mapModelResults, shortIdsFor } from '../src/lib/firmReadIds.ts';
import { scoreHookRun, type HookScoreRow } from '../src/lib/hookScore.ts';
import { firmsMarkedFor, markFirmsUnread, scoreHookAuditForCard } from '../src/lib/auditScore.ts';

let failures = 0;
function ok(value: unknown, message: string) {
  if (value) console.log(`PASS ${message}`);
  else { failures++; console.error(`FAIL ${message}`); }
}

const ROW = '7b064b1a-962c-42ec-8e69-d691cae3dd9e';
const stored = [`${ROW}::chatgpt`, `${ROW}::gemini`, `${ROW}::ai_overview`];

ok(JSON.stringify(shortIdsFor(3)) === '["A1","A2","A3"]', 'short ids are A1..An');
ok(shortIdsFor(0).length === 0, 'no answers, no ids');

{
  const r = mapModelResults([{ id: 'A1' }, { id: 'a2' }, { id: '[id: A3]' }], stored);
  ok(r.matched.map((m) => m.id).join('|') === stored.join('|'), 'each short id maps back to its own stored answer (case and brackets tolerated)');
  ok(r.unknownIds.length === 0, 'no unknown ids when every id is real');
}
{
  // The Caterfix failure: one entry, under the bare row uuid, which is none of the three answers.
  const r = mapModelResults([{ id: ROW }], stored);
  ok(r.matched.length === 0, 'the bare row uuid is NOT counted as reading any answer');
  ok(r.unknownIds[0] === ROW, 'the unknown id is reported for the receipt');
}
{
  const r = mapModelResults([{ id: 'A4' }, { id: 'A0' }, { id: '' }, { id: 'A1' }, { id: 'A1' }], stored);
  ok(r.matched.length === 1 && r.matched[0].id === stored[0], 'out-of-range ids are refused; a repeated id counts once');
  ok(r.unknownIds.length === 3, 'every refused id is listed');
}
ok(mapModelResults([{ id: stored[1] }], stored).matched[0]?.id === stored[1], 'an exact stored id is still accepted');
ok(mapModelResults(null, stored).matched.length === 0, 'no results array, nothing read');

// The edge function uses the short ids, and retries one answer per call on the last attempt.
{
  const src = readFileSync(resolve('supabase/functions/extract-competitors/index.ts'), 'utf8');
  ok(src.includes('mapModelResults') && src.includes('shortIdsFor'), 'extract-competitors maps ids through firmReadIds');
  ok(!src.includes('[id: ${it.id}]'), 'the stored uuid id is no longer shown to the model');
  ok(/attempt === CLEAN_ATTEMPTS && pending\.length > 1 \? pending\.map\(\(it\) => \[it\]\)/.test(src), 'last attempt reads each missing answer on its own');
  ok(/from\s"(\.\.\/){3}src\/lib\/firmReadIds\.ts"/.test(src), 'edge import is relative with .ts');
}

// Screen flag: an answered cell with no firms_read mark is "not read" — only on audits that carry the marks.
{
  const rows: HookScoreRow[] = [{
    question: 'Who is the best kitchen fitter in Chippenham?', status: 'done',
    result: {
      chatgpt: { answer_text: 'Try Kitchen Co.', competitors: [], named: false },
      gemini: { answer_text: 'Try Kitchen Co.', competitors: [], named: false, firms_read: true },
      ai_overview: { answer_text: 'Kitchen fitters near you.', competitors: [] },
    },
  }];
  const ctx = { named: { businessName: 'Caterfix Kitchens', trade: 'kitchen fitter', town: 'Chippenham' } };
  const old = scoreHookRun(null, rows, ctx);
  const marked = markFirmsUnread(old, rows);
  const cg = marked.results.find((r) => r.engine === 'chatgpt');
  const gm = marked.results.find((r) => r.engine === 'gemini');
  ok(cg?.firmsUnread === true, 'unmarked answer on a marked audit is flagged unread');
  ok(!gm?.firmsUnread, 'a read answer is not flagged');
  const audit = { business_name: 'Caterfix Kitchens', business_type: 'kitchen fitter', location_text: 'Chippenham' };
  const oldCard = scoreHookAuditForCard({ audit: { ...audit, created_at: '2026-11-01T00:00:00Z' }, state: null, runResults: null, rows });
  const newCard = scoreHookAuditForCard({ audit: { ...audit, created_at: '2026-12-04T10:36:00Z' }, state: null, runResults: null, rows });
  ok(oldCard.score.results.every((r) => !r.firmsUnread) && !oldCard.score.overviews.some((o) => o.firmsUnread), 'older audits (no marks) are never flagged');
  ok(newCard.score.results.some((r) => r.firmsUnread), 'the card flags unread answers on a new audit');
  ok(JSON.stringify(marked.results.map((r) => r.status)) === JSON.stringify(old.results.map((r) => r.status)), 'the flag never changes a status');
  ok(marked.score === old.score || JSON.stringify(marked.score) === JSON.stringify(old.score), 'the flag never changes the score');
}
ok(firmsMarkedFor('2026-12-04T10:36:00Z') && !firmsMarkedFor('2026-11-01T00:00:00Z') && !firmsMarkedFor(null), 'firmsMarkedFor uses the v3 start');
ok(/not "none named"/.test(FIRMS_UNREAD_TEXT), 'the unread wording says it is not "none named"');

if (failures) { console.error(`\n${failures} failure(s)`); process.exit(1); }
console.log('\nall firm-read-ids checks passed');
