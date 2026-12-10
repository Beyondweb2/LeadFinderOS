/* ════════════════════════════════════════════════════════════════════════════════════════════════
   SEND THE FOUR-WEEK RESULTS — claim first, send, stamp (2026-09-13). Same pattern as
   free-check-result.ts, for the document that starts the 14-day refund clock.

   Called from process-ai-audit-queue's finalisation loop for every run that finished COMPLETE. It
   does its own lane check: the audit must be a day-28 replay (purpose `remeasure`) that the lead's
   own pointer names (`outreach_leads.remeasure_audit_id`), with every run settled. Everything else
   falls straight through as `skipped`.

   ⛔ THE STAMP IS `outreach_leads.remeasure_results_sent_at`, WRITTEN ONCE, BY A CONDITIONAL UPDATE
   (`.is(null).select()`): only the tick that wins may send, so two overlapping ticks cannot email
   twice. It is the start of the client's 14-day window; the close is derived on read
   (remeasureResults.ts) and never stored. A send that Resend refuses CLEARS the stamp again and
   flags the operator — a failed email must not start a clock the client cannot see.

   ⛔ IT DOES NOT SEND WHEN THE NUMBER CANNOT BE PROVEN, OR THE COPY IS NOT APPROVED. Both route to a
   TASK: a `client_error_reports` row (`remeasure_results_held`, once per lead per hour) that the
   Deliver card reads as "results held — needs you", plus an operator email. Reasons are the
   product's own: replay gave up, no shared question, a matched question thinner than
   MIN_CELLS_FOR_QUESTION_CLAIM on either side (remeasureResultsDecision).

   The recipient is the onboarding contact_email (newest paid row first), else the lead's email.
   ════════════════════════════════════════════════════════════════════════════════════════════════ */
import { compareMeasurements, type MeasurementComparison } from "../../../src/lib/measurementCompare.ts";
import { scoringMethodFor } from "../../../src/lib/aiOverview.ts";
import { guaranteeIdentityFor } from "../../../src/lib/auditVerdict.ts";
import type { QueueRowLite } from "../../../src/lib/baselineView.ts";
import {
  remeasureResultsDecision, numberWentUp, resultsEmailSubject, resultsEmailParagraphs, REMEASURE_CLAIM_WINDOW_DAYS,
  currentTermsVerdict, resultsBillingStartIso, type CurrentTermsVerdict, type ResultsTermsCopy,
} from "../../../src/lib/remeasureResults.ts";
import { PAYMENT_PLAN_SPEC, isPaymentPlan } from "../../../src/lib/paymentPlans.ts";
import { qaEmailHold } from "./qa-guard.ts";
import { REPORT_PUBLIC_ORIGIN, remeasureWeeksFor } from "../../../src/lib/findableOffer.ts";
import { reportOnceAnHour } from "./audit-baseline.ts";
import { REFUND_WINDOW_DAYS_V7, continuingModeFor, isOptionBTerms, isV7Terms, isV8Terms, paymentStart } from "../../../src/lib/clientTimeline.ts";
import { loadTimelineFacts, schedulePaymentStart } from "./client-terms.ts";
import { storedRemeasureWeeks } from "../../../src/lib/remeasureFill.ts";

// deno-lint-ignore no-explicit-any
type Client = any;

const ADMIN_EMAIL = "paul@findable.live";
/* The client-facing sender, the same address the free-check result uses (verified on this Resend
   account); the operator alert address for holds. */
const FROM_CLIENT = "Findable <reports@findable.live>";
const FROM_OPERATOR = "Findable alerts <alerts@findable.live>";

/** findable.live/results/<remeasureAuditId> — the Pages Function proxy in findable-site
 *  (functions/results/[id].ts). Never the raw function URL: the gateway serves it as text/plain. */
export const resultsPublicUrl = (remeasureAuditId: string) => `${REPORT_PUBLIC_ORIGIN}/results/${remeasureAuditId}`;

export interface RemeasureBundle {
  audit: { id: string; lead_id: string | null; business_name: string | null; business_type: string | null; website: string | null; location_text: string | null; audit_purpose: string | null; baseline_target_runs: number | null; baseline_completed_at: string | null; created_at: string };
  lead: { id: string; business_name: string | null; email: string | null; website: string | null; baseline_audit_id: string | null; remeasure_audit_id: string | null; remeasure_results_sent_at: string | null; search_location: string | null; derived_town: string | null; amount_paid: number | string | null; remeasure_due_date: string | null; stripe_customer_id: string | null; stripe_subscription_id: string | null; subscription_status: string | null; subscription_renews_at: string | null; service_terminated_at?: string | null; contract_total_payments?: number | null };
  baselineRuns: Array<{ id: string; status: string | null; created_at: string }>;
  replayRuns: Array<{ id: string; status: string | null; created_at: string }>;
  comparison: MeasurementComparison;
  town: string | null;
  /** Whether this client is provably on the terms this document describes. */
  terms: CurrentTermsVerdict;
  /** The re-measure clock in weeks (remeasureWeeksFor): 4, or 8 for a site we build on a brand-new domain. */
  weeks: number;
}

/** Load everything the sender and the public renderer need. Null (with a reason) when this audit is
 *  not a pointed-at replay. Shared so the email and the page cannot compute different numbers. */
export async function loadRemeasureBundle(service: Client, remeasureAuditId: string): Promise<{ bundle: RemeasureBundle | null; reason: string | null }> {
  const { data: a } = await service.from("ai_audits")
    .select("id, lead_id, business_name, business_type, website, location_text, audit_purpose, baseline_target_runs, baseline_completed_at, created_at")
    .eq("id", remeasureAuditId).maybeSingle();
  const audit = a as RemeasureBundle["audit"] | null;
  if (!audit) return { bundle: null, reason: "no such audit" };
  if (String(audit.audit_purpose ?? "").toLowerCase() !== "remeasure") return { bundle: null, reason: `audit_purpose is '${audit.audit_purpose ?? "null"}', not remeasure` };
  if (!audit.lead_id) return { bundle: null, reason: "replay has no lead" };
  const { data: l } = await service.from("outreach_leads")
    .select("id, business_name, email, website, baseline_audit_id, remeasure_audit_id, remeasure_results_sent_at, search_location, derived_town, amount_paid, remeasure_due_date, stripe_customer_id, stripe_subscription_id, subscription_status, subscription_renews_at, service_terminated_at, contract_total_payments, payment_plan")
    .eq("id", audit.lead_id).maybeSingle();
  const lead = l as RemeasureBundle["lead"] | null;
  if (!lead) return { bundle: null, reason: "lead not found" };
  if (lead.remeasure_audit_id !== audit.id) return { bundle: null, reason: "the lead's remeasure pointer names a different audit" };
  if (!lead.baseline_audit_id) return { bundle: null, reason: "the lead has no baseline pointer" };

  /* ⛔ THE TERMS COME FROM THE BASELINE AUDIT, NEVER THE REPLAY. The contract is written once, when
     the baseline is created; the replay carries none. Read here so the sender and the public page
     cannot disagree about whether this client is on today's offer. */
  const { data: bl } = await service.from("ai_audits")
    .select("baseline_contract, baseline_completed_at, created_at")
    .eq("id", lead.baseline_audit_id).maybeSingle();
  /* The client's clock: their STORED interval first (storedRemeasureWeeks), else the standard four
     weeks (remeasureWeeksFor). It sets the expected due date in the terms gate and the words. */
  const { data: obr } = await service.from("onboarding_responses")
    .select("plan_tier, website_route, domain_status, status, created_at").eq("lead_id", lead.id)
    .order("created_at", { ascending: false }).limit(10);
  const obList = (obr ?? []) as Array<{ status?: string | null }>;
  const obRow = obList.find((r) => ["paid", "payment_received", "in_delivery", "completed"].includes(String(r.status ?? ""))) ?? obList[0] ?? null;
  /* ⛔ THE STORED DATE WINS (Paul, 2026-10-02): a pinned client's own interval (RG, Ronnie: 56 days →
     eight weeks) — the standard clock only when no whole-week date is stored. */
  const weeks = storedRemeasureWeeks(lead.remeasure_due_date, (bl as { baseline_completed_at?: string | null } | null)?.baseline_completed_at ?? null)
    ?? remeasureWeeksFor(obRow as { plan_tier?: unknown; website_route?: unknown; domain_status?: unknown } | null);
  const terms = currentTermsVerdict({
    contract: (bl as { baseline_contract?: unknown } | null)?.baseline_contract ?? null,
    amountPaid: lead.amount_paid,
    baselineFrozenAt: (bl as { baseline_completed_at?: string | null } | null)?.baseline_completed_at ?? null,
    remeasureDueDate: lead.remeasure_due_date,
    remeasureWeeks: weeks,
  });

  const runsOf = async (auditId: string) => ((await service.from("ai_audit_runs").select("id, status, created_at").eq("audit_id", auditId).order("run_number", { ascending: true })).data ?? []) as Array<{ id: string; status: string | null; created_at: string }>;
  const rowsOf = async (auditId: string) => ((await service.from("ai_audit_queue").select("run_id, question, engines, status, result").eq("audit_id", auditId).order("id", { ascending: true })).data ?? []) as QueueRowLite[];
  /* ⛔ ONLY THE FROZEN RUNS (2026-10-04, C-12). Each side is read from the runs its frozen snapshot
     lists (ai_audits.baseline.runs) — never "every run of the audit": a retry or an extra run would
     otherwise change a before side that was settled on day 0. A side with no snapshot yet is read
     whole, exactly as before (the sender refuses an unfrozen replay below anyway). */
  const snapRunsOf = async (auditId: string): Promise<string[] | null> => {
    const { data } = await service.from("ai_audits").select("baseline").eq("id", auditId).maybeSingle();
    const runs = ((data as { baseline?: { runs?: unknown } | null } | null)?.baseline?.runs);
    return Array.isArray(runs) && runs.every((r) => typeof r === "string") && runs.length ? runs as string[] : null;
  };
  const [baselineRuns, replayRuns, baselineRowsAll, replayRowsAll, baselineFrozenRuns, replayFrozenRuns] = await Promise.all([
    runsOf(lead.baseline_audit_id), runsOf(audit.id), rowsOf(lead.baseline_audit_id), rowsOf(audit.id),
    snapRunsOf(lead.baseline_audit_id), snapRunsOf(audit.id),
  ]);
  const onlyRuns = (rows: QueueRowLite[], ids: string[] | null) => (ids ? rows.filter((r) => ids.includes(String(r.run_id ?? ""))) : rows);
  const baselineRows = onlyRuns(baselineRowsAll, baselineFrozenRuns);
  const replayRows = onlyRuns(replayRowsAll, replayFrozenRuns);
  const businessName = (audit.business_name ?? lead.business_name ?? "").trim();
  /* Trade + town make the ANSWER TEXT the ruler on both sides (namedSignal.ts) — the same context
     the internal baseline view and the client report use, so the refund is judged on one measure. */
  const comparison = compareMeasurements(baselineRows, replayRows, {
    businessName, ownWebsite: audit.website ?? lead.website ?? "",
    trade: audit.business_type ?? null, town: audit.location_text ?? lead.derived_town ?? lead.search_location ?? null,
    /* ⛔ THE BASELINE'S METHOD, NEVER THE REPLAY'S (2026-10-19): a baseline created before Google AI was scored is judged on
       ChatGPT + Gemini on both sides; one created after counts Google AI on both sides. Like with like. */
    scoringMethod: scoringMethodFor((bl as { created_at?: string | null } | null)?.created_at ?? null),
    /* ⛔ THE BASELINE'S NAME RULER (2026-11-15): strict only for a baseline created on rules v2; existing/paid ones unchanged. */
    strictIdentity: guaranteeIdentityFor((bl as { created_at?: string | null } | null)?.created_at ?? null, businessName, audit.website ?? lead.website ?? ""),
  });
  const town = (audit.location_text ?? lead.derived_town ?? lead.search_location ?? "").trim() || null;
  return { bundle: { audit, lead, baselineRuns, replayRuns, comparison, town, terms, weeks }, reason: null };
}

/** "11 October 2026" — what a person reads. UTC so a late-evening stamp cannot print yesterday. */
export function prettyDate(iso: string | null): string | null {
  if (!iso) return null;
  const t = new Date(iso);
  return Number.isNaN(t.getTime()) ? null : t.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

/* ⛔ ONE READ OF THIS CLIENT'S TERMS, FOR THE EMAIL AND THE PAGE (Paul, 2026-11-04). The page used to be told no plan and no
   window, so it offered every client 14 days and £99 whatever they signed. `sentAtIso` is the stamp about to be written (sender) or
   the stamp as written (page), so both derive the same dates.
   ⛔ A FAILED READ THROWS, never falls back to other terms: the sender then holds with nothing claimed, the page shows its error. */
export async function resultsTermsCopy(service: Client, lead: RemeasureBundle["lead"], sentAtIso: string): Promise<{ copy: ResultsTermsCopy; billingStartIso: string | null; v3StartDay: string | null; v3Terms: boolean }> {
  /* 🔴 v3 (2026-10-05): THE SEND IS THE RESULTS DATE (clause 5.3), and the Payment Start Date is the day after the Refund Window
     that starts then (5.6) — derived from the stamp, never from Stripe's hold date. Legacy clients keep reading Stripe's own date. */
  const v3 = await loadTimelineFacts(service, lead.id);
  const v3Terms = !!v3 && isOptionBTerms(v3.facts.terms);
  const v3StartDay = v3Terms ? paymentStart({ ...v3!.facts, resultsSentAt: sentAtIso }).day : null;
  const billingStartIso = v3Terms
    ? (v3StartDay ? `${v3StartDay}T12:00:00.000Z` : null)
    : resultsBillingStartIso({
      subscriptionId: lead.stripe_subscription_id, subscriptionStatus: lead.subscription_status,
      subscriptionRenewsAt: lead.subscription_renews_at, nowIso: sentAtIso,
    });
  return {
    billingStartIso, v3StartDay, v3Terms,
    copy: {
      monthlyStartsOn: prettyDate(billingStartIso),
      totalPayments: lead.contract_total_payments ?? null,
      paymentPlan: (lead as { payment_plan?: string | null }).payment_plan ?? null,
      v3Terms,
      continuingMode: v3 ? continuingModeFor(v3.facts.terms, v3.facts.route) : undefined,
      refundWindowDays: v3 && isV7Terms(v3.facts.terms) ? REFUND_WINDOW_DAYS_V7 : null,
      /* v8: the website guarantee. No refund offer on the results (agreement v8 5.10). */
      deliveryGuarantee: !!v3 && isV8Terms(v3.facts.terms),
    },
  };
}

async function emailOperator(subject: string, lines: string[]): Promise<void> {
  const key = Deno.env.get("RESEND_API_KEY");
  if (!key) { console.error(`[remeasure-results] cannot flag (no RESEND_API_KEY): ${subject}`); return; }
  try {
    await fetch("https://api.resend.com/emails", {
      method: "POST", headers: { "Authorization": `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: FROM_OPERATOR, to: [ADMIN_EMAIL], subject, html: lines.map((l) => `<p>${l}</p>`).join("") }),
    });
  } catch (e) { console.error("[remeasure-results] flag email failed:", e instanceof Error ? e.message : String(e)); }
}

export type RemeasureSendOutcome =
  | { kind: "sent"; to: string; providerMessageId: string | null }
  | { kind: "held"; reason: string }
  | { kind: "skipped"; reason: string };

/* opts.quietHold (2026-10-04): the SWEEP calls this every few minutes for every unsent replay, so a
   hold must not email Paul each time. Holds are always recorded (once an hour per lead); the operator
   email goes only when that record is NEW and quietHold is off — i.e. the first time, from the
   finaliser or Paul's own "Send results" press. */
export async function maybeSendRemeasureResults(service: Client, auditId: string, opts: { quietHold?: boolean } = {}): Promise<RemeasureSendOutcome> {
  const { bundle, reason } = await loadRemeasureBundle(service, auditId);
  if (!bundle) return { kind: "skipped", reason: reason ?? "not a pointed-at replay" };
  const { audit, lead, replayRuns, comparison, town } = bundle;
  if (lead.remeasure_results_sent_at) return { kind: "skipped", reason: `already sent ${lead.remeasure_results_sent_at}` };
  /* ⛔ FINDABLE ENDED THIS SERVICE (a dispute, or the client ended early): no "the guarantee applies"
     email goes, and nothing is re-measured for them either (fireDueRemeasures). */
  if (lead.service_terminated_at) return { kind: "skipped", reason: `service terminated ${lead.service_terminated_at}` };
  /* All runs settled? A run still pending/running means the next tick will look again. */
  const unsettled = replayRuns.filter((r) => r.status === "pending" || r.status === "running" || r.status === "processing").length;
  if (unsettled > 0) return { kind: "skipped", reason: `${unsettled} replay run(s) still in flight` };
  /* ⛔ THE REPLAY MUST HAVE FROZEN (2026-10-04, C-11): its runs finishing is not success. A replay
     held as partial / capped / failed by the completion rule (advanceBaseline) has no snapshot, and
     a document that starts a refund clock must not rest on it. */
  if (!audit.baseline_completed_at) return { kind: "skipped", reason: "the replay has not frozen — it is still measuring, or held for a retry or Paul's decision" };

  const decision = remeasureResultsDecision({ replayRuns, replayTarget: audit.baseline_target_runs, comparison, terms: bundle.terms });
  const businessName = (audit.business_name ?? lead.business_name ?? "your business").trim();
  if (!decision.send) {
    const fresh = await reportOnceAnHour(service, "remeasure_results_held", lead.id, decision.reason, { remeasure_audit_id: audit.id, kind: decision.kind, matched: comparison.matchedCount, before: comparison.before, after: comparison.after, movement: comparison.movement },
      opts.quietHold ? 24 * 60 * 60_000 : 60 * 60_000);
    if (!fresh || opts.quietHold) return { kind: "held", reason: decision.reason };
    /* A terms refusal gets its OWN subject. It is not a transient hold that clears itself next
       tick: it means this client is not on the offer the document describes, and only Paul can
       answer it. Filed under the same subject as a thin question, it would be skimmed past. */
    const subject = decision.kind === "terms_differ"
      ? `FOUR-WEEK RESULTS — SEND BY HAND — ${businessName}`
      : `FOUR-WEEK RESULTS HELD — ${businessName}`;
    await emailOperator(subject, [
      `The day-28 replay for <b>${businessName}</b> has finished but the results were NOT sent.`,
      `Reason: ${decision.reason}.`,
      `Pooled: ${comparison.before.named} of ${comparison.before.answered} before → ${comparison.after.named} of ${comparison.after.answered} after (${comparison.movement}).`,
      `Open the client on the Dashboard to decide what to do. Nothing has gone to the client.`,
    ]);
    return { kind: "held", reason: decision.reason };
  }

  /* THE ADDRESS, before the claim: no address means a hold, not a stamp with no email behind it. */
  let to: string | null = null;
  const { data: obRows } = await service.from("onboarding_responses")
    .select("contact_email, status, created_at").eq("lead_id", lead.id).not("contact_email", "is", null)
    .order("created_at", { ascending: false }).limit(10);
  const rows = (obRows ?? []) as Array<{ contact_email: string | null; status: string | null }>;
  const paidRow = rows.find((r) => ["paid", "payment_received", "in_delivery", "completed"].includes(String(r.status ?? "")));
  to = ((paidRow ?? rows[0])?.contact_email ?? "").trim().toLowerCase() || ((lead.email ?? "").trim().toLowerCase() || null);
  if (!to || !to.includes("@")) {
    await reportOnceAnHour(service, "remeasure_results_held", lead.id, "no contact email on the onboarding rows or the lead", { remeasure_audit_id: audit.id, kind: "no_address" });
    await emailOperator(`FOUR-WEEK RESULTS HELD — ${businessName}`, [`No contact email for <b>${businessName}</b> (lead ${lead.id}). The results were NOT sent.`]);
    return { kind: "held", reason: "no contact email" };
  }
  /* QA: a test lead's results go only to the QA sink (qa-guard.ts), like every other client email. A failed read throws, nothing claimed. */
  const qaRefusal = await qaEmailHold(service, lead.id, to);
  if (qaRefusal) {
    await reportOnceAnHour(service, "remeasure_results_held", lead.id, qaRefusal, { remeasure_audit_id: audit.id, kind: "qa_hold" });
    return { kind: "held", reason: qaRefusal };
  }

  /* ⛔ THE WORDS ARE BUILT BEFORE THE CLAIM (2026-09-23). They were built after it, and the billing
     line called an undefined `monthlyStartIso`: a ReferenceError there would have left the stamp set
     with no email behind it — a 14-day window started that the client could not see. Anything that
     can throw now throws while nothing has been claimed.
     The billing date is Stripe's own, from the subscription created at sign-up (resultsBillingStartIso);
     no subscription, or one already billing, names no date. */
  const nowIso = new Date().toISOString();
  const { copy: termsCopy, billingStartIso, v3StartDay, v3Terms } = await resultsTermsCopy(service, lead, nowIso);
  const copy = {
    businessName, town,
    beforeNamed: comparison.before.named, beforeAnswered: comparison.before.answered,
    afterNamed: comparison.after.named, afterAnswered: comparison.after.answered,
    questions: comparison.matchedCount, wentUp: numberWentUp(comparison), withinNoise: comparison.withinNoise,
    googleAiInScore: comparison.scoringMethod === 2,
    documentUrl: resultsPublicUrl(audit.id),
    weeks: bundle.weeks,
    ...termsCopy,
  };
  const paragraphs = resultsEmailParagraphs(copy);
  const subject = resultsEmailSubject(copy);

  /* CLAIM FIRST. The conditional update is the once-only guarantee. A missing column (the SQL not
     yet run) surfaces here as a hold, never as a send with no stamp. */
  const { data: claimed, error: claimErr } = await service.from("outreach_leads")
    .update({ remeasure_results_sent_at: nowIso })
    .eq("id", lead.id).is("remeasure_results_sent_at", null).select("id");
  if (claimErr) {
    await reportOnceAnHour(service, "remeasure_results_held", lead.id, `could not claim the send: ${claimErr.message}`, { remeasure_audit_id: audit.id, kind: "claim_failed" });
    await emailOperator(`FOUR-WEEK RESULTS HELD — ${businessName}`, [`Could not claim the send for <b>${businessName}</b>: ${claimErr.message}. If this says the column is missing, run the remeasure_results_sent_at SQL.`]);
    return { kind: "held", reason: `claim failed: ${claimErr.message}` };
  }
  if (!Array.isArray(claimed) || claimed.length === 0) return { kind: "skipped", reason: "another tick claimed the send" };

  const key = Deno.env.get("RESEND_API_KEY");
  let providerMessageId: string | null = null;
  let error: string | null = key ? null : "RESEND_API_KEY not set";
  if (key) {
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST", headers: { "Authorization": `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: FROM_CLIENT, to: [to], reply_to: ADMIN_EMAIL,
          subject,
          text: paragraphs.join("\n\n"),
          html: paragraphs.map((p) => `<p>${p.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/(https?:\/\/\S+)/g, '<a href="$1">$1</a>')}</p>`).join(""),
        }),
      });
      const body = await res.text().catch(() => "");
      if (!res.ok) error = `resend HTTP ${res.status}: ${body.slice(0, 300)}`;
      else { try { providerMessageId = (JSON.parse(body) as { id?: string }).id ?? null; } catch { /* id stays null */ } }
    } catch (e) { error = e instanceof Error ? e.message : String(e); }
  }

  /* The outcome lives on the replay audit's first run results (jsonb, no migration), like the
     free-check stamp: what was sent, to whom, when, the provider id, and the window close. */
  const stamp = { at: nowIso, billing_starts: billingStartIso, to, provider_message_id: providerMessageId, error, window_days: copy.deliveryGuarantee ? null : (copy.refundWindowDays ?? REMEASURE_CLAIM_WINDOW_DAYS), went_up: copy.wentUp, within_noise: copy.withinNoise, before: comparison.before, after: comparison.after };
  const firstRun = replayRuns[0];
  if (firstRun) {
    const { data: rr } = await service.from("ai_audit_runs").select("results").eq("id", firstRun.id).maybeSingle();
    const cur = (rr as { results?: Record<string, unknown> } | null)?.results ?? {};
    await service.from("ai_audit_runs").update({ results: { ...cur, remeasure_results: stamp } }).eq("id", firstRun.id);
  }
  if (error) {
    /* A refused send must not start the clock. Clear the stamp and hand it to the operator. */
    await service.from("outreach_leads").update({ remeasure_results_sent_at: null }).eq("id", lead.id).eq("remeasure_results_sent_at", nowIso);
    await reportOnceAnHour(service, "remeasure_results_held", lead.id, `email failed: ${error}`, { remeasure_audit_id: audit.id, kind: "email_failed", to });
    await emailOperator(`FOUR-WEEK RESULTS HELD — ${businessName}`, [`Resend refused the results email to ${to}: ${error}. The stamp was cleared; nothing has gone to the client.`]);
    return { kind: "held", reason: `email failed: ${error}` };
  }
  /* ══ THE SUBSCRIPTION IS NOT CREATED HERE ANY MORE ═══════════════════════════════════════════
     Since 2026-09-18 the stripe-webhook creates it at sign-up (_shared/delayed-subscription.ts). This
     sender only READS it. A current-terms client with NO subscription (signed up before that change,
     or the sign-up creation failed) will never be billed automatically, so Paul is told — and the
     email above named no billing date for them. Non-fatal: the client already has their results. */
  /* A plan paid in full has no monthly, so no subscription and no Payment Start Date is right, not an alarm. Asked positively: an unknown plan still alerts. */
  const planId = (lead as { payment_plan?: string | null }).payment_plan;
  const noMonthlyPlan = isPaymentPlan(planId) && PAYMENT_PLAN_SPEC[planId].monthlyGbp === 0;
  const subscription = (lead.stripe_subscription_id ?? "").trim()
    ? { kind: "exists", id: lead.stripe_subscription_id, status: lead.subscription_status, billing_starts: billingStartIso }
    : { kind: noMonthlyPlan ? "not_needed" : "missing" };
  if (subscription.kind === "missing") {
    await reportOnceAnHour(service, "delayed_subscription_missing", lead.id, "no Stripe subscription on record at results time", { remeasure_audit_id: audit.id, sent_at: nowIso, has_customer: !!lead.stripe_customer_id });
    await emailOperator(`MONTHLY NOT SET UP — ${businessName}`, [
      `The four-week results for <b>${businessName}</b> WERE sent, and the client has them.`,
      `There is no Stripe subscription on record for them, so no monthly payment will be taken unless you set it up by hand. The email named no billing date.`,
    ]);
  }

  await service.from("client_error_reports").insert({ error_id: "remeasure_results_sent", context: { lead_id: lead.id, remeasure_audit_id: audit.id, to, provider_message_id: providerMessageId, at: nowIso, went_up: copy.wentUp, subscription } });
  /* ══ v3: SET THE PAYMENT START DATE IN STRIPE NOW THAT THE RESULTS DATE EXISTS ════════════════════════
     Only after Resend accepted the email (the stamp stands). schedulePaymentStart re-derives the date
     from the stored facts, refuses anything inside the Refund Window, and records it only when Stripe's
     read-back agrees. A failure is Paul's action on the client page — Stripe stays on its hold, so the
     only possible error is charging LATE, never early. */
  if (v3Terms && !noMonthlyPlan) {
    try {
      const sched = await schedulePaymentStart(service, lead.id, null);
      if (sched.kind !== "scheduled") {
        await reportOnceAnHour(service, "payment_start_not_scheduled", lead.id, sched.reason, { remeasure_audit_id: audit.id, kind: sched.kind });
        await emailOperator(`PAYMENT START NOT SET — ${businessName}`, [
          `The results for <b>${businessName}</b> were sent. Their first monthly payment should start on ${v3StartDay ?? "(unknown)"}, but Stripe was not updated: ${sched.reason}`,
          "Nothing will be charged early. Open the client's page and press Set Payment Start Date.",
        ]);
      }
    } catch (e) {
      await reportOnceAnHour(service, "payment_start_not_scheduled", lead.id, e instanceof Error ? e.message : String(e), { remeasure_audit_id: audit.id });
    }
  }
  return { kind: "sent", to, providerMessageId };
}

/* ══ THE HELD-RESULTS SWEEP (2026-10-04, Session C C-10) ════════════════════════════════════════════
   🔴 maybeSendRemeasureResults had ONE caller — the moment a replay run finished. Every hold was
   therefore final: a result held while the copy was unapproved (or for any other reason) was never
   looked at again, even after the reason went away, and without the stamp the client's /results link
   answers "unavailable".
   ⛔ This sweep re-offers every unsent, frozen, pointed-at replay to the SAME claim-first sender, so the
   once-only stamp, the copy gate, the terms gate and the ended-client refusal all still apply. Quiet:
   a hold that is already recorded is not emailed again. Bounded per call. */
export const RESULTS_SWEEP_EVERY_MS = 15 * 60_000;
/** Due on the first tick of each RESULTS_SWEEP_EVERY_MS window (each tick is a fresh isolate). */
export const resultsSweepDue = (nowMs: number, tickMs = 30_000) => (nowMs % RESULTS_SWEEP_EVERY_MS) < tickMs;

export async function sweepUnsentRemeasureResults(service: Client, limit = 5): Promise<Array<{ auditId: string; outcome: RemeasureSendOutcome }>> {
  const { data, error } = await service.from("outreach_leads")
    .select("id, remeasure_audit_id")
    .not("remeasure_audit_id", "is", null)
    .filter("remeasure_results_sent_at", "is", null)
    .filter("service_terminated_at", "is", null)
    .order("remeasure_due_date", { ascending: true })
    .limit(limit);
  if (error) { console.warn("[remeasure-results] sweep read skipped:", error.message); return []; }
  const out: Array<{ auditId: string; outcome: RemeasureSendOutcome }> = [];
  for (const l of (data ?? []) as Array<{ id: string; remeasure_audit_id: string }>) {
    try {
      out.push({ auditId: l.remeasure_audit_id, outcome: await maybeSendRemeasureResults(service, l.remeasure_audit_id, { quietHold: true }) });
    } catch (e) {
      console.error(`[remeasure-results] sweep error for lead ${l.id}:`, e instanceof Error ? e.message : String(e));
    }
  }
  return out;
}
