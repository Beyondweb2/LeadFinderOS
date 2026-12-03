// _shared/presale-baseline.ts — a full baseline measured BEFORE they paid counts as the paid baseline, with no re-run
// (Paul, 2026-12-03; the rules are src/lib/earlierAudits.ts, the record docs/earlier-audits-paid-client.md).
//
//   link   (queue tick, every PRESALE_SWEEP_EVERY_MS): a paid client still at "needs questions" whose pre-sale 20 x 3 x both
//          engines is on file gets those exact 20 approved, marked baseline_meta.presale_baseline. Paul already chose them.
//          ⛔ Not when one of them is about work the client has since told us to leave out: then the hub shows it and Paul decides.
//   adopt  (startPaidBaseline, after the normal gates and the claim): the stored answers are copied into the one 'baseline'
//          audit by public.adopt_presale_baseline, in one transaction. ⛔ Nothing is asked and nothing is spent. The Access Date
//          gate is unchanged, so day 0 / the re-measure / the first monthly run from the day it is adopted.
import { excludedServicesOf } from "../../../src/lib/onboardingAnswers.ts";
import { effectiveQuestionnaireServices, missingQuestionnaireFields } from "../../../src/lib/questionnaireComplete.ts";
import {
  paidAtOf, presaleBaseline, presaleConcerns, presaleMarkOf,
  type EarlierAudit, type PresaleConcern, type PresaleMark, type PresaleView,
} from "../../../src/lib/earlierAudits.ts";
import { loadAuditHistory } from "./earlier-audits.ts";

// deno-lint-ignore no-explicit-any
type Service = any;
type Row = Record<string, unknown>;

export const PRESALE_LEAD_COLUMNS = "id,user_id,business_name,category,search_keyword,status,is_archived,sold_at,payment_date,baseline_audit_id,service_terminated_at";
export const PRESALE_ONBOARDING_COLUMNS = "id,lead_id,status,baseline_status,baseline_questions,baseline_meta,confirmed_location,services,services_list,services_not_offered,services_not_wanted";

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** The pre-sale baseline on file for this client and what their own answers say against it. Read only. */
export async function findPresaleBaseline(service: Service, lead: Row, onboarding: Row, nowMs: number): Promise<{ audit: EarlierAudit; concerns: PresaleConcern[] } | null> {
  const paidAt = paidAtOf(lead as { sold_at?: string | null; payment_date?: string | null });
  if (!paidAt) return null;
  const audit = presaleBaseline(await loadAuditHistory(service, String(lead.id)), { paidAt, nowMs });
  if (!audit) return null;
  const concerns = presaleConcerns(audit.question_list, {
    businessName: str(lead.business_name), trade: str(lead.category) || str(lead.search_keyword), town: str(onboarding.confirmed_location),
    services: effectiveQuestionnaireServices(onboarding as never), excluded: excludedServicesOf(onboarding as never),
  });
  return { audit, concerns };
}

/** What the paid-client page and Prepare baseline show. Null once a baseline exists, or when there is none on file. */
export async function presaleView(service: Service, lead: Row, onboarding: Row | null, nowMs = Date.now()): Promise<PresaleView | null> {
  if (!onboarding || lead.baseline_audit_id) return null;
  const found = await findPresaleBaseline(service, lead, onboarding, nowMs);
  if (!found) return null;
  const mark = presaleMarkOf(onboarding.baseline_meta);
  /* Approved without the mark = other questions, or the same ones asked afresh, were chosen: the old answers are history, never offered again. */
  const declined = !mark && (str(onboarding.baseline_status) === "approved" || !!(onboarding.baseline_meta as { presale_declined?: unknown } | null)?.presale_declined);
  return {
    audit_id: found.audit.audit_id, short_code: found.audit.short_code, measured_at: found.audit.measured_at, answers: found.audit.answers, named: found.audit.named,
    questions: found.audit.question_list, concerns: found.concerns,
    state: mark && str(onboarding.baseline_status) === "approved" ? "in_use" : declined ? "declined" : "offered",
  };
}

export const presaleMark = (audit: EarlierAudit, concerns: PresaleConcern[], by: PresaleMark["by"], at: string, reason: string | null = null): PresaleMark =>
  ({ audit_id: audit.audit_id, short_code: audit.short_code, measured_at: audit.measured_at, by, at, reason, concerns });

/** The approval record for an approval whose answers already exist: same shape as paid-baseline's, plus the mark. */
export function presaleApproval(onboarding: Row, audit: EarlierAudit, mark: PresaleMark, approvedBy: string | null): Row {
  const prior = (onboarding.baseline_meta && typeof onboarding.baseline_meta === "object") ? onboarding.baseline_meta as Row : {};
  return {
    baseline_questions: audit.question_list, baseline_status: "approved", baseline_approved_at: mark.at, ...(approvedBy ? { baseline_approved_by: approvedBy } : {}),
    baseline_meta: {
      version: 1, approved_at: mark.at, approved_by: approvedBy, presale_baseline: mark,
      corrections: Array.isArray(prior.corrections) ? prior.corrections : [],
      sources: audit.question_list.map((question) => ({ question, source: "presale" })),
      ...(prior.partial_accepted ? { partial_accepted: prior.partial_accepted } : {}),
    },
    updated_at: mark.at,
  };
}

export const PRESALE_SWEEP_EVERY_MS = 10 * 60_000;
/** Due on the first tick of each window (each tick is a fresh isolate). */
export const presaleSweepDue = (nowMs: number, tickMs = 30_000) => (nowMs % PRESALE_SWEEP_EVERY_MS) < tickMs;

/** LINK: approve a clean pre-sale baseline for every paid client still waiting for questions. Asks and spends nothing. */
export async function linkPresaleBaselines(service: Service, nowMs = Date.now()): Promise<number> {
  const { data: obs, error } = await service.from("onboarding_responses").select(PRESALE_ONBOARDING_COLUMNS)
    .eq("status", "paid").not("lead_id", "is", null).or("baseline_status.is.null,baseline_status.eq.needs_questions").limit(500);
  if (error) throw error;
  const rows = ((obs ?? []) as Row[]).filter((o) => !(Array.isArray(o.baseline_questions) && o.baseline_questions.length)
    && !(o.baseline_meta as { presale_declined?: unknown } | null)?.presale_declined && missingQuestionnaireFields(o as never).length === 0);
  if (!rows.length) return 0;
  const { data: leads, error: lErr } = await service.from("outreach_leads").select(PRESALE_LEAD_COLUMNS)
    .in("id", rows.map((o) => String(o.lead_id))).is("baseline_audit_id", null).is("service_terminated_at", null).eq("is_archived", false).neq("status", "refunded");
  if (lErr) throw lErr;
  let linked = 0;
  for (const lead of (leads ?? []) as Row[]) {
    const mine = rows.filter((o) => String(o.lead_id) === String(lead.id));
    if (mine.length !== 1) continue; // two paid rows: Paul decides which
    const o = mine[0];
    const found = await findPresaleBaseline(service, lead, o, nowMs);
    if (!found || found.concerns.length) continue;
    const mark = presaleMark(found.audit, [], "auto", new Date(nowMs).toISOString());
    const { data: won, error: wErr } = await service.from("onboarding_responses").update(presaleApproval(o, found.audit, mark, null))
      .eq("id", o.id).eq("status", "paid").or("baseline_status.is.null,baseline_status.eq.needs_questions").select("id").maybeSingle();
    if (wErr) { console.error(`[presale-baseline] lead ${lead.id}: approval not written: ${wErr.message}`); continue; }
    if (!won) continue;
    linked++;
    await service.from("lead_activity").insert({
      lead_id: lead.id, actor_user_id: null, kind: "baseline_approved", body: "Baseline measured before they paid is now their baseline (no re-run)",
      data: { source: "system", audit_id: found.audit.audit_id, measured_at: found.audit.measured_at, questions: found.audit.questions },
    });
  }
  if (linked) console.log(`[presale-baseline] linked ${linked} pre-sale baseline(s)`);
  return linked;
}

/** ADOPT: copy the stored answers into the client's one 'baseline' audit. The caller holds the approved → starting claim. */
export async function adoptPresaleBaseline(service: Service, onboardingId: string, mark: PresaleMark, contract: Row): Promise<{ ok: true; audit_id: string } | { ok: false; reason: string }> {
  const { data, error } = await service.rpc("adopt_presale_baseline", { p_onboarding_id: onboardingId, p_source_audit_id: mark.audit_id, p_contract: contract });
  if (error) return { ok: false, reason: error.message };
  const r = (data ?? {}) as { ok?: boolean; audit_id?: string; reason?: string };
  return r.ok && r.audit_id ? { ok: true, audit_id: r.audit_id } : { ok: false, reason: r.reason ?? "unknown" };
}
