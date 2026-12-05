-- ⛔ THE BOUNCE LIST (2026-12-05, Paul): every address that ever HARD-bounced, on any send (V1 or V2 — they share one
-- Resend account, so resend-webhook sees both). Prospect email (send-more-info, the free-check result) never goes to an
-- address on it (_shared/email-sendable.ts). Written only by resend-webhook through email_bounce_list_record().
-- Service role only: RLS on with no policy, and anon/authenticated lose every grant (they hold full DML by default here).
-- Additive and idempotent.

create table if not exists public.email_bounce_list (
  email text primary key check (email = lower(btrim(email)) and position('@' in email) > 1),
  first_bounced_at timestamptz not null default now(),
  last_bounced_at timestamptz not null default now(),
  bounce_count integer not null default 1,
  last_resend_id text,
  last_from text,
  last_subject text,
  last_detail jsonb
);

alter table public.email_bounce_list enable row level security;
revoke all on public.email_bounce_list from anon, authenticated;
grant all on public.email_bounce_list to service_role;

create or replace function public.email_bounce_list_record(
  p_email text, p_resend_id text default null, p_from text default null, p_subject text default null, p_detail jsonb default null
) returns void
language sql
security definer
set search_path = public
as $$
  insert into public.email_bounce_list (email, last_resend_id, last_from, last_subject, last_detail)
  values (lower(btrim(p_email)), p_resend_id, p_from, left(p_subject, 300), p_detail)
  on conflict (email) do update set
    last_bounced_at = now(),
    bounce_count = public.email_bounce_list.bounce_count
      + case when excluded.last_resend_id is not null and excluded.last_resend_id is not distinct from public.email_bounce_list.last_resend_id then 0 else 1 end,
    last_resend_id = coalesce(excluded.last_resend_id, public.email_bounce_list.last_resend_id),
    last_from = coalesce(excluded.last_from, public.email_bounce_list.last_from),
    last_subject = coalesce(excluded.last_subject, public.email_bounce_list.last_subject),
    last_detail = coalesce(excluded.last_detail, public.email_bounce_list.last_detail);
$$;

revoke all on function public.email_bounce_list_record(text, text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.email_bounce_list_record(text, text, text, text, jsonb) to service_role;

-- Backfill: every hard bounce already recorded by resend-webhook (client_error_reports 'email_bounced'; the message starts
-- "<address> — email.bounced"). Soft (Transient) bounces and our own / test domains are left out.
insert into public.email_bounce_list (email, first_bounced_at, last_bounced_at, bounce_count, last_detail)
select lower(btrim(split_part(message, ' — ', 1))), min(created_at), max(created_at), count(*), null
from public.client_error_reports
where error_id = 'email_bounced'
  and message not ilike '%"type":"Transient"%'
  and split_part(message, ' — ', 1) ~ '^[^\s@,]+@[^\s@,]+\.[^\s@,]+$'
  and split_part(lower(message), ' — ', 1) !~ '@(.+\.)?(findable\.live|move37\.fun|leadfinderos\.com|resend\.dev)$'
  and split_part(lower(message), ' — ', 1) !~ '\.(test|example|invalid|localhost)$'
group by 1
on conflict (email) do nothing;
