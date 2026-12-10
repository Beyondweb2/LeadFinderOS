# Agreement v8: billing and the results email (2026-12-10)

Paul approved the v8 wording and the 5.4 claim window (up to 7 days after go-live) on 2026-12-10.

## What changed for NEW sign-ups (Complete and Essential)

- They sign **v8** (`agreementVersionForPlan`), on commercial terms **`csa_v8_delivery`**. The old staff plan still signs v5.
- The Stripe line description is the website guarantee (`guaranteeForPlan` → `NEW_SALE_GUARANTEE` = `FINDABLE_DELIVERY_GUARANTEE`, byte-locked to findable.live `GUARANTEE`).
- £99 at sign-up as before. The monthly subscription is still created on the 365-day hold at sign-up (option_b timing).
- **First monthly = Go-Live Date + 30 days** (`clientTimeline.paymentStartV8`). The Go-Live Date is `outreach_leads.site_first_live_at`, which the DB stamps once, the first time the build is recorded live, and never moves. The daily `cron-run` task `v7PaymentStarts` (`scheduleV7PaymentStarts`) now covers v8 too and moves Stripe's trial end to that date, read back from Stripe before it is recorded (`payment_start_basis = 'go_live'`).
- Not live yet → nothing is scheduled; Paul sees "website not live yet" on What needs you. If the guarantee ceases (5.8), the usual six-week fallback applies.
- The four-week results email and page make **no refund offer** to a v8 client and date the monthly from go-live (`ResultsCopyInput.deliveryGuarantee`).
- The Access Date email for v8 says the audits are for information and the monthly starts 30 days after go-live.
- Sales copy (call scripts, Quick Close, fact sheet, report offer line, sign-up summary, welcome pack) now says the v8 guarantee and timing.

## What did NOT change

- v7.1 and earlier signers (Rob included): their terms rows, guarantee words, refund windows, payment dates and results emails are exactly as before. Every v8 branch keys on `csa_v8_delivery` or `version === 'v8'`.

## Migration

`20270106090000_agreement_v8_website_guarantee.sql`, additive: accepts v8 signatures, `csa_v8_delivery` terms and the `go_live` payment-start basis. It also accepts `baseline`, which v7's scheduler already writes and the old check would have refused.

## Known gaps (not built)

- The **Domain Access Date** (5.2) and the 10-day deadline are not recorded in LeadFinder. Paul confirms them by email; a missed deadline refund is handled by hand.
- Commission payable days for v8 still use the 14-day default after the results (`commission_payable_days`). The Payment Start Date (approval day) is go-live + 30.
