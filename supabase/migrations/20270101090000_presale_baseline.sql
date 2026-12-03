-- AUDITS RUN BEFORE THEY PAID CARRY OVER TO THE PAID CLIENT (2026-12-03, docs/earlier-audits-paid-client.md).
-- Two functions, service role only. Additive: no table, column or row is changed by this file.
--
-- 1. lead_audit_history(lead): every AI audit on a lead with its SHAPE counted from the stored answers (questions, finished
--    runs, answers per engine), so "is this a full 20 x 3 x ChatGPT + Gemini baseline?" is read from the rows, never from a label.
-- 2. adopt_presale_baseline(...): a full baseline measured BEFORE payment becomes the client's paid baseline without asking
--    anything again. It COPIES the stored answers into one new 'baseline' audit (the pre-sale audit and its report stay exactly
--    as they were), in one transaction. The existing freeze (advanceBaseline) then finishes it, so day 0 is the day it is
--    adopted (on or after the Access Date), never the day the prospect was measured.

create or replace function public.lead_audit_history(p_lead_id uuid)
returns table (
  id uuid, short_code text, created_at timestamptz, archived boolean, audit_purpose text, is_market boolean, is_measurement boolean,
  target_runs int, total_runs int, complete_runs int, questions int, question_rows int, full_rows int, answers int, named int,
  first_run_at timestamptz, copied_from uuid, question_list text[]
)
language sql stable
set search_path to 'public'
as $function$
  select a.id, a.short_code, a.created_at, a.archived_at is not null, a.audit_purpose, coalesce(a.is_market, false), coalesce(a.is_measurement, false),
         coalesce(a.baseline_target_runs, 1), r.total_runs, r.complete_runs, q.questions, q.question_rows, q.full_rows, q.answers, q.named,
         r.first_run_at, r.copied_from, q.question_list
    from public.ai_audits a
    cross join lateral (
      select count(*)::int as total_runs, (count(*) filter (where x.status = 'complete'))::int as complete_runs, min(x.created_at) as first_run_at,
             /* A re-scored copy names the audit it was copied from; a baseline made from a Discovery names the Discovery. */
             (array_agg(coalesce(x.results ->> 'rescored_from', x.results -> 'from_discovery' ->> 'audit_id') order by x.run_number))[1]::uuid as copied_from
        from public.ai_audit_runs x where x.audit_id = a.id
    ) r
    cross join lateral (
      select count(distinct lower(btrim(y.question)))::int as questions, count(*)::int as question_rows,
             (count(*) filter (where y.status = 'done' and y.chatgpt_answered and y.gemini_answered))::int as full_rows,
             ((count(*) filter (where y.chatgpt_answered)) + (count(*) filter (where y.gemini_answered)))::int as answers,
             ((count(*) filter (where y.chatgpt_self_named)) + (count(*) filter (where y.gemini_self_named)))::int as named,
             array(select z.question from public.ai_audit_queue z
                    where z.run_id = (select x.id from public.ai_audit_runs x where x.audit_id = a.id order by x.run_number limit 1)
                    order by z.created_at, z.question) as question_list
        from public.ai_audit_queue y where y.audit_id = a.id
    ) q
   where a.lead_id = p_lead_id
   order by a.created_at;
$function$;
revoke execute on function public.lead_audit_history(uuid) from public, anon, authenticated;
grant execute on function public.lead_audit_history(uuid) to service_role;

create or replace function public.adopt_presale_baseline(p_onboarding_id uuid, p_source_audit_id uuid, p_contract jsonb)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  ob public.onboarding_responses%rowtype;
  ld record;
  src public.ai_audits%rowtype;
  approved text[];
  v_new uuid;
  v_run uuid;
  r record;
  n int;
begin
  select * into ob from public.onboarding_responses where id = p_onboarding_id for update;
  if not found or ob.status is distinct from 'paid' then return jsonb_build_object('ok', false, 'reason', 'onboarding_not_paid'); end if;
  /* The caller (startPaidBaseline) has claimed approved -> starting; nothing else may adopt. */
  if ob.baseline_status is distinct from 'starting' then return jsonb_build_object('ok', false, 'reason', 'not_claimed'); end if;

  select l.id, l.user_id, l.status, l.baseline_audit_id into ld from public.outreach_leads l where l.id = ob.lead_id for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'lead_not_found'); end if;
  if ld.status = 'refunded' then return jsonb_build_object('ok', false, 'reason', 'lead_refunded'); end if;
  if ld.baseline_audit_id is not null then return jsonb_build_object('ok', false, 'reason', 'already_has_baseline'); end if;

  select * into src from public.ai_audits where id = p_source_audit_id;
  if not found or src.lead_id is distinct from ob.lead_id or src.user_id is distinct from ld.user_id then
    return jsonb_build_object('ok', false, 'reason', 'audit_not_this_client');
  end if;
  if src.archived_at is not null or coalesce(src.is_market, false) or coalesce(src.is_measurement, false)
     or coalesce(src.audit_purpose, '') not in ('targeted', 'discovery', 'audit', 'free_check') then
    return jsonb_build_object('ok', false, 'reason', 'audit_not_eligible');
  end if;

  /* The approved 20, in the approved order. ⛔ Every one of them answered by BOTH engines in all three runs, and nothing else asked. */
  select array_agg(lower(regexp_replace(btrim(t.v), '\s+', ' ', 'g')) order by t.o) into approved
    from jsonb_array_elements_text(to_jsonb(ob.baseline_questions)) with ordinality as t(v, o);
  if coalesce(array_length(approved, 1), 0) <> 20 then return jsonb_build_object('ok', false, 'reason', 'not_20_questions'); end if;
  if (select count(*) from public.ai_audit_runs where audit_id = src.id) <> 3
     or (select count(*) from public.ai_audit_runs where audit_id = src.id and status = 'complete') <> 3 then
    return jsonb_build_object('ok', false, 'reason', 'not_3_complete_runs');
  end if;
  for r in select id from public.ai_audit_runs where audit_id = src.id loop
    select count(distinct k) into n from (
      select lower(regexp_replace(btrim(q.question), '\s+', ' ', 'g')) as k from public.ai_audit_queue q
       where q.run_id = r.id and q.status = 'done' and q.result ? 'chatgpt' and q.result ? 'gemini'
    ) x where x.k = any (approved);
    if n <> 20 or (select count(*) from public.ai_audit_queue q where q.run_id = r.id) <> 20 then
      return jsonb_build_object('ok', false, 'reason', 'answers_do_not_match_the_approved_20');
    end if;
  end loop;

  /* ONE new 'baseline' audit. created_at is the source's: the same answers are counted by the same rules as the report the
     client was shown. The snapshot (baseline / baseline_completed_at) is left empty for the normal freeze. The insert trigger
     claims outreach_leads.baseline_audit_id; uq_ai_audits_one_baseline_per_lead refuses a second one. */
  insert into public.ai_audits (
    user_id, lead_id, business_name, business_type, location_text, country, has_website, website, business_phone, business_address, business_email,
    specialism, client_links, business_scope, credentials, location_source, location_note, baseline_target_runs, baseline_contract, is_market,
    is_measurement, audit_purpose, created_at)
  values (
    src.user_id, src.lead_id, src.business_name, src.business_type, src.location_text, src.country, src.has_website, src.website, src.business_phone,
    src.business_address, src.business_email, src.specialism, src.client_links, src.business_scope, src.credentials, src.location_source, src.location_note,
    3, p_contract, false, false, 'baseline', src.created_at)
  returning id into v_new;

  for r in select * from public.ai_audit_runs where audit_id = src.id order by run_number loop
    insert into public.ai_audit_runs (audit_id, user_id, run_number, results, mention_rate, status, created_at)
    values (v_new, r.user_id, r.run_number, coalesce(r.results, '{}'::jsonb) || jsonb_build_object('adopted_from', jsonb_build_object('audit_id', src.id, 'run_id', r.id)),
            r.mention_rate, 'complete', r.created_at)
    returning id into v_run;
    /* created_at carries the approved order (the replay reads the asked set in that order). */
    insert into public.ai_audit_queue (audit_id, run_id, user_id, question, engines, status, attempts, result, created_at)
    select v_new, v_run, q.user_id, q.question, q.engines, 'done', q.attempts, q.result,
           r.created_at + (array_position(approved, lower(regexp_replace(btrim(q.question), '\s+', ' ', 'g'))) * interval '1 millisecond')
      from public.ai_audit_queue q where q.run_id = r.id;
  end loop;

  update public.onboarding_responses set audit_id = v_new, baseline_status = 'running', updated_at = now() where id = ob.id;
  return jsonb_build_object('ok', true, 'audit_id', v_new);
end;
$function$;
revoke execute on function public.adopt_presale_baseline(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.adopt_presale_baseline(uuid, uuid, jsonb) to service_role;
