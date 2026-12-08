/* A PACING STAMP NEVER OUTLIVES THE QUEUE GROWING (2026-12-08, docs/whatsapp-queue-stalled-2026-12-08.md).
   08:53 one lead left → next send 11:31; Paul queued 4 at 09:33 → "Not moving since 09:33". Replays that morning on the pure rule,
   checks a normal day is paced exactly as before, plus source pins on the queue. Nothing here can message anyone. */
import { readFileSync } from 'node:fs';
import { PACE_MAX_GAP_MIN, TICK_SLACK_MS, effectiveNextSendMs, evenPaceGapMin, longestPaceGapMin, pacingStampMs } from '../src/lib/whatsappPace.ts';

let f = 0;
const ok = (c: unknown, m: string) => { if (!c) { f++; console.log('  FAIL ' + m); } else console.log('  PASS ' + m); };
const read = (p: string) => readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
const at = (hhmm: string) => Date.parse(`2026-12-08T${hhmm}:00Z`); // December: London = UTC
const intoAt = (ms: number) => Math.max(0, (ms - at('07:00')) / 60000);
const leftAt = (ms: number) => Math.max(0, (at('21:30') - ms) / 60000);
const win = (ms: number) => ({ minutesLeftInWindow: leftAt(ms), minutesIntoWindow: intoAt(ms), nowMs: ms });
const seeded = (seed: number) => () => { seed = (seed * 1103515245 + 12345) % 2 ** 31; return seed / 2 ** 31; };

console.log('this morning, replayed');
{
  const g = evenPaceGapMin({ minutesLeftInWindow: leftAt(at('08:53')), minutesIntoWindow: intoAt(at('08:53')), toSend: 1, floorMin: 10 }, () => 0);
  ok(g >= 150 && g <= PACE_MAX_GAP_MIN, `a near-empty queue at 08:53 sets a ${g}-minute gap (the stall)`);
  const stored = at('11:31') + 33_000;
  const lastSend = at('08:53') + 13_000;
  const eff = effectiveNextSendMs({ ...win(at('10:56')), storedMs: stored, lastSendMs: lastSend, toSend: 4, floorMin: 10 });
  ok(eff != null && eff < at('10:56'), '4 queued at 10:56: due now, not at 11:31');
  ok(effectiveNextSendMs({ ...win(at('09:34')), storedMs: stored, lastSendMs: lastSend, toSend: 4, floorMin: 10 })! > at('09:34'),
    'queued at 09:33: not instantly, it waits out the pace a 4-deep queue would have had from 08:53');
}

console.log('a normal day (nothing newly queued) is paced exactly as before');
{
  const rand = seeded(7);
  let bites = 0, n = 0;
  for (const depth of [1, 2, 3, 5, 12, 40, 200]) {
    for (const sendAt of ['07:00', '08:30', '11:10', '14:00', '16:45', '20:00']) {
      for (let k = 0; k < 20; k++) {
        const s = at(sendAt);
        const gap = evenPaceGapMin({ minutesLeftInWindow: leftAt(s), minutesIntoWindow: intoAt(s), toSend: Math.max(1, depth - 1), floorMin: 10 }, rand);
        const stored = pacingStampMs(s, gap);
        for (let t = 1; t <= gap; t += 7) { // every tick until it is due, queue one shorter than before the send
          n++;
          const eff = effectiveNextSendMs({ ...win(s + t * 60_000), storedMs: stored, lastSendMs: s, toSend: Math.max(1, depth - 1), floorMin: 10 });
          if (eff !== stored) bites++;
        }
      }
    }
  }
  ok(bites === 0, `the cap never moves a stamp the pace set (${n} ticks checked)`);
}

console.log('only ever earlier, never faster than the floors');
{
  const lastSend = at('09:00');
  const base = { ...win(at('09:05')), floorMin: 10 };
  ok(effectiveNextSendMs({ ...base, storedMs: at('09:12'), lastSendMs: lastSend, toSend: 2 }) === at('09:12'), 'a stamp already sooner than the cap stands');
  const many = effectiveNextSendMs({ ...base, storedMs: at('11:00'), lastSendMs: lastSend, toSend: 500 });
  ok(many === lastSend + longestPaceGapMin({ minutesLeftInWindow: leftAt(lastSend), minutesIntoWindow: intoAt(lastSend), toSend: 500, floorMin: 10 }) * 60_000 - TICK_SLACK_MS
    && many! >= lastSend + 10 * 60_000 - TICK_SLACK_MS, 'a huge queue still keeps the admin floor (10 min) from the last send');
  const noFloor = effectiveNextSendMs({ ...base, floorMin: null, storedMs: at('11:00'), lastSendMs: lastSend, toSend: 5000 });
  ok(noFloor! >= lastSend + 2 * 60_000 - TICK_SLACK_MS, 'and never under the 2-minute minimum');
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
