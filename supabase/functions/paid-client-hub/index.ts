import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { isServiceEndReason, type ServiceEndReason } from "../../../src/lib/serviceEnd.ts";
import { clientContract } from "../../../src/lib/clientContract.ts";
import { PRESALE_LEAD_COLUMNS, PRESALE_ONBOARDING_COLUMNS, presaleView } from "../_shared/presale-baseline.ts";
import { attachPersistedQueueProgress } from "../../../src/lib/baselineProgress.ts";
import { isUpstreamOutage } from "../_shared/operator-auth.ts";
import { refusalBody, requireAdmin } from "../_shared/access.ts";
import { renderWelcomePack } from "../_shared/welcome-pack-render.ts";
import { welcomePackReadiness, welcomePackUrl } from "../../../src/lib/welcomePackData.ts";
import { sendableEmail, welcomePackEmail, WELCOME_PACK_FROM, WELCOME_PACK_REPLY_TO } from "../../../src/lib/welcomePackEmail.ts";
import { decideWelcomePackWhatsApp, welcomePackGreeting, welcomePackWhatsAppText, WELCOME_PACK_TEMPLATE_NAME, WELCOME_PACK_TEMPLATE_WIRED } from "../../../src/lib/welcomePackWhatsApp.ts";
import { checkOptedOut, checkWrongNumber } from "../_shared/suppression.ts";
import { replyWindowOpenNow } from "../_shared/inbox-schedule.ts";
import { buildReportData, seoStyleForAudit, type QueueRow, type RunRow } from "../../../src/lib/auditReport.ts";
import { isAggregatorUrl } from "../_shared/aggregators.ts";
import { normaliseWebsiteBuild } from "../../../src/lib/websiteBuildState.ts";
import { websiteBuildSaveRefusal } from "../../../src/lib/websiteLaunch.ts";
import { websiteServiceRoute } from "../../../src/lib/websiteRoute.ts";
import { domainAuthority, domainInputFromRow, DOMAIN_REASON_TEXT, DOMAIN_ROW_COLUMNS } from "../../../src/lib/domainAuthority.ts";
import { isPaidClient, paidClientSource, PAID_CLIENT_OR_FILTER } from "../../../src/lib/paidClient.ts";
import { summariseLeadCrawl, LEAD_CRAWL_SUMMARY_COLUMNS, type LeadCrawlRowLike, type CrawlJobLike } from "../../../src/lib/leadCrawlSummary.ts";
import { cleanCounts, progressLabel, type JobStatus } from "../../../src/lib/crawlJob.ts";
import { answerProblems, buildOnboardingPatch, changedOnboardingPatch, cleanAnswers, consentsCleared, leadPatchFromAnswers } from "../../../src/lib/manualOnboarding.ts";
import { alertContractAnswer } from "../_shared/contract-alert.ts";
import { contractAlertAnswer } from "../../../src/lib/contractAlert.ts";
import { cellNamed } from "../../../src/lib/namedSignal.ts";
import { strictNamed } from "../../../src/lib/strictName.ts";
import { guaranteeIdentityFor } from "../../../src/lib/auditVerdict.ts";
import { loadClientSetup, loadClientSetups, recordFirstContact, recordLeadEvent, submitForDelivery, SETUP_LEAD_COLUMNS, type ClientSetup } from "../_shared/client-setup.ts";
import { agreementRouteLock, maySetAgreementRoute, resolveAgreementRoute } from "../../../src/lib/agreementRoute.ts";
import { signedAgreementRecord, type TermsLite } from "../../../src/lib/signedAgreement.ts";
import { carriesMoney, clientClosed } from "../../../src/lib/paymentState.ts";
import { sendOperatorAlert } from "../_shared/operator-alert.ts";
import { handoffPrefill, handoffWithPrefill, type SalesHandoffRecord } from "../../../src/lib/salesHandoff.ts";
import { cleanAnswers as cleanQuickClose } from "../../../src/lib/quickClose.ts";
import { FINDABLE_OPTIMISE_TOTAL_PAYMENTS, serviceRouteForTotal, serviceRouteFromRow } from "../../../src/lib/findableOffer.ts";
import { agreementUrl, AGREEMENT_COPY_TO_PAUL } from "../../../src/lib/clientAgreement.ts";
import { ACCEPTANCE_COLUMNS, agreementPdfForRow } from "../_shared/client-agreement.ts";
import { weeklyStart } from "../../../src/lib/weeklyCheck.ts";
import { loadQaExclusions, qaEmailHold } from "../_shared/qa-guard.ts";
import { saleCreditOf } from "../../../src/lib/saleAttribution.ts";
import { accessDateEmail, appendTermsEvent, loadTimelineFacts, schedulePaymentStart, sendAccessDateEmail, todayUk } from "../_shared/client-terms.ts";
import { CONTINUING_SERVICE_AUTOMATION, GUARANTEE_CEASED_REASONS, RESULTS_TARGET_DAYS, accessReadiness, addDays, isV7Terms, isV8Terms, timelineView, ukDay, type AccessItem, type GuaranteeCeasedReason } from "../../../src/lib/clientTimeline.ts";
import { clientContactRoutes, clientInfoRequestView, clientItems, missingInformation, sellerAskState, sellerItems, cleanInfoKeys, gatherKnown, patchForCandidate, type MissingInfoItem } from "../../../src/lib/clientMissingInfo.ts";
import { whatsAppCapabilityOf } from "../../../src/lib/whatsAppCapability.ts";
import { toWhatsAppDigits } from "../../../src/lib/waNumber.ts";
import { serviceWindowState } from "../../../src/lib/serviceWindow.ts";
import { newestRequestFor, requestClientInfo } from "../_shared/client-info-request.ts";
import { intakeView, queueIntake, runClientIntake } from "../_shared/client-intake.ts";
import { applyOverride, cleanOverrides, isIntakeFieldKey, INTAKE_FIELDS, type OverrideAction } from "../../../src/lib/clientIntake.ts";
import { cleanSellerClientInfo } from "../../../src/lib/clientMissingInfo.ts";
import { handoffSummaryLines } from "../../../src/lib/salesHandoff.ts";
import { LINK_COLUMNS, loadOnboardingContext, makeOnboardingLink, ONBOARDING_REFUSAL_TEXT, openLinkFor, revokeOnboardingLink } from "../_shared/client-onboarding.ts";
import { isGapQuestion, onboardingColumnLabel, onboardingFormUrl, onboardingMessage, onboardingPreview } from "../../../src/lib/clientOnboardingForm.ts";
import { decideLinkRoute, type ConversationFacts } from "../../../src/lib/paymentLinkRoute.ts";
import { ONBOARDING_TEMPLATE_NAME, templateSendState } from "../../../src/lib/whatsappLinkTemplates.ts";
import { templateAvailability } from "../_shared/template-status.ts";
import { readRecentClientReplies } from "../_shared/client-whatsapp-facts.ts";
import { paidMode } from "../_shared/protection.ts";

/* THE OFFICIAL BASELINE'S VISIBILITY, for the client summary (2026-09-30): answers naming the business
   over the FROZEN runs (usable runs, run_number order, the first baseline_target_runs — the same runs
   the freeze snapshot used), ChatGPT + Gemini, with the report's ruler (cellNamed + the business,
   trade and town). expected = questions × runs × 2. Display only — it decides nothing. */
const SUMMARY_ENGINES = ["chatgpt", "gemini"];
// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;
// deno-lint-ignore no-explicit-any
async function baselineVisibility(service: any, audit: Record<string, unknown>, runs: Array<Record<string, unknown>>) {
  if (!audit?.baseline_completed_at) return null;
  const target = Number(audit.baseline_target_runs ?? 3) || 3;
  const frozen = runs.filter((r) => r.status === "complete" || r.status === "capped")
    .sort((a, b) => Number(a.run_number) - Number(b.run_number)).slice(0, target);
  const ids = frozen.map((r) => String(r.id));
  if (!ids.length) return null;
  const rows: Array<{ run_id: string; question: string; result: Record<string, unknown> | null }> = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await service.from("ai_audit_queue").select("id,run_id,question,result").in("run_id", ids).order("id").range(from, from + 999);
    if (error) throw error;
    const batch = (data ?? []) as typeof rows;
    rows.push(...batch);
    if (batch.length < 1000) break;
  }
  const ctx = { businessName: text(audit.business_name), trade: text(audit.business_type) || null, town: text(audit.location_text) || null };
  /* A baseline created on rules v2 counts with the strict name match — the ruler its frozen snapshot and its day-28
     comparison use (docs/AUDIT_RULES.md "The guarantee count"). Older baselines: unchanged. */
  const strict = guaranteeIdentityFor(text(audit.created_at) || null, text(audit.business_name), text(audit.website));
  let named = 0, answered = 0;
  for (const r of rows) for (const e of SUMMARY_ENGINES) {
    const cell = (r.result ?? {})[e];
    if (!cell || typeof cell !== "object") continue;
    answered++;
    if (strict ? strictNamed(cell as never, strict) : cellNamed(cell as never, ctx)) named++;
  }
  return { named, answered, expected: rows.length * SUMMARY_ENGINES.length };
}

const corsHeaders = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
const text = (v: unknown) => typeof v === "string" ? v.trim() : "";
const array = (v: unknown) => Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").map((x) => x.trim()).filter(Boolean) : text(v).split(",").map((x) => x.trim()).filter(Boolean);

/* ⚠️ EVERY COLUMN HERE WAS READ BACK AGAINST THE LIVE SCHEMA (2026-09-22). The previous select
   named existing_url, recommendation and priority, none of which exist on client_pages; PostgREST
   refused the whole query with 42703 and, because the error was never read, the hub showed "No
   planned pages yet" for every client. */
const CLIENT_PAGES_COLUMNS = "id,status,primary_question,service,town";

/* ⚠️ READ BACK AGAINST THE LIVE SCHEMA 2026-09-22 (information_schema.columns), including
   `website_build`, which its own migration adds. */
const HUB_LEAD_COLUMNS =
  "id,business_name,address,search_location,derived_town,website,email,phone,contact_name,amount_paid,payment_date,status,next_action,next_action_date,next_action_time,baseline_audit_id,remeasure_audit_id,remeasure_due_date,delivery_checklist,category,search_keyword,services_included,delivery_ref,notes,delivery_notes,project_overview,project_status,paid_for,place_id,website_build,service_areas,website_control,website_control_note,lead_source,assigned_to_user_id,added_by_user_id,sold_by_user_id,sold_at,domain_control,service_terminated_at,service_termination_reason,service_termination_note,stripe_subscription_id,subscription_status,subscription_renews_at,contract_total_payments,payment_plan,client_contacted_at,client_contacted_via," +
  /* Client missing-info actions (2026-10-05): WhatsApp reachability for Contact client (whatsAppCapability.ts). Read back live. */
  "line_type,whatsapp_delivery_status,whatsapp_ever_delivered,country";

/* The handoff (2026-09-28, src/lib/handoffReadiness.ts): what Sales collected, who sold it, and whether
   Paul can start. The list reads the same readiness, so these columns ride on the list too. */
const HUB_LIST_COLUMNS =
  "id,business_name,address,search_location,derived_town,website,email,phone,contact_name,amount_paid,payment_date,status,next_action,next_action_date,next_action_time,baseline_audit_id,remeasure_audit_id,remeasure_due_date,delivery_checklist,services_included,service_areas,website_control,assigned_to_user_id,sold_by_user_id,service_terminated_at,stripe_subscription_id,subscription_status,subscription_renews_at,contract_total_payments,payment_plan";
/* The prospect audits a paid client arrives with: the hook / quick check / free check. Never a baseline,
   a measurement, Discovery or a replay (those are delivery, shown elsewhere on the hub). */
const PROSPECT_AUDIT_PURPOSES = ["audit", "free_check"];
/* 2026-12-03: a client sold on a wider check has no hook, so the newest of these stands in (src/lib/earlierAudits.ts). */
const WIDER_PRESALE_PURPOSES = ["discovery", "targeted"];
/* What a salesperson recorded about the conversation: the context Paul needs to pick it up. */
const HANDOFF_ACTIVITY_KINDS = ["note", "call_outcome", "contact_logged", "report_link", "stage_changed", "call_booked", "website_control_set", "lead_added"];

/* The onboarding answers Section 5 and the rebuild prompt read. Everything added here is a fact the
   CLIENT stated; nothing is derived and nothing is operator workflow. */
const HUB_ONBOARDING_COLUMNS =
  "id,business_name,business_website,confirmed_location,business_address,services,services_list,areas_list,areas_wanted,contact_name,contact_email,confirmed_phone,baseline_status,baseline_questions,baseline_approved_at,website_route,domain_status,access_status,client_source,audit_id,standout,accreditations,must_not_say,website_platform,website_platform_other,willing_to_migrate,competitor_name,gbp_consent,gbp_exists,gbp_status,gbp_verified,gbp_manager_email,incomplete,status,website_manager,website_manager_email,website_addon,plan_tier,operator_edited_at,domain_owned,domain_access,domain_third_party,site_rights,authority_confirmed,dns_permission,materials_confirmed,domain_escalated_at," +
  /* wave 1 integration: Workstream 4 service truth for Website Build (migration 20261007040100 — run it first). */
  "services_not_offered," +
  /* v1-onboarding-to-audit (migration 20261215090000 — run it first): what they don't want pushed, the area they cover. */
  "services_not_wanted,coverage_area,top_requests," +
  /* The simple findable.live onboarding (migration 20261103090000 — run it first): design choice, agency contract end, access tick. */
  "design_choice,agency_contract_ends,access_ack_at,agency_contract";

/* `audit_purpose` is why this list grew: welcomePackReadiness ASSERTS the purpose of the row rather
   than trusting the claim trigger that set baseline_audit_id (CLAUDE.md §4 — test the property). */
const HUB_AUDIT_COLUMNS =
  "id,baseline_completed_at,short_code,created_at,audit_purpose,business_name,business_type,location_text,specialism,website,has_website,baseline_target_runs,is_measurement";

/* ⛔ THE SAVED SHAPE IS AN ALLOWLIST, NOT WHATEVER THE BROWSER SENDS. website_build is a jsonb
   column; normaliseWebsiteBuild (src/lib/websiteBuildState.ts — the same module the browser reads
   with) keeps only known keys, enumerated tokens and capped lengths/counts, so a client could not
   post an arbitrary object into it and a paste cannot bloat the row. */

/** The completed baseline's report payload, built with the SAME shared logic the client report and
 *  the welcome pack use — so the rebuild prompt's figures cannot disagree with the report Paul sends.
 *  Paginated: PostgREST truncates silently at db-max-rows. */
// deno-lint-ignore no-explicit-any
async function buildBaselineReport(service: any, audit: Record<string, unknown>, lead: Record<string, unknown>) {
  const { data: run } = await service.from("ai_audit_runs")
    .select("id, audit_id, run_number, status, mention_rate, results, created_at")
    .eq("audit_id", audit.id).order("run_number", { ascending: false }).limit(1).maybeSingle();
  if (!run) return null;
  const { data: allRuns } = await service.from("ai_audit_runs").select("id").eq("audit_id", audit.id);
  const runIds = ((allRuns ?? []) as Array<{ id: string }>).map((r) => r.id);
  const rows: QueueRow[] = [];
  const page = 1000;
  for (let from = 0; ; from += page) {
    const { data, error } = await service.from("ai_audit_queue").select("id, question, status, result")
      .in("run_id", runIds.length ? runIds : [run.id]).order("id").range(from, from + page - 1);
    if (error) throw error;
    const batch = (data ?? []) as QueueRow[];
    rows.push(...batch);
    if (batch.length < page) break;
  }
  const ownWebsite = text(audit.website) || text(lead.website);
  const report = buildReportData(rows, run as RunRow, {
    businessName: text(audit.business_name),
    businessType: text(audit.business_type),
    locationText: text(audit.location_text),
    specialisms: text(audit.specialism),
    isAggregatorUrl,
    ownWebsite,
    hasWebsite: ownWebsite ? true : (lead.place_id ? false : null),
    auditCreatedAt: (audit as { created_at?: string | null }).created_at ?? null,
    seoStyle: seoStyleForAudit(audit.baseline_target_runs, audit.is_measurement),
  });
  /* ⛔ NEVER the internal view. Winnability must not leave the report module even into a prompt that
     an operator reads — the prompt is pasted into another agent's context and travels. */
  if (report) report.internal = false;
  return report;
}

/** The one onboarding row a paid client's answers live on: the newest PAID row, else the newest row
 *  of any status for the lead (a customer who started onboarding and was then marked paid by hand). */
// deno-lint-ignore no-explicit-any
/** The lead's newest crawl job with its live counts — read only. */
// deno-lint-ignore no-explicit-any
async function latestCrawlJob(service: any, leadId: string): Promise<CrawlJobLike | null> {
  const { data: job } = await service.from("crawl_jobs").select("id,status,started_at,completed_at")
    .eq("lead_id", leadId).order("started_at", { ascending: false }).limit(1).maybeSingle();
  if (!job) return null;
  const { data: raw } = await service.rpc("crawl_job_counts", { p_job: job.id });
  const counts = cleanCounts(raw);
  return { ...job, counts, label: progressLabel(job.status as JobStatus, counts) };
}

/** The job whose rows are the lead's CURRENT inventory: the one its canonical crawl row names, else
 *  its newest finished job. */
// deno-lint-ignore no-explicit-any
async function inventoryJobId(service: any, leadId: string): Promise<string | null> {
  const { data: row } = await service.from("lead_crawl_checks").select("job_id").eq("lead_id", leadId).maybeSingle();
  if (row?.job_id) return row.job_id as string;
  const { data: job } = await service.from("crawl_jobs").select("id").eq("lead_id", leadId)
    .in("status", ["complete", "complete_with_failures"]).order("completed_at", { ascending: false }).limit(1).maybeSingle();
  return (job?.id as string | undefined) ?? null;
}

async function onboardingRowFor(service: any, leadId: string): Promise<Record<string, any> | null> {
  const { data: paid, error } = await service.from("onboarding_responses").select(HUB_ONBOARDING_COLUMNS)
    .eq("lead_id", leadId).eq("status", "paid").order("updated_at", { ascending: false }).limit(1).maybeSingle();
  if (error) throw error;
  if (paid) return paid;
  const { data: latest, error: latestErr } = await service.from("onboarding_responses").select(HUB_ONBOARDING_COLUMNS)
    .eq("lead_id", leadId).order("updated_at", { ascending: false }).limit(1).maybeSingle();
  if (latestErr) throw latestErr;
  return latest ?? null;
}

/** The pre-sale baseline for the hub (its own narrow reads: the hub's column lists stay as they are). */
// deno-lint-ignore no-explicit-any
async function hubPresaleView(service: any, leadId: string, onboardingId: string) {
  try {
    const [l, o] = await Promise.all([
      service.from("outreach_leads").select(PRESALE_LEAD_COLUMNS).eq("id", leadId).maybeSingle(),
      service.from("onboarding_responses").select(PRESALE_ONBOARDING_COLUMNS).eq("id", onboardingId).maybeSingle(),
    ]);
    if (l.error) throw l.error;
    if (o.error) throw o.error;
    return l.data ? await presaleView(service, l.data, o.data) : null;
  } catch (e) {
    console.error("[paid-client-hub] pre-sale baseline not read:", (e as { message?: string })?.message ?? e);
    return null;
  }
}

/** Everything the handoff needs beyond the lead + onboarding rows, for MANY leads in three reads. */
// deno-lint-ignore no-explicit-any
async function handoffEvidenceFor(service: any, leadIds: string[]) {
  const ids = leadIds.length ? leadIds : ["00000000-0000-0000-0000-000000000000"];
  const [ob, crawls, audits] = await Promise.all([
    service.from("onboarding_responses").select("lead_id,updated_at," + HUB_ONBOARDING_COLUMNS).in("lead_id", ids).order("updated_at", { ascending: false }),
    service.from("lead_crawl_checks").select("lead_id").in("lead_id", ids),
    service.from("ai_audits").select("id,lead_id,short_code,created_at,audit_purpose").in("lead_id", ids)
      .is("archived_at", null).or("audit_purpose.is.null," + [...PROSPECT_AUDIT_PURPOSES, ...WIDER_PRESALE_PURPOSES].map((p) => "audit_purpose.eq." + p).join(","))
      .order("created_at", { ascending: false }),
  ]);
  if (ob.error) throw ob.error;
  if (crawls.error) throw crawls.error;
  if (audits.error) throw audits.error;
  /* The onboarding row per lead: the newest PAID one, else the newest of any status (as onboardingRowFor). */
  const onboardingByLead = new Map<string, Record<string, unknown>>();
  for (const r of (ob.data ?? []) as Array<Record<string, unknown>>) {
    const k = String(r.lead_id); const cur = onboardingByLead.get(k);
    if (!cur || (cur.status !== "paid" && r.status === "paid")) onboardingByLead.set(k, r);
  }
  const crawled = new Set(((crawls.data ?? []) as Array<{ lead_id: string }>).map((r) => r.lead_id));
  const auditByLead = new Map<string, Record<string, unknown>>();
  const wider = (a: Record<string, unknown>) => WIDER_PRESALE_PURPOSES.includes(String(a.audit_purpose ?? ""));
  for (const a of (audits.data ?? []) as Array<Record<string, unknown>>) {
    const cur = auditByLead.get(String(a.lead_id));
    if (!cur || (wider(cur) && !wider(a))) auditByLead.set(String(a.lead_id), a);
  }
  return { onboardingByLead, crawled, auditByLead };
}

/** The payment ledger rows for many leads, in one read (the contract summary counts payments made). */
// deno-lint-ignore no-explicit-any
async function ledgerFor(service: any, leadIds: string[]): Promise<Map<string, Array<{ kind: string; status: string; amount_gbp: number | string }>>> {
  const out = new Map<string, Array<{ kind: string; status: string; amount_gbp: number | string }>>();
  if (!leadIds.length) return out;
  const { data, error } = await service.from("payment_ledger").select("lead_id,kind,status,amount_gbp").in("lead_id", leadIds).order("id");
  if (error) throw error;
  for (const r of (data ?? []) as Array<{ lead_id: string; kind: string; status: string; amount_gbp: number | string }>) {
    const a = out.get(r.lead_id); if (a) a.push(r); else out.set(r.lead_id, [r]);
  }
  return out;
}

/** The setup checklist + stage, in the shape the list card and the client page draw (one shape). */
function setupView(s: ClientSetup) {
  const r = s.readiness;
  return {
    ready: r.ready, label: r.label, missing: r.missing, done: r.done, total: r.total, waiting_on: r.waitingOn,
    stage: s.stage.stage, stage_label: s.stage.stageLabel, state: s.stage.state, state_label: s.stage.stateLabel, next: s.stage.next,
    /* Paul owns first contact after payment (src/lib/firstContact.ts): owed / overdue + the due day. */
    first_contact: s.stage.firstContact,
  };
}

/* The delivery workflow's History on the client page: the handoff kinds above plus the delivery events. */
const DELIVERY_ACTIVITY_KINDS = ["payment_received", "handoff_saved", "onboarding_submitted", "delivery_submitted", "discovery_run", "baseline_approved", "baseline_run", "build_started", "launched", "crawl_run", "audit_run",
  /* Client missing-info actions (2026-10-05). */
  "client_info_requested", "client_info_answered", "client_contact_opened",
  /* Paid client auto-intake (2026-10-06): sent to Paul, the intake finished, Paul's fact decisions; details_set
     is what the intake (or Find what we already have) filled in. */
  "handoff_sent", "client_intake", "client_fact_set", "details_set",
  /* The onboarding link and WhatsApp facts (2026-10-07). */
  "onboarding_link_sent", "onboarding_form_submitted", "whatsapp_facts_found"];

/* ══ MISSING INFORMATION: who can answer it, the request to the seller, and how to reach the client ══
   (2026-10-05, src/lib/clientMissingInfo.ts — every decision is there). Read only. */
// deno-lint-ignore no-explicit-any
async function missingInfoFor(service: any, L: Record<string, unknown>, setup: ClientSetup, names: Map<string, string>, nowMs = Date.now()) {
  const items: MissingInfoItem[] = missingInformation(setup.readiness);
  const soldBy = typeof L.sold_by_user_id === "string" && L.sold_by_user_id ? L.sold_by_user_id : null;
  let sellerActive: boolean | null = null;
  if (soldBy) {
    const [tm, role] = await Promise.all([
      service.from("team_members").select("status").eq("user_id", soldBy).maybeSingle(),
      service.from("user_roles").select("role").eq("user_id", soldBy).eq("role", "sales").maybeSingle(),
    ]);
    /* ⛔ Unknown is not active: an unreadable status never lets a request go to someone who left. */
    sellerActive = tm.error || role.error ? null : (tm.data?.status === "active" && role.data?.role === "sales");
  }
  const closed = !!clientClosed(L as never);
  const ask = sellerAskState({ applies: setup.handoffApplies, soldByUserId: soldBy, sellerActive, closed, items });
  /* A failed read never fails the client page: the screen offers no Ask while it cannot see whether one
     is already outstanding (request_read_failed). */
  let newest: Awaited<ReturnType<typeof newestRequestFor>> = null, requestReadFailed = false;
  try { newest = await newestRequestFor(service, String(L.id)); }
  catch (e) { requestReadFailed = true; console.error("[paid-client-hub] client_info_requests read failed:", (e as { message?: string })?.message ?? e); }
  /* The client's own details first (the ranked rule: onboarding > lead), then the lead's. */
  const ob = (setup.onboarding ?? {}) as Record<string, unknown>;
  const phone = text(ob.confirmed_phone) || text(L.phone);
  const email = text(ob.contact_email) || text(L.email);
  const digits = toWhatsAppDigits(phone, (L.country as string | null) ?? null);
  /* A conversation = any message to or from them, by lead or by their number (the Inbox's own match). */
  const msgOr = digits ? `lead_id.eq.${L.id},phone.eq.${digits}` : `lead_id.eq.${L.id}`;
  const [anyMsg, lastIn] = await Promise.all([
    service.from("whatsapp_messages").select("id").or(msgOr).limit(1),
    service.from("whatsapp_messages").select("created_at").or(msgOr).eq("direction", "inbound").order("created_at", { ascending: false }).limit(1),
  ]);
  const conversation = !anyMsg.error && Array.isArray(anyMsg.data) && anyMsg.data.length > 0;
  const lastInboundAt = (!lastIn.error && Array.isArray(lastIn.data) && lastIn.data[0]?.created_at) || null;
  const capability = whatsAppCapabilityOf(L as never);
  return {
    items,
    seller_items: sellerItems(items).map((x) => x.key),
    client_items: clientItems(items).map((x) => x.key),
    ask: { state: ask, seller_name: soldBy ? names.get(soldBy) ?? "A teammate" : null },
    request: clientInfoRequestView(newest, nowMs),
    request_read_failed: requestReadFailed,
    contact: {
      routes: clientContactRoutes({ phone, email, capability, conversation }),
      conversation, window_open: serviceWindowState(lastInboundAt, nowMs).open, capability,
      contact_name: text(ob.contact_name) || text(L.contact_name) || null,
    },
  };
}

// deno-lint-ignore no-explicit-any
async function teamNames(service: any): Promise<Map<string, string>> {
  const { data } = await service.from("team_members").select("user_id,display_name");
  return new Map(((data ?? []) as Array<{ user_id: string; display_name: string | null }>).map((t) => [t.user_id, t.display_name ?? "A teammate"]));
}

/* ══ THE LIST'S OVERLAYS (2026-10-06, paid client auto-intake) ═══════════════════════════════════════
   Status read BESIDE the client list, never a second client list: the intake state of each member, and the
   handoffs a salesperson SENT for a lead that has not paid yet ("Awaiting payment"). Membership stays the one
   outreach_leads read in `list`. A failed read shows no chip / no awaiting card, never an error page. */
// deno-lint-ignore no-explicit-any
async function listOverlays(service: any, userId: string, memberIdList: string[]) {
  const memberIds = new Set(memberIdList);
  const [intakes, sends] = await Promise.all([
    service.from("client_intake").select("lead_id,status,summary").in("lead_id", memberIdList.length ? memberIdList : ["00000000-0000-0000-0000-000000000000"]),
    service.from("client_handoff_sends").select("lead_id,sent_at,sent_by_name,handoff").order("sent_at", { ascending: false }).limit(50),
  ]);
  const intakeBy = new Map<string, Record<string, unknown>>(((intakes.error ? [] : intakes.data ?? []) as Array<Record<string, unknown>>).map((r) => [String(r.lead_id), r]));
  let awaiting: Array<Record<string, unknown>> = [];
  const pendingSends = ((sends.error ? [] : sends.data ?? []) as Array<Record<string, unknown>>).filter((s) => !memberIds.has(String(s.lead_id)));
  if (pendingSends.length) {
    const { data: pl } = await service.from("outreach_leads").select("id,business_name,status,amount_paid,is_archived,service_terminated_at")
      .eq("user_id", userId).in("id", pendingSends.map((s) => String(s.lead_id)));
    const byId = new Map(((pl ?? []) as Array<Record<string, unknown>>).map((l) => [String(l.id), l]));
    awaiting = pendingSends.flatMap((s) => {
      const l = byId.get(String(s.lead_id));
      if (!l || l.is_archived === true || l.service_terminated_at || l.status === "refunded" || isPaidClient(l as never)) return [];
      return [{ lead_id: s.lead_id, business_name: l.business_name ?? null, sent_at: s.sent_at, sent_by: s.sent_by_name ?? null, lines: handoffSummaryLines(s.handoff as never) }];
    });
  }
  return { intakeBy, awaiting };
}

/* WHO SOLD IT, for display (saleCreditOf, the one rule). ⛔ A sale under attribution review, or not credited,
   names NOBODY — never the current owner (the old fallback). Only a client paid before the seller stamp existed
   (never decided) still shows the current owner, as before. */
function sellerShown(l: Record<string, unknown>): { id: string | null; pending: "awaiting_attribution" | "not_credited" | null } {
  const c = saleCreditOf({ leadSeller: (l.sold_by_user_id as string | null) ?? null, leadSoldAt: (l.sold_at as string | null) ?? null });
  if (c.kind === "seller") return { id: c.userId, pending: null };
  if (c.kind === "unstamped") return { id: (l.assigned_to_user_id as string | null) ?? null, pending: null };
  return { id: null, pending: c.kind };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ ok: false, error: "method_not_allowed" }, 405);
  try {
    /* The auth service not answering is 503 auth_unavailable, never 401 (_shared/operator-auth.ts). */
    /* ⛔ ADMIN ONLY (2026-09-27, multi-user): paid clients, delivery and money. A sales login is refused
       here whatever the screen shows. requireAdmin resolves the caller with the same operator-auth. */
    const gate = await requireAdmin(req, createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", { auth: { persistSession: false } }));
    if (!gate.ok) return json(refusalBody(gate), gate.status);
    const user = { id: gate.actor.id, email: gate.actor.email };
    const body = await req.json().catch(() => ({}));
    const action = text(body.action) || "list";
    const service = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", { auth: { persistSession: false } });

    if (action === "list") {
      const { data: leads, error } = await service.from("outreach_leads")
        .select(HUB_LIST_COLUMNS + "," + SETUP_LEAD_COLUMNS + ",is_archived")
        .eq("user_id", user.id).or(PAID_CLIENT_OR_FILTER).order("payment_date", { ascending: false });
      if (error) throw error;
      /* ⛔ A FINISHED QA FIXTURE IS NOT A CLIENT (2026-10-04, pre-sales certification). A QA lead that was
         paid by the simulated payment shows here while its test runs (session B must see it), and leaves
         the list the moment the test ends and it is archived — it is in metric_exclusions AND archived.
         A real archived client is untouched (no exclusion row). Display only: an unreadable exclusion
         list shows everything rather than hiding a real client. */
      let qaLeads: ReadonlySet<string> = new Set();
      try { qaLeads = (await loadQaExclusions(service)).leads; } catch (e) { console.error("[paid-client-hub] exclusions read failed (showing all):", (e as Error).message); }
      const visible = ((leads ?? []) as unknown as Array<Record<string, unknown>>).filter((l) => !(l.is_archived === true && qaLeads.has(String(l.id))));
      /* Membership is isPaidClient (src/lib/paidClient.ts): a recorded amount OR a status Paul set by
         hand. payment_source says which, so a hand-marked client is never shown as Stripe-paid. */
      const members = (visible as unknown as Array<Parameters<typeof isPaidClient>[0]>).filter(isPaidClient) as unknown as Array<Record<string, unknown>>;
      /* THE SETUP CHECKLIST + STAGE + ONE NEXT STEP (src/lib/handoffReadiness.ts + deliveryStage.ts, loaded
         by _shared/client-setup.ts — the same loader the new-client email uses). */
      const [setups, names, ledger, overlay] = await Promise.all([
        loadClientSetups(service, members), teamNames(service), ledgerFor(service, members.map((l) => String(l.id))),
        listOverlays(service, user.id, members.map((l) => String(l.id))),
      ]);
      const intakeBy = overlay.intakeBy;
      const awaiting = overlay.awaiting;
      const clients = members.map((l) => {
        const id = String(l.id);
        const s = setups.get(id)!;
        const seller = sellerShown(l);
        const soldBy = seller.id;
        // The list never ships the big jsonb blobs it only needed for the rule.
        const { website_build: _wb, sales_handoff: _sh, ...rest } = l;
        return {
          ...rest, payment_source: paidClientSource(l),
          handoff: setupView(s),
          sold_by_name: soldBy ? names.get(soldBy) ?? "A teammate" : null,
          seller_pending: seller.pending,
          contract: clientContract({ lead: l as Record<string, never>, onboarding: s.onboarding, ledger: ledger.get(id) ?? [] }),
          intake: intakeBy.has(id) ? { status: intakeBy.get(id)!.status, summary: intakeBy.get(id)!.summary ?? null } : null,
        };
      });
      return json({ ok: true, clients, handoffs_awaiting_payment: awaiting });
    }

    if (action === "matches") {
      const query = text(body.query);
      if (query.length < 2) return json({ ok: true, leads: [] });
      const { data, error } = await service.from("outreach_leads")
        .select("id,business_name,website,search_location,address,email,phone")
        .eq("user_id", user.id).ilike("business_name", `%${query}%`).limit(8);
      if (error) throw error;
      return json({ ok: true, leads: data ?? [] });
    }

    if (action === "get") {
      const leadId = text(body.lead_id);
      const { data: lead, error } = await service.from("outreach_leads")
        .select(HUB_LEAD_COLUMNS)
        .eq("id", leadId).eq("user_id", user.id).maybeSingle();
      if (error) throw error;
      if (!lead) return json({ ok: false, error: "client_not_found", detail: "This client is not in your paid-client list." }, 404);
      /* READ ONLY, and only the row this lead points at. The hub never resolves "the newest audit"
         and never creates anything: a Discovery scan on the same lead is invisible here by design,
         because outreach_leads.baseline_audit_id is set by the claim trigger on audit_purpose =
         'baseline' alone. */
      const { data: onboarding, error: onboardingErr } = await service.from("onboarding_responses")
        .select(HUB_ONBOARDING_COLUMNS)
        .eq("lead_id", leadId).eq("status", "paid").order("updated_at", { ascending: false }).limit(1).maybeSingle();
      if (onboardingErr) throw onboardingErr;
      /* No PAID row: did the customer start one that never reached paid (a client marked paid by
         hand)? Named, not used — the baseline reads paid rows only, so the hub says so and offers the
         manual form, which adopts that row rather than creating a second one. */
      let onboardingUnpaid: { id: string; status: string | null } | null = null;
      if (!onboarding) {
        const { data: other } = await service.from("onboarding_responses").select("id,status")
          .eq("lead_id", leadId).order("updated_at", { ascending: false }).limit(1).maybeSingle();
        onboardingUnpaid = (other as { id: string; status: string | null } | null) ?? null;
      }
      const auditId = (lead as Record<string, unknown>).baseline_audit_id as string | null;
      let audit: unknown = null, runs: Array<Record<string, unknown>> = [], pages: unknown[] = [];
      if (auditId) {
        const [a, r] = await Promise.all([
          service.from("ai_audits").select(HUB_AUDIT_COLUMNS).eq("id", auditId).maybeSingle(),
          /* ⚠️ ai_audit_runs has NO completed_at column (read back 2026-09-22). */
          service.from("ai_audit_runs").select("id,run_number,status,created_at").eq("audit_id", auditId).order("run_number"),
        ]);
        if (a.error) throw a.error;
        if (r.error) throw r.error;
        audit = a.data; runs = (r.data ?? []) as Array<Record<string, unknown>>;
        const ids = runs.map((run) => String(run.id)).filter(Boolean);
        if (ids.length) {
          const { data: queue, error: queueErr } = await service.from("ai_audit_queue").select("run_id,status").in("run_id", ids);
          if (queueErr) throw queueErr;
          runs = attachPersistedQueueProgress(runs, (queue ?? []) as Array<{ run_id: string; status: string | null }>);
        }
      }
      const p = await service.from("client_pages").select(CLIENT_PAGES_COLUMNS).eq("lead_id", leadId).order("created_at", { ascending: false });
      if (p.error) throw p.error;
      pages = p.data ?? [];
      /* THE LEAD'S ONE CRAWL ROW, READ — never run. Whatever screen started it (Outreach, Inbox, the
         lead popup, this hub, Website Build), this is the same row; only its summary travels, never
         the page-by-page evidence (the hub polls this action while a baseline runs). */
      const { data: crawlRow } = await service.from("lead_crawl_checks")
        .select(LEAD_CRAWL_SUMMARY_COLUMNS).eq("lead_id", leadId).maybeSingle();
      const crawlJob = await latestCrawlJob(service, leadId);
      const crawl = summariseLeadCrawl(crawlRow as LeadCrawlRowLike | null, crawlJob);
      /* ══ THE HANDOFF: who sold it, what Sales collected, READY TO START / MISSING INFORMATION ══════
         Read only. The readiness is DERIVED on every read (never stored) from the same rows the rest
         of the hub shows. The salesperson is sold_by_user_id, stamped once at payment by a trigger so
         a later reassignment never erases it; a client older than the stamp falls back to its owner. */
      /* The hub's baseline poller asks with handoff:false: the handoff does not move while a run
         drains, and every poll shares the ~10-connection API pool (CLAUDE.md §4). */
      if (body.handoff === false) {
        return json({ ok: true, client: { lead, onboarding: onboarding ?? null, onboarding_unpaid: onboardingUnpaid, audit, runs, pages, crawl, crawl_job: crawlJob } });
      }
      /* A full baseline measured before they paid, while there is no paid one yet. Read only; a failed read shows nothing. */
      const presale = auditId || !onboarding ? null : await hubPresaleView(service, leadId, String((onboarding as unknown as { id: string }).id));
      const visibility = audit ? await baselineVisibility(service, audit as Record<string, unknown>, runs) : null;
      /* What they bought: Findable Build / Optimise, payments made and remaining, the next charge. */
      const contract = clientContract({ lead: lead as Record<string, never>, onboarding: (onboarding ?? null) as Record<string, unknown> | null, ledger: (await ledgerFor(service, [leadId])).get(leadId) ?? [] });
      const L = lead as Record<string, unknown>;
      const [ev, names, act, hist, loaded] = await Promise.all([
        handoffEvidenceFor(service, [leadId]),
        teamNames(service),
        service.from("lead_activity").select("id,kind,body,data,actor_user_id,created_at").eq("lead_id", leadId)
          .in("kind", HANDOFF_ACTIVITY_KINDS).order("created_at", { ascending: false }).limit(25),
        service.from("lead_activity").select("id,kind,body,data,actor_user_id,created_at").eq("lead_id", leadId)
          .in("kind", DELIVERY_ACTIVITY_KINDS).order("created_at", { ascending: false }).limit(40),
        loadClientSetup(service, leadId),
      ]);
      if (act.error) throw act.error;
      if (hist.error) throw hist.error;
      /* ONE checklist rule for the list, this page, the email and Submit (_shared/client-setup.ts). */
      const setup = loaded!.setup;
      const readiness = setup.readiness;
      const nameOf = (id: unknown) => (typeof id === "string" && id ? names.get(id) ?? "A teammate" : null);
      /* The salesperson's handoff, with what the system already knew pre-filled (salesHandoff.ts). The
         saved answers win; the prefill is shown as a suggestion until the salesperson saves it. */
      const saved = (loaded!.lead.sales_handoff ?? null) as SalesHandoffRecord | null;
      const ob = setup.onboarding;
      const pre = handoffPrefill({
        quickClose: cleanQuickClose((ob?.quick_close as { answers?: unknown } | null)?.answers),
        route: serviceRouteFromRow(ob as never), websiteControl: (L.website_control as string | null) ?? null,
        hasWebsite: L.website ? true : null, contactName: (ob?.contact_name as string | null) ?? (L.contact_name as string | null) ?? null,
      });
      const salesHandoff = {
        applies: setup.handoffApplies,
        saved, fields: handoffWithPrefill(saved, pre.fields), prefilled: saved?.saved_at ? [] : pre.prefilled,
        saved_by: nameOf(saved?.saved_by), completed_at: saved?.completed_at ?? null,
        /* The last time anyone saved it (the seller's last update), for the Sales handoff panel. */
        saved_at: saved?.saved_at ?? null,
      };
      const missingInfo = await missingInfoFor(service, { ...L, ...loaded!.lead }, setup, names);
      const handoff = {
        readiness,
        setup: setupView(setup),
        missing_info: missingInfo,
        sales_handoff: salesHandoff,
        submitted_at: loaded!.lead.delivery_submitted_at ?? null,
        submitted_by: nameOf(loaded!.lead.delivery_submitted_by),
        onboarding_id: (ob?.id as string | undefined) ?? null,
        crawl_age_days: setup.crawlAgeDays,
        history: ((hist.data ?? []) as Array<Record<string, unknown>>).map((a) => ({ ...a, actor: nameOf(a.actor_user_id) ?? ((a.data as { source?: string } | null)?.source === "client" ? "Client" : "System") })),
        sold_by: nameOf(sellerShown(L).id),
        seller_pending: sellerShown(L).pending,
        sold_by_recorded: !!L.sold_by_user_id,
        sold_at: L.sold_at ?? null,
        owner_now: nameOf(L.assigned_to_user_id),
        added_by: nameOf(L.added_by_user_id),
        lead_source: L.lead_source ?? null,
        /* What Sales heard about the domain (A/B/C/D) — shown beside the client's own answers, never counted. */
        domain_control: L.domain_control ?? null,
        domain_escalated_at: (ev.onboardingByLead.get(leadId) as Record<string, unknown> | undefined)?.domain_escalated_at ?? null,
        terminated: L.service_terminated_at ? { at: L.service_terminated_at, reason: L.service_termination_reason, note: L.service_termination_note } : null,
        prospect_audit: ev.auditByLead.get(leadId) ?? null,
        activity: ((act.data ?? []) as Array<Record<string, unknown>>).map((a) => ({ ...a, actor: nameOf(a.actor_user_id) ?? "System" })),
      };
      /* THE AUTO-INTAKE (2026-10-06, _shared/client-intake.ts): the consolidated profile, DERIVED on this read
         from every source, plus the run state. A failure here never fails the client page. */
      let intake: Awaited<ReturnType<typeof intakeView>> = null;
      try { intake = await intakeView(service, leadId); }
      catch (e) { console.error("[paid-client-hub] intake view failed (non-blocking):", (e as { message?: string })?.message ?? e); }
      return json({ ok: true, client: { lead, onboarding: onboarding ?? null, onboarding_unpaid: onboardingUnpaid, audit, runs, pages, crawl, crawl_job: crawlJob, handoff, contract, baseline_visibility: visibility, presale, intake } });
    }

    /* ══ THE INTAKE ALONE (the card polls this while research runs — never the whole page) ═════════════ */
    if (action === "intake_view") {
      const leadId = text(body.lead_id);
      const { data: own, error: ownErr } = await service.from("outreach_leads").select("id").eq("id", leadId).eq("user_id", user.id).maybeSingle();
      if (ownErr) throw ownErr;
      if (!own) return json({ ok: false, error: "client_not_found", detail: "This client is not in your paid-client list." }, 404);
      return json({ ok: true, intake: await intakeView(service, leadId) });
    }

    /* ══ RE-RUN THE AUTOMATIC INTAKE (Paul's "Refresh research") ═════════════════════════════════════════
       Re-queues the ONE intake row and runs it now. It may start ONE more crawl, only if no recent full crawl
       of their site is on file (crawlPlan). Nothing paid, nothing sent. Refused for an ended client. */
    if (action === "intake_run") {
      const leadId = text(body.lead_id);
      const { data: own, error: ownErr } = await service.from("outreach_leads").select("id,amount_paid,status,service_terminated_at").eq("id", leadId).eq("user_id", user.id).maybeSingle();
      if (ownErr) throw ownErr;
      if (!own || !isPaidClient(own as never)) return json({ ok: false, error: "client_not_found", detail: "This client is not in your paid-client list." }, 404);
      if (clientClosed(own as never)) return json({ ok: false, error: "client_closed", detail: "This client's engagement has ended." }, 409);
      await queueIntake(service, leadId, "rerun");
      const out = await runClientIntake(service, leadId);
      return json({ ok: true, outcome: out, intake: await intakeView(service, leadId) });
    }

    /* ══ THE ONBOARDING FORM — ONLY WHAT'S MISSING (2026-10-07, _shared/client-onboarding.ts) ═════════════
       onboarding_view: what the client would be asked now (for their plan), the open link, the last answers and
       any conflicts, and how the link could reach them (paymentLinkRoute's rule). onboarding_link: make (or reuse;
       `fresh` replaces) the ONE open link. onboarding_revoke. onboarding_share: copy (recorded as copied, never
       sent) / WhatsApp in a conversation they replied to inside 24 h (send-whatsapp-message AS PAUL — its window,
       suppression and QA rules apply) / an approved template (none approved yet → refused). Never a payment. */
    if (action === "onboarding_view" || action === "onboarding_link" || action === "onboarding_revoke" || action === "onboarding_share" || action === "whatsapp_facts_read") {
      const leadId = text(body.lead_id);
      const { data: own, error: ownErr } = await service.from("outreach_leads").select("id,business_name,phone,country,contact_name,amount_paid,status,service_terminated_at").eq("id", leadId).eq("user_id", user.id).maybeSingle();
      if (ownErr) throw ownErr;
      if (!own || !isPaidClient(own as never)) return json({ ok: false, error: "client_not_found", detail: "This client is not in your paid-client list." }, 404);
      const closedNow = !!clientClosed(own as never);
      const conversationFacts = async (): Promise<ConversationFacts> => {
        const [inb, outb] = await Promise.all([
          service.from("whatsapp_messages").select("created_at").eq("lead_id", leadId).eq("direction", "inbound").order("created_at", { ascending: false }).limit(1),
          service.from("whatsapp_messages").select("created_at").eq("lead_id", leadId).eq("direction", "outbound").or("status.is.null,status.neq.failed").order("created_at", { ascending: true }).limit(1),
        ]);
        return { hasPhone: !!text(own.phone), lastInboundAt: ((inb.data ?? []) as Row[])[0]?.created_at as string ?? null, firstOutboundAt: ((outb.data ?? []) as Row[])[0]?.created_at as string ?? null };
      };
      const view = async () => {
        const ctx = await loadOnboardingContext(service, leadId);
        const open = await openLinkFor(service, leadId);
        const { data: last } = await service.from("client_onboarding_links").select(LINK_COLUMNS).eq("lead_id", leadId).not("submitted_at", "is", null).order("submitted_at", { ascending: false }).limit(1).maybeSingle();
        /* Meta's LIVE status of findable_onboarding (cached; never hard-coded) and Paul's link rule. */
        const tpl = await templateAvailability(service, ONBOARDING_TEMPLATE_NAME);
        const tplState = templateSendState(tpl, "onboarding");
        const route = decideLinkRoute(await conversationFacts(), { template: tplState });
        return {
          ok: true,
          refusal: closedNow ? "closed" : ctx?.refusal ?? null,
          refusal_text: closedNow ? ONBOARDING_REFUSAL_TEXT.closed : ctx?.refusal ? ONBOARDING_REFUSAL_TEXT[ctx.refusal] : null,
          route: ctx?.route ?? null,
          questions: ctx ? onboardingPreview(ctx.questions) : [],
          nothing_missing: !!ctx && !ctx.refusal && !ctx.questions.some(isGapQuestion),
          link: open ? {
            url: onboardingFormUrl(String(open.token)), created_at: open.created_at, first_opened_at: open.first_opened_at ?? null, last_opened_at: open.last_opened_at ?? null,
            open_count: open.open_count ?? 0, shared: open.shared ?? [], questions: ((open.questions ?? []) as Row[]).length,
          } : null,
          last_submitted: last ? {
            at: last.submitted_at, answers: last.answers ?? {},
            conflicts: ((last.conflicts ?? []) as Row[]).map((c) => ({ column: c.column, label: onboardingColumnLabel(String(c.column)), on_file: c.on_file, answered: c.answered })),
          } : null,
          send_route: { ...route, template: { name: ONBOARDING_TEMPLATE_NAME, status: tpl.status, category: tpl.category, checked_at: tpl.checked_at, label: tplState.label, sendable: tplState.sendable, say: tplState.say } },
          message: open ? onboardingMessage(own.contact_name as string | null, onboardingFormUrl(String(open.token))) : null,
        };
      };
      if (action === "onboarding_view") return json(await view());
      if (action === "whatsapp_facts_read") {
        /* Paul's button: read the client's newest unread WhatsApp replies for onboarding facts (a few pence at most;
           the emergency stop halts it like every paid call). Nothing is written to the client record directly. */
        if ((await paidMode(service)) === "all_stop") return json({ ok: false, error: "paused", detail: "Paid calls are paused (emergency stop)." }, 409);
        const r = await readRecentClientReplies(service, leadId, (own.business_name as string | null) ?? null);
        return json({ ok: true, ...r, intake: await intakeView(service, leadId) });
      }
      if (closedNow) return json({ ok: false, error: "client_closed", detail: ONBOARDING_REFUSAL_TEXT.closed }, 409);
      if (action === "onboarding_link") {
        const r = await makeOnboardingLink(service, leadId, user.id, { fresh: body.fresh === true });
        if (!r.ok) return json({ ok: false, error: r.error, detail: r.detail }, 409);
        return json(await view());
      }
      if (action === "onboarding_revoke") {
        await revokeOnboardingLink(service, leadId, user.id);
        return json(await view());
      }
      /* onboarding_share */
      const channel = text(body.channel);
      const open = await openLinkFor(service, leadId);
      if (!open) return json({ ok: false, error: "no_link", detail: "Make the onboarding link first." }, 409);
      const url = onboardingFormUrl(String(open.token));
      const share: Row = { channel, at: new Date().toISOString(), by: user.id };
      if (channel === "whatsapp" || channel === "whatsapp_template") {
        share.channel = "whatsapp";
        /* ⛔ ONE SEND OF THIS LINK unless Paul presses Resend. */
        const prior = ((open.shared ?? []) as Row[]).filter((s) => s.channel === "whatsapp" && s.status !== "failed");
        if (prior.length && body.resend !== true) return json({ ok: false, error: "already_sent", detail: "Already sent on WhatsApp. Press Resend if you really mean to send it again." }, 409);
        /* The APPROVED findable_onboarding template (Meta's live status), else a normal message only in a conversation
           they replied to inside 24 hours, else nothing (copy). */
        const tplState = templateSendState(await templateAvailability(service, ONBOARDING_TEMPLATE_NAME), "onboarding");
        const lr = decideLinkRoute(await conversationFacts(), { template: tplState });
        if (lr.route === "none") return json({ ok: false, error: lr.reason, detail: lr.say }, 409);
        /* THE CANONICAL SENDER, AS PAUL: its QA, suppression, phone (UK cold; AU and others only for replies) and template rules decide; the
           template's link and greeting are resolved THERE from this client's own open link. */
        const anon = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
        const res = await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/send-whatsapp-message`, {
          method: "POST", headers: { apikey: anon, Authorization: req.headers.get("authorization") ?? "", "Content-Type": "application/json" },
          body: JSON.stringify(lr.route === "whatsapp_template"
            ? { phone: own.phone, country: own.country ?? null, lead_id: leadId, template_name: ONBOARDING_TEMPLATE_NAME, ...(body.resend === true ? { allow_resend: true } : {}) }
            : { phone: own.phone, country: own.country ?? null, lead_id: leadId, body: onboardingMessage(own.contact_name as string | null, url) }),
        });
        const out = await res.json().catch(() => ({})) as Row;
        if (!res.ok || !out.ok) return json({ ok: false, error: String(out.error ?? "send_failed"), detail: String(out.reason ?? out.detail ?? "WhatsApp did not send it — copy the link instead.") }, 409);
        share.status = out.simulated ? "simulated" : String(out.status ?? "sent");
        share.template = lr.route === "whatsapp_template" ? ONBOARDING_TEMPLATE_NAME : null;
        share.resend = body.resend === true;
      } else if (channel !== "copy") return json({ ok: false, error: "bad_request" }, 400);
      const { error: sErr } = await service.from("client_onboarding_links").update({ shared: [...((open.shared ?? []) as Row[]), share].slice(-20) }).eq("id", open.id);
      if (sErr) console.error("[paid-client-hub] share not recorded:", sErr.message);
      await recordLeadEvent(service, leadId, "onboarding_link_sent", {
        actor: user.id, source: "admin",
        body: channel === "copy" ? "Onboarding link copied (to send by hand — not confirmed as sent)" : share.status === "simulated" ? "Onboarding link sent on WhatsApp (test mode — not delivered)" : share.template ? `Onboarding link sent on WhatsApp (template ${ONBOARDING_TEMPLATE_NAME})` : "Onboarding link sent on WhatsApp",
        data: { link_id: open.id, channel: share.channel, template: share.template ?? null, resend: body.resend === true, status: share.status ?? null },
      });
      return json(await view());
    }

    /* ══ PAUL'S DECISION ON ONE FACT (confirm / edit / reject / clear) ═══════════════════════════════════
       Stored in client_intake.overrides (applyOverride): a confirmed value outranks every source and no later
       research replaces it; a rejected value is never shown again. "confirm" without a value confirms what
       the profile shows NOW (re-derived here — never a value the screen sent). Confirming services / areas,
       or a website where none is on file, also writes the lead field the setup checklist reads. */
    if (action === "intake_fact") {
      const leadId = text(body.lead_id);
      const key = body.field;
      const act = text(body.fact_action) as OverrideAction;
      if (!isIntakeFieldKey(key) || !["confirm", "edit", "reject", "clear"].includes(act)) return json({ ok: false, error: "bad_request" }, 400);
      const { data: own, error: ownErr } = await service.from("outreach_leads").select("id,website,amount_paid,status,service_terminated_at").eq("id", leadId).eq("user_id", user.id).maybeSingle();
      if (ownErr) throw ownErr;
      if (!own || !isPaidClient(own as never)) return json({ ok: false, error: "client_not_found", detail: "This client is not in your paid-client list." }, 404);
      if (clientClosed(own as never)) return json({ ok: false, error: "client_closed", detail: "This client's engagement has ended." }, 409);
      const before = await intakeView(service, leadId);
      const field = before?.profile.find((f) => f.key === key);
      const def = INTAKE_FIELDS.find((f) => f.key === key)!;
      let value: string | null = null; let values: string[] | null = null;
      if (act === "edit") { value = typeof body.value === "string" ? body.value : null; values = Array.isArray(body.values) ? body.values as string[] : typeof body.value === "string" && def.kind === "list" ? body.value.split(/[,\n]/) : null; }
      else if (act === "confirm" || act === "reject") {
        /* Reject names a SOURCE's value by index (sources[i]); confirm takes the shown value. */
        const src = act === "reject" && Number.isInteger(body.source_index) ? field?.sources[Number(body.source_index)] : null;
        value = src ? src.value ?? null : field?.value ?? null; values = src ? src.values ?? null : field?.values ?? null;
      }
      if (!before) return json({ ok: false, error: "client_not_found" }, 404);
      const { data: rec } = await service.from("client_intake").select("overrides").eq("lead_id", leadId).maybeSingle();
      const r = applyOverride(cleanOverrides(rec?.overrides), key, act, { value, values, by: user.id, at: new Date().toISOString() });
      if (r.refused) return json({ ok: false, error: "refused", detail: r.refused }, 409);
      const { error: upErr } = await service.from("client_intake").upsert({ lead_id: leadId, overrides: r.next, updated_at: new Date().toISOString(),
        ...(rec ? {} : { status: "ready", trigger_source: "rerun" }) }, { onConflict: "lead_id" });
      if (upErr) return json({ ok: false, error: "not_saved", detail: "Not saved — try again." }, 500);
      /* Paul's confirmation of the lists / a missing website becomes the lead's own field (the checklist's source). */
      const confirmed = r.next[key]?.confirmed ?? null;
      if ((act === "confirm" || act === "edit") && confirmed) {
        const raw = key === "services" ? { services: confirmed.values } : key === "service_areas" ? { service_areas: confirmed.values } : key === "website" && !text(own.website) ? { website: confirmed.value } : null;
        if (raw) {
          const { patch } = cleanSellerClientInfo(raw, { website: (own.website as string | null) ?? null });
          if (Object.keys(patch).length) {
            const { error: lErr } = await service.from("outreach_leads").update(patch).eq("id", leadId);
            if (lErr) console.error("[paid-client-hub] confirmed fact not written to the lead:", lErr.message);
          }
        }
      }
      await recordLeadEvent(service, leadId, "client_fact_set", {
        actor: user.id, source: "admin",
        body: `${def.label}: ${act === "reject" ? "rejected" : act === "clear" ? "back to automatic" : "confirmed by Paul"}`,
        data: { field: key, action: act, value: confirmed?.value ?? value ?? null, values: confirmed?.values ?? values ?? null },
      });
      return json({ ok: true, intake: await intakeView(service, leadId) });
    }

    /* ══ ASK THE SALESPERSON FOR THE MISSING INFORMATION (2026-10-05, src/lib/clientMissingInfo.ts) ══════
       Re-derived on the SERVER from the checklist — never a list the screen sent. Only for another, active
       salesperson's sale (sellerAskState === 'ask'); one open request per client (the unique index), so a
       second press answers "already requested"; remind: true re-notifies only after the gap. */
    if (action === "request_client_info") {
      const leadId = text(body.lead_id);
      const { data: own, error: ownErr } = await service.from("outreach_leads").select(HUB_LEAD_COLUMNS).eq("id", leadId).eq("user_id", user.id).maybeSingle();
      if (ownErr) throw ownErr;
      if (!own) return json({ ok: false, error: "client_not_found", detail: "This client is not in your paid-client list." }, 404);
      const loaded = await loadClientSetup(service, leadId);
      if (!loaded) return json({ ok: false, error: "client_not_found", detail: "This client could not be found." }, 404);
      const names = await teamNames(service);
      const mi = await missingInfoFor(service, { ...(own as Record<string, unknown>), ...loaded.lead }, loaded.setup, names);
      if (mi.ask.state !== "ask") return json({ ok: false, error: "cannot_ask", state: mi.ask.state, detail: "There is no salesperson to ask for this client's missing information." }, 409);
      const keys = cleanInfoKeys(mi.seller_items);
      const out = await requestClientInfo(service, {
        leadId, businessName: (loaded.lead.business_name as string | null) ?? null, sellerId: String(loaded.lead.sold_by_user_id),
        actorId: user.id, actorName: names.get(user.id) ?? null, keys, remind: body.remind === true,
      });
      if (!out.ok) return json(out, 500);
      return json({ ok: true, outcome: out.outcome, seller_name: mi.ask.seller_name, request: clientInfoRequestView(out.request) });
    }

    /* ══ FIND WHAT WE ALREADY HAVE (Paul, 2026-10-05; src/lib/clientMissingInfo.ts gatherKnown) ══════════
       gather_known READS: for each missing item, what other forms, the website crawl, the salesperson's
       handoff and their Quick Close answers already hold — each source separately, labelled, never merged.
       apply_known WRITES ONE candidate Paul chose, by its id: the server gathers again and applies that
       candidate through the same allowlist the seller's save uses (cleanSellerClientInfo — four lead
       fields, only adds, a website only where none is on file). The browser never sends a value. */
    if (action === "gather_known" || action === "apply_known") {
      const leadId = text(body.lead_id);
      const { data: own, error: ownErr } = await service.from("outreach_leads").select("id,website,website_control,sales_handoff,service_terminated_at,status").eq("id", leadId).eq("user_id", user.id).maybeSingle();
      if (ownErr) throw ownErr;
      if (!own) return json({ ok: false, error: "client_not_found", detail: "This client is not in your paid-client list." }, 404);
      const loaded = await loadClientSetup(service, leadId);
      if (!loaded) return json({ ok: false, error: "client_not_found", detail: "This client could not be found." }, 404);
      const [rows, crawl] = await Promise.all([
        service.from("onboarding_responses").select("id,source,status,created_at,updated_at,services,services_list,areas_list,areas_wanted,business_website,confirmed_phone,contact_email").eq("lead_id", leadId).order("updated_at", { ascending: false }).limit(10),
        service.from("lead_crawl_checks").select("url,created_at,site:result->siteInfo").eq("lead_id", leadId).maybeSingle(),
      ]);
      if (rows.error) throw rows.error;
      const counted = loaded.setup.onboarding;
      const known = gatherKnown({
        missing: missingInformation(loaded.setup.readiness).map((x) => x.key),
        lead: own as { website?: string | null; website_control?: string | null },
        onboardingRows: (rows.data ?? []) as Array<Record<string, unknown>>,
        countedOnboardingId: (counted?.id as string | undefined) ?? null,
        crawl: crawl.error || !crawl.data ? null : { url: crawl.data.url, created_at: crawl.data.created_at, siteInfo: crawl.data.site ?? null },
        handoffSiteSituation: ((own as { sales_handoff?: { site_situation?: string } | null }).sales_handoff?.site_situation) ?? null,
        quickCloseManager: ((counted?.quick_close as { answers?: { manager?: string } } | null)?.answers?.manager) ?? null,
      });
      if (action === "gather_known") return json({ ok: true, known, crawl_on_file: !!crawl.data });

      if (clientClosed(own as never)) return json({ ok: false, error: "client_closed", detail: "This client's engagement has ended." }, 409);
      const cand = known.flatMap((k) => k.candidates).find((c) => c.id === text(body.candidate_id));
      if (!cand) return json({ ok: false, error: "candidate_gone", detail: "That information is no longer on file or is no longer missing — look again." }, 409);
      const patch = patchForCandidate(cand, own as { website?: string | null });
      if (!patch) return json({ ok: false, error: "not_applicable", detail: "That cannot be applied here — copy it and confirm it with the client." }, 409);
      const { error: upErr } = await service.from("outreach_leads").update(patch).eq("id", leadId);
      if (upErr) return json({ ok: false, error: "not_saved", detail: "Not saved — try again." }, 500);
      const { error: actErr } = await service.from("lead_activity").insert({
        lead_id: leadId, actor_user_id: user.id, kind: "details_set",
        data: { ...patch, source: "admin", from: cand.source, from_label: cand.label, confirmed_by_operator: true },
      });
      if (actErr) console.error("[paid-client-hub] details_set not recorded:", actErr.message);
      return json({ ok: true, applied: Object.keys(patch) });
    }

    /* ══ PAUL OPENED THE CLIENT'S CONTACT FROM PAID CLIENT (History only) ═════════════════════════════
       ⛔ Opening the Inbox, an email draft or the phone number is NOT a message: the History line says
       "opened", never "sent". One line per person per channel per OPEN_DEDUPE_MINUTES. Nothing is sent. */
    if (action === "client_contact_opened") {
      const leadId = text(body.lead_id);
      const via = text(body.via);
      if (!["whatsapp", "email", "phone"].includes(via)) return json({ ok: false, error: "bad_channel" }, 400);
      const { data: own } = await service.from("outreach_leads").select("id").eq("id", leadId).eq("user_id", user.id).maybeSingle();
      if (!own) return json({ ok: false, error: "client_not_found" }, 404);
      const OPEN_DEDUPE_MINUTES = 10;
      const since = new Date(Date.now() - OPEN_DEDUPE_MINUTES * 60_000).toISOString();
      const { data: recent } = await service.from("lead_activity").select("id,data").eq("lead_id", leadId).eq("kind", "client_contact_opened")
        .eq("actor_user_id", user.id).gte("created_at", since).limit(5);
      if (((recent ?? []) as Array<{ data?: { via?: string } }>).some((r) => r.data?.via === via)) return json({ ok: true, recorded: false });
      const keys = cleanInfoKeys(body.items);
      const words = via === "whatsapp" ? "Opened the client's WhatsApp conversation from Paid Client" : via === "email" ? "Opened an email draft to the client from Paid Client" : "Opened the client's phone number from Paid Client";
      const r = await recordLeadEvent(service, leadId, "client_contact_opened", {
        actor: user.id, source: "admin", body: `${words} — nothing sent by the app`, data: { via, items: keys },
      });
      return json({ ok: true, recorded: r === "recorded" });
    }

    /* ══ END THE SERVICE: a client-side domain / authority / IP dispute (Paul, 2026-09-28) ══════════
       The terms let Findable pause, refuse the cutover, suspend, take the site offline or end the
       service where a third party credibly disputes the client's authority. This records the END and
       its reason. ⛔ THE APP NEVER MOVES MONEY: it does not cancel the subscription or refund anything.
       It excludes the case from the guarantee (the results sender and the re-measure skip it) and
       emails Paul to cancel the subscription in Stripe so no further payment is taken. Explicit
       confirm + a written note, admin only (this whole function is requireAdmin). Once only. */
    if (action === "terminate_service") {
      const leadId = text(body.lead_id);
      const note = text(body.note).slice(0, 1000);
      /* Two reasons (src/lib/serviceEnd.ts): Findable ends it over a domain / authority dispute, or the CLIENT
         ended the engagement early (2026-10-03). Either way: recorded once, money untouched, Paul told. */
      if (!isServiceEndReason(body.reason)) return json({ ok: false, error: "bad_reason" }, 400);
      const reason: ServiceEndReason = body.reason;
      const dispute = reason === "domain_authority_dispute";
      if (note.length < 10) return json({ ok: false, error: "note_required", detail: dispute ? "Say what the dispute is (at least 10 characters)." : "Say why the engagement ended (at least 10 characters)." }, 400);
      if (body.confirm !== true) return json({ ok: false, error: "confirm_required" }, 400);
      const { data: lead, error } = await service.from("outreach_leads")
        .select("id,business_name,stripe_subscription_id,subscription_status,service_terminated_at")
        .eq("id", leadId).eq("user_id", user.id).maybeSingle();
      if (error) throw error;
      if (!lead) return json({ ok: false, error: "client_not_found" }, 404);
      if (lead.service_terminated_at) return json({ ok: true, already: true, at: lead.service_terminated_at });
      const at = new Date().toISOString();
      const { data: upd, error: upErr } = await service.from("outreach_leads")
        .update({ service_terminated_at: at, service_termination_reason: reason, service_termination_note: note, service_terminated_by: user.id })
        .eq("id", leadId).is("service_terminated_at", null).select("id");
      if (upErr) throw upErr;
      if (!upd?.length) return json({ ok: true, already: true });
      const live = !!lead.stripe_subscription_id && !["canceled", "incomplete_expired"].includes(String(lead.subscription_status ?? ""));
      const key = Deno.env.get("RESEND_API_KEY");
      let alerted = false;
      if (key) {
        const esc = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
        const lines = [
          dispute
            ? `You ended the Findable service for <b>${esc(String(lead.business_name ?? "a client"))}</b> (domain / authority dispute).`
            : `You marked <b>${esc(String(lead.business_name ?? "a client"))}</b> COMPLETED: the client ended the engagement early. What they paid is kept; no further payments or delivery.`,
          `Note: ${esc(note)}`,
          live
            ? `<b>Cancel their subscription in Stripe now</b> so no further monthly payment is taken: ${esc(String(lead.stripe_subscription_id))} (status ${esc(String(lead.subscription_status ?? "unknown"))}). The app has not moved any money.`
            : "No live subscription is recorded for this client. Check Stripe anyway before closing it.",
          ...(dispute ? ["Under the terms: the £99 is not refunded for this reason, the money-back guarantee does not cover this interruption, and payments already properly taken are not refunded automatically."] : ["Nothing was refunded, removed or charged by the app; the payment history and any commission already earned stay as they are."]),
        ];
        try {
          const r = await fetch("https://api.resend.com/emails", {
            method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
            body: JSON.stringify({ from: "Findable alerts <alerts@findable.live>", to: ["paul@findable.live"],
              subject: `${dispute ? "SERVICE ENDED" : "CLIENT COMPLETED (ended early)"} — ${live ? "cancel the monthly in Stripe" : "check Stripe"} — ${String(lead.business_name ?? "")}`,
              html: lines.map((l) => `<p>${l}</p>`).join("") }),
          });
          alerted = r.ok;
        } catch (e) { console.error("[paid-client-hub] termination alert failed:", (e as Error).message); }
      }
      return json({ ok: true, at, subscription_live: live, alerted });
    }

    /* ══ SECTION 5 — WEBSITE BUILD WORKFLOW STATE ════════════════════════════════════════════════
       The ONLY write this hub makes outside create_manual, and it touches exactly one column on one
       row the operator owns. ⛔ It cannot reach an audit, a baseline, a question set or Discovery:
       the update names `website_build` and nothing else, so there is no shape of request that could
       change a measurement. */
    if (action === "save_website_build") {
      const leadId = text(body.lead_id);
      const patch = normaliseWebsiteBuild(body.website_build);
      const { data: before } = await service.from("outreach_leads").select("website_build,contract_total_payments,payment_plan,service_terminated_at").eq("id", leadId).eq("user_id", user.id).maybeSingle();
      /* ⛔ LAUNCH GATE (fix workstream 6, src/lib/websiteLaunch.ts): a save that NEWLY records production,
         ticks "Production checked" or switches the enquiry form on is refused unless the one launch rule
         allows it — Build client only, preview ready, QA ticked, live gate passed. Never for Optimise. */
      const { data: routeRow } = await service.from("onboarding_responses").select(DOMAIN_ROW_COLUMNS)
        .eq("lead_id", leadId).eq("status", "paid").order("updated_at", { ascending: false }).limit(1).maybeSingle();
      const rv = websiteServiceRoute(routeRow as never, before as never);
      const dv = routeRow ? domainAuthority(domainInputFromRow(routeRow as never)) : null;
      const refusal = websiteBuildSaveRefusal((before as { website_build?: unknown } | null)?.website_build ?? null, patch, {
        route: rv.route, routeSource: rv.source, ended: !!(before as { service_terminated_at?: unknown } | null)?.service_terminated_at,
        domain: dv ? { applies: dv.applies, ready: dv.ready, reasons: dv.reasons.map((r) => DOMAIN_REASON_TEXT[r]) } : null,
      });
      if (refusal) return json({ ok: false, error: "launch_refused", detail: refusal }, 409);
      const { data: updated, error: saveErr } = await service.from("outreach_leads")
        .update({ website_build: patch }).eq("id", leadId).eq("user_id", user.id)
        .select("id,website_build").maybeSingle();
      if (saveErr) throw saveErr;
      if (!updated) return json({ ok: false, error: "client_not_found", detail: "This client is not in your paid-client list." }, 404);
      /* HISTORY (2026-10-02): the first save of a build is "Build started"; the new site becoming live by
         the shared rule (weeklyCheck.weeklyStart, Build route) is "Launched" — once per lead (unique index). */
      const after = (updated as { website_build?: Record<string, unknown> | null }).website_build ?? null;
      const prev = ((before as { website_build?: Record<string, unknown> | null } | null)?.website_build) ?? null;
      if (!prev || Object.keys(prev).length === 0) await recordLeadEvent(service, leadId, "build_started", { actor: user.id, source: "admin", body: "Website build started" });
      const liveNow = weeklyStart({ route: "build", websiteBuild: after as never, checklist: null, implementedOpportunities: 0 }).ok;
      const liveBefore = weeklyStart({ route: "build", websiteBuild: prev as never, checklist: null, implementedOpportunities: 0 }).ok;
      if (liveNow && !liveBefore) await recordLeadEvent(service, leadId, "launched", { actor: user.id, source: "admin", body: "Launched" + (after?.production_url ? " · " + String(after.production_url) : "") });
      return json({ ok: true, website_build: after ?? {} });
    }

    /* ══ SUBMIT FOR DELIVERY (2026-10-02) ════════════════════════════════════════════════════════════
       The checklist is re-derived on the server; refused unless every REQUIRED item is in. Stamped once,
       snapshot into History. Paul's own submit sends no email (he is the one it would tell). */
    if (action === "submit_delivery") {
      const leadId = text(body.lead_id);
      const { data: own } = await service.from("outreach_leads").select("id").eq("id", leadId).eq("user_id", user.id).maybeSingle();
      if (!own) return json({ ok: false, error: "client_not_found", detail: "This client is not in your paid-client list." }, 404);
      const out = await submitForDelivery(service, leadId, { id: user.id, source: "admin" }, sendOperatorAlert);
      if (!out.ok) {
        return json({ ok: false, error: out.error, detail: out.error === "not_ready" ? `Still missing: ${(out.missing ?? []).join(", ")}` : "Not submitted — try again." }, out.error === "not_ready" ? 409 : 500);
      }
      return json({ ok: true, already: out.already, setup: setupView(out.setup) });
    }

    /* ══ CONFIRM GBP ACCESS: Findable's own tick (the third GBP state, docs/sales-readiness.md §4) ═════
       The same delivery_checklist key the lead popup's cockpit ticks (HANDOFF_GBP_CHECKLIST_KEY). */
    if (action === "confirm_gbp") {
      const leadId = text(body.lead_id);
      const { data: row } = await service.from("outreach_leads").select("delivery_checklist").eq("id", leadId).eq("user_id", user.id).maybeSingle();
      if (!row) return json({ ok: false, error: "client_not_found", detail: "This client is not in your paid-client list." }, 404);
      const list = { ...(((row as { delivery_checklist?: Record<string, unknown> | null }).delivery_checklist) ?? {}), gbp_access: true };
      const { error: upErr } = await service.from("outreach_leads").update({ delivery_checklist: list }).eq("id", leadId).eq("user_id", user.id);
      if (upErr) throw upErr;
      return json({ ok: true });
    }

    /* ══ CLIENT SERVICE AGREEMENT — Paul's view (2026-10-02) ═══════════════════════════════════════
       agreement_status: the link, the route it is agreed on, and every acceptance (read only).
       agreement_set_route: Build / Optimise for the agreement page — creates the link if missing.
         ⛔ Refused once the client has signed on the agreement page: the signed text names the route.
       agreement_send_link: emails the client their agreement link (Resend), stamps last_sent_*.
       ⛔ The acceptances table is write-once and is never written here. */
    /* agreement_pdf: the signed PDF, REBUILT FROM THE STORED RECORD (the same builder the client's email
       used), for the latest agreement-page acceptance, else the latest checkout one. Read only. */
    if (action === "agreement_pdf") {
      const leadId = text(body.lead_id);
      const { data: owned } = await service.from("outreach_leads").select("id").eq("id", leadId).eq("user_id", user.id).maybeSingle();
      if (!owned) return json({ ok: false, error: "client_not_found", detail: "This client is not in your paid-client list." }, 404);
      const { data: rows, error: accErr } = await service.from("client_agreement_acceptances").select(ACCEPTANCE_COLUMNS)
        .eq("lead_id", leadId).order("accepted_at", { ascending: false });
      if (accErr) throw accErr;
      const list = (rows ?? []) as Array<Parameters<typeof agreementPdfForRow>[0]>;
      const row = list.find((r) => r.method === "agree_page") ?? list[0] ?? null;
      if (!row) return json({ ok: false, error: "not_signed", detail: "There is no signed agreement for this client yet." }, 404);
      const pdf = await agreementPdfForRow(row);
      let bin = ""; for (let i = 0; i < pdf.length; i += 0x8000) bin += String.fromCharCode(...pdf.subarray(i, i + 0x8000));
      return json({ ok: true, filename: `Findable Client Service Agreement - ${String(row.business_name).replace(/[\\/:*?"<>|]/g, "")}.pdf`, pdf_base64: btoa(bin), method: row.method, accepted_at: row.accepted_at });
    }

    if (action === "agreement_status" || action === "agreement_set_route" || action === "agreement_send_link") {
      const leadId = text(body.lead_id);
      const { data: lead, error: leadErr } = await service.from("outreach_leads")
        .select("id,business_name,email,contract_total_payments,payment_plan,service_terminated_at,status").eq("id", leadId).eq("user_id", user.id).maybeSingle();
      if (leadErr) throw leadErr;
      if (!lead) return json({ ok: false, error: "client_not_found", detail: "This client is not in your paid-client list." }, 404);
      const L = lead as { id: string; business_name: string | null; email: string | null; contract_total_payments: number | null; payment_plan?: string | null; service_terminated_at: string | null; status: string | null };
      /* ⛔ AN ENDED OR REFUNDED CLIENT IS ASKED FOR NO AGREEMENT (pre-sales fix 03): the route cannot be set
         and no link is sent. The status view stays readable (history is kept). */
      const closed = clientClosed(L);
      if (closed && (action === "agreement_set_route" || action === "agreement_send_link")) {
        return json({ ok: false, error: "client_closed", detail: closed === "ended" ? "This engagement has ended — no agreement is asked for." : "This client was refunded — no agreement is asked for." }, 409);
      }
      const loadLink = async () => {
        const { data, error } = await service.from("client_agreement_links")
          .select("token,service_route,created_at,last_sent_at,last_sent_to").eq("lead_id", L.id).maybeSingle();
        if (error) throw error;
        return data as { token: string; service_route: string | null; created_at: string; last_sent_at: string | null; last_sent_to: string | null } | null;
      };
      const loadAcceptances = async () => {
        const { data, error } = await service.from("client_agreement_acceptances")
          .select("id,method,accepted_at,typed_name,typed_role,email,agreement_version,service_route,stripe_session_id")
          .eq("lead_id", L.id).order("accepted_at", { ascending: false });
        if (error) throw error;
        return (data ?? []) as Array<{ id: string; method: string; accepted_at: string; typed_name: string | null; typed_role: string | null; email: string | null; agreement_version: string; service_route: string }>;
      };

      if (action === "agreement_set_route") {
        const route = text(body.route);
        if (route !== "build" && route !== "optimise") return json({ ok: false, error: "bad_route", detail: "Choose Build or Optimise." }, 400);
        /* v5 (2026-10-16): Optimise is withdrawn. It may be recorded only for a client who already paid on it (6 payments). */
        if (route === "optimise" && (Number(L.contract_total_payments) !== FINDABLE_OPTIMISE_TOTAL_PAYMENTS || !!L.payment_plan)) return json({ ok: false, error: "route_withdrawn", detail: "Findable Optimise is no longer offered. Choose Build." }, 409);
        /* ⛔ THE ROUTE LOCKS AT THE FIRST BINDING FACT (M-021, src/lib/agreementRoute.ts): the checkout's
           stamped contract OR any acceptance — checkout included, not only an agree-page signature. */
        const lock = agreementRouteLock({ contractTotalPayments: L.contract_total_payments, paymentPlan: L.payment_plan, acceptances: await loadAcceptances() });
        const allowed = maySetAgreementRoute(lock, route);
        if (!allowed.ok) return json({ ok: false, error: "route_locked", detail: allowed.reason }, 409);
        const { error: upErr } = await service.from("client_agreement_links")
          .upsert({ lead_id: L.id, service_route: route }, { onConflict: "lead_id" });
        if (upErr) throw upErr;
      }

      if (action === "agreement_send_link") {
        const link = await loadLink();
        const route = resolveAgreementRoute(link?.service_route, L.contract_total_payments, L.payment_plan);
        if (!link || !route) return json({ ok: false, error: "route_not_set", detail: "Set Build or Optimise first, then send the link." }, 409);
        const { data: ob } = await service.from("onboarding_responses").select("contact_email")
          .eq("lead_id", L.id).order("updated_at", { ascending: false }).limit(1).maybeSingle();
        const to = (text(body.to) || text((ob as { contact_email?: string | null } | null)?.contact_email) || text(L.email)).toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(to)) return json({ ok: false, error: "no_email", detail: "There is no email address on file for this client. Add one first." }, 409);
        /* ⛔ QA (2026-10-04, src/lib/qaSafety.ts): a test lead's agreement link goes ONLY to the QA sink. */
        const qaRefusal = await qaEmailHold(service, String(L.id), to);
        if (qaRefusal) return json({ ok: false, error: "qa_email_sink_only", detail: qaRefusal }, 409);
        const key = Deno.env.get("RESEND_API_KEY");
        if (!key) return json({ ok: false, error: "email_unconfigured", detail: "Email is not configured." }, 500);
        const url = agreementUrl(link.token);
        const name = text(L.business_name) || "your business";
        const res = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            from: "Findable <alerts@findable.live>", to: [to], reply_to: AGREEMENT_COPY_TO_PAUL,
            subject: `Your Findable agreement - ${name}`,
            text: [
              "Hello,",
              "",
              `Here is your Findable Client Service Agreement for ${name}. Please read it, check your details and accept it before you pay:`,
              "",
              url,
              "",
              "This link is yours alone. You will get a PDF copy of exactly what you agreed to as soon as you sign.",
              "",
              "Any questions, just reply to this email.",
              "",
              "Paul",
              "Findable",
            ].join("\n"),
          }),
        });
        if (!res.ok) {
          const detail = (await res.text()).slice(0, 300);
          await service.from("client_error_reports").insert({ error_id: "agreement_link_email_failed", message: `${res.status} ${detail}`, context: { lead_id: L.id } });
          return json({ ok: false, error: "email_failed", detail: "The email did not send. Try again in a moment." }, 502);
        }
        const { error: stampErr } = await service.from("client_agreement_links")
          .update({ last_sent_at: new Date().toISOString(), last_sent_to: to }).eq("lead_id", L.id);
        if (stampErr) throw stampErr;
      }

      const link = await loadLink();
      const linkRoute = (link?.service_route === "build" || link?.service_route === "optimise") ? link.service_route : null;
      const stampedRoute = serviceRouteForTotal(L.contract_total_payments, L.payment_plan);
      const acceptances = await loadAcceptances();
      const lock = agreementRouteLock({ contractTotalPayments: L.contract_total_payments, paymentPlan: L.payment_plan, acceptances });
      /* THE SIGNED AGREEMENT AS ONE RECORD (src/lib/signedAgreement.ts — the welcome pack folds the same way):
         status, date, version, plan, and whether the authoritative payment rests on this signature. */
      const { data: termsRow, error: termsErr } = await service.from("client_service_terms")
        .select("agreement_acceptance_id,initial_paid_at,service_route").eq("lead_id", L.id).maybeSingle();
      if (termsErr) throw termsErr;
      const record = signedAgreementRecord(acceptances, termsRow as TermsLite | null);
      return json({
        ok: true,
        agreement: {
          url: link ? agreementUrl(link.token) : null,
          /* What the client PAID on outranks the link (the same resolver the agreement page uses). */
          route: resolveAgreementRoute(linkRoute, L.contract_total_payments, L.payment_plan),
          route_source: stampedRoute ? "checkout" : linkRoute ? "set" : null,
          route_locked: lock.locked,
          route_lock_reason: lock.reason,
          closed,
          last_sent_at: link?.last_sent_at ?? null,
          last_sent_to: link?.last_sent_to ?? null,
          acceptances,
          record,
        },
      });
    }

    /* ══ THE v3 CLIENT TIMELINE (Client Service Agreement v3, 2026-10-05) ═══════════════════════════════
       Access Date (5.1) → baseline → Results Date (5.3) → Refund Window (5.4) → Approval / Payment Start
       Date (5.6) → minimum term → the Continuing Service price Continuing Service (9A). Dates are DERIVED (clientTimeline.ts);
       the actions below record only the facts Paul establishes, each logged in client_service_events.
       ⛔ ONLY FOR A CLIENT ON v3 TERMS (a client_service_terms row). Every other client answers on_v3:false
       and every write refuses — Ronnie, MCL, RG and the QA clients are never re-ruled.
       ⛔ NOTHING HERE CHARGES ANYONE. The one Stripe write is schedulePaymentStart (a trialing
       subscription's first charge moved to the contract's date, read back before it is recorded); the
       Continuing Service is bookkeeping only until CONTINUING_SERVICE_AUTOMATION is switched on. */
    if (action === "terms_status" || action === "confirm_access_date" || action === "record_guarantee_ceased"
      || action === "schedule_payment_start" || action === "continuing_prepared" || action === "continuing_reminder_sent"
      || action === "continuing_decision") {
      const leadId = text(body.lead_id);
      const { data: own } = await service.from("outreach_leads").select("id").eq("id", leadId).eq("user_id", user.id).maybeSingle();
      if (!own) return json({ ok: false, error: "client_not_found", detail: "This client is not in your paid-client list." }, 404);
      const loaded = await loadTimelineFacts(service, leadId);
      const nowIso = new Date().toISOString();
      if (action === "terms_status") {
        if (!loaded) return json({ ok: true, on_v3: false });
        const setup = await loadClientSetup(service, leadId);
        const access = accessReadiness(loaded.facts.route, (setup?.setup.readiness.items ?? []) as AccessItem[]);
        const { data: events } = await service.from("client_service_events").select("kind, actor_user_id, detail, created_at").eq("lead_id", leadId).order("created_at", { ascending: false }).limit(40);
        return json({
          ok: true, on_v3: true, terms: loaded.terms, view: timelineView(loaded.facts, nowIso), access,
          automation: CONTINUING_SERVICE_AUTOMATION, ceased_reasons: GUARANTEE_CEASED_REASONS, events: events ?? [],
        });
      }
      if (!loaded) return json({ ok: false, error: "not_v3", detail: "This client is not on the v3 agreement, so its timeline is not managed here." }, 409);
      const facts = loaded.facts;
      if (facts.refundedAt || facts.endedAt) return json({ ok: false, error: "client_closed", detail: "This client has been refunded or has ended — nothing more is scheduled." }, 409);

      if (action === "confirm_access_date") {
        /* 5.1 — Paul confirms; the checklist only stops him confirming while a required item is missing. */
        if (loaded.terms.access_date) return json({ ok: false, error: "already_confirmed", detail: `The Access Date is already ${loaded.terms.access_date}.` }, 409);
        if (loaded.terms.guarantee_ceased_at) return json({ ok: false, error: "guarantee_ceased", detail: "The guarantee was recorded as not applying, so the Access Date no longer starts the measurement clock." }, 409);
        const today = todayUk(nowIso);
        const day = /^\d{4}-\d{2}-\d{2}$/.test(text(body.access_date)) ? text(body.access_date) : today;
        const paidDay = ukDay(facts.initialPaidAt);
        if (day > today) return json({ ok: false, error: "future_date", detail: "The Access Date cannot be in the future." }, 400);
        if (paidDay && day < paidDay) return json({ ok: false, error: "before_payment", detail: "The Access Date cannot be before the initial payment." }, 400);
        const setup = await loadClientSetup(service, leadId);
        const access = accessReadiness(facts.route, (setup?.setup.readiness.items ?? []) as AccessItem[]);
        if (!access.ready) return json({ ok: false, error: "access_incomplete", detail: `Still missing for ${facts.route === "build" ? "Build" : "Optimise"}: ${access.missing.join(", ")}.`, missing: access.missing }, 409);
        const { data: upd, error: uErr } = await service.from("client_service_terms")
          .update({ access_date: day, access_confirmed_at: nowIso, access_confirmed_by: user.id })
          .eq("lead_id", leadId).is("access_date", null).select("lead_id");
        if (uErr) throw uErr;
        if (!Array.isArray(upd) || upd.length === 0) return json({ ok: false, error: "already_confirmed", detail: "Someone confirmed it a moment ago." }, 409);
        await appendTermsEvent(service, leadId, "access_confirmed", user.id, { access_date: day, checked: access.checked });
        /* 5.1 — "We will confirm the date to you by email." Recorded as sent ONLY when Resend accepted it. */
        const { data: obRows } = await service.from("onboarding_responses").select("contact_email,status,updated_at").eq("lead_id", leadId).order("updated_at", { ascending: false }).limit(5);
        const to = (((obRows ?? []) as { contact_email: string | null; status: string | null }[]).find((r) => r.status === "paid")?.contact_email
          ?? String(loaded.lead.email ?? "")).trim().toLowerCase();
        let emailed = false; let emailDetail = "no client email on record";
        if (to && to.includes("@")) {
          const qa = await qaEmailHold(service, leadId, to);
          if (qa) emailDetail = qa;
          else {
            const mail = accessDateEmail({ businessName: String(loaded.lead.business_name ?? "your business"), accessDay: day, resultsTargetDay: addDays(day, RESULTS_TARGET_DAYS), v7: isV7Terms(loaded.terms.commercial_terms), v8: isV8Terms(loaded.terms.commercial_terms) });
            const sent = await sendAccessDateEmail(to, mail);
            emailed = sent.ok; emailDetail = sent.detail;
          }
        }
        if (emailed) {
          await service.from("client_service_terms").update({ access_email_sent_at: new Date().toISOString() }).eq("lead_id", leadId);
          await appendTermsEvent(service, leadId, "access_email_sent", user.id, { to, access_date: day });
        } else {
          await appendTermsEvent(service, leadId, "access_email_failed", user.id, { to: to || null, detail: emailDetail.slice(0, 300) });
        }
        return json({ ok: true, access_date: day, emailed, email_detail: emailed ? null : emailDetail });
      }

      if (action === "record_guarantee_ceased") {
        /* 5.8 — the guarantee no longer applies; 5.6 — the six-week fallback Payment Start Date. */
        const reason = text(body.reason) as GuaranteeCeasedReason;
        if (!(reason in GUARANTEE_CEASED_REASONS)) return json({ ok: false, error: "bad_reason", detail: "Choose which part of clause 5.8 applies." }, 400);
        if (facts.resultsSentAt) return json({ ok: false, error: "results_sent", detail: "The formal results have already been sent; the Refund Window runs from them." }, 409);
        if (loaded.terms.guarantee_ceased_at) return json({ ok: false, error: "already_recorded", detail: "Already recorded." }, 409);
        const note = text(body.note).slice(0, 500);
        const { error: cErr } = await service.from("client_service_terms")
          .update({ guarantee_ceased_at: nowIso, guarantee_ceased_reason: `${reason}: ${GUARANTEE_CEASED_REASONS[reason]}${note ? ` — ${note}` : ""}` })
          .eq("lead_id", leadId).is("guarantee_ceased_at", null);
        if (cErr) throw cErr;
        await appendTermsEvent(service, leadId, "guarantee_ceased", user.id, { reason, note: note || null });
        const sched = await schedulePaymentStart(service, leadId, user.id);
        return json({ ok: true, payment_start: sched });
      }

      if (action === "schedule_payment_start") {
        const sched = await schedulePaymentStart(service, leadId, user.id);
        return json({ ok: sched.kind === "scheduled", payment_start: sched }, sched.kind === "failed" ? 502 : sched.kind === "refused" ? 409 : 200);
      }

      /* ── 9A, MANUAL: bookkeeping only. ⛔ Nothing here touches Stripe or charges the Continuing Service price. ── */
      if (action === "continuing_prepared") {
        await service.from("client_service_terms").update({ continuing_prepared_at: nowIso }).eq("lead_id", leadId);
        await appendTermsEvent(service, leadId, "continuing_prepared", user.id, {});
        return json({ ok: true });
      }
      if (action === "continuing_reminder_sent") {
        /* Paul sent the 9A.3 reminder himself (email). Recorded as he says — the app did not send it. */
        if (loaded.terms.continuing_reminder_sent_at) return json({ ok: false, error: "already_recorded", detail: `Recorded on ${loaded.terms.continuing_reminder_sent_at.slice(0, 10)}.` }, 409);
        await service.from("client_service_terms").update({ continuing_reminder_sent_at: nowIso, continuing_reminder_sent_by: user.id }).eq("lead_id", leadId);
        await appendTermsEvent(service, leadId, "continuing_reminder_sent", user.id, { note: text(body.note).slice(0, 300) || null });
        return json({ ok: true });
      }
      if (action === "continuing_decision") {
        const decision = text(body.decision);
        if (decision !== "continue" && decision !== "cancel") return json({ ok: false, error: "bad_decision", detail: "Continue or cancel." }, 400);
        await service.from("client_service_terms").update({ continuing_decision: decision, continuing_decision_at: nowIso }).eq("lead_id", leadId);
        await appendTermsEvent(service, leadId, decision === "continue" ? "continuing_will_continue" : "continuing_will_cancel", user.id, { note: text(body.note).slice(0, 300) || null });
        return json({ ok: true, decision, stripe_automatic: CONTINUING_SERVICE_AUTOMATION.stripeSwitch });
      }
    }

    /* ══ FIRST CONTACT (pre-sales fix 03, M-018) ═════════════════════════════════════════════════════
       Paul records that he introduced himself and sent the setup link (phone / email / WhatsApp / other).
       Once only; never for an ended or refunded client; History gets a contact_logged line. Until it is
       recorded, a client paid since the rule shipped shows WAITING FOR FINDABLE with a due date. */
    if (action === "record_first_contact") {
      const leadId = text(body.lead_id);
      const { data: own } = await service.from("outreach_leads").select("id").eq("id", leadId).eq("user_id", user.id).maybeSingle();
      if (!own) return json({ ok: false, error: "client_not_found", detail: "This client is not in your paid-client list." }, 404);
      const out = await recordFirstContact(service, leadId, user.id, body.via, text(body.note) || null);
      if (!out.ok) return json({ ok: false, error: out.error, detail: out.detail }, out.error === "bad_channel" ? 400 : out.error === "not_saved" ? 500 : 409);
      return json({ ok: true, already: out.already, at: out.at });
    }

    /* ══ WELCOME PACK — the operator's Download button ════════════════════════════════════════════
       Returns the SAME HTML the public findable.live/w/<code> page serves, because both go through
       _shared/welcome-pack-render.ts and there is no second builder. The browser prints it through
       the offscreen-iframe helper every other Findable document uses.
       ⛔ READ ONLY. No audit is created, nothing is re-measured, nothing is written. */
    if (action === "welcome_pack_html") {
      const leadId = text(body.lead_id);
      const { data: lead, error: leadErr } = await service.from("outreach_leads")
        .select("id,baseline_audit_id").eq("id", leadId).eq("user_id", user.id).maybeSingle();
      if (leadErr) throw leadErr;
      if (!lead) return json({ ok: false, error: "client_not_found", detail: "This client is not in your paid-client list." }, 404);
      const auditId = text((lead as { baseline_audit_id?: unknown }).baseline_audit_id);
      if (!auditId) return json({ ok: false, error: "not_ready", detail: "The paid baseline has not run yet, so there is no welcome pack." }, 409);
      const packed = await renderWelcomePack(service, auditId);
      if (!packed.ok || !packed.html) {
        return json({ ok: false, error: packed.error ?? "not_ready", detail: packed.detail ?? "The welcome pack is not ready yet." }, 409);
      }
      return json({ ok: true, html: packed.html });
    }

/* ══ WELCOME PACK — SENT ON WHATSAPP, ONLY WHEN PAUL PRESSES SEND (Paul, 2026-10-29) ═════════════════
       welcome_pack_status: the last real send, plus how a WhatsApp send would go right now (decideWelcomePackWhatsApp)
         and the full message for "Copy WhatsApp message". Read only.
       welcome_pack_send (channel 'whatsapp', the default): free text through fn send-whatsapp-message — ITS rules
         decide last (24-hour window, QA, suppression, archived, the emergency stop). Outside the 24 hours it needs the
         welcome_pack_ready template (sender-resolved variables, Meta's live status first); any refusal records nothing and keeps the copy text.
       welcome_pack_send (channel 'email'): ONLY as the fallback — no phone / no WhatsApp / opted out / wrong number,
         or a WhatsApp send that just failed (`whatsapp_failed`). Same Resend call as the agreement link.
       Either route records ONE welcome_pack_sends row (with its channel), which takes the row off What needs you.
       ⛔ `test: true` goes to WHATSAPP_TEST_NUMBER only (fn send-whatsapp-message mode test_send — the destination
          is the secret, never this request) and is NEVER recorded.
       ⛔ Refused: not this owner's client, not paid, ended/refunded (real sends), pack not ready or no public link,
          already sent without `resend: true`. */
    if (action === "welcome_pack_status" || action === "welcome_pack_send") {
      const leadId = text(body.lead_id);
      const { data: lead, error: leadErr } = await service.from("outreach_leads")
        .select("id,business_name,email,contact_name,amount_paid,status,service_terminated_at,baseline_audit_id,phone,country,line_type,whatsapp_delivery_status,whatsapp_ever_delivered")
        .eq("id", leadId).eq("user_id", user.id).maybeSingle();
      if (leadErr) throw leadErr;
      if (!lead) return json({ ok: false, error: "client_not_found", detail: "This client is not in your paid-client list." }, 404);
      const L = lead as { id: string; business_name: string | null; email: string | null; contact_name: string | null; amount_paid: number | null; status: string | null; service_terminated_at: string | null; baseline_audit_id: string | null; phone: string | null; country: string | null; line_type: string | null; whatsapp_delivery_status: string | null; whatsapp_ever_delivered: boolean | null };
      const loadSends = async () => {
        const { data, error } = await service.from("welcome_pack_sends").select("sent_at,sent_to,channel")
          .eq("lead_id", L.id).order("sent_at", { ascending: false }).limit(1);
        if (error) throw error;
        return ((data ?? []) as Array<{ sent_at: string; sent_to: string; channel: string }>)[0] ?? null;
      };
      const { data: ob } = await service.from("onboarding_responses").select("contact_email,contact_name")
        .eq("lead_id", L.id).eq("status", "paid").order("updated_at", { ascending: false }).limit(1).maybeSingle();
      const obRow = ob as { contact_email?: string | null; contact_name?: string | null } | null;
      const contactName = text(obRow?.contact_name) || text(L.contact_name);
      /* The pack must exist and have its public link: the same readiness the Stage 2 pill and the /w/ page use. */
      const packUrl = async (): Promise<{ ok: true; url: string } | { ok: false; error: string; detail: string }> => {
        const { data: audit, error: auditErr } = L.baseline_audit_id
          ? await service.from("ai_audits").select("id,audit_purpose,baseline_completed_at,short_code").eq("id", L.baseline_audit_id).maybeSingle()
          : { data: null, error: null };
        if (auditErr) throw auditErr;
        const ready = welcomePackReadiness({ baseline_audit_id: L.baseline_audit_id }, audit as never);
        if (ready.state !== "ready") return { ok: false, error: "not_ready", detail: ready.reason };
        if (!ready.canShare || !ready.shortCode || !ready.auditId) return { ok: false, error: "no_public_link", detail: "This pack has no public link, so it cannot be sent. Download it instead." };
        /* Rendered once here so a pack that would refuse at the link is never sent. */
        const packed = await renderWelcomePack(service, ready.auditId);
        if (!packed.ok) return { ok: false, error: packed.error ?? "not_ready", detail: packed.detail ?? "The welcome pack is not ready yet." };
        return { ok: true, url: welcomePackUrl(ready.shortCode) };
      };
      const digits = toWhatsAppDigits(L.phone, L.country);
      /* How a WhatsApp send would go right now — every fact read positively; a failed opt-out read is null (refuses). */
      const waDecision = async () => {
        const [inb, optedOut, wrong, hoursOpen, tpl] = await Promise.all([
          service.from("whatsapp_messages").select("created_at").eq("lead_id", L.id).eq("direction", "inbound").order("created_at", { ascending: false }).limit(1),
          digits ? checkOptedOut(service, { phone: "+" + digits, leadId: L.id }) : Promise.resolve(false),
          digits ? checkWrongNumber(service, "+" + digits) : Promise.resolve(false),
          digits ? replyWindowOpenNow(service, "whatsapp", digits, new Date(), { leadId: L.id }).catch(() => false) : Promise.resolve(false),
          templateAvailability(service, WELCOME_PACK_TEMPLATE_NAME),
        ]);
        return decideWelcomePackWhatsApp({
          hasPhone: !!digits, capability: whatsAppCapabilityOf(L as never), optedOut, wrongNumber: wrong === true,
          lastInboundAt: (((inb.data ?? []) as Row[])[0]?.created_at as string | undefined) ?? null, sendHoursOpen: hoursOpen === true,
          templateStatus: tpl.status, templateWired: WELCOME_PACK_TEMPLATE_WIRED,
        });
      };

      if (action === "welcome_pack_status") {
        const p = await packUrl();
        return json({
          ok: true, last_sent: await loadSends(),
          whatsapp: p.ok ? await waDecision() : null,
          copy_text: p.ok ? welcomePackWhatsAppText({ contactName, businessName: text(L.business_name), url: p.url }) : null,
        });
      }

      const isTest = body.test === true;
      const channel = body.channel === "email" ? "email" : "whatsapp";
      if (!carriesMoney(L)) return json({ ok: false, error: "not_paid", detail: "This client has not paid yet, so there is no welcome pack to send." }, 409);
      /* A TEST (to Paul's own WhatsApp only) is allowed on an ended or refunded client, so it can be checked on a real
         pack; a REAL send to an ended or refunded client is refused. */
      const closed = clientClosed(L);
      if (closed && !isTest) return json({ ok: false, error: "client_closed", detail: closed === "ended" ? "This engagement has ended, so no welcome pack is sent." : "This client was refunded, so no welcome pack is sent." }, 409);
      const prior = await loadSends();
      if (!isTest && prior && body.resend !== true) {
        return json({ ok: false, error: "already_sent", detail: `Already sent to ${prior.sent_to}. Press Resend if you really mean to send it again.`, last_sent: prior }, 409);
      }
      const p = await packUrl();
      if (!p.ok) return json({ ok: false, error: p.error, detail: p.detail }, 409);
      const url = p.url;
      const message = welcomePackWhatsAppText({ contactName, businessName: text(L.business_name), url });
      const record = async (sentTo: string, via: "whatsapp" | "email", providerId: string | null) => {
        const { error: logErr } = await service.from("welcome_pack_sends").insert({ lead_id: L.id, user_id: user.id, sent_by: user.id, sent_to: sentTo, pack_url: url, resend_id: providerId, channel: via });
        if (logErr) {
          /* The client HAS the message; only our record failed. Say so plainly rather than inviting a second send. */
          await service.from("client_error_reports").insert({ error_id: "welcome_pack_send_not_recorded", message: logErr.message ?? String(logErr), context: { lead_id: L.id, channel: via } });
          return json({ ok: false, error: "sent_not_recorded", detail: `Sent to ${sentTo}, but the send could not be recorded. Do not send it again.` }, 500);
        }
        return json({ ok: true, channel: via, sent_to: sentTo, last_sent: await loadSends() });
      };
      const callSender = async (payload: Row) => {
        const anon = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
        const res = await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/send-whatsapp-message`, {
          method: "POST", headers: { apikey: anon, Authorization: req.headers.get("authorization") ?? "", "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        return { res, out: await res.json().catch(() => ({})) as Row };
      };

      /* ── TEST: Paul's own WhatsApp (the sender's test number), never recorded ── */
      if (isTest) {
        /* auto_window: the SENDER picks — free text while Paul's test number messaged in the last 24 hours, else the
           welcome_pack_ready template with this client's three values (Meta's live status checked there first). */
        const { res, out } = await callSender({
          mode: "test_send", auto_window: true, body: `[TEST] ${message}`, template_name: WELCOME_PACK_TEMPLATE_NAME,
          vars: { greeting_name: welcomePackGreeting(contactName), name: text(L.business_name), welcome_pack_url: url },
        });
        if (out.error === "test_number_not_configured") return json({ ok: false, error: "test_number_not_configured", detail: "Needs you: no test WhatsApp number is stored (WHATSAPP_TEST_NUMBER), so no test was sent.", copy_text: message }, 409);
        if (!res.ok || !out.ok) return json({ ok: false, error: String(out.error ?? "test_failed"), detail: `The test did not send: ${String(out.detail ?? out.error ?? "unknown")}.`, copy_text: message }, 409);
        return json({ ok: true, test: true, channel: "whatsapp", via: out.template ? "template" : "text", sent_to: "your WhatsApp test number", last_sent: prior });
      }

      /* ── REAL, ON WHATSAPP ── */
      if (channel === "whatsapp") {
        const d = await waDecision();
        if (d.route === "none") return json({ ok: false, error: d.reason, detail: d.say, copy_text: message, email_fallback: d.emailFallback }, 409);
        /* Inside the 24 hours: free text. Outside: welcome_pack_ready, whose variables the SENDER resolves from this
           client's own records — nothing about the message is passed from here but the name. */
        const { res, out } = await callSender(d.route === "text"
          ? { phone: L.phone, country: L.country ?? null, lead_id: L.id, body: message }
          : { phone: L.phone, country: L.country ?? null, lead_id: L.id, template_name: WELCOME_PACK_TEMPLATE_NAME, ...(body.resend === true ? { allow_resend: true } : {}) });
        if (!res.ok || !out.ok) {
          /* ⛔ FAILS SAFE: nothing recorded, the row stays on What needs you, the copy text stays. A template Meta has not
             approved is not a WhatsApp failure (email is not offered for it); any other refusal is. */
          const notApproved = out.error === "template_not_approved" || String(out.error ?? "").startsWith("template_");
          return json({ ok: false, error: notApproved ? "template_not_approved" : String(out.error ?? "send_failed"),
            detail: notApproved
              ? `${String(out.reason ?? "Meta has not approved the welcome_pack_ready template yet.")} Copy the WhatsApp message and send it by hand.`
              : `WhatsApp did not send it: ${String(out.reason ?? out.detail ?? out.error ?? "unknown")}. Copy the message, or email it instead.`,
            copy_text: message, email_fallback: !notApproved, whatsapp_failed: !notApproved }, 409);
        }
        /* Test mode / a QA fixture: the sender simulated it — nothing reached the client, so nothing is recorded as sent. */
        if (out.simulated) return json({ ok: true, simulated: true, channel: "whatsapp", detail: "Simulated (test mode): nothing was delivered and nothing is recorded as sent." });
        return await record("+" + String(digits ?? ""), "whatsapp", text(out.messageId) || null);
      }

      /* ── REAL, BY EMAIL — the fallback only ── */
      const d = await waDecision();
      if (!d.emailFallback && body.whatsapp_failed !== true) {
        return json({ ok: false, error: "use_whatsapp", detail: "Email is only for clients who cannot get it on WhatsApp. Send it on WhatsApp, or copy the message." }, 409);
      }
      const to = sendableEmail(text(body.to) || text(obRow?.contact_email) || text(L.email));
      if (!to) return json({ ok: false, error: "no_email", detail: "There is no email address on file for this client. Add one first, or copy the WhatsApp message." }, 409);
      /* ⛔ QA (src/lib/qaSafety.ts): a test lead's pack goes ONLY to the QA sink. */
      const qaRefusal = await qaEmailHold(service, String(L.id), to);
      if (qaRefusal) return json({ ok: false, error: "qa_email_sink_only", detail: qaRefusal }, 409);
      const key = Deno.env.get("RESEND_API_KEY");
      if (!key) return json({ ok: false, error: "email_unconfigured", detail: "Email is not configured." }, 500);
      const mail = welcomePackEmail({ businessName: text(L.business_name), contactName, url });
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: WELCOME_PACK_FROM, to: [to], reply_to: WELCOME_PACK_REPLY_TO, subject: mail.subject, text: mail.text }),
      });
      if (!res.ok) {
        const detail = (await res.text()).slice(0, 300);
        await service.from("client_error_reports").insert({ error_id: "welcome_pack_email_failed", message: `${res.status} ${detail}`, context: { lead_id: L.id } });
        return json({ ok: false, error: "email_failed", detail: "The email did not send. Try again in a moment.", copy_text: message }, 502);
      }
      return await record(to, "email", text(((await res.json().catch(() => ({}))) as { id?: unknown }).id) || null);
    }

    /* ══ SECTION 5 — EVERYTHING THE REBUILD PROMPT IS GENERATED FROM ══════════════════════════════
       Data only. The prompt TEXT is assembled in the browser (src/lib/buildPack.ts) at the
       moment the button is pressed, so it always reflects the newest onboarding and baseline data
       and no stale copy is ever stored.
       ⛔ READ ONLY, and every source is fetched by an explicit column list. */
    if (action === "rebuild_context") {
      const leadId = text(body.lead_id);
      const { data: lead, error: leadErr } = await service.from("outreach_leads")
        .select(HUB_LEAD_COLUMNS).eq("id", leadId).eq("user_id", user.id).maybeSingle();
      if (leadErr) throw leadErr;
      if (!lead) return json({ ok: false, error: "client_not_found", detail: "This client is not in your paid-client list." }, 404);

      const { data: onboarding, error: obErr } = await service.from("onboarding_responses")
        .select(HUB_ONBOARDING_COLUMNS)
        .eq("lead_id", leadId).eq("status", "paid").order("updated_at", { ascending: false }).limit(1).maybeSingle();
      if (obErr) throw obErr;

      const baselineAuditId = text((lead as { baseline_audit_id?: unknown }).baseline_audit_id) || null;
      let baselineAudit: unknown = null;
      let report: unknown = null;
      let baselineCompletedAt: string | null = null;
      if (baselineAuditId) {
        const { data: a, error: aErr } = await service.from("ai_audits").select(HUB_AUDIT_COLUMNS).eq("id", baselineAuditId).maybeSingle();
        if (aErr) throw aErr;
        baselineAudit = a ?? null;
        baselineCompletedAt = (a as { baseline_completed_at?: string | null } | null)?.baseline_completed_at ?? null;
        /* ⛔ ONLY A COMPLETED BASELINE PRODUCES BASELINE EVIDENCE. A half-finished run would put a
           partial count into a document that tells Claude the measurement is final. */
        if (a && baselineCompletedAt) report = await buildBaselineReport(service, a as Record<string, unknown>, lead as Record<string, unknown>);
      }

      /* DISCOVERY — verified prior context only, and ONLY as a lower-ranked fact source. It can
         never replace the baseline: it is passed to the fact resolver as `discovery`, which loses
         every tie, and its measurement numbers are not read at all. */
      const { data: discovery } = await service.from("ai_audits")
        .select("id,business_name,business_type,location_text,website,specialism,created_at,audit_purpose")
        .eq("lead_id", leadId).eq("audit_purpose", "discovery")
        .order("created_at", { ascending: false }).limit(1).maybeSingle();

      /* STORED CRAWL — read, never re-run. */
      const { data: crawl } = await service.from("lead_crawl_checks")
        .select(LEAD_CRAWL_SUMMARY_COLUMNS).eq("lead_id", leadId)
        .order("created_at", { ascending: false }).limit(1).maybeSingle();

      const pagesRes = await service.from("client_pages").select(CLIENT_PAGES_COLUMNS).eq("lead_id", leadId).order("created_at", { ascending: false });
      if (pagesRes.error) throw pagesRes.error;
      const crawlJob = await latestCrawlJob(service, leadId);

      return json({
        ok: true,
        context: {
          lead,
          onboarding: onboarding ?? null,
          baseline_audit: baselineAudit,
          baseline_audit_id: baselineAuditId,
          baseline_completed_at: baselineCompletedAt,
          report,
          discovery_audit: discovery ?? null,
          crawl: crawl ?? null,
          crawl_job: crawlJob,
          pages: pagesRes.data ?? [],
        },
      });
    }

    /* ══ MANUAL ONBOARDING — the form's data ══════════════════════════════════════════════════════
       READ ONLY. The onboarding row the form edits (the paid row; else the newest row the customer
       started for this lead), the lead fields it prefills from, and what the latest crawl DETECTED
       — offered as suggestions the operator must tap, never filled in. */
    if (action === "onboarding_form") {
      const leadId = text(body.lead_id);
      const { data: lead, error: leadErr } = await service.from("outreach_leads")
        .select("id,business_name,contact_name,email,phone,website,category,search_keyword,derived_town,search_location,amount_paid,status")
        .eq("id", leadId).eq("user_id", user.id).maybeSingle();
      if (leadErr) throw leadErr;
      if (!lead || !isPaidClient(lead as never)) return json({ ok: false, error: "client_not_found", detail: "This client is not in your paid-client list." }, 404);
      const row = await onboardingRowFor(service, leadId);
      const { data: crawlRow } = await service.from("lead_crawl_checks").select("result").eq("lead_id", leadId).maybeSingle();
      const si = (crawlRow as { result?: { siteInfo?: { services?: unknown; towns?: unknown } } } | null)?.result?.siteInfo ?? null;
      return json({ ok: true, form: {
        lead, onboarding: row,
        detected: { services: Array.isArray(si?.services) ? si!.services : [], towns: Array.isArray(si?.towns) ? si!.towns : [] },
      } });
    }

    /* ══ MANUAL ONBOARDING — save ════════════════════════════════════════════════════════════════
       ⛔ THE SAME ROW, THE SAME COLUMNS the customer's onboarding writes (src/lib/manualOnboarding.ts
       buildOnboardingPatch), plus provenance (operator_edited_at/by). One row per paid client:
         · a paid row exists → it is updated;
         · the customer started one that never reached "paid" (a client marked paid by hand) → that
           row is updated and marked paid, so their own answers are kept rather than duplicated;
         · none → one is created with client_source 'manual', exactly as create_manual does.
       ⛔ NEVER plan_tier OR website_addon (money), NEVER a baseline, an audit, a message or an email.
       A new row gets baseline_status 'needs_questions' — the state payment gives it — which the
       paid backstop does NOT start (only an operator-approved question set starts). */
    if (action === "save_onboarding") {
      const leadId = text(body.lead_id);
      const { data: lead, error: leadErr } = await service.from("outreach_leads")
        .select("id,business_name,contact_name,email,phone,website,category,notes,amount_paid,status")
        .eq("id", leadId).eq("user_id", user.id).maybeSingle();
      if (leadErr) throw leadErr;
      if (!lead || !isPaidClient(lead as never)) return json({ ok: false, error: "client_not_found", detail: "This client is not in your paid-client list." }, 404);
      const answers = cleanAnswers(body.answers);
      const problems = answerProblems(answers);
      if (problems.length) return json({ ok: false, error: "invalid_answers", detail: problems.map((p) => p.message).join(" "), problems }, 400);
      const now = new Date().toISOString();
      const existing = await onboardingRowFor(service, leadId);
      /* ⛔ AN EDIT CHANGES ONLY WHAT WAS CHANGED (M-020, manualOnboarding.changedOnboardingPatch): adding a
         service no longer rewrites the site / domain answers, so the Build consents taken on the call stay.
         A save that WOULD take a stored consent away (the operator changed the site answers) is refused
         unless they confirm it: it records that the client withdrew something. */
      const patch = existing ? changedOnboardingPatch(answers, existing, user.id, now) : buildOnboardingPatch(answers, user.id, now);
      const cleared = existing ? consentsCleared(existing, patch) : [];
      if (cleared.length && body.confirm_clear_consents !== true) {
        return json({ ok: false, error: "would_clear_consents", cleared, detail: `This would remove what the client confirmed: ${cleared.join("; ")}. Save again to confirm the client withdrew it.` }, 409);
      }
      let saved: unknown = null;
      if (existing) {
        const promote = existing.status !== "paid"
          ? { status: "paid", ...(existing.baseline_status ? {} : { baseline_status: "needs_questions" }) }
          : {};
        const { data, error } = await service.from("onboarding_responses")
          .update({ ...patch, ...promote }).eq("id", existing.id).eq("lead_id", leadId)
          .select(HUB_ONBOARDING_COLUMNS).maybeSingle();
        if (error) throw error;
        if (!data) return json({ ok: false, error: "onboarding_changed", detail: "The onboarding record changed while you were editing. Reload and try again." }, 409);
        saved = data;
      } else {
        const { data, error } = await service.from("onboarding_responses")
          .insert({ ...patch, lead_id: leadId, status: "paid", baseline_status: "needs_questions", client_source: "manual" })
          .select(HUB_ONBOARDING_COLUMNS).single();
        if (error) throw error;
        saved = data;
      }
      const { patch: leadPatch, notes } = leadPatchFromAnswers(answers, lead as Record<string, unknown>, now);
      if (notes.length) leadPatch.notes = [text((lead as { notes?: unknown }).notes), ...notes].filter(Boolean).join("\n");
      if (Object.keys(leadPatch).length) {
        const { error } = await service.from("outreach_leads").update(leadPatch).eq("id", leadId).eq("user_id", user.id);
        if (error) throw error;
      }
      /* CONTRACT CALL ALERT (2026-10-16): the agency answer typed here is judged like every other route (once per answer). */
      await alertContractAnswer(service, {
        leadId, source: "manual_onboarding", contractEnds: answers.agency_contract_ends,
        answer: contractAlertAnswer(answers.agency_manages === "yes" ? true : answers.agency_manages === "no" ? false : null, answers.agency_contract),
      });
      return json({ ok: true, onboarding: saved });
    }

    /* ══ THE COMPLETE CRAWL INVENTORY — every URL the lead's current crawl found, page by page ════
       READ ONLY. Paged (offset/limit ≤ 1000) with optional filters, so a 5,000-URL site is browsed,
       searched and exported without any row being left out and without one giant response. */
    if (action === "crawl_inventory") {
      const leadId = text(body.lead_id);
      const { data: owned } = await service.from("outreach_leads").select("id").eq("id", leadId).eq("user_id", user.id).maybeSingle();
      if (!owned) return json({ ok: false, error: "client_not_found", detail: "This client is not in your paid-client list." }, 404);
      const jobId = await inventoryJobId(service, leadId);
      if (!jobId) return json({ ok: true, inventory: { job_id: null, total: 0, rows: [] } });
      const limit = Math.max(1, Math.min(1000, Number(body.limit) || 100));
      const offset = Math.max(0, Number(body.offset) || 0);
      let q = service.from("crawl_urls")
        .select("id,url,status,skip_reason,http_status,final_url,source,depth,family:evidence->d->>family,title:evidence->d->>title,words:evidence->d->>words,noindex:evidence->d->>noindex", { count: "exact" })
        .eq("job_id", jobId).eq("kind", "page");
      const status = text(body.status);
      if (["done", "failed", "skipped", "queued", "processing"].includes(status)) q = q.eq("status", status);
      const family = text(body.family);
      if (/^[a-z_]{2,20}$/.test(family)) q = q.eq("evidence->d->>family", family);
      const search = text(body.q).replace(/[%,()]/g, " ").trim().slice(0, 80);
      if (search) q = q.ilike("url", `%${search}%`);
      const { data, error, count } = await q.order("id").range(offset, offset + limit - 1);
      if (error) throw error;
      return json({ ok: true, inventory: { job_id: jobId, total: count ?? 0, offset, limit, rows: data ?? [] } });
    }

    /* RANKING PROTECTION (2026-10-10, src/lib/oldPages.ts): the client's CURRENT site as the stored full
       crawl read it — every page row with how it was found and how many of the site's own pages link to it
       (from the crawl's link graph, when it kept one). Stored rows only: nothing is fetched or spent. The
       browser turns these into the old-pages list (inventoryFromCrawl). */
    if (action === "old_site_pages") {
      const leadId = text(body.lead_id);
      const { data: owned } = await service.from("outreach_leads").select("id").eq("id", leadId).eq("user_id", user.id).maybeSingle();
      if (!owned) return json({ ok: false, error: "client_not_found", detail: "This client is not in your paid-client list." }, 404);
      const jobId = await inventoryJobId(service, leadId);
      if (!jobId) return json({ ok: true, old_site: { job_id: null, rows: [] } });
      const raw: Array<Record<string, any>> = [];
      for (let from = 0; from < 3000; from += 1000) {
        const { data, error } = await service.from("crawl_urls").select("id,url,status,http_status,source,l:evidence->l")
          .eq("job_id", jobId).eq("kind", "page").order("id").range(from, from + 999);
        if (error) throw error;
        raw.push(...(data ?? []));
        if ((data ?? []).length < 1000) break;
      }
      const keyOf = (p: string) => { let k = String(p || "").replace(/[?#].*$/, ""); if (/^https?:\/\//i.test(k)) { try { k = new URL(k).pathname; } catch { /* keep */ } } k = k.toLowerCase().replace(/\/+$/, ""); return k || "/"; };
      const graph = raw.some((r) => Array.isArray(r.l));
      const inbound = new Map<string, number>();
      for (const r of raw) {
        if (!Array.isArray(r.l)) continue;
        const self = keyOf(String(r.url));
        for (const p of new Set((r.l as unknown[]).map((x) => keyOf(String(x))))) if (p !== self) inbound.set(p, (inbound.get(p) ?? 0) + 1);
      }
      const rows = raw.map((r) => ({ url: String(r.url), source: r.source ?? null, status: r.status ?? null, http_status: typeof r.http_status === "number" ? r.http_status : null, inbound: graph ? (inbound.get(keyOf(String(r.url))) ?? 0) : null }));
      return json({ ok: true, old_site: { job_id: jobId, rows } });
    }

    if (action === "create_manual") {
      const businessName = text(body.business_name);
      const location = text(body.location);
      const services = array(body.services);
      const amountPaid = Number(body.amount_paid);
      if (!businessName || !location || !services.length || !Number.isFinite(amountPaid) || amountPaid <= 0) {
        return json({ ok: false, error: "business_name_location_services_and_paid_amount_required", detail: "Business name, location, at least one service and a paid amount are required." }, 400);
      }
      let leadId = text(body.lead_id);
      if (leadId) {
        const { data: matched } = await service.from("outreach_leads").select("id,amount_paid,status,service_terminated_at").eq("id", leadId).eq("user_id", user.id).maybeSingle();
        if (!matched) return json({ ok: false, error: "matching_lead_not_found", detail: "The matched lead could not be found under your account." }, 404);
        /* ⛔ A PAID, REFUNDED OR ENDED CLIENT IS NEVER OVERWRITTEN BY "Add paid client" (pre-sales fix 03,
           M-023): it would replace the recorded amount, date and status of a real payment. */
        if (carriesMoney(matched as never) || clientClosed(matched as never)) {
          return json({ ok: false, error: "already_paid", detail: "This business is already a paid client. Open it in Paid Clients instead of adding it again." }, 409);
        }
      } else {
        const { data: created, error } = await service.from("outreach_leads").insert({
          user_id: user.id, business_name: businessName, contact_name: text(body.contact_name) || null,
          email: text(body.email) || null, phone: text(body.phone) || null, website: text(body.website) || null,
          address: location, search_location: location, derived_town: location, category: services[0],
          services_included: services, amount_paid: amountPaid,
          payment_date: text(body.payment_date) || new Date().toISOString().slice(0, 10), status: "in_delivery",
        }).select("id").single();
        if (error) throw error;
        leadId = created.id;
      }
      const { error: leadError } = await service.from("outreach_leads").update({
        business_name: businessName, contact_name: text(body.contact_name) || null, email: text(body.email) || null,
        phone: text(body.phone) || null, website: text(body.website) || null, address: location, search_location: location,
        derived_town: location, category: services[0], services_included: services,
        amount_paid: amountPaid,
        payment_date: text(body.payment_date) || new Date().toISOString().slice(0, 10), status: "in_delivery",
      }).eq("id", leadId).eq("user_id", user.id);
      if (leadError) throw leadError;
      const onboardingPatch = {
        lead_id: leadId, business_name: businessName, confirmed_location: location, services: services.join(", "),
        services_list: services, areas_list: array(body.service_areas), areas_wanted: array(body.service_areas).join(", "),
        contact_email: text(body.email) || null, gbp_consent: "discuss", status: "paid", baseline_status: "needs_questions",
        /* v5 (2026-10-17): a manual client is a Build client — Optimise is withdrawn, so "optimise_existing" (once the
           blank default) is never written for a new manual client. Rebuild when they have a site, else a new site. */
        client_source: "manual",
        website_route: ["rebuild_existing", "new_site"].includes(text(body.website_route)) ? text(body.website_route) : (text(body.website) ? "rebuild_existing" : "new_site"),
        domain_status: text(body.domain_status) || (text(body.website) ? "existing" : "new"), access_status: text(body.access_status) || null,
      };
      const { data: existingOnboarding } = await service.from("onboarding_responses").select("id")
        .eq("lead_id", leadId).eq("status", "paid").order("updated_at", { ascending: false }).limit(1).maybeSingle();
      const onboardingError = existingOnboarding
        ? (await service.from("onboarding_responses").update(onboardingPatch).eq("id", existingOnboarding.id)).error
        : (await service.from("onboarding_responses").insert(onboardingPatch)).error;
      if (onboardingError) throw onboardingError;
      return json({ ok: true, lead_id: leadId });
    }
    return json({ ok: false, error: "unsupported_action", detail: "Unknown action." }, 400);
  } catch (e) {
    const message = e instanceof Error ? e.message : String((e as { message?: unknown })?.message ?? e);
    /* Log the first line only: a Cloudflare 522 page is 8 KB of HTML and used to fill the log. */
    console.error("[paid-client-hub]", message.split("\n")[0].slice(0, 300));
    /* The API not answering (a 522 page, a fetch failure) is 503 upstream_timeout with a sentence,
       never a bare 500 that reads as a bug in this function. A real database refusal keeps 500 but
       still carries a sentence, so no screen ever prints the raw token. */
    if (isUpstreamOutage(e)) {
      return json({ ok: false, error: "upstream_timeout", detail: "The database did not answer in time. Nothing was changed — try again in a moment." }, 503);
    }
    return json({ ok: false, error: "server_error", detail: `The server could not complete this request (${message.split("\n")[0].slice(0, 120)}). Try again.` }, 500);
  }
});
