-- AGREEMENT v8: THE WEBSITE GUARANTEE (Paul, 2026-12-10; docs/agreement-v8.md, src/lib/clientAgreement.ts V8, src/lib/clientTimeline.ts).
-- New Complete and Essential sign-ups are signed on v8. v8 sells exactly v7.1's plans; its commercial terms are csa_v8_delivery: the
-- first monthly is 30 days after the Go-Live Date (outreach_leads.site_first_live_at), recorded with payment_start_basis 'go_live'.
-- v7.1 and earlier signatures and terms rows are untouched and keep their own rules.
-- Additive only: each check is widened to accept the new values. No row is updated or deleted.
-- payment_start_basis also gains 'baseline', which v7's scheduler (clientTimeline.paymentStartV7) already writes and the old
-- check ('results', 'fallback') would have refused.
-- Rollback (only while no v8 row exists): re-add the three checks as in 20261205090000 / 20261130140000 / 20261010090000.

set local lock_timeout = '5s';

-- 1. A v8 signature is agreement-first exactly like v7.1, and must name one of the plans it sells.
alter table public.client_agreement_acceptances drop constraint if exists agreement_first_acceptance_is_complete;
alter table public.client_agreement_acceptances add constraint agreement_first_acceptance_is_complete check (
  (agreement_version <> all (array['v3', 'v4', 'v5', 'v6', 'v7', 'v7.1', 'v8']))
  or (
    method = 'agree_page' and onboarding_id is not null and authority_confirmed is true and commercial_terms is not null
    and (agreement_version not in ('v5', 'v6', 'v7', 'v7.1', 'v8') or free_to_leave_provider is true)
    and (agreement_version <> 'v6' or payment_plan in ('full', 'six', 'twelve'))
    and (agreement_version <> 'v7' or payment_plan in ('complete', 'full', 'six', 'twelve'))
    and (agreement_version <> 'v7.1' or payment_plan in ('complete', 'complete_upfront', 'full', 'six', 'twelve'))
    and (agreement_version <> 'v8' or payment_plan in ('complete', 'complete_upfront', 'full', 'six', 'twelve'))
  )
);

-- 2. The terms a v8 sale is stamped with.
alter table public.client_service_terms drop constraint if exists client_service_terms_commercial_terms_check;
alter table public.client_service_terms add constraint client_service_terms_commercial_terms_check
  check (commercial_terms in ('csa_v3_option_b', 'csa_v4_option_b', 'csa_v5_option_b', 'csa_v6_option_b', 'csa_v7_two_plans', 'csa_v8_delivery'));

-- 3. Why the Payment Start Date is what it is.
alter table public.client_service_terms drop constraint if exists client_service_terms_payment_start_basis_check;
alter table public.client_service_terms add constraint client_service_terms_payment_start_basis_check
  check (payment_start_basis in ('results', 'fallback', 'baseline', 'go_live'));
