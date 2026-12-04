/* ════════════════════════════════════════════════════════════════════════════════════════════════
   THE NUMBER'S DAILY COLD CAP — WHAT THE COUNTRY SETTINGS ADD UP TO, 60 WHEN META PULLS IT IN.
   ⛔ 2026-12-04 (Paul, docs/whatsapp-uk-daily-cap.md): there is NO fixed daily number in code any more. It was 200, and it silently
   beat the UK's own "WhatsApp a day" setting (400). The cap is now the caps of the countries that are switched on, added up, and
   never above Meta's tier. Each country's own cap still binds that country (whatsappColdGuard.ts).
   History (2026-11-23 pm, docs/whatsapp-queue-200-spread.md). Supersedes the morning's RED 60 / YELLOW 100 / GREEN 150 (docs/whatsapp-fewer-failures.md): the quality colour no longer sets a cap.
     · The WHOLE NUMBER sends at most that total of cold messages a London day, never more than COLD_HOURLY_MAX (30)
       in any rolling hour, spread evenly over the send window (the queue's pacing; at least COLD_MIN_GAP_MIN between queue sends).
     · SAFETY NET → SAFETY_DAILY_COLD_CAP (60): Meta LOWERED the messaging limit (tier under TIER_2K), or
       FLAGGED / RESTRICTED / BANNED the number, or says it cannot send, or the reading cannot be read (absent / stale). Paul is
       emailed on the turn into it by whatsapp-number-health (safetyNetEmail). The tripwire's full stop (whatsappNumberHealth.ts)
       is unchanged and still wins: this is the floor under it, never a raise.
   The reading is the cached read-only Graph API reading whatsapp-number-health stores every 15 minutes. Nothing here calls Meta.
   ⛔ PURE, relative imports only: the queue, send-whatsapp-message and inbox-scheduled-send reach it through the cold guard.
   ════════════════════════════════════════════════════════════════════════════════════════════════ */
import { HEALTH_STALE_AFTER_MIN, numberLimited, tierLimit, tierRank, tierWords } from './whatsappNumberHealth.ts';

/** The safety net: Meta lowered the limit or flagged the number, or we cannot read it. */
export const SAFETY_DAILY_COLD_CAP = 60;
/** The most cold messages in any rolling hour. 2026-11-30 (Paul: 200 in an 8-hour day, one every 2–3 minutes): 20 → 30. */
export const COLD_HOURLY_MAX = 30;
/** The shortest gap between two queue sends: 60 / COLD_HOURLY_MAX, so a short window left can never burst (3 → 2 on 2026-11-30). */
export const COLD_MIN_GAP_MIN = 2;
/** The messaging tier the number normally has. A tier below it is "Meta lowered our messaging limit". */
export const BASELINE_TIER = 'TIER_2K';

/** What the stored row says about the number (whatsapp_outreach_state). */
export interface NumberMeta {
  meta_messaging_tier?: string | null;
  meta_number_status?: string | null;
  meta_can_send?: string | null;
  meta_health_ok_at?: string | null;
}

/** tierLimit = Meta's own limit on NEW conversations in any rolling 24 hours, from the stored tier (null = unlimited / not read). */
export interface NumberCapVerdict { cap: number; safety: string | null; tierLimit?: number | null }

/** Why the safety net is on, from what Meta says (null = Meta says nothing wrong). Readability is separate (numberDailyCap).
 *  Meta's can_send_message LIMITED is NOT in here: the number has read LIMITED since 2 Nov while delivering normally. */
export function metaSafetyReason(m: NumberMeta | null | undefined): string | null {
  if (numberLimited(m?.meta_number_status, m?.meta_can_send)) {
    const s = String(m?.meta_number_status ?? '').trim().toUpperCase();
    return `Meta says the number is ${s && s !== 'CONNECTED' ? s.toLowerCase() : 'blocked from sending'}`;
  }
  const r = tierRank(m?.meta_messaging_tier);
  const base = tierRank(BASELINE_TIER) as number;
  if (r != null && r < base) return `Meta lowered the messaging limit to ${tierWords(m?.meta_messaging_tier) ?? m?.meta_messaging_tier}`;
  return null;
}

/** The number's cold cap for today. `asked` = the caps of the countries that are on, added up (whatsappColdGuard numberColdState).
 *  A reading we do not have is the safety net, never "unlimited". */
export function numberDailyCap(m: NumberMeta | null | undefined, asked: number, now: Date = new Date()): NumberCapVerdict {
  const want = Number.isFinite(asked) ? Math.max(0, Math.floor(asked)) : SAFETY_DAILY_COLD_CAP;
  const why = metaSafetyReason(m);
  if (why) return { cap: Math.min(SAFETY_DAILY_COLD_CAP, want), safety: why };
  const okAt = m?.meta_health_ok_at ? Date.parse(m.meta_health_ok_at) : NaN;
  if (!m || !Number.isFinite(okAt) || now.getTime() - okAt > HEALTH_STALE_AFTER_MIN * 60_000) {
    return { cap: Math.min(SAFETY_DAILY_COLD_CAP, want), safety: "Meta's reading of the number could not be read" };
  }
  /* 2026-11-30 (Paul: "stay under the number's Meta daily limit, read the current tier"): never above the tier's own limit. */
  const tl = tierLimit(m?.meta_messaging_tier);
  return { cap: tl != null ? Math.min(want, tl) : want, safety: null, tierLimit: tl };
}

/** What Meta's tier still allows: its limit less the cold sends in the last 24 hours (Meta counts a ROLLING 24 hours, not the
 *  London day). null = no tier limit known (the daily cap alone applies; an unread tier is already the safety net). */
export function tierRoomLeft(limit: number | null | undefined, sendTimesMs: readonly number[], now: Date = new Date()): number | null {
  if (limit == null || !Number.isFinite(limit)) return null;
  const dayAgo = now.getTime() - 24 * 3_600_000;
  const used = sendTimesMs.filter((t) => t > dayAgo && t <= now.getTime()).length;
  return Math.max(0, limit - used);
}

/** The words the screens show beside the cap. */
export function numberCapWord(v: NumberCapVerdict): string {
  return v.safety ? `Safety limit: ${v.safety}` : 'Normal limit';
}

/** The email Paul gets on the turn into the safety net (whatsapp-number-health). */
export function safetyNetEmail(reason: string): { subject: string; lines: string[] } {
  return {
    subject: `WhatsApp: cold limit dropped to ${SAFETY_DAILY_COLD_CAP} a day (${reason})`,
    lines: [
      `${reason}. Cold WhatsApp for the whole number is now limited to ${SAFETY_DAILY_COLD_CAP} a day (normally each country's own "WhatsApp a day" setting).`,
      "It goes back to the normal limit by itself once Meta's reading is back to normal.",
      '', 'Check the number in WhatsApp Manager.',
    ],
  };
}

/** When the hour cap frees a slot: an hour after the oldest send inside the last hour. Null = not at the cap. */
export function hourCapRetryAt(sendTimesMs: readonly number[], now: Date = new Date()): Date | null {
  const hourAgo = now.getTime() - 3_600_000;
  const inHour = sendTimesMs.filter((t) => t > hourAgo && t <= now.getTime()).sort((a, b) => a - b);
  if (inHour.length < COLD_HOURLY_MAX) return null;
  return new Date(inHour[inHour.length - COLD_HOURLY_MAX] + 3_600_000);
}
