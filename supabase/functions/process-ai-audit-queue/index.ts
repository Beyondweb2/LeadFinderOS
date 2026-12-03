import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { paidMode } from "../_shared/protection.ts";
import { SOURCES } from "../_shared/enrichment/sources.ts";
import { runEnrichSource, recordCostCorrection } from "../_shared/enrichment/runner.ts";
import { googleAiModeApplies } from "../../../src/lib/aiOverview.ts";
import { startAiSearch, buildAiSearchInput, pollAiSearchRun, fetchAiSearchItems, normalizeAiSearch, captureGoogleSerp, toCountryCode, aiOverviewStamp, AI_OVERVIEW_META_KEY, AI_SEARCH_ACTOR, AI_SEARCH_LANES, type AiSearchLane, type AiSearchResult } from "../_shared/enrichment/ai-search.ts";
import { abortApifyRun, getApifyRunLogTail } from "../_shared/enrichment/apify.ts";
import { hedgeMayStart, isCapacityRefusal, slotBudget, slotCounter } from "../_shared/enrichment/apify-slots.ts";
import { readApifyLive, startApifyRunExplained } from "../_shared/enrichment/apify-start.ts";
import { HEAL_BASE_KEY, HEAL_ROW_KEY, healMerge, isHealRun } from "../../../src/lib/auditSelfHeal.ts";
import { checkRateDrop } from "../_shared/ai-search-health.ts";
import { refundGuardRow } from "../_shared/usage-refund.ts";
import {
  APIFY_RUN_TIMEOUT_SECS, CYCLE_META_KEY, FAILURES_META_KEY, LANES_META_KEY, MISSING_META_KEY, addFailure, afterLaneFailure, failureNote, firstItem,
  initialLanes, liveLaneCount, mergeLaneItems, missingLanes, pastDeadline, readLanes, type Lanes,
  SCORED_LANES, HEDGE_AFTER_MS, addHedgeLanes, foldNormalItem, laneAgeLimitMs, laneMaxTries, scoredSettled, buildScoredInput, type LaneState,
} from "../_shared/enrichment/ai-search-lanes.ts";
import {
  AIO_FIRST_META_KEY, AIO_REASON_META_KEY, AIO_RETRY_META_KEY, GOOGLE_AI_RETRY_SECRET, aioReasonFor, aioRetryAppliesTo, SCRAPE_META_KEY,
  keepFirstAfterRetry, mergeAioRetry, parseAioRetryMode, scrapeEvidence, shouldRetryAio,
} from "../_shared/enrichment/google-ai-retry.ts";
import {
  mayFinishWithoutStragglers,
  TARGETING_STRAGGLER_ERROR,
} from "../_shared/targeting-straggler.ts";
import { runSeoScanCore } from "../_shared/enrichment/seo-scan-core.ts";
import { refreshApifyUsage } from "../_shared/enrichment/apify-usage.ts";
import { advanceBaseline, sweepStalledBaselines, ensureBaselinesForPaidOnboardings, fireDueRemeasures } from "../_shared/audit-baseline.ts";
import { linkPresaleBaselines, presaleSweepDue } from "../_shared/presale-baseline.ts";
import { maybeSendFreeCheckResult } from "../_shared/free-check-result.ts";
import { maybeSendRemeasureResults, resultsSweepDue, sweepUnsentRemeasureResults } from "../_shared/remeasure-results.ts";
import { toWhatsAppNumber } from "../_shared/whatsapp-send.ts";
import { reconcileFirstReplyAuditIntents } from "../_shared/first-reply-audit.ts";
import { AUDIT_ONLY_STATUS, autoReplyEnvOn, effectiveReplyMode, phoneSuppressed } from "../_shared/auto-reply-rules.ts";
import { WAITING_PITCH_EXPIRED_REASON, WAITING_PITCH_STATUSES, pitchMayFollowAudit, waitingPitchCutoffIso } from "../../../src/lib/auditPitchRule.ts";
import { seoScanAllowed } from "../../../src/lib/auditKind.ts";
import { cellNamed } from "../../../src/lib/namedSignal.ts";
import { CRAWL_CHECK_VERSION } from "../../../src/lib/crawlCheck.ts";
import { SITE_EVIDENCE_VERSION } from "../../../src/lib/siteEvidence.ts";
import { HOOK_DECIDING_ENGINE, advanceHookState, evaluateHookQuestion, isHookState, shouldDeepCrawl } from "../../../src/lib/hookAudit.ts";
import { advanceSequentialHook, isSequentialHookState } from "../../../src/lib/hookScore.ts";
import { RETRY_CLEAN_CAP, runSettlement, shouldInvokeCleaning, finaliseReadiness, markCleaningExhausted } from "../_shared/run-finalise.ts";
import { cleaningSweepDue } from "../_shared/cleaning-sweep.ts";
import { checkAuditCompleteness } from "../_shared/audit-alerts.ts";
import { sweepSelfHeal } from "../_shared/quick-check-retry.ts";
import { AUDIT_RUN_CAP_USD, auditRunCapUsd } from "../../../src/lib/auditLimits.ts";
import { POOL_DAILY_CAP_USD, budgetDecision, budgetPoolForPurpose, refusalRowError, type ApifyUsage, type BudgetPool } from "../../../src/lib/auditBudget.ts";
import { latestApifyUsage } from "../_shared/audit-budget.ts";
import { isAggregatorUrl } from "../_shared/aggregators.ts";
import { triggerSiteShot } from "../_shared/site-shot-trigger.ts";

// process-ai-audit-queue — cron-driven drain of ai_audit_queue, modelled on
// process-whatsapp-queue. ASYNC start-and-poll: each tick (a) POLLs in-flight Apify runs and
// folds any that SUCCEEDED, then (b) STARTs pending questions in PARALLEL (fan-out). A question
// row carries its Apify runId in result._apify while 'running', so the actor's multi-minute
// scrape is decoupled from the edge function's ~150s wall-clock — slow questions poll across
// ticks instead of aborting. Once a run's rows are all settled, they fold into
// ai_audit_runs.results and mention_rate.
//
// A PER-AUDIT/RUN cost cap (CAP_USD) stops a run that would exceed the cap: its
// remaining rows are dropped and the run is marked 'capped' (rows carry error 'cost_cap'). A full
// queue is NOT a cap: those rows are deferred back to 'pending' and retried next tick. All writes use the
// service key; user_id is carried explicitly from the queue/audit rows.

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

// ASYNC model: starts are just ~1s POST /runs calls, so we fan OUT — start many questions per
// tick and let them scrape concurrently on Apify (Phase-1 confirmed plan concurrency = 32).
/* GLOBAL IN-FLIGHT CEILING, so the audit queue cannot consume the whole Apify concurrency
   allowance. Directory scrapes share that allowance and starved on 2026-07-26 while a 6-audit
   batch was draining: this queue previously started rows up to START_BATCH per tick with no regard
   for how many actor runs were already live, so a big batch could hold 18+ concurrent runs.

   MEASURED FROM THE ACCOUNT (Apify STARTER): maxConcurrentActorRuns = 32, memory pool = 64GB.
   Question actors take 1024MB each and run ~155s; the other actors we use take 4096MB.

   24 for audits leaves 8 free. 8 is comfortably more than directory scrapes and enrichment need at
   once (a scrape is typically a single crawler run), and 24 is also the largest ceiling that keeps
   the MEMORY pool safe in the pessimistic mix: 24x1024MB + one 4096MB scan + 8x4096MB of scrapes =
   61,440MB of 65,536MB. Note that a SMALLER audit ceiling is worse here, not better - reserving 16
   slots for 4096MB actors would need 86,016MB and overcommit the pool. */
const AUDIT_IN_FLIGHT_CEILING = 24;
/* How much of a tick may already be spent before the (slow) SEO scan is deferred to the next one.
   Its actor allows up to 110s, and the cron now fires every 30s, so keep this well under the
   platform's invocation limit: draining + a scan must still finish comfortably. */
const SEO_TICK_BUDGET_MS = 20_000;
const START_BATCH = 12;          // max pending rows to START (claim) per tick — parallel fan-out,
                                 // kept well under the 32 concurrency ceiling to leave headroom for
                                 // other actors (SEO/maps). Total drain time ≈ the SLOWEST question,
                                 // not the sum — the key to sub-10-min audits.
const POLL_BATCH = 32;           // max in-flight 'running' rows to POLL per tick (across all runs).
/* SPEND CAPS. Re-costed 2026-07-30 against BILLED spend (ai_audit_runs.actor_cost_usd), not a price
   list: $0.0125 per question — see SOURCES.ai_search, measured at $0.01155 and rounded up — plus
   $0.12 per SEO scan. The previous arithmetic here used $0.0025 per question, which was ~4.6x low, so
   every figure below moved. VALUES ARE UNCHANGED; only the sums they were justified by are corrected.

   CAP_USD: the worst LEGITIMATE run is 12 questions plus one SEO scan = $0.15 + $0.12 = $0.27
   (previously believed $0.15). $1.00 leaves ~3.7x headroom, not the ~7x this comment used to claim.
   A paid baseline run is 10 questions = $0.125, or $0.245 with a scan, so it still cannot be
   truncated by the cap — the guarantee path is unaffected. A runaway run stops at $1. */
const CAP_USD = AUDIT_RUN_CAP_USD; // per-RUN Apify cost ceiling (this audit run) — src/lib/auditLimits.ts, the one figure the dialog also reads
/* ⛔ THERE IS NO SINGLE $12 CAP ANY MORE (corrected 2026-10-15; the note that stood here described the
   2026-07-30 world). The spend ceilings are, in src/lib/auditBudget.ts + auditLimits.ts:
     · per RUN     CAP_USD = AUDIT_RUN_CAP_USD ($1), enforced below;
     · per DAY     POOL_DAILY_CAP_USD — a rolling-24h ceiling PER BUDGET POOL, per user: prospecting $12 (the old
                   "$12" — it is now only the prospecting pool), the guarantee (baseline, remeasure) and other
                   client work each their own, so a day of prospecting can never refuse a paying client;
     · per MONTH   APIFY_RESERVE_PCT — prospecting pauses at 85% of the Apify cap, client work keeps going to its own
                   reserve, baselines to 100% (at the cap itself every audit AND every SEO scan stops).
   These are ceilings this app enforces on ITSELF; none says anything about the shared Apify account's balance,
   which is what actually took the audit engine down for five hours (visible only in the Apify dashboard).
   History kept short: $8 → $12 on 2026-07-30 (a tripped cap leaves a part-drained audit, which is worse than the
   spend), then split into pools on 2026-10-04. A hook / bulk prospecting audit runs no SEO scan and, since
   2026-10-15, asks one question at a time and stops at the first answer that does not name the lead. */
const MAX_ATTEMPTS = 3;          // per queue row: START failures / stranded-claim reclaims before it's marked failed.
                                 // A run that STARTED and then failed or hung no longer retries the same way: the
                                 // question splits into per-engine lanes (ai-search-lanes.ts, v1-audits-always-finish).
// Async guards (RUN_TIMEOUT_MS is gone — nothing blocks on the scrape any more):
const MAX_RUN_AGE_MS = 12 * 60 * 1000;  // a started run must reach terminal within 12 min, else the
                                        // poll treats it as a failed attempt (and aborts it on Apify).
                                        // MUST sit ABOVE the actor's real max runtime: runs legitimately
                                        // take up to ~9 min (some ~12 min still succeed). At 5 min the guard
                                        // was culling healthy-but-slow runs → serial retry-storm (a 5-question
                                        // audit burned 8 Apify runs / 16.4 min). 12 min only catches
                                        // genuinely-hung runs, letting normal-slow ones finish on attempt 1.
const STALE_RUNNING_MS = 3 * 60 * 1000; // reclaim rows stuck 'running' with NO runId (a tick died
                                        // between claim and start) — rows WITH a runId are governed by
                                        // MAX_RUN_AGE_MS in the poll path, never by this reclaim.
const SEO_TIMEOUT_MS = 60_000;   // single-page SEO audit — well under the wall-clock (its own tick)
// mention_rate is scored over the engines the audit targeted (the queue row's list).
const DEFAULT_ENGINES = ["chatgpt", "gemini"];


function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

// deno-lint-ignore no-explicit-any
type Row = any;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";

    // --- Auth: internal cron (x-cron-secret or service-role bearer) OR admin JWT ---
    const cronSecret = Deno.env.get("CRON_SECRET") ?? "";
    const authHeader = req.headers.get("Authorization") ?? "";
    const isCron =
      (!!cronSecret && req.headers.get("x-cron-secret") === cronSecret) ||
      (!!serviceKey && authHeader === `Bearer ${serviceKey}`);
    const service = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

    if (!isCron) {
      const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
      if (!token) return json({ ok: false, error: "unauthorized" }, 401);
      const userClient = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: `Bearer ${token}` } } });
      const { data: u } = await userClient.auth.getUser();
      if (!u?.user) return json({ ok: false, error: "unauthorized" }, 401);
      const { data: roleRow } = await service
        .from("user_roles").select("role").eq("user_id", u.user.id).eq("role", "admin").maybeSingle();
      if (!roleRow) return json({ ok: false, error: "forbidden" }, 403);
    }

    /* The reply webhook only records durable intent. Reconciliation lives on this existing cron so
       a cold-start/network failure cannot strand a qualifying first reply, and it runs before the
       Apify token guard because creating the queue is separate from consuming it. */
    try {
      const replyRecovery = await reconcileFirstReplyAuditIntents(service);
      if (replyRecovery.checked) console.log(`[first-reply-audit] reconciliation ${JSON.stringify(replyRecovery)}`);
    } catch (e) {
      console.error("[first-reply-audit] reconciliation failed:", e instanceof Error ? e.message : String(e));
    }

    const apifyToken = Deno.env.get("APIFY_TOKEN") ?? "";
    if (!apifyToken) return json({ ok: true, skipped: "no_apify_token", processed: 0 });
    /* ⛔ THE PAID-ACTION CONTROL (2026-09-29, docs/abuse-cost-protection.md), read once per tick.
       all_stop           — NO new Apify run starts (PHASE B claims nothing) and no SEO scan runs. Runs
                            already started are still POLLED (a poll is free) so they finish and nothing
                            is stranded past MAX_RUN_AGE_MS.
       prospecting_paused — only MEASUREMENT work starts (the baseline-priority set: baselines,
                            re-measures, discovery, measurement — the audits with baseline_target_runs);
                            ordinary prospecting audits stay pending until the pause lifts. */
    const tickMode = await paidMode(service);

    const estCost = SOURCES.ai_search.estCostUsd;
    /** Runs whose rows this tick ended before the poll (the pending deadline sweep) — finalised with the rest. */
    const touchedRunsEarly = new Set<string>();

    // 0) Reclaim rows stranded in 'running' WITHOUT an Apify runId — i.e. a tick died between the
    //    pending→running claim and the start call, so the row never got a runId and would otherwise
    //    wedge the run. Reset those back to 'pending' (attempts+1, or 'failed' once exhausted).
    //    CRITICAL (async): a 'running' row that DOES carry result._apify.runId is legitimately
    //    long-lived (the actor scrapes for minutes) — it is governed by MAX_RUN_AGE_MS in the poll
    //    path, NOT here. Reclaiming it would strand a live actor run and start a duplicate, so we
    //    skip any row with a runId. Needs ai_audit_queue.updated_at; best-effort.
    try {
      const staleBefore = new Date(Date.now() - STALE_RUNNING_MS).toISOString();
      const { data: stale } = await service
        .from("ai_audit_queue").select("id, attempts, run_id, result")
        .eq("status", "running").lt("updated_at", staleBefore);
      // skip live async runs — a normal run (result._apify) or a question split into per-engine lanes (result._lanes)
      const staleRows = ((stale ?? []) as Row[]).filter((r) => !r.result?._apify?.runId && !readLanes(r.result));
      // Don't reclaim rows that belong to a cancelled run — re-queueing them would resurrect a
      // run the user stopped. Leave them; the cancelled path (finalise) cleans them up.
      const cancelledStaleRuns = new Set<string>();
      const staleRunIds = [...new Set(staleRows.map((r) => r.run_id))];
      if (staleRunIds.length) {
        const { data: cRuns } = await service
          .from("ai_audit_runs").select("id").in("id", staleRunIds).eq("status", "cancelled");
        for (const cr of (cRuns ?? []) as Row[]) cancelledStaleRuns.add(cr.id);
      }
      for (const r of staleRows) {
        if (cancelledStaleRuns.has(r.run_id)) continue; // cancelled run → don't re-queue
        const attempts = (Number(r.attempts) || 0) + 1;
        const failed = attempts >= MAX_ATTEMPTS;
        await service.from("ai_audit_queue").update({
          status: failed ? "failed" : "pending",
          attempts,
          ...(failed ? { result: { error: "stuck_running_reclaimed" } } : {}),
        }).eq("id", r.id);
      }
    } catch (e) {
      console.error("[process-ai-audit-queue] reclaim skipped (updated_at column missing?):", e instanceof Error ? e.message : e);
    }

    /* 0b) NOTHING WAITS FOR EVER (v1-audits-always-finish). A question that was started at least once and is back in
       'pending' (a start that failed, a deferral) past ROW_DEADLINE_MS is ended, so its audit can finish as
       "Audit incomplete" instead of spinning. 'running' rows past the deadline are ended in the poll (pollRow), which can
       still keep what they brought back. Rows never started (attempts 0) are a backlog, not stuck: left alone. */
    try {
      const { data: oldPending } = await service
        .from("ai_audit_queue").select("id, run_id, attempts, updated_at")
        .eq("status", "pending").gt("attempts", 0)
        .lt("updated_at", new Date(Date.now() - 60 * 60 * 1000).toISOString()).limit(100);
      for (const r of (oldPending ?? []) as Row[]) {
        // Untouched in 'pending' for the whole deadline (a re-opened retry or a deferral moves updated_at).
        if (!pastDeadline({ startedAt: r.updated_at, attempts: Number(r.attempts) || 0, nowMs: Date.now() })) continue;
        await service.from("ai_audit_queue")
          .update({ status: "failed", result: { error: "deadline_exceeded" } })
          .eq("id", r.id).eq("status", "pending");
        touchedRunsEarly.add(r.run_id);
      }
    } catch (e) {
      console.error("[process-ai-audit-queue] pending deadline sweep failed:", e instanceof Error ? e.message : e);
    }

    // 0a2) PAID BASELINE safety net. MUST stay above the SEO step: that step returns early on
    //      its own tick, so anything after it is skipped on those ticks. The completion hook
    //      below is one-shot, and when its single attempt failed a paid baseline stayed at one
    //      run forever while the customer was promised a 3-run average. This re-drives any
    //      baseline below its target. advanceBaseline refuses to start a repeat while one is in
    //      flight, so running it every tick is one cheap query, not a fan-out.
    try {
      await sweepStalledBaselines(service);
    } catch (e) {
      console.error("[process-ai-audit-queue] baseline sweep failed:", e instanceof Error ? e.message : String(e));
    }

    // Wall-clock budget for this invocation. The SEO step at the end is the only genuinely slow
    // thing in a tick (its actor allows up to 110s), so it is skipped when the draining work has
    // already used most of the budget. Skipping costs nothing: the next tick picks it up, and the
    // scan is idempotent (results.seo is the done-marker).
    const tickStartedAt = Date.now();

    /* 0a1) APIFY ACCOUNT USAGE. Reads the real monthly figure and records it where we can see it,
            throttled to once per 15 min, so the warning arrives before Apify stops serving rather
            than after. One unbilled API call; never fatal. */
    let apifyUsage: Awaited<ReturnType<typeof refreshApifyUsage>> = null;
    try {
      apifyUsage = await refreshApifyUsage(service, apifyToken);
    } catch (e) {
      console.warn("[process-ai-audit-queue] apify usage refresh failed:", e instanceof Error ? e.message : String(e));
    }
    /* The reading the Apify reserve is judged on this tick: the fresh snapshot when this tick took
       one, else the newest stored one (refreshed every 15 min). Null = unknown = never refuses. */
    const apifyNow: ApifyUsage | null = apifyUsage
      ? { usedUsd: apifyUsage.monthlyUsageUsd, capUsd: apifyUsage.maxMonthlyUsageUsd }
      : await latestApifyUsage(service);

    // 0a3) PAID CLIENT baseline backstop. The stripe webhook starts the baseline on the payment
    //      event, but that is a single network attempt. This guarantees the outcome: any PAID
    //      onboarding row whose lead has no baseline gets one started here, every tick, until it
    //      does. startPaidBaseline is idempotent, so this is one cheap query when there is nothing
    //      to do. Must also stay ABOVE the SEO step, which returns early on its own ticks.
    try {
      await ensureBaselinesForPaidOnboardings(service);
    } catch (e) {
      console.error("[process-ai-audit-queue] paid-baseline backstop failed:", e instanceof Error ? e.message : String(e));
    }

    // 0a4) DAY-28 REPLAYS — fire and stamp (Paul, 2026-09-12). Reads outreach_leads.remeasure_due_date
    //      and computes nothing; refuses refunded, archived and unpaid; one replay per baseline,
    //      enforced by the claim trigger + partial unique index, not by this tick. One cheap query
    //      when nothing is due, which is every tick but a handful a month.
    try {
      await fireDueRemeasures(service);
    } catch (e) {
      console.error("[process-ai-audit-queue] day-28 replay tick failed:", e instanceof Error ? e.message : String(e));
    }

    // 0a4b) A FULL BASELINE RUN BEFORE THEY PAID becomes the approved one (2026-12-03, presale-baseline.ts). Database only: nothing is asked.
    if (presaleSweepDue(Date.now())) {
      try {
        await linkPresaleBaselines(service);
      } catch (e) {
        console.error("[process-ai-audit-queue] pre-sale baseline link failed:", e instanceof Error ? e.message : String((e as { message?: unknown })?.message ?? e));
      }
    }

    // 0a5) HELD FOUR-WEEK RESULTS (2026-10-04, C-10). A result held at finalisation (copy not approved,
    //      unproven, …) used to be held for ever. Every RESULTS_SWEEP_EVERY_MS the unsent, frozen replays
    //      are re-offered to the same claim-first sender — quietly, so a standing hold is not re-emailed.
    if (resultsSweepDue(Date.now())) {
      try {
        const swept = await sweepUnsentRemeasureResults(service);
        for (const s of swept) if (s.outcome.kind === "sent") console.log(`[process-ai-audit-queue] held four-week results sent for ${s.auditId}`);
      } catch (e) {
        console.error("[process-ai-audit-queue] results sweep failed:", e instanceof Error ? e.message : String(e));
      }
    }

    // NOTE: the SEO step used to live HERE, before question draining, and it returned from the
    // tick as soon as it scanned one run. That made every website audit cost a whole tick before
    // any question could start: measured on a 6-audit batch (4 with websites), the first question
    // did not start for ~4 minutes and the whole batch took 8-10. It now runs at the END of the
    // tick instead, so questions are always started and polled first. See "SEO STEP LAST" below.

    // Shared helpers ────────────────────────────────────────────────────────────
    // Cache audit lookups (country + business name) per audit_id.
    /* ⚠️ businessType and locationText are fetched for the NAME MATCHER, not for the scrape. They
       let nameMatches try a shortened prefix of the business name when the strict core misses —
       "DK Gas Professional" where the answer says exactly that but the stored core demands more.
       Distinctiveness is judged by stripping the trade and the town, so it needs both. Absent, the
       matcher keeps its strict behaviour. */
    /* `pool` — the audit's budget pool, from its STORED purpose (src/lib/auditBudget.ts). A missing
       purpose reads as prospecting: the most restricted pool, never the guarantee's. */
    const auditCache = new Map<string, { retryOk?: boolean; aiMode: boolean; businessName: string; businessType: string; locationText: string; countryCode: string; userId: string; pool: BudgetPool }>();
    async function getAudit(auditId: string) {
      if (auditCache.has(auditId)) return auditCache.get(auditId)!;
      const { data: a } = await service
        .from("ai_audits").select("business_name, business_type, location_text, country, user_id, audit_purpose, created_at").eq("id", auditId).maybeSingle();
      /* The date the Google AI retry rule is judged on: this audit's own created_at, EXCEPT a client's day-28 re-measure,
         which follows its BASELINE's (same method before and after). A failed lookup leaves it null = no retry. */
      let methodCreatedAt: string | null = a?.created_at ?? null;
      try {
        const { data: lead, error: leadErr } = await service.from("outreach_leads").select("baseline_audit_id").eq("remeasure_audit_id", auditId).maybeSingle();
        if (leadErr) methodCreatedAt = null;
        else if (lead?.baseline_audit_id) {
          const { data: b, error: bErr } = await service.from("ai_audits").select("created_at").eq("id", lead.baseline_audit_id).maybeSingle();
          methodCreatedAt = bErr ? null : (b?.created_at ?? null);
        }
      } catch { methodCreatedAt = null; }
      const v = {
        retryOk: aioRetryAppliesTo(methodCreatedAt),
        /* Google AI Mode instead of the Overview, decided by the same method date (a re-measure follows its baseline). */
        aiMode: googleAiModeApplies(methodCreatedAt),
        businessName: a?.business_name ?? "",
        businessType: a?.business_type ?? "",
        locationText: a?.location_text ?? "",
        countryCode: toCountryCode(a?.country ?? null),
        userId: a?.user_id ?? "",
        pool: budgetPoolForPurpose(a?.audit_purpose),
      };
      auditCache.set(auditId, v);
      return v;
    }
    // Accumulated per-run Apify cost. `attempts` = number of actor runs STARTED for a row, so
    // sum(attempts)*estCost is the run's spend so far (async: cost is incurred at start).
    const runCost = new Map<string, number>();
    const runQuestionCount = new Map<string, number>();
    async function accumulatedCost(runId: string): Promise<number> {
      if (runCost.has(runId)) return runCost.get(runId)!;
      const { data: rows } = await service.from("ai_audit_queue").select("attempts").eq("run_id", runId);
      const spent = (rows ?? []).reduce((s: number, r: Row) => s + (Number(r.attempts) || 0) * estCost, 0);
      runCost.set(runId, spent);
      runQuestionCount.set(runId, (rows ?? []).length);
      return spent;
    }
    /* This run's own ceiling: scales with its question count (auditRunCapUsd), so a 39-question run is not cut off at the
       flat $1 that was sized for 20. */
    async function runCapUsd(runId: string): Promise<number> {
      await accumulatedCost(runId);
      return auditRunCapUsd(runQuestionCount.get(runId) ?? 0);
    }
    const cappedRuns = new Set<string>();
    const touchedRuns = new Set<string>(touchedRunsEarly);

    // ── PHASE A: POLL in-flight Apify runs ────────────────────────────────────────
    // Every 'running' row carrying result._apify.runId is a scrape in progress. Poll them ALL
    // concurrently (across every active audit) so parallel runs advance together. Each poll is a
    // SHORT HTTP call — it never blocks on the scrape, so many can run inside one tick.
    const { data: inflight } = await service
      .from("ai_audit_queue")
      .select("id, run_id, audit_id, user_id, question, attempts, result, created_at, updated_at")
      .eq("status", "running")
      .limit(POLL_BATCH);
    const waiting = ((inflight ?? []) as Row[]).filter((r) => r.result?._apify?.runId || readLanes(r.result));
    for (const r of waiting) touchedRuns.add(r.run_id);
    /* Apify slots held by per-engine lanes BEYOND the one slot their row already counts as (PHASE B's headroom counts
       'running' rows). Recomputed as lanes start and settle this tick. */
    const extraLaneSlots = new Map<string, number>();
    for (const r of waiting) extraLaneSlots.set(r.id, Math.max(0, (r.result?._apify?.runId ? 1 : 0) + liveLaneCount(readLanes(r.result)) - 1));
    /* 'running' rows that hold NO Apify run right now (lanes waiting for a slot, a healed ask before its lane starts):
       PHASE B's row count must not treat them as holding a slot (v1-audits-self-healing). */
    const idleRows = new Set<string>();
    for (const r of waiting) if (!r.result?._apify?.runId && liveLaneCount(readLanes(r.result)) === 0) idleRows.add(r.id);

    /* ══ THE RUN SCHEDULER (v1-audits-self-healing, _shared/enrichment/apify-slots.ts) ══════════════════════════════
       One slot budget for the whole tick: the fewer of our audit ceiling minus our live runs, and Apify's own live free
       runs/memory minus what the other actors keep. EVERY AI-search start below takes a slot first (lanes, hedges, new
       questions); no slot = the start waits for a later tick, never a failed try. Hedges go last (hedgeMayStart). On
       19 Nov 16:17 the hedges asked for ~30 more runs on a plan already holding ~30 of 32, Apify refused them, and seven
       audits finished without Gemini. */
    const ownLiveRuns = waiting.reduce((n, r) => n + (r.result?._apify?.runId ? 1 : 0) + liveLaneCount(readLanes(r.result)), 0);
    const apifyLive = apifyToken ? await readApifyLive(apifyToken) : null;
    const slots = slotCounter(slotBudget({ ownLiveRuns, ceiling: AUDIT_IN_FLIGHT_CEILING, live: apifyLive }));
    const { count: waitingQuestions } = await service.from("ai_audit_queue").select("id", { count: "exact", head: true }).eq("status", "pending");
    if (apifyLive && slots.free < 4) console.log(`[scheduler] Apify ${apifyLive.activeRuns ?? "?"}/${apifyLive.maxRuns ?? "?"} runs, ${apifyLive.memoryUsedGb ?? "?"}/${apifyLive.memoryMaxGb ?? "?"} GB; ours ${ownLiveRuns}; free slots ${slots.free}; waiting questions ${waitingQuestions ?? 0}`);

    /* ══ GOOGLE AI ONE-TIME RETRY — OFF UNLESS THE SECRET SAYS OTHERWISE (2026-10-27) ═════════════
       See _shared/enrichment/google-ai-retry.ts. A question whose first run came back "not shown" may be
       asked ONCE more; only the Google AI answer is taken from the second run, so no score moves except by
       gaining a Google AI answer. The row stays 'running' while the retry is in flight (its first result
       carried in result._aio_first), so the run cannot settle without it, and a retry that fails, ages out
       or cannot start leaves the first result standing. Sample mode counts the retries already started
       since its start time and fails CLOSED if that count cannot be read. */
    const retryMode = parseAioRetryMode(Deno.env.get(GOOGLE_AI_RETRY_SECRET));
    let sampleBase = 0;
    if (retryMode.kind === "sample") {
      const { count: usedSoFar, error: usedErr } = await service
        .from("ai_audit_queue")
        .select("id", { count: "exact", head: true })
        .gte("updated_at", retryMode.since)
        .not("result->>_aio_retry", "is", null);
      sampleBase = usedErr || usedSoFar == null ? retryMode.limit : usedSoFar;
    }
    let retriesThisTick = 0;
    async function startAioRetry(row: Row, audit: { userId: string; pool: BudgetPool; countryCode: string }, first: Record<string, unknown>): Promise<boolean> {
      try {
        const spent = await accumulatedCost(row.run_id);
        if (spent + estCost > await runCapUsd(row.run_id)) return false; // this run's own budget has no room for another run
        const outcome = await runEnrichSource<{ runId: string; datasetId: string | null }>({
          service,
          userId: audit.userId || row.user_id,
          type: "ai_search",
          cacheKey: `aiaudit:${row.id}:aioretry`,
          estCostUsd: estCost,
          capUsd: POOL_DAILY_CAP_USD[audit.pool],
          budgetPool: audit.pool,
          noCacheWrite: () => true,
          run: async () => {
            const { runId, datasetId } = await startAiSearch(String(row.question), audit.countryCode, apifyToken, { aiMode: audit.aiMode, runTimeoutSecs: APIFY_RUN_TIMEOUT_SECS });
            return { result: { runId, datasetId }, costUsd: estCost };
          },
        });
        if (outcome.capReached || !outcome.result?.runId) return false;
        runCost.set(row.run_id, spent + estCost);
        await service.from("ai_audit_queue").update({
          attempts: (Number(row.attempts) || 0) + 1,
          result: {
            _apify: { runId: outcome.result.runId, datasetId: outcome.result.datasetId ?? null, startedAtTick: new Date().toISOString() },
            [AIO_FIRST_META_KEY]: first,
            [AIO_RETRY_META_KEY]: "running",
          },
        }).eq("id", row.id);
        console.log(`[ai-audit] Google AI retry started q="${String(row.question).slice(0, 60)}" run=${outcome.result.runId}`);
        return true;
      } catch (e) {
        console.error("[process-ai-audit-queue] Google AI retry not started:", e instanceof Error ? e.message : e);
        return false;
      }
    }

    /** A finished question's dataset items as the stored result (shared by the normal run and the per-engine lanes). */
    async function resultFromItems(row: Row, items: unknown[]): Promise<{ result: Record<string, unknown>; aio: ReturnType<typeof aiOverviewStamp> }> {
      const audit = await getAudit(row.audit_id);
      const result = normalizeAiSearch(items, audit.businessName, {
        trade: audit.businessType, town: audit.locationText,
      }) as Record<string, unknown>;
      /* The Google organic results the actor returned for this same question. Stored beside the
         other meta keys, NOT as an engine — see the long note at captureGoogleSerp.
         ⛔ COSTS NOTHING EXTRA: the actor scrapes the SERP as its base output on every question
         whether we keep it or not, and these items are already in memory. No extra run, no extra
         Apify request, no change to the actor input.
         ⚠️ Attached only when the actor actually returned an organic block, so "no capture" and
         "Google returned nothing" stay distinguishable in the stored row. */
      const serp = captureGoogleSerp(items);
      if (serp) result._google_serp = serp;
      /* Google AI Overview, shown or not shown (display only — see aiOverviewStamp). Only new
         questions carry the stamp, so an old audit is never re-read as "no overview shown". */
      const aio = aiOverviewStamp(items, result as AiSearchResult);
      if (aio) result[AI_OVERVIEW_META_KEY] = aio;
      /* A question with no Google AI stamp (the dash) always says why. */
      const aioReason = aioReasonFor(items, aio);
      if (aioReason) result[AIO_REASON_META_KEY] = aioReason;
      /* What the scraper RETURNED for this question (results page? AI Overview block? text?) so "Google
         showed none" can be told from "the scraper missed it". Recording only — nothing reads it for a score. */
      result[SCRAPE_META_KEY] = scrapeEvidence(items, result as AiSearchResult);
      return { result, aio };
    }

    /** The cap counted estCost when a run STARTED; book the difference once Apify has told us the real figure. */
    async function reconcileCost(row: Row, usageTotalUsd: number | null): Promise<void> {
      if (usageTotalUsd == null) return;
      const audit = await getAudit(row.audit_id);
      await recordCostCorrection(service, {
        userId: audit.userId || row.user_id || null,
        type: "ai_search",
        estimatedUsd: estCost,
        actualUsd: usageTotalUsd,
        note: "ai_search_poll_reconcile",
        budgetPool: audit.pool,
      });
    }

    /* ══ PER-ENGINE LANES (v1-audits-always-finish, _shared/enrichment/ai-search-lanes.ts) ═══════════════════════
       After a question's normal run fails, each engine still missing is asked in its own Apify run. Same doors as
       every other start: the run's own cost cap, the budget pool's daily cap, the Apify reserve, the paid-action mode. */
    /* The caller has ALREADY taken the slot. { wait } = Apify said the plan is full (isCapacityRefusal): the lane stays
       pending with its tries untouched. { failed } = a real start failure, in Apify's own words. */
    async function startLaneRun(row: Row, lane: AiSearchLane, tries: number): Promise<{ runId: string; datasetId: string | null } | { refused: string } | { wait: string } | { failed: string }> {
      const audit = await getAudit(row.audit_id);
      const reserve = budgetDecision({ pool: audit.pool, poolSpentUsd: 0, estCostUsd: 0, apify: apifyNow, capUsd: Number.POSITIVE_INFINITY });
      if (!reserve.allowed && reserve.reason === "apify_reserve") return { refused: refusalRowError("apify_reserve") };
      const spent = await accumulatedCost(row.run_id);
      if (spent + estCost > await runCapUsd(row.run_id)) return { refused: "cost_cap" };
      try {
        const outcome = await runEnrichSource<{ runId: string; datasetId: string | null }>({
          service,
          userId: audit.userId || row.user_id,
          type: "ai_search",
          cacheKey: `aiaudit:${row.id}:lane:${lane}:${tries}`,
          estCostUsd: estCost,
          capUsd: POOL_DAILY_CAP_USD[audit.pool],
          budgetPool: audit.pool,
          noCacheWrite: () => true,
          run: async () => {
            const { runId, datasetId } = await startApifyRunExplained(AI_SEARCH_ACTOR, buildAiSearchInput(String(row.question), audit.countryCode, { aiMode: audit.aiMode, lane }), apifyToken, APIFY_RUN_TIMEOUT_SECS);
            return { result: { runId, datasetId }, costUsd: estCost };
          },
        });
        if (outcome.capReached) return { refused: refusalRowError("pool_cap") };
        if (!outcome.result?.runId) return { failed: "no_run_id" };
        runCost.set(row.run_id, spent + estCost);
        return { runId: outcome.result.runId, datasetId: outcome.result.datasetId ?? null };
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        console.error(`[process-ai-audit-queue] lane ${lane} not started:`, msg);
        return isCapacityRefusal(msg) ? { wait: msg } : { failed: msg };
      }
    }

    /** The lanes as stored on a settled row: their outcome, not their (large) items. */
    function laneSummary(lanes: Lanes): Record<string, unknown> {
      const out: Record<string, unknown> = {};
      for (const k of AI_SEARCH_LANES) {
        const l = lanes[k];
        if (l) out[k] = { state: l.state, tries: l.tries, ...(l.error ? { error: l.error } : {}) };
      }
      return out;
    }

    async function pollLanes(row: Row, lanes: Lanes): Promise<void> {
      /* ⛔ ONE TICK AT A TIME. Starting a lane spends money, and ticks can overlap: claim the row by its updated_at (a
         conditional write only one tick can win; the BEFORE-UPDATE trigger moves updated_at on every write). */
      const { data: claim } = await service.from("ai_audit_queue")
        .update({ updated_at: new Date().toISOString() })
        .eq("id", row.id).eq("status", "running").eq("updated_at", row.updated_at).select("id");
      if (!Array.isArray(claim) || !claim.length) return;

      const audit = await getAudit(row.audit_id);
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      let attempts = Number(row.attempts) || 0;
      let failures: unknown = row.result?.[FAILURES_META_KEY];
      let costUsd = Number(row.result?._cost_usd) || 0;
      let normalSecs: number | null = row.result?._normal_secs ?? null;
      const cycleStartedAt: string = String(row.result?.[CYCLE_META_KEY] ?? row.updated_at ?? nowIso);
      const deadline = pastDeadline({ startedAt: cycleStartedAt, attempts, nowMs });
      const toAbort: string[] = [];

      /* 0) THE NORMAL RUN (ChatGPT + Gemini together, v1-ai-mode-separate), while it is still in flight. Its answers fold
         into the scored lanes; past HEDGE_AFTER_MS an unanswered engine is also asked on its own run beside it. */
      let normal: { runId: string; datasetId?: string | null; startedAtTick?: string | null } | null =
        row.result?._apify?.runId ? row.result._apify : null;
      const foldNormal = (item: Record<string, unknown> | null) => {
        toAbort.push(...foldNormalItem(lanes, item).abort);
        normal = null;
      };
      if (normal) {
        const n = normal;
        try {
          const p = await pollAiSearchRun(n.runId, apifyToken);
          if (p.status === "SUCCEEDED") {
            const item = firstItem(await fetchAiSearchItems(n.runId, apifyToken));
            if (p.usageTotalUsd != null) { costUsd += p.usageTotalUsd; await reconcileCost(row, p.usageTotalUsd); }
            if (p.runTimeSecs != null) normalSecs = p.runTimeSecs;
            if (!item) failures = addFailure(failures, failureNote({ atIso: nowIso, kind: "normal_run", reason: "no_items", statusMessage: p.statusMessage }));
            foldNormal(item);
          } else if (p.status === "FAILED" || p.status === "ABORTED" || p.status === "TIMED-OUT") {
            const logTail = await getApifyRunLogTail(n.runId, apifyToken);
            failures = addFailure(failures, failureNote({ atIso: nowIso, kind: "normal_run", reason: `apify_${p.status}`, statusMessage: p.statusMessage, logTail }));
            let partial: Record<string, unknown> | null = null;
            try { partial = firstItem(await fetchAiSearchItems(n.runId, apifyToken)); } catch { /* nothing came back */ }
            foldNormal(partial);
          } else {
            const ageMs = n.startedAtTick ? nowMs - new Date(n.startedAtTick).getTime() : 0;
            if (ageMs > MAX_RUN_AGE_MS || deadline) {
              const logTail = await getApifyRunLogTail(n.runId, apifyToken);
              await abortApifyRun(n.runId, apifyToken);
              failures = addFailure(failures, failureNote({ atIso: nowIso, kind: "normal_run", reason: deadline ? "deadline_exceeded" : "run_age_exceeded", statusMessage: p.statusMessage, logTail }));
              let partial: Record<string, unknown> | null = null;
              try { partial = firstItem(await fetchAiSearchItems(n.runId, apifyToken)); } catch { /* nothing came back */ }
              foldNormal(partial);
            } else if (ageMs > HEDGE_AFTER_MS) {
              const before = SCORED_LANES.filter((k) => lanes[k]).length;
              addHedgeLanes(lanes);
              if (SCORED_LANES.filter((k) => lanes[k]).length > before) {
                console.log(`[ai-audit] hedge: normal run ${Math.round(ageMs / 1000)}s old, asking ChatGPT/Gemini on their own runs too q="${String(row.question).slice(0, 60)}"`);
              }
            }
          }
        } catch (e) {
          console.error(`[process-ai-audit-queue] normal run poll error run=${n.runId}:`, e instanceof Error ? e.message : e);
          if (deadline) { await abortApifyRun(n.runId, apifyToken); foldNormal(null); }
        }
      } else if (SCORED_LANES.some((k) => !lanes[k])) {
        foldNormal(null); // no normal run on the row (lost, or an older row): every unanswered scored engine gets a lane
      }

      // 1) Poll the lanes in flight.
      for (const lane of AI_SEARCH_LANES) {
        const l = lanes[lane];
        if (!l || l.state !== "running" || !l.runId) continue;
        try {
          const p = await pollAiSearchRun(l.runId, apifyToken);
          if (p.status === "SUCCEEDED") {
            const item = firstItem(await fetchAiSearchItems(l.runId, apifyToken));
            if (p.usageTotalUsd != null) { costUsd += p.usageTotalUsd; await reconcileCost(row, p.usageTotalUsd); }
            if (item) { lanes[lane] = { ...l, state: "done", item, error: null }; continue; }
            failures = addFailure(failures, failureNote({ atIso: nowIso, kind: `lane_${lane}`, reason: "no_items", statusMessage: p.statusMessage }));
            lanes[lane] = afterLaneFailure(l, "no_items", lane);
            continue;
          }
          if (p.status === "FAILED" || p.status === "ABORTED" || p.status === "TIMED-OUT") {
            const logTail = await getApifyRunLogTail(l.runId, apifyToken);
            failures = addFailure(failures, failureNote({ atIso: nowIso, kind: `lane_${lane}`, reason: `apify_${p.status}`, statusMessage: p.statusMessage, logTail }));
            lanes[lane] = afterLaneFailure(l, `apify_${p.status}`, lane);
            continue;
          }
          const ageMs = l.startedAtTick ? nowMs - new Date(l.startedAtTick).getTime() : 0;
          if (ageMs > laneAgeLimitMs(lane, MAX_RUN_AGE_MS, !!normal) || deadline) {
            const logTail = await getApifyRunLogTail(l.runId, apifyToken);
            await abortApifyRun(l.runId, apifyToken);
            const reason = deadline ? "deadline_exceeded" : "run_age_exceeded";
            failures = addFailure(failures, failureNote({ atIso: nowIso, kind: `lane_${lane}`, reason, statusMessage: p.statusMessage, logTail }));
            lanes[lane] = deadline ? { ...afterLaneFailure(l, reason, lane), state: "failed" } : afterLaneFailure(l, reason, lane);
          }
        } catch (e) {
          console.error(`[process-ai-audit-queue] lane poll error ${lane} run=${l.runId}:`, e instanceof Error ? e.message : e);
          if (deadline) {
            await abortApifyRun(l.runId, apifyToken);
            lanes[lane] = { ...afterLaneFailure(l, "deadline_exceeded", lane), state: "failed" };
          }
        }
      }

      /* 2) Start the lanes waiting to go (only engines still missing ever get here) — unless the scored engines are
         already settled, when nothing more is wanted (a pending Google AI lane is simply not started). */
      const mayStart = tickMode === "running" || (tickMode === "prospecting_paused" && audit.pool !== "prospecting");
      for (const lane of AI_SEARCH_LANES) {
        const l = lanes[lane];
        if (!l || l.state !== "pending") continue;
        if (deadline) { lanes[lane] = { ...l, state: "failed", error: "deadline_exceeded" }; continue; }
        if (scoredSettled(lanes, !!normal)) break;
        if (!mayStart) continue; // the paid-action mode holds new starts; the deadline still ends the row
        /* THE SCHEDULER: a hedge (the normal run is still going) is a speed nicety and goes last; every start needs a
           slot. Waiting keeps the lane pending with its tries untouched. */
        const isHedge = !!normal && lane !== "ai_overview";
        if (isHedge && !hedgeMayStart({ free: slots.free, waitingQuestions: waitingQuestions ?? 0 })) { lanes[lane] = { ...l, error: "waiting_for_slot" }; continue; }
        if (!slots.take()) { lanes[lane] = { ...l, error: "waiting_for_slot" }; continue; }
        const s = await startLaneRun(row, lane, l.tries);
        if ("refused" in s) { slots.giveBack(); lanes[lane] = { ...l, state: "failed", error: s.refused }; continue; }
        if ("wait" in s) {
          /* Apify says the plan is full: nothing more starts this tick, and this lane waits (not a try). */
          while (slots.take()) { /* drain */ }
          failures = addFailure(failures, failureNote({ atIso: nowIso, kind: `lane_${lane}`, reason: "apify_full", statusMessage: s.wait }));
          lanes[lane] = { ...l, error: "waiting_for_slot" };
          continue;
        }
        if ("failed" in s) {
          slots.giveBack();
          const tries = l.tries + 1;
          failures = addFailure(failures, failureNote({ atIso: nowIso, kind: `lane_${lane}`, reason: "start_failed", statusMessage: s.failed }));
          lanes[lane] = { ...l, tries, state: tries >= laneMaxTries(lane) ? "failed" : "pending", error: "start_failed" };
          continue;
        }
        attempts += 1;
        lanes[lane] = { ...l, state: "running", tries: l.tries + 1, runId: s.runId, datasetId: s.datasetId, startedAtTick: new Date().toISOString(), error: null };
        console.log(`[ai-audit] lane ${lane} started q="${String(row.question).slice(0, 60)}" run=${s.runId}`);
      }

      // Abort hedge lanes the normal run made redundant (best-effort: stop billing).
      for (const id of toAbort) await abortApifyRun(id, apifyToken);
      /* ⛔ NOT named `slots`: that is the tick's scheduler (above). A local number of that name here shadowed it, so step 2's
         slots.take() hit the temporal dead zone and threw before anything was written (19 Nov 17:08–17:20: the healed
         Gemini lanes never started). */
      const rowRuns = (normal ? 1 : 0) + liveLaneCount(lanes);
      extraLaneSlots.set(row.id, Math.max(0, rowRuns - 1));
      if (rowRuns === 0) idleRows.add(row.id); else idleRows.delete(row.id);

      // 3) Not settled yet: keep the normal run, the lanes (and anything already back) on the row.
      if (!scoredSettled(lanes, !!normal)) {
        await service.from("ai_audit_queue").update({
          attempts,
          result: {
            ...(normal ? { _apify: normal } : {}),
            ...(row.result?.[HEAL_BASE_KEY] ? { [HEAL_BASE_KEY]: row.result[HEAL_BASE_KEY], [HEAL_ROW_KEY]: row.result[HEAL_ROW_KEY] } : {}),
            [LANES_META_KEY]: lanes, [FAILURES_META_KEY]: failures ?? [], [CYCLE_META_KEY]: cycleStartedAt,
            ...(costUsd ? { _cost_usd: costUsd } : {}),
            ...(normalSecs != null ? { _normal_secs: normalSecs } : {}),
          },
        }).eq("id", row.id);
        return;
      }

      /* 4) Settled: ChatGPT and Gemini are both done or failed. Anything still in flight is stopped — the normal run (its
         engines are settled), and Google AI, which never holds the question: if it is not back now it is CUT and the
         result says so (never "Google showed no AI answer", which the results page alone would otherwise imply). */
      if (normal) { await abortApifyRun((normal as { runId: string }).runId, apifyToken); normal = null; }
      for (const lane of AI_SEARCH_LANES) {
        const l = lanes[lane];
        if (!l) continue;
        if (l.state === "running") {
          if (l.runId) await abortApifyRun(l.runId, apifyToken);
          lanes[lane] = { ...l, state: "failed", runId: null, error: "cut_at_finish" };
        } else if (l.state === "pending") {
          lanes[lane] = { ...l, state: "failed", error: l.error ?? "cut_at_finish" };
        }
      }
      extraLaneSlots.set(row.id, 0);
      idleRows.delete(row.id);
      const finishedSecs = Math.round((nowMs - Date.parse(cycleStartedAt)) / 1000);
      const timing = { finished_secs: Number.isFinite(finishedSecs) ? finishedSecs : null, normal_secs: normalSecs };
      const merged = mergeLaneItems(lanes);
      /* A HEALED ASK (src/lib/auditSelfHeal.ts): only its missing engines were asked again. The answers it already had
         are kept untouched; each re-asked engine that came back replaces its empty cell. It ends 'done' either way —
         it had answers before the re-run and still has them. */
      const healBase = row.result?.[HEAL_BASE_KEY];
      if (healBase && typeof healBase === "object") {
        const healRow = (row.result?.[HEAL_ROW_KEY] ?? {}) as { round?: number; asked?: string[] };
        const asked = Array.isArray(healRow.asked) ? healRow.asked : [];
        const fresh = merged ? (await resultFromItems(row, [merged])).result : null;
        const result = healMerge(healBase as Record<string, unknown>, fresh, asked, Number(healRow.round) || 1);
        result[LANES_META_KEY] = laneSummary(lanes);
        result[FAILURES_META_KEY] = failures ?? [];
        result._timing = timing;
        if (costUsd) result._cost_usd = (Number((healBase as Record<string, unknown>)._cost_usd) || 0) + costUsd;
        await service.from("ai_audit_queue").update({ status: "done", attempts, result }).eq("id", row.id);
        console.log(`[self-heal] ask re-run finished q="${String(row.question).slice(0, 60)}" asked=${asked.join(",")} healed=${JSON.stringify((result[HEAL_ROW_KEY] as { healed?: string[] }).healed)}`);
        return;
      }
      const scoredBack = SCORED_LANES.some((k) => lanes[k]?.state === "done");
      if (merged && scoredBack) {
        const { result } = await resultFromItems(row, [merged]);
        if (costUsd) result._cost_usd = costUsd;
        result[LANES_META_KEY] = laneSummary(lanes);
        result[FAILURES_META_KEY] = failures ?? [];
        result._timing = timing;
        const missing = missingLanes(lanes);
        if (missing.length) result[MISSING_META_KEY] = missing;
        if (lanes.ai_overview && lanes.ai_overview.state !== "done") {
          delete result[AI_OVERVIEW_META_KEY];
          result[AIO_REASON_META_KEY] = `google_ai_${lanes.ai_overview.error ?? "not_back"}`;
        }
        await service.from("ai_audit_queue").update({ status: "done", attempts, result }).eq("id", row.id);
        console.log(`[ai-audit] question finished in ${timing.finished_secs}s q="${String(row.question).slice(0, 60)}" missing=${missing.join(",") || "none"}`);
        return;
      }
      const errors = SCORED_LANES.map((k) => String(lanes[k]?.error ?? ""));
      const error = errors.includes("deadline_exceeded") ? "deadline_exceeded"
        : errors.every((e) => e === "run_age_exceeded" || e === "apify_TIMED-OUT") ? "run_age_exceeded"
        : errors.find((e) => e && e !== "run_age_exceeded") ?? "run_age_exceeded";
      await service.from("ai_audit_queue").update({
        status: "failed",
        attempts,
        result: { error, [AIO_REASON_META_KEY]: `run_${error}`, [LANES_META_KEY]: laneSummary(lanes), [FAILURES_META_KEY]: failures ?? [], _timing: timing },
      }).eq("id", row.id);
    }

    async function pollRow(row: Row): Promise<void> {
      const lanes = readLanes(row.result);
      if (lanes) { await pollLanes(row, lanes); return; }
      const runId: string = row.result._apify.runId;
      const startedAtTick: string | undefined = row.result._apify.startedAtTick;
      /* A failed or hung NORMAL run. ⛔ It is never re-asked the same way (that is what hung three times in a row on
         18 Nov): the question splits into per-engine lanes, keeping anything the failed run brought back. Apify's own
         words for the failure are kept on the row. */
      const failAttempt = async (reason: string, statusMessage: string | null = null) => {
        /* A Google AI RETRY run that failed or hung: the first run's result is good, so it stands (never
           re-queued, never failed). */
        const firstRun = row.result?.[AIO_FIRST_META_KEY];
        if (firstRun && typeof firstRun === "object") {
          await service.from("ai_audit_queue").update({ status: "done", result: keepFirstAfterRetry(firstRun as Record<string, unknown>, "failed") }).eq("id", row.id);
          return;
        }
        const logTail = await getApifyRunLogTail(runId, apifyToken);
        const failures = addFailure(row.result?.[FAILURES_META_KEY], failureNote({ atIso: new Date().toISOString(), kind: "normal_run", reason, statusMessage, logTail }));
        let partial: Record<string, unknown> | null = null;
        try { partial = firstItem(await fetchAiSearchItems(runId, apifyToken)); } catch { /* nothing came back */ }
        const next = initialLanes(partial);
        await service.from("ai_audit_queue").update({
          status: "running",
          result: { [LANES_META_KEY]: next, [FAILURES_META_KEY]: failures, [CYCLE_META_KEY]: startedAtTick ?? new Date().toISOString() },
        }).eq("id", row.id).eq("status", "running");
        console.log(`[ai-audit] normal run ${reason} q="${String(row.question).slice(0, 60)}" — split into lanes (already back: ${AI_SEARCH_LANES.filter((k) => next[k]?.state === "done").join(",") || "none"}); apify said: ${statusMessage ?? "-"}`);
      };
      try {
        const { status, usageTotalUsd, computeUnits, statusMessage } = await pollAiSearchRun(runId, apifyToken);
        if (status === "SUCCEEDED") {
          const items = await fetchAiSearchItems(runId, apifyToken);
          const audit = await getAudit(row.audit_id);
          const { result, aio } = await resultFromItems(row, items);
          // What Apify says this question actually cost. Stored under a leading-underscore meta
          // key (same convention as _apify) so nothing that walks the engine keys trips on it.
          if (usageTotalUsd != null || computeUnits != null) {
            result._cost_usd = usageTotalUsd;
            await reconcileCost(row, usageTotalUsd);
            result._compute_units = computeUnits;
          }
          /* The Google AI retry's own run just finished: fold it into the first run's result. */
          const firstRun = row.result?.[AIO_FIRST_META_KEY];
          if (firstRun && typeof firstRun === "object") {
            await service.from("ai_audit_queue").update({ status: "done", result: mergeAioRetry(firstRun as Record<string, unknown>, result) }).eq("id", row.id);
            return;
          }
          if (shouldRetryAio({ mode: retryMode, stamp: aio, hasFirst: false, sampleUsed: sampleBase + retriesThisTick, tickRunning: tickMode === "running", methodAllows: audit.retryOk })) {
            retriesThisTick++;
            if (await startAioRetry(row, audit, result)) return; // row stays 'running' until the retry finishes
            result[AIO_RETRY_META_KEY] = "not_started";
          }
          await service.from("ai_audit_queue").update({ status: "done", result }).eq("id", row.id);
          return;
        }
        if (status === "FAILED" || status === "ABORTED" || status === "TIMED-OUT") {
          await failAttempt(`apify_${status}`, statusMessage);
          return;
        }
        // Still READY/RUNNING. MAX_RUN_AGE guard: a run that won't finish in time is treated as a
        // failed attempt (and aborted on Apify to stop billing) — this REPLACES the stale-reclaim's
        // role for async rows. Otherwise leave it to poll again next tick.
        const ageMs = startedAtTick ? Date.now() - new Date(startedAtTick).getTime() : 0;
        if (ageMs > MAX_RUN_AGE_MS) {
          await abortApifyRun(runId, apifyToken); // best-effort — stop billing on the stuck run
          await failAttempt("run_age_exceeded", statusMessage);
        }
      } catch (e) {
        // A transient poll/fetch HTTP error must NOT fail the row — leave it 'running' and re-poll
        // next tick. Only a terminal status or the age guard converts a run to a failed attempt.
        console.error(`[process-ai-audit-queue] poll error run=${runId}:`, e instanceof Error ? e.message : e);
      }
    }
    await Promise.allSettled(waiting.map(pollRow));

    // ── PHASE B: START pending questions (PARALLEL fan-out) ───────────────────────
    // Claim up to START_BATCH oldest pending rows (atomic pending→running guard, same race-safety as
    // before) and START an Apify run for each CONCURRENTLY. Starts are ~1s POST calls, so firing many
    // at once makes all questions scrape simultaneously on Apify (ceiling 32) → total drain ≈ the
    // slowest question, not the sum. The per-RUN CAP_USD gate still bounds starts per run.
    let started = 0;
    /* ══ THE BASELINE-PRIORITY CLAIM — Paul's call, 2026-08-17 ═══════════════════════════════════
       Two-phase CANDIDATE SELECTION, same atomic claim. With 5-market Coverage waves now routine
       (~80 rows per wave) and the claim previously strict oldest-first, a paying customer's
       guarantee measurement (RG's ~6 Oct re-measure included) could wait minutes behind
       prospecting. Baseline rows are therefore selected FIRST each tick, then the remainder fills
       oldest-first — when no baseline is pending, the fill query IS the previous behaviour,
       byte-for-byte in effect.
       ⛔ THE CLAIM ITSELF IS UNCHANGED: one update .in(ids).eq(status,'pending').select(), so two
       overlapping ticks still cannot double-claim a row. Only which ids are OFFERED changed.
       ⚠️ Baselines are identified by ai_audits.baseline_target_runs NOT NULL — the same column the
       straggler rule and the finaliser key on. Two reads rather than an embedded join, per the
       house rule (bulk-jobs): a wrong relationship name returns rows with the field silently
       absent, which would read as "no baselines" forever. */
    /* ⛔ REBUILT 2026-10-04 (fix/04, the budget pools). The old version read EVERY multi-run audit id
       ever created (no limit — PostgREST silently stops at 1,000, CLAUDE.md §4) and sent them all back
       in one `.in()`. It now reads the oldest pending rows once and ranks them by their audit:
         0 — the GUARANTEE (audit_purpose baseline / remeasure): a paying client's money-back measurement;
         1 — any other multi-run measurement (baseline_target_runs set: discovery, full measure, legacy
             baselines with no purpose);
         2 — everything else (prospecting), and only while the paid-action mode is `running`.
       Same atomic claim below; only which ids are OFFERED changed. */
    const PENDING_SCAN = 400;
    const { data: pendingScan } = await service
      .from("ai_audit_queue")
      .select("id, audit_id, created_at")
      .eq("status", "pending")
      .order("created_at", { ascending: true })
      .limit(PENDING_SCAN);
    const pendingList = (pendingScan ?? []) as Row[];
    const pendingAuditIds = [...new Set(pendingList.map((r) => String(r.audit_id)))];
    const auditRank = new Map<string, number>();
    for (let i = 0; i < pendingAuditIds.length; i += 200) {
      const { data: auds } = await service.from("ai_audits")
        .select("id, audit_purpose, baseline_target_runs").in("id", pendingAuditIds.slice(i, i + 200));
      for (const a of (auds ?? []) as Row[]) {
        const rank = budgetPoolForPurpose(a.audit_purpose) === "guarantee" ? 0 : a.baseline_target_runs != null ? 1 : 2;
        auditRank.set(String(a.id), rank);
      }
    }
    const rankOf = (auditId: string) => auditRank.get(String(auditId)) ?? 2;
    const candidateIds: string[] = pendingList
      .map((r, i) => ({ id: String(r.id), rank: rankOf(r.audit_id), i }))
      .filter((c) => c.rank < 2 || tickMode === "running")
      .sort((a, b) => a.rank - b.rank || a.i - b.i)
      .slice(0, START_BATCH)
      .map((c) => c.id);
    if (tickMode === "all_stop") candidateIds.length = 0;
    if (candidateIds.length > 0) {
      const { data: claimedRows } = await service
        .from("ai_audit_queue")
        .update({ status: "running" })
        .in("id", candidateIds)
        .eq("status", "pending") // atomic: only rows STILL pending are claimed + returned
        .select("id, audit_id, run_id, user_id, question, engines, attempts");
      const claimed = (claimedRows ?? []) as Row[];
      /* ⛔ PRIORITY HOLDS THROUGH THE SLOT HANDOUT TOO. The update returns rows in arbitrary order,
         and the in-flight headroom below is handed out in iteration order — without this sort, a
         baseline row could be DEFERRED while a market row two places later took the last Apify
         slot, which is the exact inversion the two-phase selection exists to prevent. */
      claimed.sort((a, b) => rankOf(a.audit_id) - rankOf(b.audit_id));
      for (const r of claimed) touchedRuns.add(r.run_id);

      /* ══ TWO GATES, AND THEY MEAN OPPOSITE THINGS ═════════════════════════════════════════
         ⛔ THEY USED TO SHARE ONE VARIABLE AND ONE OUTCOME, AND IT COST A BATCH. Both the per-run
         COST budget and the global CONCURRENCY headroom were folded into `remaining`, so a row that
         merely arrived while the queue was full was marked `failed` with error 'capped' — the same
         label a real spend cap writes. Measured 2026-08-08: an audit_and_push job of 25 leads got 15
         through and 10 marked 'capped' with **$0.0000 spent**, rolling 24h spend at $4.67 against a
         $12 cap. Nothing was unaffordable. The batch had simply filled all 24 in-flight slots, and
         the last 10 rows were destroyed rather than retried. Paul went looking at spend because the
         label said cost.

           COST is terminal    — the money for this run is gone; failing the row is correct.
           HEADROOM is transient — the slot is free again in a minute; the row must be DEFERRED.

         ⚠️ The headroom count also moved OUT of the per-run branch. It was computed inside
         `if (remaining === undefined)`, i.e. once per run rather than once per tick, and never
         decremented as rows were selected — so within a single tick every run measured the same
         stale `liveNow` and could collectively overshoot the ceiling. It is now counted once and
         decremented locally as slots are handed out. */
      const toStart: Row[] = [];
      const deferred: Row[] = [];
      const perRunCostBudget = new Map<string, number>();

      /* GLOBAL CEILING: actor runs already live across every audit and every user. Keeps concurrency
         available for directory scrapes rather than letting a big audit batch take everything.
         Counts every 'running' row, NOT just those carrying result._apify.runId — the actor is
         started before that runId is persisted, so a row mid-start already holds an Apify slot, and
         a row whose runId write failed is exactly the leaked run we most want counted. Over-counting
         a stale row is self-healing: the reclaim at the top of each tick releases it after 3 min.
         ⚠️ The rows we just claimed are themselves 'running', so they are inside this count — which
         is why the headroom is measured before any of them is handed a slot. */
      const { count: liveNow } = await service
        .from("ai_audit_queue")
        .select("id", { count: "exact", head: true })
        .eq("status", "running");
      /* Lanes hold one Apify slot each: a row split into three running lanes holds two more than its one row counts. */
      const laneExtra = [...extraLaneSlots.values()].reduce((a, b) => a + b, 0);
      let headroomLeft = Math.max(0, AUDIT_IN_FLIGHT_CEILING - ((liveNow ?? 0) - claimed.length - idleRows.size) - laneExtra);

      for (const row of claimed) {
        let costLeft = perRunCostBudget.get(row.run_id);
        if (costLeft === undefined) {
          const spent = await accumulatedCost(row.run_id);
          costLeft = Math.max(0, Math.floor((await runCapUsd(row.run_id) - spent) / estCost + 1e-9));
          perRunCostBudget.set(row.run_id, costLeft);
        }

        /* ⛔ A REAL CAP. This run has spent its budget; the row will never be affordable, so it is
           terminal. 'cost_cap' rather than 'capped' so the reason is legible at a glance and cannot
           be confused with a full queue ever again. */
        if (costLeft <= 0) {
          cappedRuns.add(row.run_id);
          await service.from("ai_audit_queue")
            .update({ status: "failed", result: { error: "cost_cap" } }).eq("id", row.id);
          continue;
        }

        /* ⛔ NOT A CAP AT ALL. The queue is busy. Put the row back to 'pending' and let the next
           tick claim it — it costs nothing, nothing has been started, and the work is still wanted.
           It is deliberately NOT added to cappedRuns: marking the run capped here would finalise an
           audit that has not been attempted. */
        /* Each question now starts TWO Apify runs (ChatGPT + Gemini, and Google AI beside it): it takes two slots. */
        /* …and the tick's shared slot budget (the scheduler): lanes polled above may already have taken slots. */
        if (headroomLeft < 2 || !slots.take(2)) { deferred.push(row); continue; }

        toStart.push(row);
        perRunCostBudget.set(row.run_id, costLeft - 1);
        headroomLeft -= 2;
      }

      if (deferred.length) {
        /* Back to pending in one write. Guarded on 'running' so a row someone else has already
           moved on is left alone. */
        await service.from("ai_audit_queue")
          .update({ status: "pending" })
          .in("id", deferred.map((r) => r.id))
          .eq("status", "running");
        console.log(`[process-ai-audit-queue] in-flight ceiling ${liveNow ?? 0}/${AUDIT_IN_FLIGHT_CEILING}: DEFERRED ${deferred.length} row(s) back to pending for the next tick (not failed, nothing spent)`);
      }

      // START one row: daily-cap check + cost/usage recording via runEnrichSource (the billable event
      // is the START), then persist the runId so PHASE A polls it on later ticks. attempts+1 = one
      // actor run started. noCacheWrite: a cached start-marker would replay a dead runId on retry.
      async function startRow(row: Row): Promise<boolean> {
        const audit = await getAudit(row.audit_id);
        /* ⛔ THE APIFY RESERVE (src/lib/auditBudget.ts). Prospecting and client work stop starting
           before Apify's monthly cap so the last slice is kept for baselines and re-measures. A
           missing reading never refuses. Terminal like the pool cap: the row is refused, not spent. */
        const reserve = budgetDecision({ pool: audit.pool, poolSpentUsd: 0, estCostUsd: 0, apify: apifyNow, capUsd: Number.POSITIVE_INFINITY });
        if (!reserve.allowed && reserve.reason === "apify_reserve") {
          cappedRuns.add(row.run_id);
          await service.from("ai_audit_queue")
            .update({ status: "failed", result: { error: refusalRowError("apify_reserve"), pool: audit.pool } }).eq("id", row.id);
          return false;
        }
        try {
          const outcome = await runEnrichSource<{ runId: string; datasetId: string | null }>({
            service,
            userId: audit.userId || row.user_id,
            type: "ai_search",
            cacheKey: `aiaudit:${row.id}`,
            estCostUsd: estCost,
            /* ⛔ THE POOL'S OWN CEILING, summed over the POOL's spend only — prospecting can no longer
               use up a paying client's baseline or re-measure (M-010). */
            capUsd: POOL_DAILY_CAP_USD[audit.pool],
            budgetPool: audit.pool,
            noCacheWrite: () => true, // never cache the start marker (would poison retries)
            run: async () => {
              /* ⛔ ChatGPT + Gemini ONLY (v1-ai-mode-separate): Google AI is its own run, started just below. */
              const { runId, datasetId } = await startApifyRunExplained(AI_SEARCH_ACTOR, buildScoredInput(String(row.question), audit.countryCode), apifyToken, APIFY_RUN_TIMEOUT_SECS);
              return { result: { runId, datasetId }, costUsd: estCost };
            },
          });
          if (outcome.capReached) {
            cappedRuns.add(row.run_id);
            await service.from("ai_audit_queue")
              .update({ status: "failed", result: { error: refusalRowError("pool_cap"), pool: audit.pool } }).eq("id", row.id);
            return false;
          }
          if (!outcome.result?.runId) throw new Error("no_run_id");
          const startedIso = new Date().toISOString();
          runCost.set(row.run_id, (await accumulatedCost(row.run_id)) + estCost);
          /* GOOGLE AI, BESIDE IT — its own run, one try, display only. It never holds the question: the question
             finishes when ChatGPT and Gemini are in (pollLanes), cutting Google AI if it is not back by then. A Google AI
             run that cannot start (budget, Apify) just leaves Google AI absent; the scored run goes ahead regardless. */
          const g = await startLaneRun(row, "ai_overview", 0);
          /* The slot for it was taken with the row's two; "plan full" leaves it pending (a later tick starts it if the
             scored engines are not back yet), never a failed try. */
          const aio: LaneState = "runId" in g
            ? { state: "running", tries: 1, runId: g.runId, datasetId: g.datasetId, startedAtTick: startedIso, error: null }
            : "wait" in g ? { state: "pending", tries: 0, error: "waiting_for_slot" }
            : { state: "failed", tries: 1, error: "refused" in g ? g.refused : "start_failed" };
          await service.from("ai_audit_queue").update({
            status: "running",
            attempts: (Number(row.attempts) || 0) + 1 + (aio.state === "running" ? 1 : 0),
            result: {
              _apify: { runId: outcome.result.runId, datasetId: outcome.result.datasetId ?? null, startedAtTick: startedIso },
              [LANES_META_KEY]: { ai_overview: aio },
              [CYCLE_META_KEY]: startedIso,
            },
          }).eq("id", row.id);
          console.log(`[ai-audit] started q="${String(row.question).slice(0, 60)}" run=${outcome.result.runId} google_ai=${aio.runId ?? aio.error}`);
          return true;
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          /* THE PLAN IS FULL (the scheduler's backstop): back to pending, attempts untouched — queued, not failed. */
          if (isCapacityRefusal(msg)) {
            await service.from("ai_audit_queue").update({ status: "pending" }).eq("id", row.id).eq("status", "running");
            console.warn(`[scheduler] Apify full at start, question re-queued (not a try): ${msg}`);
            return false;
          }
          // Start failed (no runId stored) — bump attempts and re-queue inline (or fail at MAX).
          const attempts = (Number(row.attempts) || 0) + 1;
          const failed = attempts >= MAX_ATTEMPTS;
          await service.from("ai_audit_queue").update({
            status: failed ? "failed" : "pending",
            attempts,
            result: failed ? { error: e instanceof Error ? e.message : String(e) } : null,
          }).eq("id", row.id);
          console.error(`[process-ai-audit-queue] start failed (attempt ${attempts}${failed ? ", giving up" : ""}):`, e instanceof Error ? e.message : e);
          return false;
        }
      }
      const startResults = await Promise.allSettled(toStart.map(startRow));
      started = startResults.filter((s) => s.status === "fulfilled" && s.value === true).length;
    }

    // Finalise runs whose rows are now ALL settled (done/failed) or capped. A still-'running'
    // (polling) row keeps its run open — so a run never finalises while a question is in flight.
    const finalised = await finaliseSettledRuns(service, [...touchedRuns], estCost, cappedRuns, apifyToken);

    /* AUDITS HEAL THEMSELVES (Paul, 2026-11-19; src/lib/auditSelfHeal.ts — replaces the Quick check's one retry). An
       ordinary audit that finished incomplete because the AI search did not answer is re-opened 30 min, 2 h and 6 h
       after it settled, asking only its missing answers; the next tick starts them through the normal start path above
       (every budget limit and the slot scheduler apply). Every other minute; best-effort. */
    let lateRetries = 0;
    if (Math.floor(Date.now() / 60_000) % 2 === 0) lateRetries = await sweepSelfHeal(service, MAX_ATTEMPTS);
    /* AI SEARCH HEALTH: one alert when ChatGPT's or Gemini's success rate drops (src/lib/providerHealth.ts). Every 5 min. */
    if (Math.floor(Date.now() / 60_000) % 5 === 0 && Math.floor(Date.now() / 30_000) % 2 === 0) await checkRateDrop(service);

    /* 🔴 RETRY THE STUCK CLEANINGS. extract-competitors fires ONCE at finalisation; when gpt-4o
       returns a malformed batch ("model omitted N of M ids") it stamps complete:false and, until
       now, nothing retried — so an audit sat uncleaned for hours and its audit_reply refused with
       "the cleaner hasn't run" (Kia Electrical, 2026-09-16; 19 runs / 15 leads found stuck). A fresh
       invoke clears the flaky omission nearly always. Bounded so a genuinely-unsalvageable run can't
       burn OpenAI for ever: attempts < RETRY_CAP, spaced ≥ RETRY_SPACING_MS apart, few per tick. */
    /* ⚡ ONCE EVERY TWO MINUTES, NOT EVERY TICK (2026-09-27, Paul approved "every 2 minutes").
       This sweep only touches runs ALREADY released as `complete` (the report is live) whose
       cleaning stamp is still incomplete — the finaliser's own hold-and-retry above, which gates a
       run's release, is untouched and still runs every tick. Its query filters every complete run of
       the last 7 days on results->competitor_cleaning; on 2026-09-27 it matched 1 run of 158. Each
       run is already retried at most every RETRY_CLEAN_SPACING_MS, so the only effect is that such a
       retry can start up to two minutes later. See _shared/cleaning-sweep.ts. */
    let cleaningRetries = 0;
    if (cleaningSweepDue(Date.now())) {
      try {
        cleaningRetries = await retryStuckCleanings(service);
      } catch (e) {
        console.error("[process-ai-audit-queue] cleaning retry sweep failed:", e instanceof Error ? e.message : String(e));
      }
    }

    /* SEO STEP LAST. One scan per tick, after every question has been started, polled and
       finalised, so a website audit never delays its own questions. Skipped when this invocation
       has already spent most of its budget - the scan can wait a tick, questions cannot, and
       results.seo being the done-marker makes the deferral free. */
    let seoRan = false;
    const elapsedMs = Date.now() - tickStartedAt;
    if (tickMode === "all_stop") {
      console.log("[process-ai-audit-queue] emergency stop is on - no SEO scan this tick");
    } else if (elapsedMs < SEO_TICK_BUDGET_MS) {
      try {
        seoRan = await maybeRunSeoStep(service, apifyToken);
      } catch (e) {
        console.error("[process-ai-audit-queue] SEO step failed:", e instanceof Error ? e.message : String(e));
      }
    } else {
      console.log(`[process-ai-audit-queue] skipping the SEO step this tick - ${Math.round(elapsedMs / 1000)}s already spent draining (budget ${SEO_TICK_BUDGET_MS / 1000}s)`);
    }

    return json({
      ok: true, started, polled: waiting.length, finalised, capped: [...cappedRuns], lateRetries,
      seo: seoRan ? "ran" : "skipped",
      // Present only on the tick that refreshed it (every ~15 min), so the figure is visible
      // wherever the cron's response is inspected without another query.
      ...(apifyUsage
        ? { apify_spend: { used: apifyUsage.monthlyUsageUsd, cap: apifyUsage.maxMonthlyUsageUsd, pct: apifyUsage.usagePct, cycle_ends: apifyUsage.cycleEnd } }
        : {}),
    });
  } catch (e) {
    console.error("[process-ai-audit-queue] error:", e);
    return json({ ok: false, error: e instanceof Error ? e.message : "unknown_error" }, 500);
  }
});

/**
 * Run ONE on-page SEO audit per tick for a website audit that hasn't been graded yet.
 * Returns true if it ran (the caller then ends the tick so a second actor call never
 * stacks). Eligibility: an open run (pending/running) whose audit has a website and whose
 * results.seo is not yet set. On success/failure it writes results.seo (a failure marker
 * counts as "done" FOR THAT RUN so it isn't retried within it). Cost flows through the
 * runner cache/cap harness.
 *
 * ONE SCAN PER AUDIT, NOT PER RUN. A paid baseline is three runs of the same questions
 * minutes apart, and the website cannot have changed in between, so re-scanning it each
 * time cost $0.36 per client (82% of the total) for no extra information. A run now
 * inherits a usable scan from a sibling run of the SAME audit when one exists, and only
 * scans when there is nothing to inherit. Single-run outreach audits have no siblings, so
 * they behave exactly as before.
 */
/** How long a sibling run's scan stays reusable. Comfortably covers a baseline's runs (minutes
 *  apart) while a genuine re-audit weeks later still gets a fresh look at the site. */
const SEO_REUSE_MAX_AGE_MS = 24 * 60 * 60 * 1000;

/** A scan worth inheriting: graded, not a failure marker. Mirrors isRenderableSeo in
 *  src/lib/auditReport.ts — the same test the report uses to decide it can render an SEO block.
 *  Failure markers ({error, checked_at}, ~2 of 55 stored scans) deliberately fail this, so a
 *  failed scan never blocks the next run from trying again. */
function isReusableSeo(seo: unknown): boolean {
  if (!seo || typeof seo !== "object") return false;
  const o = seo as Record<string, unknown>;
  if (o.error) return false;
  const c = o.categories as Record<string, unknown> | undefined;
  return !!c && typeof c === "object" && !!c.onPage && !!c.contentTechnical;
}

// deno-lint-ignore no-explicit-any
async function maybeRunSeoStep(service: any, apifyToken: string): Promise<boolean> {
  const { data: openRuns } = await service
    .from("ai_audit_runs").select("id, audit_id, results")
    .in("status", ["pending", "running"]).order("created_at", { ascending: true }).limit(10);

  const openList = (openRuns ?? []) as Row[];
  for (const [openIdx, run] of openList.entries()) {
    const results = run.results && typeof run.results === "object" ? run.results : {};
    if (results.seo) continue; // already graded (success or failure marker)

    const { data: audit } = await service
      .from("ai_audits").select("user_id, has_website, website, location_text, audit_purpose").eq("id", run.audit_id).maybeSingle();
    if (!audit?.has_website || !audit?.website) continue; // no-website audits get no SEO section

    /* ⛔ THE PURPOSE DECIDES, AND IT IS ASKED HERE TOO (2026-09-15). create-ai-audit seeds
       results.seo with the skip marker, and until today that MARKER was the only thing standing
       between an outreach audit and a paid Apify scan — i.e. a flag, set by one caller, that any
       other insert path silently omits. `seoScanAllowed` is the same predicate create-ai-audit
       reads; a null or unknown purpose (every pre-2026-09-12 row, and any future caller that
       forgets) does NOT scan. Nothing is written here: a refused run simply has no SEO section,
       which is exactly what an outreach report should have. */
    if (!seoScanAllowed(audit.audit_purpose as string | null)) continue;

    // INHERIT before scanning. Any OTHER run of this same audit, recent enough, that holds a
    // GRADED scan (failure markers excluded by isReusableSeo, so a failed scan still retries)
    // is copied onto this run instead of paying for the same site again. Returns nothing —
    // copying costs no actor call, so the tick carries on to the next run.
    const { data: siblings } = await service
      .from("ai_audit_runs")
      .select("id, results")
      .eq("audit_id", run.audit_id)
      .neq("id", run.id)
      .gte("created_at", new Date(Date.now() - SEO_REUSE_MAX_AGE_MS).toISOString())
      .order("created_at", { ascending: false })
      .limit(5);
    const inherited = ((siblings ?? []) as Row[])
      .map((sib) => (sib.results && typeof sib.results === "object" ? (sib.results as Row).seo : undefined))
      .find(isReusableSeo);
    if (inherited) {
      const { data: freshRow } = await service.from("ai_audit_runs").select("results").eq("id", run.id).maybeSingle();
      const curResults = freshRow?.results && typeof freshRow.results === "object" ? freshRow.results : {};
      await service.from("ai_audit_runs").update({ results: { ...curResults, seo: inherited } }).eq("id", run.id);
      console.log(`[process-ai-audit-queue] run ${run.id}: reused this audit's existing SEO scan (no re-scan)`);
      continue;
    }

    // This tick belongs to the scan: the step returns straight after, so no questions drain.
    // Say so out loud. A batch of website audits created together therefore sits pending for
    // roughly one tick per run, which reads exactly like a stalled queue if nothing explains it.
    console.log(
      `[process-ai-audit-queue] SEO scan for run ${run.id} (${openIdx + 1} of ${openList.length} open runs) - deferring question draining this tick`,
    );

    const website = String(audit.website);
    let seo: unknown;
    try {
      const outcome = await runEnrichSource({
        service,
        userId: audit.user_id ?? null,
        type: "seo_audit",
        cacheKey: `seo:${run.id}`,             // unique per run → re-runs fetch fresh
        estCostUsd: SOURCES.seo_audit.estCostUsd,
        /* The scan is booked to the audit's own pool (seoScanAllowed admits the baseline only, so in
           practice the guarantee pool) — prospecting spend can no longer refuse it. */
        capUsd: POOL_DAILY_CAP_USD[budgetPoolForPurpose(audit.audit_purpose)],
        budgetPool: budgetPoolForPurpose(audit.audit_purpose),
        run: async () => {
          const r = await runSeoScanCore(website, { token: apifyToken });
          if (!r.ok) throw new Error(r.error + (r.detail ? `: ${r.detail}` : ""));
          // REAL cost when the lookup found the run, estimate only as a fallback. This is the most
          // expensive actor we run ($0.12-ish a scan), so recording the estimate here was the
          // single biggest contributor to the cap measuring $1.36 against a $73.55 bill.
          const seoActual = (r as { usageTotalUsd?: number | null }).usageTotalUsd;
          return { result: r.seo, costUsd: typeof seoActual === "number" ? seoActual : SOURCES.seo_audit.estCostUsd };
        },
      });
      seo = outcome.capReached
        ? { error: "daily_cap", checked_at: new Date().toISOString() }
        : (outcome.result ?? { error: "empty", checked_at: new Date().toISOString() });
    } catch (e) {
      seo = { error: e instanceof Error ? e.message : "seo_failed", checked_at: new Date().toISOString() };
      console.error("[process-ai-audit-queue] SEO audit failed:", seo);
    }

    // Read-modify-write so the SEO block merges with whatever else is on results.
    const { data: fresh } = await service.from("ai_audit_runs").select("results").eq("id", run.id).maybeSingle();
    const cur = fresh?.results && typeof fresh.results === "object" ? fresh.results : {};
    await service.from("ai_audit_runs").update({ results: { ...cur, seo } }).eq("id", run.id);
    return true;
  }
  return false;
}

/**
 * For each candidate run, if all its queue rows are settled (done/failed) — or it hit
 * the cap — fold the per-question results into ai_audit_runs.results and compute
 * mention_rate = (named engine-datapoints) / (total engine-datapoints). Returns the
 * number of runs finalised. When runIds is empty, scans runs still marked running/pending
 * that have no unsettled rows left (self-healing after a prior tick).
 */
// deno-lint-ignore no-explicit-any
/* ⛔ EVERY FINALISED RUN MUST LEAVE A CLEANING RECEIPT, INCLUDING A FAILED ONE. Since 2026-08-28
 * the regex competitor scraper is deleted (ai-search.ts), so a run whose cleaning never happened
 * has an EMPTY competitor list — indistinguishable on screen from "AI named nobody" unless
 * something records the attempt. extract-competitors stamps its own outcome; this covers the case
 * where it could not be reached at all, which is precisely the silent one.
 * Read-modify-write on results (jsonb, no migration) and never throws: a missing receipt must not
 * flip a finalised run back out of complete. */
// deno-lint-ignore no-explicit-any
async function stampCleaningFailure(service: any, runId: string, detail: string): Promise<void> {
  try {
    const { data } = await service.from("ai_audit_runs").select("results").eq("id", runId).maybeSingle();
    const cur = data?.results && typeof data.results === "object" ? data.results : {};
    const attempts = Number((cur as { competitor_cleaning?: { attempts?: unknown } })?.competitor_cleaning?.attempts ?? 0) + 1;
    await service.from("ai_audit_runs").update({
      results: {
        ...cur,
        competitor_cleaning: {
          at: new Date().toISOString(), model: null, attempts, items_total: null, items_cleaned: 0,
          complete: false, errors: [detail],
        },
      },
    }).eq("id", runId);
  } catch (e) {
    console.error(`[process-ai-audit-queue] could not stamp cleaning failure for ${runId}:`, e instanceof Error ? e.message : e);
  }
}

/* ── RETRY STUCK COMPETITOR CLEANINGS ─────────────────────────────────────────────────────────────
   extract-competitors runs ONCE at finalisation; a malformed gpt-4o batch ("model omitted N of M
   ids") stamps competitor_cleaning.complete=false and nothing retried it — so the audit_reply for
   that lead refused ("the cleaner hasn't run") for hours. A fresh invoke clears the flaky omission
   nearly always. This sweep re-invokes extract-competitors for complete-but-incomplete runs, BOUNDED
   so an unsalvageable run can't burn OpenAI for ever: attempts < RETRY_CAP, spaced, few per tick. */
// RETRY_CLEAN_CAP is imported from _shared/run-finalise.ts: ONE cap for this sweep AND the finaliser's hold.
const RETRY_CLEAN_SPACING_MS = 4 * 60_000; // don't hammer the same run every 30s tick
const RETRY_CLEAN_PER_TICK = 5;            // bound cost + tick time
// deno-lint-ignore no-explicit-any
async function retryStuckCleanings(service: any): Promise<number> {
  const { data, error } = await service
    .from("ai_audit_runs").select("id, results")
    .eq("status", "complete")
    .filter("results->competitor_cleaning->>complete", "eq", "false")
    .gte("created_at", new Date(Date.now() - 7 * 86_400_000).toISOString())
    .limit(30);
  if (error || !Array.isArray(data)) return 0;
  const now = Date.now();
  /* ⛔ A run that already has competitors is SENDABLE — resolveAuditReplyVars gates on competitors,
     not on a perfect stamp — so retrying it is pure wasted gpt-4o spend (Kia reached 6 attempts with
     competitors long since extracted). Only retry runs with NO usable competitors yet. */
  const hasCompetitors = (results: unknown): boolean => {
    const qs = (results as { questions?: Array<{ engines?: Record<string, { competitors?: unknown[] }> }> } | null)?.questions;
    if (!Array.isArray(qs)) return false;
    return qs.some((q) => q.engines && Object.values(q.engines).some((e) => Array.isArray(e?.competitors) && e.competitors.length > 0));
  };
  const eligible = (data as Row[]).filter((r) => {
    const c = r.results?.competitor_cleaning;
    if (!c || c.complete === true) return false;
    if (hasCompetitors(r.results)) return false;              // already sendable — don't re-clean
    const attempts = Number(c.attempts ?? 1);
    const atMs = Date.parse(c.at ?? "");
    return attempts < RETRY_CLEAN_CAP && (!Number.isFinite(atMs) || now - atMs > RETRY_CLEAN_SPACING_MS);
  }).slice(0, RETRY_CLEAN_PER_TICK);
  let n = 0;
  for (const r of eligible) {
    try {
      const res = await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/extract-competitors`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-cron-secret": Deno.env.get("CRON_SECRET") ?? "", "x-internal-job": "1" },
        body: JSON.stringify({ runId: r.id }),
      });
      if (res.ok) n++;
      else console.error(`[process-ai-audit-queue] cleaning retry failed for run ${r.id}: HTTP ${res.status}`);
    } catch (e) {
      console.error(`[process-ai-audit-queue] cleaning retry error for run ${r.id}:`, e instanceof Error ? e.message : String(e));
    }
  }
  if (n) console.log(`[process-ai-audit-queue] retried ${n} stuck competitor cleanings`);
  return n;
}

// deno-lint-ignore no-explicit-any
async function finaliseSettledRuns(service: any, runIds: string[], estCost: number, cappedRuns?: Set<string>, apifyToken = ""): Promise<number> {
  let ids = runIds;
  if (ids.length === 0) {
    // Discover runs that are still open but may now be fully settled.
    const { data: openRuns } = await service
      .from("ai_audit_runs").select("id").in("status", ["pending", "running", "processing"]).limit(20);
    ids = (openRuns ?? []).map((r: Row) => r.id);
  }
  let finalised = 0;
  /* AUTO_REPORT_ENABLED is no longer read: the public yoursites.uk/r/ "listing" (generate-report) was retired 2026-10-01 — docs/r-profile-pages-audit.md. */
  // Extraction invokes are QUEUED per-run and awaited AFTER the loop, so a slow extract-competitors
  // call never blocks finalising the other runs — but the edge runtime still can't cut them off.
  const extractionInvokes: Promise<void>[] = [];
  /* Site crawl (crawl-check) — fired automatically for the lead of EVERY audit that finalises, so
     every audited lead gets its crawlability faults + site info without the operator pressing the
     button (Paul, 2026-09-17: "it's free, no reason to wait for me to remember"). Free (fetches
     only, never Apify), queued like the extraction calls and awaited after the loop, fail-safe. */
  const crawlInvokes: Promise<void>[] = [];
  const processingRuns: Array<{ runId: string; auditId: string; finalStatus: string; allFailed: boolean }> = [];
  // Automation B: runs that just completed AND came from an outreach lead → send the audit_reply
  // WhatsApp AFTER extraction finishes (so {{2}} competitors are the CLEANED list). Collected in the
  // loop, processed after the extraction await below.
  /* ⛔ ITS OWN LIST, DELIBERATELY. A free-check result must not inherit an unrelated kill
     switch: the visitor asked for this result thirty seconds ago and is waiting for it.
     Same SUCCESS conditions though: COMPLETE and not capped. maybeSendFreeCheckResult does its own
     lane check (enrichment_source = 'free_check'), so every other audit falls straight through. */
  const freeCheckJobs: { runId: string; auditId: string }[] = [];
  // D2 — completion auto-send: audits that just went COMPLETE (never capped) whose lead should be
  // queued an operator-selected template via whatsapp_auto_replies (trigger 'audit_complete').
  // Gated by the SAME master kill-switch as the first-reply rule (AUTO_AUDIT_REPLY_ENABLED) plus a
  // non-null whatsapp_outreach_state.audit_complete_template. The lead_id UNIQUE index gives
  // first-trigger-wins vs the first-reply rule (23505 → skip, one send per lead ever).
  const completionSendJobs: { auditId: string }[] = [];
  /* ⛔ RUNS THAT FINISHED NON-COMPLETE, so a parked auto-reply can be SURFACED instead of stalling.
     The upgrade below only fires for COMPLETE runs, so a reply-triggered pitch parked as
     'awaiting_audit' whose audit ended capped or failed sat on that status forever — invisible, with
     nothing to fire it and nothing saying so. The operator's experience was "the auto-audit just
     doesn't run sometimes", and the only way to see it was querying the table. */
  const stalledAutoReplyJobs: { auditId: string; runStatus: string; reason: string }[] = [];
  // PAID BASELINE: a finished run of a multi-run baseline either triggers the next repeat run
  // or finalises the averaged snapshot. Capped runs count too (they produced partial data and
  // advanceBaseline treats them as usable), so a capped run cannot stall the chain forever.
  const baselineJobs: { auditId: string }[] = [];

  for (const runId of ids) {
    // A cancelled run is terminal — never resurrect it or flip it to 'complete'. Drop any
    // leftover pending/running rows (e.g. one in-flight when the user hit Stop) so they aren't
    // reprocessed, and leave the run marked 'cancelled'.
    const { data: runRow } = await service.from("ai_audit_runs").select("status, audit_id, user_id").eq("id", runId).maybeSingle();
    const prevStatus = runRow?.status ?? null; // status BEFORE this finalise write — drives the once-per-run guard
    if (runRow?.status === "cancelled") {
      await service.from("ai_audit_queue")
        .update({ status: "cancelled" }).eq("run_id", runId).in("status", ["pending", "running"]);
      continue;
    }

    const { data: rows } = await service
      .from("ai_audit_queue")
      .select("id, question, engines, status, result, attempts, updated_at")
      .eq("run_id", runId)
      .order("created_at", { ascending: true });
    if (!rows || rows.length === 0) continue;

    const isCapped = cappedRuns?.has(runId) ?? false;
    const allSettled = runSettlement(rows.map((r: Row) => r.status), isCapped).allSettled;

    /* ── TARGETING AUDITS DO NOT WAIT FOR THEIR LAST QUESTION ──────────────────────────────────
       A market/area audit is the pass that decides which businesses to pitch, and its wall clock
       was being set by a single laggard while 7 of 8 answers sat ready. See
       _shared/targeting-straggler.ts for the measurements and, more importantly, for why this is
       NOT the time cap that caused the retry-storm — nothing here reads how long a question has
       run, only whether it is the last one left in its own batch.
       ⛔ The PAID BASELINE is excluded inside that predicate and must stay excluded. */
    let droppedQuestions = 0;
    if (!allSettled && !isCapped) {
      const outstanding = rows.filter((r: Row) => r.status === "pending" || r.status === "running");
      const settledRows = rows.filter((r: Row) => r.status === "done" || r.status === "failed");
      /* Measured from the SETTLED rows, never from the straggler: that is what keeps a batch which
         is slow ALL OVER from qualifying. 0 when no row carries a timestamp, which never passes. */
      const lastSettledMs = settledRows.reduce((t: number, r: Row) => {
        const ms = r.updated_at ? new Date(r.updated_at).getTime() : 0;
        return Number.isFinite(ms) && ms > t ? ms : t;
      }, 0);
      const auditForRun = runRow?.audit_id
        ? (await service.from("ai_audits")
            .select("is_market, baseline_target_runs").eq("id", runRow.audit_id).maybeSingle()).data
        : null;
      const mayDrop = mayFinishWithoutStragglers({
        isMarket: auditForRun?.is_market,
        baselineTargetRuns: auditForRun?.baseline_target_runs,
        totalQuestions: rows.length,
        settledQuestions: settledRows.length,
        outstandingQuestions: outstanding.length,
        msSinceRestSettled: lastSettledMs > 0 ? Date.now() - lastSettledMs : 0,
      });
      if (!mayDrop) continue; // still in progress — wait, exactly as before

      /* Stop billing on the abandoned scrape, then mark the row TERMINALLY. Deliberately not
         failAttempt(): that puts a row back to 'pending', which would re-open the run the instant
         we finalised it. Same shape as the cost_cap write. 'failed' (not a new status) is also
         what MeasureMarket's settle test and QUESTION_STATE_SCORE already understand — a bespoke
         status would leave the operator's progress bar running forever. */
      for (const r of outstanding) {
        const apifyRunId = (r.result as Row | null)?._apify?.runId;
        if (apifyRunId && apifyToken) await abortApifyRun(String(apifyRunId), apifyToken);
      }
      await service.from("ai_audit_queue")
        .update({ status: "failed", result: { error: TARGETING_STRAGGLER_ERROR } })
        .in("id", outstanding.map((r: Row) => r.id))
        .in("status", ["pending", "running"]);
      for (const r of outstanding) r.status = "failed";
      droppedQuestions = outstanding.length;
      console.log(`[process-ai-audit-queue] run ${runId}: targeting audit finalised on ${settledRows.length} of ${rows.length} questions — ${droppedQuestions} straggler(s) dropped`);
    }

    // If capped, drop any rows that never ran so they aren't reprocessed next tick.
    if (isCapped) {
      const leftover = rows.filter((r: Row) => r.status === "pending" || r.status === "running");
      if (leftover.length) {
        await service.from("ai_audit_queue")
          .update({ status: "failed", result: { error: "cost_cap" } })
          .eq("run_id", runId).in("status", ["pending", "running"]);
        for (const r of leftover) r.status = "failed";
      }
    }

    // Fold per-question results + score mention_rate over the targeted engines. Track
    // failed/done question counts so the UI can distinguish "everything failed" from
    // "genuinely not named anywhere". mention_rate is computed ONLY over done rows.
    let named = 0;
    let total = 0;
    let doneQuestions = 0;
    let failedQuestions = 0;
    /* The run's stored mention_rate reads `named` with the business, trade and town (namedSignal.ts) —
       the answer text for a judgeable name, the same ruler as the client report (C-32, 2026-10-04).
       An unreadable audit falls back to the old reading, exactly as before. */
    const { data: namedAudit } = runRow?.audit_id
      ? await service.from("ai_audits").select("business_name, business_type, location_text").eq("id", runRow.audit_id).maybeSingle()
      : { data: null };
    const namedCtx = namedAudit
      ? { businessName: (namedAudit as Row).business_name ?? null, trade: (namedAudit as Row).business_type ?? null, town: (namedAudit as Row).location_text ?? null }
      : undefined;
    const questions = rows.map((r: Row) => {
      const engines: string[] = Array.isArray(r.engines) && r.engines.length ? r.engines : DEFAULT_ENGINES;
      const result = r.status === "done" ? (r.result ?? null) : null;
      if (r.status === "failed") failedQuestions++;
      if (result) {
        doneQuestions++;
        /* ⛔ SAME FIX AS src/lib/auditReport.ts, and this is the copy that matters: the report
           PREFERS this stored summary (`summary?.total_datapoints ?? liveTotal`), so a wrong number
           here outlives any client fix. Count engine blocks that actually came back, never the ones
           that were requested. */
        for (const e of engines) {
          if (!result?.[e]) continue;
          total++;
          if (cellNamed(result?.[e], namedCtx)) named++;
        }
      }
      return { question: r.question, status: r.status, engines: result };
    });
    const mentionRate = total > 0 ? Number((named / total).toFixed(4)) : null;

    // Preserve any SEO block the SEO step wrote (order-independent — either step may run
    // first; both merge rather than overwrite).
    const { data: runNow } = await service.from("ai_audit_runs").select("results").eq("id", runId).maybeSingle();
    const existingResults: Row = runNow?.results && typeof runNow.results === "object" ? (runNow.results as Row) : {};

    /* ── ADAPTIVE HOOK STEP (2026-09-20, src/lib/hookAudit.ts) — VERSION 1 RUNS ONLY ──────────────
       ⚠️ Since 2026-09-25 a new hook is version 2: all three questions are queued at creation and
       the run finalises like any ordinary audit, so it never enters this block (isHookState is
       version 1 only). This stays for a v1 run that was in flight at deploy.
       A hook run reaches this point with every queued row settled. The question that just settled
       is the LAST row (rows are ordered by created_at and the plan queues one at a time). Evaluate
       it on the scored engines: a gap or a provider failure stops the hook and the run finalises
       below; the business being named on every answering engine queues the NEXT planned question
       on THIS run and skips finalisation this tick.
       ⛔ EXACTLY-ONCE NEXT QUESTION. Two ticks can both see the run settled. The state write is
       conditional on results->hook->>next_index still holding the value this tick read, so only
       the tick that wins the update inserts the queue row; the loser sees a pending row next tick.
       ⛔ Never a second ai_audit_run, never on a capped run (the cap stops spend). */
    const hookPrev = existingResults.hook;
    if (isHookState(hookPrev) && !hookPrev.stop_reason && !isCapped && rows.length > 0) {
      const lastIdx = rows.length - 1;
      const lastRow = rows[lastIdx] as Row;
      const engineOrder: string[] = Array.isArray(lastRow.engines) && lastRow.engines.length ? lastRow.engines : DEFAULT_ENGINES;
      const evaluation = evaluateHookQuestion(
        lastRow.status === "done" && lastRow.result && typeof lastRow.result === "object" ? lastRow.result as Record<string, unknown> : null,
        engineOrder.filter((e) => DEFAULT_ENGINES.includes(e)),
        HOOK_DECIDING_ENGINE, // explicit: Gemini alone decides continue/stop — ChatGPT is stored and reported, never consulted here (Paul, 2026-09-21)
      );
      const step = advanceHookState(hookPrev, lastIdx, evaluation);
      if (step.action === "next" && step.nextQuestion) {
        const { data: claimed, error: claimErr } = await service.from("ai_audit_runs")
          .update({ results: { ...existingResults, hook: step.state } })
          .eq("id", runId)
          .eq("results->hook->>next_index", String(hookPrev.next_index))
          .in("status", ["pending", "running"])
          .select("id");
        if (claimErr) {
          console.error(`[process-ai-audit-queue] hook step: could not record progress for run ${runId}: ${claimErr.message}`);
          continue;
        }
        if (!Array.isArray(claimed) || claimed.length !== 1) continue; // another tick queued it
        const { error: qErr } = await service.from("ai_audit_queue").insert({
          audit_id: runRow?.audit_id, run_id: runId, user_id: runRow?.user_id ?? null,
          question: step.nextQuestion, engines: engineOrder, status: "pending",
        });
        if (qErr) {
          console.error(`[process-ai-audit-queue] hook step: could not queue Q${lastIdx + 2} for run ${runId}: ${qErr.message}`);
          // Roll the state back so the next tick re-evaluates and retries the insert.
          await service.from("ai_audit_runs").update({ results: { ...existingResults, hook: hookPrev } }).eq("id", runId);
          continue;
        }
        console.log(`[process-ai-audit-queue] hook run ${runId}: Q${lastIdx + 1} named the business on ${engineOrder.join("+")} — queued Q${lastIdx + 2}`);
        continue; // not finalised: the new row keeps the run open
      }
      existingResults.hook = step.state;
      console.log(`[process-ai-audit-queue] hook run ${runId}: stopped after ${step.state.executed} question(s) — ${step.state.stop_reason}${step.state.gap ? ` on ${step.state.gap.engine}` : ""}`);
    }
    /* ── SEQUENTIAL HOOK STEP (2026-10-15, Paul; src/lib/hookScore.ts advanceSequentialHook) ─────────
       A sequential hook (create-ai-audit queues ONLY its first question) reaches this point with every
       queued row settled. The question that just settled decides: every engine answered and named the
       business → queue the NEXT planned question on THIS run (up to the plan's length) and skip finalising
       this tick; any engine answered and did not name it → stop, that answer is the proof; a failed answer
       → stop with no score. Same exactly-once shape as the version-1 step above: the state write is
       conditional on results->hook->>next_index still holding the value this tick read, so only the tick
       that wins the update inserts the queue row. Never a second ai_audit_run. A CAPPED run stops here as
       'capped' (the cap stops spend) and finalises incomplete — it never asks another question. */
    const seqPrev = existingResults.hook;
    if (isSequentialHookState(seqPrev) && !seqPrev.stop_reason) {
      const asked = Math.max(1, Number(seqPrev.next_index) || 1);
      const lastQ = String(seqPrev.planned[asked - 1] ?? "").trim().toLowerCase();
      const lastRow = (rows as Row[]).find((r) => String(r.question ?? "").trim().toLowerCase() === lastQ) ?? null;
      const cells = lastRow?.status === "done" && lastRow.result && typeof lastRow.result === "object"
        ? lastRow.result as Record<string, unknown> : null;
      const step = isCapped
        ? { action: "stop" as const, nextQuestion: null, state: { ...seqPrev, executed: asked, next_index: asked, stop_reason: "capped" as const } }
        : advanceSequentialHook(seqPrev, cells, namedCtx);
      if (step.action === "next" && step.nextQuestion) {
        const { data: claimed, error: claimErr } = await service.from("ai_audit_runs")
          .update({ results: { ...existingResults, hook: step.state } })
          .eq("id", runId)
          .eq("results->hook->>next_index", String(seqPrev.next_index))
          .in("status", ["pending", "running"])
          .select("id");
        if (claimErr) {
          console.error(`[process-ai-audit-queue] sequential hook: could not record progress for run ${runId}: ${claimErr.message}`);
          continue;
        }
        if (!Array.isArray(claimed) || claimed.length !== 1) continue; // another tick queued it
        const { error: qErr } = await service.from("ai_audit_queue").insert({
          audit_id: runRow?.audit_id, run_id: runId, user_id: runRow?.user_id ?? null,
          question: step.nextQuestion, engines: seqPrev.engines.length ? seqPrev.engines : DEFAULT_ENGINES, status: "pending",
        });
        if (qErr) {
          console.error(`[process-ai-audit-queue] sequential hook: could not queue Q${asked + 1} for run ${runId}: ${qErr.message}`);
          // Roll the state back so the next tick re-evaluates and retries the insert.
          await service.from("ai_audit_runs").update({ results: { ...existingResults, hook: seqPrev } }).eq("id", runId);
          continue;
        }
        console.log(`[process-ai-audit-queue] sequential hook run ${runId}: Q${asked} named the business on every engine — queued Q${asked + 1}`);
        continue; // not finalised: the new row keeps the run open
      }
      existingResults.hook = step.state;
      console.log(`[process-ai-audit-queue] sequential hook run ${runId}: stopped after ${step.state.executed} question(s) — ${step.state.stop_reason}`);
    }
    const existingSeo = existingResults.seo;

    // MEASURED actor spend for this run: the sum of what Apify charged for each question,
    // not an estimate. null when no question reported a figure (older rows, or all failed).
    let actorCostUsd: number | null = null;
    for (const r of rows) {
      const c = (r.result as Record<string, unknown> | null)?._cost_usd;
      if (typeof c === "number") actorCostUsd = Number(((actorCostUsd ?? 0) + c).toFixed(6));
    }

    /* ⛔ SPREAD WHAT THE ROW ALREADY HOLDS, THEN WRITE THE COMPUTED KEYS OVER IT (2026-09-13).
       This object used to be built from scratch, so every note create-ai-audit wrote INTO
       results at creation was wiped the moment the run finalised: `full_measure` (the flag that
       says a full measure is NOT comparable to the baseline), `money_questions` (which queued
       questions are the buying-moment ones). Neither live measurement run carried its note. The
       computed keys (engines/summary/questions/seo) win; everything else survives — the same
       read-modify-write shape stampCleaningFailure and audit-baseline already use on this column. */
    const results = {
      ...existingResults,
      engines: DEFAULT_ENGINES,
      summary: {
        named_datapoints: named,
        total_datapoints: total,
        mention_rate: mentionRate,
        done_questions: doneQuestions,
        failed_questions: failedQuestions,
        total_questions: rows.length,
        /* How many of failed_questions were ABANDONED rather than broken — a targeting audit that
           finished on 7 of 8. Recorded so a thin run is legible as a deliberate choice instead of
           looking like a partial failure. 0 on every other path, and on every baseline. */
        dropped_questions: droppedQuestions,
        actor_cost_usd: actorCostUsd,
      },
      questions,
      ...(existingSeo ? { seo: existingSeo } : {}),
    };
    // A run where EVERY question failed is NOT a complete audit. Marking it "complete" is how
    // an Apify outage looked like working software: on 2026-07-26 the account started returning
    // HTTP 402 (out of credit) at 08:17, every question failed, and six runs across four
    // businesses were still stored as complete with mention_rate 0 — indistinguishable from a
    // real "you are invisible" result. It also poisons everything downstream: an empty public
    // report gets published, and a 3-run paid baseline would happily average three outages into
    // the measuring stick behind the money-back guarantee. Fail loudly instead.
    /* Re-derived AFTER the straggler/cap writes above flipped rows to 'failed' (_shared/run-finalise.ts). */
    const { allFailed, runStatus } = runSettlement(rows.map((r: Row) => r.status), isCapped);
    // Surface WHY, so an operator sees "402" rather than an empty audit.
    const errorCounts = new Map<string, number>();
    if (allFailed) {
      for (const r of rows) {
        const err = String((r.result as Row | null)?.error ?? "").trim();
        if (err) errorCounts.set(err, (errorCounts.get(err) ?? 0) + 1);
      }
    }
    const dominantError = [...errorCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
    if (allFailed && dominantError) {
      (results as Record<string, unknown>).error = dominantError;
      console.error(`[process-ai-audit-queue] run ${runId}: ALL ${rows.length} questions failed — ${dominantError}`);
    }
    // Claim the settled run as processing first. Required post-processing (crawl + competitor
    // cleanup) must finish before the run is exposed as terminal; retries return it to pending.
    // actor_cost_usd is written alongside; migration-tolerant retry below if the column is absent.
    const flipRun = (extra: Record<string, unknown>) =>
      service.from("ai_audit_runs")
        .update({ results, mention_rate: mentionRate, status: "processing", ...extra })
        .eq("id", runId)
        .in("status", ["pending", "running"])
        .select("id");
    let flipped: Row[] | null = null;
    let writeErr: Row | null = null;
    if (prevStatus === "processing") {
      flipped = [{ id: runId }];
    } else {
      ({ data: flipped, error: writeErr } = await flipRun({ actor_cost_usd: actorCostUsd }));
    }
    // This IS the atomic completion flip, so a missing column must never stall a run: if the
    // actor_cost_usd migration has not been applied, flip without it rather than retrying
    // forever and leaving every audit stuck in 'running'.
    if (writeErr && /actor_cost_usd/i.test(writeErr.message ?? "")) {
      console.warn("[process-ai-audit-queue] actor_cost_usd column missing — finalising without the cost figure");
      ({ data: flipped, error: writeErr } = await flipRun({}));
    }
    if (writeErr) {
      console.error(`[process-ai-audit-queue] finalise write failed for run ${runId}:`, writeErr.message);
      continue; // don't fire side-effects on a failed write — the run retries next tick
    }
    if (!Array.isArray(flipped) || flipped.length === 0) continue; // another poller already claimed this run
    finalised++;
    processingRuns.push({ runId, auditId: runRow?.audit_id as string, finalStatus: runStatus, allFailed });
    /* ⛔ A FAILED AUDIT IS GIVEN BACK (v1-rep-limits-own-actions, src/lib/usageRefund.ts): the rep's click that started it
       (a hook audit or a bulk check) stops counting toward every limit. This is the atomic finalise winner, so it runs
       once per run; refundGuardRow touches at most one still-counted row. Only ordinary lead audits (reps' work). */
    if ((allFailed || (isCapped && doneQuestions === 0)) && runRow?.audit_id) {
      const { data: au } = await service.from("ai_audits").select("lead_id, created_at, audit_purpose").eq("id", runRow.audit_id).maybeSingle();
      const a = au as { lead_id?: string | null; created_at?: string; audit_purpose?: string | null } | null;
      if (a?.lead_id && a.created_at && a.audit_purpose === "audit") {
        const given = await refundGuardRow(service, { leadId: a.lead_id, atIso: a.created_at, why: allFailed ? "audit failed" : "audit did not run" });
        if (given) console.log(`[usage-refund] run ${runId}: the rep's click was given back (${allFailed ? "failed" : "not run"})`);
      }
    }

    /* ⛔ AN AUDIT RESULT NEVER CHANGES A LEAD'S STATUS (Paul, 2026-10-04, fix/07). The two rules that
       used to sit here and beside readyRuns below — Google AI named them in 3/3 (version 1) and named
       in 6/6 (version 2) → "Not interested" — are removed, for the single check and the bulk check
       alike. "Not interested" is a sales outcome a person records, never an inference from an audit.
       A strong result is shown as a finding ("Strong AI visibility — named in all 6 answers",
       coldCallPlaybook.ts callCardAudit) and the lead keeps its status. The stored result is unchanged. */

    /* ── AUTOMATIC SITE CRAWL (2026-09-17) ───────────────────────────────────────────────────────
       Every audit that finalises crawls its lead's site — complete, capped OR failed, because the
       crawl is about the SITE and is independent of whether the AI questions answered. Fires ONCE
       per run's completion (this is the atomic transition winner), for a lead that has a website.
       ⛔ DEDUPED so a 3-run baseline doesn't crawl the same site three times in five minutes: skip
       when a CURRENT-version crawl younger than the freshness window already exists — the same
       30d/v2 gate the report and the Crawl-site button apply, so an already-crawled lead is left
       alone and a stale/pre-v2 one is refreshed. Internal auth (CRON_SECRET + x-internal-job), the
       same door extract-competitors uses. Never throws; a crawl problem can't touch the audit.

       ── THE DEEP-CRAWL GATE (2026-09-22) ─────────────────────────────────────────────────────────
       The CHEAP half (fault signals + site info) still runs for EVERY audit that finalises, exactly
       as it has since 2026-09-17 — it is free and it is what Paul reads before a conversation.
       The DEEP half (the sales evidence: the extra sitemap reads and the four Phase 1 findings) is
       worth paying for only where there is a sales conversation to have. For a HOOK audit that is
       precisely one outcome:

         · visibility_gap_found   → DEEP. This is the lead we are about to message.
         · max_questions_reached  → shallow. AI named them every time, so there is no missed search
                                    to build a sales argument for. (The lead keeps its status — no
                                    audit sets "Not interested" since 2026-10-04 — and the cheap
                                    crawl's fault signals are still taken.)
         · provider_failure       → shallow. No hook, nothing to attach findings to.
         · still running / absent → handled by the line below, not by this list.

       🔴 AND IT FAILS OPEN, WHICH IS THE ONLY SAFE DIRECTION HERE. `deep` is false ONLY when the run
       carries a recognisable hook state that stopped for a reason other than a gap. A paid baseline,
       a remeasure, a free check, a manual audit and anything whose `results.hook` is missing,
       malformed or a shape this code has not seen all take the default and crawl deeply — the
       behaviour they have today. Written as "is a hook AND is not a gap" rather than "is a gap"
       exactly so that a future shape change turns the gate OFF rather than silently switching the
       evidence off for every non-hook audit in the book (CLAUDE.md §4: never let an absent value
       fall through as a real one, and enumerate the absent case rather than trusting an else). */
    crawlInvokes.push((async () => {
      try {
        const auditId = runRow?.audit_id as string | undefined;
        if (!auditId) return;
        const markUnavailable = async (error: string) => {
          const { data: currentRun } = await service.from("ai_audit_runs").select("results").eq("id", runId).maybeSingle();
          const currentResults = currentRun?.results && typeof currentRun.results === "object" ? currentRun.results : {};
          await service.from("ai_audit_runs").update({
            results: { ...currentResults, crawl_check: { status: "unavailable", error: error.slice(0, 240) } },
          }).eq("id", runId);
        };
        const { data: aud } = await service
          .from("ai_audits").select("lead_id, is_market, website, business_name, business_type, location_text").eq("id", auditId).maybeSingle();
        /* The version-2 hook gate scores the six results with the report's own ruler (business,
           trade, town), so "missed" here means what the report and the Inbox card show. */
        const audCtx = aud as { business_name?: string | null; business_type?: string | null; location_text?: string | null } | null;
        const deepCrawl = shouldDeepCrawl(results, {
          named: { businessName: audCtx?.business_name ?? "", trade: audCtx?.business_type || null, town: audCtx?.location_text || null },
          town: audCtx?.location_text ?? null,
          trade: audCtx?.business_type ?? null,
        });
        const cLeadId = (aud as { lead_id?: string | null } | null)?.lead_id ?? null;
        if ((aud as { is_market?: boolean } | null)?.is_market === true) return;
        const { data: lead } = cLeadId
          ? await service.from("outreach_leads").select("website").eq("id", cLeadId).maybeSingle()
          : { data: null };
        /* ⛔ AUDIT'S OWN WEBSITE FIRST, NOT THE RAW LEAD ROW. ai_audits.website is what the audit's
           creator (e.g. the whatsapp-inbound reply chain) already resolved via ownWebsite() —
           aggregator/booking-platform URLs filtered out. outreach_leads.website is the RAW Maps
           value and can be a Facebook/Fresha/etc. link even when the audit correctly recorded no
           real website. The old order (raw lead value first) crawled that platform's page instead —
           the same class of bug ownWebsite() exists to prevent, just missed here. Falling back to
           the raw lead value only when the audit has none, and still filtering it, so this can never
           point crawl-check at an aggregator. The SEO scan a few hundred lines up and the readyRuns
           gate below both already trust audit.website first — this now matches them instead of
           disagreeing. */
        const auditWebsite = String((aud as { website?: string | null } | null)?.website ?? "").trim();
        const rawLeadWebsite = String((lead as { website?: string | null } | null)?.website ?? "").trim();
        const site = auditWebsite || (rawLeadWebsite && !isAggregatorUrl(rawLeadWebsite) ? rawLeadWebsite : "");
        if (!site) {
          // No website is a valid audit outcome, not a missing/failed crawl. Persist the explicit
          // terminal state so the run, report and Inbox can distinguish it from a crawl that never
          // ran or errored.
          const { data: currentRun } = await service.from("ai_audit_runs").select("results").eq("id", runId).maybeSingle();
          const currentResults = currentRun?.results && typeof currentRun.results === "object" ? currentRun.results : {};
          await service.from("ai_audit_runs").update({
            results: { ...currentResults, crawl_check: { status: "unavailable", reason: "no_website" } },
          }).eq("id", runId);
          return;
        }
        // Already have a current, fresh crawl? Leave it — this is the 3-run-baseline dedup.
        const { data: cc } = cLeadId
          ? await service.from("lead_crawl_checks").select("result, created_at")
              .eq("lead_id", cLeadId).order("created_at", { ascending: false }).limit(1).maybeSingle()
          : { data: null };
        const fresh = !!cc && (Date.now() - new Date((cc as { created_at: string }).created_at).getTime()) < 30 * 86_400_000;
        const currentVer = ((cc as { result?: { version?: number } } | null)?.result?.version ?? 0) >= CRAWL_CHECK_VERSION;
        /* ⛔ A FRESH ROW IS ONLY REUSABLE FOR THE CRAWL WE ARE ASKING FOR. A row written by a shallow
           crawl (or before Phase 1 existed) carries no evidence, so reusing it for a lead that has
           just earned a deep crawl would mean the dedupe silently decided this lead gets no sales
           findings — and it would look identical to a lead whose site is clean. Same shape as the
           version gate beside it: current ENOUGH for what is being asked, not merely current. */
        const hasEvidence = ((cc as { result?: { evidenceVersion?: number } } | null)?.result?.evidenceVersion ?? 0) >= SITE_EVIDENCE_VERSION;
        if (fresh && currentVer && (!deepCrawl || hasEvidence)) {
          if (runId && cc?.result) {
            const { data: currentRun } = await service.from("ai_audit_runs").select("results").eq("id", runId).maybeSingle();
            const currentResults = currentRun?.results && typeof currentRun.results === "object" ? currentRun.results : {};
            await service.from("ai_audit_runs").update({
              results: { ...currentResults, crawl_check: { status: "complete", ...(cc as { result: Row }).result } },
            }).eq("id", runId);
          }
          /* The website check is settled: ask for the lead's homepage picture in the background. site-shot owns every gate
             (switch, protection mode, cap, freshness, one claim per lead); the audit never waits and never fails on it. */
          await triggerSiteShot(cLeadId);
          return;
        }
        const res = await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/crawl-check`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-cron-secret": Deno.env.get("CRON_SECRET") ?? "",
            "x-internal-job": "1",
          },
          body: JSON.stringify({ lead_id: cLeadId, audit_id: auditId, run_id: runId, url: site, deep: deepCrawl }),
        });
        if (!res.ok) {
          const txt = await res.text().catch(() => "");
          console.error(`[process-ai-audit-queue] auto crawl-check failed for lead ${cLeadId}: HTTP ${res.status} ${txt.slice(0, 200)}`);
          await markUnavailable(`crawl-check HTTP ${res.status}: ${txt}`);
        } else {
          await triggerSiteShot(cLeadId);
        }
      } catch (e) {
        const why = e instanceof Error ? e.message : String(e);
        console.error(`[process-ai-audit-queue] auto crawl-check invoke error:`, why);
        try {
          const { data: currentRun } = await service.from("ai_audit_runs").select("results").eq("id", runId).maybeSingle();
          const currentResults = currentRun?.results && typeof currentRun.results === "object" ? currentRun.results : {};
          await service.from("ai_audit_runs").update({
            results: { ...currentResults, crawl_check: { status: "unavailable", error: why.slice(0, 240) } },
          }).eq("id", runId);
        } catch (stampError) {
          console.error(`[process-ai-audit-queue] could not stamp crawl failure:`, stampError instanceof Error ? stampError.message : String(stampError));
        }
      }
    })());

    // Auto-invoke extract-competitors ONCE per run, at the transition to terminal (prevStatus was
    // pending/running — never for a run already complete/capped/cancelled on entry). Queued here
    // (not awaited in-loop) so it can't block finalising other runs; strictly AFTER the results/
    // status write above has RESOLVED, so it can't race the fold that extract-competitors re-reads
    // and rewrites. Fail-safe: never throws; a non-2xx is logged (a 401/403 misconfig is visible,
    // not a silent no-op) and can never flip the run back out of complete.
    // Nothing to extract from a run with no answers, so skip the call entirely.
    /* ⛔ CAPPED (2026-09-21, _shared/run-finalise.ts). A run held `pending` for its cleaning comes back
       through here on the next tick with prevStatus "pending", so this used to re-invoke the cleaner
       every 30 seconds for ever — thousands of attempts per run against an OpenAI 429, and a result
       nothing downstream could use. The receipt on the results this tick already read decides: once
       complete, or once RETRY_CLEAN_CAP attempts are spent, nothing is invoked and the readiness check
       below releases the run with its honest receipt. */
    const invokeCleaning = shouldInvokeCleaning(existingResults.competitor_cleaning, allFailed);
    if (!invokeCleaning && !allFailed && (prevStatus === "pending" || prevStatus === "running" || prevStatus === "processing")) {
      console.log(`[process-ai-audit-queue] run ${runId}: competitor cleaning not re-invoked (attempts ${Number((existingResults.competitor_cleaning as Row | undefined)?.attempts ?? 0)}, complete ${String((existingResults.competitor_cleaning as Row | undefined)?.complete)})`);
    }
    if (invokeCleaning && (prevStatus === "pending" || prevStatus === "running" || prevStatus === "processing")) {
      extractionInvokes.push((async () => {
        try {
          /* ⛔ NO Authorization HEADER, ON PURPOSE — and the load-bearing half of the 2026-08-14 fix
             is in config.toml, not here. extract-competitors was MISSING from config.toml, so it was
             deployed with the platform default verify_jwt = TRUE: the platform demanded a JWT-shaped
             bearer before the handler ran. That worked for weeks only because
             SUPABASE_SERVICE_ROLE_KEY used to BE a JWT; the ~2026-08-11 key rotation made it
             sb_secret-shaped, the platform check started failing, and every fold finalised from then
             until 2026-08-14 went uncleaned (measured: 16–51 junk-word markers on every one, zero on
             the weeks before). config.toml now lists the function verify_jwt = false, and this call
             carries no bearer at all: the x-cron-secret + x-internal-job branch is the intended door,
             and a credential that never rotates cannot die the same way twice. */
          const res = await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/extract-competitors`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-cron-secret": Deno.env.get("CRON_SECRET") ?? "",
              "x-internal-job": "1",
            },
            body: JSON.stringify({ runId }),
          });
          if (!res.ok) {
            const txt = await res.text().catch(() => "");
            console.error(`[process-ai-audit-queue] extract-competitors failed for run ${runId}: HTTP ${res.status} ${txt.slice(0, 300)}`);
            /* 400 chars, not 160: the OpenAI error body inside extract-competitors' 502 is what says
               WHICH 429 this is (quota vs rate limit), and 160 cut it off at "You have". */
            await stampCleaningFailure(service, runId, `invoke HTTP ${res.status}: ${txt.slice(0, 400)}`);
          }
        } catch (e) {
          const why = e instanceof Error ? e.message : String(e);
          console.error(`[process-ai-audit-queue] extract-competitors invoke error for run ${runId}:`, why);
          await stampCleaningFailure(service, runId, `invoke error: ${why.slice(0, 160)}`);
        }
      })());
      /* The free-check result. Success only: a capped run has partial data and a failed one has
         none, and a stranger must never receive either. */
      /* ⛔ A HEALED RUN SENDS NOTHING (v1-audits-self-healing, src/lib/auditSelfHeal.ts). It was re-opened hours after
         it first finished; no free-check result, completion pitch, stalled-pitch flag or baseline step fires from it.
         The operator sees the updated report. */
      const healedRun = isHealRun(existingResults);
      if (!healedRun && !isCapped && !allFailed && runRow?.audit_id) freeCheckJobs.push({ runId, auditId: runRow.audit_id as string });
      // D2 — completion auto-send candidates (COMPLETE only, like audit_reply/auto-report). The
      // heavier checks (setting, lead, phone, suppression) run once, after the loop.
      if (!healedRun && !isCapped && !allFailed && runRow?.audit_id) completionSendJobs.push({ auditId: runRow.audit_id as string });
      /* The mirror of the line above: this run will NEVER arm its parked pitch, so record it for the
         flag pass after the loop. `dominantError` is the queue's own reason when every question
         failed, so the operator is told WHY rather than just that it stopped. */
      if (!healedRun && (isCapped || allFailed) && runRow?.audit_id) {
        stalledAutoReplyJobs.push({
          auditId: runRow.audit_id as string,
          runStatus,
          reason: allFailed
            ? `auto-audit failed (${String(dominantError ?? "all questions failed")})`
            : `auto-audit capped — ${doneQuestions} of ${rows.length} questions answered`,
        });
      }
      // Baseline chain runs for capped runs as well — see baselineJobs above.
      // An all-failed run must never count toward a paid baseline.
      if (!healedRun && !allFailed && runRow?.audit_id) baselineJobs.push({ auditId: runRow.audit_id as string });
    }
  }
  // Await the queued extraction calls so the edge runtime doesn't cut them off when we return.
  if (extractionInvokes.length) await Promise.allSettled(extractionInvokes);
  // Same for the automatic site crawls — awaited so the runtime doesn't cut them off on return.
  if (crawlInvokes.length) await Promise.allSettled(crawlInvokes);

  // A run is terminal only after the automatic crawl and competitor cleanup have reached a
  // terminal outcome. Crawl unavailability is honest and terminal; missing work is retried.
  const readyRuns = new Set<string>();
  for (const p of processingRuns) {
    const { data: fresh } = await service.from("ai_audit_runs").select("results").eq("id", p.runId).maybeSingle();
    let current = fresh?.results && typeof fresh.results === "object" ? fresh.results as Row : {};
    const qs = Array.isArray(current.questions) ? current.questions as Row[] : [];
    const hasAnswerText = qs.some((q) => q?.engines && Object.values(q.engines as Row).some((e: Row) => typeof e?.answer_text === "string" && e.answer_text.trim()));
    if (!hasAnswerText && !p.allFailed && current.competitor_cleaning == null) {
      current = { ...current, competitor_cleaning: { at: new Date().toISOString(), model: null, attempts: 0, items_total: 0, items_cleaned: 0, complete: true, errors: [] } };
      await service.from("ai_audit_runs").update({ results: current }).eq("id", p.runId).eq("status", "processing");
    }
    const { data: audit } = await service.from("ai_audits").select("website, lead_id").eq("id", p.auditId).maybeSingle();
    let site = String(audit?.website ?? "").trim();
    if (audit?.lead_id && !site) {
      const { data: lead } = await service.from("outreach_leads").select("website").eq("id", audit.lead_id).maybeSingle();
      site = String(lead?.website ?? "").trim();
    }
    const crawl = current.crawl_check as Row | undefined;
    const readiness = finaliseReadiness({ allFailed: p.allFailed, stamp: current.competitor_cleaning, crawlStatus: crawl?.status, hasSite: !!site });
    /* ⛔ AN EXHAUSTED CLEANING IS RELEASED WITH ITS RECEIPT, NOT HELD (2026-09-21). The stamp keeps its
       attempts and errors and gains `gave_up_at` exactly once; the report and resolveAuditReplyVars
       already read `complete: false` as "rival names unavailable", so nothing is fabricated and the
       AI answers themselves are exposed as measured. */
    if (readiness.cleaning === "exhausted") {
      const marked = markCleaningExhausted(current.competitor_cleaning, new Date().toISOString());
      if (marked.changed) {
        current = { ...current, competitor_cleaning: marked.stamp };
        await service.from("ai_audit_runs").update({ results: current }).eq("id", p.runId).eq("status", "processing");
        console.warn(`[process-ai-audit-queue] run ${p.runId}: competitor cleaning gave up at ${RETRY_CLEAN_CAP} attempts — released without cleaned rival names`);
      }
    }
    if (readiness.ready) {
      const { error } = await service.from("ai_audit_runs").update({ status: p.finalStatus }).eq("id", p.runId).eq("status", "processing");
      if (!error) readyRuns.add(p.runId);
    } else {
      await service.from("ai_audit_runs").update({ status: "pending" }).eq("id", p.runId).eq("status", "processing");
      console.warn(`[process-ai-audit-queue] run ${p.runId} held pending: crawlReady=${readiness.crawlReady}, cleaning=${readiness.cleaning}`);
    }
  }
  const auditReady = (auditId: string) => processingRuns.some((p) => p.auditId === auditId && readyRuns.has(p.runId));
  /* AUDIT INCOMPLETE / PROVIDER REFUSED (Paul, 2026-11-16; src/lib/auditAlerts.ts): once every run of an audit has settled,
     judge the whole audit — too many unmeasured answers = one "Audit incomplete" alert (bell + email), and any OpenAI /
     Apify credit or limit refusal in its stored errors = one alert per provider per day. Never blocks finalising. */
  for (const auditId of new Set(processingRuns.filter((p) => readyRuns.has(p.runId)).map((p) => p.auditId))) {
    await checkAuditCompleteness(service, auditId);
  }
  for (let i = freeCheckJobs.length - 1; i >= 0; i--) if (!auditReady(freeCheckJobs[i].auditId)) freeCheckJobs.splice(i, 1);
  for (let i = completionSendJobs.length - 1; i >= 0; i--) if (!auditReady(completionSendJobs[i].auditId)) completionSendJobs.splice(i, 1);
  for (let i = baselineJobs.length - 1; i >= 0; i--) if (!auditReady(baselineJobs[i].auditId)) baselineJobs.splice(i, 1);

  // PAID BASELINE chain. After extraction so a finalised snapshot reflects the cleaned
  // competitor data. Deduped per audit, and each call is wrapped: a baseline problem must
  // never break finalisation, the report, or the auto-send below.
  for (const auditId of new Set(baselineJobs.map((j) => j.auditId))) {
    try {
      await advanceBaseline(service, auditId);
    } catch (e) {
      console.error(`[process-ai-audit-queue] baseline advance failed for audit ${auditId}:`, e instanceof Error ? e.message : String(e));
    }
  }
  /* THE FREE-CHECK RESULT — after competitor cleaning, for the same reason the audit_reply and the
     auto-report wait: the prospect's report names rival firms, and sending before the cleaner has
     run would mail a stranger a list of scraped junk. Wrapped like every other send here: a
     failure must never break finalisation. */
  for (const job of freeCheckJobs) {
    try {
      const r = await maybeSendFreeCheckResult(service, job.runId, job.auditId);
      if (r.kind !== "skipped") {
        console.log(`[process-ai-audit-queue] free_check result for audit ${job.auditId}: ${JSON.stringify(r)}`);
      }
    } catch (e) {
      console.error(`[process-ai-audit-queue] free_check result error for audit ${job.auditId}:`, e instanceof Error ? e.message : String(e));
    }
  }

  /* THE FOUR-WEEK RESULTS (2026-09-13) — for every run that just finished, the sender checks
     whether its audit is the lead's own day-28 replay with every run settled, and if so claims,
     sends and stamps (or routes to a task when the number cannot be proven or the copy is not yet
     approved). Runs AFTER advanceBaseline (which finalises the replay) and after the free-check
     sends; same contract as every other send here — a failure never breaks finalisation. Reuses
     freeCheckJobs: the same "finished complete, not capped" set, deduped by audit. */
  for (const auditId of new Set(freeCheckJobs.map((j) => j.auditId))) {
    try {
      const r = await maybeSendRemeasureResults(service, auditId);
      if (r.kind !== "skipped") console.log(`[process-ai-audit-queue] four-week results for audit ${auditId}: ${JSON.stringify(r)}`);
    } catch (e) {
      console.error(`[process-ai-audit-queue] four-week results error for audit ${auditId}:`, e instanceof Error ? e.message : String(e));
    }
  }

  /* ⛔ NO AUTO-REPORT. This used to call generate-report for every finalised engaged-lead audit and
     publish a gpt-4o "business profile" at yoursites.uk/r/<slug>; the public yoursites.uk/r/ "listing" (generate-report) was retired 2026-10-01 — docs/r-profile-pages-audit.md.
     Nothing a client or prospect receives depended on it: their report is rendered live by
     render-audit-report from the audit itself. Do not reinstate. */

  // D2 — completion auto-send: queue the operator-selected template for each COMPLETE audit's lead
  // via whatsapp_auto_replies (processed ≥3 min later by process-whatsapp-queue mode 'auto_replies',
  // which applies the send-time guards: decline-since, opted_out/not_interested, suppression, and
  // flagged_no_link for url-templates without a claim link). Everything here is defensive: missing
  // column/table (SQL not run yet) or a null setting → the whole feature is dormant, nothing throws.
  /* ⛔ SURFACE THE STALLED PITCHES. A reply-triggered pitch parked as 'awaiting_audit' is only ever
     armed by the COMPLETE-run upgrade below; a capped or failed audit left it on that status forever,
     with nothing to fire it and nothing to say so. Flagging it is the whole fix: the row becomes
     visible with a reason instead of silently waiting for an event that can never happen.
     ⛔ REUSES THE EXISTING `flagged_error` STATUS ON PURPOSE. whatsapp_auto_replies is not defined in
     any migration, so a CHECK constraint on `status` cannot be ruled out from the repo — and a new
     value rejected by one would fail the update silently, leaving exactly the invisible stall this
     removes. flagged_error is already written to this column by the inbound chain, so it is
     guaranteed accepted and needs no SQL. The `reason` carries which it was.
     ⚠️ SCOPED TO 'awaiting_audit' ROWS ONLY. A row that is pending, sent or already flagged is not
     touched, so this can never overwrite a real outcome or re-flag something a human has dealt with.
     ⚠️ NOT gated on autoReplyEnvOn(): the kill-switch governs SENDING. A row already parked must
     still be told the truth even if auto-replies were turned off after it was parked.
     ⚠️ Own try/catch per job — a missing table must never break queue finalisation. */
  for (const job of stalledAutoReplyJobs) {
    try {
      const { data: audit } = await service
        .from("ai_audits").select("lead_id").eq("id", job.auditId).maybeSingle();
      const leadId = (audit?.lead_id as string | null) ?? null;
      if (!leadId) continue; // manual/market audit — no parked pitch to flag
      /* ⛔ AUDIT_ONLY ROWS ARE FLAGGED TOO, AND THIS IS THE ONE PLACE THEY MUST BE TOUCHED. An
         audit_only row says "the audit is running, send it by hand when it lands". If the audit
         ends capped or failed it is never landing, and a row still reading audit_only would sit in
         the Inbox count as a lead ready to quote — the operator opening a thread to send a result
         that does not exist. Flagging is not sending, so widening the scope here cannot put a
         message on the wire; completionSendJobs (the ARMING path) stays scoped to awaiting_audit
         alone, which is what keeps audit_only unsendable. */
      const { data: flagged } = await service.from("whatsapp_auto_replies")
        .update({ status: "flagged_error", reason: job.reason.slice(0, 300), updated_at: new Date().toISOString() })
        .eq("lead_id", leadId).in("status", ["awaiting_audit", AUDIT_ONLY_STATUS])
        .select("id");
      if (Array.isArray(flagged) && flagged.length > 0) {
        console.log(`[auto-send] audit ${job.auditId} ended ${job.runStatus} → flagged the stalled parked pitch for lead ${leadId}: ${job.reason}`);
      }
    } catch (e) {
      console.error(`[auto-send] could not flag stalled pitch for audit ${job.auditId}:`, (e as Error).message);
    }
  }

  /* ⛔ ONE SETTING FOR EVERY PITCH AFTER AN AUDIT (2026-10-09): a completed audit arms a parked pitch, or queues the audit_complete pitch, ONLY
     when "When a prospect replies" is "Audit and reply". Do nothing / Audit only: the audit result is stored and the Inbox strip updates (that
     is finalisation, above) and NOTHING is armed. Read at completion time, so a setting changed while the audit ran is honoured. */
  const pitchesMayFollow = completionSendJobs.length > 0 && pitchMayFollowAudit(await effectiveReplyMode(service));
  if (completionSendJobs.length && autoReplyEnvOn() && !pitchesMayFollow) {
    console.log(`[auto-send] ${completionSendJobs.length} audit(s) complete — "When a prospect replies" is not Audit and reply, so no pitch is armed.`);
  }
  if (completionSendJobs.length && autoReplyEnvOn() && pitchesMayFollow) {
    let completeTemplate: string | null = null;
    try {
      const { data: st, error: stErr } = await service
        .from("whatsapp_outreach_state").select("audit_complete_template").eq("id", 1).maybeSingle();
      if (!stErr) completeTemplate = (st?.audit_complete_template as string | null) ?? null;
    } catch { /* column missing → the insert path below stays dormant */ }
    for (const job of completionSendJobs) {
      try {
        const { data: audit } = await service
          .from("ai_audits").select("lead_id").eq("id", job.auditId).maybeSingle();
        const leadId = (audit?.lead_id as string | null) ?? null;
        if (!leadId) continue; // manual audit — nobody to message

        // AUTO-CHAIN UPGRADE (runs regardless of the completion-template setting): a reply that
        // arrived BEFORE the audit completed parked its pitch as 'awaiting_audit' (carrying the
        // reply template). Now the audit is COMPLETE, arm it — an UPDATE, so the lead_id unique
        // index is never violated and first-trigger-wins is preserved. Capped/failed runs never
        // reach here (completionSendJobs is complete-only), so their rows stay visible for a human.
        // The processor re-checks declines-since-queue-time at fire time, so a "no thanks" sent
        // during the audit run still cancels the pitch.
      try {
        /* ⛔ The first-reply AUDIT intent is NOT completed here any more (2026-09-20). This block only
           runs when completionSendJobs exist AND autoReplyEnvOn(), so the intent's completion used
           to depend on the reply kill-switch. reconcileFirstReplyAuditIntents settles `queued`
           intents from their own audit's run status on every tick, independent of any reply gate;
           this block owns the REPLY side only (the awaiting_audit → pending upgrade below). */
        /* ⛔ A WAITING PITCH OLDER THAN 7 DAYS EXPIRES, IT IS NEVER ARMED (auditPitchRule.ts). Retire the lead's old waiting row first, then arm
             only a fresh one. */
        await service.from("whatsapp_auto_replies")
          .update({ status: "skipped_stale", reason: WAITING_PITCH_EXPIRED_REASON, updated_at: new Date().toISOString() })
          .eq("lead_id", leadId).in("status", [...WAITING_PITCH_STATUSES]).lt("created_at", waitingPitchCutoffIso());
        const { data: upgraded } = await service.from("whatsapp_auto_replies")
            .update({ status: "pending", fire_after: new Date(Date.now() + 3 * 60_000).toISOString(), updated_at: new Date().toISOString() })
            .eq("lead_id", leadId).eq("status", "awaiting_audit").gte("created_at", waitingPitchCutoffIso())
            .select("id");
          if (Array.isArray(upgraded) && upgraded.length > 0) {
            console.log(`[auto-send] audit ${job.auditId} complete → armed the awaiting_audit pitch for lead ${leadId}.`);
            continue; // the reply-triggered row owns this lead — no completion insert
          }
        } catch { /* table/column missing → fall through to the insert path's own guards */ }

        if (!completeTemplate) continue; // completion auto-send off → only the upgrade path above
        const { data: lead } = await service
          .from("outreach_leads").select("phone, country, status, is_archived").eq("id", leadId).maybeSingle();
        /* Archived → arm NOTHING. Deliberately a `continue` and not a skipped_* row: lead_id is
           UNIQUE on whatsapp_auto_replies, so ANY row is a permanent once-ever claim. Writing a skip
           row here would look tidy and would quietly mean that un-archiving the lead later could
           never pitch them — the slot would already be spent. The send-point guard in
           process-whatsapp-queue stays as the second line for a lead archived AFTER arming; this one
           stops the row existing in the first place. */
        if (lead?.is_archived === true) {
          console.log(`[auto-send] audit ${job.auditId}: lead ${leadId} is archived — not arming an audit_complete pitch (no row written, once-ever slot left intact).`);
          continue;
        }
        const to = toWhatsAppNumber((lead?.phone as string) ?? "", (lead?.country as string | null) ?? null);
        if (!to) continue; // no usable phone — nothing to queue
        // Queue-time suppression/refusal parity with the first-reply trigger: a suppressed or
        // declined lead burns the once-ever slot with skipped_suppressed instead of pending.
        const refused = ["opted_out", "not_interested"].includes((lead?.status as string) ?? "") ||
          (await phoneSuppressed(service, to));
        const { error: qErr } = await service.from("whatsapp_auto_replies").insert({
          lead_id: leadId,
          phone: to,
          trigger: "audit_complete",
          template_name: completeTemplate,
          status: refused ? "skipped_suppressed" : "pending",
          fire_after: new Date(Date.now() + 3 * 60_000).toISOString(),
        });
        if (qErr && (qErr as { code?: string }).code !== "23505") {
          console.error(`[auto-send] completion queue insert failed for lead ${leadId}:`, (qErr as { message?: string }).message);
        } else if (!qErr) {
          console.log(`[auto-send] audit ${job.auditId} complete → queued '${completeTemplate}' for lead ${leadId}${refused ? " (skipped_suppressed)" : ""}.`);
        } // 23505 = the first-reply trigger already owns this lead — first trigger wins.
      } catch (e) {
        console.error(`[auto-send] completion queue error for audit ${job.auditId}:`, e instanceof Error ? e.message : String(e));
      }
    }
  }
  return finalised;
}

