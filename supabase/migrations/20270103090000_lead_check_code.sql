-- SECURE SITES (2026-12-07, feat/secure-sites-pipeline): a website-check link that needs NO AI audit.
-- Today the link is the lead's audit short code + "-check". A lead with a risky site but no audit has no link. This adds a lead-level
-- code on the lead's own site-check row (lead_crawl_checks is ONE ROW PER LEAD), minted on demand by a team member who can work the lead.
-- Additive and idempotent: one nullable column (no default, no rewrite), one unique index, one function. NOT applied by the branch:
-- Paul's go-ahead first, one statement at a time, never `supabase db push`.
--
-- ⛔ CODE SHAPE MUST MATCH src/lib/leadCheckCode.ts: 8 characters from the same unambiguous alphabet as audit short codes
-- (ai_audits.short_code is 6), so the two can never be confused. scripts/secure-sites.test.ts pins both sides.

alter table public.lead_crawl_checks add column if not exists check_code text;
create unique index if not exists lead_crawl_checks_check_code_key on public.lead_crawl_checks (check_code) where check_code is not null;
comment on column public.lead_crawl_checks.check_code is '8-char unguessable code for the lead''s no-audit website check link (findable.live/r/<code>-check). Minted by lead_check_code().';

-- Mint (or return) the lead's code. Role from user_roles via my_role() / can_work_lead(), never the request. Only a lead whose stored
-- site risk is high or medium gets one: the page would have nothing to say otherwise.
create or replace function public.lead_check_code(_lead_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  alphabet constant text := '23456789abcdefghjkmnpqrstuvwxyz';
  v_risk text;
  v_code text;
  c text;
  b bytea;
  i int;
  tries int := 0;
begin
  if public.my_role() is distinct from 'admin' and not public.can_work_lead(_lead_id) then
    return jsonb_build_object('ok', false, 'error', 'not_allowed');
  end if;
  select site_risk, check_code into v_risk, v_code from public.lead_crawl_checks where lead_id = _lead_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'no_site_check');
  end if;
  if v_risk is distinct from 'high' and v_risk is distinct from 'medium' then
    return jsonb_build_object('ok', false, 'error', 'risk_not_high_or_medium');
  end if;
  if v_code is not null then
    return jsonb_build_object('ok', true, 'code', v_code);
  end if;
  loop
    -- Unguessable: the bytes come from gen_random_uuid() (the server's cryptographic random source), not random(). Only the
    -- uuid's fully random bytes are used (6 and 8 carry the version / variant bits). 31^8 ≈ 8.5e11 possible codes.
    b := uuid_send(gen_random_uuid());
    c := '';
    for i in 1..8 loop
      c := c || substr(alphabet, 1 + (get_byte(b, (array[0,1,2,3,4,5,9,10])[i]) % length(alphabet)), 1);
    end loop;
    begin
      update public.lead_crawl_checks set check_code = c where lead_id = _lead_id and check_code is null;
      select check_code into v_code from public.lead_crawl_checks where lead_id = _lead_id;
      return jsonb_build_object('ok', true, 'code', v_code);
    exception when unique_violation then
      tries := tries + 1;
      if tries > 20 then return jsonb_build_object('ok', false, 'error', 'could_not_mint'); end if;
    end;
  end loop;
end $$;

revoke all on function public.lead_check_code(uuid) from public, anon;
grant execute on function public.lead_check_code(uuid) to authenticated;
