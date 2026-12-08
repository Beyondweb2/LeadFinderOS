/* A PACING STAMP NEVER OUTLIVES THE QUEUE GROWING (2026-12-08, docs/whatsapp-queue-stalled-2026-12-08.md).
   08:53 one lead left → next send 11:31; Paul queued 4 at 09:33 → "Not moving since 09:33". Replays that morning on the pure rule,
   plus source pins on the queue. Nothing here can message anyone. */
import { readFileSync } from 'node:fs';
import { PACE_MAX_GAP_MIN, TICK_SLACK_MS, effectiveNextSendMs, evenPaceGapMin, evenPaceTargetMin } from '../src/lib/whatsappPace.ts';

let f = 0;
const ok = (c: unknown, m: string) => { if (!c) { f++; console.log('  FAIL ' + m); } else console.log('  PASS ' + m); };
const read = (p: string) => readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
const at = (hhmm: string) => Date.parse(`2026-12-08T${hhmm}:00Z`); // December: London = UTC
const into = (hhmm: string) => (at(hhmm) - at('07:00')) / 60000;
const left = (hhmm: string) => (at('21:30') - at(hhmm)) / 60000;

console.log('this morning, replayed');
{
  // 08:53: one sent, the queue then had nothing else → toSend floors at 1, the gap hits the 3-hour ceiling (jittered down to ~158).
  const g = evenPaceGapMin({ minutesLeftInWindow: left('08:53'), minutesIntoWindow: into('08:53'), toSend: 1, floorMin: 10 }, () => 0);
  ok(g >= 150 && g <= PACE_MAX_GAP_MIN, `a near-empty queue at 08:53 sets a ${g}-minute gap (the stall)`);
  const stored = at('11:31') + 33_000;
  const lastSend = at('08:53') + 13_000;
  // 10:56 with the 4 Paul queued: the cap is 08:53 + (244 min / 4 = 61) → 09:54, already past → sends on this tick.
  const eff = effectiveNextSendMs({ storedMs: stored, lastSendMs: lastSend, minutesLeftInWindow: left('10:56'), minutesIntoWindow: into('10:56'), toSend: 4, floorMin: 10 });
  ok(eff != null && eff < at('10:56'), '4 queued at 10:56: due now, not at 11:31');
  ok(eff === lastSend + evenPaceTargetMin({ minutesLeftInWindow: left('10:56'), minutesIntoWindow: into('10:56'), toSend: 4, floorMin: 10 }) * 60_000 - TICK_SLACK_MS,
    'the cap is the last send + the even-pace gap for the queue now (no jitter)');
}

console.log('only ever earlier, never faster than the pace');
{
  const lastSend = at('09:00');
  const base = { minutesLeftInWindow: left('09:05'), minutesIntoWindow: into('09:05'), floorMin: 10 };
  ok(effectiveNextSendMs({ ...base, storedMs: at('09:12'), lastSendMs: lastSend, toSend: 2 }) === at('09:12'), 'a stamp already sooner than the cap stands');
  const many = effectiveNextSendMs({ ...base, storedMs: at('11:00'), lastSendMs: lastSend, toSend: 500 });
  ok(many === lastSend + 10 * 60_000 - TICK_SLACK_MS, 'a huge queue still keeps the admin floor (10 min) from the last send');
  const noFloor = effectiveNextSendMs({ ...base, floorMin: null, storedMs: at('11:00'), lastSendMs: lastSend, toSend: 5000 });
  ok(noFloor === lastSend + 2 * 60_000 - TICK_SLACK_MS, 'and never under the 2-minute minimum');
  ok(effectiveNextSendMs({ ...base, storedMs: at('11:00'), lastSendMs: null, toSend: 4 }) === at('11:00'), 'no last send known: the stored stamp stands');
  ok(effectiveNextSendMs({ ...base, storedMs: at('11:00'), lastSendMs: lastSend, toSend: 0 }) === at('11:00'), 'nothing to send: the stored stamp stands');
  ok(effectiveNextSendMs({ ...base, storedMs: null, lastSendMs: lastSend, toSend: 4 }) === null, 'no stamp: still none');
}

console.log('wiring');
{
  const q = read('supabase/functions/process-whatsapp-queue/index.ts');
  ok(/const storedNextSendAt: string \| null = stateRow\?\.next_send_at \?\? null;/.test(q), 'the stored stamp is read');
  ok(/select\("next_send_at, paused, updated_at"\)/.test(q), 'with when it was written');
  ok(/effectiveNextSendMs\(\{\s*storedMs: Date\.parse\(storedNextSendAt\)/.test(q), 'the queue caps it by the rule');
  ok(/cappedNextMs < Date\.parse\(storedNextSendAt\)/.test(q), 'earlier only');
  ok(/if \(nextSendAt && new Date\(nextSendAt\) > new Date\(\) && !force && !sendNow && !qaDrill\)/.test(q), 'the pacing gate reads the capped stamp');
  ok((q.match(/nextPacingStamp\(toSendToday, pace\)/g) ?? []).length === 3, 'the stamp written after a send is unchanged');
}

if (f) { console.log(`\n${f} FAILED`); process.exit(1); }
console.log('\nALL PASS');
