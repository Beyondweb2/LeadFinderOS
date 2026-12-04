# WhatsApp queue: the daily limit is the country's own setting (2026-12-04, `fix/uk-daily-cap`)

## What was wrong

Queue screen: "Daily limit 200 · this hour 12 of 30" with the UK's "WhatsApp a day" set to 400 (`outreach_country_settings`, read
back as 400). Both numbers were code constants in `src/lib/whatsappQualityCap.ts`, not a Meta warm-up limit:

- **200** = `NUMBER_DAILY_COLD_CAP` (23 Nov). The cold guard took the smaller of it and the country's setting, so no setting above
  200 could ever count. At the time the UK was also stored at 200, so nobody saw the clash.
- **30 an hour** = `COLD_HOURLY_MAX` (30 Nov), the burst limit that goes with the 2-minute queue gap. Kept.

Meta that morning: GREEN, TIER_2K (2,000 new people in 24 hours), CONNECTED, AVAILABLE.

## What changed

1. `NUMBER_DAILY_COLD_CAP` is gone. The number's cap = the caps of the countries switched on, added up (`countryCapsOnTotal`), never
   above Meta's tier. Each country still stops at its own cap; one country's sends do not use another's.
2. A country abroad that is resting (24-hour cool-down, Australia now) adds nothing to what the queue can send today
   (`restingAbroad`), so a used-up UK is not shown as still open.
3. The queue screen shows the open tab's country limit and count. The hour count is the whole number's. Under the safety net it shows
   the number's 60.
4. Unreadable settings = the UK default 150, never unlimited.

Unchanged: 30 an hour, queue gap at least 2 minutes (the 1–2 minute gap between any two cold sends too), Meta's rolling 24-hour tier
check, the 60 safety net, the tripwire, the probe, send order and turns, 07:00–21:30 London, country switches, Australia's rest.

## What 400 means in practice

30 an hour from 07:00 to 21:30 is at most about 435 a day. A full queue of 400 at 07:00 simulates to 398–400 sent by 21:30. A setting
above about 435 will not be reached unless the hourly limit changes.

## Deploy

process-whatsapp-queue, send-whatsapp-message, inbox-scheduled-send (cold guard), whatsapp-number-health (email words), then the SPA.
`whatsapp-status` NOT deployed (held). No SQL.
