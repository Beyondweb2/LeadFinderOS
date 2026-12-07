-- SITE RISK SCAN: the stop switch (2026-12-07, feat/security-finding-filter, docs/site-risk.md).
-- Additive and idempotent. One row. The server-side scan in site-risk-backfill reads `stopped` before EVERY batch; true (or an unreadable row)
-- = it does nothing and does not chain. An admin flips it through the function: {"action":"stop"} / {"action":"resume"} / {"action":"status"}.
-- Service role only: RLS on, no policies, no grants to anon / authenticated.
create table if not exists public.site_risk_scan_settings (
  id boolean primary key default true check (id),
  stopped boolean not null default false,
  updated_at timestamptz not null default now()
);
insert into public.site_risk_scan_settings (id) values (true) on conflict (id) do nothing;
alter table public.site_risk_scan_settings enable row level security;
revoke all on public.site_risk_scan_settings from anon, authenticated;
