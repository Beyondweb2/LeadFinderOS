import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { toWhatsAppDigits } from "../../../src/lib/waNumber.ts";
import { marketWindowOpen, windowOpenForDigits } from "../../../src/lib/sendWindow.ts";
import { ABROAD_MARKETS, COUNTRY_OFF, MARKET_NAME, channelOn, mobileMarketOf, type Market } from "../../../src/lib/outreachMarkets.ts";
import { heldCountryOff } from "../../../src/lib/countryHold.ts";
import { phoneProblemWords } from "../../../src/lib/phoneCountry.ts";
import { AU_ZONE_COLUMNS, auLeadTz } from "../../../src/lib/auLeadZone.ts";
import { NOT_A_MOBILE, NOT_A_MOBILE_REASON, templateDestinationRefusal } from "../../../src/lib/whatsAppDestination.ts";
import { loadCountrySettings } from "../_shared/country-settings.ts";
import { applyStrike, claimColdSlot, coldGateFor, loadColdFacts, whatsappStruckOut } from "../_shared/cold-whatsapp-gate.ts";
import { coldAllowanceLeft, coldVerdict, numberColdState, restingAbroad, teamColdCount, type ColdVerdict } from "../../../src/lib/whatsappColdGuard.ts";
import { HIGH_RISK_HELD_WORDS, likelihoodRank, likelihoodSendable, whatsAppLikelihood } from "../../../src/lib/whatsappLikelihood.ts";
import { STRUCK_OUT_WORDS } from "../../../src/lib/whatsappOneStrike.ts";
import { isInitialOpener, queueOpenerToSend } from "../../../src/lib/openerVariant.ts";
import { isUkColdDestination, NOT_A_UK_MOBILE } from "../../../src/lib/ukColdDestination.ts";
import { statusBeforeQueue, statusWhenWhatsAppUnavailable, statusWithContactEvidence } from "../../../src/lib/coldWhatsAppEligibility.ts";
import { leadAccess, resolveActor } from "../_shared/access.ts";
import { paidMode } from "../_shared/protection.ts";
import { classifyFailure, leadFailurePatch } from "../_shared/whatsapp-failure.ts";
import { checkSuppressed, suppress } from "../_shared/suppression.ts";
import { isColdOutreachTemplate, NEEDS_PRIOR_WHATSAPP, NEEDS_PRIOR_WHATSAPP_REASON } from "../../../src/lib/coldOutreach.ts";
import { MANUAL_ONLY_REASON, MANUAL_ONLY_TEMPLATES } from "../../../src/lib/goneCold.ts";
import { rivalHookDecision, templateNeedsRivals } from "../../../src/lib/rivalHook.ts";
/* ⚠️ templateBodyParams IS DELIBERATELY NOT IMPORTED ANY MORE. This file used to assemble one
   send payload by hand from it, which is how video_template went out without its video header for
   its entire life. Payloads come from claimTemplatePayload, which reads the registry. */
import { renderTemplateBody, claimTemplatePayload, sendViaGraph, errorColumns, WA_TEMPLATES, TEMPLATES_NEEDING_REAL_NAME, firstNameFrom, templateAwaitingApproval, type TemplateVar } from "../_shared/whatsapp-send.ts";
import { hookFollowupEligible } from "../_shared/hook-followup-eligibility.ts";
import { freeWindowSwap, lastInboundMsFor, tradeForFreeText } from "../_shared/free-window.ts";
import { contactFollowupEligible } from "../_shared/contact-followup-eligibility.ts";
import { resolveOnboardingFollowupVars } from "../_shared/onboarding-followup.ts";
import { classifyLineType } from "../_shared/line-type.ts";
import {
  runOutreachAuditAhead, decideOutreachAudit, readAuditStates, templateNeedsAudit,
} from "../_shared/outreach-audit.ts";
import { campaignsRepresented } from "../_shared/campaign-interleave.ts";
import { resolveAuditReplyVars } from "../_shared/audit-reply.ts";
import { goCodeFor, trackReportLink } from "../_shared/tracked-link.ts";
import { logOutboundMessage } from "../_shared/outbound-log.ts";
import { initialWithLinkBody } from "../../../src/lib/initialWithLink.ts";
import { POLITE_HOOK3_TEMPLATE as HOOK3_TEMPLATE, politeHook3Body as hook3Words } from "../../../src/lib/webdevReport.ts";
import { buildsFromAudit } from "../../../src/lib/templateRouting.ts";
import { AUDIT_ONLY_STATUS, DEFAULT_FIRST_REPLY_TEMPLATE, FIRST_REPLY_MODES, autoReplyEnvOn, autoReplyToggleOn, firstReplyMode, firstReplyTemplate, isDecline, isStaleAutoReply, modeSends, parseFirstReplyMode, phoneSuppressed, pitchEverSent } from "../_shared/auto-reply-rules.ts";
import { effectiveFirstReplyMode } from "../../../src/lib/firstReplyAutomation.ts";
import { WAITING_PITCH_EXPIRED_REASON, WAITING_PITCH_STATUSES, isWaitingPitchExpired, waitingPitchCutoffIso } from "../../../src/lib/auditPitchRule.ts";
import { SETTLED_TOWN_NOTES } from "../_shared/place-details.ts";
import { createTemplateSnapshot } from "../../../src/lib/whatsappTemplateSnapshot.ts";
import { checkPaceValue, effectiveNextSendMs, effectivePace, evenPaceGapMin, evenPaceTargetMin, pacingStampMs, sendsLeftToday, strikeSinceAfterRuns, type EffectivePace } from "../../../src/lib/whatsappPace.ts";
import { PAUSE_LOOKBACK_HOURS, autoResumeAt, autoResumeVerdict, failureKind, pauseAlert, pauseNote, queuePauseVerdict, stuckBellKey, temporaryBackoffMinutes, temporaryInARow } from "../../../src/lib/queuePauseRules.ts";
import { healthVerdict, numberLimited, tierLimit, type StoredHealth } from "../../../src/lib/whatsappNumberHealth.ts";
import { STRONG_STATUSES, postgrestList } from "../../../src/lib/strongStatuses.ts";
import { qaSendVerdict } from "../../../src/lib/qaSafety.ts";
import { loadQaExclusions, qaSendHold } from "../_shared/qa-guard.ts";
import { formatVisibilityScore, REPORT_OFFER_REFUSAL_WORDS, REPORT_OFFER_TEMPLATE, REPORT_OFFER_WARNING_WORDS, reportOfferRefusal, reportOfferWarnings, ukWordedTemplateRefusal, UK_WORDED_TEMPLATES, type ReportOfferRefusal } from "../../../src/lib/reportOfferTemplate.ts";
import { prospectOnlyTemplateRefusal } from "../../../src/lib/prospectOnly.ts";
import { senderMessageName } from "../_shared/sender-name.ts";
import {
  fairQueueOrder, hhmmLondon, NO_SENDER_KEY, senderKeyOf, senderNextSendAt, senderQueueLine, sendersRepresented,
  stuckReasonWords, stuckSince, type SenderLead,
} from "../_shared/queue-fairness.ts";
import { raiseOperatorAlert } from "../_shared/audit-alerts.ts";
import { bellOnly } from "../_shared/operator-bell.ts";
import { operatorAppUrl } from "../../../src/config/operatorApp.ts";
import { templateAvailability } from "../_shared/template-status.ts";
import { videoCheck, videoClaim, videoRelease } from "../_shared/video-how-it-works.ts";
import { NEVER_AUTO_REASON, NEVER_AUTO_TEMPLATES, VIDEO_HOW_IT_WORKS } from "../../../src/lib/videoHowItWorks.ts";
import { TEMPLATE_UNAVAILABLE_CODES } from "../../../src/lib/whatsappLinkTemplates.ts";
import { HOOK_INCOMPLETE_REASON, HOOK_NO_GAP_REASON } from "../_shared/audit-reply.ts";
import { META_ERROR_MEANINGS, maskSecrets, metaErrorPartsFromResponse, partsFromStoredError, type SendErrorParts } from "../../../src/lib/sendErrorMeaning.ts";

// process-whatsapp-queue — the WhatsApp outreach processor.
//
// SAFETY-FIRST. TEST_MODE is ON by default: it logs "WOULD SEND …" and updates
// status exactly as a real send would, but calls NOTHING at Meta. A real send
// happens ONLY when WHATSAPP_TEST_MODE === "off" (exactly) AND a token exists.
//
// One send per invocation. Triggered every 10 min by pg_cron (service-role), or
// manually by an admin (a "Run test tick" button) — admins may pass {force:true}
// to bypass the window + spacing FOR OBSERVATION, but only while TEST_MODE is on;
// when live, force is ignored and the window/cap/spacing are always enforced.
//
// Guards (server-side, never UI-only):
//   • 7am–9:30pm Europe/London window (DST-correct via Intl, not the cron schedule)
//   • Each country's own cold cap (src/lib/whatsappColdGuard.ts, 2026-11-02; there is no team cap any more). The DAILY_CAP notes below are history.
//     ⛔ THIS SAID "40" WHILE THE CONSTANT WAS 100, and Paul believed his cap was 40 because of it.
//     Never write the number here twice: name the constant, which cannot go stale.
//   • randomised spacing via whatsapp_outreach_state.next_send_at
//   • only status='queued' leads; never re-messages contacted/replied
//
// verify_jwt = false (auth verified in-handler).

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const GRAPH_VERSION = "v21.0";
/* THE DAILY BRAKE. Change this one number to change the cap — it is read in three places (the
   status payload, the tick's cap check, and the pacing calculation below) and nowhere else.
   Counted as a CALENDAR DAY IN EUROPE/LONDON, not a rolling 24 hours and not the operator's local
   time: `sentToday` counts whatsapp_sends rows since londonDayStartUtcIso(). It resets at London
   midnight, which is 07:00 in Bangkok.
   It counts EVERY row in whatsapp_sends, which since the send-logging fix includes Inbox replies and
   auto-replies, not just this campaign. On 2026-07-27 that mattered: 40 sends hit the cap exactly,
   13 of them automated audit_reply pitches rather than campaign sends.

   ⛔ 120 — AND IT PACES RATHER THAN STOPS, WHICH IS THE THING TO UNDERSTAND. While the
   floor sat at 20 minutes this number could be anything above ~43 and change nothing: the floor
   bound everything. Halving the floor to 10 (2026-08-08) makes it matter, and Paul's advisor's
   guidance was 60 while ramping; raised to 100 on 2026-08-09 on Paul's call, reply rates good and
   the rating Green. Raised to 120 on 2026-08-12, same reason: rating still Green, ramping on.
   ⚠️ RAISED FROM 60 AFTER ONE DAY AT 60, WHICH IS FASTER THAN THE ADVICE THE
   NUMBER ENCODES. Recorded here rather than argued away: the trigger to drop it back is the quality
   rating leaving Green, and there is nothing automatic that will do that — it is a thing Paul
   watches.
   ⚠️ IT IS NEVER ACTUALLY REACHED. Simulated over 5,000 days at the real jitter: the cap stops a
   day 0% of the time. It binds through the PACING formula instead — baseGap is
   minutesUntilWindowEnd() / (DAILY_CAP - sentToday), so the cap sets the target rate and the day
   lands just under it. Measured effect of this constant, everything else equal:
       DAILY_CAP 60  -> ~54 sends/day (p10 53, p90 56), median gap 20 min, 3.0/hour
       DAILY_CAP 100 -> ~77 sends/day,                  median gap 10 min
   So raising it is how you go faster, and it should only be raised while the rating is Green.

   🔴 120 BUYS ABOUT +9%, NOT +20%, AND THERE IS A HARD CEILING JUST ABOVE IT. Re-simulated
   2026-08-12 over 5,000 days on the REAL grid (ticks every 10 min — measured, see below — one send
   per tick, jitter and floor exactly as coded). The model reproduces BOTH figures already recorded
   above (60 → 54.4, 100 → 77.4), which is why its new rows are trustworthy:
       DAILY_CAP 100 -> 77.4 sends/day (p10 76, p90 79), median gap 10 min, cap reached 0% of days
       DAILY_CAP 120 -> 84.4 sends/day (p10 83, p90 86), median gap 10 min, cap reached 0% of days
       DAILY_CAP 140 -> 87.0 sends/day — AND 200 GIVES 87.0 TOO. That is the grid, not the cap.
   ⛔ SO ~87/DAY IS THE CEILING AT THE CURRENT FLOOR AND SCHEDULE, AND 120 REACHES 84 OF IT. Raising
   this constant past ~140 changes literally nothing. Above 60 the target gap early in the day is
   already below SEND_GAP_FLOOR_MIN (870/119 ≈ 7.3 min at 120), so the FLOOR sets the rate and the
   cap only decides how long into the evening the floor keeps being hit.
   ⚠️ SO THIS IS NEARLY THE END OF THIS LEVER. To go faster afterwards the order is
   SEND_GAP_FLOOR_MIN first, then the cron schedule (DB-only — CLAUDE.md §8). Do not reach for the
   cap again and wonder why nothing happened.
   🔴 AND THE REAL ARGUMENT FOR 120 IS NOT SPEED AT ALL — IT IS THAT REPLIES EAT THIS ALLOWANCE
   WITHOUT BEING LIMITED BY IT. `send-whatsapp-message` deliberately does NOT enforce the cap
   (in-window replies are exempt), but it DOES write a whatsapp_sends row, and `sentToday` counts
   every row. So the reply path spends the queue's budget and cannot be throttled by it.
   Measured 2026-08-12 on the busiest real day, **2026-08-11: 85 sends against a cap of 100** —
       48  initial_contact   (the queue: 52 of the 85 landed on the +0 cron grid)
       30  audit_reply       ┐
        5  free text         ├ 37 reply-path sends, unpaced, any hour of day
        2  re_engage_49         ┘
   The queue itself only managed 48 that day — well under its simulated 77 — so the cap was not
   reached. But a day where the queue runs at pace AND replies run hot is 77 + 37 = 114, which at 100
   would have stopped the QUEUE mid-afternoon while the replies (correctly) carried on. 120 buys back
   that headroom. ⚠️ It does not remove the risk: at 120 the same day is still 114 of 120.
   ⚠️ LOWERING THE CAP ALSO SLOWS THE PACING, WHICH IS THE POINT AND IS EASY TO MISREAD AS A BUG.
   baseGap is minutesUntilWindowEnd() / (DAILY_CAP - sentToday), so 60 gives 870/60 ≈ 14.5 min at
   07:00 where 100 gave 8.7 and 120 gives 7.3 (floored to 10). The gap is derived from the cap by
   construction: the queue spreads whatever the cap is across the window rather than racing to it and
   stopping.

   ✅ 120 → 200 ON 2026-08-22, AND THE CEILING ABOVE WAS LIFTED THE ONLY WAY IT COULD BE — THE CRON.
   The "~87/day ceiling" and "raising past ~140 does nothing" notes above were TRUE at a 10-minute
   cron and a 10-minute floor. Both were changed together this day so 200 is actually reachable:
     • SEND_GAP_FLOOR_MIN 10 → 4 (below), so the pacing targets ~4–5 min instead of clamping to 10;
     • the cron `whatsapp-queue-run` moved from every-10-minutes to every-4-minutes — DB-ONLY,
       applied by hand in the SQL editor (CLAUDE.md §8). At a 4-minute cron there are ~15 ticks/hour
       × 14.5 h ≈ 217 ticks in the window, one send each, so 200 fits with headroom. baseGap at 07:00
       is 870/199 ≈ 4.37 min, floored at 4.
   ⛔ ALL THREE MOVE TOGETHER OR NOTHING CHANGES. Cap 200 with a 10-minute cron is still ~87/day (the
   grid binds); a 4-minute cron with the floor still 10 is still ~87/day (the floor binds). If you
   step this cap up or down while watching the quality rating, you can do so freely — but if you ever
   want MORE than ~200 you must also speed the cron again, and if you drop the cap low the floor-4
   pacing simply spreads fewer sends wider. Lowering the cap alone is always safe.
   ⚠️ The reply-path-eats-the-budget point below still stands, with more room now (200 not 120). */
/* ✅ 200 → 400 ON 2026-09-14, AND AGAIN ALL THREE NUMBERS MOVE TOGETHER OR NOTHING CHANGES.
   The note above is the second time this was learned; this is the third. Re-simulated 5,000 days
   against the real formula before changing anything, and the model reproduces every figure already
   recorded here (cap 200 / floor 3 / cron 10 → 87.0; floor 10 on a 4-min cron → 73), which is what
   makes the new rows trustworthy:
       cap 400, floor 3, cron 4   → 218/day   the GRID binds (217 ticks), floor irrelevant
       cap 400, floor 1, cron 4   → 218/day   identical — proving the floor was NOT what bound
       cap 400, floor 1, cron 3   → 290/day   grid again
       cap 400, floor 1, cron 2   → 364/day   rounding loss: a jittered 3-min gap waits for +4
       cap 400, floor 1, cron 1   → 399/day   cap reached on 4.7% of days
   ⛔ SO ONLY A ONE-MINUTE CRON REACHES 400. The target gap is 870/399 ≈ 2.18 min, so any grid
   coarser than that is the ceiling no matter what this constant says — raising the cap alone moves
   the number from 175 to 218 and stops. That is the same mistake as raising a cap on something
   stuck at 3, which is why it was simulated rather than argued.
   ⛔ AND THE FLOOR HAD TO GO TO 1. At a 1-minute grid a floor of 2 clamps the 2.18 target upward and
   gives ~334/day; at 1 every integer gap lands exactly on a tick and nothing is lost to rounding.
   The floor must never exceed the target gap, and the grid must never exceed it either.
   ⚠️ THE PACING IS UNTOUCHED AND MUST STAY SO. baseGap = minutesUntilWindowEnd()/(cap - sentToday)
   is what stops the queue dumping a day's sends in an hour; 400 simply makes it aim at 2.18 min
   instead of 4.37. The queue still spreads whatever the cap is across the window.
   🔴 THE CAP IS NOT THE BINDING CONSTRAINT TODAY AND THIS NUMBER WILL NOT CHANGE THAT BY ITSELF.
   Measured over the 14 days to 2026-09-14: 42.4 sends/day on the 7-day mean, best day 109, against
   a cap of 200 the queue never approached. The queue is SUPPLY-limited — eligible leads with a
   completed audit — not cap-limited. 400 raises the ceiling; it does not fill the queue.
   🔴 AND THE APIFY BUDGET IS A HARDER LIMIT THAN META'S. A hook audit costs $0.0329 (measured over
   120 billed runs, purpose='audit', 1 run each), so 400 sends/day ≈ $13.16/day of Apify. On
   2026-09-14 the cycle had $141.42 left with 20 days to run: that is 10.7 days at 400/day, i.e. dry
   nine days before the cycle resets. Budget-neutral for the whole cycle is ~215/day. Paul's call —
   recorded so the number is not rediscovered when audits start failing 402 (the 2026-07-30
   incident). */
/* ✅ 400 → ADMIN-SET, DEFAULT 800, ON 2026-10-14 (test day). The cap and the gap floor are no longer constants here:
   they are whatsapp_outreach_state.daily_cap / min_gap_minutes, set on the WhatsApp queue panel, read through ONE rule
   (src/lib/whatsappPace.ts effectivePace — NULL = DEFAULT_DAILY_CAP 800 / DEFAULT_GAP_FLOOR_MIN 1; never above
   MAX_DAILY_CAP, Meta's first established tier). Inside the handler DAILY_CAP is that effective cap. Everything above
   about the grid still holds: one send per one-minute tick, 870 ticks in the window, so 800 is close to the most the
   drip can reach — the pacing formula is unchanged.
   ⛔ 2026-11-02: THAT CAP IS GONE. Each country has its own (src/lib/whatsappColdGuard.ts); the pacing spreads what the countries that
   are on have left (coldLeft) over the minutes left, and daily_cap is no longer read. */
/* ══ THE SEND GAP ═══════════════════════════════════════════════════════════════════════
   ⚠️ THESE WERE BARE LITERALS INSIDE THE PACING EXPRESSION. The floor in particular — the single
   number that decided real throughput for months — had no name, so nothing could reference it, no
   comment could be attached to it, and the header comment above described it from memory.

   SEND_GAP_FLOOR_MIN: 20 → 10 on 2026-08-08, then 10 → 4 → 3 on 2026-08-22 (with DAILY_CAP → 200 and
   the cron moved to every-4-minutes, all together — see the DAILY_CAP note). At 20 the queue managed
   a measured 2.0 sends/hour and ~29 a day across 377 real sends. The brake came off in stages as the
   quality rating held Green.
   ⛔ THE FLOOR AND THE CRON GRID BIND TOGETHER — NEITHER ALONE. This function wakes on the cron
   schedule and sends AT MOST ONE lead per tick, so a target gap is rounded UP to the next tick. While
   the cron was every-10-minutes the grid dominated any floor below 10 (a +4 target still landed on
   the next +10 tick), which is why the floor could not be dropped usefully without also speeding the
   cron.
   ⛔ 4 → 3 ON 2026-08-22, AND THE REASON IS THE ROUNDING, MEASURED. At a 4-minute floor on a
   4-minute cron the QUEUE lane paced ~8 min, not 4: next_send_at landed at T+4, the +4 cron tick
   fired a hair before it, so the send slipped to the tick after — two grid steps, ~8 min, ~108/day
   queue-only. A floor of 3 puts next_send_at at T+3, comfortably BEFORE the next +4 tick, so that
   tick is eligible and the send lands ~4 min after the last — true ~4-min queue cadence, ~200/day
   without leaning on reply traffic. The floor must sit BELOW the grid for the next tick to catch it;
   going faster still would need the cron faster, not this constant.
   ⚠️ The cron schedule lives ONLY in the database (CLAUDE.md §8) — there is no migration for it, so
   it cannot be read or changed from this repo. Reschedule it by unscheduling `whatsapp-queue-run`
   then re-scheduling it at a 4-minute interval calling public.invoke_whatsapp_queue() (the exact SQL
   was handed to Paul with this change).

   SEND_GAP_JITTER_*: widened from 0.6–1.4 to 0.55–1.65 so consecutive gaps differ by more ticks.
   ⚠️ Jitter cannot hide the grid. Sends happen when the cron fires, so their clock times are
   always near 10-minute marks whatever this band is; what the band varies is HOW MANY ticks are
   skipped between sends, which is what stops a visible fixed cadence. Widening it further would not
   change the first fact. */
/* ⛔ HOW FAR PAST A NOT-READY LEAD THE DRIP MAY LOOK (2026-09-14). The queue is strict FIFO and
   sends ONE lead per tick; before this, a lead whose audit was still running returned the WHOLE
   tick, so every lead behind it waited too — including ones whose audits had finished an hour
   earlier. Measured that day: 40 leads queued, 11 audits run, 6+ complete, and TWO messages sent in
   68 minutes. Throughput was one send per audit-completion, serialised, not one per tick.
   ⚠️ A LOOK-AHEAD, NOT A REORDERING. The queue order never changes: the oldest lead is still
   examined first on every single tick, and the moment its audit is ready it sends. Skipping is what
   this tick does when the head is not ready, not a position the head loses.
   ⚠️ Bounded because each candidate costs a read. Ten is far more than the concurrency cap of 3, so
   there is always a ready lead within reach whenever one exists. */
const QUEUE_LOOKAHEAD = 60;
/* ⛔ HOW MANY QUEUED LEADS ARE READ AND RE-ORDERED BEFORE THE LOOK-AHEAD PICKS FROM THEM
   (2026-09-14). The read is ordered by queued_at — global FIFO — so reading only QUEUE_LOOKAHEAD
   rows meant the window was frequently ONE campaign: measured that day, 95 leads in two campaigns
   and all ten candidates belonged to the older one. The scan is now wide enough to SEE every
   campaign, interleaveByCampaign re-orders it, and the look-ahead picks from the fair order.
   ⛔ 400 IS THE SAME TRUNCATION CEILING AS THE AUDIT HORIZON, FOR THE SAME REASON. readAuditStates
   does one `.in()` over the chosen candidates and gets back one row PER AUDIT, and PostgREST caps a
   result at db-max-rows — measured at exactly 1000 on this project. Leads whose audits fall off the
   end read as "never audited". Fan-out is ~1 audit per lead (1,014 audits over 994 leads; p99 2), so
   the look-ahead's own `.in()` at 60 is trivial and the SCAN at 400 stays well inside the cap.
   ⚠️ IT IS STILL A HORIZON. Past 400 queued, campaigns queued after the 400th lead are invisible
   until the front clears — the same FIFO truncation this fixes, one order of magnitude out. */
const QUEUE_SCAN = 400;
/** The stored phone prefix of each abroad market (MY / SG are stored E.164; Australian numbers come from Google as +61). */
const HELD_PHONE_PREFIX: Record<Exclude<Market, "UK">, string> = { MY: "+60", SG: "+65", AU: "+61" };
/* ⛔ THE QUEUE SENDS TO UK MOBILES ONLY (2026-11-23, Paul; docs/whatsapp-fewer-failures.md). Malaysia, Singapore and Australia
   were 37–78% failures. Their switches still govern a PERSON's send; the drip never picks an abroad lead, whatever a switch
   says, and its pacing spreads the UK's allowance alone. A held abroad lead stays queued (nothing written). */
/* ⛔ 2026-11-30 (Paul: "the 48 AU web-dev mobiles must actually send"): Australia is back in the queue's markets, but ONLY while its
   own WhatsApp switch is on (heldCountryOff / channelOn below). The switch is Paul's, on the WhatsApp queue panel; this code never
   turns it on. Everything else for Australia is unchanged: each lead's own state zone (09:00–17:00 Mon–Fri their time, a lead
   with no state is held), Australia's own daily cap, the first-sends probe and its 24-hour rest, the number's 200. Malaysia and
   Singapore stay out. */
const QUEUE_MARKETS: readonly Market[] = ["UK", "AU"];
/** How far back each tick's one-strike pass looks (the one-off backfill looked at everything). */
const ONE_STRIKE_LOOKBACK_MS = 3 * 24 * 3_600_000;

/* ⛔ 3 → 1 ON 2026-09-14, WITH DAILY_CAP → 400 AND THE CRON → EVERY MINUTE. See the DAILY_CAP note
   for the simulation. The rule that decides this constant has not changed since it was written:
   THE FLOOR MUST SIT BELOW THE GRID, or a target gap rounds up to the tick after next and the lane
   paces at two grid steps. At a 1-minute cron a floor of 1 IS the grid, and because gaps are whole
   minutes every one of them lands exactly on a tick — so nothing is lost to rounding, which is why
   1 gets 399/day where 2 gets ~334. ⚠️ 1 is the floor of the floor: pg_cron cannot go below a
   minute, so there is no faster grid to sit under. If more throughput is ever wanted, this is not
   the lever — the WINDOW is (870 minutes today). */
/* The floor is now pace.gapFloorMin (admin-set, default 1 — the value this constant held). */
/* 2026-11-30: SEND_GAP_CEILING_MIN (180) and the 0.55–1.65 jitter moved into src/lib/whatsappPace.ts (PACE_MAX_GAP_MIN, PACE_JITTER):
   the even pace is one pure rule the tests can run. */

const WINDOW_START = 7;              // 07:00 Europe/London (inclusive)
const WINDOW_END_MIN = 21 * 60 + 30; // 21:30 Europe/London (exclusive) — minutes-from-midnight so the :30 is honoured
const CLAIM_ORIGIN = "https://yoursites.uk"; // claim links live at /s/<share_token>
const TZ = "Europe/London";

// Approved templates allowlist. `vars` is the BODY variable order for THIS template
// ({{1}} = vars[0], {{2}} = vars[1]); the send fills them strictly in that order, so a
// template with a different layout (e.g. URL first) is never sent with the values
// swapped. The four original templates are {{1}}=name, {{2}}=url — keep that order
// (they're live). `lang` MUST match the template's registered language in Meta exactly.
// A name missing from this list now REFUSES THE SEND with error "unknown_template" and drops the
// lead out of the queue with that reason — it no longer falls back to another template. Every new
// template MUST still be added here (and to _shared/whatsapp-send.ts's WA_TEMPLATES), the
// difference being that forgetting is now visible instead of silently sending the wrong pitch.
const TEMPLATES: Record<string, { lang: string; vars: TemplateVar[] }> = {
  booking_page_intro: { lang: "en", vars: ["name", "url"] },
  no_website_barbers: { lang: "en", vars: ["name", "url"] }, // renamed from free_website_intro to match Meta
  barber_poor_website: { lang: "en", vars: ["name", "url"] },
  booking_switch_barbers: { lang: "en", vars: ["name", "url"] }, // "switch from Booksy" — no-commission angle
  // NEW: {{1}} = site URL, {{2}} = business name (REVERSE of the others). "In review"
  // at Meta — sends fail until approved; the code is correct on approval.
  barber_fresha_booksy: { lang: "en", vars: ["url", "name"] },
  // Opener — ONE variable: {{1}} = business name, NO url. vars MUST stay ["name"] (one param).
  initial_contact: { lang: "en", vars: ["name"] },
  /* initial_opener_v2 - the second cold opener, for the A/B against initial_contact
     (src/lib/openerVariant.ts). MIRRORS whatsapp-send.ts; change both together.
     ⛔ ZERO VARIABLES - the registered body carries no {{1}}. vars MUST stay [] (no parameters). */
  initial_opener_v2: { lang: "en", vars: [] },
  /* initial_contact_short (2026-10-15) — ONE variable, the cleaned business name. MIRRORS whatsapp-send.ts. */
  initial_contact_short: { lang: "en", vars: ["name"] },
  /* initial_with_link (2026-11-22) — ONE variable, the per-lead tracking code. MIRRORS whatsapp-send.ts. */
  initial_with_link: { lang: "en", vars: ["go_code"] },
  /* initial_question (2026-11-15) — ZERO variables. MIRRORS whatsapp-send.ts. */
  initial_question: { lang: "en", vars: [] },
  /* webdev_report (2026-11-15) — {{1}} business name, {{2}} the latest report link (audit branch, link-only). MIRRORS whatsapp-send.ts. */
  webdev_report: { lang: "en", vars: ["name", "audit_url"] },
  /* webdev_hook (2026-11-15) — ZERO variables. MIRRORS whatsapp-send.ts. */
  webdev_hook: { lang: "en", vars: [] },
  /* webdev_example (2026-11-15) — ZERO variables (the sample link is fixed text). MIRRORS whatsapp-send.ts. */
  webdev_example: { lang: "en", vars: [] },
  /* polite_hook / polite_hook2 (2026-11-16) — ZERO variables. MIRRORS whatsapp-send.ts. */
  polite_hook: { lang: "en", vars: [] },
  polite_hook2: { lang: "en", vars: [] },
  /* polite_hook3 (2026-11-23) — ZERO variables; free text carries the lead's tracked link. No Meta gate (treated as approved). MIRRORS whatsapp-send.ts. */
  polite_hook3: { lang: "en", vars: [] },
  /* video_how_it_works (2026-12-03) — ZERO variables; its video header comes from the registry. MIRRORS whatsapp-send.ts. */
  video_how_it_works: { lang: "en", vars: [] },
  /* gone_cold (2026-11-21) — ZERO variables. MIRRORS whatsapp-send.ts. ⛔ MANUAL ONLY: this queue refuses it (MANUAL_ONLY_TEMPLATES). */
  gone_cold: { lang: "en", vars: [] },
  /* The research templates (2026-11-25, src/lib/researchTemplates.ts). MIRRORS whatsapp-send.ts. ⛔ MANUAL ONLY: this queue refuses them. */
  webdev_which_town: { lang: "en", vars: [] },
  webdev_town_ready: { lang: "en", vars: [] },
  ai_check_question: { lang: "en", vars: ["ai_engine", "trade_plural", "town"] },
  ai_answer_named: { lang: "en", vars: ["competitors"] },
  ai_answer_not_named: { lang: "en", vars: ["ai_engine"] },
  // Was MISSING while being selectable in the bulk picker, so a lead set to audit_reply silently
  // received booking_page_intro — a barber booking pitch. No lead was ever queued with it, so
  // nothing mis-sent, but the gap was live.
  audit_reply: { lang: "en", vars: ["trade", "competitors", "name", "url"] },
  // video_template - the outreach hook. MIRRORS whatsapp-send.ts; change both together.
  video_template: { lang: "en", vars: ["name", "trade", "town", "audit_url"] },
  /* competitor_hook - the COMPETITOR-NAMING hook, APPROVED at Meta 2026-09-14. MIRRORS
     whatsapp-send.ts; change both together (scripts/re-engage-vars.test.ts asserts both directions).
     SIX vars: {{1}} name, {{2}} trade as a LOWERCASE PLURAL, {{3}} {{4}} {{5}} competitor names,
     {{6}} audit link. A lead whose audit cannot supply three names is sent video_template instead -
     see rivalHookDecision at the send site below, not here: this map says what a template IS, never
     what to do when it cannot be filled. */
  competitor_hook: { lang: "en", vars: ["name", "trade_plural", "rival_1", "rival_2", "rival_3", "audit_url"] },
  // audit_reply_warm - the WARM audit message. MIRRORS whatsapp-send.ts; change both together.
  // THREE vars and NO name: {{1}} trade, {{2}} town, {{3}} audit link.
  audit_reply_warm: { lang: "en", vars: ["trade", "town", "audit_url"] },
  /* audit_followup — submitted to Meta 2026-09-15. MIRRORS whatsapp-send.ts; change both together.
     {{1}} trade as a LOWERCASE PLURAL, {{2}} town, {{3}} {{4}} {{5}} rivals, {{6}} report link. `audit_url` is what makes it needsAudit; rival_1..3 are what make templateNeedsRivals
     true, so it inherits competitor_hook's three-names-or-fall-back rule with no new code here. */
  audit_followup: { lang: "en", vars: ["trade_plural", "town", "rival_1", "rival_2", "rival_3", "audit_url"] },
  /* audit_followup_call — submitted to Meta 2026-09-16. MIRRORS whatsapp-send.ts; change both together.
     FIVE vars and NO link: {{1}} trade WITH ITS OWN ARTICLE ("a plumber"), {{2}} town,
     {{3}} {{4}} {{5}} rivals. Inbox only — it is a CONTINUATION, and with no audit_url this queue
     never selects it. rival_1..3 are what make templateNeedsRivals true AND what make
     templateNeedsAudit true (it reads AUDIT_DERIVED_VARS, not a list of three names).
     ⛔ It does NOT inherit the three-names-or-fall-back rule: a continuation HOLDS instead, because
     the fallback is a cold opener. src/lib/rivalHook.ts owns that. */
  audit_followup_call: { lang: "en", vars: ["trade_article", "town", "rival_1", "rival_2", "rival_3"] },
  /* audit_followup_fault - submitted to Meta 2026-09-17. MIRRORS whatsapp-send.ts; change both together.
     SEVEN vars: {{1}} trade WITH ARTICLE, {{2}} town, {{3}} {{4}} {{5}} rivals, {{6}} site fault,
     {{7}} short report link. Inbox only - a CONTINUATION, and although it DOES carry audit_url the
     queue still never selects it (it is never queued to a lead; the Inbox is the only door, same as
     audit_followup / audit_followup_call). Present here for byte-identity with WA_TEMPLATES, which
     re-engage-vars asserts in both directions. {{6}} is fail-closed on the send side. */
  audit_followup_fault: { lang: "en", vars: ["trade_article", "town", "rival_1", "rival_2", "rival_3", "site_fault", "audit_url"] },
  /* ai_site_findings_v2 - APPROVED BY META 2026-09-25 (the edited body). MIRRORS whatsapp-send.ts;
     change both together. SIX vars: {{1}} trade with article, {{2}} town, {{3}} {{4}} {{5}} rivals,
     {{6}} site findings. NO audit_url and no {{7}}: the approved body carries no report link.
     Inbox only - a CONTINUATION. Present here for byte-identity with WA_TEMPLATES, which
     re-engage-vars asserts in both directions. {{6}} is fail-closed on the send side. */
  ai_site_findings_v2: { lang: "en", vars: ["trade_article", "town", "rival_1", "rival_2", "rival_3", "site_findings"] },
  /* explain_offer - submitted to Meta 2026-09-15. MIRRORS whatsapp-send.ts; change both together.
     {{1}} trade as a LOWERCASE PLURAL, {{2}} town, {{3}} the lead's onboarding link.
     Inbox only - it is a CONTINUATION and carries no audit_url, so this queue never selects it.
     ⛔ NO VIDEO-HEADER FIELD HERE, AND THAT IS THE RULE THIS MIRROR KEEPS: it carries lang + vars
     ONLY, and the payload SHAPE lives in the real registry. I added one and it broke two suites at
     once — worse than a style slip, because the header constant is not imported in this file, so
     the line was a ReferenceError at module load waiting for the first tick.
     ⚠️ template-registry-parity greps this file's whole TEXT for the field name, so even naming it
     in a comment fails the assertion — which is why this note spells it out in words instead.
     (CLAUDE.md §4: grep the source for your own search string.) */
  explain_offer: { lang: "en", vars: ["trade_plural", "town", "onboarding_url"] },
  /* explain_offer_v2 - submitted to Meta 2026-09-16. MIRRORS whatsapp-send.ts; change both together.
     The same three vars in the same order as explain_offer; only the body differs. Inbox only, like
     its sibling - a continuation with no audit_url, so this queue never selects it. Lang + vars ONLY
     here; the video header lives in the real registry (the note on explain_offer above says why). */
  explain_offer_v2: { lang: "en", vars: ["trade_plural", "town", "onboarding_url"] },
  // Follow-up to a warm lead after the 24h window: {{1}} business name, {{2}} onboarding URL.
  onboarding_followup: { lang: "en", vars: ["name", "onboarding_url"] },
  /* Re-engage a lead who went quiet: {{1}} = business name, {{2}} = that lead's onboarding URL.
     ⛔ CORRECTED FROM ONE VARIABLE 2026-08-11 against Meta #132000 (1 param sent, 2 expected). The
     comment that shipped with the guess said this list must be corrected in the same commit as
     WA_TEMPLATES if the count changed — this is that commit. */
  /* ONE variable: {{1}} = business name. MIRRORS whatsapp-send.ts; change both together.
     re_engage_49 replaced re_engage on 2026-09-12 and drops the onboarding link. */
  re_engage_49: { lang: "en", vars: ["name"] },
  // "You said a call works" nudge. ONE variable: {{1}} = business name. No url.
  book_call: { lang: "en", vars: ["name"] },
  /* free_check_result — the free-check result message, sent by process-ai-audit-queue / submissions,
     NOT by this queue. Present here only to keep this map byte-identical to WA_TEMPLATES in
     _shared/whatsapp-send.ts, which scripts/re-engage-vars.test.ts asserts in BOTH directions.
     🔴 IT WAS MISSING ENTIRELY UNTIL 2026-09-12, and the test that exists to catch exactly that had
     been printing "FAILURES" and exiting 0 for days — so the harness reported it green. The gap
     never broke a send (this queue does not send it), but the parity guarantee the other entries
     rely on was simply not holding. FIVE variables: {{1}} name, {{2}} trade, {{3}} town,
     {{4}} audit link, {{5}} onboarding link. */
  free_check_result: { lang: "en", vars: ["name", "trade", "town", "audit_url", "onboarding_url"] },
  /* Payment confirmation — sent by stripe-webhook when a Findable payment lands, NOT by this queue.
     ⛔ MISSPELLED AT META ON PURPOSE ("recieved"): the registered name is what Meta matches, so the
     typo is the correct string. Present here only to keep this map byte-identical to WA_TEMPLATES in
     _shared/whatsapp-send.ts, which scripts/re-engage-vars.test.ts asserts in BOTH directions.
     ⚠️ Nothing queues it: it is absent from the SPA's WHATSAPP_TEMPLATES picker, so no operator can
     select it for a lead. ONE variable: {{1}} = business name. */
  payment_recieved: { lang: "en", vars: ["name"] },
  /* Questionnaire-stall nudge — MANUAL sends via send-whatsapp-message ONLY, never queued (absent
     from the SPA picker). {{1}} = owner FIRST NAME (from outreach_leads.contact_name), {{2}} =
     business name. Present here only to keep this map byte-identical to WA_TEMPLATES in
     _shared/whatsapp-send.ts, which scripts/re-engage-vars.test.ts asserts in BOTH directions. */
  questionnaire_followup: { lang: "en", vars: ["contact_first_name", "name"] },
  /* Report follow-up — MANUAL sends via send-whatsapp-message ONLY, never queued (absent from the
     SPA picker). {{1}} = owner FIRST NAME, {{2}} = business name. Present here only to keep this map
     byte-identical to WA_TEMPLATES in _shared/whatsapp-send.ts, which scripts/re-engage-vars.test.ts
     asserts in BOTH directions. */
  hook_followup: { lang: "en", vars: ["contact_first_name", "name"] },
  /* Earlier-stage nudge (opener got no reply, before any report). Re-approved at Meta 2026-08-22 to
     "Hi, did you get my last message? Paul" — ZERO variables now, so vars is []. Present here only to
     keep this map byte-identical to WA_TEMPLATES in _shared/whatsapp-send.ts
     (scripts/re-engage-vars.test.ts asserts both directions). */
  contact_followup: { lang: "en", vars: [] },
  /* The two link templates (2026-10-07) — sent ONLY by send-whatsapp-message (Quick Close / Paid Clients), never by
     this queue. Present here only to keep this map byte-identical to WA_TEMPLATES in _shared/whatsapp-send.ts
     (scripts/re-engage-vars.test.ts asserts both directions). */
  findable_signup_link: { lang: "en", vars: ["greeting_name", "signup_url"] },
  findable_onboarding: { lang: "en", vars: ["greeting_name", "onboarding_form_url"] },
  /* welcome_pack_ready (2026-10-29): mirrored so the two allowlists agree (re-engage-vars.test.ts); NEVER queued — it is
     server-only (not in WHATSAPP_TEMPLATES, so no campaign can pick it) and only Paul's hub button sends it. */
  welcome_pack_ready: { lang: "en_GB", vars: ["greeting_name", "business_name", "welcome_pack_url"] },
  /* ai_visibility_report_offer (2026-10-14, src/lib/reportOfferTemplate.ts) — queue-sent, cold. Mirrors WA_TEMPLATES. */
  ai_visibility_report_offer: { lang: "en", vars: ["name_or_there", "town", "competitors", "visibility_score", "audit_url", "sender_name"] },
  /* The admin dashboard's six (2026-10-26, src/lib/dashboardTemplates.ts) — mirror only: sent from the dashboard row by
     send-whatsapp-message, never by the queue. "en" = DASHBOARD_TEMPLATE_LANG. */
  questionnaire_domain_help: { lang: "en", vars: ["name"] },
  questionnaire_payment_help: { lang: "en", vars: ["name"] },
  needs_from_you: { lang: "en", vars: ["greeting_name", "needed_item"] },
  security_finding_reengage: { lang: "en", vars: ["greeting_name", "needed_item"] },
  agency_access: { lang: "en", vars: ["greeting_name"] },
  agreement_next_steps: { lang: "en", vars: ["greeting_name"] },
  nudge_24h: { lang: "en", vars: ["name"] },
  pick_up_conversation: { lang: "en", vars: ["name"] },
};

/* ── ai_visibility_report_offer: a resolver refusal, in the template's own reasons ── */
function reportOfferReasonFromResolver(reason: string): ReportOfferRefusal {
  if (reason.startsWith(HOOK_NO_GAP_REASON)) return "named_in_answers";
  if (reason.startsWith(HOOK_INCOMPLETE_REASON)) return "no_score";
  if (/competitor/i.test(reason)) return "no_competitors";
  return "no_audit";
}
/** Meta statuses that mean "do not send this template now" (UNKNOWN still tries: Meta decides, never a loop). */
const META_NOT_SENDABLE = new Set(["PENDING", "IN_APPEAL", "REJECTED", "PAUSED", "DISABLED", "LIMIT_EXCEEDED", "NOT_FOUND"]);
/** Templates whose live Meta status the drip reads before each send (registered while in review). */
const META_STATUS_GATED: ReadonlySet<string> = new Set([REPORT_OFFER_TEMPLATE, "initial_contact_short", "initial_question", "webdev_report", "webdev_hook", "webdev_example", "polite_hook", "polite_hook2"]);
/* NO DEFAULT_TEMPLATE.
   It used to be booking_page_intro, applied whenever a lead's whatsapp_template was unset or
   unrecognised. That turned a registration slip into a wrong message: a plumber could receive a
   barber booking pitch, and nothing in the logs or the UI said so. A prospect getting the wrong
   message is unrecoverable; a send that fails visibly is a five-minute fix. So an unresolvable
   template now refuses and says why. */

/** ⛔ Malaysia / Singapore (2026-10-15), Australia (2026-10-22): a failed send there is never retried automatically — handed
 *  back to a person. */
function isNoAutoRetryMarket(digits: string | null | undefined): boolean {
  const m = mobileMarketOf(String(digits ?? ""));
  return m === "MY" || m === "SG" || m === "AU";
}

/** A team member's name for "Paused by …" (display name, then message name). Null when unknown — never an email. */
/* ⛔ PER-SENDER FAIRNESS (2026-11-16, _shared/queue-fairness.ts): each sender's MOST RECENT queue send today, the only fact the
   stateless round-robin needs. Queue lanes write whatsapp_sends with user_id NULL and the lead; the lead says whose turn it was.
   An unreadable answer is an empty map: the order then falls back to who has waited longest (never a refusal to send). */
// deno-lint-ignore no-explicit-any
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function lastQueueSendsBySender(service: any, dayStartIso: string): Promise<Map<string, string>> {
  return (await queueSendsBySender(service, dayStartIso)).last;
}
/** Each sender's last queue send today AND how many queue sends they had today (2026-11-23 pm: the queue screen's "sent today"). */
// deno-lint-ignore no-explicit-any
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function queueSendsBySender(service: any, dayStartIso: string): Promise<{ last: Map<string, string>; count: Map<string, number> }> {
  const out = new Map<string, string>();
  const count = new Map<string, number>();
  try {
    const { data: sends, error } = await service.from("whatsapp_sends").select("lead_id, created_at")
      .is("user_id", null).not("lead_id", "is", null).gte("created_at", dayStartIso).order("created_at", { ascending: false }).limit(2000);
    if (error || !Array.isArray(sends) || sends.length === 0) return { last: out, count };
    const ids = [...new Set((sends as Array<{ lead_id: string }>).map((s) => s.lead_id))];
    const keyOf = new Map<string, string>();
    for (let i = 0; i < ids.length; i += 200) {
      const { data: ls } = await service.from("outreach_leads").select("id, queued_by_user_id, assigned_to_user_id, user_id").in("id", ids.slice(i, i + 200));
      for (const l of (ls ?? []) as Array<SenderLead & { id: string }>) keyOf.set(l.id, senderKeyOf(l));
    }
    /* Newest first, so the first row per sender is that sender's last send. */
    for (const s of sends as Array<{ lead_id: string; created_at: string }>) {
      const k = keyOf.get(s.lead_id);
      if (k && !out.has(k)) out.set(k, s.created_at);
      if (k) count.set(k, (count.get(k) ?? 0) + 1);
    }
  } catch { /* empty map: fall back to who has waited longest */ }
  return { last: out, count };
}

/** About how long one paced send takes now: the floor, or what is left of the London window spread over what is left today. */
function approxGapMin(toSend: number, gapFloorMin: number): number {
  /* 2026-11-30: the even pace's target (src/lib/whatsappPace.ts evenPaceTargetMin), the same number nextPacingStamp aims at. */
  return evenPaceTargetMin({ minutesLeftInWindow: minutesUntilWindowEnd(), minutesIntoWindow: minutesIntoWindow(), toSend, floorMin: gapFloorMin });
}

type SenderRow = SenderLead & { id: string; queued_at?: string | null };
/** Per sender: how many queued, which could go now, the oldest of those, how many of those wait on an audit. */
function senderFacts(all: readonly SenderRow[], sendable: readonly SenderRow[], auditWaiting: ReadonlySet<string>) {
  const by = new Map<string, { queued: number; sendable: number; oldest: string | null; waiting: number }>();
  for (const l of all) { const k = senderKeyOf(l); const e = by.get(k) ?? { queued: 0, sendable: 0, oldest: null, waiting: 0 }; e.queued++; by.set(k, e); }
  for (const l of sendable) {
    const k = senderKeyOf(l);
    const e = by.get(k) ?? { queued: 1, sendable: 0, oldest: null, waiting: 0 };
    e.sendable++;
    const q = l.queued_at ?? null;
    if (q && (!e.oldest || q < e.oldest)) e.oldest = q;
    if (auditWaiting.has(l.id)) e.waiting++;
    by.set(k, e);
  }
  return by;
}

/* ⛔ THE STUCK ALERT (2026-11-16). Reached only by a due tick that passed pause, send hours, the cap and pacing, so "nothing
   explains it" holds. Since 2026-11-26 one BELL row per sender per London day, no email (emails are for real pauses only). Never
   blocks the send. */
// deno-lint-ignore no-explicit-any
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function alertStuckSenders(service: any, a: { all: readonly SenderRow[]; sendable: readonly SenderRow[]; lastSent: ReadonlyMap<string, string>; auditWaiting: ReadonlySet<string>; gapMin: number }) {
  const facts = senderFacts(a.all, a.sendable, a.auditWaiting);
  const active = [...facts.values()].filter((e) => e.sendable > 0).length;
  for (const [k, e] of facts) {
    const since = stuckSince({ nowMs: Date.now(), shouldBeMoving: true, lastSentAt: a.lastSent.get(k) ?? null, oldestSendableQueuedAt: e.oldest, activeSenders: active, gapMin: a.gapMin, windowOpenedAt: windowOpenedTodayIso() });
    if (!since) continue;
    const name = k === NO_SENDER_KEY ? "Unassigned leads" : ((await personName(service, k)) ?? "Someone");
    const reason = stuckReasonWords({ queued: e.queued, sendable: e.sendable, waitingOnAudit: e.waiting });
    /* 2026-11-26 (Paul): a BELL only, never an email, once per sender per London day. It fired whenever Meta's quality reading
       flipped to RED and every queued lead was held (nothing was broken), which read as "outreach has stopped". */
    const r = await bellOnly(service, {
      title: `WhatsApp queue: ${name}'s messages are not moving`,
      body: `Nothing has gone for ${name} since ${hhmmLondon(since)} during send hours: ${reason}. ${e.queued} queued. Not a pause: nothing was stopped.`,
      link: "/whatsapp-queue",
      dedupeKey: stuckBellKey(k),
    });
    console.log(`[queue] stuck sender ${k} since ${since}: alert ${r}`);
  }
}

// deno-lint-ignore no-explicit-any
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function personName(service: any, userId: string | null): Promise<string | null> {
  if (!userId) return null;
  try {
    const { data: tm } = await service.from("team_members").select("display_name").eq("user_id", userId).maybeSingle();
    if (tm?.display_name) return String(tm.display_name);
    const { data: pr } = await service.from("profiles").select("display_name, message_name").eq("user_id", userId).maybeSingle();
    return (pr?.display_name as string | null) ?? (pr?.message_name as string | null) ?? null;
  } catch { return null; }
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

// ── Europe/London helpers (DST-correct) ──────────────────────────────────────
function londonOffsetMinutes(d: Date): number {
  const dtf = new Intl.DateTimeFormat("en-GB", {
    timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
  });
  const m: Record<string, string> = {};
  for (const p of dtf.formatToParts(d)) m[p.type] = p.value;
  const asUTC = Date.UTC(+m.year, +m.month - 1, +m.day, +m.hour % 24, +m.minute, +m.second);
  return Math.round((asUTC - d.getTime()) / 60000);
}
function londonInstant(y: number, mo: number, da: number, h: number, mi: number): Date {
  const utcGuess = Date.UTC(y, mo - 1, da, h, mi);
  const off = londonOffsetMinutes(new Date(utcGuess));
  return new Date(utcGuess - off * 60000);
}
/** Current Europe/London parts. */
function londonNow(): { y: number; mo: number; da: number; hour: number; minute: number } {
  const dtf = new Intl.DateTimeFormat("en-GB", {
    timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hour12: false,
  });
  const m: Record<string, string> = {};
  for (const p of dtf.formatToParts(new Date())) m[p.type] = p.value;
  return { y: +m.year, mo: +m.month, da: +m.day, hour: +m.hour % 24, minute: +m.minute };
}
function londonDayStartUtcIso(): string {
  const n = londonNow();
  return londonInstant(n.y, n.mo, n.da, 0, 0).toISOString();
}
/** Today's send-hours opening (07:00 London) as ISO — the earliest a stuck episode may start (queue-fairness stuckSince). */
function windowOpenedTodayIso(): string {
  const n = londonNow();
  return londonInstant(n.y, n.mo, n.da, WINDOW_START, 0).toISOString();
}
/** Minutes since the London window opened today (0 before it opens). */
function minutesIntoWindow(): number {
  const n = londonNow();
  return Math.max(0, n.hour * 60 + n.minute - WINDOW_START * 60);
}
function minutesUntilWindowEnd(): number {
  const n = londonNow();
  return Math.max(0, WINDOW_END_MIN - (n.hour * 60 + n.minute));
}

/** The next-send pacing stamp after ANY attempt — the ONE place the spread+jitter formula lives.
 *  baseGap = time-left-in-window / remaining-cap, jittered, floored and ceilinged. Both the opener
 *  lane and the hook_followup lane write this, so the two share one pacing clock and one global rate
 *  (with one send per tick, they interleave at the cap — never a burst). */
function nextPacingStamp(toSendNow: number, pace: EffectivePace): string {
  /* ⛔ 2026-11-30 (Paul: 200 in an 8-hour day, about one every 2–3 minutes, no bursts): THE EVEN PACE (src/lib/whatsappPace.ts).
     What will really go today (queue depth, never above the allowance left), less the one just sent, spread over the next 8 hours
     of the window; never under 2 minutes or the admin floor; a small random stretch and a random whole-minute rounding. */
  const gapMin = evenPaceGapMin({ minutesLeftInWindow: minutesUntilWindowEnd(), minutesIntoWindow: minutesIntoWindow(), toSend: Math.max(1, toSendNow - 1), floorMin: pace.gapFloorMin });
  return new Date(pacingStampMs(Date.now(), gapMin)).toISOString();
}

/** The REAL next eligible send time, as a UTC ISO instant — for DISPLAY ONLY.
 *
 *  ⛔ THIS DECIDES NOTHING. The send gates (windowOpen, cap, next_send_at pacing at the bottom of a
 *  tick) are untouched; this only tells the dashboard what those gates will do next, because the
 *  stored `next_send_at` is written only AFTER a send and so reads stale (or Bangkok-clock) the rest
 *  of the time. Mirrors the SAME window and cap the gates use, in Europe/London.
 *
 *  Logic, matching the gate order:
 *   - inside the window AND under the cap → now + the pending pacing gap (storedNextSendAt if it is
 *     still in the future, else now: a due queue sends on the next tick).
 *   - outside the window, OR cap reached → the next 07:00 Europe/London. Cap-hit today rolls to
 *     tomorrow; before 07:00 today rolls to 07:00 today; after 21:30 today rolls to tomorrow.
 *  DST-correct because londonInstant round-trips through the London offset. */
function nextEligibleSendAt(underCap: boolean, storedNextSendAt: string | null): string {
  const n = londonNow();
  const nowMin = n.hour * 60 + n.minute;
  const inWindow = nowMin >= WINDOW_START * 60 && nowMin < WINDOW_END_MIN;

  if (inWindow && underCap) {
    // The pacing wait already in flight, if it is still ahead of now; otherwise it is due now.
    const stored = storedNextSendAt ? new Date(storedNextSendAt) : null;
    return stored && stored.getTime() > Date.now() ? stored.toISOString() : new Date().toISOString();
  }

  // Next 07:00 Europe/London: today if we are before the window AND still under the cap, else tomorrow.
  const beforeWindowToday = nowMin < WINDOW_START * 60;
  const openToday = beforeWindowToday && underCap;
  const base = londonInstant(n.y, n.mo, n.da, WINDOW_START, 0);
  return (openToday ? base : new Date(base.getTime() + 24 * 60 * 60 * 1000)).toISOString();
}

/** Phone → E.164 digits (no '+', as Meta wants). ONE rule: src/lib/waNumber.ts (was a hand-kept mirror). */
function toWhatsAppNumber(raw: string, country?: string | null): string | null {
  return toWhatsAppDigits(raw, country);
}

// Body params come from the shared, vars-aware builder (templateBodyParams), filled in
// each template's declared order. See TEMPLATES above + _shared/whatsapp-send.ts.

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  /* x-queue-timing on mode 'status': where a status call's time goes (auth vs the reads), so a slow
     panel can be diagnosed from the browser without logs. Numbers only. */
  const tRequest = Date.now();
  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";

    // --- Auth: internal cron (CRON_SECRET header, or legacy service-role bearer) OR an admin JWT (manual tick) ---
    const cronSecret = Deno.env.get("CRON_SECRET") ?? "";
    const authHeader = req.headers.get("Authorization") ?? "";
    const isCron =
      (!!cronSecret && req.headers.get("x-cron-secret") === cronSecret) ||
      (!!serviceKey && authHeader === `Bearer ${serviceKey}`);
    const service = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

    const body = await req.json().catch(() => ({}));
    const mode: string = typeof body.mode === "string" ? body.mode : "tick";

    /* ⛔ ADMIN, OR SALES FOR TWO MODES ONLY (2026-09-27, multi-user). contact_check is the read-only
       "has this phone ever been messaged" pre-check a bulk send runs before queueing. suppress_lead
       is what makes "not interested" actually stop contact — for a salesperson ONLY on a lead they
       work (leadAccess: assigned to them, not a client), checked below before anything is written.
       Every other mode — the tick, send_now, pause, the reply rules — is queue configuration and
       stays admin-only. */
    let isAdmin = false;
    let callerId: string | null = null;
    let salesActor: { id: string; email?: string; role: "sales" } | null = null;
    if (!isCron) {
      void anonKey;
      const who = await resolveActor(req, service);
      if (!who.ok) return json({ ok: false, error: who.error === "no_role" ? "forbidden" : who.error, detail: who.detail }, who.status);
      callerId = who.actor.id;
      if (who.actor.role === "admin") isAdmin = true;
      else if (who.actor.role === "sales" && (mode === "contact_check" || mode === "suppress_lead" || mode === "queue_state" || mode === "report_offer_check" || mode === "my_queue")) salesActor = { ...who.actor, role: "sales" };
      else return json({ ok: false, error: "forbidden" }, 403);
    }
    /* ⛔ queue_state — READ-ONLY, BOTH ROLES (2026-09-28). Is the queue sending right now? A salesperson
       who queued an opener was told "sends within the daily window" while the admin had the queue
       PAUSED — the one fact that decides whether anything goes out. Three values, no counts, no
       settings, nothing written; returns before any send path. The admin's full status is still 'status'. */
    if (mode === "queue_state") {
      const { data: st, error: stErr } = await service
        .from("whatsapp_outreach_state").select("paused, auto_reply_enabled, first_reply_mode").eq("id", 1).maybeSingle();
      if (stErr) return json({ ok: false, error: "state_read_failed" }, 503);
      const n = londonNow();
      const m = n.hour * 60 + n.minute;
      return json({
        ok: true,
        paused: st?.paused === true,
        windowOpen: m >= WINDOW_START * 60 && m < WINDOW_END_MIN,
        windowStartHour: WINDOW_START,
        /* The EFFECTIVE "When a prospect replies" rule (off / audit_only / send): the Inbox's Run AI audit tooltip tells the truth from it. One word, readable by Sales. */
        replyRule: effectiveFirstReplyMode(st?.auto_reply_enabled, st?.first_reply_mode),
      });
    }
    const forceReq = body.force === true;
    // send_now: admin "Send now" from the Inbox. Skips ONLY the pacing (not_due) wait and
    // works in LIVE (unlike `force`, which is test-mode-only). It deliberately does NOT
    // bypass pause, the daily cap, or the sending window — those guards get no !sendNow.
    const sendNowReq = body.send_now === true;

    // TEST_MODE: ON unless WHATSAPP_TEST_MODE is exactly "off" AND a token exists.
    const accessToken = Deno.env.get("WHATSAPP_ACCESS_TOKEN") ?? "";
    const phoneNumberId = Deno.env.get("WHATSAPP_PHONE_NUMBER_ID") ?? "";
    const testMode = (Deno.env.get("WHATSAPP_TEST_MODE") ?? "on").toLowerCase() !== "off";
    const live = !testMode && !!accessToken && !!phoneNumberId;
    // force only ever bypasses window/spacing for ADMIN observation while in TEST_MODE.
    const force = forceReq && testMode && isAdmin;
    // send_now works in LIVE too (admin-gated), but skips ONLY pacing (see the not_due guard).
    const sendNow = sendNowReq && isAdmin;
    /* ⛔ THE QA DRILL (2026-10-04, pre-sales certification). `qa_drill_lead_id` runs THIS tick's real drip
       for ONE named lead, at any hour, so the send path can be proven without waiting for the window.
       It skips ONLY the clock (the London window, the lead's local window, the pacing wait) — never pause,
       the cap, suppression, the town gate or the QA guard — and only cron/admin can ask. It is STRICTER
       than a normal tick: the drilled lead must get the QA verdict SIMULATE (a fixture), otherwise the
       tick refuses before anything is built, so a drill can never put a message on the wire. It never
       moves the real queue's pacing clock and never runs the follow-up lanes. */
    const qaDrillLeadId = typeof body.qa_drill_lead_id === "string" && /^[0-9a-f-]{36}$/i.test(body.qa_drill_lead_id) ? body.qa_drill_lead_id : null;
    const qaDrill = !!qaDrillLeadId && (isCron || isAdmin) && mode === "tick";

    // --- Shared status numbers ---
    const tStatus = Date.now();
    const authMs = tStatus - tRequest;
    const dayStart = londonDayStartUtcIso();
    /* ⚡ THE STATUS LINE, FAST (2026-11-16, Paul: "Queued: 12, next send ~14:20" took 15–20 s). mode my_queue is a read-only
       line per sender; it needs the pause flag, the pace, the countries, the cold guard and the queue scan — NOT the panel's
       counts, the audit-ready count, the number health, the pause history or the test-held count. Those reads are skipped
       for it (and only for it). Every input the line does use is computed by the same code as the tick, so the words cannot
       drift from how the queue sends; the tick and every other mode are unchanged. */
    const lite = mode === "my_queue";
    const NO_COUNT = Promise.resolve({ count: null as number | null });
    /* The line's own two reads (the queue scan, today's last send per sender) do not depend on any status value, so for
       my_queue they START here, beside the reads below, instead of after them. Same queries, written once. */
    const myQueueScan = () => service.from("outreach_leads")
      .select(`id, phone, country, website, whatsapp_template, campaign_id, queued_at, queued_by_user_id, assigned_to_user_id, user_id, ${AU_ZONE_COLUMNS}`)
      .eq("status", "queued").eq("is_archived", false).not("phone", "is", null)
      .or(`derived_town.not.is.null,town_fetch_note.is.null,town_fetch_note.not.in.(${[...SETTLED_TOWN_NOTES].join(",")})`)
      .order("queued_at", { ascending: true }).limit(QUEUE_SCAN);
    const myQueueEarly = lite ? { scan: myQueueScan(), sendsBy: queueSendsBySender(service, dayStart) } : null;
    /* ⚡ EVERY STATUS READ AT ONCE (2026-09-27). These ran one after another — ~15 round trips, several
       seconds on the Outreach and Inbox loads AND on every one-minute cron tick. None depends on
       another, so they run in parallel; the payload is built from the same values, unchanged. */
    const [
      { count: queuedCount }, { count: archivedQueuedCount }, { count: unverifiedQueuedCount }, { count: phoneHistorySkippedCount }, { count: hookQueuedCount }, { count: contactQueuedCount }, { data: stateRow },
      autoReplyEnabledV, auditCompleteTemplateV, firstReplyTemplateV, firstReplyModeV, auditOnlyReadyCountV,
    ] = await Promise.all([
      /* Queue depth counts what this processor will ACTUALLY send: archived leads are excluded here
         for the same reason they are excluded from the selection below. The archived-but-queued count
         is reported alongside it rather than silently dropped, so "nothing to send" and "skipping N
         archived" are distinguishable from the outside. */
      lite ? NO_COUNT : service
        .from("outreach_leads").select("id", { count: "exact", head: true })
        .eq("status", "queued").eq("is_archived", false),
      lite ? NO_COUNT : service
        .from("outreach_leads").select("id", { count: "exact", head: true })
        .eq("status", "queued").eq("is_archived", true),
      /* ⛔ THE TOWN GATE'S SKIP COUNT — reported, never a silent shrink (Paul's rule, 2026-08-14:
         money and messages never move on an unverified town, and this gate is BLANKET by his call —
         it holds the plain opener too). Counted the same way archived-but-queued is, so "nothing to
         send" and "N held back as unverifiable" are distinguishable from the outside. The predicate
         is townVerdict's: settled note + no town; unchecked leads are NOT counted and NOT gated. */
      lite ? NO_COUNT : service
        .from("outreach_leads").select("id", { count: "exact", head: true })
        .eq("status", "queued").eq("is_archived", false)
        .is("derived_town", null).in("town_fetch_note", [...SETTLED_TOWN_NOTES]),
      /* The phone-history seatbelt's tally — how many rows it has bounced, ever. Its own count so a
         skip is never silent (Paul's rule from the duplicate-openers incident, 2026-08-18). */
      lite ? NO_COUNT : service
        .from("outreach_leads").select("id", { count: "exact", head: true })
        .eq("whatsapp_delivery_status", "phone_already_contacted"),
      /* The hook_followup lane's depth — leads marked for the report follow-up, awaiting their paced
         turn. Reported so the panel/observer can see the backlog draining. Counted like queuedCount. */
      lite ? NO_COUNT : service
        .from("outreach_leads").select("id", { count: "exact", head: true })
        .not("hook_followup_queued_at", "is", null).eq("is_archived", false),
      /* The contact_followup lane's depth — leads marked for the OPENER follow-up (never replied),
         awaiting their paced turn. Same shape as hookQueuedCount. */
      lite ? NO_COUNT : service
        .from("outreach_leads").select("id", { count: "exact", head: true })
        .not("contact_followup_queued_at", "is", null).eq("is_archived", false),
      service
        .from("whatsapp_outreach_state").select("next_send_at, paused, updated_at").eq("id", 1).maybeSingle(),
      autoReplyToggleOn(service),
      (async () => {
        try {
          const { data: st, error: stErr } = await service
            .from("whatsapp_outreach_state").select("audit_complete_template").eq("id", 1).maybeSingle();
          return stErr ? null : ((st?.audit_complete_template as string | null) ?? null);
        } catch { return null; }
      })(),
      firstReplyTemplate(service),
      firstReplyMode(service),
      lite ? Promise.resolve(null) : (async () => {
        try {
          const { data: rows, error: rErr } = await service
            .from("whatsapp_auto_replies").select("lead_id").eq("status", AUDIT_ONLY_STATUS).limit(500);
          if (rErr || !Array.isArray(rows) || rows.length === 0) return rErr ? null : 0;
          const leadIds = [...new Set(rows.map((r: { lead_id: string }) => r.lead_id).filter(Boolean))];
          if (leadIds.length === 0) return 0;
          const { data: auds, error: aErr } = await service
            .from("ai_audits").select("id, lead_id").in("lead_id", leadIds);
          if (aErr || !Array.isArray(auds) || auds.length === 0) return aErr ? null : 0;
          const { data: done, error: dErr } = await service
            .from("ai_audit_runs").select("audit_id")
            .in("audit_id", auds.map((a: { id: string }) => a.id))
            .in("status", ["complete", "capped"]);
          if (dErr || !Array.isArray(done)) return null;
          const doneAuditIds = new Set(done.map((r: { audit_id: string }) => r.audit_id));
          const readyLeads = new Set(
            auds.filter((a: { id: string; lead_id: string }) => doneAuditIds.has(a.id)).map((a: { lead_id: string }) => a.lead_id),
          );
          return readyLeads.size;
        } catch { return null; }
      })(),
    ]);
    const storedNextSendAt: string | null = stateRow?.next_send_at ?? null;
    /* ⛔ THE CAP, PACE AND AUTO-PAUSE (2026-10-14) — read on their own, so an unreadable answer can only fall back to the
       defaults; the pause flag above is never read through this. */
    let paceRow: Record<string, unknown> | null = null;
    try {
      const { data: pr, error: prErr } = await service.from("whatsapp_outreach_state")
        .select("min_gap_minutes, person_daily_limit_default, auto_paused_at, auto_pause_reason").eq("id", 1).maybeSingle();
      if (!prErr) paceRow = (pr ?? null) as Record<string, unknown> | null;
    } catch { paceRow = null; }
    /* WHO LAST PAUSED / RESUMED THE QUEUE, AND WHEN (2026-10-15). Read on its own: a missing column only hides the line. */
    let pauseChange: { at: string | null; byUserId: string | null; byName: string | null; source: string | null } | null = null;
    if (!lite) try {
      const { data: pc, error: pcErr } = await service.from("whatsapp_outreach_state")
        .select("pause_changed_at, pause_changed_by, pause_changed_source").eq("id", 1).maybeSingle();
      if (!pcErr && pc?.pause_changed_at) {
        pauseChange = { at: pc.pause_changed_at as string, byUserId: (pc.pause_changed_by as string | null) ?? null,
          byName: await personName(service, (pc.pause_changed_by as string | null) ?? null), source: (pc.pause_changed_source as string | null) ?? null };
      }
    } catch { pauseChange = null; }
    const pace: EffectivePace = effectivePace(paceRow as never);
    /* ⛔ THE NUMBER'S QUALITY RATING (2026-10-21, src/lib/whatsappNumberHealth.ts). Read on its own: a missing column or a
       failed read is "cannot be read", which never slows or pauses sending. Display only: no rating changes a cap (2026-11-02). */
    let healthRow: StoredHealth | null = null;
    if (!lite) try {
      const { data: hr, error: hrErr } = await service.from("whatsapp_outreach_state")
        .select("meta_quality_rating, meta_messaging_tier, meta_health_ok_at, meta_health_checked_at, meta_health_error").eq("id", 1).maybeSingle();
      if (!hrErr) healthRow = (hr ?? null) as StoredHealth | null;
    } catch { healthRow = null; }
    const health = healthVerdict(healthRow);
    /* ⛔ PER-COUNTRY SWITCHES, HOURS AND CAPS (2026-10-14, src/lib/outreachMarkets.ts). An unreadable table answers the
       defaults: the UK exactly as before, Malaysia and Singapore OFF. */
    const countrySettings = await loadCountrySettings(service);
    /* ⛔ THE COLD GUARD (2026-11-02, src/lib/whatsappColdGuard.ts). One count per country for the queue and a person's cold sends;
       replies are not in it, and the tick sends nothing if it cannot be read. Each country has its own cap: none draws on another's. */
    const coldFacts = await loadColdFacts(service, countrySettings);
    const sentToday = coldFacts ? teamColdCount(coldFacts.sends) : 0;
    const coldNow: Partial<Record<Market, ColdVerdict>> = {};
    if (coldFacts) {
      for (const m of ["UK", ...ABROAD_MARKETS] as Market[]) {
        /* Only a tick of a country that is on can start a rest. A status read writes nothing. */
        coldNow[m] = mode === "tick" && channelOn(countrySettings, m, "whatsapp") ? await coldGateFor(service, coldFacts, m) : coldVerdict(m, coldFacts);
      }
    }
    /* What the countries that are on have left today. The pacing spreads it over the day; at 0 the tick has nothing to do. */
    /* 2026-11-23: the queue's markets only (QUEUE_MARKETS), and never more than the whole number has left today (the quality cap),
       so the pacing spreads RED's 60 over the day instead of 150 + Malaysia's 30 + Singapore's 150 (22 Nov: 17–20 an hour). */
    const numberCold = coldFacts ? numberColdState(coldFacts) : null;
    /* ⛔ 2026-12-04 (docs/whatsapp-uk-daily-cap.md): the number's cap is the countries' own settings added up, no fixed 200. A country
       abroad that is resting (Australia) cannot use its share today, so it is left out: it must not make a used-up UK look open. */
    const queueMarketsNow = QUEUE_MARKETS.filter((m) => channelOn(countrySettings, m, "whatsapp") && !restingAbroad(m, coldNow[m]));
    const coldLeft = Math.min(
      coldAllowanceLeft(queueMarketsNow.map((m) => coldNow[m])),
      numberCold ? numberCold.left : 0);
    /* ⛔ 2026-11-30: WHAT WILL REALLY GO TODAY — the queue's depth (sendable-ish: queued, less the unverifiable towns, plus the two
       follow-up lanes), never more than the allowance left. The pace spreads THIS, not the whole allowance, so 184 queued at 07:00
       go about every 2.6 minutes instead of 200's share of 14.5 hours. Lite mode has no counts: the allowance alone (display only). */
    const queueDepth = queuedCount == null ? null
      : Math.max(0, (queuedCount ?? 0) - (unverifiedQueuedCount ?? 0)) + (hookQueuedCount ?? 0) + (contactQueuedCount ?? 0);
    const toSendToday = sendsLeftToday(queueDepth, coldLeft);
    /* ⛔ 2026-12-08 (src/lib/whatsappPace.ts effectiveNextSendMs): the stored stamp was set for the queue as it was at the last send.
       If leads were queued since, it is capped at the last send + the even-pace gap for the queue now, so a stamp set for a near-empty
       queue never holds a fuller one for hours. Earlier only, never later. The last send = the later of the newest counted cold
       send (queue or person, the rows the cold guard reads) and when the stamp was written (updated_at: every stamp write sets it,
       follow-up lanes included; any other write only makes it later, i.e. slower). Lite mode has no depth: the stored stamp stands. */
    const lastSendTimes = [...(coldFacts?.sends ?? []).map((r) => Date.parse(r.created_at)), Date.parse(String(stateRow?.updated_at ?? ""))].filter(Number.isFinite);
    const lastSendMs = lastSendTimes.length ? Math.max(...lastSendTimes) : null;
    const cappedNextMs = queueDepth == null || !storedNextSendAt ? null : effectiveNextSendMs({
      storedMs: Date.parse(storedNextSendAt), lastSendMs: lastSendMs,
      minutesLeftInWindow: minutesUntilWindowEnd(), minutesIntoWindow: minutesIntoWindow(), toSend: toSendToday, floorMin: pace.gapFloorMin });
    const nextSendAt: string | null = storedNextSendAt && cappedNextMs != null && Number.isFinite(cappedNextMs) && cappedNextMs < Date.parse(storedNextSendAt)
      ? new Date(cappedNextMs).toISOString() : storedNextSendAt;
    if (mode === "tick" && nextSendAt !== storedNextSendAt) console.log("[queue] pacing stamp " + storedNextSendAt + " capped to " + nextSendAt + ": " + toSendToday + " to send");
    const numberGreen = coldFacts?.health === "green";
    const paused: boolean = stateRow?.paused === true;
    const uk = londonNow();
    // Minute-granular so the 21:30 end is honoured (a whole-hour compare would run to 21:59).
    const nowMin = uk.hour * 60 + uk.minute;
    const windowOpen = nowMin >= WINDOW_START * 60 && nowMin < WINDOW_END_MIN;
    /* THE SEND WINDOW (src/lib/sendWindow.ts). One window, London's. India's separate 10:00–19:00 IST window was
       removed 2026-10-15 — India is not an outreach market any more, and a +91 number gets no special hours
       (it is refused as a cold send further down). Chosen from the destination digits, never from
       outreach_leads.country (measured wrong on ~370 rows). */
    /* 2026-10-14: Malaysia / Singapore mobiles send in THEIR OWN local hours (09:00-19:00 by default, UTC+8), only while
       that country's WhatsApp switch is on. The London window and every UK number are unchanged. */
    /* 2026-10-22: Australian mobiles send 09:00-17:00 Mon-Fri in the LEAD's own zone (from its state, src/lib/auLeadZone.ts).
       A lead with no state is held ("needs state"): never chosen, nothing written — even on a forced tick. */
    const anyWindowOpen = windowOpen || marketWindowOpen(ABROAD_MARKETS, "whatsapp", new Date(), countrySettings);
    type QRow = { phone?: unknown; country?: unknown; address?: unknown; coverage_town?: unknown; search_location?: unknown; derived_town?: unknown };
    const rowMarket = (r: QRow) => mobileMarketOf(toWhatsAppNumber(String(r.phone ?? ""), (r.country as string | null) ?? null));
    const rowTz = (r: QRow) => auLeadTz(r as never);
    const leadWindowOpen = (r: QRow) =>
      (force && !(rowMarket(r) === "AU" && !rowTz(r)))
      || windowOpenForDigits(toWhatsAppNumber(String(r.phone ?? ""), (r.country as string | null) ?? null), new Date(), countrySettings, rowTz(r));
    /* A market the cold guard says no to (cool-down, its own cap, a probe waiting for its reports) holds its leads, like the
       window does: not chosen, nothing written. */
    const marketHeld = (m: Market | null) => !!m && coldNow[m]?.go === false;
    const allCapsUsed = coldLeft <= 0;
    /* ⛔ 2026-10-22 (src/lib/countryHold.ts heldCountryOff): a lead whose country's WhatsApp is OFF is held like the
       window and the cap — not chosen, nothing written — and sends once the country is switched back on. */
    const leadSendable = (r: QRow) => {
      if (!QUEUE_MARKETS.includes(rowMarket(r) as Market)) return false;
      if (heldCountryOff(countrySettings, rowMarket(r))) return false;
      if (!leadWindowOpen(r)) return false;
      return !marketHeld(rowMarket(r));
    };

    /* ⛔ QUEUED BUT HELD BY A TEST ACCOUNT (2026-10-08). The drip never chooses a real business held by a test
       account (src/lib/qaSafety.ts REFUSE) — correct, but silent: 7 real plumbers queued from "test1" sat
       "Waiting" for a send that was never going to happen. Counted here so the panel can say so. Display only;
       null = could not be read (the panel then says nothing rather than a wrong number). */
    let testHeldQueuedCount: number | null = null;
    if (!lite) try {
      const { data: exRows, error: exErr } = await service.from("metric_exclusions").select("value").eq("kind", "user");
      if (!exErr) {
        const ids = ((exRows ?? []) as Array<{ value: string }>).map((r) => r.value).filter(Boolean);
        if (ids.length === 0) testHeldQueuedCount = 0;
        else {
          const { count: held, error: hErr } = await service.from("outreach_leads").select("id", { count: "exact", head: true })
            .eq("status", "queued").eq("is_archived", false).in("assigned_to_user_id", ids);
          if (!hErr) testHeldQueuedCount = held ?? 0;
        }
      }
    } catch { testHeldQueuedCount = null; }

    const statusPayload = {
      testMode, live, sentToday,
      /* 2026-11-02: the cold guard, for the banners. A stop covers everything; each market says what it may do now. */
      coldGuard: {
        readable: !!coldFacts,
        stop: coldFacts?.stopReason ? { at: coldFacts.stopAt, reason: coldFacts.stopReason } : null,
        markets: Object.fromEntries((Object.entries(coldNow) as Array<[Market, ColdVerdict]>).map(([m, v]) => [m, {
          on: channelOn(countrySettings, m, "whatsapp"), go: v.go, probing: v.go ? v.probing : false, code: v.go ? null : v.code, reason: v.go ? null : v.reason,
          retryAt: v.go ? null : (v.retryAt ? v.retryAt.toISOString() : null), used: v.used, cap: v.cap,
        }])),
      },
      /* 2026-10-14: the admin-set numbers (stored null = the default) and the auto-pause note, for the queue panel. */
      /* 2026-11-23: the whole number's cold allowance from the cached quality reading (src/lib/whatsappQualityCap.ts). */
      numberCap: numberCold ? { used: numberCold.used, cap: numberCold.cap, rating: numberCold.rating, safety: numberCold.safety, lastHour: numberCold.lastHour,
        hourMax: numberCold.hourMax, blocked: numberCold.block ? numberCold.block.reason : null } : null,
      pace: { gapFloorMin: pace.gapFloorMin, personDefault: pace.personDefault,
              stored: { min_gap_minutes: paceRow?.min_gap_minutes ?? null } },
      /* 2026-10-21: Meta's quality rating and messaging tier for the number (display only). */
      numberHealth: {
        state: health.state, rating: health.rating, tier: health.tier, tierLimit: tierLimit(health.tier),
        limitText: health.limitText,
        okAt: healthRow?.meta_health_ok_at ?? null, checkedAt: healthRow?.meta_health_checked_at ?? null, error: healthRow?.meta_health_error ?? null,
      },
      autoPausedAt: (paceRow?.auto_paused_at as string | null) ?? null,
      autoPauseReason: (paceRow?.auto_pause_reason as string | null) ?? null,
      pauseChange,
      // Queued leads held by a TEST ACCOUNT: never sent, by design (qaSafety). Surfaced so they are not mistaken for "waiting".
      testHeldQueuedCount,
      queuedCount: queuedCount ?? 0, archivedQueuedCount: archivedQueuedCount ?? 0,
      // Queued leads held back because their town is settled-unverifiable (the town gate).
      unverifiedQueuedCount: unverifiedQueuedCount ?? 0,
      // Rows the phone-history seatbelt has bounced (opener refused: number already has a thread).
      phoneHistorySkippedCount: phoneHistorySkippedCount ?? 0,
      // Leads queued for the hook_followup lane, awaiting their paced turn.
      hookQueuedCount: hookQueuedCount ?? 0,
      // Leads queued for the contact_followup (opener follow-up) lane, awaiting their paced turn.
      contactQueuedCount: contactQueuedCount ?? 0,
      nextSendAt, windowOpen, paused,
      /* The real next eligible send, Europe/London, computed live — what the dashboard shows.
         `nextSendAt` (the raw stored pacing stamp) stays in the payload for back-compat, but the
         panel reads THIS. Display only; changes no gate. */
      nextEligibleSendAt: nextEligibleSendAt(!allCapsUsed, nextSendAt),
      ukTime: `${String(uk.hour).padStart(2, "0")}:${String(uk.minute).padStart(2, "0")}`,
      // Auto audit_reply rule state: BOTH must be on for the rule to run. Toggle read is
      // defensive (missing column → false), so status works before the SQL has been run.
      autoReplyEnvOn: autoReplyEnvOn(),
      autoReplyEnabled: autoReplyEnabledV,
      // D2 — the completion auto-send template (null = off). Defensive read: missing column → null.
      auditCompleteTemplate: auditCompleteTemplateV,
      // The reply-trigger template (null = the shared default). Defensive like the others.
      firstReplyTemplate: firstReplyTemplateV,
      /* The three-way reply MODE. Absent column / failed read → 'audit_only' (never 'send'), so
         the panel can render before the SQL has been run and never shows a sending state that
         is not real. */
      firstReplyMode: firstReplyModeV,
      /* ⛔ HOW MANY LEADS ARE ACTUALLY WAITING FOR THE OPERATOR, not how many rows exist. An
         audit_only row is written the moment the reply lands, while its audit is still running —
         counting rows would tell Paul "3 ready to send" about audits that have not finished. So
         this counts only rows whose lead HAS a completed run, which is the same test the send
         path's resolver uses. Best-effort: any failure returns null and the panel says nothing
         rather than a wrong number. */
      auditOnlyReadyCount: auditOnlyReadyCountV,
    };

    /* ⛔ MY QUEUE (2026-11-16) — READ-ONLY, BOTH ROLES. One line per sender in plain words: "Queued: 12, next send ~14:20",
       "Paused: daily limit reached", or "Not moving since 13:10: <reason>". A salesperson gets ONLY their own line; the admin
       gets their own and every sender's. Same scan, same holds and same fair order as the tick; nothing is written or sent. */
    if (mode === "my_queue") {
      const { data: rows, error: rowsErr } = await (myQueueEarly?.scan ?? myQueueScan());
      if (rowsErr) return json({ ok: false, error: "queue_read_failed", detail: "Could not read the queue. Try again in a moment." }, 503);
      const all = (rows ?? []) as Array<SenderRow & QRow & { website?: string | null; whatsapp_template?: string | null }>;
      /* ⛔ 2026-11-24: the SAME holds as the tick, the likelihood hold included. Without it a held lead (newer mobile, no
         website, number not GREEN) counted as "could go", so the line read "Not moving: the queue has not picked these up"
         for leads the tick holds on purpose (Valentin's 5, all day). */
      const myLikely = (r: { phone?: unknown; country?: unknown; website?: string | null }) => whatsAppLikelihood(toWhatsAppNumber(String(r.phone ?? ""), (r.country as string | null) ?? null), r.website ?? null);
      const inWindowNow = all.filter(leadSendable);
      const sendableNow = inWindowNow.filter((r) => likelihoodSendable(myLikely(r), numberGreen));
      const heldBy = new Map<string, number>();
      for (const r of inWindowNow) if (!likelihoodSendable(myLikely(r), numberGreen)) heldBy.set(senderKeyOf(r), (heldBy.get(senderKeyOf(r)) ?? 0) + 1);
      const sendsBy = await (myQueueEarly?.sendsBy ?? queueSendsBySender(service, dayStart));
      const lastSent = sendsBy.last;
      const order = fairQueueOrder(sendableNow, lastSent);
      const senderOrder: string[] = [];
      for (const l of order) { const k = senderKeyOf(l); if (!senderOrder.includes(k)) senderOrder.push(k); }
      const facts = senderFacts(all, sendableNow, new Set());
      const gap = approxGapMin(toSendToday, pace.gapFloorMin);
      const queueNext = nextEligibleSendAt(!allCapsUsed, nextSendAt);
      const coldStop = coldFacts?.stopReason ? "WhatsApp cold sending is stopped" : null;
      const active = [...facts.values()].filter((e) => e.sendable > 0).length;
      /* 2026-11-23 pm (Paul): per sender, the number's cap, their fair share of it (the senders with something queued take turns,
         so none can starve another; a share one sender does not use goes to the others), what went today and the next send. */
      const withQueue = Math.max(1, [...facts.values()].filter((e) => e.queued > 0).length);
      const numberCapNow = numberCold ? Math.min(numberCold.cap, queueMarketsNow.reduce((n, m) => n + (coldNow[m]?.cap ?? 0), 0)) : 0;
      const lineFor = async (k: string) => {
        const e = facts.get(k) ?? { queued: 0, sendable: 0, oldest: null, waiting: 0 };
        const since = stuckSince({ nowMs: Date.now(), shouldBeMoving: !paused && anyWindowOpen && !allCapsUsed && !coldStop, lastSentAt: lastSent.get(k) ?? null, oldestSendableQueuedAt: e.oldest, activeSenders: active, gapMin: gap, windowOpenedAt: windowOpenedTodayIso() });
        let waiting = 0;
        if (since) {
          /* ⛔ 2026-11-24: only a lead whose TEMPLATE needs an audit can wait for one. This counted every lead with no audit,
             so a queue of initial_contact openers (which never wait) read "every lead that could go is waiting for its AI audit". */
          const mineNow = sendableNow.filter((l) => senderKeyOf(l) === k).slice(0, 60);
          const ids = mineNow.filter((l) => !isInitialOpener(l.whatsapp_template) && templateNeedsAudit(TEMPLATES[String(l.whatsapp_template ?? "")]?.vars)).map((l) => l.id);
          const st = ids.length ? await readAuditStates(service, ids) : new Map();
          waiting = ids.filter((id) => !st.get(id)?.completedAt).length;
        }
        const ahead = Math.max(0, senderOrder.indexOf(k));
        const words = senderQueueLine({
          queued: e.queued, paused, windowOpen: anyWindowOpen, windowStart: `${String(WINDOW_START).padStart(2, "0")}:00`, capReached: allCapsUsed, coldStop,
          nextSendAt: e.sendable > 0 ? senderNextSendAt(queueNext, ahead, gap) : null,
          stuckSinceIso: since, stuckReason: since ? stuckReasonWords({ queued: e.queued, sendable: e.sendable, waitingOnAudit: waiting }) : null,
          heldHighRisk: heldBy.get(k) ?? 0,
        });
        const nextAt = e.sendable > 0 && !paused && anyWindowOpen && !allCapsUsed && !coldStop ? senderNextSendAt(queueNext, ahead, gap) : null;
        return { sender: k, name: k === NO_SENDER_KEY ? "Unassigned" : ((await personName(service, k)) ?? "Someone"), queued: e.queued, ...words,
          sentToday: sendsBy.count.get(k) ?? 0, cap: numberCapNow, share: e.queued > 0 ? Math.ceil(numberCapNow / withQueue) : 0, nextSendAt: nextAt };
      };
      const me = callerId ?? "";
      const mine = await lineFor(me);
      const senders = isAdmin ? await Promise.all([...facts.keys()].map(lineFor)) : undefined;
      return new Response(JSON.stringify({ ok: true, mine, ...(senders ? { senders } : {}) }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json", "x-queue-timing": `auth=${authMs};my_queue=${Date.now() - tStatus}`, "Access-Control-Expose-Headers": "x-queue-timing" },
      });
    }

    // Status-only probe (the dashboard panel).
    if (mode === "status") {
      /* ⛔ SENT TODAY, PER PERSON (2026-10-14) — the admin panel only (status is admin-only). The same credit rule as the
         admin dashboard (src/lib/adminMetrics.ts): a send names its person; a queue send (user_id NULL) is credited to
         whoever holds the lead. Test sends are left out. Best-effort: null = could not be read (the panel says nothing). */
      let perPersonToday: Array<{ user_id: string | null; name: string; sent: number }> | null = null;
      try {
        const { data: sends, error: sErr } = await service.from("whatsapp_sends")
          .select("user_id, lead_id, test_mode").gte("created_at", dayStart).limit(5000);
        if (!sErr) {
          const rows = ((sends ?? []) as Array<{ user_id: string | null; lead_id: string | null; test_mode: boolean | null }>).filter((r) => r.test_mode !== true);
          const needHolder = [...new Set(rows.filter((r) => !r.user_id && r.lead_id).map((r) => r.lead_id as string))];
          const holder = new Map<string, string | null>();
          for (let i = 0; i < needHolder.length; i += 200) {
            const { data: ls } = await service.from("outreach_leads").select("id, assigned_to_user_id").in("id", needHolder.slice(i, i + 200));
            for (const l of (ls ?? []) as Array<{ id: string; assigned_to_user_id: string | null }>) holder.set(l.id, l.assigned_to_user_id);
          }
          const counts = new Map<string | null, number>();
          for (const r of rows) {
            const who = r.user_id ?? (r.lead_id ? holder.get(r.lead_id) ?? null : null);
            counts.set(who, (counts.get(who) ?? 0) + 1);
          }
          const ids = [...counts.keys()].filter((k): k is string => !!k);
          const names = new Map<string, string>();
          if (ids.length) {
            const { data: tm } = await service.from("team_members").select("user_id, display_name").in("user_id", ids);
            for (const t of (tm ?? []) as Array<{ user_id: string; display_name: string | null }>) names.set(t.user_id, t.display_name ?? "Someone");
          }
          perPersonToday = [...counts.entries()]
            .map(([user_id, sent]) => ({ user_id, name: user_id ? (names.get(user_id) ?? "Someone") : "Unassigned", sent }))
            .sort((a, b) => b.sent - a.sent);
        }
      } catch { perPersonToday = null; }
      /* Each salesperson's own daily queue limit (team_members.daily_send_limit; null = the default). */
      let personLimits: Array<{ user_id: string; name: string; limit: number | null }> | null = null;
      try {
        const { data: tm, error: tErr } = await service.from("team_members").select("user_id, display_name, daily_send_limit").eq("status", "active");
        const { data: rr, error: rErr } = await service.from("user_roles").select("user_id, role").eq("role", "sales");
        if (!tErr && !rErr) {
          const sales = new Set(((rr ?? []) as Array<{ user_id: string }>).map((r) => r.user_id));
          personLimits = ((tm ?? []) as Array<{ user_id: string; display_name: string | null; daily_send_limit: number | null }>)
            .filter((t) => sales.has(t.user_id))
            .map((t) => ({ user_id: t.user_id, name: t.display_name ?? "Someone", limit: t.daily_send_limit ?? null }));
        }
      } catch { personLimits = null; }
      return new Response(JSON.stringify({ ok: true, ...statusPayload, perPersonToday, personLimits }), {
        status: 200,
        headers: {
          ...corsHeaders, "Content-Type": "application/json",
          "x-queue-timing": `auth=${authMs};status=${Date.now() - tStatus}`,
          "Access-Control-Expose-Headers": "x-queue-timing",
        },
      });
    }

    // Pause / resume (admin-gated, same as this whole handler). Flip the shared flag via
    // the service client (whatsapp_outreach_state is service-role-only RLS). Return the
    // refreshed status with the NEW paused value so the panel reflects it immediately.
    if (mode === "pause" || mode === "resume") {
      const nextPaused = mode === "pause";
      const changedAt = new Date().toISOString();
      /* WHO and WHEN (2026-10-15) go in the SAME write as the flag, so the trigger trg_whatsapp_state_pause_logged
         records the person in whatsapp_queue_pause_log. */
      const { error: pErr } = await service.from("whatsapp_outreach_state")
        .update({ paused: nextPaused, updated_at: changedAt, pause_changed_at: changedAt, pause_changed_by: callerId, pause_changed_source: "person" })
        .eq("id", 1);
      if (pErr) {
        // The columns are missing (migration not applied): the pause itself must still happen.
        await service.from("whatsapp_outreach_state").update({ paused: nextPaused, updated_at: changedAt }).eq("id", 1);
      }
      /* A person resuming (or pausing by hand) clears the auto-pause note. Separate write: a missing column never blocks the pause. */
      await service.from("whatsapp_outreach_state").update({ auto_paused_at: null, auto_pause_reason: null }).eq("id", 1);
      await service.from("whatsapp_outreach_state").update({ auto_pause_kind: null, auto_resume_at: null }).eq("id", 1);
      return json({ ok: true, ...statusPayload, paused: nextPaused, autoPausedAt: null, autoPauseReason: null,
        pauseChange: { at: changedAt, byUserId: callerId, byName: await personName(service, callerId), source: "person" } });
    }

    /* ⛔ CLEAR THE COLD STOP (2026-11-02, admin-gated like pause). The manual override: cold WhatsApp starts again and the person
       is on the pause log. The watcher latches only on the turn into a limit, so it does not fight this. */
    if (mode === "clear_cold_stop") {
      const { error: cErr } = await service.from("whatsapp_outreach_state").update({ cold_stop_at: null, cold_stop_reason: null }).eq("id", 1);
      if (cErr) return json({ ok: false, error: "state_write_failed" }, 500);
      await service.from("whatsapp_queue_pause_log").insert({ scope: "queue", action: "cold_resumed", source: "person", by_user_id: callerId, reason: coldFacts?.stopReason ?? null });
      return json({ ok: true, ...statusPayload, coldGuard: { ...statusPayload.coldGuard, stop: null } });
    }

    /* RECENT FAILED SENDS (2026-10-15, admin-gated like this whole handler) — the queue panel's list: every failed
       WhatsApp send of the last RECENT_FAILURE_DAYS days (queue, Inbox and follow-up lanes), newest first, with Meta's
       raw code / title / details. Rows from before the error columns existed are read back out of their stored error
       text (partsFromStoredError) — never guessed. whatsapp_sends is service-role only, so this is the panel's one door. */
    if (mode === "recent_failures") {
      const since = new Date(Date.now() - 7 * 24 * 3600_000).toISOString();
      const { data: rows, error: fErr } = await service.from("whatsapp_sends")
        .select("id, created_at, lead_id, user_id, template, phone, business_name, delivery_status, error, error_code, error_title, error_details")
        .in("delivery_status", ["failed", "failed_temporary", "no_whatsapp"]).eq("test_mode", false)
        .gte("created_at", since).order("created_at", { ascending: false }).limit(50);
      if (fErr) return json({ ok: false, error: "read_failed" }, 500);
      /* 2026-10-22 (src/lib/sendFailureReason.ts): the lead's flag is the only stored reason for a failure Meta reported
         after sending (the live webhook keeps no code), so each row carries it. Read failure = an error, never "no flag". */
      const failLeadIds = [...new Set(((rows ?? []) as Array<Record<string, unknown>>).map((r) => r.lead_id as string | null).filter((x): x is string => !!x))];
      const leadFlag = new Map<string, { status: string | null; delivery: string | null }>();
      if (failLeadIds.length) {
        const { data: fl, error: flErr } = await service.from("outreach_leads").select("id, status, whatsapp_delivery_status").in("id", failLeadIds);
        if (flErr) return json({ ok: false, error: "read_failed" }, 500);
        for (const l of (fl ?? []) as Array<Record<string, unknown>>) {
          leadFlag.set(l.id as string, { status: (l.status as string | null) ?? null, delivery: (l.whatsapp_delivery_status as string | null) ?? null });
        }
      }
      const failures = ((rows ?? []) as Array<Record<string, unknown>>).map((r) => {
        const stored = partsFromStoredError(r.error as string | null);
        const digits = String(r.phone ?? "");
        return {
          id: r.id, at: r.created_at, leadId: r.lead_id, business: r.business_name ?? null, template: r.template ?? null,
          byPerson: r.user_id != null, deliveryStatus: r.delivery_status,
          market: mobileMarketOf(digits) ?? (digits.startsWith("447") ? "UK" : null),
          phoneEnd: digits ? digits.slice(-3) : null,
          code: (r.error_code as number | null) ?? stored.code, title: (r.error_title as string | null) ?? stored.title,
          details: (r.error_details as string | null) ?? stored.details,
          leadStatus: leadFlag.get(r.lead_id as string)?.status ?? null,
          leadDelivery: leadFlag.get(r.lead_id as string)?.delivery ?? null,
        };
      });
      return json({ ok: true, failures });
    }

    /* ⛔ SET THE CAP AND PACE (2026-10-14, admin-gated like pause). Each value is checked by the ONE rule
       (src/lib/whatsappPace.ts checkPaceValue) and REFUSED out of range, never clamped; null clears it back to the
       default. person_limits writes team_members.daily_send_limit for an ACTIVE salesperson only. */
    if (mode === "set_pace") {
      const patch: Record<string, unknown> = {};
      for (const k of ["min_gap_minutes", "person_daily_limit_default"] as const) {
        if (!(k in body)) continue;
        const c = checkPaceValue(k, body[k]);
        if (!c.ok) return json({ ok: false, error: c.error }, 400);
        patch[k] = c.value;
      }
      const people = Array.isArray(body.person_limits) ? body.person_limits as Array<{ user_id?: unknown; limit?: unknown }> : [];
      const personWrites: Array<{ user_id: string; limit: number | null }> = [];
      for (const p of people) {
        if (typeof p?.user_id !== "string" || !/^[0-9a-f-]{36}$/i.test(p.user_id)) return json({ ok: false, error: "bad_user_id" }, 400);
        const c = checkPaceValue("person_limit", p.limit);
        if (!c.ok) return json({ ok: false, error: c.error }, 400);
        personWrites.push({ user_id: p.user_id, limit: c.value });
      }
      if (personWrites.length) {
        const { data: sales, error: sErr } = await service.from("user_roles").select("user_id").eq("role", "sales").in("user_id", personWrites.map((p) => p.user_id));
        if (sErr) return json({ ok: false, error: "person_limit_failed" }, 503);
        const salesIds = new Set(((sales ?? []) as Array<{ user_id: string }>).map((r) => r.user_id));
        if (personWrites.some((p) => !salesIds.has(p.user_id))) return json({ ok: false, error: "not_a_salesperson" }, 400);
      }
      if (Object.keys(patch).length) {
        const { error: pErr } = await service.from("whatsapp_outreach_state").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", 1);
        if (pErr) return json({ ok: false, error: "pace_failed", detail: pErr.message }, 500);
      }
      for (const p of personWrites) {
        const { error: lErr } = await service.from("team_members").update({ daily_send_limit: p.limit }).eq("user_id", p.user_id).eq("status", "active");
        if (lErr) return json({ ok: false, error: "person_limit_failed", detail: lErr.message }, 500);
      }
      return json({ ok: true, saved: { ...patch, person_limits: personWrites.length } });
    }

    // Flip the auto audit_reply UI toggle (admin-gated like pause). The env kill-switch
    // AUTO_AUDIT_REPLY_ENABLED still gates actual sends — both must be on.
    if (mode === "set_auto_reply") {
      const enabled = body.enabled === true;
      const { error: tErr } = await service.from("whatsapp_outreach_state")
        .update({ auto_reply_enabled: enabled, updated_at: new Date().toISOString() })
        .eq("id", 1);
      if (tErr) return json({ ok: false, error: "toggle_failed", detail: tErr.message }, 500);
      return json({ ok: true, ...statusPayload, autoReplyEnabled: enabled });
    }

    /* Set the three-way reply MODE (admin-gated like pause). Validated against the shared list so
       a typo cannot store a value the trigger would then have to guess at — and the guess would be
       'audit_only', which would silently ignore an operator who asked for sending. */
    if (mode === "set_first_reply_mode") {
      const raw = typeof body.value === "string" ? body.value.trim() : "";
      if (!(FIRST_REPLY_MODES as readonly string[]).includes(raw)) {
        return json({ ok: false, error: "unknown_mode", detail: `expected one of ${FIRST_REPLY_MODES.join(", ")}` }, 400);
      }
      const next = parseFirstReplyMode(raw);
      /* ⛔ THE MODE AND THE ON/OFF BOOLEAN MOVE TOGETHER, because the UI is ONE three-way control
         and two fields behind it. 'off' clears the boolean; either working mode sets it. Writing
         only the mode would leave a control that says "Run audit only" over a rule the trigger
         still reads as off — the screen and the behaviour disagreeing, which is the failure this
         whole panel exists to prevent. The chosen behaviour is REMEMBERED across an off period:
         first_reply_mode keeps its value so turning the rule back on restores what it was doing. */
      const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (next === "off") patch.auto_reply_enabled = false;
      else { patch.auto_reply_enabled = true; patch.first_reply_mode = next; }
      const { error: mErr } = await service.from("whatsapp_outreach_state").update(patch).eq("id", 1);
      if (mErr) return json({ ok: false, error: "mode_failed", detail: mErr.message }, 500);
      return json({
        ok: true, ...statusPayload,
        autoReplyEnabled: next !== "off",
        firstReplyMode: next === "off" ? statusPayload.firstReplyMode : next,
      });
    }

    // D2 — set the completion auto-send template (admin-gated like pause). Pass template: null (or
    // "") to turn the feature off. Validated against the shared allowlist so a typo can't queue
    // unsendable rows. The AUTO_AUDIT_REPLY_ENABLED master switch still gates actual sends.
    if (mode === "set_audit_complete_template") {
      const raw = typeof body.template === "string" ? body.template.trim() : "";
      const next: string | null = raw ? raw : null;
      if (next && !WA_TEMPLATES[next]) return json({ ok: false, error: "unknown_template" }, 400);
      if (next && MANUAL_ONLY_TEMPLATES.has(next)) return json({ ok: false, error: "manual_only", detail: MANUAL_ONLY_REASON }, 400);
      if (next && NEVER_AUTO_TEMPLATES.has(next)) return json({ ok: false, error: "never_auto", detail: NEVER_AUTO_REASON }, 400);
      /* ⛔ REGISTERED IS NOT SENDABLE. An auto-send template fires on its own for every qualifying
         lead, so storing one Meta has not approved would turn one click into a stream of failed sends
         to real prospects. claimTemplatePayload would hold each of them anyway; refusing it HERE means
         the operator is told at the moment they choose it, not after the first prospect is skipped. */
      if (next && templateAwaitingApproval(next)) return json({ ok: false, error: "template_not_approved", detail: `${next} is waiting on Meta approval` }, 400);
      const { error: sErr } = await service.from("whatsapp_outreach_state")
        .update({ audit_complete_template: next, updated_at: new Date().toISOString() })
        .eq("id", 1);
      if (sErr) return json({ ok: false, error: "setting_failed", detail: sErr.message }, 500);
      return json({ ok: true, ...statusPayload, auditCompleteTemplate: next });
    }

    // Set the REPLY-trigger template (admin-gated). template: null/"" → default audit_reply.
    // Validated against the shared allowlist so a typo can't queue unsendable rows.
    if (mode === "set_first_reply_template") {
      const raw = typeof body.template === "string" ? body.template.trim() : "";
      const next: string | null = raw ? raw : null;
      if (next && !WA_TEMPLATES[next]) return json({ ok: false, error: "unknown_template" }, 400);
      if (next && MANUAL_ONLY_TEMPLATES.has(next)) return json({ ok: false, error: "manual_only", detail: MANUAL_ONLY_REASON }, 400);
      if (next && NEVER_AUTO_TEMPLATES.has(next)) return json({ ok: false, error: "never_auto", detail: NEVER_AUTO_REASON }, 400);
      // ⛔ Same rule as the completion template above — registered is not sendable.
      if (next && templateAwaitingApproval(next)) return json({ ok: false, error: "template_not_approved", detail: `${next} is waiting on Meta approval` }, 400);
      const { error: sErr } = await service.from("whatsapp_outreach_state")
        .update({ first_reply_template: next, updated_at: new Date().toISOString() })
        .eq("id", 1);
      if (sErr) return json({ ok: false, error: "setting_failed", detail: sErr.message }, 500);
      return json({ ok: true, ...statusPayload, firstReplyTemplate: next });
    }

    /* ⛔ THERE IS NO GLOBAL "SELECTED OPENER" ANY MORE (Paul, 2026-09-27). Both approved openers are
       ordinary templates chosen per send or per batch (src/lib/openerVariant.ts). The old setter is
       refused explicitly rather than deleted, so a stale client cannot fall through to the tick. */
    if (mode === "set_initial_opener_template") {
      return json({ ok: false, error: "mode_removed", detail: "There is no selected opener any more: choose the template when you send or queue." }, 410);
    }

    /* ══ mode 'contact_check' — WHICH OF THESE NUMBERS HAVE WE ALREADY CONTACTED? ═══════════════
       Read-only. Exists because the SPA CANNOT ANSWER THIS ITSELF: contact_suppressions has RLS
       enabled with no policies, so an anon-key read returns HTTP 200 and an EMPTY ARRAY (CLAUDE.md
       §8). The enqueue filter in OutreachTable has been 'checking' suppression that way since it was
       written and has therefore never excluded anyone - a silent no-op, exactly the failure that
       section records. whatsapp_messages is readable but only under the operator's own RLS scope,
       and the whole point is to catch a number that belongs to a DIFFERENT lead row.

       ⚠️ IT REPORTS, IT DOES NOT DECIDE. The authoritative refusals stay at send time in the drip
       and in send-whatsapp-message; this makes the queue dialog honest before an operator commits.
       A caller that cannot reach this endpoint must fail towards NOT queueing - see the SPA side. */
    /* ══ mode 'report_offer_check' — CAN THESE LEADS GET ai_visibility_report_offer? (2026-10-14) ══════════════════
       Read-only, both roles (a salesperson only for leads assigned to them). The SAME resolver the send uses
       (resolveAuditReplyVars) answers competitors / score / report link / "named in the answers", so the queue panel
       says why BEFORE queueing; the drip asks again at send time. Warnings (country, trade) never block.
       ⛔ The sender name is the CALLER's own — the person who will queue it. */
    if (mode === "report_offer_check") {
      const askedIds: string[] = (Array.isArray(body.lead_ids) ? body.lead_ids : [])
        .map((x: unknown) => String(x ?? "")).filter((x: string) => /^[0-9a-f-]{36}$/i.test(x)).slice(0, 200);
      const results: Record<string, { ok: boolean; refusal: ReportOfferRefusal | null; reason: string | null; warnings: string[] }> = {};
      const sender = await senderMessageName(service, callerId);
      if (askedIds.length) {
        let q = service.from("outreach_leads").select("id, phone, country, category, search_keyword").in("id", askedIds);
        if (salesActor) q = q.eq("assigned_to_user_id", salesActor.id);
        const { data: rows, error: rowsErr } = await q;
        if (rowsErr) return json({ ok: false, error: "report_offer_check_failed", detail: "could not read the leads" }, 200);
        const list = (rows ?? []) as Array<{ id: string; phone: string | null; country: string | null; category: string | null; search_keyword: string | null }>;
        for (let i = 0; i < list.length; i += 5) {
          await Promise.all(list.slice(i, i + 5).map(async (l) => {
            const digits = toWhatsAppDigits(l.phone ?? "", l.country);
            const warnings = reportOfferWarnings({ market: mobileMarketOf(digits), trade: l.category || l.search_keyword || "" }).map((w) => REPORT_OFFER_WARNING_WORDS[w]);
            let refusal: ReportOfferRefusal | null;
            const ar = await resolveAuditReplyVars(service, l.id, { templateName: REPORT_OFFER_TEMPLATE });
            if (!ar.ok) refusal = reportOfferReasonFromResolver(ar.reason);
            else refusal = reportOfferRefusal({ hasAudit: true, competitors: ar.competitors, score: formatVisibilityScore(ar.visibilityPct), link: ar.link, namedInAnswers: false });
            if (!refusal && !sender) refusal = "no_sender";
            results[l.id] = { ok: !refusal, refusal, reason: refusal ? REPORT_OFFER_REFUSAL_WORDS[refusal] : null, warnings };
          }));
        }
      }
      for (const id of askedIds) if (!results[id]) results[id] = { ok: false, refusal: null, reason: "not one of your leads", warnings: [] };
      return json({ ok: true, mode, sender, results });
    }
    if (mode === "contact_check") {
      /* ══ + THE REAL-CONTACT GUARD, PER LEAD (2026-10-05, opener consistency fix) ══════════════════
         Sent `lead_ids`, it also answers "has this prospect had a genuine conversation with us?" from the ONE
         shared rule (SQL opener_contact_block — the same function sales_queue_opener and the drip read).
         ⛔ A salesperson is answered only for leads assigned to them (no probing other reps' leads).
         ⛔ Fails closed: an unreadable answer is not "no conversation". */
      const askedLeads: string[] = (Array.isArray(body.lead_ids) ? body.lead_ids : [])
        .map((x: unknown) => String(x ?? "")).filter((x: string) => /^[0-9a-f-]{36}$/i.test(x)).slice(0, 2000);
      let conversation: Record<string, string> = {};
      if (askedLeads.length) {
        let ids = askedLeads;
        if (salesActor) {
          const { data: mine, error: mineErr } = await service.from("outreach_leads").select("id").in("id", askedLeads).eq("assigned_to_user_id", salesActor.id);
          if (mineErr) return json({ ok: false, error: "contact_check_failed", detail: "could not read the leads" }, 200);
          ids = ((mine ?? []) as Array<{ id: string }>).map((r) => r.id);
        }
        const { data: blocks, error: blockErr } = ids.length ? await service.rpc("opener_contact_blocks", { _lead_ids: ids }) : { data: [], error: null };
        if (blockErr) return json({ ok: false, error: "contact_check_failed", detail: "could not read the logged contact history" }, 200);
        for (const b of (blocks ?? []) as Array<{ lead_id: string; reason: string | null }>) if (b.reason) conversation[b.lead_id] = b.reason;
      }
      const raw: unknown[] = Array.isArray(body.phones) ? body.phones : [];
      const asked: string[] = [];
      for (const x of raw) {
        const d = String(x ?? "").replace(/\D/g, "");
        if (d && !asked.includes(d)) asked.push(d);
      }
      /* ⛔ A SALESPERSON IS ANSWERED ONLY FOR THEIR OWN LEADS' NUMBERS (2026-10-05, outreach ownership audit). The
         phone half answered for ANY number sent, so a rep could ask "has Paul / another rep messaged this
         number, is it suppressed?" about a lead they cannot see. Numbers are matched on their last nine digits
         (07… and 447… are one number); anything else is dropped from the question, never answered "no". */
      if (salesActor && asked.length) {
        const tail = (v: string) => v.replace(/\D/g, "").slice(-9);
        const own = new Set<string>();
        for (let from = 0; ; from += 1000) {
          const { data: rows, error: ownErr } = await service.from("outreach_leads").select("id, phone")
            .eq("assigned_to_user_id", salesActor.id).not("phone", "is", null).order("id").range(from, from + 999);
          if (ownErr) return json({ ok: false, error: "contact_check_failed", detail: "could not read the leads" }, 200);
          for (const r of (rows ?? []) as Array<{ phone: string | null }>) { const t = tail(r.phone ?? ""); if (t.length === 9) own.add(t); }
          if (!rows || rows.length < 1000) break;
        }
        for (let i = asked.length - 1; i >= 0; i--) if (!own.has(tail(asked[i]))) asked.splice(i, 1);
      }
      if (asked.length === 0) return json({ ok: true, mode, contacted: [], suppressed: [], conversation });

      /* 🔴 THIS USED TO REFUSE ANY BATCH OVER 500 PHONES, AND THAT BROKE ALL OUTREACH (2026-09-03).
         Queueing 909 leads returned 400 too_many_phones, the SPA fails closed on a non-ok answer, and
         nothing could be queued at all. The cap was mine, added the day before out of caution about a
         long `.in()` URL - measured since: 909 phones is an 11,924-character URL and PostgREST serves
         it without complaint, so the cap was guarding against nothing and blocking everything.

         🔴 BUT REMOVING THE CAP ALONE WOULD HAVE MADE THE CHECK SILENTLY WRONG, WHICH IS WORSE THAN
         BLOCKING. Measured on the same run: `.in()` over 909 phones came back with EXACTLY 1000 rows -
         PostgREST's db-max-rows truncation (CLAUDE.md §6). One phone can carry forty messages, so the
         1000-row budget is exhausted long before every phone is represented, and the phones that fall
         off the end read as NEVER CONTACTED. A guard against double-messaging that quietly returns
         "clean" for a contacted number is the exact bug it exists to prevent.

         ⛔ SO IT NO LONGER FILTERS BY PHONE AT ALL. It reads the DISTINCT set of contacted numbers
         once, paginated to exhaustion, and intersects in memory. Measured today: 2,916 non-failed
         messages = 1,047 distinct phones in 3 reads, and the cost does not grow with the size of the
         batch being queued - only with the message log, which is the thing that actually bounds it.
         A 909-lead queue and a 9-lead queue now do identical work.

         ⚠️ AND AN EXHAUSTED PAGE BUDGET FAILS CLOSED. A partial set is indistinguishable from a clean
         one, so if the log ever outgrows MAX_PAGES this reports an error rather than an answer. */
      const PAGE = 1000;
      const MAX_PAGES = 80;               // 80k messages before this needs revisiting

      /** Every phone with a non-failed message, as bare digits. null = could not be read in full. */
      const readContactedPhones = async (): Promise<Set<string> | null> => {
        const out = new Set<string>();
        for (let page = 0; page < MAX_PAGES; page++) {
          const from = page * PAGE;
          const { data, error } = await service
            .from("whatsapp_messages")
            .select("phone")
            // A send that never left (failed / failed_temporary / simulated) is not a conversation (2026-10-01).
            .or("status.is.null,status.not.in.(failed,failed_temporary,simulated)")
            /* ⚠️ ORDERED BY id. Without a stable unique order, paging can repeat or skip rows and the
               set would be quietly incomplete - the same reason fetchAllRows exists in the SPA. */
            .order("id", { ascending: true })
            .range(from, from + PAGE - 1);
          if (error) {
            console.error(`[contact_check] message page ${page} failed: ${error.message}`);
            return null;
          }
          const rows = (data ?? []) as Array<{ phone: string | null }>;
          for (const r of rows) {
            const d = String(r.phone ?? "").replace(/\D/g, "");
            if (d) out.add(d);
          }
          if (rows.length < PAGE) return out;      // a short page is the end
        }
        console.error(`[contact_check] message log exceeded ${MAX_PAGES} pages - refusing rather than answering from a partial set`);
        return null;
      };

      /** Suppressed numbers. Stored as "+447…", compared as bare digits. */
      const readSuppressedPhones = async (): Promise<Set<string> | null> => {
        const out = new Set<string>();
        for (let page = 0; page < MAX_PAGES; page++) {
          const from = page * PAGE;
          const { data, error } = await service
            .from("contact_suppressions")
            .select("phone_e164")
            .order("id", { ascending: true })
            .range(from, from + PAGE - 1);
          if (error) {
            console.error(`[contact_check] suppression page ${page} failed: ${error.message}`);
            return null;
          }
          const rows = (data ?? []) as Array<{ phone_e164: string | null }>;
          for (const r of rows) {
            const d = String(r.phone_e164 ?? "").replace(/\D/g, "");
            if (d) out.add(d);
          }
          if (rows.length < PAGE) return out;
        }
        return null;
      };

      const [contactedAll, suppressedAll] = await Promise.all([readContactedPhones(), readSuppressedPhones()]);
      /* ⛔ FAILS CLOSED, and the SPA refuses to queue on this. A read we could not complete tells us
         nothing about who is contactable, and answering "nobody" would queue the whole book. */
      if (!contactedAll || !suppressedAll) {
        return json({ ok: false, error: "contact_check_failed", detail: "could not read the contact history in full" }, 200);
      }
      /* Only the intersection travels back - the caller asked about these numbers, and returning 1,047
         phones it never mentioned would be both wasteful and a small disclosure. */
      return json({
        ok: true, mode,
        checked: asked.length,
        contacted: asked.filter((d) => contactedAll.has(d)),
        suppressed: asked.filter((d) => suppressedAll.has(d)),
        conversation,
      });
    }

    /* ══ mode 'suppress_lead' — MARKING SOMEONE NOT INTERESTED NOW ACTUALLY STOPS CONTACT ════════
       🔴 THE GAP THIS CLOSES (measured 2026-09-02): the SPA writes lead statuses but has never
       written a single contact_suppressions row - it only ever READ that table, and blindly (see
       above). So `not_interested` set by hand was a label and nothing more. Four numbers marked
       not_interested were sent video_template that afternoon, and the suppression guard had
       nothing to match on. 28 suppression rows existed at the time, every one written by
       whatsapp-inbound's isDecline auto-detection - none by an operator.

       ⚠️ SUPPRESSION IS FOREVER AND CROSS-CHANNEL ('one no anywhere means suppressed everywhere').
       That is why this takes an explicit reason from a closed set rather than mirroring whatever
       status the UI happens to write next: a status is a workflow position and can be corrected, a
       suppression is a promise. Only the two statuses that MEAN 'do not contact this business' may
       write one, and any other value is refused rather than quietly accepted.
       ⚠️ Phone AND email AND lead id all go on the row - the phone is what stops a duplicate lead
       row being messaged, which a lead-id-only suppression would not. */
    if (mode === "suppress_lead") {
      const leadId = typeof body.lead_id === "string" ? body.lead_id.trim() : "";
      const reason = typeof body.reason === "string" ? body.reason.trim() : "";
      if (!leadId) return json({ ok: false, error: "lead_id_required" }, 400);
      if (reason !== "not_interested" && reason !== "closed") {
        return json({ ok: false, error: "unsupported_reason", reason }, 400);
      }
      /* A salesperson may only suppress a lead they work — the same rule every sales send checks. */
      if (salesActor) {
        const acc = await leadAccess(service, salesActor, leadId);
        if (!acc.ok) return json({ ok: false, error: acc.error === "lookup_failed" ? "lead_read_failed" : "not_your_lead" }, acc.error === "lookup_failed" ? 200 : 403);
      }
      const { data: l, error: lErr } = await service
        .from("outreach_leads").select("id, phone, email, country, business_name").eq("id", leadId).maybeSingle();
      if (lErr) return json({ ok: false, error: "lead_read_failed", detail: lErr.message }, 200);
      if (!l) return json({ ok: false, error: "lead_not_found" }, 404);
      const lead = l as { id: string; phone: string | null; email: string | null; country: string | null; business_name: string | null };
      /* toWhatsAppNumber gives bare digits; suppress() canonicalises to '+' itself via toE164, so the
         row lands on the same key checkSuppressed uses (and the deleted SMS lane used). */
      const digits = lead.phone ? toWhatsAppNumber(lead.phone, lead.country) : "";
      const wrote = await suppress(service, {
        phone: digits || null, email: lead.email ?? null, leadId: lead.id,
      }, { reason, source: "operator_status" });
      return json({ ok: wrote, mode, lead_id: lead.id, business: lead.business_name, suppressed: wrote });
    }

    // ── mode 'auto_replies': drain due whatsapp_auto_replies rows (its own every-minute cron) ──
    // DELIBERATELY exempt from the outreach pause/window/cap/spacing below: these are replies to
    // leads who messaged US (template send, deliverable any time), not cold outreach. Controls are
    // the env kill-switch + the Inbox UI toggle, both re-checked here (send time), not queue time.
    if (mode === "auto_replies") {
      /* ⛔ THE EXPIRY SWEEP RUNS FIRST, BEFORE ANY SWITCH (2026-10-10): a waiting pitch (awaiting_audit / pending) more than 7 days old is retired, never
         sent — even while the rule is off or the kill-switch is closed, so an old row cannot sit there waiting to be armed by a later audit. It only
         ever changes status; it sends nothing. */
      try {
        await service.from("whatsapp_auto_replies")
          .update({ status: "skipped_stale", reason: WAITING_PITCH_EXPIRED_REASON, updated_at: new Date().toISOString() })
          .in("status", [...WAITING_PITCH_STATUSES]).lt("created_at", waitingPitchCutoffIso());
      } catch (e) { console.error("[auto-replies] expiry sweep failed:", (e as Error).message); }
      // Master kill-switch gates EVERYTHING (both triggers). Per-trigger switches are checked
      // per row below: first_reply rows need the Inbox toggle; audit_complete rows need the
      // audit_complete_template setting to still be non-null. A row whose own switch is off is
      // LEFT pending (rule paused, resumes if re-enabled) — never silently dropped.
      if (!autoReplyEnvOn()) return json({ ok: true, mode, skipped: "env_off", processed: 0 });
      const replyToggleOn = await autoReplyToggleOn(service);
      /* ⛔ THE SECOND LINE ON SENDING, AND IT IS DELIBERATELY REDUNDANT. An audit_only arm writes a
         TERMINAL status this drain never selects, so a send is already impossible — this refuses
         first_reply rows by MODE as well, which covers the rows that predate the mode (there were
         18 such rows when this shipped) and any row a future code path parks as 'pending' without
         consulting the mode. Same shape as the paying-customer guard: refused at arm time AND at
         send time, because the two can be reached independently. */
      const replyMode = await firstReplyMode(service);
      const replyModeSends = modeSends(replyMode);
      let completeTemplateOn = false;
      try {
        const { data: st, error: stErr } = await service
          .from("whatsapp_outreach_state").select("audit_complete_template").eq("id", 1).maybeSingle();
        if (!stErr) completeTemplateOn = !!st?.audit_complete_template;
      } catch { /* column missing → audit_complete rows stay pending */ }

      const nowIso = new Date().toISOString();
      const { data: due, error: dueErr } = await service
        .from("whatsapp_auto_replies")
        // fire_after rides along for the staleness guard below - selecting it is load-bearing:
        // without it every row reads as undated, i.e. stale, and nothing would ever send.
        .select("id, lead_id, phone, created_at, trigger, template_name, fire_after, trigger_wa_message_id")
        .eq("status", "pending")
        .lt("fire_after", nowIso)
        .order("fire_after", { ascending: true })
        .limit(10);
      if (dueErr) return json({ ok: true, mode, skipped: "table_unavailable", detail: dueErr.message, processed: 0 });

      let processed = 0;
      const results: Record<string, string> = {};
      for (const row of (due ?? []) as Array<{ id: string; lead_id: string; phone: string; created_at: string; trigger?: string | null; template_name?: string | null; fire_after?: string | null; trigger_wa_message_id?: string | null }>) {
        // Per-trigger switch (see above). Default trigger (pre-SQL rows / null) = first_reply.
        const trigger = row.trigger || "first_reply";
        /* …and the same rule at the send point, as the second line: an old row is retired here, before any send path, whatever the switches say. */
        if (isWaitingPitchExpired(row.created_at)) {
          await service.from("whatsapp_auto_replies")
            .update({ status: "skipped_stale", reason: WAITING_PITCH_EXPIRED_REASON, updated_at: new Date().toISOString() })
            .eq("id", row.id).eq("status", "pending");
          results[row.lead_id] = "expired";
          continue;
        }
        if (trigger === "first_reply" && !replyToggleOn) continue;
        /* Mode says audit-only → the first_reply rule sends NOTHING. Left pending rather than
           finished, exactly like the toggle-off case above: the rule is paused, not cancelled, and
           switching to send mode resumes it. */
        if (trigger === "first_reply" && !replyModeSends) continue;
        if (trigger === "audit_complete" && !completeTemplateOn) continue;
        /* ⛔ the audit_complete pitch follows the SAME setting as every other pitch after an audit: only under "Audit and reply" (toggle on AND mode send). */
        if (trigger === "audit_complete" && (!replyToggleOn || !replyModeSends)) continue;
        /* ⛔ AND A ROW THAT WENT STALE WHILE THE RULE WAS OFF IS RETIRED, NOT SENT. Measured
           2026-09-08: 18 first_reply rows were parked past their fire_after — four for leads
           already at status `report_sent` — waiting on a toggle. Turning the rule on would have
           sent all of them days late. Retiring them is terminal and says why, so the pile cannot
           rebuild itself over the next long off period. */
        if (isStaleAutoReply(row.fire_after, Date.parse(nowIso))) {
          await service.from("whatsapp_auto_replies")
            .update({
              status: "skipped_stale",
              reason: `parked since ${String(row.fire_after ?? "unknown")} — too old to send automatically`.slice(0, 300),
              updated_at: new Date().toISOString(),
            })
            .eq("id", row.id).eq("status", "pending");
          results[row.lead_id] = "skipped_stale";
          continue;
        }
        // Atomic per-row claim — overlapping ticks can't double-send. (A crash after claiming
        // leaves the row 'processing', which fails SAFE — it never sends — and is visible in the
        // table for a manual nudge; volumes are tiny by design.)
        const { data: claimed } = await service.from("whatsapp_auto_replies")
          .update({ status: "processing", updated_at: nowIso })
          .eq("id", row.id).eq("status", "pending").select("id");
        if (!Array.isArray(claimed) || claimed.length === 0) continue;
        const finish = (status: string, reason?: string) =>
          service.from("whatsapp_auto_replies")
            .update({ status, reason: reason ? reason.slice(0, 300) : null, updated_at: new Date().toISOString() })
            .eq("id", row.id);
        /* ⛔ NOT A MOBILE → NOT SENT (2026-10-19, src/lib/whatsAppDestination.ts). A first_reply answers the number that
           just messaged us, so WhatsApp reaches it. Every other trigger (audit_complete) sends to the lead's STORED
           phone, which since 19 Oct may be a landline: a UK / MY / SG number that is not a mobile is skipped, never tried. */
        if (trigger !== "first_reply" && templateDestinationRefusal(toWhatsAppNumber(String(row.phone ?? ""), null) ?? row.phone) === NOT_A_MOBILE) {
          await finish("skipped_not_mobile", NOT_A_MOBILE_REASON);
          results[row.lead_id] = "skipped_not_mobile";
          continue;
        }
        try {
          // 1) A decline arriving AFTER queueing cancels the send — the whole point of the delay.
          const { data: newer } = await service.from("whatsapp_messages")
            .select("body").eq("lead_id", row.lead_id).eq("direction", "inbound")
            .gt("created_at", row.created_at);
          /* ⛔ AND THE REPLY THAT ARMED IT (2026-09-28). Only messages NEWER than the row were read, so
             a first reply that was itself a "no thanks" was never checked here. Arming now refuses a
             decline, and this is the send-time belt and braces for any row armed before that. */
          const { data: trig } = row.trigger_wa_message_id
            ? await service.from("whatsapp_messages").select("body").eq("wa_message_id", row.trigger_wa_message_id).limit(1)
            : { data: [] };
          if ([...((newer ?? []) as Array<{ body?: string }>), ...((trig ?? []) as Array<{ body?: string }>)].some((m) => isDecline(m.body ?? ""))) {
            /* ⛔ A DECLINE NOW WRITES A SUPPRESSION ROW, not just a cancelled send. Before this the
               only automatic writer was twilio-inbound on an SMS "STOP"; a WhatsApp "not interested"
               cancelled the pending pitch and NOTHING else — no status change, no suppression — so
               the same person stayed fully reachable by email, by the audit batch, and by any future
               channel. It suppressed only if Paul read the reply and acted.
               The lead id goes on the row as well as the phone, so this one "no" also covers the
               EMAIL channel for a lead whose address we have not crawled yet. */
            const { data: dl } = await service.from("outreach_leads")
              .select("email").eq("id", row.lead_id).maybeSingle();
            await suppress(service,
              { phone: row.phone, email: dl?.email ?? null, leadId: row.lead_id },
              { reason: "replied_no", source: "whatsapp_decline" });
            await finish("cancelled_decline");
            results[row.lead_id] = "cancelled_decline";
            continue;
          }
          // 2) Send-time status + suppression (checked HERE, not just at queue time).
          const { data: lead } = await service.from("outreach_leads")
            .select("id, user_id, status, business_name, is_archived, amount_paid, derived_town, search_location").eq("id", row.lead_id).maybeSingle();
          if (!lead) { await finish("flagged_error", "lead_missing"); results[row.lead_id] = "flagged_error"; continue; }
          /* ⛔ NEVER AUTO-PITCH A PAYING CUSTOMER. amount_paid > 0 is the money-not-status rule
             (CLAUDE.md §6): a customer who paid (possibly during the ~3-min delay, or armed before
             this guard existed) must never receive the audit sales pitch. Authoritative last line —
             the arm path also refuses, but this catches a lead that became paid after arming. */
          if (((lead.amount_paid as number | null) ?? 0) > 0) {
            await finish("skipped_paid", "paying customer — never auto-pitch");
            results[row.lead_id] = "skipped_paid";
            continue;
          }
          /* Archived at send time — e.g. armed by a reply, then archived during the ~3 minute delay,
             which is exactly the window an operator would use to stop it. Recorded rather than
             dropped so the row shows WHY it never sent. Not "cancelled_decline": the business did
             not decline, the operator withdrew. */
          if (lead.is_archived === true) {
            await finish("skipped_archived", "lead archived before send");
            results[row.lead_id] = "skipped_archived";
            continue;
          }
          /* The SHARED check now — phone, email AND lead id, failing closed. phoneSuppressed()
             was phone-only and returned "not suppressed" when the lookup threw. */
          const sendSupp = await checkSuppressed(service, { phone: row.phone, leadId: row.lead_id });
          if (["opted_out", "not_interested"].includes(lead.status as string) || sendSupp.suppressed) {
            await finish("skipped_suppressed");
            results[row.lead_id] = "skipped_suppressed";
            continue;
          }
          // 3) Resolve the template + its variables. Default (and the whole first_reply rule) is
          //    audit_reply via the per-lead-safe resolver the Inbox uses; audit_complete rows may
          //    carry any allowlisted template. url-templates need the lead's claim link — missing
          //    → flagged_no_link, NEVER a broken send.
          const templateName = row.template_name || DEFAULT_FIRST_REPLY_TEMPLATE;
          // DURABLE once-ever (send time): the MESSAGE LOG is the authoritative "this pitch
          // already went out" marker — it survives queue-row deletion and covers pitches sent
          // OUTSIDE this machinery (manual Inbox sends). This is exactly the Jack/Ben duplicate:
          // a manual audit_reply landed while this row sat pending, then the drainer re-sent it.
          if (await pitchEverSent(service, row.lead_id, templateName)) {
            await finish("skipped_already_sent");
            results[row.lead_id] = "skipped_already_sent";
            continue;
          }
          const tmpl = WA_TEMPLATES[templateName];
          if (!tmpl) { await finish("flagged_error", `unknown_template:${templateName}`); results[row.lead_id] = "flagged_error"; continue; }
          /* ⛔ gone_cold (src/lib/goneCold.ts) is manual only — never sent from this lane. */
          if (NEVER_AUTO_TEMPLATES.has(templateName)) { await finish("flagged_error", `never_auto:${templateName}`); results[row.lead_id] = "flagged_error"; continue; }
          if (MANUAL_ONLY_TEMPLATES.has(templateName)) { await finish("flagged_error", `manual_only:${templateName}`); results[row.lead_id] = "flagged_error"; continue; }
          let payload: Record<string, unknown>;
          let renderedBody: string;
          // Hoisted for the send-audit row below: the name and the outbound link actually used.
          // For audit_reply-class the link IS the report link — the same "outbound URL" column.
          let businessName = ((lead.business_name as string) ?? "").trim();
          let claimUrl = "";
          /* Hoisted for the message-log insert below, for the same reason businessName and claimUrl
             are: it is decided inside the audit branch and written after it. The ordered deep-crawl
             finding kinds this message's {{6}} carried, for whatsapp_messages.findings_shown. */
          let replyFindingsShown: string[] | null = null;
          /* ⛔ THE SAME ONE RULE AS send-whatsapp-message — src/lib/templateRouting.ts. The two
             copies of this expression were byte-identical AND both wrong: a template declaring
             `trade_plural` / `rival_*` / `audit_url` (audit_followup, competitor_hook) answered NO
             and fell to the plain branch, which resolves none of them. */
          /* Their last message, read once: the "an <trade>" rule and the free-text swap below must agree on the same moment. */
          const arLastInbound = await lastInboundMsFor(service, toWhatsAppNumber(String(row.phone ?? ""), null) ?? row.phone);
          let arFreeTextOnly = false;
          if (buildsFromAudit(tmpl.vars)) {
            // audit_reply-class: needs the lead's own completed audit.
            let vars = await resolveAuditReplyVars(service, row.lead_id, { templateName });
            if (!vars.ok) { await finish("flagged_no_audit", vars.reason); results[row.lead_id] = "flagged_no_audit"; continue; }
            /* ⛔ THE TRACKED REPORT LINK (2026-11-22, _shared/tracked-link.ts) — the same wrap as send-whatsapp-message; fail-open. */
            if (tmpl.vars.includes("url") || tmpl.vars.includes("audit_url")) {
              vars = { ...vars, link: await trackReportLink(service, { leadId: row.lead_id, template: templateName, url: vars.link }) };
            }
            /* ⛔ THE EXTRA IS BUILT FROM WHAT THE TEMPLATE DECLARES, NOT FROM A GUESSED CLASS.
               This branch is entered on `vars.includes("trade") || vars.includes("competitors")` and
               used to hand over `{ trade, competitors }` unconditionally - right while audit_reply
               was its only member. video_template also declares `trade`, so it lands here too and
               would have been sent with `town` and `audit_url` ABSENT: templateBodyParams throws on
               an empty audit_url, so the row would have failed flagged_error for every lead, however
               good its data. Safe, but permanently broken. Keying on the declared vars fills the
               next audit-class template correctly by construction. */
            /* ⛔ NO RIVAL FALLBACK ON THIS LANE, AND THAT IS NOT AN OVERSIGHT — DO NOT "MAKE IT
               CONSISTENT" WITH THE DRIP. This is the FIRST-REPLY lane: the lead has already
               answered us. The fallback target, video_template, is a COLD opener ("is this the
               right number"), and the phone-history seatbelt that would normally stop a cold
               template reaching a number already in conversation runs in the drip, NOT here. So
               falling back here would post a cold opener into a live conversation, with the one
               guard that exists for that specific mistake not in the path.
               A rival-naming template set as the reply template therefore HOLDS instead: the
               payload builder throws `unsafe_template_var:rivals_unavailable:…`, the catch below
               turns it into flagged_unsafe_var with its reason, and the operator sees a lead to
               look at rather than a prospect reading the wrong message. */
            const auditExtra: Record<string, string | string[]> = { trade: vars.trade };
            if (tmpl.vars.includes("competitors")) auditExtra.competitors = vars.competitors;
            if (templateNeedsRivals(tmpl.vars)) auditExtra.rivals = vars.rivals;
            if (tmpl.vars.includes("town")) auditExtra.town = vars.town;
            if (tmpl.vars.includes("audit_url")) auditExtra.auditUrl = vars.link;
            if (tmpl.vars.includes("site_fault")) auditExtra.siteFault = vars.siteFault ?? "";
            // ai_site_findings_v2's {{6}} — same fail-closed contract as site_fault above.
            if (tmpl.vars.includes("site_findings")) auditExtra.siteFindings = vars.siteFindings ?? "";
            /* findings_shown: only for the template that actually carries them, so the column can be
               trusted as "what THIS message said" rather than "what we could have said". */
            replyFindingsShown = tmpl.vars.includes("site_findings") ? (vars.siteFindingsKinds ?? null) : null;
            /* ⛔ AN UNSAFE TRADE OR TOWN HOLDS THE LEAD, IT DOES NOT SEND IT WRONG (2026-09-12).
               video_template's body is "for a {{2}} in {{3}}", so a plural trade or a town like
               "Bourne uk" would reach a prospect as visibly broken copy. templateBodyParams throws
               `unsafe_template_var:<reason>:<value>`; catching it HERE turns that into the same
               drop-with-a-reason every other guard on this path uses, so the drip never stalls and
               the row carries why it was held.
               ⚠️ NAMED SEPARATELY from flagged_error on purpose: this is our data being unusable,
               not Meta refusing us, and the two want different fixes. */
            const arTrade = tradeForFreeText(tmpl.vars, vars.trade, arLastInbound);
            arFreeTextOnly = arTrade.freeTextOnly;
            try {
              payload = claimTemplatePayload(templateName, tmpl.lang, vars.business, vars.link, arTrade.freeTextOnly ? { ...auditExtra, freeTextOnly: true } : auditExtra);
            } catch (e) {
              const msg = (e as Error).message ?? "";
              if (msg.startsWith("unsafe_template_var:")) {
                console.warn(`[whatsapp] HELD ${row.lead_id} (${templateName}): ${msg}`);
                await finish("flagged_unsafe_var", msg);
                results[row.lead_id] = "flagged_unsafe_var";
                continue;
              }
              throw e;
            }
            renderedBody = arTrade.fixWords(renderTemplateBody(templateName, vars.business, vars.link, arTrade.bodyTrade, vars.competitors, undefined, vars.town, vars.siteFault ?? undefined, vars.siteFindings ?? undefined));
            businessName = vars.business;
            claimUrl = vars.link;
          } else if (tmpl.vars.includes("onboarding_url")) {
            /* ⛔ THIS BRANCH WAS MISSING, AND WITHOUT IT AN onboarding_url TEMPLATE COULD NEVER SEND
               FROM THIS PATH — for any lead, however good its data. The else below resolves `url`
               and nothing resolved `onboarding_url`, so templateBodyParams reached its own guard and
               THREW ("refusing to send a follow-up with no link"). The per-row catch turned that into
               flagged_error, so it refused rather than sending a broken link — right outcome, wrong
               reason, and unfixable by anything on the lead.
               Live for `onboarding_followup` since the day it was registered; re_engage_49 now shares
               the variable, and set_first_reply_template validates against WA_TEMPLATES, so the
               reply rule can be pointed at either one — which is what makes this reachable.
               ⚠️ SAME RESOLVER AS THE INBOX PATH, so both refuse on the same facts: no lead, no
               business name ({{1}}), no trade, already paid, or no configured site origin. */
            const f = await resolveOnboardingFollowupVars(service, row.lead_id);
            if (!f.ok) { await finish("flagged_no_link", f.reason); results[row.lead_id] = "flagged_no_link"; continue; }
            /* No `templateName` in `extra`: claimTemplatePayload stamps it in itself before calling
               templateBodyParams, so the TEMPLATES_NEEDING_REAL_NAME guard still fires here — and
               passing it explicitly is a type error deno check catches but tsc never sees, because
               tsc does not cover supabase/functions at all. */
            payload = claimTemplatePayload(templateName, tmpl.lang, f.business, "", { onboardingUrl: f.url });
            renderedBody = renderTemplateBody(templateName, f.business, f.url);
            businessName = f.business;
            claimUrl = f.url;   // the outbound URL for this send, recorded like any other
          } else {
            if (tmpl.vars.includes("url")) {
              const { data: site } = await service.from("generated_sites")
                .select("share_token").eq("lead_id", row.lead_id)
                .order("created_at", { ascending: false }).limit(1).maybeSingle();
              const shareToken = (site?.share_token as string | null) ?? null;
              if (!shareToken) { await finish("flagged_no_link", "no claim link for a url template"); results[row.lead_id] = "flagged_no_link"; continue; }
              claimUrl = `${CLAIM_ORIGIN}/s/${shareToken}`;
            }
            /* THE TOWN IS PASSED EVEN THOUGH NO TEMPLATE ON THIS BRANCH DECLARES A town VAR, and
               that is the point: displayNameFor's IDENTIFY style uses it to drop a trailing town
               from the greeting name ("RJ Burns Electrical Services Harlow" -> "RJ Burns
               Electrical"). initial_contact is the ONLY identify template and it lands HERE, so
               without this the town rule would be dead code on the one path that needs it.
               claimTemplatePayload reads extra.town for a town PARAMETER only when the registry
               declares one, so this can neither add nor move a Meta variable. */
            const leadTown = ((lead.derived_town as string | null) ?? (lead.search_location as string | null) ?? "").trim();
            payload = claimTemplatePayload(templateName, tmpl.lang, businessName, claimUrl, { town: leadTown });
            renderedBody = renderTemplateBody(templateName, businessName, claimUrl, undefined, undefined, undefined, leadTown);
          }
          let sendStatus = "simulated";
          let messageId: string | null = null;
          let sendErr: string | null = null;
          let sendParts: SendErrorParts | null = null;
          /* ⛔ QA SAFETY (src/lib/qaSafety.ts): a fixture is simulated; a test-account-held real lead is
             refused and recorded. A failed read throws into this loop's catch (flagged_error) — fail closed. */
          const arQa = await qaSendHold(service, { leadId: row.lead_id, to: row.phone });
          if (arQa.kind === "refuse") { await finish("flagged_error", `qa_${arQa.reason}`); results[row.lead_id] = "flagged_error"; continue; }
          const arLive = live && arQa.kind === "live";
          /* ⛔ INSIDE THEIR 24 HOURS, THE SAME WORDING AS A FREE MESSAGE (2026-11-16, _shared/free-window.ts). This reply fires
             minutes after they wrote, so the window is almost always open; the paid template only when it is not. Still that
             template on the row (pitchEverSent, report_sent and the snapshot see it); the snapshot keeps the template payload. */
          const arTemplatePayload = payload;
          let arMessageType: "template" | "text" | "video" = "template";
          const arSwap = freeWindowSwap(payload, renderedBody, arLastInbound);
          if (arSwap) { payload = arSwap.payload; arMessageType = arSwap.messageType; renderedBody = arSwap.body; }
          /* "an <trade>" was written for FREE TEXT only: if it would go as the paid template after all, it is the old hold. */
          if (arFreeTextOnly && !arSwap) {
            await finish("flagged_unsafe_var", "unsafe_template_var:trade_starts_with_vowel_sound:outside the 24-hour window");
            results[row.lead_id] = "flagged_unsafe_var";
            continue;
          }
          if (arLive) {
            const r = await sendViaGraph(accessToken, phoneNumberId, row.phone, payload);
            if (r.ok) { sendStatus = "sent"; messageId = r.messageId; } else { sendStatus = "failed"; sendErr = r.error; sendParts = r.errorParts ?? null; }
          } else {
            console.log(`[auto-reply] WOULD SEND audit_reply to ${row.phone} (test mode): ${renderedBody.slice(0, 120)}…`);
          }
          // Log the outbound row so the send lands in the lead's Inbox thread.
          await service.from("whatsapp_messages").insert({
            direction: "outbound", user_id: (lead.user_id as string | null) ?? null, lead_id: row.lead_id,
            phone: row.phone, body: renderedBody, message_type: arMessageType, template_name: templateName,
            wa_message_id: messageId, status: sendStatus, test_mode: !arLive, error: sendErr, ...errorColumns(sendParts),
            template_snapshot: createTemplateSnapshot({ templateName, language: tmpl.lang, body: renderedBody, payload: arTemplatePayload }),
            ...(replyFindingsShown?.length ? { findings_shown: replyFindingsShown } : {}),
          });
          /* And the send-audit row. This branch wrote only the message log, so auto-replies were
             invisible to whatsapp_sends — including to the DAILY CAP counted a few hundred lines
             up, which meant automated pitches never counted against the day's Meta volume.
             Non-blocking: the send already happened. */
          try {
            const { error: sendLogErr } = await service.from("whatsapp_sends").insert({
              lead_id: row.lead_id, user_id: null, template: templateName, phone: row.phone,
              business_name: businessName || null, claim_url: claimUrl, test_mode: !arLive,
              message_id: messageId, delivery_status: sendStatus, error: sendErr, ...errorColumns(sendParts),
            });
            if (sendLogErr) console.error(`[auto-reply] send-audit insert failed (non-blocking, ${row.lead_id}):`, sendLogErr.message);
          } catch (e) {
            console.error(`[auto-reply] send-audit insert threw (non-blocking, ${row.lead_id}):`, (e as Error).message);
          }
          if (sendStatus === "failed") {
            await finish("flagged_error", sendErr ?? "send_failed");
            results[row.lead_id] = "failed";
          } else {
            await finish("sent");
            processed++;
            results[row.lead_id] = sendStatus;
            // The automated pitch went out (LIVE sends only — simulated test sends don't move the
            // pipeline). Forward-only, mirroring the webhook's pattern: never overwrite the
            // interested/paid-class statuses; replied → report_sent is the intended transition.
            if (sendStatus === "sent") {
              try {
                await service.from("outreach_leads")
                  .update({ status: "report_sent" })
                  .eq("id", row.lead_id)
                  .not("status", "in", postgrestList(STRONG_STATUSES));
              } catch (e) {
                console.error(`[auto-reply] report_sent status write failed for lead ${row.lead_id}:`, (e as Error).message);
              }
            }
          }
        } catch (e) {
          await finish("flagged_error", (e as Error).message);
          results[row.lead_id] = "flagged_error";
        }
      }
      return json({ ok: true, mode, processed, results });
    }

    // --- Tick: decide whether to send one ---
    /* ⛔ ONE STRIKE (2026-11-23, src/lib/whatsappOneStrike.ts, SQL public.apply_whatsapp_one_strike): a lead whose WhatsApp could
       not be delivered becomes No WhatsApp and leaves every WhatsApp lane, before anything is picked. Sends nothing. Never fatal:
       the per-lead check before the send below is the backstop. */
    /* 2026-11-23 pm (src/lib/whatsappPace.ts strikeSinceAfterRuns): a failure that was part of a RUN of failures (the number being
       refused, as all morning on 23 Nov) says nothing about the lead, so the pass starts after the latest run. Unreadable = no pass
       this tick (never a strike we cannot justify). */
    if (!qaDrill) try {
      const lookbackStart = new Date(Date.now() - ONE_STRIKE_LOOKBACK_MS);
      const { data: runRows, error: runErr } = await service.from("whatsapp_sends").select("created_at, delivery_status")
        .is("user_id", null).eq("test_mode", false).gte("created_at", lookbackStart.toISOString()).order("created_at", { ascending: false }).limit(2000);
      if (runErr) throw new Error("run read failed: " + runErr.message);
      const strikeSince = strikeSinceAfterRuns((runRows ?? []) as Array<{ created_at: string; delivery_status: string | null }>, lookbackStart);
      const { data: strike, error: sErr } = await service.rpc("apply_whatsapp_one_strike", { _since: strikeSince.toISOString(), _dry_run: false });
      if (sErr) console.error("[queue] one-strike pass failed (non-fatal):", sErr.message);
      else if ((strike as { leads?: number } | null)?.leads) console.log(`[queue] one strike: ${(strike as { leads: number }).leads} lead(s) marked No WhatsApp`);
    } catch (e) {
      console.error("[queue] one-strike pass threw (non-fatal):", e instanceof Error ? e.message : String(e));
    }
    /* ⛔ A QUEUED LEAD WITH NO NUMBER CAN NEVER BE CHOSEN (2026-10-08). The selection below excludes a null phone,
       so a lead queued without one sat 'queued' for 9 days, looking like it was waiting its turn (Roof Rhino,
       Precision Roofers). We now KNOW it cannot be WhatsApped, so it leaves the queue and says so: back to its
       pre-queue status, or No WhatsApp if it was still at the start — never left misleadingly "queued" or "New".
       Writes status only, sends nothing, so it sits above the pause/window gates. Never fatal. */
    try {
      const { data: phoneless } = await service.from("outreach_leads")
        .select("id, previous_status").eq("status", "queued").eq("is_archived", false).or("phone.is.null,phone.eq.").limit(50);
      for (const p of (phoneless ?? []) as Array<{ id: string; previous_status: string | null }>) {
        await service.from("outreach_leads").update({
          status: statusWhenWhatsAppUnavailable(statusBeforeQueue(p.previous_status)),
          whatsapp_delivery_status: "no_phone", contact_method: null, queued_at: null, previous_status: null, line_type: "unknown",
        }).eq("id", p.id).eq("status", "queued");
      }
    } catch (e) {
      console.error("[queue] phoneless sweep failed (non-fatal):", e instanceof Error ? e.message : String(e));
    }
    /* ⛔ AUTO-RESUME (2026-11-26, src/lib/queuePauseRules.ts autoResumeVerdict): an auto-pause whose cause provably cleared starts
       again by itself — its resume time has passed AND Meta answered a clean health reading after the pause. Billing and
       restrictions never resume here (no resume time). The trigger logs it as resumed / auto. Never fatal: unreadable = stays paused. */
    let pausedNow = paused;
    let resumedAtMs: number | null = null;
    if (!qaDrill && paused) try {
      const { data: rs, error: rsErr } = await service.from("whatsapp_outreach_state")
        .select("paused, pause_changed_source, auto_pause_kind, auto_paused_at, auto_resume_at, meta_health_ok_at, meta_number_status, meta_can_send, cold_stop_at, meta_quality_rating")
        .eq("id", 1).maybeSingle();
      if (!rsErr && rs) {
        const rv = autoResumeVerdict({
          paused: rs.paused === true, pauseSource: (rs.pause_changed_source as string | null) ?? null, kind: (rs.auto_pause_kind as string | null) ?? null,
          pausedAt: (rs.auto_paused_at as string | null) ?? null, resumeAt: (rs.auto_resume_at as string | null) ?? null,
          healthOkAt: (rs.meta_health_ok_at as string | null) ?? null,
          numberLimited: numberLimited(rs.meta_number_status as string | null, rs.meta_can_send as string | null),
          coldStopAt: (rs.cold_stop_at as string | null) ?? null,
          rating: (rs.meta_quality_rating as string | null) ?? null,
        });
        if (rv.resume) {
          const nowIso = new Date().toISOString();
          const { error: arErr } = await service.from("whatsapp_outreach_state")
            .update({ paused: false, updated_at: nowIso, pause_changed_at: nowIso, pause_changed_by: null, pause_changed_source: "auto" })
            .eq("id", 1).eq("paused", true).eq("pause_changed_source", "auto");
          if (!arErr) {
            await service.from("whatsapp_outreach_state").update({ auto_paused_at: null, auto_pause_reason: null, auto_pause_kind: null, auto_resume_at: null }).eq("id", 1);
            pausedNow = false;
            resumedAtMs = Date.parse(nowIso);
            console.log("[queue] auto-resumed: " + rv.why);
            await bellOnly(service, { title: "WhatsApp sending started again by itself", body: String(rv.why), link: "/whatsapp-queue", dedupeKey: "queue-auto-resume:" + nowIso.slice(0, 13) });
          }
        }
      }
    } catch (e) {
      console.error("[queue] auto-resume check failed (non-fatal):", e instanceof Error ? e.message : String(e));
    }
    // Pause guard FIRST — a paused queue sends nothing, even on a forced manual tick.
    if (pausedNow) return json({ ok: true, skipped: "paused", ...statusPayload });
    if (!anyWindowOpen && !force && !qaDrill) return json({ ok: true, skipped: "outside_window", ...statusPayload });
    /* ⛔ THE COLD GUARD STOPS THE WHOLE DRIP (2026-11-02): an unreadable guard or a latched stop sends nothing, follow-up lanes
       included, and starts no paid audit for a message that cannot go. */
    if (!qaDrill && !coldFacts) return json({ ok: true, skipped: "cold_guard_unreadable", ...statusPayload });
    if (!qaDrill && coldFacts?.stopReason) return json({ ok: true, skipped: "cold_stopped", reason: coldFacts.stopReason, ...statusPayload });
    /* ⛔ THE QUEUE PAUSES ITSELF ONLY FOR REAL DANGER (2026-11-26, Paul; src/lib/queuePauseRules.ts — replaces the 50%-in-an-hour
       burst rule, which paused on 22 Nov for a batch of numbers not on WhatsApp). The queue's OWN real sends since max(6 h ago, the
       last pause / resume): ONE Meta code about our account (login, billing, restricted, spam-limited) pauses; a run of
       REFUSAL_RUN_PAUSE unexplained failures with nothing delivered between pauses (WhatsApp refusing the number, 23 Nov). A lead's
       own failure, our template's, and temporary errors never count. Bell + email once per problem per London day; it may start
       again by itself (auto_resume_at) where the cause provably clears. A failed read never pauses and never blocks a send. */
    if (!qaDrill) {
      try {
        const lookback = Date.now() - PAUSE_LOOKBACK_HOURS * 3_600_000;
        const resumedAt = resumedAtMs ?? (pauseChange?.at ? Date.parse(pauseChange.at) : NaN);
        const since = new Date(Number.isFinite(resumedAt) ? Math.max(lookback, resumedAt) : lookback).toISOString();
        const { data: recent, error: rErr } = await service.from("whatsapp_sends")
          .select("created_at, delivery_status, error_code").is("user_id", null).eq("test_mode", false).gte("created_at", since)
          .order("created_at", { ascending: false }).limit(500);
        if (!rErr) {
          const rows = ((recent ?? []) as Array<{ created_at: string; delivery_status: string | null; error_code: number | null }>)
            .filter((r) => r.delivery_status !== "simulated");
          const v = queuePauseVerdict(rows, (c) => META_ERROR_MEANINGS[c] ?? null);
          if (v.pause && v.kind && v.reason) {
            const now = new Date();
            const nowIso = now.toISOString();
            /* At most one auto-resume a London day: a second pause the same day waits for a person. */
            const { count: resumedToday } = await service.from("whatsapp_queue_pause_log").select("id", { count: "exact", head: true })
              .eq("scope", "queue").eq("action", "resumed").eq("source", "auto").gte("created_at", londonDayStartUtcIso());
            const resumeAt = autoResumeAt(v.kind, now, (resumedToday ?? 0) > 0);
            await service.from("whatsapp_outreach_state").update({ auto_paused_at: nowIso, auto_pause_reason: pauseNote(v.kind, v.reason, resumeAt) }).eq("id", 1);
            /* Separate write: a missing column (migration not applied) never blocks the pause itself. */
            await service.from("whatsapp_outreach_state").update({ auto_pause_kind: v.kind, auto_resume_at: resumeAt ? resumeAt.toISOString() : null }).eq("id", 1);
            // The flag + "the queue did it" in one write (the trigger logs it with the reason written just above).
            const { error: apErr } = await service.from("whatsapp_outreach_state")
              .update({ paused: true, updated_at: nowIso, pause_changed_at: nowIso, pause_changed_by: null, pause_changed_source: "auto" }).eq("id", 1);
            if (apErr) await service.from("whatsapp_outreach_state").update({ paused: true, updated_at: nowIso }).eq("id", 1);
            console.warn(`[process-whatsapp-queue] AUTO-PAUSED (${v.kind}): ${v.reason}`);
            try {
              const a = pauseAlert({ kind: v.kind, reason: v.reason }, resumeAt, now);
              await raiseOperatorAlert(service, "team_update", { ...a, link: "/whatsapp-queue",
                lines: [...a.lines, "", "Open the WhatsApp queue: " + operatorAppUrl("/whatsapp-queue")] });
            } catch { /* the pause stands either way */ }
            return json({ ok: true, skipped: "auto_paused", reason: v.reason, kind: v.kind, ...statusPayload, paused: true, autoPausedAt: nowIso, autoPauseReason: pauseNote(v.kind, v.reason, resumeAt) });
          }
        }
      } catch (e) {
        console.error("[process-whatsapp-queue] auto-pause check failed (non-fatal):", e instanceof Error ? e.message : String(e));
      }
    }
    /* == AUDIT AHEAD OF THE SEND =============================================================
       video_template's {{4}} is the lead's report link, so the audit must exist before the
       message can be built. This starts the audits the drip is about to need, capped at
       OUTREACH_AUDIT_CONCURRENCY in flight, at 3 questions x 1 run.

       ⛔ IT SITS ABOVE THE CAP AND PACING GATES ON PURPOSE. `next_send_at` paces MESSAGES - it
       returns "not_due" on most ticks, so an audit pass below it would almost never run and a batch
       would warm up at one audit per send-interval, taking days. An audit is not a send: it is not
       rate-limited by Meta, does not count against DAILY_CAP, and the prospect never sees it.
       ⚠️ It IS below `paused` and `windowOpen`, because those two mean "we are not contacting
       anyone right now" - starting paid audits for messages that cannot go out for twelve hours is
       spend with no recipient.
       ⚠️ Never fatal: a failure here must not stop a tick sending something it already could. */
    let auditAhead: Awaited<ReturnType<typeof runOutreachAuditAhead>> | null = null;
    /* ⛔ PAID-ACTION PAUSE (2026-09-29, docs/abuse-cost-protection.md): the drip's pre-send hook audits are
       prospecting spend, so they stop under "prospecting paused" and the emergency stop. The SENDS
       below are not paid API and keep to the WhatsApp queue's own pause. */
    const auditAheadMode = await paidMode(service);
    if ((anyWindowOpen || force) && auditAheadMode === "running") try {
      auditAhead = await runOutreachAuditAhead(service, (name) => TEMPLATES[name ?? ""]?.vars);
      if (auditAhead.started || auditAhead.waiting) {
        console.log(`[outreach-audit] started=${auditAhead.started} waiting=${auditAhead.waiting} inFlight=${auditAhead.inFlight} skipped=${auditAhead.skipped} considered=${auditAhead.considered}`);
      }
    } catch (e) {
      console.error("[outreach-audit] audit-ahead pass threw:", e instanceof Error ? e.message : String(e));
    }

    /* Every country that is on has used its own cap. One that has not still goes: leadSendable holds only the ones that have. */
    if (allCapsUsed && !qaDrill) return json({ ok: true, skipped: "cap_reached", ...statusPayload, auditAhead });
    /* 2026-11-23: the number's own limits (today's quality cap, 15 an hour) hold every lane, follow-ups included. */
    if (numberCold?.block && !qaDrill) return json({ ok: true, skipped: numberCold.block.code, reason: numberCold.block.reason, ...statusPayload, auditAhead });
    /* ⛔ THE GAP (src/lib/whatsappColdGuard.ts): a person's cold send takes the same slot. send_now skips the pacing below, never this. */
    if (!qaDrill && !force && coldFacts?.gapUntil && new Date(coldFacts.gapUntil) > new Date()) {
      return json({ ok: true, skipped: "cold_gap", ...statusPayload });
    }
    if (nextSendAt && new Date(nextSendAt) > new Date() && !force && !sendNow && !qaDrill) {
      return json({ ok: true, skipped: "not_due", ...statusPayload });
    }

    /* Oldest queued, UNARCHIVED lead with a phone. Archiving is the operator saying "stop
       contacting this business"; before this filter it only hid the lead from the SPA's lists while
       this query happily sent to it. Note the archived rows keep status='queued' — archiving
       deliberately writes is_archived and nothing else — so the status filter alone never excluded
       them. Un-archiving restores the lead to the queue exactly where its queued_at puts it. */
    /* ⛔ TOWN-UNVERIFIABLE LEADS ARE EXCLUDED IN THE QUERY, exactly as archived leads are — a gated
       lead at the head of the queue must never stall the one-send-per-tick drip. The pass
       condition is townVerdict's, inverted for SQL: a lead may send when it HAS a derived town, OR
       has never been checked (null note), OR its note is transient. Only settled-unverifiable is
       held. It stays status='queued' (like archived), visible via the count above and the row
       badge, and re-enters the drip the moment its town verifies. */
    const queuedQuery = service
      .from("outreach_leads")
      .select(`id, business_name, phone, email, website, country, whatsapp_template, whatsapp_attempts, whatsapp_delivery_status, whatsapp_ever_delivered, previous_status, user_id, campaign_id, queued_at, assigned_to_user_id, queued_by_user_id, ${AU_ZONE_COLUMNS}`);
    /* 2026-10-22: leads held because their country is OFF are left out of the read by their stored prefix (+60 / +65 / +61),
       so a long held queue can never fill QUEUE_SCAN and starve the UK behind it. heldCountryOff below stays the rule. */
    let queuedFiltered = (qaDrill ? queuedQuery.eq("id", qaDrillLeadId as string) : queuedQuery);
    for (const m of ABROAD_MARKETS) {
      if (!QUEUE_MARKETS.includes(m) || heldCountryOff(countrySettings, m) || (!qaDrill && marketHeld(m))) queuedFiltered = queuedFiltered.not("phone", "like", `${HELD_PHONE_PREFIX[m]}%`);
    }
    /* 2026-11-02: and the other way round: a UK held by the guard must not fill the scan with UK leads and starve Malaysia. UK
       numbers are stored in several shapes, abroad ones always with their prefix, so this names the abroad ones. */
    if (!qaDrill && marketHeld("UK")) {
      queuedFiltered = queuedFiltered.or(ABROAD_MARKETS.map((m) => `phone.like.${HELD_PHONE_PREFIX[m]}%`).join(","));
    }
    const { data: queuedRows } = await queuedFiltered
      .eq("status", "queued")
      .eq("is_archived", false)
      .not("phone", "is", null)
      .or(`derived_town.not.is.null,town_fetch_note.is.null,town_fetch_note.not.in.(${[...SETTLED_TOWN_NOTES].join(",")})`)
      .order("queued_at", { ascending: true })
      .limit(QUEUE_SCAN);
    /* ⛔ HELD FOR THE ADMIN (2026-09-29, docs/abuse-cost-protection.md): a lead assigned to a SUSPENDED
       salesperson is not sent — Paul decides (reassign, remove, or reactivate). Nothing is written:
       it stays 'queued' and is listed on the API Usage page's Security section. ⛔ FAIL CLOSED: if who
       is suspended cannot be read, this tick sends nothing and the next tick asks again. */
    /* ⛔ DISABLED IS HELD TOO (multi-user, 2026-10-27): a lead assigned to — or queued by — a salesperson who has left (status
       'disabled') is held exactly like a suspended one, so it never goes out signed with a leaver's name. Paul moves their leads
       (Team → move all), then they send under the new owner. */
    const { data: suspendedRows, error: suspendedErr } = await service.from("team_members").select("user_id").or("suspended_at.not.is.null,status.eq.disabled");
    if (suspendedErr) return json({ ok: true, skipped: "team_read_failed", ...statusPayload });
    const suspendedIds = new Set(((suspendedRows ?? []) as Array<{ user_id: string }>).map((r) => r.user_id));
    /* ⛔ QA SAFETY (2026-10-04, src/lib/qaSafety.ts). A REAL business held by a test account is held
       exactly like a suspended salesperson's lead: never chosen, nothing written, it stays 'queued'.
       A QA fixture IS chosen and is simulated at the send below. FAIL CLOSED like the suspended read. */
    let qaEx: Awaited<ReturnType<typeof loadQaExclusions>>;
    try { qaEx = await loadQaExclusions(service); } catch { return json({ ok: true, skipped: "qa_guard_read_failed", ...statusPayload }); }
    const leadRows = (queuedRows ?? []).filter((l: { id: string; phone?: string | null; assigned_to_user_id?: string | null; queued_by_user_id?: string | null }) =>
      (!l.assigned_to_user_id || !suspendedIds.has(l.assigned_to_user_id))
      && (!l.queued_by_user_id || !suspendedIds.has(l.queued_by_user_id))
      && qaSendVerdict(qaEx, { leadId: l.id, phones: [l.phone], holderUserId: l.assigned_to_user_id ?? null }).kind !== "refuse");

    /* ══ WHICH OF THEM SENDS THIS TICK ═══════════════════════════════════════════════════════════
       🔴 THE BLOCK THIS REPLACES. A lead whose audit was not ready returned the entire tick, so a
       40-deep queue drained at one send per audit-completion instead of one per tick — six leads
       with finished audits sat behind one that was still running.

       ⛔ SKIPPING IS NOT DROPPING, and that distinction is the September fix this must not undo.
       A skipped lead is simply NOT CHOSEN this tick: nothing is written, its status stays 'queued',
       its queued_at is untouched, and it is examined again — first, because it is oldest — on the
       very next tick. The only path that changes a lead's status is the existing stale branch
       below, which is reached exactly as often as it was before.

       ⛔ AND SKIPPING CANNOT STARVE THE HEAD, because this is a per-tick fallback rather than a
       reordering. The oldest lead is re-examined at the top of EVERY tick and wins the moment its
       audit completes; it is never marked, deprioritised or remembered as skipped. Its worst case
       is unchanged: `decideOutreachAudit` stops returning wait/start once the audit passes
       OUTREACH_AUDIT_STALE_MS, and it is then dequeued with its reason — the same bound as before.
       ⚠️ WHICH IS WHY THE FALLBACK IS THE HEAD, NOT "nothing". If no candidate is sendable we
       deliberately proceed with the OLDEST lead so the existing branch can decide between waiting
       and dropping it. Returning early here instead would mean a permanently wedged head is never
       re-evaluated and never dequeued — starvation introduced by the fix for starvation. */
    /* ⛔ ROUND-ROBIN ACROSS CAMPAIGNS, THEN TAKE THE LOOK-AHEAD WINDOW FROM THE FAIR ORDER.
       The query above is FIFO, which meant the campaign queued first drained completely before the
       next one sent anything — measured 2026-09-14: the next twelve ticks all belonged to one of two
       queued campaigns, and the other (75 leads) would have waited ~44 minutes. At a 300-lead
       campaign that is ~11 hours, i.e. the whole window. Equal share: every campaign gets one slot
       per round whatever its size, so a small test campaign clears the same day.
       ⚠️ THE PACING, THE CAP, THE WINDOW AND EVERY GUARD ARE UNTOUCHED. This changes WHICH lead is
       chosen, never how many or how fast. Still one send per tick. */
    const scannedAll = (leadRows ?? []) as Array<Record<string, unknown> & { id: string; campaign_id?: string | null; queued_at?: string | null; queued_by_user_id?: string | null; assigned_to_user_id?: string | null; user_id?: string | null }>;
    /* ⛔ HELD, NOT DROPPED: a lead outside its own window is simply not chosen this tick (nothing is
       written) and is filtered out BEFORE the look-ahead slice, so a run of held leads at the head can never
       hide the sendable ones behind them. */
    const likelihoodOf = (r: Record<string, unknown>) => whatsAppLikelihood(toWhatsAppNumber(String(r.phone ?? ""), (r.country as string | null) ?? null), (r.website as string | null) ?? null);
    const inWindow = qaDrill ? scannedAll : scannedAll.filter(leadSendable);
    /* ⛔ 2026-11-23 (src/lib/whatsappLikelihood.ts): a newer-range mobile with no website failed 34–44% of the time. Held, not
       dropped (nothing written), unless the number is GREEN. */
    const scanned = qaDrill ? inWindow : inWindow.filter((r) => likelihoodSendable(likelihoodOf(r), numberGreen));
    const heldForLocalWindow = scannedAll.length - inWindow.length;
    if (heldForLocalWindow > 0) console.log(`[queue] ${heldForLocalWindow} queued lead(s) held: outside their own local send window`);
    if (inWindow.length > scanned.length) console.log(`[queue] ${inWindow.length - scanned.length} queued lead(s) ${HIGH_RISK_HELD_WORDS}`);
    /* ⛔ PER-SENDER ROUND-ROBIN (2026-11-16, _shared/queue-fairness.ts): senders take turns ACROSS ticks (least recently served
       first), campaigns take turns inside each sender. Still one send per tick; every cap, window and guard above is untouched. */
    const lastQueueSendBySender = qaDrill ? new Map<string, string>() : await lastQueueSendsBySender(service, dayStart);
    /* 2026-11-23: the likeliest to be on WhatsApp first (a stable sort, so the fair order holds inside each band). */
    /* ⛔ 2026-11-24: likeliest first INSIDE each sender's turn (fairQueueOrder's rankOf), never across senders: the old global
       sort put every one of Paul's leads with a website ahead of every one of Valentin's without, and his never went. */
    const candidates = (fairQueueOrder(scanned, lastQueueSendBySender, (r) => likelihoodRank(likelihoodOf(r))) as Array<Record<string, unknown>>)
      .slice(0, QUEUE_LOOKAHEAD);
    if (scanned.length > candidates.length || campaignsRepresented(scanned) > 1 || sendersRepresented(scanned) > 1) {
      console.log(`[queue] scanned ${scanned.length} queued lead(s) across ${sendersRepresented(scanned)} sender(s) and ${campaignsRepresented(scanned)} campaign(s); examining the fairest ${candidates.length}`);
    }
    const auditWaitingIds = new Set<string>();
    let lead: Record<string, unknown> | null = candidates[0] ?? null;
    let skippedForAudit = 0;
    if (candidates.length > 1) {
      /* ONE batched read for the whole look-ahead, not one per candidate. */
      const states = await readAuditStates(service, candidates.map((c) => String(c.id)));
      for (const c of candidates) {
        const vars = TEMPLATES[String(c.whatsapp_template ?? "")]?.vars;
        /* ⛔ AN OPENER NEVER WAITS FOR AN AUDIT (Paul, 2026-11-24): the first message goes whatever the audit's state. */
        if (isInitialOpener(c.whatsapp_template as string | null) || !templateNeedsAudit(vars)) { lead = c; break; }   // nothing to wait for
        /* ⚠️ THE TEST IS `completedAt` ALONE, NOT decideOutreachAudit. Its completed-audit branch
           returns start:false/wait:false unconditionally, so the answer would be identical — but it
           also reads search_keyword, category, search_location, address and website, none of which
           this query selects. Calling it here would judge a lead on fields that are `undefined`
           because of the SELECT rather than because of the data: the exact trap the prefill note in
           findable-onboarding records. The send path re-derives everything properly for whichever
           lead is chosen. */
        if (states.get(String(c.id))?.completedAt) { lead = c; break; }
        skippedForAudit++;
        auditWaitingIds.add(String(c.id));
      }
      if (skippedForAudit > 0) {
        console.log(`[queue] looked past ${skippedForAudit} lead(s) waiting on an audit; they stay queued and are re-examined next tick`);
      }
    }
    /* "empty_queue", "nothing left but archived leads" and "nothing left but unverifiable towns"
       are different facts, so they get different skip codes. Without this, pulling 17 leads out of
       the queue by archiving them would look identical to having genuinely finished the list. */
    /* The stuck alert: a due tick that passed every gate is the one moment "nothing explains it" is true. Never blocks the send. */
    if (mode === "tick" && !qaDrill && !force) {
      try {
        await alertStuckSenders(service, { all: scannedAll, sendable: scanned, lastSent: lastQueueSendBySender, auditWaiting: auditWaitingIds, gapMin: approxGapMin(toSendToday, pace.gapFloorMin) });
      } catch (e) { console.error("[queue] stuck check failed (non-blocking):", e instanceof Error ? e.message : String(e)); }
    }
    if (qaDrill && (!lead || String(lead.id) !== qaDrillLeadId)) {
      return json({ ok: true, skipped: "qa_drill_not_sendable", qa_drill_lead_id: qaDrillLeadId, ...statusPayload });
    }
    if (!lead) {
      /* ══ HOOK FOLLOW-UP LANE ══════════════════════════════════════════════════════════════════
         Openers have priority; the report follow-up drains only when the opener queue is empty this
         tick. It reaches here ONLY after the pause/window/cap/pacing gates above have passed, and it
         sends AT MOST ONE message and writes the shared pacing stamp — so it shares the global cap,
         window and rate exactly, and a queue of 300 drains over days, never in a burst.
         ⛔ SEPARATE from the opener send path on purpose: the opener's already_sent guard would
         refuse every one of these (they all got the report), and its status→initial_contact write
         would corrupt a report-sent lead. This lane re-messages deliberately and leaves the pipeline
         status untouched. Every per-lead guard is re-checked HERE (authoritative), not trusted from
         the client that queued it. */
      const { data: hookRows } = await service
        .from("outreach_leads")
        .select(`id, business_name, phone, email, country, contact_name, amount_paid, user_id, ${AU_ZONE_COLUMNS}`)
        .not("hook_followup_queued_at", "is", null)
        .eq("is_archived", false)
        .not("phone", "is", null)
        .or(`derived_town.not.is.null,town_fetch_note.is.null,town_fetch_note.not.in.(${[...SETTLED_TOWN_NOTES].join(",")})`)
        .order("hook_followup_queued_at", { ascending: true })
        .limit(QUEUE_LOOKAHEAD);
      // The oldest whose own window is open (with only UK numbers queued: exactly the old limit(1) row).
      const hookLead = ((hookRows ?? []) as Array<Record<string, any>>).find(leadSendable) ?? null;

      if (hookLead) {
        const clearMarker = () => service.from("outreach_leads")
          .update({ hook_followup_queued_at: null }).eq("id", hookLead.id);

        // Re-verify eligibility at send time — de-queue silently if it drifted (e.g. replied since).
        const elig = await hookFollowupEligible(service, {
          id: hookLead.id, phone: hookLead.phone, country: hookLead.country, amount_paid: hookLead.amount_paid,
        });
        if (!elig.eligible) {
          await clearMarker();
          return json({ ok: true, skipped: `hook_ineligible:${elig.reason}`, lane: "hook_followup", lead_id: hookLead.id, business: hookLead.business_name, ...statusPayload });
        }

        const to = toWhatsAppNumber(hookLead.phone as string, hookLead.country as string | null);
        if (!to) { await clearMarker(); return json({ ok: true, skipped: "hook_bad_number", lane: "hook_followup", lead_id: hookLead.id, business: hookLead.business_name, ...statusPayload }); }

        // Suppression: one no = suppressed everywhere. Fails closed (service client bypasses RLS).
        const hSupp = await checkSuppressed(service, { phone: `+${to}`, email: hookLead.email ?? null, leadId: hookLead.id });
        if (hSupp.suppressed) { await clearMarker(); return json({ ok: true, skipped: "hook_suppressed", lane: "hook_followup", lead_id: hookLead.id, business: hookLead.business_name, ...statusPayload }); }
        // ⛔ QA SAFETY (src/lib/qaSafety.ts): a fixture is simulated, a test-account-held real lead is refused.
        const hQa = await qaSendHold(service, { leadId: hookLead.id, to }, qaEx);
        if (hQa.kind === "refuse") { await clearMarker(); return json({ ok: true, skipped: `hook_qa_${hQa.reason}`, lane: "hook_followup", lead_id: hookLead.id, business: hookLead.business_name, ...statusPayload }); }
        const hLive = live && hQa.kind === "live";
        const hTestMode = testMode || hQa.kind === "simulate";

        // {{1}} = owner first name if we have it, else "there" (the template's allowed fallback);
        // {{2}} = business name. Resolved server-side, never trusted from the client.
        const first = firstNameFrom(hookLead.contact_name as string | null);
        const hLang = TEMPLATES["hook_followup"].lang;
        const hVars = TEMPLATES["hook_followup"].vars;

        let hMessageId: string | null = null;
        let hDelivery = "simulated";
        let hOutcome: "sent" | "no_whatsapp" | "temporary" = "sent";
        let hError: string | null = null;
        let hParts: SendErrorParts | null = null;
        let hBody = renderTemplateBody("hook_followup", (hookLead.business_name as string) ?? "", "", undefined, undefined, first);
        const hPayload = claimTemplatePayload("hook_followup", hLang, (hookLead.business_name as string) ?? "", "", { contactName: first });
        /* ⛔ Their 24 hours still open (2026-11-16, _shared/free-window.ts) → the same wording as a free message, recorded as hook_followup. */
        const hSwap = freeWindowSwap(hPayload, hBody, await lastInboundMsFor(service, to));
        const hMessageType: "template" | "text" | "video" = hSwap ? hSwap.messageType : "template";
        if (hSwap) hBody = hSwap.body;
        if (hLive) {
          const payload = hSwap ? hSwap.payload : hPayload;
          const r = await sendViaGraph(accessToken, phoneNumberId, to, payload);
          if (r.ok) { hMessageId = r.messageId; hDelivery = "sent"; hOutcome = "sent"; }
          else {
            hOutcome = classifyFailure(r.failCode) === "permanent" ? "no_whatsapp" : "temporary";
            hDelivery = hOutcome === "no_whatsapp" ? "no_whatsapp" : "failed_temporary";
            hError = r.error;
            hParts = r.errorParts ?? null;
            console.error(`[hook_followup] send failed (code ${r.failCode ?? "?"}, ${hOutcome}):`, hError);
          }
        } else {
          console.log(`WOULD SEND: hook_followup to ${to} for ${hookLead.business_name} (first="${first || "there"}")`);
        }

        const hNowIso = new Date().toISOString();
        // Audit row — an attempt was made, so it counts toward the shared daily cap.
        await service.from("whatsapp_sends").insert({
          lead_id: hookLead.id, user_id: null, template: "hook_followup", phone: to,
          business_name: hookLead.business_name, claim_url: "", test_mode: hTestMode,
          message_id: hMessageId, delivery_status: hDelivery, error: hError, ...errorColumns(hParts),
        });

        if (hOutcome === "sent") {
          // Clear the marker (out of the lane); DO NOT touch the pipeline status — this is a
          // follow-up to an existing conversation, not an opener.
          await clearMarker();
          /* The trigger's "[hook_followup]" row gets the real words (_shared/outbound-log.ts). Non-blocking. */
          const hLogErr = await logOutboundMessage(service, {
            direction: "outbound", user_id: (hookLead.user_id as string | null) ?? null, lead_id: hookLead.id,
            phone: to, body: hBody,
            message_type: hMessageType, template_name: "hook_followup", wa_message_id: hMessageId,
            status: hDelivery, test_mode: hTestMode,
            template_snapshot: createTemplateSnapshot({ templateName: "hook_followup", language: hLang, body: hBody, payload: hPayload }),
          });
          if (hLogErr) console.error(`[hook_followup] message-log write failed (non-blocking, ${hookLead.id}):`, hLogErr);
        } else if (hOutcome === "no_whatsapp") {
          // Permanent — never retry. Drop the marker.
          await clearMarker();
        } else if (isNoAutoRetryMarket(to)) {
          // ⛔ Malaysia / Singapore (2026-10-15): never retried automatically — handed back to a person.
          await clearMarker();
        }
        // temporary (UK): keep the marker so it retries on a future eligible tick.

        // Share the pacing clock, exactly like the opener lane.
        await service.from("whatsapp_outreach_state")
          .update({ next_send_at: nextPacingStamp(toSendToday, pace), updated_at: hNowIso }).eq("id", 1);

        return json({
          ok: true, sent: hOutcome === "sent", simulated: !hLive, outcome: hOutcome, lane: "hook_followup",
          lead_id: hookLead.id, business: hookLead.business_name, template: "hook_followup", to,
          message_id: hMessageId, delivery_status: hDelivery, error: hError,
          ...statusPayload, sentToday: sentToday + 1,
        });
      }

      /* ══ CONTACT FOLLOW-UP LANE ═══════════════════════════════════════════════════════════════
         The OPENER follow-up (never replied to initial_contact). Drains only after the opener queue
         AND the hook lane are empty this tick, so openers and report follow-ups both take priority.
         Same contract as the hook lane: at most one send, shares the global cap/window/pacing, and
         is SEPARATE from the opener path on purpose — the opener's already_sent guard would refuse
         every one of these (they all got the opener) and its status→initial_contact write would
         corrupt the pipeline. Leaves the pipeline status untouched; re-checks eligibility HERE. */
      const { data: contactRows } = await service
        .from("outreach_leads")
        .select(`id, business_name, phone, email, country, amount_paid, user_id, ${AU_ZONE_COLUMNS}`)
        .not("contact_followup_queued_at", "is", null)
        .eq("is_archived", false)
        .not("phone", "is", null)
        .or(`derived_town.not.is.null,town_fetch_note.is.null,town_fetch_note.not.in.(${[...SETTLED_TOWN_NOTES].join(",")})`)
        .order("contact_followup_queued_at", { ascending: true })
        .limit(QUEUE_LOOKAHEAD);
      const contactLead = ((contactRows ?? []) as Array<Record<string, any>>).find(leadSendable) ?? null;

      if (contactLead) {
        const clearMarker = () => service.from("outreach_leads")
          .update({ contact_followup_queued_at: null }).eq("id", contactLead.id);

        // Re-verify eligibility at send time — de-queue silently if it drifted (e.g. replied since).
        const elig = await contactFollowupEligible(service, {
          id: contactLead.id, phone: contactLead.phone, country: contactLead.country, amount_paid: contactLead.amount_paid,
        });
        if (!elig.eligible) {
          await clearMarker();
          return json({ ok: true, skipped: `contact_ineligible:${elig.reason}`, lane: "contact_followup", lead_id: contactLead.id, business: contactLead.business_name, ...statusPayload });
        }

        const to = toWhatsAppNumber(contactLead.phone as string, contactLead.country as string | null);
        if (!to) { await clearMarker(); return json({ ok: true, skipped: "contact_bad_number", lane: "contact_followup", lead_id: contactLead.id, business: contactLead.business_name, ...statusPayload }); }

        // Suppression: one no = suppressed everywhere. Fails closed (service client bypasses RLS).
        const cSupp = await checkSuppressed(service, { phone: `+${to}`, email: contactLead.email ?? null, leadId: contactLead.id });
        if (cSupp.suppressed) { await clearMarker(); return json({ ok: true, skipped: "contact_suppressed", lane: "contact_followup", lead_id: contactLead.id, business: contactLead.business_name, ...statusPayload }); }
        // ⛔ QA SAFETY (src/lib/qaSafety.ts): a fixture is simulated, a test-account-held real lead is refused.
        const cQa = await qaSendHold(service, { leadId: contactLead.id, to }, qaEx);
        if (cQa.kind === "refuse") { await clearMarker(); return json({ ok: true, skipped: `contact_qa_${cQa.reason}`, lane: "contact_followup", lead_id: contactLead.id, business: contactLead.business_name, ...statusPayload }); }
        const cLive = live && cQa.kind === "live";
        const cTestMode = testMode || cQa.kind === "simulate";

        // {{1}} = business name only (contact_followup has a single variable; it opens "Hi," with no
        // first-name greeting, so no owner name is resolved here).
        const cLang = TEMPLATES["contact_followup"].lang;

        let cMessageId: string | null = null;
        let cDelivery = "simulated";
        let cOutcome: "sent" | "no_whatsapp" | "temporary" = "sent";
        let cError: string | null = null;
        let cParts: SendErrorParts | null = null;
        const cBody = renderTemplateBody("contact_followup", (contactLead.business_name as string) ?? "", "");
        const cPayload = claimTemplatePayload("contact_followup", cLang, (contactLead.business_name as string) ?? "", "");
        if (cLive) {
          const payload = cPayload;
          const r = await sendViaGraph(accessToken, phoneNumberId, to, payload);
          if (r.ok) { cMessageId = r.messageId; cDelivery = "sent"; cOutcome = "sent"; }
          else {
            cOutcome = classifyFailure(r.failCode) === "permanent" ? "no_whatsapp" : "temporary";
            cDelivery = cOutcome === "no_whatsapp" ? "no_whatsapp" : "failed_temporary";
            cError = r.error;
            cParts = r.errorParts ?? null;
            console.error(`[contact_followup] send failed (code ${r.failCode ?? "?"}, ${cOutcome}):`, cError);
          }
        } else {
          console.log(`WOULD SEND: contact_followup to ${to} for ${contactLead.business_name}`);
        }

        const cNowIso = new Date().toISOString();
        // Audit row — an attempt was made, so it counts toward the shared daily cap.
        await service.from("whatsapp_sends").insert({
          lead_id: contactLead.id, user_id: null, template: "contact_followup", phone: to,
          business_name: contactLead.business_name, claim_url: "", test_mode: cTestMode,
          message_id: cMessageId, delivery_status: cDelivery, error: cError, ...errorColumns(cParts),
        });

        if (cOutcome === "sent") {
          // Clear the marker (out of the lane); DO NOT touch the pipeline status — this is a
          // follow-up to an existing conversation, not an opener.
          await clearMarker();
          /* The trigger's "[contact_followup]" row gets the real words (_shared/outbound-log.ts). Non-blocking. */
          const cLogErr = await logOutboundMessage(service, {
            direction: "outbound", user_id: (contactLead.user_id as string | null) ?? null, lead_id: contactLead.id,
            phone: to, body: cBody,
            message_type: "template", template_name: "contact_followup", wa_message_id: cMessageId,
            status: cDelivery, test_mode: cTestMode,
            template_snapshot: createTemplateSnapshot({ templateName: "contact_followup", language: cLang, body: cBody, payload: cPayload }),
          });
          if (cLogErr) console.error(`[contact_followup] message-log write failed (non-blocking, ${contactLead.id}):`, cLogErr);
        } else if (cOutcome === "no_whatsapp") {
          // Permanent — never retry. Drop the marker.
          await clearMarker();
        } else if (isNoAutoRetryMarket(to)) {
          // ⛔ Malaysia / Singapore (2026-10-15): never retried automatically — handed back to a person.
          await clearMarker();
        }
        // temporary (UK): keep the marker so it retries on a future eligible tick.

        // Share the pacing clock, exactly like the opener and hook lanes.
        await service.from("whatsapp_outreach_state")
          .update({ next_send_at: nextPacingStamp(toSendToday, pace), updated_at: cNowIso }).eq("id", 1);

        return json({
          ok: true, sent: cOutcome === "sent", simulated: !cLive, outcome: cOutcome, lane: "contact_followup",
          lead_id: contactLead.id, business: contactLead.business_name, template: "contact_followup", to,
          message_id: cMessageId, delivery_status: cDelivery, error: cError,
          ...statusPayload, sentToday: sentToday + 1,
        });
      }

      return json({
        ok: true,
        skipped: heldForLocalWindow > 0
          ? "outside_lead_window"
          : (archivedQueuedCount ?? 0) > 0
          ? "empty_queue_archived_skipped"
          : (unverifiedQueuedCount ?? 0) > 0
            ? "empty_queue_unverified_town_skipped"
            : "empty_queue",
        ...statusPayload,
      });
    }

    // Resolve the lead's claim link (the {{2}} variable). Also pull first_opened_at
    // (no extra round-trip) as durable proof-of-reach for the no_whatsapp guard below.
    const { data: site } = await service
      .from("generated_sites")
      .select("share_token, first_opened_at")
      .eq("lead_id", lead.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    const shareToken: string | null = site?.share_token ?? null;
    // Resolve the template FIRST so the claim-link requirement can be conditional. A url-less
    // opener (e.g. initial_contact, vars ["name"]) is sent BEFORE any site exists, so it must NOT
    // be gated on a share_token; only templates that actually use a url var need the link.
    /* STRICT template resolution — no substitution, ever. Same drop-out-of-the-queue shape as the
       no_claim_link and bad_number guards below, so an operator sees it in the same place: the lead
       leaves 'queued' (it must never block the single-lead-per-tick drip) and carries a delivery
       status naming the cause. Re-queue once the template is set or registered.
       An UNSET template is refused as well as an unrecognised one: defaulting an unset value is how
       a wrong message got sent in the first place, and no currently-queued lead relies on it. */
    const requestedTemplate = ((lead.whatsapp_template as string | null) ?? "").trim();
    if (!requestedTemplate) {
      await service.from("outreach_leads").update({
        status: "not_contacted", whatsapp_delivery_status: "no_template", contact_method: null,
      }).eq("id", lead.id);
      return json({
        ok: false,
        error: "no_template",
        reason: `${lead.business_name ?? "That lead"} has no WhatsApp template set, so there is nothing to send. Pick one on the lead and re-queue it.`,
        lead_id: lead.id,
        business: lead.business_name,
        ...statusPayload,
      }, 200);
    }
    /* ⛔ MANUAL ONLY (gone_cold, src/lib/goneCold.ts): the drip never sends it; the lead leaves the queue with the reason. */
    if (MANUAL_ONLY_TEMPLATES.has(requestedTemplate)) {
      await service.from("outreach_leads").update({
        status: statusBeforeQueue(lead.previous_status as string | null),
        whatsapp_delivery_status: "manual_only", contact_method: null, queued_at: null, previous_status: null,
      }).eq("id", lead.id);
      return json({ ok: true, skipped: "manual_only", reason: MANUAL_ONLY_REASON, lead_id: lead.id, business: lead.business_name, ...statusPayload });
    }
    if (!TEMPLATES[requestedTemplate]) {
      await service.from("outreach_leads").update({
        status: "not_contacted", whatsapp_delivery_status: "unknown_template", contact_method: null,
      }).eq("id", lead.id);
      return json({
        ok: false,
        error: "unknown_template",
        reason: `Template "${requestedTemplate}" is not registered in the queue's allowlist, so nothing was sent to ${lead.business_name ?? "that lead"}. Nothing else was sent in its place. Register it in process-whatsapp-queue's TEMPLATES (and _shared/whatsapp-send.ts) before re-queueing.`,
        lead_id: lead.id,
        business: lead.business_name,
        ...statusPayload,
      }, 200);
    }
    /* ⚠️ `let`, FOR ONE REASON ONLY: a template that names three competitors and cannot get three
       falls back to video_template (rivalHookDecision, applied after the audit resolves below).
       Nothing else reassigns these, and the fallback is one-way. */
    /* ⛔ THE COLD OPENER IS initial_contact (2026-11-02, src/lib/openerVariant.ts): a lead queued with the short opener gets the original. */
    /* 2026-11-24 (Paul): while Meta rates the number GREEN the short opener goes as stored (queueOpenerToSend). */
    let templateName = queueOpenerToSend(requestedTemplate, numberGreen);
    let lang = TEMPLATES[templateName].lang;
    let tvars = TEMPLATES[templateName].vars;
    /* Only templates whose url IS the claim link need a share_token. audit_reply also declares a
       "url" var, but its link is the lead's AUDIT REPORT, resolved below — gating it on a generated
       site would refuse a report pitch to any lead that never had a site built, which is most of
       them. onboarding_followup uses its own var and is never gated here. */
    const urlIsClaimLink = tvars.includes("url") && !tvars.includes("trade") && !tvars.includes("competitors");
    const needsUrl = urlIsClaimLink;
    if (needsUrl && !shareToken) {
      // A url template with no claim link → drop it out of the queue so it can't block, and
      // surface why. Operator can re-queue once the site exists. (Unchanged for name+url templates.)
      await service.from("outreach_leads").update({
        status: "not_contacted", whatsapp_delivery_status: "no_claim_link", contact_method: null,
      }).eq("id", lead.id);
      return json({ ok: true, skipped: "no_claim_link", lead_id: lead.id, business: lead.business_name, ...statusPayload });
    }

    // "" when there's no token — safe because templateBodyParams only fills the url param for
    // templates whose vars include "url" (url-less templates never reference it).
    const claimUrl = shareToken ? `${CLAIM_ORIGIN}/s/${shareToken}` : "";

    /* PER-LEAD VARIABLES for templates whose content is resolved rather than templated from the
       lead row. Same refuse-with-a-reason contract as the guards above: a template that cannot be
       filled correctly does not go out at all, and never goes out as something else.
       audit_reply and onboarding_followup are both reachable here now that they are registered, so
       both are resolved before the send rather than sent with empty parameters. */
    /* A template whose copy opens with the name cannot go out without one. Same drop-out-of-the-queue
       shape as the guards above, so it surfaces where the operator already looks. */
    if (TEMPLATES_NEEDING_REAL_NAME.has(templateName) && !((lead.business_name as string) ?? "").trim()) {
      await service.from("outreach_leads").update({
        status: "not_contacted", whatsapp_delivery_status: "no_business_name", contact_method: null,
      }).eq("id", lead.id);
      return json({
        ok: false, error: "no_business_name",
        reason: `Template "${templateName}" opens with the business name and this lead has none, so nothing was sent. Add the name on the lead and re-queue it.`,
        lead_id: lead.id, business: lead.business_name, ...statusPayload,
      }, 200);
    }

    /* ⛔ `auditUrl` AND `town` BELONG HERE TOO, AND LEAVING THEM OUT COST A REAL SEND. This type
       carried only trade/competitors/onboardingUrl, so when video_template (vars: name, trade,
       town, audit_url) came through this path, templateBodyParams found audit_url empty and threw
       "refusing to send a result with no link". Measured live 2026-09-02 13:08 on Nabars Locksmith:
       failed_temporary, nothing delivered.
       🔴 THIS IS THE THIRD SEND PATH AND IT WAS THE ONE THAT MATTERED. The payload build was made
       var-driven in the auto-reply lane and in send-whatsapp-message; THIS drip - the one that
       actually sends outreach - was missed, which is CLAUDE.md's recorded "three callers build it
       themselves" trap landing on a fourth thing. When a template's variables change, grep for
       EVERY builder of its payload and count them before believing you have them all.
       ⚠️ The guard did its job: it refused rather than sending a message with a missing link, and
       failed_temporary means the lead retries rather than being burned. */
    const templateExtra: { trade?: string; competitors?: string; rivals?: string[]; onboardingUrl?: string; town?: string; auditUrl?: string; siteFault?: string; siteFindings?: string; visibilityScore?: string; senderName?: string; goCode?: string } = {};
    /* The ordered deep-crawl finding kinds this campaign send's {{6}} carried, for
       whatsapp_messages.findings_shown. Null for every template that does not carry site findings. */
    let campaignFindingsShown: string[] | null = null;
    /* Set only when a rival-naming template was swapped for the fallback, so the tick's answer can
       say so. Silence would make a substitution indistinguishable from a normal send. */
    let rivalFallbackReason = "";
    // The url actually sent: the claim link by default, overridden by a resolver that owns it.
    let resolvedUrl = claimUrl;
    if (tvars.includes("onboarding_url")) {
      const ob = await resolveOnboardingFollowupVars(service, lead.id as string);
      if (!ob.ok) {
        await service.from("outreach_leads").update({
          status: "not_contacted", whatsapp_delivery_status: "followup_unavailable", contact_method: null,
        }).eq("id", lead.id);
        return json({
          ok: false, error: "followup_unavailable", reason: ob.reason,
          lead_id: lead.id, business: lead.business_name, ...statusPayload,
        }, 200);
      }
      templateExtra.onboardingUrl = ob.url;
    }
    /* ⛔ initial_with_link's tracking code (2026-11-22, src/lib/initialWithLink.ts). FAIL-CLOSED: no code (or not a LeadFinderOS-style
       campaign) → the lead leaves the queue with the reason, nothing is sent. */
    /* hook3 (2026-11-23): no Meta variable, but its free-text version carries this lead's tracked link (same fail-closed, LeadFinderOS-only rule). */
    if (tvars.includes("go_code") || templateName === HOOK3_TEMPLATE) {
      const gc = await goCodeFor(service, lead.id as string, templateName);
      if (!gc.ok) {
        await service.from("outreach_leads").update({
          status: "not_contacted", whatsapp_delivery_status: "go_link_unavailable", contact_method: null,
        }).eq("id", lead.id);
        return json({ ok: false, error: "go_link_unavailable", reason: gc.reason, lead_id: lead.id, business: lead.business_name, ...statusPayload }, 200);
      }
      templateExtra.goCode = gc.code;
    }
    /* ⛔ ai_visibility_report_offer (2026-10-14): a resolver refusal is FINAL for this template — "named in the answers",
       "no competitors", "no score" cannot improve without a new check — so the lead leaves the queue with the reason on
       it (report_offer_<reason>), never left to wait and never sent as something else. An audit still RUNNING waits as usual. */
    const reportLead = lead as Record<string, unknown>;
    const dequeueReportOffer = async (refusal: ReportOfferRefusal, detail?: string) => {
      await service.from("outreach_leads").update({
        status: statusBeforeQueue(reportLead.previous_status as string | null),
        whatsapp_delivery_status: "report_offer_" + refusal, contact_method: null, queued_at: null, previous_status: null,
      }).eq("id", reportLead.id);
      return json({
        ok: true, skipped: "report_offer_" + refusal,
        reason: (reportLead.business_name ?? "That lead") + " was not sent the report offer: " + REPORT_OFFER_REFUSAL_WORDS[refusal] + "." + (detail ? " " + detail : ""),
        lead_id: reportLead.id, business: reportLead.business_name, ...statusPayload,
      });
    };
    if (tvars.includes("sender_name")) {
      /* {{6}} is the QUEUING person's own name — never the owner's, the assignee's or a default. */
      templateExtra.senderName = await senderMessageName(service, lead.queued_by_user_id as string | null);
      if (!templateExtra.senderName) return await dequeueReportOffer("no_sender", "Nobody is recorded as queuing it — re-queue it yourself.");
    }
    if (buildsFromAudit(tvars)) {
      const ar = await resolveAuditReplyVars(service, lead.id as string, { templateName });
      if (!ar.ok && templateName === REPORT_OFFER_TEMPLATE) {
        const st0 = (await readAuditStates(service, [lead.id as string])).get(lead.id as string);
        // deno-lint-ignore no-explicit-any
        const d0 = st0 ? decideOutreachAudit(lead as any, st0) : null;
        const why = reportOfferReasonFromResolver(ar.reason);
        if (!(why === "no_audit" && d0 && (d0.start || d0.wait))) return await dequeueReportOffer(why);
      }
      if (!ar.ok) {
        /* 🔴 NO COMPLETED AUDIT. THIS USED TO DEQUEUE UNCONDITIONALLY, AND THAT WAS THE BUG.
           `status: "not_contacted"` is right for a lead that can NEVER be audited - a gated lead
           must not stall a one-send-per-tick drip - and wrong for one that simply has not been
           audited YET. Measured 2026-09-02: 16 leads sat queued on video_template with zero
           completed audits, and every one would have been silently un-queued, one per tick, having
           received nothing.
           The two cases are now told apart: an audit in flight (or startable) leaves the lead
           QUEUED and skips this tick; only a lead that genuinely cannot be served is dropped, with
           its reason. decideOutreachAudit owns that distinction and is unit-tested on it.
           ⚠️ The wait is BOUNDED (OUTREACH_AUDIT_STALE_MS) - a wedged audit falls through to the
           old dequeue rather than stalling the queue for everyone behind it. */
        const st = (await readAuditStates(service, [lead.id as string])).get(lead.id as string);
        // deno-lint-ignore no-explicit-any
        const decision = st ? decideOutreachAudit(lead as any, st) : ({ start: false, wait: false, reason: ar.reason } as const);
        if (decision.start || decision.wait) {
          return json({
            ok: true, skipped: "awaiting_audit",
            reason: `${lead.business_name ?? "That lead"} is queued for ${templateName} and its audit is not ready yet - it stays in the queue and sends as soon as the audit completes.`,
            lead_id: lead.id, business: lead.business_name, ...statusPayload, auditAhead,
          });
        }
        await service.from("outreach_leads").update({
          status: "not_contacted", whatsapp_delivery_status: "audit_reply_unavailable", contact_method: null,
        }).eq("id", lead.id);
        return json({
          ok: false, error: "audit_reply_unavailable",
          reason: `${ar.reason} (${decision.reason})`,
          lead_id: lead.id, business: lead.business_name, ...statusPayload, auditAhead,
        }, 200);
      }
      /* ⛔ THREE NAMES OR A DIFFERENT MESSAGE — decided HERE, before anything is built, because it
         changes which template is sent (src/lib/rivalHook.ts). An empty Meta parameter is a rejected
         send and a padded one is a claim we cannot show, so competitor_hook simply does not go to a
         lead whose audit cannot name three rivals; video_template does, and they hear from us today
         instead of waiting for someone to notice.
         ⚠️ EVERY DERIVED VALUE IS RE-READ FROM THE NEW TEMPLATE. Reassigning the name alone would
         leave `tvars` describing competitor_hook while the payload is built for video_template —
         six parameters for a four-variable template, which Meta answers with #132000 and which
         reads, from the outside, exactly like the fallback not working.
         ⚠️ THE ROW KEEPS ITS OPERATOR-CHOSEN TEMPLATE; only this SEND changes. The message log
         records what actually went out (templateName below), so the transcript stays true. */
      const rivalCall = rivalHookDecision(templateName, templateNeedsRivals(tvars), ar.rivals.length);
      /* ⛔ A CONTINUATION HOLDS RATHER THAN FALLING BACK (2026-09-16) — the same rule the FIRST-REPLY
         lane above already wrote down for itself, now a property of the TEMPLATE instead of a
         property of the lane. video_template is a cold opener, and this lane's seatbelt has already
         passed on the requested name, so substituting it would post a cold message into a live
         thread.
         ⚠️ DEQUEUED, NOT LEFT WAITING. The audit is COMPLETE at this point (resolveAuditReplyVars
         succeeded) — the rival count cannot improve without a new audit, so keeping the lead queued
         would stall a one-send-per-tick drip on a row that can never be served. Same shape as
         audit_reply_unavailable above: status back to not_contacted, the reason on the row, visible
         to the operator.
         ⚠️ NEAR-UNREACHABLE TODAY AND CORRECT ANYWAY: both rival-naming continuations are Inbox-only
         (neither carries an audit_url, so this queue does not select them). It is here so the rule
         cannot be true on one path and false on the other. */
      if (rivalCall.held) {
        console.warn(`[whatsapp] HELD ${lead.id} (${templateName}): ${rivalCall.reason}`);
        await service.from("outreach_leads").update({
          status: "not_contacted", whatsapp_delivery_status: "rivals_unavailable", contact_method: null,
        }).eq("id", lead.id);
        return json({
          ok: false, error: "rivals_unavailable", reason: rivalCall.reason,
          lead_id: lead.id, business: lead.business_name, ...statusPayload, auditAhead,
        }, 200);
      }
      if (rivalCall.fellBack) {
        console.warn(`[whatsapp] ${lead.id}: ${rivalCall.reason}`);
        templateName = rivalCall.template;
        lang = TEMPLATES[templateName].lang;
        tvars = TEMPLATES[templateName].vars;
        rivalFallbackReason = rivalCall.reason;
      }
      /* FROM THE TEMPLATE'S DECLARED VARS, matching the other two builders exactly - so a template
         that declares town/audit_url is filled, and one that does not is byte-identical to before. */
      templateExtra.trade = ar.trade;
      if (tvars.includes("competitors")) templateExtra.competitors = ar.competitors;
      if (templateNeedsRivals(tvars)) templateExtra.rivals = ar.rivals;
      if (tvars.includes("town")) templateExtra.town = ar.town;
      if (tvars.includes("audit_url")) templateExtra.auditUrl = ar.link;
      if (tvars.includes("site_fault")) templateExtra.siteFault = ar.siteFault ?? "";
      if (tvars.includes("site_findings")) templateExtra.siteFindings = ar.siteFindings ?? "";
      if (tvars.includes("site_findings")) campaignFindingsShown = ar.siteFindingsKinds ?? null;
      if (tvars.includes("visibility_score")) templateExtra.visibilityScore = formatVisibilityScore(ar.visibilityPct);
      if (templateName === REPORT_OFFER_TEMPLATE) {
        const refusal = reportOfferRefusal({ hasAudit: true, competitors: ar.competitors, score: templateExtra.visibilityScore ?? "", link: ar.link, namedInAnswers: false });
        if (refusal) return await dequeueReportOffer(refusal);
      }
      // Its "url" var is the AUDIT REPORT link, so it replaces the claim link for this send.
      // Sending the site claim link under audit_reply's copy ("we ran a full report … <link>")
      // would point the prospect at the wrong page entirely.
      resolvedUrl = ar.link;
    }
    const toNumber = toWhatsAppNumber(lead.phone as string, lead.country as string | null);
    if (!toNumber) {
      /* A number that will not normalise is a number WhatsApp cannot reach: No WhatsApp (or its pre-queue status if it had
         moved on), not "New" (2026-10-08, src/lib/coldWhatsAppEligibility.ts). */
      await service.from("outreach_leads").update({
        status: statusWhenWhatsAppUnavailable(statusBeforeQueue(lead.previous_status as string | null)),
        whatsapp_delivery_status: "bad_number", contact_method: null, queued_at: null, previous_status: null,
      }).eq("id", lead.id);
      return json({ ok: true, skipped: "bad_number", lead_id: lead.id, business: lead.business_name, ...statusPayload });
    }

    /* ⛔ COLD WHATSAPP IS UK-ONLY (2026-10-15, src/lib/ukColdDestination.ts). A cold template to any destination that is
       not a UK mobile is refused HERE, whatever the lead row says and however it reached the queue (the enqueue is a
       client UPDATE, so the SQL guard cannot be the only one). India is no longer an outreach market and Australian
       cold WhatsApp is off. The property is tested on the DIGITS WE WOULD SEND TO, never on the country column or an
       identifier. Same drop-out shape as bad_number so the drip never stalls; the delivery status says why. A
       continuation (a reply into an existing conversation) is a different path and never reaches this. */
    /* 2026-10-14: a real Malaysia / Singapore mobile (or a UK one) whose country's WhatsApp switch is OFF is not "No
       WhatsApp" — it is a mobile we are not messaging yet. It leaves the queue back to its pre-queue status, nothing else
       is written about the number. A MY / SG mobile whose country is ON passes; everything else keeps the old drop-out. */
    const coldMarket = mobileMarketOf(toNumber);
    /* ⛔ 2026-10-22: Malaysia / Singapore / Australia OFF → HELD here too, nothing written (the pick above already leaves these
       out; this is the last exit, e.g. a QA drill). It stays queued and sends when the country is switched back on. */
    if (heldCountryOff(countrySettings, coldMarket)) {
      return json({
        ok: true, skipped: "country_off_held",
        reason: `${lead.business_name ?? "That lead"} is waiting: its country's WhatsApp is switched off. It stays queued and sends when it is switched back on.`,
        lead_id: lead.id, business: lead.business_name, ...statusPayload,
      });
    }
    if (isColdOutreachTemplate(templateName) && coldMarket && !channelOn(countrySettings, coldMarket, "whatsapp")) {
      await service.from("outreach_leads").update({
        status: statusBeforeQueue(lead.previous_status as string | null),
        whatsapp_delivery_status: COUNTRY_OFF, contact_method: null, queued_at: null, previous_status: null,
      }).eq("id", lead.id);
      return json({
        ok: true, skipped: COUNTRY_OFF,
        reason: `${lead.business_name ?? "That lead"} has a mobile in ${MARKET_NAME[coldMarket]} and WhatsApp to ${MARKET_NAME[coldMarket]} is switched off, so nothing was sent.`,
        lead_id: lead.id, business: lead.business_name, ...statusPayload,
      });
    }
    if (isColdOutreachTemplate(templateName) && !isUkColdDestination(toNumber) && !(coldMarket && coldMarket !== "UK")) {
      /* Learned for certain that cold WhatsApp cannot reach this destination: No WhatsApp, not "New" (2026-10-08). */
      await service.from("outreach_leads").update({
        status: statusWhenWhatsAppUnavailable(statusBeforeQueue(lead.previous_status as string | null)),
        whatsapp_delivery_status: NOT_A_UK_MOBILE, contact_method: null, queued_at: null, previous_status: null,
      }).eq("id", lead.id);
      return json({
        ok: true, skipped: NOT_A_UK_MOBILE,
        /* 2026-10-22 (src/lib/phoneCountry.ts): what is actually wrong, never the stale "UK only". */
        reason: `${lead.business_name ?? "That lead"}: ${phoneProblemWords(lead.phone as string | null, lead.country as string | null) ?? "not a mobile we message."} Nothing was sent.`,
        lead_id: lead.id, business: lead.business_name, ...statusPayload,
      });
    }
    /* ⛔ ONE STRIKE, PER LEAD (2026-11-23): the backstop for the pass at the top of the tick. Unreadable = this tick sends nothing. */
    if (!qaDrill) {
      const out = await whatsappStruckOut(service, String(lead.id), toNumber);
      if (out === null) return json({ ok: true, skipped: "strike_check_failed", ...statusPayload });
      if (out) {
        await applyStrike(service, String(lead.id), "queued");
        return json({ ok: true, skipped: "no_whatsapp_struck_out", reason: `${lead.business_name ?? "That lead"}: ${STRUCK_OUT_WORDS}`,
          lead_id: lead.id, business: lead.business_name, ...statusPayload });
      }
    }
    /* ⛔ THE FOUR UK-WORDED TEMPLATES NEVER GO OUTSIDE THE UK (2026-10-14, reportOfferTemplate.ts): £ prices and UK figures
       in a message to Malaysia or Singapore. Dequeued with the reason on the lead. */
    const ukWorded = ukWordedTemplateRefusal(templateName, coldMarket);
    if (ukWorded) {
      await service.from("outreach_leads").update({
        status: statusBeforeQueue(lead.previous_status as string | null),
        whatsapp_delivery_status: "uk_template_wrong_country", contact_method: null, queued_at: null, previous_status: null,
      }).eq("id", lead.id);
      return json({ ok: true, skipped: "uk_template_wrong_country", reason: ukWorded, lead_id: lead.id, business: lead.business_name, ...statusPayload });
    }
    /* ⛔ AUSTRALIA IS PROSPECT-ONLY (2026-10-22, src/lib/prospectOnly.ts): now that the drip can reach +61, it asks the same rule
       send-whatsapp-message does — no template carrying a sign-up link or a £ price goes to an Australian number. */
    const prospectOnly = TEMPLATES[templateName]
      ? prospectOnlyTemplateRefusal({ name: templateName, vars: TEMPLATES[templateName].vars as readonly string[] }, toNumber, UK_WORDED_TEMPLATES)
      : null;
    if (prospectOnly) {
      await service.from("outreach_leads").update({
        status: statusBeforeQueue(lead.previous_status as string | null),
        whatsapp_delivery_status: "prospect_only_country", contact_method: null, queued_at: null, previous_status: null,
      }).eq("id", lead.id);
      return json({ ok: true, skipped: "prospect_only_country", reason: prospectOnly, lead_id: lead.id, business: lead.business_name, ...statusPayload });
    }
    /* ⛔ META'S LIVE STATUS FOR A TEMPLATE REGISTERED WHILE IN REVIEW (2026-10-14). Not approved / rejected / paused →
       nothing is sent, the lead leaves the queue with Meta's word on it (template_<status>), and nothing retries it. An
       unreadable status still tries (Meta decides; a refusal below is also final, never a loop). */
    if (META_STATUS_GATED.has(templateName)) {
      const avail = await templateAvailability(service, templateName);
      if (META_NOT_SENDABLE.has(avail.status)) {
        const token = "template_" + avail.status.toLowerCase();
        await service.from("outreach_leads").update({
          status: statusBeforeQueue(lead.previous_status as string | null),
          whatsapp_delivery_status: token, contact_method: null, queued_at: null, previous_status: null,
        }).eq("id", lead.id);
        return json({ ok: true, skipped: token, reason: "Meta says " + templateName + " is " + avail.status.toLowerCase().replace("_", " ") + " — nothing was sent and it will not retry.", lead_id: lead.id, business: lead.business_name, ...statusPayload });
      }
    }

    // Cross-channel suppression: "one no = suppressed everywhere". If this number opted
    // out (e.g. an SMS STOP recorded by twilio-inbound), NEVER message it on WhatsApp
    // either. contact_suppressions is keyed by canonical E.164 (+…); toNumber is digits.
    /* The SHARED check. This was the LAST inline copy of the rule — phone-only, and it swallowed a
       failed lookup as "not suppressed". Now matches on phone, email and lead id, and fails closed. */
    const mainSupp = await checkSuppressed(service, { phone: `+${toNumber}`, email: lead.email ?? null, leadId: lead.id });
    /* ⛔ A WRONG NUMBER IS NOT AN OPT-OUT (2026-09-29). It is refused like every suppression, but the
       lead goes back to where it was before it was queued — not to opted_out — because the admin can
       clear the mark, and an opted_out status would outlive it. */
    if (mainSupp.suppressed && mainSupp.wrongNumber) {
      const back = (lead.previous_status as string | null) && lead.previous_status !== "queued" ? (lead.previous_status as string) : "not_contacted";
      await service.from("outreach_leads").update({ status: back, whatsapp_delivery_status: "wrong_number" }).eq("id", lead.id);
      return json({ ok: true, skipped: "wrong_number", lead_id: lead.id, business: lead.business_name, ...statusPayload });
    }
    if (mainSupp.suppressed) {
      await service.from("outreach_leads").update({
        status: "opted_out", whatsapp_delivery_status: "suppressed", contact_method: null,
      }).eq("id", lead.id);
      return json({ ok: true, skipped: "suppressed", lead_id: lead.id, business: lead.business_name, ...statusPayload });
    }

    /* ⛔ video_how_it_works (2026-12-03, src/lib/videoHowItWorks.ts): Meta APPROVED now, a LeadFinderOS lead, outside their 24 hours, never
       twice. A refusal takes the lead out of the queue as it was, with the reason. Something that could not be READ (Meta, the history)
       says nothing about the lead: it goes to the back of the queue, so it never holds up the others, and is tried again. */
    if (templateName === VIDEO_HOW_IT_WORKS) {
      const vc = await videoCheck(service, { leadId: lead.id as string, to: toNumber, email: (lead.email as string | null) ?? null });
      if (vc.refusal) {
        await service.from("outreach_leads").update(vc.refusal.retry
          ? { queued_at: new Date().toISOString() }
          : { status: statusBeforeQueue(lead.previous_status as string | null), whatsapp_delivery_status: vc.refusal.code, contact_method: null, queued_at: null, previous_status: null },
        ).eq("id", lead.id).eq("status", "queued");
        return json({ ok: true, skipped: vc.refusal.code, reason: vc.refusal.reason, lead_id: lead.id, business: lead.business_name, ...statusPayload }, 200);
      }
      if (vc.language) lang = vc.language;
    }

    /* ⛔ THE PHONE-HISTORY SEATBELT — built 2026-08-18 after 25 duplicate openers went out
       (15–17 Aug). The add path created second lead rows for phones already in the CRM (its dedupe
       raced an in-memory cache), and every per-LEAD guard here correctly saw a fresh lead. This
       gate is per-PHONE, at the last exit: a cold opener NEVER goes to a number that already has a
       WhatsApp conversation — whatever lead row it arrives on. 11 of the 25 had already REPLIED.
       🔴 IT WAS `templateName === "initial_contact"` UNTIL 2026-09-02, AND THAT NAME IS WHY IT
            FAILED. When it was written, initial_contact was the only cold opener the queue could carry.
            The audit-first flow then began queueing `video_template`, and a guard keyed to a NAME
            rather than to a PROPERTY stopped applying to the traffic that had replaced it. Nothing was
            deleted or bypassed - 16 hook sends walked past it, 12 to numbers already in conversation,
            9 of those had replied and 4 were marked not_interested.
            `isColdOutreachTemplate` (src/lib/coldOutreach.ts) answers it as a property, treats an
            UNKNOWN template as COLD, and is the same predicate the enqueue filter and
            send-whatsapp-message read - so the three cannot drift apart again.
          - Continuations are exempt because guarding them would make them unsendable to their only
            audience (re_engage_49 exists FOR leads with history). That list lives in the leaf, not here.
       - .neq(status,'failed') mirrors pitchEverSent: a failed attempt is not a conversation, so a
         legitimate retry of THIS lead's own failed opener still passes.
       - Same drop-out-of-the-queue shape as every guard above (the drip must never stall), with
         its own delivery status so the row says WHY — counted in the status payload, never silent. */
    if (isColdOutreachTemplate(templateName)) {
      const { data: prior } = await service
        .from("whatsapp_messages")
        .select("id, lead_id")
        .eq("phone", toNumber)
        // A send that never left is not prior contact; a NULL status still blocks (sending path).
        .or("status.is.null,status.not.in.(failed,failed_temporary,simulated)")
        .limit(1);
      if (Array.isArray(prior) && prior.length > 0) {
        /* ⛔ NEVER DOWNGRADE, AND RECONCILE ONLY ON THIS LEAD'S OWN EVIDENCE (2026-10-08). This wrote "not_contacted"
           over whatever the lead was, so a Contacted lead re-queued by hand was dragged back to New. It now returns
           to its pre-queue status; and when the thread that blocked it is THIS lead's own (a real sent/received
           message), a lead still at the start is reconciled to Contacted. A thread on ANOTHER lead row sharing the
           phone (a duplicate listing) proves nothing about this row's status, so that one is left as it was. */
        const ownThread = (prior[0] as { lead_id?: string | null }).lead_id === lead.id;
        await service.from("outreach_leads").update({
          status: statusWithContactEvidence(statusBeforeQueue(lead.previous_status as string | null), ownThread),
          whatsapp_delivery_status: "phone_already_contacted", contact_method: null, queued_at: null, previous_status: null,
        }).eq("id", lead.id);
        return json({
          ok: true,
          skipped: "phone_already_contacted",
          reason: `${lead.business_name ?? "That lead"}'s number (+${toNumber}) already has a WhatsApp conversation${(prior[0] as { lead_id?: string | null }).lead_id && (prior[0] as { lead_id?: string | null }).lead_id !== lead.id ? " on another lead row" : ""}. A cold opener never goes to a number we have already messaged — this row is probably a duplicate of the lead that owns the thread.`,
          lead_id: lead.id, business: lead.business_name, ...statusPayload,
        }, 200);
      }
    }
    /* ⛔ A FOLLOW-UP THAT MUST NEVER BE A FIRST TOUCH (Paul, 2026-11-15; NEEDS_PRIOR_WHATSAPP): initial_question is a
       continuation, so the phone-history seatbelt above does not stop it — this does. A number with no WhatsApp message yet
       (sent or received; a failed send is not contact) never gets it from the drip. The lead leaves the queue as it was. */
    if (NEEDS_PRIOR_WHATSAPP.has(templateName)) {
      const { data: priorWa, error: priorWaErr } = await service.from("whatsapp_messages").select("id").eq("phone", toNumber)
        .or("status.is.null,status.not.in.(failed,failed_temporary,simulated)").limit(1);
      if (priorWaErr || !Array.isArray(priorWa) || priorWa.length === 0) {
        await service.from("outreach_leads").update({
          status: statusBeforeQueue(lead.previous_status as string | null),
          whatsapp_delivery_status: "follow_up_needs_contact", contact_method: null, queued_at: null, previous_status: null,
        }).eq("id", lead.id);
        return json({ ok: true, skipped: "follow_up_needs_contact", reason: priorWaErr ? "Could not check this number's WhatsApp history, so nothing was sent." : NEEDS_PRIOR_WHATSAPP_REASON,
          lead_id: lead.id, business: lead.business_name, ...statusPayload }, 200);
      }
    }
    /* ⛔ THE REAL-CONTACT GUARD AT SEND TIME (2026-10-05, opener consistency fix). A COLD template never goes to
       a lead who has had a genuine logged conversation (spoke to the owner, interested, call back, meeting booked,
       not interested, agency runs the site) — the ONE rule, SQL opener_contact_block, the same function
       sales_queue_opener uses for campaign launches. This is the server's enforcement for EVERY way a lead
       reaches the queue (the admin's Outreach bulk queue and per-lead toggle write status 'queued' directly).
       A no-answer / voicemail / Call tap / Interested star is not a conversation and never stops it.
       On a hit the lead leaves the queue exactly as it was before it was queued: its previous status, its
       campaign, no Next Action — only the delivery status says why. Continuations never reach this branch.
       ⛔ Fails closed on an unreadable answer: the lead stays queued untouched and nothing is sent this tick. */
    if (isColdOutreachTemplate(templateName)) {
      const { data: block, error: blockErr } = await service.rpc("opener_contact_block", { _lead_id: lead.id });
      if (blockErr) {
        console.error(`[process-whatsapp-queue] opener_contact_block failed for ${lead.id}: ${blockErr.message}`);
        return json({ ok: true, skipped: "contact_guard_unreadable", lead_id: lead.id, business: lead.business_name, ...statusPayload }, 200);
      }
      if (block === "contacted_by_phone" || block === "contacted_logged") {
        /* A LOGGED CONVERSATION IS GENUINE CONTACT (2026-10-08): a lead still at the start is reconciled to Contacted
           (the row pill already shows it; the stored status now agrees). Anything further along is never touched. */
        const back = statusWithContactEvidence(statusBeforeQueue(lead.previous_status as string | null), true);
        await service.from("outreach_leads").update({
          status: back, previous_status: null, queued_at: null, whatsapp_delivery_status: block, contact_method: null,
        }).eq("id", lead.id);
        return json({
          ok: true, skipped: block,
          reason: `${lead.business_name ?? "That lead"}: ${block === "contacted_by_phone" ? "Already contacted by phone" : "Already in conversation (a logged contact)"} — initial opener not queued.`,
          lead_id: lead.id, business: lead.business_name, ...statusPayload,
        }, 200);
      }
      /* ⛔ A NUMBER ALREADY TEXTED NEVER GETS A COLD WHATSAPP OPENER (2026-10-14) — the mirror of the text queue's
         'already_texted' rule, across every lead row and owner. The same SQL rule send-whatsapp-message asks
         (public.phone_already_texted). Fails closed: unreadable → the lead stays queued and nothing goes this tick.
         On a hit the lead leaves the queue as it was before it was queued; only the delivery status says why. */
      const { data: texted, error: textedErr } = await service.rpc("phone_already_texted", { _phone: toNumber });
      if (textedErr) {
        console.error(`[process-whatsapp-queue] phone_already_texted failed for ${lead.id}: ${textedErr.message}`);
        return json({ ok: true, skipped: "contact_guard_unreadable", lead_id: lead.id, business: lead.business_name, ...statusPayload }, 200);
      }
      if (texted === true) {
        await service.from("outreach_leads").update({
          status: statusBeforeQueue(lead.previous_status as string | null), previous_status: null, queued_at: null,
          whatsapp_delivery_status: "phone_already_texted", contact_method: null,
        }).eq("id", lead.id);
        return json({
          ok: true, skipped: "phone_already_texted",
          reason: `${lead.business_name ?? "That lead"}'s number has already been sent a text — a cold WhatsApp opener never follows a text.`,
          lead_id: lead.id, business: lead.business_name, ...statusPayload,
        }, 200);
      }
    }
    // Already-contacted guard: NEVER re-send to a lead that already got a SUCCESSFUL WhatsApp. A UI
    // re-queue (status forced back to 'queued') must not double-send — this is the AUTHORITATIVE server
    // chokepoint (no queue-insert path exists; enqueue is a client UPDATE). Blocks on a REAL prior send
    // only: whatsapp_ever_delivered, a lead-linked outbound whatsapp_messages 'sent', or a non-test
    // whatsapp_sends row. Simulated/test and failed-only history do NOT block (retry stays open). On a
    // hit: drop the lead from the queue, restore its post-send status, and skip. Best-effort reads
    // (maybeSingle never throws); a transient read error just falls through to the normal send path.
    let alreadySent = lead.whatsapp_ever_delivered === true;
    if (!alreadySent) {
      const { data: priorMsg } = await service
        .from("whatsapp_messages").select("id")
        .eq("lead_id", lead.id).eq("direction", "outbound").in("status", ["sent", "delivered", "read"]).limit(1).maybeSingle(); // delivered / read are real sends too
      alreadySent = !!priorMsg;
    }
    if (!alreadySent) {
      /* ⛔ A FAILED send is not a prior send (2026-10-01). This read matched ANY non-test row, so a lead whose
         only opener had FAILED (Meta 131026, not on WhatsApp) tripped the guard on re-queue and was restored
         to initial_contact — "Contacted" with no message ever delivered (2 leads, 2026-10-01). The comment
         above already said failed-only history must not block; now the read agrees. A NULL delivery_status
         still blocks (on a sending path, absent means do not). */
      const { data: priorSend } = await service
        .from("whatsapp_sends").select("id")
        .eq("lead_id", lead.id).eq("test_mode", false)
        .or("delivery_status.is.null,delivery_status.not.in.(failed,failed_temporary,simulated)")
        .limit(1).maybeSingle();
      alreadySent = !!priorSend;
    }
    /* ⛔ QUEUED FOLLOW-UPS (2026-11-16, Paul, v1-tps-templates-callable). The guard below was written for openers and
       dropped EVERY lead with a prior send — so a follow-up queued in bulk (audit reply, re-engage, a hook …) was always
       skipped, for admin and salespeople alike. A CONTINUATION (isColdOutreachTemplate false) now goes when:
         · this lead HAS been messaged on WhatsApp before (a follow-up is never a first touch — none = follow_up_needs_contact);
         · THIS template has never gone to this lead (template_already_sent; a failed / simulated attempt is not a send);
       Opt-outs / Do Not Contact (checked above), the pacing gap and the person's daily limit (sales_queue_opener) still apply,
       and an open 24-hour window sends it as free text (freeWindowSwap below). A COLD template keeps the guard exactly. */
    if (!isColdOutreachTemplate(templateName)) {
      const { data: sameTpl, error: sameErr } = await service.from("whatsapp_sends").select("id")
        .eq("lead_id", lead.id).eq("template", templateName).eq("test_mode", false)
        .or("delivery_status.is.null,delivery_status.not.in.(failed,failed_temporary,simulated)").limit(1);
      /* "Already messaged" = a real send to this lead, or they wrote to us (an inbound message on this lead). */
      let inConversation = alreadySent;
      if (!inConversation) {
        const { data: inbound } = await service.from("whatsapp_messages").select("id").eq("lead_id", lead.id).eq("direction", "inbound").limit(1);
        inConversation = Array.isArray(inbound) && inbound.length > 0;
      }
      const { data: sameMsg } = await service.from("whatsapp_messages").select("id").eq("lead_id", lead.id).eq("direction", "outbound")
        .eq("template_name", templateName).in("status", ["sent", "delivered", "read"]).eq("test_mode", false).limit(1);
      const sentBefore = (Array.isArray(sameTpl) && sameTpl.length > 0) || (Array.isArray(sameMsg) && sameMsg.length > 0);
      const skip = sameErr ? "contact_guard_unreadable" : !inConversation ? "follow_up_needs_contact" : sentBefore ? "template_already_sent" : null;
      if (skip === "contact_guard_unreadable") return json({ ok: true, skipped: skip, lead_id: lead.id, business: lead.business_name, ...statusPayload }, 200);
      if (skip) {
        await service.from("outreach_leads").update({
          status: statusBeforeQueue(lead.previous_status as string | null),
          whatsapp_delivery_status: skip, contact_method: null, queued_at: null, previous_status: null,
        }).eq("id", lead.id);
        return json({ ok: true, skipped: skip, reason: skip === "template_already_sent" ? `${lead.business_name ?? "That lead"} already got this message — a template never goes twice to the same lead.` : NEEDS_PRIOR_WHATSAPP_REASON,
          lead_id: lead.id, business: lead.business_name, ...statusPayload }, 200);
      }
    }
    if (alreadySent && isColdOutreachTemplate(templateName)) {
      const CONTACTED = ["initial_contact", "site_sent", "replied", "interested", "closed"];
      const restore = CONTACTED.includes(lead.previous_status ?? "") ? (lead.previous_status as string) : "initial_contact";
      await service.from("outreach_leads").update({
        status: restore, queued_at: null, whatsapp_delivery_status: "already_sent", contact_method: "whatsapp",
      }).eq("id", lead.id);
      console.log(`[process-whatsapp-queue] already_sent guard: lead ${lead.id} (${lead.business_name}) had a prior successful send — skipped, restored to ${restore}.`);
      return json({ ok: true, skipped: "already_sent", lead_id: lead.id, business: lead.business_name, ...statusPayload });
    }

    // Tier-1 offline line-type backstop: the enqueue UI already blocks non-mobiles,
    // but a number could have been queued before this shipped, or via a bypassed path.
    // Re-check here so we NEVER spend a send at a landline/VoIP — flag it for SMS and
    // pull it from the queue instead. Offline + free, no Meta call, no cap usage.
    const lineType = classifyLineType(lead.phone as string, lead.country as string | null);
    /* 2026-10-19: also the digit rule every template now shares (src/lib/whatsAppDestination.ts) — a UK / MY / SG number
       that is not a mobile there is a landline even when the phone library cannot type it. */
    const knownNonMobile = templateDestinationRefusal(toWhatsAppNumber(String(lead.phone ?? ""), (lead.country as string | null) ?? null)) === NOT_A_MOBILE;
    if (!lineType.whatsappEligible || knownNonMobile) {
      await service.from("outreach_leads").update({
        status: "no_whatsapp_needs_sms",
        whatsapp_delivery_status: "non_mobile",
        line_type: lineType.whatsappEligible ? "landline" : lineType.lineType,
        line_type_checked_at: new Date().toISOString(),
        contact_method: null,
      }).eq("id", lead.id);
      return json({ ok: true, skipped: "non_mobile", line_type: lineType.lineType, lead_id: lead.id, business: lead.business_name, ...statusPayload });
    }

    // --- Send (or simulate) ---
    // outcome drives lead routing: 'sent' (delivered to Meta), 'no_whatsapp'
    // (permanent — not a WhatsApp number), 'temporary' (retryable failure).
    let messageId: string | null = null;
    let outcome: "sent" | "no_whatsapp" | "temporary" = "sent"; // simulation = sent
    let deliveryStatus = "simulated";
    let failCode: number | undefined;
    let sendError: string | null = null;
    let sendParts: SendErrorParts | null = null;
    /* "an <trade>" inside their 24 hours (2026-11-16, _shared/free-window.ts tradeForFreeText). A cold opener has no window. */
    const mainLastInbound = isColdOutreachTemplate(templateName) ? null : await lastInboundMsFor(service, toNumber);
    const mainTrade = isColdOutreachTemplate(templateName) ? null : tradeForFreeText(tvars, templateExtra.trade, mainLastInbound);
    const campaignPayload = claimTemplatePayload(templateName, lang, lead.business_name as string, resolvedUrl, mainTrade?.freeTextOnly ? { ...templateExtra, freeTextOnly: true } : templateExtra);
    let campaignBody = renderTemplateBody(templateName, lead.business_name as string, resolvedUrl, mainTrade ? mainTrade.bodyTrade : templateExtra.trade, templateExtra.competitors, undefined, templateExtra.town, templateExtra.siteFault, templateExtra.siteFindings, templateExtra.visibilityScore, templateExtra.senderName);
    /* initial_with_link (2026-11-22b): the stored words are Meta's approved wording with this lead's real link (MIRRORS send-whatsapp-message). */
    if (templateExtra.goCode && templateName !== HOOK3_TEMPLATE) campaignBody = initialWithLinkBody(templateExtra.goCode);
    /* hook3 (2026-11-23): the template keeps Meta's plain-link words; only a free-text swap (window open) carries the tracked link. */
    const swapWords = templateExtra.goCode && templateName === HOOK3_TEMPLATE ? hook3Words(templateExtra.goCode) : campaignBody;
    const campaignSnapshot =createTemplateSnapshot({ templateName, language: lang, body: campaignBody, payload: campaignPayload });
    /* ⛔ A queued FOLLOW-UP inside their 24-hour window goes as free text (2026-11-16, _shared/free-window.ts — the same rule as
       every other door), still recorded as that template. A cold opener never has an open window, so it is never swapped. */
    if (mainTrade) campaignBody = mainTrade.fixWords(campaignBody);
    const campaignSwap = isColdOutreachTemplate(templateName) ? null : freeWindowSwap(campaignPayload, swapWords, mainLastInbound);
    if (campaignSwap) campaignBody = campaignSwap.body;
    /* Written for free text only and it would go as the paid template: not sent, nothing written; the next tick judges it again. */
    if (mainTrade?.freeTextOnly && !campaignSwap) {
      return json({ ok: true, skipped: "trade_needs_an_outside_window", lead_id: lead.id, business: lead.business_name, ...statusPayload });
    }

    /* ⛔ QA SAFETY: a fixture takes the test-mode branch for THIS send (simulated, test_mode true);
       a test-account-held real lead was already filtered out above and is re-checked here. */
    const qaVerdict = qaSendVerdict(qaEx, { leadId: lead.id as string, phones: [lead.phone as string | null, toNumber], holderUserId: (lead.assigned_to_user_id as string | null) ?? null });
    if (qaVerdict.kind === "refuse") return json({ ok: true, skipped: `qa_${qaVerdict.reason}`, lead_id: lead.id, business: lead.business_name, ...statusPayload });
    if (qaDrill && qaVerdict.kind !== "simulate") return json({ ok: false, skipped: "qa_drill_refused_not_a_qa_fixture", lead_id: lead.id, ...statusPayload });
    const sendLive = live && qaVerdict.kind === "live";
    const rowTestMode = testMode || qaVerdict.kind === "simulate";

    /* ⛔ THE SLOT, RIGHT BEFORE THE SEND (2026-11-02): one conditional write. Losing it (a person's cold send won) writes nothing
       about the lead: it is chosen again on a later tick. */
    if (sendLive && !qaDrill && !(await claimColdSlot(service))) {
      return json({ ok: true, skipped: "cold_gap", lead_id: lead.id, ...statusPayload });
    }
    /* The video goes once: one conditional write on the lead, right before Meta is called. Lost = it already went. */
    if (sendLive && templateName === VIDEO_HOW_IT_WORKS && !(await videoClaim(service, lead.id as string))) {
      await service.from("outreach_leads").update({
        status: statusBeforeQueue(lead.previous_status as string | null),
        whatsapp_delivery_status: "template_already_sent", contact_method: null, queued_at: null, previous_status: null,
      }).eq("id", lead.id).eq("status", "queued");
      return json({ ok: true, skipped: "template_already_sent", lead_id: lead.id, business: lead.business_name, ...statusPayload }, 200);
    }

    if (sendLive) {
      try {
        const res = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${phoneNumberId}/messages`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
          body: JSON.stringify({
            messaging_product: "whatsapp",
            to: toNumber,
            /* 🔴 THIS BUILT THE PAYLOAD INLINE, AND video_template NEVER ONCE REACHED A PHONE.
               templateBodyParams returns the BODY only. video_template is registered at Meta with a
               VIDEO header, so every attempt was rejected:
                 (#132012) "header component parameter should not be empty"
               Attempted 4 times, accepted 0 — over the entire life of the template. The operator's
               best-performing asset had never successfully sent, and `whatsapp_sends` rows are
               written whatever Meta answers, so the row count looked like traffic.
               ⛔ A HEADER IS A PROPERTY OF THE TEMPLATE, SO ONLY THE REGISTRY CAN KNOW IT.
               claimTemplatePayload reads WA_TEMPLATES and adds the header component when the entry
               declares one — its own comment already said "a template registered with a VIDEO
               header and sent with only a body is rejected". Every other send path in the product
               calls it; this one kept a private copy of the assembly, and a copy cannot learn about
               a field added after it was written.
               ⚠️ It supplies `type` AND `template`, so neither is spelled out here any more. */
            ...(campaignSwap ? campaignSwap.payload : campaignPayload),
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data?.messages?.[0]?.id) {
          messageId = data.messages[0].id;
          outcome = "sent";
          deliveryStatus = "sent";
        } else {
          failCode = typeof data?.error?.code === "number" ? data.error.code : undefined;
          sendError = maskSecrets(JSON.stringify(data?.error ?? data)).slice(0, 500);
          sendParts = metaErrorPartsFromResponse(data);
          if (!sendParts.title && !sendParts.details) sendParts.title = "HTTP " + res.status;
          outcome = classifyFailure(failCode) === "permanent" ? "no_whatsapp" : "temporary";
          deliveryStatus = outcome === "no_whatsapp" ? "no_whatsapp" : "failed_temporary";
          console.error(`[whatsapp] send failed (code ${failCode ?? "?"}, ${outcome}):`, sendError);
        }
      } catch (e) {
        // Network/throw → treat as temporary (retryable), never as not-on-WhatsApp.
        outcome = "temporary";
        deliveryStatus = "failed_temporary";
        sendError = maskSecrets((e as Error).message ?? "network error").slice(0, 300);
        sendParts = { code: null, title: "Could not reach Meta (network error)", details: sendError };
        console.error("[whatsapp] send threw (temporary):", sendError);
      }
    } else {
      console.log(`WOULD SEND: template ${templateName} to ${toNumber} for ${lead.business_name} (claim ${claimUrl})`);
    }

    if (sendLive && templateName === VIDEO_HOW_IT_WORKS && outcome !== "sent") await videoRelease(service, lead.id as string, sendParts);
    const nowIso = new Date().toISOString();
    const attempts = ((lead.whatsapp_attempts as number) ?? 0) + 1;

    // Audit row (an attempt was made → counts toward the daily cap).
    await service.from("whatsapp_sends").insert({
      lead_id: lead.id, user_id: null, template: templateName, phone: toNumber,
      business_name: lead.business_name, claim_url: claimUrl, test_mode: rowTestMode,
      message_id: messageId, delivery_status: deliveryStatus, error: sendError, ...errorColumns(sendParts),
    });

    /* The lead (the queue row) carries the last failure's raw Meta code + title too (2026-10-15). */
    const leadErrorCols = sendParts
      ? { whatsapp_error_code: sendParts.code, whatsapp_error_title: sendParts.title, whatsapp_error_at: nowIso }
      : {};

    /* What this failure says (null when it went): lead / message / temporary / danger / unexplained (src/lib/queuePauseRules.ts). */
    const sendKind = outcome === "sent" ? null : failureKind({ delivery_status: deliveryStatus, error_code: failCode ?? null });

    // Route the lead by outcome:
    if (outcome === "sent") {
      // Delivered to Meta (or simulated) → Contacted, out of the queue.
      await service.from("outreach_leads").update({
        /* A follow-up never moves a lead backwards (a Replied / Interested lead stays there); an opener → Contacted. */
        status: isColdOutreachTemplate(templateName) ? "initial_contact" : statusWithContactEvidence(statusBeforeQueue(lead.previous_status as string | null), true),
        whatsapp_sent_at: nowIso,
        whatsapp_template: templateName,
        whatsapp_message_id: messageId,
        whatsapp_delivery_status: deliveryStatus,
        whatsapp_attempts: attempts,
      }).eq("id", lead.id);

      // Log the outbound row in whatsapp_messages so this send shows in the Inbox
      // thread AND resolveOwner's most-recent-outbound match can attribute a future
      // reply to the exact lead (+ its campaign, derived via lead_id). Mirrors
      // send-whatsapp-message's shape. Campaign is NOT stored (no such column —
      // derived via lead_id). NON-BLOCKING: the WhatsApp message is already sent by
      // now; a failed log must never throw / retry / double-send — log and move on.
      /* ⛔ A META-ACCEPTED SEND MUST LEAVE AN OUTBOUND ROW (2026-10-08). This row is what puts the message in the Inbox
         and lets a reply find its lead. It stays NON-BLOCKING (the message is already out: never throw, retry the
         send, or double-send), but a failed insert used to be a console line nobody reads — a delivered message
         invisible in the Inbox. It now retries once, and if that fails too it leaves a client_error_reports row
         carrying the Meta message id, so the missing thread can be found and rebuilt. */
      const outboundRow = {
          direction: "outbound",
          user_id: (lead.user_id as string | null) ?? null, // the lead's owner (inbox ownership + reply attribution)
          lead_id: lead.id,
          phone: toNumber,                                   // the number actually messaged (E.164 digits)
          // town is the 6th positional arg (see renderTemplateBody) - without it the operator
          // transcript would read "in your area" while the prospect's message named their town.
          body: campaignBody,
          message_type: campaignSwap ? campaignSwap.messageType : "template",
          template_name: templateName,
          wa_message_id: messageId,                          // null on a simulated (TEST_MODE) send
          status: deliveryStatus,                            // 'sent' | 'simulated'
          test_mode: rowTestMode,
          template_snapshot: campaignSnapshot,
          ...(campaignFindingsShown?.length ? { findings_shown: campaignFindingsShown } : {}),
        };
      /* 🔴 2026-11-23 (_shared/outbound-log.ts): the whatsapp_sends trigger has ALREADY made this row with "[<template>]". The
         old loop saw it as "landed" and stopped, so the real words (initial_with_link's real link) never reached the Inbox.
         logOutboundMessage gives that row the real words + snapshot; a retry still never becomes a duplicate. */
      const logErr = await logOutboundMessage(service, outboundRow);
      if (logErr) {
        console.error(`[whatsapp] outbound message-log insert failed twice (non-blocking, ${lead.id}):`, logErr);
        try {
          await service.from("client_error_reports").insert({
            error_id: "queue_outbound_log_failed", message: logErr.slice(0, 500),
            context: { lead_id: lead.id, wa_message_id: messageId, template: templateName, phone_tail: toNumber.slice(-4), at: nowIso },
          });
        } catch { /* nothing left to do — the console line above is the last resort */ }
      }
    } else {
      // Failure (permanent no_whatsapp OR temporary retry). Shared routing so the
      // processor and the status webhook behave identically: 131026 → no_whatsapp
      // (dequeued); otherwise retry to the back of the queue up to the cap, then
      // 'whatsapp_failed'. Guard: a permanent failure on a lead with PROOF of prior
      // reach (ever delivered/read, site opened, or a current delivered/read status)
      // must NOT flip it to no_whatsapp — this is a spurious/follow-up failure. A
      // brand-new lead failing on its first send has none of these → still no_whatsapp.
      const hasPriorSuccess =
        lead.whatsapp_ever_delivered === true ||
        !!site?.first_opened_at ||
        ["delivered", "read"].includes((lead.whatsapp_delivery_status as string) ?? "");
      /* ⛔ META SAYS THE TEMPLATE ITSELF CANNOT BE USED (not approved / paused / disabled / wrong variables, 2026-10-14):
         retrying the same message changes nothing, so the lead leaves the queue with the reason and is never retried. */
      if (failCode !== undefined && (TEMPLATE_UNAVAILABLE_CODES.has(failCode) || failCode === 132000)) {
        await service.from("outreach_leads").update({
          status: statusBeforeQueue(lead.previous_status as string | null),
          whatsapp_delivery_status: failCode === 132000 ? "template_vars_mismatch" : "template_unavailable",
          whatsapp_attempts: attempts, contact_method: null, queued_at: null, previous_status: null,
          ...leadErrorCols,
        }).eq("id", lead.id);
        if (META_STATUS_GATED.has(templateName) || templateName === VIDEO_HOW_IT_WORKS) await templateAvailability(service, templateName, { force: true });
      } else if (sendKind === "danger") {
        /* ⛔ 2026-11-26 (src/lib/queuePauseRules.ts): a problem with OUR account (danger), says nothing about this lead. It goes back in the queue WITHOUT using one of its
           attempts and is sent once the queue is running again (the next tick pauses the queue). A temporary error (timeout, rate
           limit, Meta 5xx) keeps the usual retry below (max MAX_WHATSAPP_ATTEMPTS) plus the queue-wide backoff after the send. */
        await service.from("outreach_leads")
          .update({ status: "queued", queued_at: nowIso, whatsapp_delivery_status: "failed_temporary", ...leadErrorCols })
          .eq("id", lead.id);
      } else if (sendKind === "lead" && failCode !== undefined && failCode !== 131026) {
        /* ⛔ 2026-11-26: Meta named THIS person (blocked us, stopped marketing, per-person limit, not a reachable number): the lead
           is marked WhatsApp failed with Meta's reason and leaves the queue. Never retried, never counts towards a pause. */
        await service.from("outreach_leads").update({
          status: "whatsapp_failed", whatsapp_delivery_status: "failed", whatsapp_attempts: attempts, queued_at: null, ...leadErrorCols,
        }).eq("id", lead.id).eq("status", "queued");
      } else {
        await service.from("outreach_leads")
          .update({ ...leadFailurePatch(failCode, (lead.whatsapp_attempts as number) ?? 0, nowIso, hasPriorSuccess), ...leadErrorCols })
          .eq("id", lead.id);
        /* ⛔ MALAYSIA / SINGAPORE ARE NEVER RETRIED AUTOMATICALLY (2026-10-15): the database trigger
           trg_whatsapp_my_sg_no_auto_retry turns the re-queue above into 'whatsapp_failed' — handed back to a person.
           The same trigger catches the delivery-report webhook's re-queue, which this code does not run. */
      }
    }

    // Pace the next send after ANY real/simulated attempt (spread quota + jitter — see nextPacingStamp).
    // A QA drill never moves the real queue's clock.
    if (!qaDrill) {
      let nextAt = nextPacingStamp(toSendToday, pace);
      /* ⛔ 2026-11-26: a temporary error (timeout, rate limit, Meta 5xx) waits longer each time in a row: 5, 10, 20, 40, then 60
         minutes (temporaryBackoffMinutes). It never pauses the queue. Never fatal: unreadable = the normal pacing. */
      if (sendKind === "temporary") try {
        const { data: lastRows } = await service.from("whatsapp_sends").select("created_at, delivery_status, error_code")
          .is("user_id", null).eq("test_mode", false).order("created_at", { ascending: false }).limit(6);
        const wait = temporaryBackoffMinutes(temporaryInARow((lastRows ?? []) as Array<{ created_at: string; delivery_status: string | null; error_code: number | null }>));
        const backoffAt = new Date(Date.now() + wait * 60_000).toISOString();
        if (backoffAt > nextAt) nextAt = backoffAt;
        console.warn(`[queue] temporary send error: waiting ${wait} min before the next send`);
      } catch { /* normal pacing */ }
      await service.from("whatsapp_outreach_state")
        .update({ next_send_at: nextAt, updated_at: nowIso }).eq("id", 1);
    }

    return json({
      ok: true,
      sent: outcome === "sent",
      simulated: !sendLive,
      ...(qaDrill ? { qa_drill: true } : {}),
      ...(qaVerdict.kind === "simulate" ? { qa_simulated: qaVerdict.reason } : {}),
      outcome,
      lead_id: lead.id,
      business: lead.business_name,
      template: templateName,
      /* Present ONLY when a rival-naming template was swapped for the fallback. A substitution that
         reported itself identically to a normal send would be invisible in exactly the place
         somebody would look for it. */
      ...(rivalFallbackReason ? { requested_template: requestedTemplate, fell_back: rivalFallbackReason } : {}),
      to: toNumber,
      claim_url: claimUrl,
      message_id: messageId,
      delivery_status: deliveryStatus,
      fail_code: failCode,
      error: sendError,
      ...statusPayload,
      sentToday: sentToday + 1,
    });
  } catch (e) {
    console.error("process-whatsapp-queue error:", e);
    return json({ ok: false, error: "internal" }, 500);
  }
});
