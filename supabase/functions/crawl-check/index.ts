// crawl-check — a FREE crawlability check for a prospect's site, run before messaging them so the
// outreach can name their actual problem (Paul, 2026-09-16). NOT the Apify SEO scanner (5.6p, off
// for outreach): this costs nothing but a handful of fetches.
//
// It reads the homepage ONCE under our own honest crawler name (no JS; src/lib/siteReadIdentity.ts), then robots.txt and the
// sitemap(s), clusters the sitemap URLs to find a templated location-page set, samples a BOUNDED
// number of pages, and hands the raw strings to the pure analysers — src/lib/crawlCheck.ts for the
// paste-ready verdict and src/lib/siteEvidence.ts for the Phase 1 sales findings. The fetch count is
// bounded regardless of site size: a 300-page site costs at most CRAWL_FETCH_BUDGET, never 300.
//
// ⚠️ THE HEADER USED TO SAY "fetches the homepage AS GPTBot, robots.txt and the sitemap" AND BOTH
// HALVES WERE FALSE (corrected 2026-09-22). GPTBot is a TRAINING crawler and is deliberately never
// tested (testing it was producing false findings — and since 2026-10-26 no crawler is impersonated at all; that is the whole
// reason the search/training split exists); robots.txt was genuinely removed on 2026-09-16 and only
// came back with this phase, for SITEMAP DISCOVERY, never as evidence of a crawler block. A stale
// comment is a load-bearing bug (CLAUDE.md §4) and this one had already been quoted back as fact.
//
// ⛔ 2026-10-26 (fix/crawl-one-standard): THE FOUR "AS EACH AI SEARCH CRAWLER" PROBES ARE GONE. A firewall refuses a
// request that borrows a known bot's name from an address that is not that bot's (Cloudflare answered our
// "OAI-SearchBot" on drivewelluk.co.uk with a 403 challenge and our own name with the page), so the probes turned our
// refused impostor into "AI can't reach your site". A crawler is now BLOCKED only when robots.txt shuts it out
// (robotsSearchBlocked, stored with blockEvidence 'robots'); a homepage we could not read is fetchFailed = couldn't check.
//
// Auth: operator-only (verify_jwt=false + in-handler admin check), the search-leads pattern. Input:
// { url?, lead_id?, town?, deep? } — lead_id resolves the website + town from the lead; `deep`
// governs the EVIDENCE half only (see DEEP CRAWL below) and defaults to true.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  detectClientRendered, hasH1, hasJsonLd, wordCount, looksChallenged, pageReadable, robotsSearchBlocked, BLOCK_EVIDENCE_ROBOTS,
  extractSitemapLocs, clusterUrls, pageSimilarity, buildVerdict, selectCrawlUrls, crawlPageKind,
  DUP_MIN_CLUSTER, DUP_SIMILARITY, THIN_WORDS, CRAWL_CHECK_VERSION, type CrawlSignals,
} from "../../../src/lib/crawlCheck.ts";
import { extractSiteInfo, SITE_INFO_VERSION, type SiteInfo } from "../../../src/lib/siteInfo.ts";
import {
  buildSiteEvidence, SITE_EVIDENCE_VERSION, MAX_SITEMAP_LOCS,
  type EvidencePage, type SiteEvidence,
} from "../../../src/lib/siteEvidence.ts";
import {
  resolveCrawlMode, STANDARD_CRAWL, cleanRequestSource, toServedUrl, isPageUrl, internalPageLinks,
  orderSitemapChildren, isIntakeCrawlRequest, isCatchUpCrawlRequest, processPage, MAX_PAGE_BYTES,
} from "../../../src/lib/fullCrawl.ts";
import { buildVisibilityChecks, type VisibilityChecks } from "../../../src/lib/visibilityChecks.ts";
import { crawlStartUrl, parseRobots, robotsAllows } from "../../../src/lib/crawlUrl.ts";
import { SITE_CHECK_HEADERS, SITE_CHECK_READ_AS, SITE_CHECK_UA, SITE_HOME_RETRY_TIMEOUT_MS } from "../../../src/lib/siteReadIdentity.ts";
/** ⛔ ONE REQUEST AT A TIME PER SITE (Paul, 2026-10-20): the quick check reads its pages one after another, never in
 *  parallel at one host, and skips any page robots.txt's "User-agent: *" rules disallow (the deep job already does). */
const QUICK_CHECK_CONCURRENCY = 1;
/** The pause before the homepage's one second read (2026-10-26). */
const HOME_RETRY_PAUSE_MS = 2_000;
import { CALL_SCREEN_CRAWL_SOURCE, CALL_SCREEN_CRAWL_WINDOW_MS, callScreenCrawlRefusal, isCallScreenRetry } from "../../../src/lib/callScreenCrawl.ts";
import { leadCrawlWriteDecision, storedCrawlFailed, STORED_CRAWL_STATE_COLUMNS } from "../../../src/lib/crawlWriteRule.ts";
import { activeJobFor, createCrawlJob, jobCounts, kickCrawlWorker } from "../_shared/crawl-job.ts";
import { questionTownForLead } from "../_shared/question-town.ts";
import { paidMode } from "../_shared/protection.ts";
import { listingForCheck } from "../_shared/listing-website.ts";
import { crawlPageCapFor, prospectCrawlReuse, PROSPECT_CRAWL_PAGE_CAP } from "../../../src/lib/prospectCrawl.ts";
import { AUTO_DEEP_MAX_RUNNING, summariseWebsiteCheck } from "../../../src/lib/websiteCheck.ts";
import { siteScoreColumns, siteScoreForRow } from "../../../src/lib/siteScore.ts";
import { siteRiskColumns } from "../../../src/lib/siteRisk.ts";
import { buildSiteRisk, securityHeadersOf } from "../_shared/site-risk-fetch.ts";
import { insightsFromFetchedPages } from "../../../src/lib/salesInsightsInline.ts";
import type { SalesInsights } from "../../../src/lib/salesInsights.ts";
import { buildContentTrust, pageObservations, type ContentTrust } from "../../../src/lib/contentTrust.ts";
import { classifyFetchError, WEBSITE_CHECKS_VERSION, type HomeFetchIssue } from "../../../src/lib/siteAudit.ts";
import { progressLabel, type JobStatus } from "../../../src/lib/crawlJob.ts";
import { CRAWL_FRESH_MS } from "../../../src/lib/crawlCheck.ts";
import { canWorkLead, isClientLead, type AppRole } from "../../../src/lib/roleRules.ts";
import { refusalBody, resolveActor } from "../_shared/access.ts";
import { salesCrawlIdsRefusal } from "../../../src/lib/crawlAccess.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

/* ⛔ NO AI CRAWLER IS IMPERSONATED (2026-10-26, see the header). The search crawlers that matter (OAI-SearchBot,
   ChatGPT-User, Claude-User, PerplexityBot — never the training crawlers GPTBot / ClaudeBot / CCBot) are judged from
   robots.txt only: src/lib/crawlCheck.ts SEARCH_CRAWLER_LABELS + robotsSearchBlocked. */
/* ⛔ THE CRAWL IS BOUNDED THREE WAYS AND ALL THREE ARE LOAD-BEARING — pages, fetches, milliseconds.
   The numbers live in src/lib/fullCrawl.ts as TWO PROFILES (2026-09-23):
     · STANDARD_CRAWL — the budget this function has always had (12 pages, 22 fetches, 35 s, 4
       sitemaps). Every AUTOMATED caller gets it: the audit-finalise crawl across the whole book and
       the report's background populate. Unchanged by the full-crawl work.
     · FULL — every user-initiated Crawl site / Re-crawl site / Crawl check. Operator-only and opt-in
       (`mode: "full"`). It is NOT run in this request: it becomes an EXHAUSTIVE background job
       (_shared/crawl-job.ts, drained by crawl-worker) with no page, request or sitemap cap.
   Every inline fetch past the standard deadline is skipped rather than queued. */
/** ⛔ BYTES READ PER RESPONSE. crawl-check had NO cap at all — a site serving a 40MB HTML file (or a
 *  misconfigured one streaming forever) could take the whole edge runtime down with it. The body is
 *  read incrementally and the stream cancelled at the cap. A truncated page is marked cut (fullCrawl.pageWasCut): what we kept is
 *  true, and nothing is said to be missing from it. */
const MAX_BODY_BYTES = MAX_PAGE_BYTES;

interface Fetched {
  /** The URL we asked for. */
  url: string;
  /** Where we ended up AFTER redirects — the thing the old code threw away, and the reason a site
   *  serving apex-to-www (or one domain to another) was invisible to every domain comparison. */
  finalUrl: string;
  ok: boolean;
  status: number;
  /** The X-Robots-Tag response header verbatim, or null. A noindex can live here and nowhere in the
   *  markup, so a check that only read the meta tag would miss it entirely. */
  xRobotsTag: string | null;
  html: string;
  blocked: boolean;
  responded: boolean;
  /** The network error's message when nothing answered (timeout, TLS, DNS, redirect loop…) — read by
   *  classifyFetchError so a failed crawl says WHY (2026-10-05). */
  error?: string;
  /** Site risk (2026-12-06): how long the page took to arrive, and the basic security headers it sent. */
  ms?: number;
  secHeaders?: Record<string, string>;
}

/** Read a response body up to MAX_BODY_BYTES, then stop. Falls back to res.text() when the body is
 *  not a readable stream (which some runtimes do for empty responses). Never throws. */
async function readCapped(res: Response): Promise<string> {
  if (!res.body) return await res.text().catch(() => "");
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (total < MAX_BODY_BYTES) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) { chunks.push(value); total += value.byteLength; }
    }
  } catch { /* a broken stream yields what we already have */ }
  finally { try { await reader.cancel(); } catch { /* already closed */ } }
  const joined = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) { joined.set(c.subarray(0, Math.max(0, Math.min(c.byteLength, total - at))), at); at += c.byteLength; }
  try { return new TextDecoder("utf-8", { fatal: false }).decode(joined); } catch { return ""; }
}

/** One GET under our own crawler name (SITE_CHECK_HEADERS) with a hard timeout. Never throws. `ok` = we got the page
 *  (pageReadable). `blocked` = the site refused OUR check — a challenge header or body, or 401 / 403 / 429 — which says
 *  nothing about any AI crawler (2026-10-26). `responded` = we got ANY HTTP status. */
async function get(url: string, timeoutMs: number): Promise<Fetched> {
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), timeoutMs);
  const began = Date.now();
  try {
    const res = await fetch(url, {
      headers: { ...SITE_CHECK_HEADERS },
      redirect: "follow",
      signal: controller.signal,
    });
    const html = await readCapped(res).catch(() => "");
    const ms = Date.now() - began;
    const cfMitigated = (res.headers.get("cf-mitigated") || "").toLowerCase() === "challenge";
    const blocked = cfMitigated || looksChallenged(html) || res.status === 401 || res.status === 403 || res.status === 429;
    return {
      url,
      finalUrl: res.url && /^https?:\/\//i.test(res.url) ? res.url : url,
      ok: pageReadable({ status: res.status, cfMitigated, body: html }),
      status: res.status,
      xRobotsTag: res.headers.get("x-robots-tag"),
      html,
      blocked,
      responded: true,
      ms,
      secHeaders: securityHeadersOf(res.headers),
    };
  } catch (e) {
    const err = e as Error;
    return { url, finalUrl: url, ok: false, status: 0, xRobotsTag: null, html: "", blocked: false, responded: false, error: err?.name === "AbortError" ? "timeout" : String(err?.message ?? e).slice(0, 200) };
  } finally {
    clearTimeout(t);
  }
}

/** Run `fn` over `items` at most `limit` at a time, preserving input order in the result. Replaces a
 *  bare Promise.all over the sample set: with the page budget at 12 that was twelve simultaneous
 *  requests at one small host, which is neither polite nor necessary. */
async function mapPool<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, async () => {
    for (;;) {
      const i = next++;
      if (i >= items.length) return;
      out[i] = await fn(items[i]);
    }
  });
  await Promise.all(workers);
  return out;
}

/** `Sitemap:` declarations in a robots.txt body. This is the ONLY thing robots.txt is read for —
 *  never as evidence that a crawler is or is not blocked (a site can "Allow" a crawler there and
 *  still refuse it at the edge; only the actual fetch is evidence, Paul 2026-09-16). */
function sitemapsFromRobots(body: string): string[] {
  const out: string[] = [];
  const re = /^\s*sitemap\s*:\s*(\S+)\s*$/gim;
  let m: RegExpExecArray | null;
  while ((m = re.exec(body || "")) !== null) {
    if (/^https?:\/\//i.test(m[1])) out.push(m[1]);
  }
  return [...new Set(out)];
}

/** The origin of the served address, falling back to the requested one when it will not parse. */
function servedOriginOf(servedUrl: string, fallback: string): string {
  try { return new URL(servedUrl).origin; } catch { return fallback; }
}

function median(nums: number[]): number {
  if (!nums.length) return 0;
  const s = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  const started = Date.now();
  try {
    const service = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    /* Two callers: an OPERATOR (their own admin JWT — the button and the paste-URL box) or an
       INTERNAL job (render-audit-report's background populate, CRON_SECRET + x-internal-job). The
       blank-secret guard means an unset CRON_SECRET can never be matched by a blank header. */
    let userId: string | null = null;
    let role: AppRole | null = null;
    const internal = req.headers.get("x-internal-job") === "1"
      && (req.headers.get("x-cron-secret") || "") === (Deno.env.get("CRON_SECRET") || "\u0000__unset__");
    /* ⛔ THE SHARED ACTOR CHECK (2026-10-04, E-09 / E-15 / M-054). This used getClaims, which verifies
       the token LOCALLY — a signed-out session kept working here until its token expired (≤1 h), and an
       auth outage answered 401 (read by the browser as "signed out"). resolveActor asks the auth
       service (a revoked session is refused), reads the role from user_roles on EVERY call (removing
       the role — Team → Disable — refuses the very next request), and answers 503 on an outage. */
    if (!internal) {
      const who = await resolveActor(req, service);
      if (!who.ok) return json(refusalBody(who), who.status);
      userId = who.actor.id;
      role = who.actor.role;
    }

    const body = await req.json().catch(() => ({}));

    /* ══ SALES: THE FULL CRAWL, ON A LEAD THEY WORK, AND NOTHING ELSE (2026-09-28) ════════════════
       The same engine and the same one-row-per-lead result the admin's button writes; no second
       crawler. A salesperson may only name a lead_id they can work (assigned to them, not a client —
       canWorkLead, the rule every sales function uses). The site is ALWAYS the lead's own website: a
       sales call cannot pass `url` or `audit_id`, so it can never crawl an arbitrary address or read
       another lead's audit. The row is filed under the lead's owner (the book), exactly as an admin
       crawl is; who pressed it goes on the lead's history. Status reads are limited the same way. */
    let salesLead: { id: string; user_id: string } | null = null;
    if (role === "sales") {
      const leadIdIn = typeof body?.lead_id === "string" ? body.lead_id : "";
      const jobIdIn = typeof body?.job_id === "string" ? body.job_id : "";
      let targetLead = leadIdIn;
      if (!targetLead && body?.action === "status" && jobIdIn) {
        const { data: j } = await service.from("crawl_jobs").select("lead_id").eq("id", jobIdIn).maybeSingle();
        targetLead = (j?.lead_id as string | undefined) ?? "";
      }
      if (!targetLead) return json({ ok: false, error: "lead_required", detail: "Crawl a lead from its workspace." }, 403);
      const { data: wl } = await service.from("outreach_leads")
        .select("id, user_id, assigned_to_user_id, amount_paid, status").eq("id", targetLead).maybeSingle();
      if (!wl || isClientLead(wl) || !canWorkLead({ id: userId!, role }, wl)) return json({ ok: false, error: "not_your_lead" }, 403);
      if (body?.url || body?.audit_id) return json({ ok: false, error: "lead_website_only", detail: "Sales crawls the lead's own website." }, 403);
      /* ⛔ THE IDS MUST BELONG TO THAT SAME LEAD (2026-10-04, M-006 / E-06). The lead check above proved
         the rep works lead X, and then the status read preferred `job_id` — any job, so another lead's
         crawl result could be read — and a `run_id` merged the rep's crawl into ANY audit run's
         results, a paying client's baseline report included. Now: a run id is refused outright for a
         salesperson (only the audit pipeline, an internal caller, files a crawl into a run), and a job
         id is accepted only when that job's lead IS the lead just checked. Pure rule:
         src/lib/crawlAccess.ts (scripts/crawl-check-access.test.ts). */
      let jobLeadId: string | null = null;
      if (jobIdIn) {
        const { data: jr, error: jrErr } = await service.from("crawl_jobs").select("lead_id").eq("id", jobIdIn).maybeSingle();
        if (jrErr) return json({ ok: false, error: "lookup_failed" }, 503);
        jobLeadId = (jr?.lead_id as string | null | undefined) ?? null;
      }
      const idsRefusal = salesCrawlIdsRefusal({ leadId: wl.id as string, jobId: jobIdIn || null, jobLeadId, runId: body?.run_id ?? null });
      if (idsRefusal) return json({ ok: false, error: idsRefusal }, 403);
      salesLead = { id: wl.id as string, user_id: wl.user_id as string };
    }

    /* ══ PROGRESS OF AN EXHAUSTIVE CRAWL — read only, operators only ════════════════════════════
       By job id, or the newest job for a lead. Counts come straight from the frontier table. */
    if (body?.action === "status") {
      if (internal || !userId) return json({ ok: false, error: "Not authorised" }, 403);
      let q = service.from("crawl_jobs").select("id,lead_id,status,started_at,updated_at,completed_at,start_url,served_url,error,ticks,requested_from");
      if (typeof body.job_id === "string" && body.job_id) q = q.eq("id", body.job_id);
      else if (typeof body.lead_id === "string" && body.lead_id) q = q.eq("lead_id", body.lead_id).order("started_at", { ascending: false }).limit(1);
      else return json({ ok: false, error: "job_id or lead_id required" }, 400);
      const { data: jobRow, error: jobErr } = await q.maybeSingle();
      if (jobErr) return json({ ok: false, error: jobErr.message }, 500);
      if (!jobRow) return json({ ok: true, job: null });
      const counts = await jobCounts(service, jobRow.id);
      let result: unknown = null, full: unknown = null;
      if (jobRow.status !== "running" && body.include_result === true) {
        const { data: r } = await service.from("crawl_jobs").select("result, full:summary->full").eq("id", jobRow.id).maybeSingle();
        result = r?.result ?? null; full = r?.full ?? null;
      }
      return json({ ok: true, job: { ...jobRow, counts, label: progressLabel(jobRow.status as JobStatus, counts) }, result, full });
    }
    /* ══ THE CALL SCREEN'S ONE-TIME START (2026-10-19, src/lib/callScreenCrawl.ts) ══════════════════════════
       A signed-in person's call screen opened on a lead with an AI result and no website check: start the QUICK
       check once (the deep check queues behind it, below). Refused quietly (200, `skipped`) unless the check is
       genuinely missing, no crawl runs, nobody started one for this lead in the last few minutes, and this person
       is under the per-person limit. The lead check above already proved a salesperson works this lead. */
    const callScreen = !internal && body?.requested_from === CALL_SCREEN_CRAWL_SOURCE;
    if (callScreen) {
      const csLead = typeof body?.lead_id === "string" ? body.lead_id : null;
      if (body?.url || body?.audit_id || body?.run_id || body?.mode === "full") return json({ ok: false, error: "lead_website_only" }, 400);
      const since = new Date(Date.now() - CALL_SCREEN_CRAWL_WINDOW_MS).toISOString();
      const [leadQ, auditQ, rowQ, lastQ, mineQ, retryQ] = csLead ? await Promise.all([
        service.from("outreach_leads").select("website").eq("id", csLead).maybeSingle(),
        service.from("ai_audits").select("id, ai_audit_runs!inner(status)").eq("lead_id", csLead).in("ai_audit_runs.status", ["complete", "capped"]).limit(1),
        service.from("lead_crawl_checks").select("lead_id, fetch_failed:result->signals->fetchFailed").eq("lead_id", csLead).limit(1),
        service.from("lead_activity").select("created_at").eq("lead_id", csLead).eq("kind", "crawl_run").eq("data->>source", CALL_SCREEN_CRAWL_SOURCE).order("created_at", { ascending: false }).limit(1),
        service.from("lead_activity").select("id", { count: "exact", head: true }).eq("actor_user_id", userId).eq("kind", "crawl_run").eq("data->>source", CALL_SCREEN_CRAWL_SOURCE).gte("created_at", since),
        service.from("lead_activity").select("id", { count: "exact", head: true }).eq("lead_id", csLead).eq("kind", "crawl_run").eq("data->>source", CALL_SCREEN_CRAWL_SOURCE).eq("data->>retry", "true"),
      ]) : [null, null, null, null, null, null];
      if (csLead && [leadQ, auditQ, rowQ, lastQ, mineQ, retryQ].some((q) => q?.error)) return json({ ok: false, error: "lookup_failed" }, 503);
      const csRow = ((rowQ?.data as Array<{ fetch_failed?: unknown }> | null) ?? [])[0] ?? null;
      const csWebsite = (leadQ?.data as { website?: string | null } | null)?.website ?? null;
      const refusal = callScreenCrawlRefusal({
        leadId: csLead, website: csWebsite,
        hasCompletedAudit: ((auditQ?.data as unknown[] | null) ?? []).length > 0,
        hasCrawlRow: !!csRow,
        crawlRowFailed: csRow?.fetch_failed === true,
        retriedBefore: (retryQ?.count ?? 0) > 0,
        jobRunning: csLead && csWebsite ? !!(await activeJobFor(service, csLead, crawlStartUrl(csWebsite))) : false,
        lastStartMs: (() => { const t = (lastQ?.data as Array<{ created_at: string }> | null)?.[0]?.created_at; return t ? Date.parse(t) : null; })(),
        startsByPersonInWindow: mineQ?.count ?? 0,
        nowMs: Date.now(),
      });
      if (refusal) return json({ ok: true, skipped: refusal });
      /* Recorded BEFORE the crawl, so a second screen opening this lead now is refused (one at a time per lead). */
      const { error: actErr } = await service.from("lead_activity").insert({
        lead_id: csLead, actor_user_id: userId, kind: "crawl_run", data: { source: CALL_SCREEN_CRAWL_SOURCE, url: crawlStartUrl(String(csWebsite)), ...(isCallScreenRetry({ hasCrawlRow: !!csRow, crawlRowFailed: csRow?.fetch_failed === true }) ? { retry: true } : {}) },
      });
      if (actErr) return json({ ok: false, error: "could_not_record_start" }, 503);
    }

    /* The crawl row is filed under the book: an admin's own id (as always), or the LEAD'S owner for a
       salesperson — never the rep's id, which owns no rows. */
    const rowOwnerId: string | null = salesLead ? salesLead.user_id : userId;
    let rawUrl: string = (body?.url ?? "").toString().trim();
    let town: string = (body?.town ?? "").toString().trim();
    const leadId: string | null = body?.lead_id ?? null;
    const auditId: string | null = typeof body?.audit_id === "string" ? body.audit_id.trim() : null;
    const runId: string | null = typeof body?.run_id === "string" ? body.run_id.trim() : null;
    /* ⛔ THE DEEP-CRAWL FLAG, AND IT DEFAULTS TO TRUE ON PURPOSE (2026-09-22).
       It governs the EVIDENCE half only — the cheap crawl (fault signals + site info) runs for every
       caller either way, because that is what Paul reads before a conversation and it costs nothing.
       The caller that says `deep: false` is process-ai-audit-queue, for a HOOK audit that did not
       find a visibility gap: a lead named in every question has no missed search to argue from, so
       paying the extra fetches for sales evidence is waste. (Since 2026-10-04 that lead keeps its
       status — no audit sets "Not interested"; the rep decides.)
       🔴 DEFAULTING TO TRUE IS THE FAIL-SAFE DIRECTION AND IT IS THE POINT. An absent flag means
       "an ordinary audit" — a paid baseline, a remeasure, a free check, the operator's own button —
       and every one of those keeps the behaviour it has always had. If this defaulted to false, a
       caller that forgot to pass it, or a shape change upstream, would silently switch the evidence
       off for the whole book and nothing would say so for a month (CLAUDE.md §4: an absent value
       must never fall through as a real one, and on a spending path absent means "do not" — but this
       is not a spending path, it is a fetch path, and the absent case here is the ordinary one). */
    const deep: boolean = body?.deep !== false;
    /* ⛔ THE PROFILE. FULL only when an OPERATOR asks for exactly `mode: "full"` (every manual Crawl
       site / Re-crawl site button does); every internal caller, and every absent or unknown value,
       is STANDARD — the budget this function always had. See src/lib/fullCrawl.ts. */
    /* ⛔ …EXCEPT THE PAID CLIENT AUTO-INTAKE (2026-10-06, isIntakeCrawlRequest): an internal call naming only a
       lead, requested_from client_intake, gets the exhaustive job — and is refused below unless that lead is a
       paid client. It is the one internal door to a full crawl; nothing else internal changes. */
    const intakeCrawl = isIntakeCrawlRequest(internal, body);
    const catchUpCrawl = isCatchUpCrawlRequest(internal, body);
    let mode = intakeCrawl || catchUpCrawl ? "full" as const : resolveCrawlMode(body?.mode, !internal);
    /* The INLINE crawl below is always the standard profile. A FULL request never runs inline: it
       becomes a background job (see the branch after the homepage probes). */
    const profile = STANDARD_CRAWL;
    const requestedFrom = mode === "full" ? cleanRequestSource(body?.requested_from) : null;

    // lead_id → the lead's website + town: the town its audit question asked (2026-10-20, _shared/question-town.ts),
    // then search_location, then address.
    if (leadId && !rawUrl) {
      const { data: lead } = await service
        .from("outreach_leads").select("website, search_location, address").eq("id", leadId).maybeSingle();
      rawUrl = (lead?.website ?? "").toString().trim();
      if (!town) town = ((await questionTownForLead(service, leadId)) ?? lead?.search_location ?? lead?.address ?? "").toString().trim();
    }
    // Standalone/manual audits have no lead row; use the audit snapshot directly.
    if (auditId && !rawUrl) {
      const { data: audit } = await service
        .from("ai_audits").select("website, location_text").eq("id", auditId).maybeSingle();
      rawUrl = (audit?.website ?? "").toString().trim();
      if (!town) town = (audit?.location_text ?? "").toString().trim();
    }
    if (!rawUrl) return json({ ok: false, error: "No website on this lead — nothing to check." }, 400);

    // Normalise to an origin we can build paths against.
    let origin = "";
    let homeUrl = "";
    try {
      const u = new URL(/^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`);
      origin = u.origin;
      /* The site's own homepage, never the deep page a listing linked to (crawlUrl.crawlStartUrl, 2026-10-19). */
      homeUrl = crawlStartUrl(u.href);
    } catch {
      return json({ ok: false, error: `That doesn't look like a website: ${rawUrl}` }, 400);
    }

    /* ══ THE PROSPECT CRAWL: PAGE LIMIT + REUSE (2026-10-05, src/lib/prospectCrawl.ts) ════════════
       A user-pressed crawl of a PROSPECT reads at most PROSPECT_CRAWL_PAGE_CAP pages and records the
       rest as found-but-not-read; a paying client's (or a Paid Clients / Website Build) crawl stays
       exhaustive. A prospect's saved full crawl younger than PROSPECT_CRAWL_REUSE_MS is REUSED — the
       press opens it ("saved"), and the site is not crawled again — unless `force` is sent by an
       admin, or by a rep once the saved crawl is a day old. A running job always wins (the press
       watches it). Nothing here spends AI or audit allowance. */
    let pageCap: number | null = null;
    /* The intake's job is filed under the lead's owner (the book), as an operator's own crawl is. */
    let intakeOwnerId: string | null = null;
    if (mode === "full") {
      let isClient = false;
      if (leadId && !salesLead) {
        const { data: lr } = await service.from("outreach_leads").select("id, user_id, assigned_to_user_id, amount_paid, status").eq("id", leadId).maybeSingle();
        isClient = !!lr && isClientLead(lr);
        intakeOwnerId = (lr?.user_id as string | undefined) ?? null;
      }
      if (intakeCrawl && !isClient) return json({ ok: false, error: "not_a_client", detail: "The intake crawl is for paid clients only." }, 403);
      /* The catch-up crawl: prospects only, and only while nothing is paused. */
      if (catchUpCrawl && isClient) return json({ ok: false, error: "client_lead", detail: "The catch-up crawl is for prospects only." }, 403);
      if (catchUpCrawl && (await paidMode(service)) !== "running") return json({ ok: false, error: "paused", detail: "Prospecting is paused or all-stop is on." }, 423);
      pageCap = crawlPageCapFor({ isClient, requestedFrom });
      if (leadId && pageCap !== null) {
        const running = await activeJobFor(service, leadId, homeUrl);
        if (!running) {
          const { data: saved } = await service.from("lead_crawl_checks")
            .select("url, created_at, mode, job_id, full_evidence:full_evidence->version, completeness:full_evidence->completeness, fetch_failed:result->signals->fetchFailed")
            .eq("lead_id", leadId).maybeSingle();
          const savedRow = saved ? {
            url: saved.url, created_at: saved.created_at, mode: saved.mode, job_id: saved.job_id,
            full_evidence: saved.full_evidence != null ? { version: Number(saved.full_evidence), completeness: saved.completeness ?? null } : null,
            result: { signals: { fetchFailed: saved.fetch_failed === true } },
          } : null;
          const reuse = prospectCrawlReuse(savedRow, { nowMs: Date.now(), websiteUrl: homeUrl, force: body?.force === true || catchUpCrawl, role: catchUpCrawl ? "admin" : role });
          if (reuse.reuse) {
            return json({ ok: true, mode: "full", cached: true, job_id: reuse.jobId, crawled_at: reuse.crawledAt, age_ms: reuse.ageMs, status: "complete", url: homeUrl });
          }
        }
      }
    }

    /* THE BUDGET. Every fetch in this handler goes through `budgeted`, so the ceilings hold however
       the branches below are reordered later. A refused fetch returns the same never-throws shape a
       failed one does, so nothing downstream needs a second code path for "we ran out". */
    let fetchesUsed = 0;
    let hitFetchBudget = false, hitDeadline = false;
    const outOfBudget = () => {
      if (fetchesUsed >= profile.fetchBudget) { hitFetchBudget = true; return true; }
      if ((Date.now() - started) >= profile.deadlineMs) { hitDeadline = true; return true; }
      return false;
    };
    const budgeted = async (url: string, samplePage = false, timeoutMs = profile.fetchTimeoutMs): Promise<Fetched> => {
      if (outOfBudget()) return { url, finalUrl: url, ok: false, status: 0, xRobotsTag: null, html: "", blocked: false, responded: false };
      fetchesUsed++;
      const r = await get(url, timeoutMs);
      /* FULL mode keeps only the lean SAMPLE page (scripts/styles/SVG stripped, JSON-LD kept): 60 raw
         Wix pages would be ~40 MB held at once. The homepage probes stay raw in both modes, because
         the client-rendered check reads the scripts. STANDARD keeps every byte exactly as before. */
      void samplePage;
      return r;
    };

    /* THE HOMEPAGE, READ ONCE under our own name — and once more after a pause when the first read did not give us the
       page (a slow host, a one-off 5xx or 429). ⛔ What it says about AI crawlers: nothing. Whether one is shut out is
       robots.txt's answer (searchBlocked, below); a homepage we could not read is "couldn't check" (fetchFailed). */
    let homeRead = await budgeted(homeUrl);
    if (!homeRead.ok) {
      await new Promise((r) => setTimeout(r, HOME_RETRY_PAUSE_MS));
      /* A homepage that timed out gets a longer second wait (2026-11-15, eongraphics.co.uk: 7–9 s pages, "couldn't check" twice
         at 10 s). Every other page keeps the one timeout. */
      const again = await budgeted(homeUrl, false, homeRead.error === "timeout" || !homeRead.responded ? SITE_HOME_RETRY_TIMEOUT_MS : profile.fetchTimeoutMs);
      if (again.ok || again.responded || !homeRead.responded) homeRead = again;
    }
    const home = homeRead.ok && homeRead.html.trim().length > 0 ? homeRead : null;
    const respondedAny = homeRead.responded;
    /* SITE RISK (2026-12-06, src/lib/siteRisk.ts): judged off the homepage read we already made — no extra request to the site
       (bar one plain-http try when https would not connect). Never fails the crawl. */
    const siteRisk = leadId ? await buildSiteRisk(homeUrl, { url: homeRead.url, finalUrl: homeRead.finalUrl, responded: homeRead.responded, status: homeRead.status, blocked: homeRead.blocked, error: homeRead.error, html: homeRead.html, ms: homeRead.ms ?? null, secHeaders: homeRead.secHeaders ?? {} }) : null;
    const readableUa = SITE_CHECK_UA;
    const readableAs = home ? SITE_CHECK_READ_AS : null;
    /* Filled from robots.txt once it is read (the inline check below; a deep job reads its own in createCrawlJob). */
    let searchBlocked: string[] = [];

    /* ══ THE EXHAUSTIVE MANUAL CRAWL (2026-09-23) ════════════════════════════════════════════════
       A user-triggered crawl is not run in this request any more: it becomes a crawl_jobs row whose
       frontier crawl-worker drains until it is EMPTY — no page cap, no request cap, no sitemap cap —
       and survives this request, the operator's browser and any single worker dying. The probes
       above (which crawler can read the page, client-rendered or not) are the job's homepage facts.
       When no search crawler could read the homepage there is no site to crawl, and the ordinary
       inline check below records that honestly (as a standard row). */
    if (mode === "full" && home && home.html) {
      const job = await createCrawlJob(service, {
        leadId, userId: intakeCrawl || catchUpCrawl ? intakeOwnerId : rowOwnerId, requestedFrom, pageCap,
        probe: {
          homeUrl, servedUrl: home.finalUrl || homeUrl, town: town || null, readableUa,
          readableAs, searchBlocked, respondedAny,
          clientRendered: detectClientRendered(home.html), missingH1: !hasH1(home.html), noJsonLd: !hasJsonLd(home.html),
          homeWords: wordCount(home.html), homeStatus: home.status, homeXRobots: home.xRobotsTag, homeHtml: home.html, siteRisk,
        },
      });
      await kickCrawlWorker("start");
      /* Who started it goes on the lead's history (best-effort; never fails the crawl). A second press
         while a job runs returns the running job and logs nothing. */
      if (leadId && (userId || intakeCrawl || catchUpCrawl) && !job.reused) {
        const { error: actErr } = await service.from("lead_activity").insert({
          lead_id: leadId, actor_user_id: userId, kind: "crawl_run",
          data: { job_id: job.jobId, url: homeUrl, ...(intakeCrawl ? { source: "system", started_by: "client_intake" } : catchUpCrawl ? { source: "system", started_by: "catch_up" } : {}) },
        });
        if (actErr) console.warn(`[crawl-check] crawl_run activity not recorded: ${actErr.message}`);
      }
      return json({ ok: true, mode: "full", job_id: job.jobId, reused: job.reused, status: "running", url: homeUrl, served_url: home.finalUrl || homeUrl, page_cap: pageCap });
    }
    if (mode === "full") mode = "standard";

    // Content signals ONLY when a search crawler actually got the page — never diagnose "client-
    // rendered" / "thin" off a block page. Sitemap + samples fetched as the readable crawler.
    let duplicates: CrawlSignals["duplicates"] = null;
    let thinPages = 0;
    let cr: CrawlSignals["clientRendered"] = null;
    let sampleCount = 0;
    let discoveryFetches = 0;
    /* THE SALES INSIGHTS (2026-10-07): services, name, phone, town, linking and proof, read off the SAME pages
       fetched below — no extra request (src/lib/salesInsightsInline.ts). Best-effort: it never fails the crawl. */
    let insights: SalesInsights | null = null;
    let contentTrust: ContentTrust | null = null;
    let visibility: VisibilityChecks | null = null;
    const checkedPages: Array<{ url: string; kind: ReturnType<typeof crawlPageKind>; words: number; hasH1: boolean; readable: boolean }> = [];
    const thinPageUrls: string[] = [];
    /* Carried out of the block below so the SITE-INFO extraction (services from titles, towns from
       the cluster) can read the same sampled pages and cluster the fault analysis already fetched —
       one crawl, both sections, no extra fetches. */
    let clusterUrlsForInfo: string[] = [];
    const samplePagesForInfo: Array<{ url: string; html: string }> = [];
    /* ⛔ THE RAW SITEMAP URLS, KEPT BEFORE THE SAME-ORIGIN FILTER. The line below used to drop every
       off-origin <loc> on its way to picking pages to sample — and the dropped ones ARE the finding.
       That is precisely how a sitemap listing mclocksmiths.co.uk on a site served from
       mc-locksmiths.com passed through this function in silence. The filtered pool still decides what
       we FETCH; this list decides what we can SAY. */
    const rawSitemapLocs: string[] = [];
    const sitemapDocsRead: string[] = [];
    /* Every response the crawl made, with its final URL, status, X-Robots-Tag and body — the input to
       the evidence analyser. Kept for the homepage too, because a noindexed homepage is the single
       most important instance of that finding. */
    const evidencePages: EvidencePage[] = [];
    /* FULL-mode carriers, filled inside the block below. servedUrl starts as the requested address
       and becomes the homepage's final URL once it has been read. */
    let servedUrl = homeUrl;
    let robotsBody: string | null = null;
    let discoveredAll: string[] = [];
    let pagesQueuedCount = 0;
    const fullPages: Array<{ url: string; finalUrl: string; status: number; xRobotsTag: string | null; html: string }> = [];
    if (home && home.html) {
      cr = detectClientRendered(home.html);
      const homeWords = wordCount(home.html);
      checkedPages.push({ url: home.url, kind: 'other', words: homeWords, hasH1: hasH1(home.html), readable: true });
      evidencePages.push({
        requestedUrl: home.url, finalUrl: home.finalUrl, status: home.status,
        xRobotsTag: home.xRobotsTag, html: home.html, isHome: true,
      });

      /* ⛔ THE SERVED ADDRESS, NOT THE ONE WE WERE HANDED (2026-09-23). Every same-site decision
         below is made against where the homepage ENDED UP after redirects, with a leading `www.`
         ignored. The old code compared against the requested origin, so a site redirecting apex →
         www (BS4 Electrical: every Wix site) had every sitemap URL and every link discarded as
         "another site" and the crawl read the homepage alone — in BOTH profiles. */
      servedUrl = home.finalUrl || homeUrl;
      const servedOrigin = (() => { try { return new URL(servedUrl).origin; } catch { return origin; } })();

      /* SITEMAP DISCOVERY — robots.txt first, then the conventional path, then index children.
         ⚠️ robots.txt is fetched for its `Sitemap:` lines (and, in FULL mode, recorded as evidence of
         what it says) — NEVER as evidence of a crawler block. Bounded by the profile's
         sitemapFetches so an index of forty children cannot turn into forty requests; a site's own
         PAGES sitemap is read before its generated collections (orderSitemapChildren). */
      const robots = await budgeted(`${servedOrigin}/robots.txt`);
      discoveryFetches++;
      robotsBody = robots.ok && robots.html && !/<html/i.test(robots.html.slice(0, 400)) ? robots.html : null;
      searchBlocked = robotsSearchBlocked(robotsBody);
      const declared = robotsBody ? sitemapsFromRobots(robotsBody) : [];
      const queue: string[] = [...declared.slice(0, profile.sitemapFetches), `${servedOrigin}/sitemap.xml`];
      const tried = new Set<string>();
      let pool: string[] = [];
      let sitemapFetches = 0;
      while (queue.length && sitemapFetches < profile.sitemapFetches && !outOfBudget()) {
        const next = queue.shift()!;
        const nextKey = toServedUrl(next, servedUrl) ?? next;
        if (tried.has(nextKey)) continue;
        tried.add(nextKey);
        const doc = await budgeted(next);
        discoveryFetches++;
        sitemapFetches++;
        if (!doc.ok || !doc.html) continue;
        sitemapDocsRead.push(doc.finalUrl || next);
        const parsed = extractSitemapLocs(doc.html);
        if (parsed.isIndex) {
          /* An INDEX's locs are sitemap files, not pages — they are never page evidence. */
          for (const child of orderSitemapChildren(parsed.locs).slice(0, profile.sitemapFetches)) queue.push(child);
          continue;
        }
        for (const loc of parsed.locs) {
          if (rawSitemapLocs.length >= MAX_SITEMAP_LOCS) break;
          rawSitemapLocs.push(loc);
        }
        pool = pool.concat(parsed.locs);
      }
      const homeLinks = internalPageLinks(home.html, servedUrl, servedUrl);
      /* The pool: sitemap pages and the homepage's own links, rewritten onto the served origin,
         same site only, pages only. Standard mode used the links only when there was no sitemap;
         that is kept for standard so its sampling does not change beyond the served-origin fix. */
      const sitemapPages = pool.map((u) => toServedUrl(u, servedUrl)).filter((u): u is string => !!u && isPageUrl(u));
      pool = [...new Set(!sitemapPages.length ? [...sitemapPages, ...homeLinks] : sitemapPages)];
      const biggest = clusterUrls(pool, town)[0];
      if (biggest) clusterUrlsForInfo = biggest.urls;

      // One bounded page set: service, location, about and contact pages first, then the rest, capped at
      // the standard profile's page limit.
      let sampleFetched: Fetched[] = [];
      {
        const rules = robotsBody ? parseRobots(robotsBody) : null;
        const allowed = (u: string) => { try { const x = new URL(u); return robotsAllows(rules, x.pathname + x.search); } catch { return false; } };
        const sampleUrls = selectCrawlUrls([...(biggest?.urls ?? []), ...pool].filter(allowed), servedUrl, profile.maxPages);
        sampleFetched = await mapPool(sampleUrls, QUICK_CHECK_CONCURRENCY, (u) => budgeted(u));
        discoveredAll = pool;
        pagesQueuedCount = sampleUrls.length;
      }
      sampleCount = sampleFetched.length;
      for (const r of sampleFetched) {
        const words = r.ok && r.html ? wordCount(r.html) : 0;
        checkedPages.push({ url: r.url, kind: crawlPageKind(r.url), words, hasH1: r.ok && r.html ? hasH1(r.html) : false, readable: r.ok && !!r.html });
        /* Only a service or area page can be "thin" — a short contact / about / legal page is normal (2026-10-07). */
        if (r.ok && r.html && words < THIN_WORDS && ["service", "location"].includes(crawlPageKind(r.url))) thinPageUrls.push(r.url);
      }
      for (const r of sampleFetched) if (r.ok && r.html) samplePagesForInfo.push({ url: r.url, html: r.html });
      for (const r of sampleFetched) fullPages.push({ url: r.url, finalUrl: r.finalUrl, status: r.responded ? r.status : 0, xRobotsTag: r.xRobotsTag, html: r.ok ? r.html : "" });
      /* ⛔ ONLY PAGES THAT ACTUALLY ANSWERED become evidence. A page we never reached has no markup,
         no header and no status worth reading, and feeding it in would let "we didn't fetch it" turn
         into a finding about it — the absent-value trap, on the surface where a false finding gets
         read aloud to a prospect. */
      for (const r of sampleFetched) {
        if (!r.responded) continue;
        evidencePages.push({
          requestedUrl: r.url, finalUrl: r.finalUrl, status: r.status,
          xRobotsTag: r.xRobotsTag, html: r.ok ? r.html : "",
        });
      }
      const readableSamples = sampleFetched.filter((r) => r.ok && r.html);
      if (biggest && biggest.urls.length >= DUP_MIN_CLUSTER && readableSamples.length >= 2) {
        const clusterSamples = readableSamples.filter((r) => biggest.urls.includes(r.url));
        if (clusterSamples.length >= 2) {
          const sims: number[] = [];
          for (let i = 0; i < clusterSamples.length; i++)
            for (let j = i + 1; j < clusterSamples.length; j++)
              sims.push(pageSimilarity(clusterSamples[i].html, clusterSamples[j].html, town));
          const med = median(sims);
          if (med >= DUP_SIMILARITY) {
            duplicates = { clusterSize: biggest.urls.length, sampleSize: clusterSamples.length, similarityPct: Math.round(med * 100) };
          }
        }
      }
      thinPages = readableSamples.filter((r) => wordCount(r.html) < THIN_WORDS && ["service", "location"].includes(crawlPageKind(r.url))).length;
      if (!cr.flagged && homeWords < THIN_WORDS) { thinPages++; thinPageUrls.unshift(home.url); }
      let leadRow: Record<string, unknown> | null = null;
      /* The question's town (set above), never an address that fell through as the town. */
      const insightTown = town && town.split(/\s+/).length <= 4 && !/\d/.test(town) ? town : null;
      try {
        leadRow = leadId
          ? (await service.from("outreach_leads").select("business_name, derived_town, category, search_keyword, services_included, place_id").eq("id", leadId).maybeSingle()).data as Record<string, unknown> | null
          : null;
        insights = insightsFromFetchedPages({
          servedUrl,
          home: { url: home.url, finalUrl: home.finalUrl, status: home.status, xRobotsTag: home.xRobotsTag, html: home.html },
          samples: readableSamples.map((r) => ({ url: r.url, finalUrl: r.finalUrl, status: r.status, xRobotsTag: r.xRobotsTag, html: r.html })),
          knownUrls: pool,
          lead: {
            name: (leadRow?.business_name as string | null) ?? null,
            town: (insightTown || (leadRow?.derived_town as string | null) || null),
            trade: ((leadRow?.category as string | null) || (leadRow?.search_keyword as string | null)) ?? null,
            services: Array.isArray(leadRow?.services_included) ? (leadRow!.services_included as unknown[]).filter((x): x is string => typeof x === "string") : [],
          },
        });
      } catch (e) {
        console.error(`[crawl-check] sales insights failed for ${homeUrl}:`, (e as Error).message);
      }
      /* THE CONTENT & TRUST CHECKS (2026-10-11, src/lib/contentTrust.ts): headings, accreditations, proof,
         placeholders, areas, conflicting facts, markup vs page, images, links, dates — read off the SAME pages,
         no extra request. Its own key and version; never touches `signals`. Best-effort: never fails the crawl. */
      try {
        const obs = [home, ...readableSamples].map((r) => pageObservations(r.html, r.finalUrl || r.url, servedUrl, r.status || 200));
        const listing = await listingForCheck(service, (leadRow?.place_id as string | null) ?? null, servedUrl);
        contentTrust = buildContentTrust({
          listing,
          pages: obs, servedUrl,
          knownUrls: [...new Set([...pool, ...rawSitemapLocs.map((u) => toServedUrl(u, servedUrl)).filter((u): u is string => !!u)])],
          robotsTxt: robotsBody, sitemapsRead: sitemapDocsRead.length,
          brokenPages: sampleFetched.filter((r) => r.responded && r.status >= 400).map((r) => ({ url: r.url, status: r.status })),
          sitemapOnly: null,
          lead: {
            name: (leadRow?.business_name as string | null) ?? null,
            town: (insightTown || (leadRow?.derived_town as string | null) || null),
            trade: ((leadRow?.category as string | null) || (leadRow?.search_keyword as string | null)) ?? null,
          },
          partial: true,
        });
      } catch (e) {
        console.error(`[crawl-check] content checks failed for ${homeUrl}:`, (e as Error).message);
      }
      /* THE AI-VISIBILITY PAGE CHECKS (2026-10-19, src/lib/visibilityChecks.ts): markup, FAQs, address, the name, copied
         pages, key-page basics, link code shown as text — read off the SAME pages, no extra request. Best-effort. */
      try {
        const evPages = [home, ...readableSamples].map((r, i) => processPage({ url: r.url, finalUrl: r.finalUrl || r.url, status: r.status || 200, xRobotsTag: r.xRobotsTag ?? null, html: r.html, isHome: i === 0 }, servedUrl));
        visibility = buildVisibilityChecks({ servedUrl, pages: evPages.map((p) => ({ url: p.d.finalUrl, d: p.d, b: p.b, t: p.t, footer: p.footer ?? null, nav: p.nav ?? null })), partial: true });
      } catch (e) {
        console.error(`[crawl-check] visibility checks failed for ${homeUrl}:`, (e as Error).message);
      }
    }

    const signals: CrawlSignals = {
      homeUrl,
      fetchFailed: !home,                                // the homepage was not read → couldn't check, nothing said about the site
      searchBlocked,
      blockEvidence: BLOCK_EVIDENCE_ROBOTS,
      readableAs,
      clientRendered: cr,
      missingH1: home?.html ? !hasH1(home.html) : false,
      noJsonLd: home?.html ? !hasJsonLd(home.html) : false,
      duplicates,
      thinPages,
      pagesChecked: checkedPages.length,
      checkedPages,
      thinPageUrls,
    };

    const verdict = buildVerdict(signals);
    const fetches = fetchesUsed;

    /* ── THE DEEP SALES CRAWL, PHASE 1 (2026-09-22) ───────────────────────────────────────────────
       Four findings, all read out of bytes the fetches above already hold: a sitemap listing a
       different web address, a page naming a different site as the main version of itself, business
       markup giving a different address, and a main page asking not to be listed. No extra request
       is made here — the evidence half costs the robots.txt fetch and the extra sitemap children,
       and nothing else.
       ⛔ SEPARATE KEY, SEPARATE VERSION, SEPARATE EVERYTHING. `evidence` never touches `signals`, so
       the report's fault section, the audit_followup_fault gate and every stored row keep behaving
       exactly as they did. Best-effort: an analyser that trips must not fail the crawl the operator
       asked for. */
    let evidence: SiteEvidence | null = null;
    if (deep && evidencePages.length) {
      try {
        evidence = buildSiteEvidence({
          /* The SERVED address is the homepage's FINAL url — after redirects — never the value we
             were handed. A lead row holding the old domain would otherwise make every page on the
             new one look off-domain, which is the finding inverted. */
          servedUrl: evidencePages[0]?.finalUrl || homeUrl,
          pages: evidencePages,
          sitemapLocs: rawSitemapLocs,
          sitemapUrls: sitemapDocsRead,
        });
      } catch (e) {
        console.error(`[crawl-check] evidence build failed for ${homeUrl}:`, (e as Error).message);
      }
    }

    /* SITE INFO — everything else useful in the SAME HTML, for the operator to read before a
       conversation (Paul, 2026-09-17). Extracted from the pages already fetched — no extra requests.
       ⛔ SEPARATE from `signals`: the faults gate audit_followup_fault, this never does. Only what was
       actually found; a missing field is null. When the site couldn't be read at all there is nothing
       to extract, so an empty block is stored (and the popup shows every field missing). */
    let siteInfo: SiteInfo | null = null;
    try {
      siteInfo = home?.html
        ? extractSiteInfo(home.html, { origin: servedOriginOf(servedUrl, origin), samplePages: samplePagesForInfo, clusterUrls: clusterUrlsForInfo })
        : extractSiteInfo("", { origin });
    } catch (e) {
      console.error(`[crawl-check] site-info extraction failed for ${homeUrl}:`, (e as Error).message);
    }

    const checkedAt = new Date().toISOString();

    /* Full evidence is written by the crawl job's finalize step, never by this inline check. */
    const full = null;
    const fullWarnings: string[] = [];

    /* ⚠️ `evidence` / `evidenceVersion` are OMITTED ENTIRELY when nothing was built, rather than
       written as null. A row with no key is the same shape every pre-Phase-1 row already has. */
    /* WHY THE HOMEPAGE COULD NOT BE READ (2026-10-05): a failed crawl says what happened — timeout,
       certificate, DNS, redirect loop, refused, blocked, an error status — instead of a bare failure.
       Present only when the homepage was not read; absent otherwise. Internal: it explains "couldn't check". */
    let homeFetch: HomeFetchIssue | null = null;
    if (!home || !home.html) {
      const kind = classifyFetchError({ message: homeRead.error ?? null, status: homeRead.responded ? homeRead.status : null, responded: homeRead.responded, blocked: homeRead.blocked });
      homeFetch = { kind, status: homeRead.responded ? homeRead.status : null, detail: homeRead.responded ? null : (homeRead.error ?? null) };
    }
    const storedResult = {
      version: CRAWL_CHECK_VERSION, checksVersion: WEBSITE_CHECKS_VERSION, siteInfoVersion: SITE_INFO_VERSION,
      checked_at: checkedAt, url: homeUrl, town: town || null, signals, verdict, siteInfo,
      ...(insights ? { insights } : {}),
      ...(contentTrust ? { contentTrust } : {}),
      ...(visibility ? { visibility } : {}),
      ...(evidence ? { evidence, evidenceVersion: SITE_EVIDENCE_VERSION } : {}),
      ...(homeFetch ? { homeFetch } : {}),
    };
    /* ⛔ THE ONE WEBSITE CHECK (2026-10-15, src/lib/websiteCheck.ts): the summary every screen reads, stored with the
       result it summarises. A quick check says it is quick; the deep check (queued below) replaces it. */
    try {
      const wc = summariseWebsiteCheck({ result: storedResult as never, mode: "standard", created_at: checkedAt });
      if (wc) (storedResult as Record<string, unknown>).websiteCheck = wc;
    } catch (e) { console.error("[crawl-check] website check summary failed:", (e as Error).message); }
    /* THE SITE SCORE (2026-10-23, src/lib/siteScore.ts): team-only, read off the summary just built, stored beside it so
       the row never carries a score for an older check. A quick check stores state 'partial' (no number). Never fails the crawl. */
    let scoreCols: Record<string, unknown> = siteScoreColumns(null, checkedAt);
    try {
      scoreCols = siteScoreColumns(siteScoreForRow({ result: storedResult as never, mode: "standard", created_at: checkedAt }), checkedAt);
    } catch (e) { console.error("[crawl-check] site score failed:", (e as Error).message); }

    /* ⛔ ONE CANONICAL ROW PER LEAD, WHICHEVER SCREEN STARTED THE CRAWL. Every entry point — Outreach,
       Inbox, lead detail, Paid Clients, Website Build — lands here with the lead id, so a crawl run
       anywhere is the crawl every screen reads. `requested_from` records the screen; it decides
       nothing.
       ⛔ AN AUTOMATED STANDARD CRAWL NEVER REPLACES A FRESH FULL ONE (mayReplaceLeadCrawl): an audit
       finalising the day after a manual Re-crawl must not swap 60 pages of evidence for 12. It still
       attaches its own result to its run below. */
    let stored: boolean | null = null;
    let preserved = false;
    let keptLastGood = false;
    if (leadId) {
      try {
        const { data: existing } = await service.from("lead_crawl_checks")
          .select(STORED_CRAWL_STATE_COLUMNS).eq("lead_id", leadId).maybeSingle();
        const ex = existing as { mode?: string | null; created_at?: string | null; fetch_failed?: unknown; completeness?: unknown } | null;
        const decision = leadCrawlWriteDecision(ex ? { ...ex, failed: storedCrawlFailed(ex) } : null, { mode, failed: signals.fetchFailed === true }, Date.now(), CRAWL_FRESH_MS);
        if (decision === "keep_last_good") {
          /* ⛔ A FAILED CRAWL NEVER OVERWRITES THE LAST GOOD ONE (2026-10-11): keep the row, note the attempt beside it. */
          keptLastGood = true;
          stored = false;
          if (siteRisk) await service.from("lead_crawl_checks").update(siteRiskColumns(siteRisk)).eq("lead_id", leadId);
          const { error: noteErr } = await service.from("lead_crawl_checks").update({
            last_failed_attempt: { at: checkedAt, mode, url: homeUrl, requested_from: requestedFrom, kind: homeFetch?.kind ?? "fetch_failed", status: homeFetch?.status ?? null, detail: homeFetch?.detail ?? null },
          }).eq("lead_id", leadId);
          if (noteErr) console.error(`[crawl-check] failed-attempt note failed for lead ${leadId}:`, noteErr.message);
        } else if (decision === "preserve_full") {
          preserved = true;
          stored = false;
          if (siteRisk) await service.from("lead_crawl_checks").update(siteRiskColumns(siteRisk)).eq("lead_id", leadId);
        } else {
          const { error: upErr } = await service.from("lead_crawl_checks").upsert({
            lead_id: leadId, url: homeUrl, user_id: rowOwnerId,
            /* siteInfo is a SEPARATE key from signals — faults and reading-material never mix. */
            result: storedResult,
            created_at: checkedAt,
            mode,
            /* Explicit null on a standard crawl, so a stale full crawl's evidence is never left beside
               a newer, shallower result it no longer describes. */
            full_evidence: full,
            requested_from: requestedFrom,
            ...siteRiskColumns(siteRisk),
            last_failed_attempt: null,
            ...scoreCols,
          }, { onConflict: "lead_id" });
          if (upErr) throw new Error(upErr.message);
          stored = true;
        }
      } catch (e) {
        stored = false;
        console.error(`[crawl-check] persist failed for lead ${leadId}:`, (e as Error).message);
      }
    }

    /* ⛔ ONE DEEP CHECK FOR EVERY PROSPECT (2026-10-15, docs/website-check.md). A quick check of a prospect's site (the
       audit finalising, the sales pre-call check, the report filling in) queues the DEEP check behind itself: the same
       background crawl the Crawl-site button starts, capped at PROSPECT_CRAWL_PAGE_CAP pages, important pages first.
       It replaces this row when it finishes, so every screen moves to the deep result. Fetches only — no paid API.
       Skipped for a paying client (their crawls are exhaustive and started on purpose), while one already runs, when a
       fresh deep check is saved, and while AUTO_DEEP_MAX_RUNNING automatic checks are already queued. Never fails this. */
    let autoDeepJob: string | null = null;
    if (leadId && (internal || callScreen) && stored === true && home && home.html && signals.fetchFailed !== true) {
      try {
        const { data: lr } = await service.from("outreach_leads").select("id, user_id, amount_paid, status").eq("id", leadId).maybeSingle();
        const running = lr && !isClientLead(lr) ? await activeJobFor(service, leadId, homeUrl) : true;
        if (lr && !running) {
          const { count } = await service.from("crawl_jobs").select("id", { count: "exact", head: true })
            .eq("status", "running").eq("requested_from", "automatic");
          if ((count ?? 0) < AUTO_DEEP_MAX_RUNNING) {
            const job = await createCrawlJob(service, {
              leadId, userId: (lr.user_id as string | null) ?? rowOwnerId, requestedFrom: "automatic", pageCap: PROSPECT_CRAWL_PAGE_CAP,
              probe: {
                homeUrl, servedUrl: home.finalUrl || homeUrl, town: town || null, readableUa,
                readableAs, searchBlocked, respondedAny,
                clientRendered: detectClientRendered(home.html), missingH1: !hasH1(home.html), noJsonLd: !hasJsonLd(home.html),
                homeWords: wordCount(home.html), homeStatus: home.status, homeXRobots: home.xRobotsTag, homeHtml: home.html,
              },
            });
            /* No kick: the minute cron picks automatic checks up one after another, so a bulk audit of hundreds of leads
               never starts hundreds of crawls at once. A person's Crawl-site press still starts at once. */
            if (!job.reused) autoDeepJob = job.jobId;
          }
        }
      } catch (e) {
        console.error(`[crawl-check] automatic deep check not queued for lead ${leadId}:`, (e as Error).message);
      }
    }

    // Attach the result to the exact audit run as well. This is the report contract for
    // standalone audits and prevents a different audit's lead crawl from being shown here.
    if (runId) {
      try {
        const { data: run } = await service.from("ai_audit_runs").select("results").eq("id", runId).maybeSingle();
        const current = run?.results && typeof run.results === "object" ? run.results : {};
        await service.from("ai_audit_runs").update({
          results: { ...current, crawl_check: { status: signals.fetchFailed ? "unavailable" : "complete", ...storedResult } },
        }).eq("id", runId);
      } catch (e) {
        console.error(`[crawl-check] persist failed for audit run ${runId}:`, (e as Error).message);
      }
    }

    return json({
      ok: true, url: homeUrl, served_url: servedUrl, town: town || null, verdict, signals, siteInfo, evidence, insights, deep,
      mode, checked_at: checkedAt, fetches, ms: Date.now() - started, stored, preserved_full_crawl: preserved, kept_last_good: keptLastGood,
      deep_check_job: autoDeepJob,
      /* The ONE website check of what was just stored (src/lib/websiteCheck.ts) — so a popup reads the same summary. */
      websiteCheck: (storedResult as Record<string, unknown>).websiteCheck ?? null,
      /* The full evidence's headline only — the row holds the rest, and every screen reads the row. */
      full: null,
      warnings: fullWarnings,
    });
  } catch (e) {
    return json({ ok: false, error: (e as Error).message ?? "crawl-check failed" }, 500);
  }
});
