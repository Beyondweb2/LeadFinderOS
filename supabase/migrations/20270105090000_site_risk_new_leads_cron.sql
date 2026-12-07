-- SITE RISK FOR NEW LEADS, SERVER-SIDE (2026-12-07, feat/secure-sites-autopilot, docs/site-risk.md).
-- A UK lead with a website that has no stored website check (so no Site risk) gets one automatically, within ~10 minutes of being added,
-- whatever route added it (Find Leads, Add Lead, CSV import, lead-from-website). No button.
-- invoke_site_risk_new_leads() posts to site-risk-backfill {scan:true, recent:true} ONLY when it has work AND the stop switch
-- (site_risk_scan_settings.stopped) reads false. The function reads the stop switch again before doing anything. pg_cron every 10 minutes.
-- ⛔ Apply ONLY AFTER site-risk-backfill is deployed with the `recent` branch (an older copy would treat the body as a full scan).
-- ⛔ Additive and idempotent: one function, one cron job; no table touched. Sends nothing to anyone.
-- Rollback (Paul only): select cron.unschedule('site-risk-new-leads'); drop function public.invoke_site_risk_new_leads();

create or replace function public.invoke_site_risk_new_leads()
returns void language plpgsql security definer set search_path to 'public' as $$
declare v_anon_key text; v_cron_secret text; v_work boolean;
begin
  if not exists (select 1 from public.site_risk_scan_settings where id and stopped = false) then return; end if;
  select exists (
    select 1 from public.outreach_leads l
     where l.country in ('UK', 'GB', 'United Kingdom')
       and l.website is not null and l.website like '%.%'
       and l.created_at >= now() - interval '3 days'
       and not exists (select 1 from public.lead_crawl_checks c where c.lead_id = l.id)
  ) into v_work;
  if not v_work then return; end if;
  select decrypted_secret into v_anon_key    from vault.decrypted_secrets where name = 'SUPABASE_ANON_KEY' limit 1;
  select decrypted_secret into v_cron_secret from vault.decrypted_secrets where name = 'CRON_SECRET'       limit 1;
  perform net.http_post(
    url := 'https://ruusxpkkmwtljxxulhbq.supabase.co/functions/v1/site-risk-backfill',
    headers := jsonb_build_object('Content-Type', 'application/json', 'apikey', coalesce(v_anon_key, ''),
      'x-internal-job', '1', 'x-cron-secret', coalesce(v_cron_secret, '')),
    body := jsonb_build_object('scan', true, 'recent', true)
  );
end $$;
revoke all on function public.invoke_site_risk_new_leads() from public, anon, authenticated;

do $$ begin
  if exists (select 1 from cron.job where jobname = 'site-risk-new-leads') then perform cron.unschedule('site-risk-new-leads'); end if;
  perform cron.schedule('site-risk-new-leads', '*/10 * * * *', $c$select public.invoke_site_risk_new_leads()$c$);
end $$;

-- Read back: select jobname, schedule, active from cron.job where jobname = 'site-risk-new-leads';
