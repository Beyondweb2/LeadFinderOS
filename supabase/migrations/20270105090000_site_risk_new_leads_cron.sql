-- SITE RISK, AUTOPILOT (2026-12-07 / 2026-12-08, feat/secure-sites-autopilot, docs/site-risk.md).
-- Every 10 minutes, ONE job keeps both halves of the site-risk work alive, whatever route added the lead:
--  1. NEW LEADS: a UK lead with a website added in the last 3 days and no stored website check gets one
--     (site-risk-backfill {scan:true, recent:true}) - posted only when there is such a lead.
--  2. THE BIG BACKFILL CAN NOT SILENTLY DIE: when any UK lead with a website still has no check (or a check with no risk) AND nothing has
--     been written to site_risk_at for 5 minutes (the self-chaining scan has stopped), it posts {scan:true} to start the chain again
--     (phases stored -> mobile (UK 07 first) -> rest). While the chain is alive nothing extra is posted, so batches never pile up.
-- The stop switch (site_risk_scan_settings.stopped) is read here AND by the function: stopped (or unreadable) = nothing runs.
-- ⛔ Apply ONLY AFTER site-risk-backfill is deployed with the `recent` branch (an older copy would treat the body as a full scan).
-- ⛔ Additive and idempotent: one function, one cron job; no table touched. Sends nothing to anyone, no paid call.
-- Rollback (Paul only): select cron.unschedule('site-risk-new-leads'); drop function public.invoke_site_risk_new_leads();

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
  ) into v_recent;
  select (coalesce((select max(site_risk_at) from public.lead_crawl_checks), 'epoch'::timestamptz) < now() - interval '5 minutes') into v_quiet;
  v_backlog := false;
  if v_quiet then
    select exists (
      select 1 from public.outreach_leads l
       where l.country in ('UK', 'GB', 'United Kingdom')
         and l.website is not null and l.website like '%.%'
         and not exists (select 1 from public.lead_crawl_checks c where c.lead_id = l.id)
    ) or exists (
      select 1 from public.lead_crawl_checks c join public.outreach_leads l on l.id = c.lead_id
       where c.site_risk is null and l.country in ('UK', 'GB', 'United Kingdom')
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

do $$ begin
  if exists (select 1 from cron.job where jobname = 'site-risk-new-leads') then perform cron.unschedule('site-risk-new-leads'); end if;
  perform cron.schedule('site-risk-new-leads', '*/10 * * * *', $c$select public.invoke_site_risk_new_leads()$c$);
end $$;

-- Read back: select jobname, schedule, active from cron.job where jobname = 'site-risk-new-leads';
