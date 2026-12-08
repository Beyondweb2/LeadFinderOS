/* ════════════════════════════════════════════════════════════════════════════════════════════════
   THE WHATSAPP QUEUE'S PACE AND AUTO-PAUSE — ONE RULE (2026-10-14, test day; docs/test-day-outreach.md).

   The send-gap floor (1 min) was a code constant in process-whatsapp-queue, so changing it meant a deploy. It now lives in
   whatsapp_outreach_state (id 1), set by the admin on the WhatsApp queue panel; NULL = the default below. This leaf turns the
   stored values into the numbers the drip uses — the edge function and the panel both import it (relative .ts imports only:
   edge-reachable).

   ⛔ THERE IS NO TEAM CAP (2026-11-02). Each country has its own (src/lib/whatsappColdGuard.ts); whatsapp_outreach_state.daily_cap
   is no longer read and stays in the table, NULL. One WhatsApp number (WHATSAPP_PHONE_NUMBER_ID) sends for the whole team and
   Meta limits how many NEW people it may message per 24 hours by its tier: the panel warns if the caps add up to more than that.
   ⛔ THE DRIP SENDS AT MOST ONE MESSAGE PER CRON TICK (every minute). The pacing spreads what the countries that are on have left
   over the minutes left in the London window, never faster than the floor.
   ⛔ AUTO-PAUSE: when the queue's own sends in the last hour mostly FAIL, the queue pauses itself and says why —
   failures in a burst usually mean the number is being limited or blocked, and carrying on makes it worse. A person
   resumes it; nothing resumes it automatically.
   ════════════════════════════════════════════════════════════════════════════════════════════════ */

/** The minimum minutes between two queue sends when the admin has set none (unchanged from the constant). */
export const DEFAULT_GAP_FLOOR_MIN = 1;
/** The slowest floor the admin may choose (one send an hour). */
export const MAX_GAP_FLOOR_MIN = 60;
/** The largest per-person daily queue limit that can be typed (a typo guard, not a business rule). */
export const MAX_PERSON_DAILY_LIMIT = 1000;

/** Auto-pause: look at the queue's own sends in this many minutes… */
export const AUTO_PAUSE_WINDOW_MIN = 60;
/** …only once there are at least this many of them (a single bad number never pauses the team)… */
export const AUTO_PAUSE_MIN_ATTEMPTS = 8;
/** …and pause when at least this share failed. Normal is about 5% (100 of ~1,900 over 30 days, measured 2026-10-14);
 *  8 October 2026 had 19 of 20 fail. */
export const AUTO_PAUSE_FAIL_SHARE = 0.5;

export interface StoredPace {
  min_gap_minutes?: number | null;
  person_daily_limit_default?: number | null;
}

export interface EffectivePace {
  gapFloorMin: number;
  /** The per-person daily queue limit for a salesperson with none of their own. null = no limit. */
  personDefault: number | null;
}

const wholeIn = (v: unknown, lo: number, hi: number): number | null => {
  if (typeof v !== 'number' || !Number.isFinite(v) || !Number.isInteger(v)) return null;
  return v < lo || v > hi ? null : v;
};

/** The stored row → the numbers the drip uses. An absent or out-of-range value is the default. */
export function effectivePace(row: StoredPace | null | undefined): EffectivePace {
  return {
    gapFloorMin: wholeIn(row?.min_gap_minutes, 1, MAX_GAP_FLOOR_MIN) ?? DEFAULT_GAP_FLOOR_MIN,
    personDefault: wholeIn(row?.person_daily_limit_default, 0, MAX_PERSON_DAILY_LIMIT),
  };
}

export type PaceField = 'min_gap_minutes' | 'person_daily_limit_default' | 'person_limit';

/** Validate ONE value the admin typed. null = clear it (back to the default / no limit). Refused, never clamped. */
export function checkPaceValue(field: PaceField, v: unknown): { ok: true; value: number | null } | { ok: false; error: string } {
  if (v === null || v === '' || v === undefined) return { ok: true, value: null };
  const n = typeof v === 'string' ? Number(v.trim()) : v;
  const [lo, hi] = field === 'min_gap_minutes' ? [1, MAX_GAP_FLOOR_MIN] : [0, MAX_PERSON_DAILY_LIMIT];
  const w = wholeIn(n, lo, hi);
  return w === null ? { ok: false, error: `${field}_out_of_range` } : { ok: true, value: w };
}

/** Should the queue pause itself? `attempts` = the queue's own non-test sends in the window; `failed` = those failed. */
export function autoPauseVerdict(attempts: number, failed: number): { pause: boolean; reason: string | null } {
  if (!(attempts >= AUTO_PAUSE_MIN_ATTEMPTS) || !(failed >= 0)) return { pause: false, reason: null };
  if (failed / attempts < AUTO_PAUSE_FAIL_SHARE) return { pause: false, reason: null };
  return {
    pause: true,
    reason: `${failed} of the last ${attempts} queue messages failed in the past ${AUTO_PAUSE_WINDOW_MIN} minutes. ` +
      'The queue paused itself so the number is not limited or blocked. Check the failures, then press Resume.',
  };
}

/** A send status that counts as a failure for the auto-pause (Meta said no, or it never left). */
export const FAILED_SEND_STATUSES = ['failed', 'failed_temporary'] as const;

/* ════════════════════════════════════════════════════════════════════════════════════════════════
   THE FAILURE-RUN BREAKER (2026-11-23 pm, docs/whatsapp-queue-200-spread.md). On 23 Nov every one of the queue's 19 cold sends
   failed (07:00–12:13 London) and the auto-pause above never tripped: at RED's slow pace only 3–4 went an hour, never the 8 it
   needs inside 60 minutes. Each failure also marked a lead No WhatsApp for good (one strike). A RUN of failures with nothing
   delivered in between is the number being refused, not a few dead numbers (normal is ~12% failed: 5 in a row by chance is about
   1 in 40,000), so it pauses the queue whatever the pace. A person resumes it, as for the auto-pause.
   ⛔ Settled sends only: a send still "sent" (no report yet, or a phone that is off) neither breaks nor extends a run.
   ⛔ The one-strike pass never strikes a failure that was part of such a run (strikeSinceAfterRuns): it says nothing about the lead.
   ════════════════════════════════════════════════════════════════════════════════════════════════ */

/** Failed cold sends in a row (nothing delivered between) that pause the queue. */
export const FAILURE_RUN_PAUSE = 5;
/** How far back the breaker looks. */
export const FAILURE_RUN_LOOKBACK_HOURS = 6;

export interface RunSendRow { created_at: string; delivery_status: string | null }
const RUN_OK: ReadonlySet<string> = new Set(['delivered', 'read', 'played']);
const RUN_FAIL: ReadonlySet<string> = new Set(['failed', 'failed_temporary', 'no_whatsapp']);

const byTime = (a: RunSendRow, b: RunSendRow) => Date.parse(a.created_at) - Date.parse(b.created_at);

/** Settled sends, oldest first, as true (delivered) / false (failed). */
function settled(rows: readonly RunSendRow[]): Array<{ at: number; ok: boolean }> {
  return [...rows].sort(byTime).flatMap((r): Array<{ at: number; ok: boolean }> => {
    const s = String(r.delivery_status ?? '');
    const at = Date.parse(r.created_at);
    if (!Number.isFinite(at)) return [];
    return RUN_OK.has(s) ? [{ at, ok: true }] : RUN_FAIL.has(s) ? [{ at, ok: false }] : [];
  });
}

/** How many of the newest settled sends failed in a row. */
export function currentFailureRun(rows: readonly RunSendRow[]): number {
  const s = settled(rows);
  let n = 0;
  for (let i = s.length - 1; i >= 0 && !s[i].ok; i--) n++;
  return n;
}

/** Should the queue pause itself for a run of failures? */
export function failureRunVerdict(rows: readonly RunSendRow[]): { pause: boolean; reason: string | null } {
  const n = currentFailureRun(rows);
  if (n < FAILURE_RUN_PAUSE) return { pause: false, reason: null };
  return {
    pause: true,
    reason: `The last ${n} queue messages all failed, with none delivered in between. WhatsApp is refusing the number's cold ` +
      'messages, so the queue paused itself before more leads were marked No WhatsApp. Check WhatsApp Manager, then press Resume.',
  };
}

/** The one-strike pass's start: never earlier than the lookback, and after the end of the latest run of FAILURE_RUN_PAUSE or more
 *  failures (those failures were the number being refused, not the leads). */
export function strikeSinceAfterRuns(rows: readonly RunSendRow[], lookbackStart: Date): Date {
  const s = settled(rows);
  let since = lookbackStart.getTime();
  let run = 0;
  for (let i = 0; i < s.length; i++) {
    run = s[i].ok ? 0 : run + 1;
    if (run >= FAILURE_RUN_PAUSE) since = Math.max(since, s[i].at + 1);
  }
  return new Date(since);
}

/** The runs of FAILURE_RUN_PAUSE or more failures (nothing delivered between), as [first failure, last failure] in ms. The per-lead
 *  one-strike check leaves out a failure inside one (2026-11-23 pm: the 25 leads struck while WhatsApp refused the number). */
export function failureRunWindows(rows: readonly RunSendRow[]): Array<[number, number]> {
  const s = settled(rows);
  const out: Array<[number, number]> = [];
  let start = -1;
  let run = 0;
  const close = (endIdx: number) => { if (run >= FAILURE_RUN_PAUSE) out.push([s[start].at, s[endIdx].at]); };
  for (let i = 0; i < s.length; i++) {
    if (s[i].ok) { close(i - 1); run = 0; start = -1; continue; }
    if (run === 0) start = i;
    run++;
  }
  if (run > 0) close(s.length - 1);
  return out;
}

/** Is this moment inside one of the windows? */
export function insideFailureRun(atMs: number, windows: ReadonlyArray<[number, number]>): boolean {
  return windows.some(([a, b]) => atMs >= a && atMs <= b);
}

/* ════════════════════════════════════════════════════════════════════════════════════════════════
   THE EVEN PACE — ABOUT ONE EVERY 2–3 MINUTES (2026-11-30, Paul: "clear 200 queued messages within an 8-hour UK sending day";
   docs/whatsapp-queue-pacing-200-a-day.md). Before this the queue spread the number's whole ALLOWANCE (200) over the whole London
   window (14.5 h), jittered 0.55–1.65×, so gaps ran 3–7 minutes and 200 took the full day.
   Now:
     · WHAT it spreads: what will really go today — the queue's depth, never more than the allowance left (number cap, Meta tier).
     · OVER WHAT: until SEND_DAY_SPREAD_MIN (8 hours) after the window opened (07:00 → 15:00), a FIXED end so the day finishes (a
       rolling "next 8 hours" slows down as it goes and never finishes). Past that, or if the window ends first, what is left of
       the window. The window itself is unchanged.
     · HOW FAST: never closer than PACE_MIN_GAP_MIN (2), whatever the admin floor says if it is higher. A small random stretch
       (±PACE_JITTER) then a random whole-minute rounding whose average is the target, so gaps are a mix of 2s and 3s, never a burst.
   ⛔ The cron ticks once a minute and sends at most one lead per tick, so a gap is whole minutes: pacingStampMs takes TICK_SLACK_MS
     off the stamp so the tick that should send is never missed by the seconds the send itself took (that slip is why a 3-minute
     floor paced ~4 and the 4.4-minute target paced ~7).
   ════════════════════════════════════════════════════════════════════════════════════════════════ */

/** The hours the queue aims to finish its day's sends in (Paul: an 8-hour sending day). */
export const SEND_DAY_SPREAD_MIN = 8 * 60;
/** The shortest gap between two queue sends. */
export const PACE_MIN_GAP_MIN = 2;
/** The longest gap the pacing ever sets (a tiny queue early in the day still sends before lunch). */
export const PACE_MAX_GAP_MIN = 180;
/** The random stretch on the target gap, each way. Small: the rounding to whole minutes already varies the gaps. */
export const PACE_JITTER = 0.15;
/** Taken off the stamp so the next due tick is never missed by the seconds the send took. Under a minute, so never early. */
export const TICK_SLACK_MS = 40_000;

export interface PaceInput { minutesLeftInWindow: number; minutesIntoWindow?: number | null; toSend: number; floorMin?: number | null }

/** The minutes the day's sends are spread over: to 8 hours after the window opened, or the rest of the window once past that. */
export function spreadMinutes(a: Pick<PaceInput, 'minutesLeftInWindow' | 'minutesIntoWindow'>): number {
  const left = Math.max(0, Number(a.minutesLeftInWindow) || 0);
  const into = Math.max(0, Number(a.minutesIntoWindow) || 0);
  const toTarget = SEND_DAY_SPREAD_MIN - into;
  return toTarget > 0 ? Math.min(left, toTarget) : left;
}

/** The target gap in minutes (before the random part): what goes today spread to 8 hours after the window opened. */
export function evenPaceTargetMin(a: PaceInput): number {
  const floor = Math.max(PACE_MIN_GAP_MIN, Number(a.floorMin) || 0);
  const mins = spreadMinutes(a);
  const n = Math.floor(Number(a.toSend) || 0);
  if (n <= 0 || mins <= 0) return floor;
  return Math.min(PACE_MAX_GAP_MIN, Math.max(floor, mins / n));
}

/** The gap for the next send, in WHOLE minutes: the target stretched by up to ±PACE_JITTER, then rounded up or down at random so
 *  the average is the target (2.6 → a 3 six times in ten, a 2 four times). Never under the floor, never over PACE_MAX_GAP_MIN. */
export function evenPaceGapMin(a: PaceInput, rand: () => number = Math.random): number {
  const floor = Math.max(PACE_MIN_GAP_MIN, Math.ceil(Number(a.floorMin) || 0));
  const target = evenPaceTargetMin(a);
  const stretched = Math.max(floor, target * (1 - PACE_JITTER + rand() * 2 * PACE_JITTER));
  const whole = Math.floor(stretched);
  const gap = rand() < stretched - whole ? whole + 1 : whole;
  return Math.min(PACE_MAX_GAP_MIN, Math.max(floor, gap));
}

/** The stored next-send stamp for a gap: now + the gap, less the tick slack. */
export function pacingStampMs(nowMs: number, gapMin: number): number {
  return nowMs + gapMin * 60_000 - TICK_SLACK_MS;
}

/* ⛔ A STAMP NEVER OUTLIVES THE QUEUE GROWING (2026-12-08, docs/whatsapp-queue-stalled-2026-12-08.md). next_send_at is written
   only after a send, from the queue as it was THEN. At 08:53 one lead was left, so the rest of the day was spread over that one and
   the next send went to 11:31 (the 180-minute ceiling, jittered); Paul queued 4 more at 09:33 and nothing went for two hours ("Not
   moving since 09:33"). Each tick now caps the stored stamp at: the last send + the LONGEST gap the even pace could set for the
   queue as it is NOW (the target stretched by the full jitter, rounded up, + 1 minute; deterministic, so it does not flap). So on
   a normal day the cap never bites and the pace is exactly as before; it only brings a send EARLIER once the queue has grown,
   never later, and never under the admin floor or the 2-minute minimum. */
export function longestPaceGapMin(a: PaceInput): number {
  return Math.min(PACE_MAX_GAP_MIN, Math.ceil(evenPaceTargetMin(a) * (1 + PACE_JITTER)) + 1);
}
/** The window figures are NOW's; the gap is measured as the pace saw the day at the last send (the day shrinking since must not
 *  make the cap bite on its own). */
export function effectiveNextSendMs(a: PaceInput & { storedMs: number | null; lastSendMs: number | null; nowMs?: number }): number | null {
  if (a.storedMs == null || !Number.isFinite(a.storedMs)) return a.storedMs ?? null;
  if (a.lastSendMs == null || !Number.isFinite(a.lastSendMs) || !(Math.floor(Number(a.toSend) || 0) > 0)) return a.storedMs;
  const elapsed = Math.max(0, ((a.nowMs ?? Date.now()) - a.lastSendMs) / 60_000);
  const atLastSend: PaceInput = { ...a, minutesLeftInWindow: (Number(a.minutesLeftInWindow) || 0) + elapsed,
    minutesIntoWindow: Math.max(0, (Number(a.minutesIntoWindow) || 0) - elapsed) };
  return Math.min(a.storedMs, pacingStampMs(a.lastSendMs, longestPaceGapMin(atLastSend)));
}

/** How many messages the queue will really try to send today: its depth, never more than the allowance left. */
export function sendsLeftToday(queueDepth: number | null | undefined, allowanceLeft: number): number {
  const left = Math.max(0, Math.floor(Number(allowanceLeft) || 0));
  if (queueDepth == null) return left;
  const d = Number(queueDepth);
  return Number.isFinite(d) && d >= 0 ? Math.min(left, Math.floor(d)) : left;
}
