# Email bounce guard — 2026-12-05

## What was sending the bounces
Paul reported contact@bizllionaire.com (4 Dec, Resend id 01a2412a-…, "account does not exist").

- Hard bounces recorded by `resend-webhook` in the last 14 days (`client_error_reports` `email_bounced`): **2**
  - 2026-12-04 13:07 contact@bizllionaire.com
  - 2026-11-30 14:09 mumuhammadzaid09595@gmail.com
- Neither address exists anywhere in V1's database (every public and auth table searched), no V1 table changed in the
  40 seconds around the 4 Dec send (the time comes from the UUIDv7 Resend id: 13:07:04 UTC), and the webhook found no
  V1 send carrying the id. V1 code cannot email an address it holds nowhere.
- V1 and V2 share ONE Resend account, so V1's webhook receives V2's events too: the same log holds 22 bounces to
  `owner@staging-a.test` (13 Nov, a V2 staging fixture). The two addresses look like agency sign-ups. **Most likely
  sender: V2's sign-up / welcome emails** (from mail.leadfinderos.com). Not proven: reading V2's database was refused in
  this session, and the webhook kept no From/Subject until now.
- V1's own bounces since the webhook began (10 Nov): info@oefonline.co.uk (17 Nov, Send more info, website-scraped
  address) and paul@move37.fun (10 Nov, the QA sink). paul+testing@findable.com (21 Nov) is a test address.

## What changed
- `resend-webhook` keeps the event's From and Subject and labels the sender (`src/lib/emailSenderLabel.ts`: V1 feature,
  V2, waitlist). Every bounce row and alert email now says what sent it.
- `email_bounce_list` (migration 20270102090000): every hard-bounced address, any sender. Service role only. Backfilled
  from the webhook's past hard bounces (internal and `.test` addresses left out).
- `_shared/email-sendable.ts` `checkEmailSendable`: shape + obvious typo (`src/lib/emailAddressCheck.ts`), the bounce list
  (fails closed), and an MX lookup over DNS-over-HTTPS (only a definite no-domain / no-MX / null-MX refuses; a failed
  lookup lets the send go). `leadHasChat`: an inbound WhatsApp or text from the lead.
- Send more info (email): refused when the lead is in a WhatsApp/text chat, when the address was scraped
  (`email_method` website_scrape / apify), or when `checkEmailSendable` refuses. Texts unchanged.
- Free check: `shouldAutoAudit` fires no new audit for a lead in a chat that already has an audit; the result email is
  skipped for a lead in a chat or an address that fails the check, and Paul is emailed the report link to send in the
  chat (the free-check WhatsApp still goes when they gave a phone).
- Not changed (Paul: preserve): client, payment, agreement, welcome-pack and four-week-results emails.

## Would it have stopped the two bounces?
No — they were not V1 sends. The V2 sign-up email needs the same check in the V2 repo (follow-up).
Against V1's own history it would have stopped info@oefonline.co.uk (scraped address).
