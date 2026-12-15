-- SITE RISK: ONCE PER LEAD, GOOGLE ANSWERS CACHED, HARD DAILY CAP (2026-12-15, fix/site-risk-once-per-lead).
-- Why: the 10-minute site-risk cron restarted the background scan whenever any UK lead still had no stored check / no risk. About 1,600 leads
-- never get a result stored, so every restart re-checked them and called Google Web Risk again (~72,000 calls a day, ~GBP 20 a day).
-- 1. site_risk_attempts: one row per lead the scan has TRIED, whatever the result. The scan and the cron skip a lead that has a row.
-- 2. web_risk_cache: Google's verdict per host, reused for 30 days.
-- 3. web_risk_daily_calls + web_risk_claim(): every Google call is counted per UTC day; over the cap = "not run", logged in `refused`.
-- Additive and idempotent. Service role only (RLS on, no policies, grants revoked). Sends nothing to anyone.
-- Rollback (Paul only): drop the three tables and both functions; re-create invoke_site_risk_new_leads() from 20270105090000.

create table if not exists public.site_risk_attempts (
  lead_id uuid primary key references public.outreach_leads(id) on delete cascade,
  attempted_at timestamptz not null default now(),
  outcome text not null default 'ok' check (outcome in ('ok', 'couldnt_check'))
);
create table if not exists public.web_risk_cache (
  host text primary key,
  threats text[] not null default '{}',
  checked_at timestamptz not null default now()
);
create table if not exists public.web_risk_daily_calls (
  day date primary key,
  calls integer not null default 0,
  refused integer not null default 0
);
alter table public.site_risk_attempts enable row level security;
alter table public.web_risk_cache enable row level security;
alter table public.web_risk_daily_calls enable row level security;
revoke all on public.site_risk_attempts from anon, authenticated;
revoke all on public.web_risk_cache from anon, authenticated;
revoke all on public.web_risk_daily_calls from anon, authenticated;

-- One round trip: a cached verdict younger than p_ttl_days wins; otherwise take one call from today's allowance (atomic) or refuse.
create or replace function public.web_risk_claim(p_host text, p_cap integer, p_ttl_days integer default 30)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare v_threats text[]; v_calls integer;
begin
  select threats into v_threats from public.web_risk_cache
   where host = p_host and checked_at > now() - make_interval(days => p_ttl_days);
  if found then return jsonb_build_object('hit', true, 'threats', to_jsonb(v_threats)); end if;
  insert into public.web_risk_daily_calls (day, calls) values ((now() at time zone 'utc')::date, 1)
    on conflict (day) do update set calls = web_risk_daily_calls.calls + 1
    where web_risk_daily_calls.calls < p_cap
    returning calls into v_calls;
  if v_calls is null then
    update public.web_risk_daily_calls set refused = refused + 1 where day = (now() at time zone 'utc')::date;
    return jsonb_build_object('hit', false, 'allowed', false);
  end if;
  return jsonb_build_object('hit', false, 'allowed', true, 'calls_today', v_calls);
end $$;

-- Google refused for its own quota (429): that call was not served, so give the allowance back.
create or replace function public.web_risk_refund()
returns void language sql security definer set search_path to 'public' as $$
  update public.web_risk_daily_calls set calls = greatest(calls - 1, 0) where day = (now() at time zone 'utc')::date;
$$;
revoke all on function public.web_risk_claim(text, integer, integer) from public, anon, authenticated;
revoke all on function public.web_risk_refund() from public, anon, authenticated;

-- The cron: a lead already tried (site_risk_attempts) no longer counts as backlog, so the scan is never restarted for it.
create or replace function public.invoke_site_risk_new_leads()
returns void language plpgsql security definer set search_path to 'public' as $$
declare v_anon_key text; v_cron_secret text; v_recent boolean; v_backlog boolean; v_quiet boolean;
begin
  if not exists (select 1 from public.site_risk_scan_settings where id and stopped = false) then return; end if;
  select exists (
    select 1 from public.outreach_leads l
     where l.country in ('UK', 'GB', 'United Kingdom')
       and l.website is not null and l.website like '%.%'
       and l.created_at >= now() - interval '3 days'
       and not exists (select 1 from public.lead_crawl_checks c where c.lead_id = l.id)
       and not exists (select 1 from public.site_risk_attempts a where a.lead_id = l.id)
  ) into v_recent;
  select (coalesce((select max(site_risk_at) from public.lead_crawl_checks), 'epoch'::timestamptz) < now() - interval '5 minutes'
          and coalesce((select max(attempted_at) from public.site_risk_attempts), 'epoch'::timestamptz) < now() - interval '5 minutes') into v_quiet;
  v_backlog := false;
  if v_quiet then
    select exists (
      select 1 from public.outreach_leads l
       where l.country in ('UK', 'GB', 'United Kingdom')
         and l.website is not null and l.website like '%.%'
         and not exists (select 1 from public.lead_crawl_checks c where c.lead_id = l.id)
         and not exists (select 1 from public.site_risk_attempts a where a.lead_id = l.id)
    ) or exists (
      select 1 from public.lead_crawl_checks c join public.outreach_leads l on l.id = c.lead_id
       where c.site_risk is null and l.country in ('UK', 'GB', 'United Kingdom')
         and not exists (select 1 from public.site_risk_attempts a where a.lead_id = c.lead_id)
    ) into v_backlog;
  end if;
  if not v_recent and not v_backlog then return; end if;
  select decrypted_secret into v_anon_key    from vault.decrypted_secrets where name = 'SUPABASE_ANON_KEY' limit 1;
  select decrypted_secret into v_cron_secret from vault.decrypted_secrets where name = 'CRON_SECRET'       limit 1;
  if v_recent then
    perform net.http_post(
      url := 'https://ruusxpkkmwtljxxulhbq.supabase.co/functions/v1/site-risk-backfill',
      headers := jsonb_build_object('Content-Type', 'application/json', 'apikey', coalesce(v_anon_key, ''),
        'x-internal-job', '1', 'x-cron-secret', coalesce(v_cron_secret, '')),
      body := jsonb_build_object('scan', true, 'recent', true)
    );
  end if;
  if v_backlog then
    perform net.http_post(
      url := 'https://ruusxpkkmwtljxxulhbq.supabase.co/functions/v1/site-risk-backfill',
      headers := jsonb_build_object('Content-Type', 'application/json', 'apikey', coalesce(v_anon_key, ''),
        'x-internal-job', '1', 'x-cron-secret', coalesce(v_cron_secret, '')),
      body := jsonb_build_object('scan', true)
    );
  end if;
end $$;
revoke all on function public.invoke_site_risk_new_leads() from public, anon, authenticated;

-- Read back: select * from public.web_risk_daily_calls; select count(*) from public.site_risk_attempts;
