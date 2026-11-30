# WhatsApp queue: 200 in an 8-hour day, plus Outreach / Australia fixes (2026-11-30, `fix/queue-pacing-200-a-day`)

Builds on `docs/whatsapp-queue-200-spread.md` and `docs/queue-pause-rules-2026-11-26.md`.

## Why it was slow (measured read-only, 30 Nov 07:30 London)

- The pace spread the number's whole allowance (200) over the whole London window (07:00–21:30, 870 min): ~4.4 min base,
  jittered 0.55–1.65×, floor 3 min, 20 an hour, and each gap slipped to the next one-minute tick (the stamp was written seconds
  after the tick). Today's first half hour: 6 sends, median gap 7 min. 22–29 Nov: 26–132 queue sends a day.
- Reading that morning: GREEN, TIER_2K, CONNECTED, can_send AVAILABLE; not paused; 184 queued.

## What changed

1. **Even pace** (`src/lib/whatsappPace.ts`: `evenPaceGapMin`, `spreadMinutes`, `pacingStampMs`, `sendsLeftToday`): spreads what
   will really go today (queue depth: queued − unverifiable towns + both follow-up lanes, never above the allowance left) up to a
   FIXED point 8 h after the window opens (07:00 → 15:00); after that, the rest of the window. A rolling "next 8 hours" was tried
   in the simulation and never finished (it slows as it goes). Never under 2 min (or the admin floor), ±15% stretch, then a random
   whole-minute rounding whose average is the target (a mix of 2s and 3s). The stamp takes 40 s off so the due tick is never missed.
   Simulated: 200 from 07:00 all go by 15:00, worst hour 27.
2. **Hour cap 20 → 30, gap floor 3 → 2** (`whatsappQualityCap.ts`; the cold guard, so it also reaches send-whatsapp-message and
   inbox-scheduled-send).
3. **Meta's tier, read not guessed**: the cap is `min(200, tierLimit(stored tier))`, and `tierRoomLeft` checks Meta's ROLLING 24 h
   (cold sends in the last 24 h vs the tier). Over it → held as `quality_cap` until room frees; the rest stay queued for later. Tier
   below TIER_2K or no fresh reading → the 60 safety net (unchanged).
4. **Auto-pause** (`queuePauseRules.ts`): every quality drop to YELLOW/RED pauses (the 24 h "held first" rule is gone) and emails
   (one per problem per London day). Resumes by itself after ≥60 min only on a GREEN reading taken after the pause (`rating` in
   `autoResumeVerdict`); one auto-resume a day, as before. New failure spike: 12 of the last 20 settled queue sends unexplained
   failures → pause (kind `refused`, resumes after 120 min on a clean reading). A danger code (block / spam limit / billing /
   token) still pauses on one.
5. Unchanged: London window 07:00–21:30, each lead's own zone (Australia per state), A/B template split, queue order, fairness.

## Outreach / Australia (same branch, Paul's add-on)

- **"Error updating lead · TypeError: Failed to fetch"**: at 07:35 London ~1,400 UK landlines in one Queue-for-WhatsApp selection
  were marked "needs SMS" with one PATCH each, all fired at once. The DB answered every one that arrived (<100 ms,
  pg_stat_statements); the browser could not hold the rest open. Old code (Oct), not this session's deploy. Fix:
  `src/lib/runLimited.ts`, 6 at a time, for the queue, follow-up queue and Set product; a lead already marked the same way is
  not written again (a retry no longer re-fires them all). The landline marks themselves were correct.
- **"sydney" in City, postcode, area** (`src/lib/locationFilter.ts`): searches address, country, search location, derived town;
  an Australian state (nsw, Queensland…) matches leads in that state; an Australian city that is not a UK place (Sydney,
  Melbourne, Brisbane…) matches Australian leads only. Perth and Newcastle stay plain text (UK places too). "victoria" = the
  state or the text.
- **The 48 AU web-dev mobiles**: none is "Needs state". Every one has its state in its own address (NSW 15, VIC 11, QLD 18, WA 4);
  nothing was written. They did not send because the queue was UK-only (`QUEUE_MARKETS`, 23 Nov) and Australia's WhatsApp
  switch is off (since 28 Oct). The queue now includes Australia **only while its switch is on**; the switch is Paul's (never set
  from code). Australia's own cap is stored at 150; the probe (3 sends, wait for reports, 24 h rest on failure) still applies.
- **Prospect-only lift** (`src/lib/prospectOnlyLift.ts prospectOnlyLiftedFor`): campaigns with `report_style = 'leadfinderos'` (only
  "Web devs/agencies · WhatsApp" on 30 Nov). No migration. Replies (AI drafts `prospectOnlyPlan`, bulk send `bulkDraftRule`) may
  say sign up / join and carry the leadfinderos.com link; a price, £/$ amount, guarantee, refund, checkout or findable.live link
  still never. Not lifted anywhere: Quick Close, findable-checkout, the report, link templates, Findable £ templates. The
  `webdev_town_ready` close (no variables, no £) was never blocked.

## Deploy

process-whatsapp-queue, send-whatsapp-message, inbox-scheduled-send (cold guard), whatsapp-number-health (pause rules),
ai-reply-drafts (lift). `whatsapp-status` NOT deployed (held).
