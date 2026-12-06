-- SITE RISK (2026-12-06, feat/site-risk-check): is the business's website at risk of being hacked or going down?
-- Passive facts read off the homepage a visitor's browser gets (src/lib/siteRisk.ts). Team-only; shown nowhere to prospects.
-- Additive and idempotent: three nullable columns on lead_crawl_checks. No default, no rewrite, no backfill here.
-- NULL = not checked yet. site_risk_findings = { version, findings:[{id,kind,level,text,evidence}], wordpress }.
alter table public.lead_crawl_checks add column if not exists site_risk text;
alter table public.lead_crawl_checks add column if not exists site_risk_findings jsonb;
alter table public.lead_crawl_checks add column if not exists site_risk_at timestamptz;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'lead_crawl_checks_site_risk_check') then
    alter table public.lead_crawl_checks add constraint lead_crawl_checks_site_risk_check
      check (site_risk is null or site_risk in ('low', 'medium', 'high')) not valid;
  end if;
end $$;

comment on column public.lead_crawl_checks.site_risk is 'Team-only Site risk (low | medium | high), src/lib/siteRisk.ts. NULL = not checked.';
comment on column public.lead_crawl_checks.site_risk_findings is 'The facts behind site_risk, each with its evidence: WordPress / plugin versions, https, certificate, down, slow, security headers.';
