-- ═══ video_how_it_works (Paul, 2026-12-03; src/lib/videoHowItWorks.ts, docs/whatsapp-templates.md "video_how_it_works") ═══
-- 1. outreach_leads.video_sent_at: the one video claim, and what the "Video sent" tag reads.
-- 2. video_template_status(): Meta's stored answer for the screens (any role with an account role).
-- 3. whatsapp_messages triggers: keep video_sent_at true to what really went; "Not for me" = Not interested + opted out.
--    ⛔ In the database because the live whatsapp-status webhook is HELD and must not be deployed.
-- 4. sales_queue_opener: the live definition (20261227090000, md5 checked 2026-12-03) plus ONLY this template's lines.
-- Additive. Roll back: drop the three triggers, re-run the function from 20261227090000_polite_hook3.sql; the column can stay.

set lock_timeout = '5s';
alter table public.outreach_leads add column if not exists video_sent_at timestamptz;
comment on column public.outreach_leads.video_sent_at is 'When the video_how_it_works WhatsApp went to this lead. Claimed by one conditional write right before the send; never sent twice.';

create or replace function public.video_template_status()
returns jsonb language sql stable security definer set search_path to 'public'
as $$
  select case when public.my_role() is null then null
    else coalesce((select jsonb_build_object('status', t.status, 'checked_at', t.checked_at) from public.whatsapp_template_status t where t.name = 'video_how_it_works'),
                  jsonb_build_object('status', null, 'checked_at', null)) end
$$;
revoke all on function public.video_template_status() from public, anon;
grant execute on function public.video_template_status() to authenticated, service_role;

-- ── The video really went / really failed ──
create or replace function public.trg_video_sent_at()
returns trigger language plpgsql security definer set search_path to 'public'
as $$
begin
  begin
    if new.status in ('sent', 'delivered', 'read') then
      update public.outreach_leads set video_sent_at = coalesce(new.created_at, now()) where id = new.lead_id and video_sent_at is null;
    elsif tg_op = 'UPDATE' and new.status = 'failed' and old.status in ('sent', 'delivered', 'read') then
      -- Meta took it, then could not deliver it: it never reached them. (A row INSERTED as failed is the sender's to judge.)
      update public.outreach_leads l set video_sent_at = null
       where l.id = new.lead_id and l.video_sent_at is not null
         and not exists (select 1 from public.whatsapp_messages m where m.lead_id = new.lead_id and m.id <> new.id and m.direction = 'outbound'
                          and m.template_name = 'video_how_it_works' and coalesce(m.test_mode, false) = false and m.status in ('sent', 'delivered', 'read'));
    end if;
  exception when others then
    raise warning 'video_sent_at not updated for lead % (non-fatal): %', new.lead_id, sqlerrm;
  end;
  return null;
end $$;
revoke all on function public.trg_video_sent_at() from public, anon, authenticated;
drop trigger if exists trg_video_sent_at on public.whatsapp_messages;
create trigger trg_video_sent_at after insert or update of status on public.whatsapp_messages
  for each row when (new.template_name = 'video_how_it_works' and new.direction = 'outbound' and new.lead_id is not null and new.test_mode is not true)
  execute function public.trg_video_sent_at();

-- ── "Not for me" ──
create or replace function public.is_not_for_me(_body text)
returns boolean language sql immutable parallel safe
as $$ select lower(btrim(coalesce(_body, ''), E' \t\r\n.!')) = 'not for me' $$;

create or replace function public.trg_zz_video_not_for_me()
returns trigger language plpgsql security definer set search_path to 'public'
as $$
declare
  v_pk text := public.phone_key(new.phone);
  v_leads uuid[];
  v_e164 text := '+' || regexp_replace(coalesce(new.phone, ''), '\D', '', 'g');
  v_lead uuid;
begin
  if v_pk is null then return null; end if;
  -- Only an answer to the video: the same words from someone who never got it are an ordinary message.
  if not exists (select 1 from public.whatsapp_messages m where public.phone_key(m.phone) = v_pk and m.direction = 'outbound'
                  and m.template_name = 'video_how_it_works' and coalesce(m.status, '') not in ('failed', 'failed_temporary', 'simulated')) then
    return null;
  end if;
  select array_agg(distinct x.id) into v_leads from (
    select new.lead_id as id
    union select m.lead_id from public.whatsapp_messages m where public.phone_key(m.phone) = v_pk and m.direction = 'outbound' and m.template_name = 'video_how_it_works'
  ) x where x.id is not null;

  -- 1. Do Not Contact, the strongest kind, on the number (and so on every lead row with it). First, and on its own: it is what stops sends.
  begin
    update public.contact_suppressions set reason = 'opted_out', source = 'whatsapp_not_for_me'
     where (phone_e164 = v_e164 or lead_id = any(coalesce(v_leads, '{}'))) and reason is distinct from 'opted_out';
    insert into public.contact_suppressions (phone_e164, lead_id, reason, source)
    values (v_e164, (select l from unnest(coalesce(v_leads, '{}')) l where not exists (select 1 from public.contact_suppressions s where s.lead_id = l) limit 1),
            'opted_out', 'whatsapp_not_for_me')
    on conflict do nothing;
  exception when others then
    raise warning 'not for me: Do Not Contact failed for a number (non-fatal): %', sqlerrm;
  end;

  -- 2. Not interested, out of every queue. A client stays a client (only marketing stops).
  foreach v_lead in array coalesce(v_leads, '{}') loop
    begin
      update public.outreach_leads
         set status = 'not_interested', queued_at = null, previous_status = null, contact_followup_queued_at = null, hook_followup_queued_at = null
       where id = v_lead and not public.lead_is_client(amount_paid, status);
    exception when others then
      raise warning 'not for me: status failed for lead % (non-fatal): %', v_lead, sqlerrm;
    end;
  end loop;
  return null;
end $$;
revoke all on function public.trg_zz_video_not_for_me() from public, anon, authenticated;
drop trigger if exists trg_zz_video_not_for_me on public.whatsapp_messages;
-- "zz": after every other trigger on the insert, so nothing that reads the new message moves the status back.
create trigger trg_zz_video_not_for_me after insert on public.whatsapp_messages
  for each row when (new.direction = 'inbound' and public.is_not_for_me(new.body))
  execute function public.trg_zz_video_not_for_me();

-- The held webhook writes status = 'replied' AFTER it saved the message. While "Not for me" is the last thing they said, a machine
-- write keeps Not interested. A person can still change it, and so can their next message.
create or replace function public.trg_outreach_leads_hold_not_for_me()
returns trigger language plpgsql security definer set search_path to 'public'
as $$
begin
  if coalesce(auth.role(), '') <> 'authenticated'
     and coalesce((select public.is_not_for_me(m.body) from public.whatsapp_messages m
                    where m.lead_id = new.id and m.direction = 'inbound' order by m.created_at desc limit 1), false) then
    new.status := 'not_interested';
  end if;
  return new;
end $$;
revoke all on function public.trg_outreach_leads_hold_not_for_me() from public, anon, authenticated;
drop trigger if exists trg_outreach_leads_hold_not_for_me on public.outreach_leads;
create trigger trg_outreach_leads_hold_not_for_me before update of status on public.outreach_leads
  for each row when (old.status = 'not_interested' and new.status in ('replied', 'awaiting_reply') and new.video_sent_at is not null)
  execute function public.trg_outreach_leads_hold_not_for_me();

CREATE OR REPLACE FUNCTION public.sales_queue_opener(_lead_ids uuid[], _template text, _confirm_call_campaign boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_role text := public.my_role();
  v_uid uuid := auth.uid();
  v_template text := btrim(coalesce(_template, ''));
  /* ⛔ Mirrors of src/types/outreach.ts WHATSAPP_TEMPLATES split by src/lib/coldOutreach.ts (parity test). */
  v_cold text[] := array['initial_contact', 'initial_opener_v2', 'initial_contact_short', 'initial_with_link', 'ai_visibility_report_offer',
                         'video_template', 'competitor_hook', 'book_call'];
  v_followups text[] := array['initial_question', 'webdev_report', 'webdev_hook', 'webdev_example', 'polite_hook', 'polite_hook2', 'polite_hook3', 'video_how_it_works',
                              'audit_reply', 'audit_reply_warm', 'audit_followup', 'audit_followup_call', 'audit_followup_fault',
                              'ai_site_findings_v2', 'onboarding_followup', 'contact_followup', 're_engage_49'];
  v_blocked text[] := array['explain_offer', 'explain_offer_v2'];
  v_is_cold boolean;
  v_limit integer;
  v_today integer;
  v_room integer;
  v_id uuid;
  v_lead record;
  v_pk text;
  v_queued integer := 0;
  v_skip jsonb := '{}'::jsonb;
  v_reason text;
  v_basis text;
  v_g jsonb;
begin
  if v_role is null then raise exception 'no_role' using errcode = '42501'; end if;
  if v_template = '' then return jsonb_build_object('ok', false, 'error', 'template_required'); end if;
  if v_template = any(v_blocked) then return jsonb_build_object('ok', false, 'error', 'template_blocked'); end if;
  if not (v_template = any(v_cold) or v_template = any(v_followups)) then return jsonb_build_object('ok', false, 'error', 'not_a_queue_template'); end if;
  v_is_cold := v_template = any(v_cold);
  /* 2026-12-03: the video queues only while Meta's stored answer is APPROVED (re-read every 15 minutes; the sender asks Meta again). */
  if v_template = 'video_how_it_works' and coalesce((select t.status from public.whatsapp_template_status t where t.name = v_template), '') <> 'APPROVED' then
    return jsonb_build_object('ok', false, 'error', 'template_not_approved');
  end if;
  if _lead_ids is null or array_length(_lead_ids, 1) is null then return jsonb_build_object('ok', false, 'error', 'no_leads'); end if;
  if array_length(_lead_ids, 1) > 200 then return jsonb_build_object('ok', false, 'error', 'too_many'); end if;
  /* 2026-09-29: a suspended salesperson queues nothing. Already-queued leads are left for the admin. */
  v_g := public.guard_action(v_uid, 'whatsapp_queue', null, 0, array_length(_lead_ids, 1), 'sales_queue_opener');
  if not coalesce((v_g ->> 'ok')::boolean, false) then
    return jsonb_build_object('ok', false, 'error', 'usage_paused', 'detail', 'Usage temporarily paused - contact Paul');
  end if;

  /* 2026-10-14 (test day): a salesperson with no limit of their own gets the admin default
     (whatsapp_outreach_state.person_daily_limit_default, NULL = none). The admin is never limited by the default. */
  v_limit := coalesce((select daily_send_limit from public.team_members where user_id = v_uid),
                      case when public.my_role() = 'sales' then (select person_daily_limit_default from public.whatsapp_outreach_state where id = 1) end);
  if v_limit is not null then
    select count(*) into v_today from public.lead_activity
     where actor_user_id = v_uid and kind = 'bulk_queued'
       and created_at >= (date_trunc('day', now() at time zone 'Europe/London') at time zone 'Europe/London');
    v_room := greatest(v_limit - v_today, 0);
  end if;

  foreach v_id in array _lead_ids loop
    v_reason := null;
    select id, status, is_archived, amount_paid, phone, country, assigned_to_user_id, campaign_id,
           whatsapp_ever_delivered, whatsapp_sent_at, contact_followup_queued_at, video_sent_at into v_lead
      from public.outreach_leads where id = v_id for update;
    if not found then v_reason := 'not_found';
    elsif not public.can_work_lead(v_id) then v_reason := 'not_yours';
    elsif v_lead.is_archived is true then v_reason := 'archived';
    elsif public.lead_is_client(v_lead.amount_paid, v_lead.status) then v_reason := 'client';
    elsif not v_is_cold then
      /* ── FOLLOW-UP: only to a lead already in a WhatsApp conversation, never twice, never after a no ── */
      v_pk := public.phone_key(v_lead.phone);
      if v_pk is null then v_reason := 'no_phone';
      elsif coalesce(v_lead.status, '') in ('opted_out') then v_reason := 'opted_out';
      elsif coalesce(v_lead.status, '') in ('not_interested') then v_reason := 'not_interested';
      elsif coalesce(v_lead.status, '') = 'queued' then v_reason := 'already_queued';
      elsif exists (select 1 from public.contact_suppressions s where public.phone_key(s.phone_e164) = v_pk) then v_reason := 'opted_out';
      elsif not (coalesce(v_lead.whatsapp_ever_delivered, false)
                 or exists (select 1 from public.whatsapp_messages m where m.lead_id = v_id
                             and (m.direction = 'inbound' or m.status in ('sent', 'delivered', 'read')) and coalesce(m.test_mode, false) = false)) then
        v_reason := 'follow_up_needs_contact';
      elsif exists (select 1 from public.whatsapp_sends w where w.lead_id = v_id and w.template = v_template and w.test_mode = false
                     and (w.delivery_status is null or w.delivery_status not in ('failed', 'failed_temporary', 'simulated')))
         or exists (select 1 from public.whatsapp_messages m where m.lead_id = v_id and m.direction = 'outbound' and m.template_name = v_template
                     and coalesce(m.test_mode, false) = false and m.status in ('sent', 'delivered', 'read')) then
        v_reason := 'template_already_sent';
      elsif v_template = 'video_how_it_works' and v_lead.video_sent_at is not null then v_reason := 'template_already_sent';
      elsif v_template = 'video_how_it_works' and not exists (select 1 from public.campaigns c where c.id = v_lead.campaign_id and c.report_style = 'leadfinderos') then
        v_reason := 'video_wrong_audience';
      elsif v_template = 'video_how_it_works' and exists (select 1 from public.whatsapp_messages m where public.phone_key(m.phone) = v_pk
             and m.direction = 'inbound' and m.created_at > now() - interval '24 hours') then
        v_reason := 'video_window_open';
      elsif v_template = 'contact_followup' and (coalesce(v_lead.status, '') <> 'initial_contact' or v_lead.contact_followup_queued_at is not null
             or v_lead.whatsapp_sent_at is null or v_lead.whatsapp_sent_at > now() - interval '3 days') then
        /* The no-reply chase: a Contacted lead whose opener went 3+ days ago (CONTACT_FOLLOWUP_MIN_DAYS), not already in that lane. */
        v_reason := case when v_lead.contact_followup_queued_at is not null then 'already_queued'
                         when coalesce(v_lead.status, '') <> 'initial_contact' then 'not_awaiting_reply' else 'too_recent' end;
      elsif v_room is not null and v_queued >= v_room then v_reason := 'daily_limit';
      end if;
    elsif coalesce(v_lead.status, '') <> 'not_contacted' then v_reason := 'not_new';
    elsif not coalesce(_confirm_call_campaign, false) and v_lead.campaign_id is not null
          and exists (select 1 from public.campaigns c where c.id = v_lead.campaign_id and c.method = 'call') then
      /* 2026-10-15: a Call campaign's lead gets a WhatsApp opener only when the person confirmed it. */
      v_reason := 'call_campaign';
    elsif public.lead_first_contact_at(v_id) is not null then
      /* WHICH contact? (see the header). Only a lead's OWN real message reconciles its status. */
      v_basis := public.lead_contact_basis(v_id);
      v_reason := case v_basis
        when 'own_message' then 'already_contacted'
        when 'sign_up' then 'sign_up_started'
        when 'attempt' then 'whatsapp_app_opened'
        else 'number_already_contacted' end;
      if v_basis = 'own_message' then
        update public.outreach_leads set status = 'initial_contact' where id = v_id and status = 'not_contacted';
      end if;
    else
      /* The ONE real-contact guard (opener_contact_block): a logged conversation means a cold opener is wrong.
         The lead stays in its campaign; only the opener is not queued. A logged conversation IS genuine contact. */
      v_reason := public.opener_contact_block(v_id);
      if v_reason is not null then
        update public.outreach_leads set status = 'initial_contact' where id = v_id and status = 'not_contacted';
      else
        v_pk := public.phone_key(v_lead.phone);
        if v_pk is null then v_reason := 'no_phone';
        -- Cold WhatsApp: a mobile in a market whose WhatsApp switch is on (2026-10-14: the UK exactly as before; Malaysia /
        -- Singapore by outreach_country_settings). A real MY / SG mobile in a market switched off is 'country_off' and is
        -- never marked No mobile. Anything else is genuinely not a mobile we message: 'not_a_uk_mobile' (stored token).
        elsif public.mobile_market(public.phone_market_country(v_lead.country, v_lead.phone), v_pk) is null then v_reason := 'not_a_uk_mobile';
        elsif not public.outreach_channel_on(public.mobile_market(public.phone_market_country(v_lead.country, v_lead.phone), v_pk), 'whatsapp') then v_reason := 'country_off';
        elsif exists (select 1 from public.contact_suppressions s where public.phone_key(s.phone_e164) = v_pk) then v_reason := 'opted_out';
        elsif v_room is not null and v_queued >= v_room then v_reason := 'daily_limit';
        end if;
        /* Learned for certain that WhatsApp cannot reach this lead: say so on the lead (the existing marker). */
        if v_reason in ('no_phone', 'not_a_uk_mobile') then
          update public.outreach_leads set status = 'no_whatsapp_needs_sms', whatsapp_delivery_status = v_reason
           where id = v_id and status = 'not_contacted';
        end if;
      end if;
    end if;

    if v_reason is not null then
      v_skip := jsonb_set(v_skip, array[v_reason], to_jsonb(coalesce((v_skip ->> v_reason)::int, 0) + 1));
      continue;
    end if;

    if v_template = 'contact_followup' then
      /* Its own lane, as the admin's button: the marker + the "2nd attempt" pill; previous_status restores it on cancel. */
      update public.outreach_leads
         set contact_followup_queued_at = now(), status = 'second_attempt', previous_status = v_lead.status
       where id = v_id;
    else
      update public.outreach_leads
         set status = 'queued', queued_at = now(), whatsapp_attempts = 0, whatsapp_template = v_template,
             previous_status = v_lead.status, contact_method = 'whatsapp', queued_by_user_id = v_uid
       where id = v_id;
    end if;
    insert into public.lead_activity (lead_id, actor_user_id, kind, data)
    values (v_id, v_uid, 'bulk_queued', jsonb_build_object('template', v_template, 'call_campaign_confirmed', coalesce(_confirm_call_campaign, false)));
    v_queued := v_queued + 1;
  end loop;

  return jsonb_build_object('ok', true, 'queued', v_queued, 'template', v_template, 'skipped', v_skip);
end $function$;

reset lock_timeout;

-- Read back:
--   select pg_get_functiondef('public.sales_queue_opener(uuid[],text,boolean)'::regprocedure) ~ 'video_how_it_works' as has_it,
--          (select count(*) from pg_trigger where tgname in ('trg_video_sent_at','trg_zz_video_not_for_me','trg_outreach_leads_hold_not_for_me')) as triggers;
