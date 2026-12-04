/* THE EVEN PACE — 200 IN AN 8-HOUR DAY (2026-11-30, Paul; docs/whatsapp-queue-pacing-200-a-day.md).
   Pure rules (the pace, Meta's tier, the failure spike, the quality pause and its resume) plus source pins on the queue.
   Nothing here can message anyone. */
import { readFileSync } from 'node:fs';
import {
  PACE_JITTER, PACE_MAX_GAP_MIN, PACE_MIN_GAP_MIN, SEND_DAY_SPREAD_MIN, TICK_SLACK_MS,
  evenPaceGapMin, evenPaceTargetMin, pacingStampMs, sendsLeftToday, spreadMinutes,
} from '../src/lib/whatsappPace.ts';
import { COLD_HOURLY_MAX, numberDailyCap, tierRoomLeft } from '../src/lib/whatsappQualityCap.ts';
import { numberColdState, type ColdSendRow } from '../src/lib/whatsappColdGuard.ts';
import { AUTO_RESUME_AFTER_MIN, SPIKE_FAILS, SPIKE_WINDOW, autoResumeVerdict, failureSpike, qualityDropPause, queuePauseVerdict, type SendRow } from '../src/lib/queuePauseRules.ts';

let f = 0;
const ok = (c: unknown, m: string) => { if (!c) { f++; console.log('  FAIL ' + m); } else console.log('  PASS ' + m); };
const read = (p: string) => readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
const NOW = new Date('2026-11-30T09:00:00Z'); // 09:00 London (GMT)
const ago = (min: number) => new Date(NOW.getTime() - min * 60_000).toISOString();
/** A seeded random, so the simulations are the same every run. */
const seeded = (seed: number) => () => { seed = (seed * 1103515245 + 12345) % 2 ** 31; return seed / 2 ** 31; };

console.log('the target: what goes today, spread to 8 hours after the window opened (07:00 → 15:00)');
{
  ok(spreadMinutes({ minutesLeftInWindow: 870, minutesIntoWindow: 0 }) === 480, '07:00: 8 hours');
  ok(spreadMinutes({ minutesLeftInWindow: 750, minutesIntoWindow: 120 }) === 360, '09:00: 6 hours (a fixed end, not a rolling one)');
  ok(spreadMinutes({ minutesLeftInWindow: 330, minutesIntoWindow: 540 }) === 330, '16:00: what is left of the window');
  ok(spreadMinutes({ minutesLeftInWindow: 100, minutesIntoWindow: 100 }) === 100, 'the window ends first: the window');
}
{
  ok(SEND_DAY_SPREAD_MIN === 480 && PACE_MIN_GAP_MIN === 2 && PACE_MAX_GAP_MIN === 180, '8 hours, never under 2 minutes, never over 3 hours');
  ok(Math.abs(evenPaceTargetMin({ minutesLeftInWindow: 870, toSend: 200 }) - 2.4) < 1e-9, '200 at 07:00 (14.5 h left): 480 / 200 = 2.4 minutes');
  ok(Math.abs(evenPaceTargetMin({ minutesLeftInWindow: 870, toSend: 184 }) - 480 / 184) < 1e-9, "184 queued: about 2.6 minutes");
  ok(evenPaceTargetMin({ minutesLeftInWindow: 870, toSend: 400 }) === 2, 'more than 240 queued: the 2-minute floor, never faster');
  ok(evenPaceTargetMin({ minutesLeftInWindow: 120, toSend: 20 }) === 6, 'late in the day: what is left of the window (2 h / 20 = 6)');
  ok(evenPaceTargetMin({ minutesLeftInWindow: 870, toSend: 24 }) === 20, 'a small queue spreads evenly too (24 over 8 h = 20 minutes)');
  ok(evenPaceTargetMin({ minutesLeftInWindow: 870, toSend: 1 }) === 180, 'one left: never more than 3 hours');
  ok(evenPaceTargetMin({ minutesLeftInWindow: 870, toSend: 200, floorMin: 5 }) === 5, 'an admin floor above 2 is kept');
  ok(evenPaceTargetMin({ minutesLeftInWindow: 0, toSend: 50 }) === 2 && evenPaceTargetMin({ minutesLeftInWindow: 300, toSend: 0 }) === 2, 'nothing left: the floor (the gates hold the sends)');
}

console.log('the gap: whole minutes, a mix of 2s and 3s, never a burst');
{
  const rand = seeded(42);
  const gaps = Array.from({ length: 2000 }, () => evenPaceGapMin({ minutesLeftInWindow: 870, toSend: 184 }, rand));
  const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
  ok(gaps.every((g) => Number.isInteger(g) && g >= 2 && g <= 4), 'every gap is 2–4 whole minutes for 184 queued');
  ok(Math.abs(mean - 480 / 184) < 0.08, `the average is the target (${mean.toFixed(2)} vs ${(480 / 184).toFixed(2)})`);
  ok(gaps.filter((g) => g === 2).length > 300 && gaps.filter((g) => g === 3).length > 300, 'both 2s and 3s happen (random, not a fixed beat)');
  const fast = Array.from({ length: 500 }, () => evenPaceGapMin({ minutesLeftInWindow: 870, toSend: 1000 }, rand));
  ok(fast.every((g) => g >= 2), 'a huge queue never goes under 2 minutes');
  ok(PACE_JITTER > 0 && PACE_JITTER <= 0.2, 'the random stretch is small');
  const big = evenPaceGapMin({ minutesLeftInWindow: 870, toSend: 1 }, () => 0.999);
  ok(big <= 180, 'never over 3 hours, even stretched');
}

console.log('the stamp: the tick that should send is never missed');
{
  ok(TICK_SLACK_MS > 0 && TICK_SLACK_MS < 60_000, 'the slack is under a minute, so a send is never a tick early');
  // A tick at T starts the send; it is written d seconds later; the next ticks run at T + k minutes.
  const T = NOW.getTime();
  for (const d of [2_000, 15_000, 30_000]) {
    for (const g of [2, 3]) {
      const stamp = pacingStampMs(T + d, g);
      const k = [1, 2, 3, 4].find((n) => T + n * 60_000 >= stamp);
      ok(k === g, `a ${g}-minute gap written ${d / 1000}s into the tick sends on tick +${g} (got +${k})`);
    }
  }
}

console.log('a simulated day: 200 queued at 07:00 are done in about 8 hours, at most 30 in any hour');
{
  const rand = seeded(7);
  let t = 7 * 60; // minutes from London midnight
  let left = 200;
  const sentAt: number[] = [];
  while (left > 0 && t < 21 * 60 + 30) {
    sentAt.push(t);
    left--;
    const g = evenPaceGapMin({ minutesLeftInWindow: 21 * 60 + 30 - t, minutesIntoWindow: t - 7 * 60, toSend: Math.max(1, left) }, rand);
    t += g;
  }
  const doneAt = sentAt[sentAt.length - 1];
  ok(sentAt.length === 200, 'all 200 go the same day');
  ok(doneAt <= 7 * 60 + 8 * 60 + 15, `the last goes by about 15:00 (at ${Math.floor(doneAt / 60)}:${String(doneAt % 60).padStart(2, '0')})`);
  const worstHour = Math.max(...sentAt.map((s) => sentAt.filter((x) => x >= s && x < s + 60).length));
  ok(worstHour <= COLD_HOURLY_MAX, `never more than ${COLD_HOURLY_MAX} in any hour (worst ${worstHour})`);
  ok(sentAt.every((s, i) => i === 0 || s - sentAt[i - 1] >= 2), 'never closer than 2 minutes');
}

console.log('a simulated day at the UK setting of 400: they all fit before 21:30, still at most 30 an hour and 2 minutes apart');
{
  const worst = { n: 400, hour: 0, gap: 99 };
  for (let seed = 1; seed <= 20; seed++) {
    const rand = seeded(seed);
    const sentAt: number[] = [];
    for (let t = 7 * 60, left = 400; left > 0 && t < 21 * 60 + 30;) {
      sentAt.push(t); left--;
      t += evenPaceGapMin({ minutesLeftInWindow: 21 * 60 + 30 - t, minutesIntoWindow: t - 7 * 60, toSend: Math.max(1, left) }, rand);
    }
    worst.n = Math.min(worst.n, sentAt.length);
    worst.hour = Math.max(worst.hour, ...sentAt.map((s) => sentAt.filter((x) => x >= s && x < s + 60).length));
    worst.gap = Math.min(worst.gap, ...sentAt.slice(1).map((s, i) => s - sentAt[i]));
  }
  ok(worst.n >= 390, `about 400 go in the window (fewest in 20 days: ${worst.n})`);
  ok(worst.hour <= COLD_HOURLY_MAX && worst.gap >= 2, `hourly cap and gap kept (worst hour ${worst.hour}, shortest gap ${worst.gap})`);
}

console.log("what it spreads: the queue's depth, never more than the allowance");
{
  ok(sendsLeftToday(184, 200) === 184 && sendsLeftToday(500, 200) === 200, 'depth, capped by what the number has left');
  ok(sendsLeftToday(null, 120) === 120, 'depth unknown (lite status read): the allowance');
  ok(sendsLeftToday(50, 0) === 0, 'nothing left today: 0');
}

console.log("Meta's tier, read from the stored reading");
{
  const meta = (tier: string) => ({ meta_messaging_tier: tier, meta_number_status: 'CONNECTED', meta_can_send: 'AVAILABLE', meta_health_ok_at: NOW.toISOString() });
  ok(numberDailyCap(meta('TIER_2K'), 400, NOW).cap === 400 && numberDailyCap(meta('TIER_2K'), 400, NOW).tierLimit === 2000, 'TIER_2K: the 400 that was set, Meta allows 2,000');
  ok(numberDailyCap(meta('TIER_2K'), 2500, NOW).cap === 2000, 'settings above the tier: never above 2,000');
  ok(numberDailyCap(meta('TIER_10K'), 400, NOW).cap === 400, 'a higher tier never raises what was set');
  ok(numberDailyCap(meta('TIER_UNLIMITED'), 400, NOW).cap === 400 && numberDailyCap(meta('TIER_UNLIMITED'), 400, NOW).tierLimit === null, 'unlimited: what was set');
  ok(numberDailyCap(meta('TIER_1K'), 400, NOW).cap === 60, 'a tier below 2K is still the safety net (60), unchanged');
  ok(numberDailyCap({ ...meta('TIER_2K'), meta_health_ok_at: ago(600) }, 400, NOW).cap === 60, 'no fresh reading: the safety net, never a guess');
  const times = Array.from({ length: 1990 }, (_, i) => NOW.getTime() - (60 + i * 0.5) * 60_000);
  ok(tierRoomLeft(2000, times, NOW) === 10, "1,990 in the last 24 hours: room for 10");
  ok(tierRoomLeft(null, times, NOW) === null, 'no tier limit: no tier room rule');
  ok(tierRoomLeft(2000, [NOW.getTime() - 25 * 3_600_000], NOW) === 2000, 'sends over 24 hours ago do not count');
  // The tier binds over a rolling 24 hours: yesterday's late sends still count this morning.
  const row = (msAgo: number): ColdSendRow => ({ created_at: new Date(NOW.getTime() - msAgo).toISOString(), phone: '447700900123', template: 'initial_contact', user_id: null, delivery_status: 'delivered' });
  const yesterday = Array.from({ length: 2000 }, (_, i) => row(9.5 * 3_600_000 + i * 0.4 * 60_000)); // before London midnight, inside 24 h
  const st = numberColdState({ sends: yesterday, meta: meta('TIER_2K') } as never, NOW);
  ok(st.left === 0 && st.block?.code === 'quality_cap' && /2000 new conversations in 24 hours/.test(st.block.reason), "Meta's 24-hour limit used: held, and the rest carry over");
  ok(st.block && st.block.retryAt.getTime() > NOW.getTime(), '…until the oldest of them is 24 hours old');
}

console.log('the failure spike pauses');
{
  const r = (min: number, s: string | null, code: number | null = null): SendRow => ({ created_at: ago(min), delivery_status: s, error_code: code });
  ok(SPIKE_WINDOW === 20 && SPIKE_FAILS === 12, '12 of the last 20 settled sends');
  const mixed = Array.from({ length: 20 }, (_, i) => r(40 - i * 2, i % 5 < 3 ? 'failed' : 'delivered'));
  ok(failureSpike(mixed).failed === 12 && queuePauseVerdict(mixed).pause && queuePauseVerdict(mixed).kind === 'refused', '12 of 20 failed with deliveries between → pause');
  const normal = Array.from({ length: 20 }, (_, i) => r(40 - i * 2, i % 5 === 0 ? 'failed' : 'delivered'));
  ok(!queuePauseVerdict(normal).pause, '4 of 20 failed (normal) → no pause');
  const leads = Array.from({ length: 20 }, (_, i) => r(40 - i * 2, i % 5 < 3 ? 'failed' : 'delivered', i % 5 < 3 ? 131026 : null));
  ok(!queuePauseVerdict(leads).pause, 'not-on-WhatsApp failures (a lead problem) never count');
  ok(queuePauseVerdict([r(1, 'failed', 131048)]).pause, 'one block / spam-limit error still pauses at once');
}

console.log('a quality drop to YELLOW or RED pauses, and starts again only on GREEN');
{
  ok(qualityDropPause('GREEN', 'YELLOW', ago(30), NOW).pause && qualityDropPause('GREEN', 'RED', ago(30), NOW).pause, 'GREEN → YELLOW or RED: pause, however short GREEN held');
  ok(!qualityDropPause('RED', 'GREEN', ago(30), NOW).pause, 'going up never pauses');
  ok(AUTO_RESUME_AFTER_MIN.quality === 60, 'a quality pause may resume after an hour');
  const base = { paused: true, pauseSource: 'auto', kind: 'quality', pausedAt: ago(90), resumeAt: ago(30), healthOkAt: ago(5), numberLimited: false, coldStopAt: null };
  ok(!autoResumeVerdict({ ...base, rating: 'RED' }, NOW).resume, 'still RED: stays paused');
  ok(!autoResumeVerdict({ ...base, rating: 'YELLOW' }, NOW).resume, 'YELLOW: stays paused');
  ok(autoResumeVerdict({ ...base, rating: 'GREEN' }, NOW).resume, 'GREEN again: starts again by itself');
  ok(autoResumeVerdict({ ...base, kind: 'refused', rating: 'RED' }, NOW).resume, 'other kinds are unchanged by the rating');
}

console.log('wiring');
{
  const q = read('supabase/functions/process-whatsapp-queue/index.ts');
  ok(/const toSendToday = sendsLeftToday\(queueDepth, coldLeft\);/.test(q), 'the queue spreads what will really go today');
  ok((q.match(/nextPacingStamp\(toSendToday, pace\)/g) ?? []).length === 3, 'every lane paces by it (opener, report follow-up, opener follow-up)');
  ok(/new Date\(pacingStampMs\(Date\.now\(\), gapMin\)\)/.test(q), 'the stamp takes the tick slack off');
  ok(/rating: \(rs\.meta_quality_rating as string \| null\) \?\? null,/.test(q), 'the auto-resume reads the rating');
  ok(/const WINDOW_START = 7;/.test(q) && /const WINDOW_END_MIN = 21 \* 60 \+ 30;/.test(q), 'the London window is unchanged (07:00–21:30)');
  ok(/windowOpenForDigits\(/.test(q), "each lead's own local window is unchanged");
}

if (f) { console.log(`\n${f} FAILED`); process.exit(1); }
console.log('\nALL PASS');
