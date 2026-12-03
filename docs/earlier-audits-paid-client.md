# Audits run before they paid, on the paid-client page (2026-12-03)

**The report.** London Domestic Maintenance paid on 2 Dec 2026. Their page said "No hook audit on file" and had no approved baseline, though about 700 answers were already stored for them.

**Why.** No id was wrong: every audit was on the same lead (`ai_audits.lead_id`). The page read two kinds only: the 3-question hook (`audit` / `free_check` / no purpose) and the paid baseline (`outreach_leads.baseline_audit_id`, purpose `baseline`). Theirs were `discovery` (wide check) and `targeted` (20 picked from a Discovery), so every reader skipped them. Two more faults were found on the way:
- The auto-start backstop (`ensureBaselinesForPaidOnboardings`) read the five OLDEST paid rows whatever their state, so no newer client was ever reached. It now reads only `approved` / `starting`.
- `onboarding_responses.audit_id` (the report they signed up from) was shown and health-checked as "the baseline". Only `lead.baseline_audit_id` is a baseline.

**Now.** Rules in `src/lib/earlierAudits.ts`, data from `lead_audit_history(lead)` (migration `20270101090000`).
- "What we found" lists every check asked before they paid, one line per real measurement (re-scored copies collapse into it). "No hook audit on file" only when there is nothing.
- **A full baseline measured before payment counts, with no re-run.** Full = exactly 20 questions × 3 finished runs, every one answered by ChatGPT AND Gemini, asked before the payment time and at most 90 days ago. Decided by counting stored answers, never by a label.
- `linkPresaleBaselines` (queue tick, every 10 minutes) approves it by itself once the client's setup answers are in. ⛔ Not when a question is about work they said to leave out, or names the business: the page shows those questions and Paul either keeps the set with a written reason or prepares another.
- ⛔ **It becomes day 0 only through the normal start**, after the Access Date is confirmed. `adopt_presale_baseline` copies the answers into one new `baseline` audit and the normal freeze finishes it. Never point `baseline_audit_id` straight at the old audit: on v7 terms day 0 drives the refund window, the day-28 re-measure and the first monthly Stripe payment, so all three would start in the past.
- A refused adoption releases the claim and is reported. It never falls through to a paid run.
- Agreement v7.1 clause 5.2 says the baseline is run "on or shortly after the Access Date". Re-used answers are older than that; "Ask the same 20 again instead" on the panel runs them fresh at the Access Date.

Code: `_shared/earlier-audits.ts`, `_shared/presale-baseline.ts`, `startPaidBaseline` in `_shared/audit-baseline.ts`, `paid-baseline` actions `use_presale` / `measure_fresh`, `PresaleBaselinePanel`. Tests: `scripts/earlier-audits.test.ts`.

**Other paid clients, read only, 3 Dec 2026.** Nobody else lost a full baseline. BS4 Electrical and MCLocksmiths each had a wide Discovery that was hidden and now shows.
