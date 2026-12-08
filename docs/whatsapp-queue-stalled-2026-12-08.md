# WhatsApp queue "Not moving since 09:33" — 8 Dec 2026

## What Paul saw
4 UK leads queued (initial_contact_short), queue live, 1 sent today, "Next send 11:31", red banner
"Not moving since 09:33: the queue has not picked these up".

## What it was not
- Cron: `whatsapp-queue-run` ran every minute, all "succeeded".
- This morning's release (security_finding_reengage template, site-risk cron): not involved.
- Pause, caps, quality (GREEN, TIER_2K), cold gap (ended 08:54): all clear.

## Cause
`whatsapp_outreach_state.next_send_at` is written only right after a send, from the queue as it was then. At 08:53 the one lead
left was sent and nothing else was queued, so the even pace (`src/lib/whatsappPace.ts`) spread the rest of the 8-hour day over
one message: a ~2h38m gap (the 3-hour ceiling, jittered) → next send 11:31. Paul queued 4 more at 09:33; the stamp never shrank,
so the queue sat on its pacing gate ("not_due") for two hours. Latent since the even pace (30 Nov); it bites whenever the queue
runs dry and is refilled the same day.

## Fix
`effectiveNextSendMs` (whatsappPace.ts): each tick caps the stored stamp at the last send + the even-pace gap for the queue as
it is now (no jitter; admin floor and the 2-minute minimum hold). Earlier only, never later. "Last send" = the later of the newest
counted cold send and the state row's `updated_at` (every stamp write sets it). Pacing rules, limits and the stamp written after a
send are unchanged. Test: `scripts/queue-stamp-regrow.test.ts`.
