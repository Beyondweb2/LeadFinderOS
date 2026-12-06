// THE EXHAUSTIVE MANUAL CRAWL — the job engine (2026-09-23).
//
// createCrawlJob  (called by crawl-check, operator-only) → one crawl_jobs row + its seeded frontier
// runCrawlTick    (called by crawl-worker)               → drains the frontier in batches for one
//                                                          tick, persisting every URL's state
// finalizeCrawlJob                                        → when the frontier is exhausted, builds the
//                                                          summary and writes the lead's ONE
//                                                          lead_crawl_checks row
//
// ⛔ NOTHING LIVES ONLY IN MEMORY. A tick claims a LEASE on the job; if the worker dies (timeout,
// crash, deploy) the lease expires, the next tick re-queues whatever was `processing` and carries on.
// Nothing restarts from page 1. Ticks chain themselves; a one-minute cron (invoke_crawl_worker) is
// the backstop when a chain link is lost.
// ⛔ GET ONLY, PUBLIC PAGES ONLY, robots.txt `User-agent: *` respected (src/lib/crawlUrl.ts).
// ⛔ Deterministic extraction. The only spends: a browser for a site that is an empty JavaScript shell (_shared/site-render.ts,
// capped) and one cheap question about service names at finalize (_shared/service-review.ts).
import {
  extractSitemapLocs, clusterUrls, pageSimilarity, buildVerdict, crawlPageKind, THIN_WORDS, detectClientRendered, hasH1, hasJsonLd, wordCount,
  CRAWL_CHECK_VERSION, visibleText, robotsSearchBlocked, BLOCK_EVIDENCE_ROBOTS, type CrawlSignals,
} from "../../../src/lib/crawlCheck.ts";
import { SITE_CHECK_HEADERS, SITE_CHECK_UA } from "../../../src/lib/siteReadIdentity.ts";
import { buildSiteAudit, mergeContentTrust, mergeVisibilityChecks, WEBSITE_CHECKS_VERSION, type SiteAuditPage } from "../../../src/lib/siteAudit.ts";
import { renderForCrawl } from "./site-render.ts";
import { reviewServices } from "./service-review.ts";
import { buildVisibilityChecks, VISIBILITY_MAX_PAGES, type VisibilityChecks } from "../../../src/lib/visibilityChecks.ts";
import { buildSalesInsights, type SalesInsights, type ServiceReview } from "../../../src/lib/salesInsights.ts";
import { planCappedBatch } from "../../../src/lib/prospectCrawl.ts";
import { extractSiteInfo, SITE_INFO_VERSION } from "../../../src/lib/siteInfo.ts";
import { buildSiteEvidence, SITE_EVIDENCE_VERSION, MAX_SITEMAP_LOCS, type EvidencePage } from "../../../src/lib/siteEvidence.ts";
import {
  FULL_CRAWL, RUNAWAY_URL_CEILING, leanHtml, orderSitemapChildren, processPage, summariseCrawlRows,
  syntheticHtml, rawLinks, linkBase, pageWasCut, type PageEvidence, type StoredCrawlRow,
} from "../../../src/lib/fullCrawl.ts";
import { leadCrawlWriteDecision, storedCrawlFailed, STORED_CRAWL_STATE_COLUMNS } from "../../../src/lib/crawlWriteRule.ts";
import { classifyCrawlUrl, classifySitemapUrl, parseRobots, type RobotsRules } from "../../../src/lib/crawlUrl.ts";
const PROSPECT_CRAWL_CONCURRENCY = 1;
/* A JavaScript site read in a browser (docs/website-check.md): how many pages one crawl may spend on it, how many per batch (an edge
   request has ~150 s), and the pause between them (Cloudflare refuses a burst, docs/site-shot.md). The pages read are the
   prospect crawl's priority order, so twelve is contact, about, reviews and the main services. */
const RENDER_PAGES_PROSPECT = 12;
const RENDER_PAGES_CLIENT = 40;
const RENDER_BATCH = 5;
const RENDER_PAUSE_MS = 3_000;
/** A JavaScript site answers every address with 200 and draws its own "not found": that is no page of the site. */
const RENDERED_NOT_FOUND = /page not found|page (?:no longer exists|isn.t on the site|does not exist|can.t be found)|^404\b/i;
const renderedNotFound = (html: string) => {
  const title = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "";
  const h1 = /<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(html)?.[1]?.replace(/<[^>]+>/g, " ") ?? "";
  return RENDERED_NOT_FOUND.test(title.trim()) || RENDERED_NOT_FOUND.test(h1.trim());
};
import { cleanCounts, decideFetchOutcome, frontierExhausted, type JobCounts } from "../../../src/lib/crawlJob.ts";
import { buildContentTrust, pageObservations, type ContentTrust, type PageObs } from "../../../src/lib/contentTrust.ts";
import { summariseWebsiteCheck } from "../../../src/lib/websiteCheck.ts";
import { siteScoreColumns, siteScoreForRow } from "../../../src/lib/siteScore.ts";
import { siteRiskColumns, type SiteRisk } from "../../../src/lib/siteRisk.ts";
import { questionTownForLead } from "./question-town.ts";
import { listingForCheck } from "./listing-website.ts";

/** One page's content observations, or undefined if the analyser trips — never a failed page. */
function contentObs(html: string, url: string, servedUrl: string, status: number, read?: { shell: boolean; cut: boolean }): PageObs | undefined {
  try {
    const obs = pageObservations(html, url, servedUrl, status);
    /* Decided on the page as downloaded: the HTML here may be leaned or rendered. */
    return read ? { ...obs, shell: read.shell || undefined, cut: read.cut || undefined } : obs;
  } catch (e) {
    console.error(`[crawl-job] content observations failed for ${url}:`, (e as Error).message);
    return undefined;
  }
}

// deno-lint-ignore no-explicit-any
type Client = any;

/** ⛔ Our own name for every page of every job (2026-10-26, src/lib/siteReadIdentity.ts). Until then a job read the site
 *  as the AI crawler whose probe got through — an impostor firewalls refuse mid-crawl (2,429 pages refused in 30 days;
 *  16 of a 20-page sample read fine under a non-bot name). Kept under its old name for the callers that import it. */
export const CRAWL_UA_FALLBACK = SITE_CHECK_UA;

export interface Fetched {
  url: string; finalUrl: string; ok: boolean; status: number; responded: boolean;
  contentType: string | null; xRobotsTag: string | null; body: string; error?: string;
  /** How long the fetch took, start to full body (2026-10-15: the page-speed check). */
  ms?: number;
}

async function readCapped(res: Response, cap: number): Promise<Uint8Array> {
  if (!res.body) return new Uint8Array(await res.arrayBuffer().catch(() => new ArrayBuffer(0)));
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (total < cap) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) { chunks.push(value); total += value.byteLength; }
    }
  } catch { /* a broken stream yields what we have */ }
  finally { try { await reader.cancel(); } catch { /* closed */ } }
  const out = new Uint8Array(Math.min(total, cap));
  let at = 0;
  for (const c of chunks) { const n = Math.min(c.byteLength, out.length - at); if (n <= 0) break; out.set(c.subarray(0, n), at); at += n; }
  return out;
}

/** GET with a hard timeout and body cap; gzip sitemap files are decompressed. Never throws. */
export async function crawlGet(url: string): Promise<Fetched> {
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), FULL_CRAWL.fetchTimeoutMs);
  const t0 = Date.now();
  try {
    const res = await fetch(url, {
      method: "GET",
      headers: { ...SITE_CHECK_HEADERS },
      redirect: "follow", signal: controller.signal,
    });
    let bytes = await readCapped(res, FULL_CRAWL.maxBodyBytes);
    if (bytes.length > 2 && bytes[0] === 0x1f && bytes[1] === 0x8b) {
      try {
        const ds = new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip")));
        bytes = await readCapped(ds, FULL_CRAWL.maxBodyBytes * 10);
      } catch { /* leave as is */ }
    }
    const body = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
    return {
      url, finalUrl: res.url && /^https?:\/\//i.test(res.url) ? res.url : url, ok: res.ok, status: res.status, responded: true,
      contentType: res.headers.get("content-type"), xRobotsTag: res.headers.get("x-robots-tag"), body, ms: Date.now() - t0,
    };
  } catch (e) {
    return { url, finalUrl: url, ok: false, status: 0, responded: false, contentType: null, xRobotsTag: null, body: "", error: (e as Error)?.name === "AbortError" ? "timeout" : String((e as Error)?.message ?? e).slice(0, 200) };
  } finally { clearTimeout(t); }
}

async function mapPool<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, async () => {
    for (;;) { const i = next++; if (i >= items.length) return; out[i] = await fn(items[i]); }
  }));
  return out;
}

export async function jobCounts(service: Client, jobId: string): Promise<JobCounts> {
  const { data, error } = await service.rpc("crawl_job_counts", { p_job: jobId });
  if (error) throw new Error(`crawl_job_counts: ${error.message}`);
  return cleanCounts(data);
}

interface NewRow { url: string; kind: "page" | "sitemap"; source: string; depth: number; status?: string; skip_reason?: string | null; http_status?: number | null; final_url?: string | null; evidence?: unknown; processed_at?: string | null }

/** Insert discovered URLs; duplicates (job_id, url) are ignored — the table IS the dedupe. The
 *  runaway ceiling is applied here and anything past it is counted on the job, never lost silently. */
async function enqueue(service: Client, jobId: string, rows: NewRow[], counts: { total: number }): Promise<number> {
  const unique = new Map<string, NewRow>();
  for (const r of rows) if (!unique.has(r.url)) unique.set(r.url, r);
  let list = [...unique.values()];
  let dropped = 0;
  const room = RUNAWAY_URL_CEILING - counts.total;
  if (list.length > room) { dropped = list.length - Math.max(0, room); list = list.slice(0, Math.max(0, room)); }
  for (let i = 0; i < list.length; i += 500) {
    /* Every row carries every column: a bulk insert fills a missing key with NULL, and a NULL status
       would violate the column. */
    const chunk = list.slice(i, i + 500).map((r) => ({
      job_id: jobId, url: r.url, kind: r.kind, source: r.source, depth: r.depth,
      status: r.status ?? "queued", skip_reason: r.skip_reason ?? null, http_status: r.http_status ?? null,
      final_url: r.final_url ?? null, evidence: r.evidence ?? null, processed_at: r.processed_at ?? null,
    }));
    /* ON CONFLICT DO NOTHING returns only the rows actually inserted, so the ceiling counts distinct
       URLs, never the thousands of repeat links a site's navigation produces. */
    const { data, error } = await service.from("crawl_urls").upsert(chunk, { onConflict: "job_id,url", ignoreDuplicates: true }).select("id");
    if (error) throw new Error(`enqueue: ${error.message}`);
    counts.total += (data ?? []).length;
  }
  return dropped;
}

async function bumpSummary(service: Client, jobId: string, patch: (s: Record<string, unknown>) => Record<string, unknown>) {
  const { data } = await service.from("crawl_jobs").select("summary").eq("id", jobId).maybeSingle();
  const cur = (data?.summary && typeof data.summary === "object") ? data.summary : {};
  await service.from("crawl_jobs").update({ summary: patch(cur), updated_at: new Date().toISOString() }).eq("id", jobId);
}

/* ── create ───────────────────────────────────────────────────────────────────────────────────── */

export interface HomeProbe {
  homeUrl: string; servedUrl: string; town: string | null; readableUa: string; readableAs: string | null;
  searchBlocked: string[]; respondedAny: boolean; clientRendered: CrawlSignals["clientRendered"];
  missingH1: boolean; noJsonLd: boolean; homeWords: number; homeStatus: number; homeXRobots: string | null; homeHtml: string;
  /** Site risk judged by crawl-check off this very homepage read (2026-12-06); written onto the lead row when the job finishes. */
  siteRisk?: SiteRisk | null;
}

/** One running job per lead: a second press returns the job already running. */
export async function activeJobFor(service: Client, leadId: string | null, startUrl: string) {
  let q = service.from("crawl_jobs").select("id,status,started_at").eq("status", "running");
  q = leadId ? q.eq("lead_id", leadId) : q.is("lead_id", null).eq("start_url", startUrl);
  const { data } = await q.order("started_at", { ascending: false }).limit(1).maybeSingle();
  return data ?? null;
}

export async function createCrawlJob(service: Client, input: {
  leadId: string | null; userId: string | null; requestedFrom: string | null; probe: HomeProbe;
  /** Pages this job may read (src/lib/prospectCrawl.ts crawlPageCapFor); null/absent = exhaustive. */
  pageCap?: number | null;
}): Promise<{ jobId: string; reused: boolean }> {
  const existing = await activeJobFor(service, input.leadId, input.probe.homeUrl);
  if (existing) return { jobId: existing.id, reused: true };
  /* ⛔ AN EMPTY SHELL IS READ IN A BROWSER (2026-11-03). The clientRendered flag stays: what a crawler without JavaScript gets is
     still true, and worth saying. Everything else is judged from what the site really shows. A failed read leaves it a shell: unjudged. */
  let p = input.probe;
  let homeRendered = false;
  let homeShell = detectClientRendered(p.homeHtml).flagged;
  const homeCut = pageWasCut(p.homeHtml);
  if (homeShell) {
    const r = await renderForCrawl(service, p.servedUrl);
    if (r.ok && !detectClientRendered(r.html).flagged) {
      homeRendered = true; homeShell = false;
      p = { ...p, homeHtml: r.html, missingH1: !hasH1(r.html), noJsonLd: !hasJsonLd(r.html), homeWords: wordCount(r.html) };
    } else if (r.ok && p.clientRendered) {
      /* ⛔ EMPTY IN A BROWSER TOO (2026-11-15, idriveauto.co.uk: its words are pictures of words). The page is still unjudged (a
         browser read that stopped early would look the same), but "the content is built in the browser" is not said: the finding
         says what is true — almost no readable text, even in a browser. */
      p = { ...p, clientRendered: { ...p.clientRendered, emptyInBrowser: true } };
    } else if (!r.ok) console.error(`[crawl-job] homepage not rendered (${r.reason}): ${r.detail ?? ""}`);
  }
  const jsSite = p.clientRendered?.flagged === true;
  const cap = typeof input.pageCap === "number" && input.pageCap > 0 ? input.pageCap : null;
  /* A JavaScript site's prospect crawl stops where its browser reads stop: the shells past them would only be unjudged. */
  const pageCapForJob = cap && jsSite ? Math.min(cap, RENDER_PAGES_PROSPECT) : cap;
  const robotsRes = await crawlGet(new URL("/robots.txt", p.servedUrl).href);
  const robotsTxt = robotsRes.ok && robotsRes.body && !/<html/i.test(robotsRes.body.slice(0, 400)) ? robotsRes.body.slice(0, 100_000) : null;
  const robots = parseRobots(robotsTxt);
  const { data: job, error } = await service.from("crawl_jobs").insert({
    lead_id: input.leadId, user_id: input.userId, mode: "full", requested_from: input.requestedFrom,
    start_url: p.homeUrl, served_url: p.servedUrl, status: "running", robots_txt: robotsTxt,
    home: {
      /* searchBlocked is robots.txt's verdict, read here (blockEvidence 'robots'), never the caller's fetch result. */
      town: p.town, readableUa: SITE_CHECK_UA, readableAs: p.readableAs, searchBlocked: robotsSearchBlocked(robotsTxt), blockEvidence: BLOCK_EVIDENCE_ROBOTS,
      respondedAny: p.respondedAny, clientRendered: p.clientRendered, missingH1: p.missingH1, noJsonLd: p.noJsonLd,
      homeWords: p.homeWords, lean: leanHtml(p.homeHtml).slice(0, 600_000), robots, siteRisk: p.siteRisk ?? null,
      page_cap: pageCapForJob,
    },
    summary: { rendered_pages: homeRendered ? 1 : 0, sitemap_url_count: 0, offsite_sitemap_count: 0, offsite_sitemap_samples: [], sitemap_locs_sample: [], runaway_dropped: 0 },
  }).select("id").single();
  if (error) throw new Error(`crawl job insert: ${error.message}`);
  const jobId = job.id as string;
  const counts = { total: 0 };

  // The homepage is already read: it is the first page row, done.
  const homeEv: PageEvidence & { ct?: PageObs } = processPage({ url: p.homeUrl, finalUrl: p.servedUrl, status: p.homeStatus, xRobotsTag: p.homeXRobots, html: p.homeHtml, isHome: true, shell: homeShell, rendered: homeRendered, cut: homeCut }, p.servedUrl);
  homeEv.ct = contentObs(p.homeHtml, p.servedUrl, p.servedUrl, p.homeStatus, { shell: homeShell, cut: homeCut });
  const homeKey = classifyCrawlUrl(p.servedUrl, p.servedUrl, p.servedUrl, null);
  const homeUrlKey = homeKey.ok ? homeKey.url : p.servedUrl;
  await enqueue(service, jobId, [{ url: homeUrlKey, kind: "page", source: "seed", depth: 0, status: "done", http_status: p.homeStatus, final_url: p.servedUrl, evidence: homeEv, processed_at: new Date().toISOString() }], counts);

  // Sitemaps: robots-declared, then the conventional paths.
  /* A site that lives in a folder (Wix free sites: name.wixsite.com/my-site-2) keeps its sitemap in that folder (2026-11-15:
     "No sitemap" said of a site whose /my-site-2/sitemap.xml answers). */
  const homeFolder = (() => { try { const path = new URL(p.servedUrl).pathname.replace(/\/+$/, ""); return path && path !== "/" ? path : ""; } catch { return ""; } })();
  const sitemapSeeds = [...robots.sitemaps, ...(homeFolder ? [`${homeFolder}/sitemap.xml`] : []), "/sitemap.xml", "/sitemap_index.xml", "/wp-sitemap.xml"]
    .map((s) => classifySitemapUrl(s, p.servedUrl)).filter((s): s is string => !!s);
  await enqueue(service, jobId, [...new Set(sitemapSeeds)].map((u, i) => ({ url: u, kind: "sitemap" as const, source: i < robots.sitemaps.length ? "robots" : "seed", depth: 0 })), counts);

  // The homepage's links.
  await enqueue(service, jobId, linkRows(homeEv, rawLinks(p.homeHtml), linkBase(p.homeHtml, p.servedUrl), p.servedUrl, robots, 1), counts);

  // ⛔ RE-CRAWL SEEDS: the previous completed job's pages, re-checked (never assumed). One that is
  // now gone is recorded as removed_since_last_crawl, not as a failure of this crawl.
  if (input.leadId) {
    const { data: prev } = await service.from("crawl_jobs").select("id").eq("lead_id", input.leadId)
      .in("status", ["complete", "complete_with_failures"]).neq("id", jobId).order("completed_at", { ascending: false }).limit(1).maybeSingle();
    if (prev?.id) {
      for (let from = 0; ; from += 1000) {
        const { data: rows, error: pe } = await service.from("crawl_urls").select("url").eq("job_id", prev.id).eq("kind", "page").eq("status", "done").order("id").range(from, from + 999);
        if (pe) break;
        const list = (rows ?? []) as Array<{ url: string }>;
        const seeds: NewRow[] = [];
        for (const r of list) { const c = classifyCrawlUrl(r.url, p.servedUrl, p.servedUrl, robots); if (c.ok) seeds.push({ url: c.url, kind: "page", source: "previous", depth: 1 }); }
        await enqueue(service, jobId, seeds, counts);
        if (list.length < 1000) break;
      }
    }
  }
  return { jobId, reused: false };
}

/** A page's links → new frontier rows. Same-site ineligible links are recorded as skipped with their
 *  reason; other websites and non-web links are not the site and are not rows. */
function linkRows(ev: PageEvidence | null, hrefs: string[], base: string, servedUrl: string, robots: RobotsRules | null, depth: number): NewRow[] {
  const out: NewRow[] = [];
  const now = new Date().toISOString();
  const all = [...hrefs, ...(ev?.d.canonical ? [ev.d.canonical] : [])];
  for (let i = 0; i < all.length; i++) {
    const c = classifyCrawlUrl(all[i], base, servedUrl, robots);
    const source = i >= hrefs.length ? "canonical" : "link";
    if (c.ok) out.push({ url: c.url, kind: "page", source, depth });
    else if (c.url && c.reason !== "off_site" && c.reason !== "not_http") out.push({ url: c.url, kind: "page", source, depth, status: "skipped", skip_reason: c.reason, processed_at: now });
  }
  return out;
}

/* ── tick ─────────────────────────────────────────────────────────────────────────────────────── */

export async function kickCrawlWorker(reason: string): Promise<void> {
  const fire = fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/crawl-worker`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-internal-job": "1", "x-cron-secret": Deno.env.get("CRON_SECRET") ?? "" },
    body: JSON.stringify({ action: "tick", triggered_by: reason }),
  }).then(() => {}).catch((e) => console.error("[crawl-job] kick failed:", (e as Error).message));
  // deno-lint-ignore no-explicit-any
  const rt = (globalThis as any).EdgeRuntime;
  if (rt && typeof rt.waitUntil === "function") rt.waitUntil(fire); else await fire;
}

/** One tick: claim a running job's lease, drain batches until the tick budget, persist everything.
 *  Returns what it did; `more` means the job still has work and the caller should chain. */
export async function runCrawlTick(service: Client): Promise<{ jobId: string | null; processed: number; finalized: boolean; more: boolean }> {
  const started = Date.now();
  const nowIso = new Date().toISOString();
  const { data: candidates } = await service.from("crawl_jobs").select("id")
    .eq("status", "running").or(`lease_until.is.null,lease_until.lt.${nowIso}`).order("updated_at", { ascending: true }).limit(5);
  let job: Record<string, any> | null = null;
  for (const c of (candidates ?? []) as Array<{ id: string }>) {
    const { data: claimed } = await service.from("crawl_jobs")
      .update({ lease_until: new Date(Date.now() + FULL_CRAWL.leaseMs).toISOString(), updated_at: nowIso })
      .eq("id", c.id).eq("status", "running").or(`lease_until.is.null,lease_until.lt.${nowIso}`)
      .select("id,lead_id,user_id,start_url,served_url,home,robots_txt,ticks,started_at,requested_from,summary").maybeSingle();
    if (claimed) { job = claimed; break; }
  }
  if (!job) return { jobId: null, processed: 0, finalized: false, more: false };
  const jobId = job.id as string;
  await service.from("crawl_jobs").update({ ticks: (job.ticks ?? 0) + 1 }).eq("id", jobId);

  // Resume: anything a dead worker left in flight goes back on the queue (or fails at max attempts).
  await service.from("crawl_urls").update({ status: "failed", error: "worker died mid-fetch too many times", processed_at: nowIso })
    .eq("job_id", jobId).eq("status", "processing").gte("attempts", FULL_CRAWL.maxAttempts);
  await service.from("crawl_urls").update({ status: "queued" }).eq("job_id", jobId).eq("status", "processing");

  const servedUrl = String(job.served_url || job.start_url);
  const home = (job.home ?? {}) as { robots?: RobotsRules; town?: string | null; page_cap?: number | null; clientRendered?: { flagged?: boolean } | null };
  /* ⛔ THE PROSPECT PAGE LIMIT (2026-10-05, src/lib/prospectCrawl.ts). A job with a page_cap reads at
     most that many pages (read or failed). Sitemaps are still read in full — they are how the crawl
     knows the site's size. Once the cap is reached every still-queued page is recorded as skipped
     with reason coverage_cap, so the result can say exactly how much was NOT read. */
  const pageCap = typeof home.page_cap === "number" && home.page_cap > 0 ? home.page_cap : null;
  const robots = home.robots ?? parseRobots(job.robots_txt);
  const total = await jobCounts(service, jobId);
  const counts = { total: total.discovered + total.sitemaps };
  let processed = 0;
  let sitemapUrlCount = 0, offsiteCount = 0, dropped = 0;
  const jsSite = home.clientRendered?.flagged === true;
  const renderedBefore = Number((job.summary as Record<string, unknown> | null)?.rendered_pages ?? 0);
  let renderedNow = 0;
  const renderBudget = (pageCap ? RENDER_PAGES_PROSPECT : RENDER_PAGES_CLIENT) - renderedBefore;
  const offsiteSamples: string[] = [], locSamples: string[] = [];

  // At least one batch per tick (a tick always makes progress), then more until the budget.
  for (let batchNo = 0; batchNo === 0 || (batchNo < FULL_CRAWL.batchesPerTick && Date.now() - started < FULL_CRAWL.tickBudgetMs); batchNo++) {
    // Sitemaps before pages (they discover the most), then shallow before deep, then oldest first.
    const { data: batch, error: be } = await service.from("crawl_urls").select("id,url,kind,source,depth,attempts")
      .eq("job_id", jobId).eq("status", "queued")
      .order("kind", { ascending: false }).order("depth", { ascending: true }).order("id", { ascending: true }).limit(pageCap ? PRIORITY_WINDOW : FULL_CRAWL.batchSize);
    if (be) throw new Error(`frontier read: ${be.message}`);
    let rows = (batch ?? []) as Array<{ id: number; url: string; kind: "page" | "sitemap"; source: string | null; depth: number; attempts: number }>;
    if (!rows.length) break;
    if (pageCap) {
      /* ⛔ A CAPPED JOB SPENDS ITS PAGES WELL (2026-10-07): the main pages first, never a privacy page or an
         archive. Low-value rows are recorded as skipped (low_value) and cost nothing against the limit. */
      const plan = planCappedBatch(rows, servedUrl);
      if (plan.lowValue.length) {
        await service.from("crawl_urls").update({ status: "skipped", skip_reason: "low_value", processed_at: new Date().toISOString() })
          .in("id", plan.lowValue.map((r) => r.id)).eq("status", "queued");
      }
      rows = plan.read.slice(0, jsSite ? RENDER_BATCH : FULL_CRAWL.batchSize);
      if (!rows.length) continue;
    }
    if (pageCap) {
      const c = await jobCounts(service, jobId);
      let room = Math.max(0, pageCap - (c.done + c.failed));
      rows = rows.filter((r) => r.kind === "sitemap" || room-- > 0);
      if (!rows.length) {
        // The limit is reached and no sitemap is left to read: the rest of the frontier is not crawled.
        await service.from("crawl_urls").update({ status: "skipped", skip_reason: "coverage_cap", processed_at: new Date().toISOString() })
          .eq("job_id", jobId).eq("kind", "page").eq("status", "queued");
        break;
      }
    }
    await service.from("crawl_urls").update({ status: "processing" }).in("id", rows.map((r) => r.id)).eq("status", "queued");
    for (const r of rows) r.attempts += 1;
    await Promise.all(rows.map((r) => service.from("crawl_urls").update({ attempts: r.attempts }).eq("id", r.id)));

    /* ⛔ A PROSPECT'S CRAWL ASKS ONE PAGE AT A TIME (Paul, 2026-10-20: polite to sites we have not been asked to crawl);
       a client's exhaustive crawl keeps FULL_CRAWL.concurrency. */
    const results = await mapPool(rows, pageCap ? PROSPECT_CRAWL_CONCURRENCY : FULL_CRAWL.concurrency, (r) => crawlGet(r.url));
    const updates: Array<Record<string, unknown>> = [];
    const discovered: NewRow[] = [];
    const now = new Date().toISOString();
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i], f = results[i];
      if (r.kind === "sitemap") {
        if (!f.ok || !f.body || !/<(urlset|sitemapindex)\b/i.test(f.body)) {
          const retry = !f.responded && r.attempts < FULL_CRAWL.maxAttempts;
          updates.push({ id: r.id, status: retry ? "queued" : "failed", http_status: f.status || null, error: f.error ?? (f.ok ? "not a sitemap" : `HTTP ${f.status}`), processed_at: retry ? null : now });
          continue;
        }
        const parsed = extractSitemapLocs(f.body);
        if (parsed.isIndex) {
          for (const child of orderSitemapChildren(parsed.locs)) {
            const c = classifySitemapUrl(child, servedUrl);
            if (c) discovered.push({ url: c, kind: "sitemap", source: "sitemap_index", depth: r.depth + 1 });
          }
        } else {
          sitemapUrlCount += parsed.locs.length;
          for (const loc of parsed.locs) {
            if (locSamples.length < MAX_SITEMAP_LOCS) locSamples.push(loc);
            const c = classifyCrawlUrl(loc, servedUrl, servedUrl, robots);
            if (c.ok) discovered.push({ url: c.url, kind: "page", source: "sitemap", depth: 1 });
            else if (c.reason === "off_site") { offsiteCount++; if (offsiteSamples.length < 50) offsiteSamples.push(loc); }
            else if (c.url && c.reason !== "not_http") discovered.push({ url: c.url, kind: "page", source: "sitemap", depth: 1, status: "skipped", skip_reason: c.reason, processed_at: now });
          }
        }
        updates.push({ id: r.id, status: "done", http_status: f.status, final_url: f.finalUrl, processed_at: now });
        continue;
      }
      const outcome = decideFetchOutcome({ responded: f.responded, status: f.status, contentType: f.contentType, attempts: r.attempts, source: r.source, finalUrl: f.finalUrl, servedUrl, error: f.error });
      const base: Record<string, unknown> = { id: r.id, status: outcome.status, http_status: outcome.http_status, final_url: f.finalUrl, error: outcome.error ?? null, skip_reason: outcome.skip_reason ?? null, processed_at: outcome.status === "queued" ? null : now };
      if (outcome.status === "done") {
        const finalKey = classifyCrawlUrl(f.finalUrl, servedUrl, servedUrl, null);
        if (finalKey.ok && finalKey.url !== r.url) {
          // A redirect: this address is recorded as redirecting; the destination gets its own row.
          discovered.push({ url: finalKey.url, kind: "page", source: "redirect", depth: r.depth });
        } else {
          /* A page that is an empty shell on a JavaScript site is read in a browser while the budget lasts; past it, or if the read
             fails, it stays a shell and nothing is judged from it. */
          let source = f.body;
          let shell = detectClientRendered(f.body).flagged;
          let rendered = false;
          if (shell && jsSite && renderedNow < renderBudget) {
            if (Date.now() - started >= FULL_CRAWL.tickBudgetMs) { updates.push({ id: r.id, status: "queued", processed_at: null }); continue; }
            const read = await renderForCrawl(service, f.finalUrl);
            if (read.ok) { renderedNow++; await new Promise((done) => setTimeout(done, RENDER_PAUSE_MS)); }
            /* Cloudflare's rate limit or a hiccup: this page is tried again on a later tick, within the usual attempts. */
            else if (read.reason === "cf_error" && r.attempts < FULL_CRAWL.maxAttempts) { console.error(`[crawl-job] ${f.finalUrl} render retry: ${read.detail ?? ""}`); updates.push({ id: r.id, status: "queued", processed_at: null }); continue; }
            else console.error(`[crawl-job] ${f.finalUrl} not rendered (${read.reason}): ${read.detail ?? ""}`);
            if (read.ok && renderedNotFound(read.html)) {
              updates.push({ ...base, status: "skipped", skip_reason: "rendered_not_found", error: null, processed_at: now });
              continue;
            }
            if (read.ok && !detectClientRendered(read.html).flagged) { source = read.html; shell = false; rendered = true; }
          }
          const cut = pageWasCut(f.body);
          const html = leanHtml(source);
          const ev = processPage({ url: r.url, finalUrl: f.finalUrl, status: f.status, xRobotsTag: f.xRobotsTag, html, shell, rendered, cut }, servedUrl);
          /* Page speed (2026-10-15): our own download time and size for this page — one fetch, not a browser test. */
          if (typeof f.ms === "number") ev.d.ms = f.ms;
          ev.d.bytes = source.length;
          /* The content & trust observations ride on the row (evidence.ct): the raw page is gone by finalize. */
          base.evidence = { ...ev, ct: contentObs(html, f.finalUrl || r.url, servedUrl, f.status, { shell, cut }) };
          discovered.push(...linkRows(ev, rawLinks(html), linkBase(html, f.finalUrl), servedUrl, robots, r.depth + 1));
        }
      }
      updates.push(base);
    }
    dropped += await enqueue(service, jobId, discovered, counts);
    // One write per row keeps each update independent (a bad row cannot sink its batch).
    await mapPool(updates, 8, async (u) => {
      const { id, ...rest } = u;
      const { error } = await service.from("crawl_urls").update(rest).eq("id", id);
      if (error) console.error(`[crawl-job] row ${id} update failed: ${error.message}`);
    });
    processed += rows.length;
    await service.from("crawl_jobs").update({ lease_until: new Date(Date.now() + FULL_CRAWL.leaseMs).toISOString(), updated_at: new Date().toISOString() }).eq("id", jobId);
  }

  if (sitemapUrlCount || offsiteCount || dropped || locSamples.length || renderedNow) {
    await bumpSummary(service, jobId, (s) => ({
      ...s,
      rendered_pages: Number(s.rendered_pages ?? 0) + renderedNow,
      sitemap_url_count: Number(s.sitemap_url_count ?? 0) + sitemapUrlCount,
      offsite_sitemap_count: Number(s.offsite_sitemap_count ?? 0) + offsiteCount,
      offsite_sitemap_samples: [...(Array.isArray(s.offsite_sitemap_samples) ? s.offsite_sitemap_samples : []), ...offsiteSamples].slice(0, 50),
      sitemap_locs_sample: [...(Array.isArray(s.sitemap_locs_sample) ? s.sitemap_locs_sample : []), ...locSamples].slice(0, MAX_SITEMAP_LOCS),
      runaway_dropped: Number(s.runaway_dropped ?? 0) + dropped,
    }));
  }

  const after = await jobCounts(service, jobId);
  if (frontierExhausted(after)) {
    try {
      await finalizeCrawlJob(service, jobId);
    } catch (e) {
      /* Recorded for the finalize cap's message (2026-11-28), then thrown as before: the lease runs out and a later tick retries. */
      await bumpSummary(service, jobId, (s) => ({ ...s, finalize_last_error: String((e as Error)?.message ?? e).slice(0, 300) })).catch(() => {});
      throw e;
    }
    return { jobId, processed, finalized: true, more: false };
  }
  await service.from("crawl_jobs").update({ lease_until: null, updated_at: new Date().toISOString() }).eq("id", jobId);
  return { jobId, processed, finalized: false, more: true };
}

/* ── finalize ─────────────────────────────────────────────────────────────────────────────────── */

/** How many queued rows a CAPPED job looks at to choose the next batch from (src/lib/prospectCrawl.ts crawlPriority).
 *  An exhaustive job just takes the oldest batchSize, as it always did. */
const PRIORITY_WINDOW = 400;

/** Above this many read pages the finalize step does not load page links (memory); the audit then
 *  says the link-graph checks were not made. Prospect crawls (capped) are always well under it. */
const LINK_GRAPH_MAX_PAGES = 5_000;

/** How many times one job may start its finalize step. A finalize that dies is retried on the next tick; past this the job fails. */
const MAX_FINALIZE_ATTEMPTS = 3;

const median = (xs: number[]) => { if (!xs.length) return 0; const s = [...xs].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

export async function finalizeCrawlJob(service: Client, jobId: string): Promise<void> {
  const { data: job } = await service.from("crawl_jobs").select("*").eq("id", jobId).maybeSingle();
  if (!job) return;
  const servedUrl = String(job.served_url || job.start_url);
  const home = (job.home ?? {}) as Record<string, any>;
  const summaryState = (job.summary ?? {}) as Record<string, any>;

  /* ⛔ A FINALIZE THAT KEEPS DYING IS CAPPED (2026-11-28). Two jobs (norspark.co.uk, skygraff.london) finalized ~800 times in two
     days: the step died before its status write, the lease ran out, the next tick claimed the job, found the frontier exhausted and
     finalized again, asking the paid service-review model every time ($22.91 in 14 days). Each attempt is counted BEFORE the work;
     past the cap the job is marked failed, and the lead keeps its last good check. */
  const finalizeAttempts = Number(summaryState.finalize_attempts ?? 0);
  if (finalizeAttempts >= MAX_FINALIZE_ATTEMPTS) {
    const at = new Date().toISOString();
    const { error: capErr } = await service.from("crawl_jobs").update({
      status: "failed", error: `finalize died ${finalizeAttempts} times; stopped (last: ${String(summaryState.finalize_last_error ?? "no error recorded")})`.slice(0, 500),
      completed_at: at, lease_until: null, updated_at: at,
    }).eq("id", jobId);
    if (capErr) console.error(`[crawl-job] finalize cap write failed: ${capErr.message}`);
    return;
  }
  summaryState.finalize_attempts = finalizeAttempts + 1;
  {
    const { error: bumpErr } = await service.from("crawl_jobs").update({ summary: summaryState, updated_at: new Date().toISOString() }).eq("id", jobId);
    if (bumpErr) console.error(`[crawl-job] finalize attempt count failed: ${bumpErr.message}`);
  }

  // Every page row, paged (PostgREST caps at 1,000) — digest + business only, never the text. Page
  // links (the audit's link graph) only while the site is small enough to hold them in memory.
  const preCounts = await jobCounts(service, jobId);
  const withLinks = preCounts.done <= LINK_GRAPH_MAX_PAGES;
  const rows: Array<StoredCrawlRow & { id: number; depth: number; links?: string[] | null; ct?: PageObs | null; t?: string | null }> = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await service.from("crawl_urls")
      .select("id,url,status,skip_reason,http_status,final_url,source,depth,d:evidence->d,b:evidence->b,nav:evidence->nav,footer:evidence->footer,ct:evidence->ct" + (withLinks ? ",l:evidence->l,t:evidence->t" : ""))
      .eq("job_id", jobId).eq("kind", "page").order("id").range(from, from + 999);
    if (error) throw new Error(`finalize read: ${error.message}`);
    const list = (data ?? []) as Array<Record<string, any>>;
    for (const r of list) rows.push({ id: r.id, depth: r.depth, url: r.url, status: r.status, skip_reason: r.skip_reason, http_status: r.http_status, final_url: r.final_url, source: r.source, evidence: r.d ? { d: r.d, b: r.b, nav: r.nav ?? undefined, footer: r.footer ?? undefined } : null, t: typeof r.t === "string" ? r.t : null, links: Array.isArray(r.l) ? r.l : null, ct: r.ct ?? null });
    if (list.length < 1000) break;
  }
  const { count: sitemapsRead } = await service.from("crawl_urls").select("id", { count: "exact", head: true }).eq("job_id", jobId).eq("kind", "sitemap").eq("status", "done");
  const runawayDropped = Number(summaryState.runaway_dropped ?? 0);
  const ms = Date.now() - Date.parse(job.started_at);

  const full = summariseCrawlRows({
    rows,
    requestedUrl: job.start_url, servedUrl, robotsTxt: job.robots_txt ?? null, sitemapsRead: sitemapsRead ?? 0,
    offSiteSitemapLocs: { count: Number(summaryState.offsite_sitemap_count ?? 0), samples: summaryState.offsite_sitemap_samples ?? [] },
    sitemapUrlCount: Number(summaryState.sitemap_url_count ?? 0), ms, ticks: Number(job.ticks ?? 0), jobId,
    pageCap: typeof home.page_cap === "number" ? home.page_cap : null,
  });
  if (runawayDropped) {
    full.stats.skipped += runawayDropped;
    full.stats.skippedByReason.safety_ceiling = (full.stats.skippedByReason.safety_ceiling ?? 0) + runawayDropped;
    full.stats.urlsDiscovered += runawayDropped;
    full.stats.hitRunawayCeiling = true;
    full.completeness = full.completeness === "failed" ? "failed" : "complete_with_failures";
    full.warnings.push(`The site produced more than ${RUNAWAY_URL_CEILING.toLocaleString("en-GB")} distinct addresses — an endless URL space. ${runawayDropped.toLocaleString("en-GB")} further addresses were counted but not crawled.`);
  }

  // The AI-visibility signals, same shape the report and the Inbox have always read.
  const done = rows.filter((r) => r.status === "done" && r.evidence?.d);
  const fetched = rows.filter((r) => r.status === "done" || r.status === "failed");
  const town = (home.town as string | null) ?? null;
  const biggest = clusterUrls(done.map((r) => r.url), town)[0];
  let duplicates: CrawlSignals["duplicates"] = null;
  if (biggest && biggest.urls.length >= 3) {
    const sample = biggest.urls.slice(0, 5);
    const { data: texts } = await service.from("crawl_urls").select("url,t:evidence->t").eq("job_id", jobId).in("url", sample);
    const list = ((texts ?? []) as Array<{ t: string | null }>).map((x) => x.t ?? "").filter(Boolean);
    const sims: number[] = [];
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) sims.push(pageSimilarity(list[i], list[j], town));
    const med = median(sims);
    if (list.length >= 2 && med >= 0.9) duplicates = { clusterSize: biggest.urls.length, sampleSize: list.length, similarityPct: Math.round(med * 100) };
  }
  /* ⛔ ONLY A PAGE THAT IS MEANT TO EXPLAIN SOMETHING CAN BE "THIN" (2026-10-07). A short contact page, a legal page or
     a gallery is normal, and "your service pages are light on detail" said about one is false. The signal counts
     service, area and home pages only — the same families siteAudit's thin_key_pages judges. */
  const thin = done.filter((r) => r.evidence!.d.shell !== true && (r.evidence!.d.words ?? 0) < THIN_WORDS && ["service", "location", "homepage"].includes(r.evidence!.d.family));
  const cr = home.clientRendered ?? null;
  const signals: CrawlSignals = {
    homeUrl: job.start_url, fetchFailed: !home.respondedAny, searchBlocked: home.searchBlocked ?? [],
    /* Absent on a job created before 2026-10-26: its searchBlocked came from refused impostor fetches (never believed). */
    ...(home.blockEvidence === BLOCK_EVIDENCE_ROBOTS ? { blockEvidence: BLOCK_EVIDENCE_ROBOTS } : {}),
    readableAs: home.readableAs ?? null, clientRendered: cr, missingH1: !!home.missingH1, noJsonLd: !!home.noJsonLd,
    duplicates, thinPages: thin.length, pagesChecked: fetched.length,
    // A display list for the popup; the complete inventory is the job's crawl_urls rows.
    checkedPages: fetched.slice(0, 100).map((r) => ({ url: r.final_url || r.url, kind: crawlPageKind(r.url), words: r.evidence?.d?.words ?? 0, hasH1: (r.evidence?.d?.h1?.length ?? 0) > 0, readable: r.status === "done" })),
    thinPageUrls: thin.slice(0, 50).map((r) => r.final_url || r.url),
  };
  const verdict = buildVerdict(signals);
  const servedOrigin = (() => { try { return new URL(servedUrl).origin; } catch { return servedUrl; } })();
  let siteInfo = null;
  try {
    const shallow = [...done].sort((a, b) => a.depth - b.depth || a.id - b.id).slice(0, 300);
    siteInfo = extractSiteInfo(String(home.lean ?? ""), {
      origin: servedOrigin, clusterUrls: biggest?.urls ?? [],
      samplePages: shallow.map((r) => ({ url: r.final_url || r.url, html: syntheticHtml({ d: r.evidence!.d, j: [] }) })),
    });
  } catch (e) { console.error("[crawl-job] siteInfo failed:", (e as Error).message); }
  let evidence = null;
  try {
    const { data: jrows } = await service.from("crawl_urls").select("url,final_url,http_status,d:evidence->d,j:evidence->j")
      .eq("job_id", jobId).eq("kind", "page").eq("status", "done").order("depth").order("id").limit(1000);
    const pages: EvidencePage[] = ((jrows ?? []) as Array<Record<string, any>>).filter((r) => r.d).map((r, i) => ({
      requestedUrl: r.url, finalUrl: r.final_url || r.url, status: r.http_status ?? 200, xRobotsTag: null,
      html: i === 0 && home.lean ? String(home.lean) : syntheticHtml({ d: r.d, j: r.j ?? [] }), isHome: i === 0,
    }));
    if (pages.length) evidence = buildSiteEvidence({ servedUrl, pages, sitemapLocs: summaryState.sitemap_locs_sample ?? [], sitemapUrls: [] });
  } catch (e) { console.error("[crawl-job] evidence failed:", (e as Error).message); }

  /* THE GROUPED SITE AUDIT (2026-10-05, src/lib/siteAudit.ts) — stored with the crawl so the detailed
     view and the Call screen reopen it without re-reading thousands of rows. Best-effort: an analyser
     that trips must never cost the crawl its result. */
  let insights: SalesInsights | null = null;
  try {
    let lead: { name: string | null; town: string | null } | null = null;
    let leadForInsights: { name: string | null; trade: string | null; services: string[] } | null = null;
    if (job.lead_id) {
      const { data: l } = await service.from("outreach_leads").select("business_name, derived_town, category, search_keyword, services_included").eq("id", job.lead_id).maybeSingle();
      leadForInsights = { name: (l?.business_name as string | null) ?? null, trade: ((l?.category as string | null) || (l?.search_keyword as string | null)) ?? null, services: Array.isArray(l?.services_included) ? (l.services_included as unknown[]).filter((x): x is string => typeof x === "string") : [] };
      const fallbackTown = typeof home.town === "string" && home.town.trim().split(/\s+/).length <= 3 ? home.town : null;
      /* The town the audit question asked (2026-10-20), so "<town> is not mentioned" checks the question's town. */
      lead = { name: (l?.business_name as string | null) ?? null, town: (await questionTownForLead(service, job.lead_id)) ?? fallbackTown ?? (l?.derived_town as string | null) ?? null };
    }
    const auditPages: SiteAuditPage[] = rows.map((r) => ({
      url: r.url, finalUrl: r.final_url ?? null, status: r.status, httpStatus: r.http_status ?? null, skipReason: r.skip_reason ?? null,
      source: r.source ?? null, depth: r.depth, d: r.evidence?.d ?? null, b: r.evidence?.b ?? null, l: withLinks ? (r.links ?? null) : null, t: r.t ?? null,
    }));
    full.audit = buildSiteAudit({
      servedUrl, requestedUrl: job.start_url, robotsTxt: job.robots_txt ?? null, pages: auditPages,
      sitemapsRead: full.sitemaps.read, sitemapUrlCount: full.sitemaps.urlCount,
      offSiteSitemap: { count: full.sitemaps.offSiteCount, samples: full.sitemaps.offSiteSamples },
      coverage: full.coverage!, probe: { searchBlocked: home.searchBlocked ?? [], blockEvidence: home.blockEvidence ?? null, readableAs: home.readableAs ?? null, clientRendered: cr },
      duplicates, lead, homeText: home.lean ? visibleText(String(home.lean)).slice(0, 6000) : null,
    });
    /* THE SALES INSIGHTS (2026-10-07, src/lib/salesInsights.ts): what the pages read say about services, name,
       phone, town, linking and proof — one ranked, evidence-backed list for the call script. Deterministic. */
    const homeNav = rows.find((r) => r.evidence?.nav)?.evidence?.nav ?? [];
    const insightInput = {
      servedUrl, pages: auditPages, nav: homeNav,
      knownUrls: rows.filter((r) => r.status !== "skipped" || r.skip_reason === "coverage_cap").map((r) => r.final_url || r.url),
      lead: { name: lead?.name ?? null, town: lead?.town ?? null, trade: leadForInsights?.trade ?? null, services: leadForInsights?.services ?? [] },
      capped: !!full.coverage?.capped,
    };
    insights = buildSalesInsights({ ...insightInput, serviceReview: { kind: "not_reviewed" } });
    /* WHICH NAMES ARE SERVICES (2026-11-03): the read that lets the code claim a service has no page. Only when a claim is possible;
       a failed read leaves the claim unsaid. */
    const names = insights.candidates ?? [];
    if (names.length >= 3) {
      /* A retried finalize (above) reuses the read it already paid for when the names are the same (2026-11-28). */
      const namesKey = JSON.stringify(names);
      const saved = summaryState.service_review as { names?: string; review?: ServiceReview } | undefined;
      let review: ServiceReview;
      if (saved && saved.names === namesKey && saved.review?.kind === "reviewed") review = saved.review;
      else {
        review = await reviewServices(service, {
          business: lead?.name ?? null, trade: leadForInsights?.trade ?? null, names,
          pages: auditPages.filter((p) => p.status === "done" && p.d && p.d.shell !== true && p.d.family !== "homepage")
            .map((p) => ({ url: p.d!.finalUrl || p.url, title: String(p.d!.title ?? ""), heading: String(p.d!.h1?.[0] ?? "") })),
        });
        if (review.kind === "reviewed") {
          summaryState.service_review = { names: namesKey, review };
          const { error: srErr } = await service.from("crawl_jobs").update({ summary: summaryState }).eq("id", jobId);
          if (srErr) console.error(`[crawl-job] service read save failed: ${srErr.message}`);
        }
      }
      if (review.kind === "reviewed") insights = buildSalesInsights({ ...insightInput, serviceReview: review });
    }
    delete insights.candidates;
    full.audit.insights = insights;
  } catch (e) { console.error("[crawl-job] site audit failed:", (e as Error).message); }

  /* THE CONTENT & TRUST CHECKS (2026-10-11, src/lib/contentTrust.ts) — the same builder the quick check runs,
     fed from each page's stored observations (evidence.ct; pages crawled before today have none and are
     simply not judged). Pages nothing links to come from the audit's own link graph, only when it was usable. */
  let contentTrust: ContentTrust | null = null;
  try {
    const obsPages = [...rows].sort((a, b) => a.depth - b.depth || a.id - b.id).filter((r) => r.status === "done" && r.ct && r.evidence?.d?.shell !== true).map((r) => r.ct as PageObs);
    if (obsPages.length) {
      const graph = full.audit?.findings.find((f) => f.id === "sitemap_only_pages");
      const graphJudged = !!full.audit && !full.audit.notChecked.some((n) => /^Click depth/.test(n));
      let leadName: string | null = null, leadTown: string | null = (home.town as string | null) ?? null, leadTrade: string | null = null;
      let listing: Awaited<ReturnType<typeof listingForCheck>> = null;
      if (job.lead_id) {
        const { data: l } = await service.from("outreach_leads").select("business_name, derived_town, category, search_keyword, place_id").eq("id", job.lead_id).maybeSingle();
        leadName = (l?.business_name as string | null) ?? null;
        leadTown = (await questionTownForLead(service, job.lead_id)) ?? leadTown ?? (l?.derived_town as string | null) ?? null;
        leadTrade = ((l?.category as string | null) || (l?.search_keyword as string | null)) ?? null;
        listing = await listingForCheck(service, (l?.place_id as string | null) ?? null, servedUrl);
      }
      contentTrust = buildContentTrust({
        listing,
        pages: obsPages, servedUrl,
        knownUrls: [...rows.filter((r) => r.status !== "skipped" || r.skip_reason === "coverage_cap").map((r) => r.final_url || r.url), ...(summaryState.sitemap_locs_sample ?? [])],
        robotsTxt: job.robots_txt ?? null, sitemapsRead: sitemapsRead ?? 0,
        brokenPages: rows.filter((r) => r.status === "failed" && (r.http_status ?? 0) >= 400).map((r) => ({ url: r.url, status: r.http_status as number })),
        sitemapOnly: graphJudged ? (graph?.urls ?? []) : null,
        lead: { name: leadName, town: leadTown, trade: leadTrade },
        partial: !!full.coverage?.capped,
      });
      /* The detailed view reopens the stored audit as stored: it carries these issues too. */
      if (full.audit) full.audit = mergeContentTrust(full.audit, contentTrust);
    }
  } catch (e) { console.error("[crawl-job] content checks failed:", (e as Error).message); }

  /* THE AI-VISIBILITY PAGE CHECKS (2026-10-19, src/lib/visibilityChecks.ts) — the same builder the quick check runs, over
     the shallowest VISIBILITY_MAX_PAGES pages read, with their kept text (read here only, in pages of 200). Merged into the
     stored audit (one copy per finding) and kept beside the result. Best-effort: never fails the crawl. */
  let visibility: VisibilityChecks | null = null;
  try {
    const vRows = [...done].filter((r) => r.evidence!.d.shell !== true).sort((a, b) => a.depth - b.depth || a.id - b.id).slice(0, VISIBILITY_MAX_PAGES);
    const texts = new Map<number, string>();
    for (let i = 0; i < vRows.length; i += 200) {
      const ids = vRows.slice(i, i + 200).map((r) => r.id);
      const { data: tr } = await service.from("crawl_urls").select("id,t:evidence->t").in("id", ids);
      for (const x of (tr ?? []) as Array<{ id: number; t: string | null }>) if (typeof x.t === "string") texts.set(x.id, x.t);
    }
    visibility = buildVisibilityChecks({
      servedUrl,
      pages: vRows.map((r) => ({ url: r.final_url || r.url, d: r.evidence!.d, b: r.evidence!.b ?? null, t: texts.get(r.id) ?? null, footer: r.evidence!.footer ?? null, nav: r.evidence!.nav ?? null })),
      partial: !!full.coverage?.capped || done.length > VISIBILITY_MAX_PAGES,
    });
    if (full.audit) full.audit = mergeVisibilityChecks(full.audit, visibility);
  } catch (e) { console.error("[crawl-job] visibility checks failed:", (e as Error).message); }

  const checkedAt = new Date().toISOString();
  const result = {
    version: CRAWL_CHECK_VERSION, checksVersion: WEBSITE_CHECKS_VERSION, siteInfoVersion: SITE_INFO_VERSION, checked_at: checkedAt, url: job.start_url, town,
    signals, verdict, siteInfo, job_id: jobId,
    ...(insights ? { insights } : {}),
    ...(contentTrust ? { contentTrust } : {}),
    ...(visibility ? { visibility } : {}),
    ...(evidence ? { evidence, evidenceVersion: SITE_EVIDENCE_VERSION } : {}),
  };
  /* ⛔ THE ONE WEBSITE CHECK (2026-10-15, src/lib/websiteCheck.ts): the summary every screen reads, built from THIS
     crawl's grouped audit (content & trust merged above) and stored beside it. Never fails the crawl. */
  try {
    const wc = summariseWebsiteCheck({ result, full_evidence: full as never, mode: "full", created_at: checkedAt });
    if (wc) (result as Record<string, unknown>).websiteCheck = wc;
  } catch (e) { console.error("[crawl-job] website check summary failed:", (e as Error).message); }
  /* THE SITE SCORE (2026-10-23, src/lib/siteScore.ts): team-only, read off the summary just built and stored beside it on
     the lead row below. Never fails the crawl. */
  let scoreCols: Record<string, unknown> = siteScoreColumns(null, checkedAt);
  try {
    scoreCols = siteScoreColumns(siteScoreForRow({ result, full_evidence: full as never, mode: "full", created_at: checkedAt }), checkedAt);
  } catch (e) { console.error("[crawl-job] site score failed:", (e as Error).message); }
  const status =full.completeness === "complete" ? "complete" : full.completeness === "failed" ? "failed" : "complete_with_failures";
  /* ⛔ THE STATUS WRITE IS CHECKED (2026-11-28). It used to be unchecked: when it failed the job stayed "running", the lease
     ran out and the next tick finalized again, for ever. A failed write is recorded so the cap above can say why. */
  const { error: finalErr } = await service.from("crawl_jobs").update({ status, result, summary: { ...summaryState, full }, completed_at: checkedAt, lease_until: null, updated_at: checkedAt }).eq("id", jobId);
  if (finalErr) {
    console.error(`[crawl-job] final status write failed: ${finalErr.message}`);
    await service.from("crawl_jobs").update({ summary: { ...summaryState, finalize_last_error: `final write: ${finalErr.message}`.slice(0, 300) } }).eq("id", jobId);
    return;
  }
  /* ⛔ A FAILED CRAWL NEVER OVERWRITES THE LAST GOOD ONE (2026-10-11, leadCrawlWriteDecision): a full crawl that could
     not read the site keeps the stored row and notes the attempt beside it. */
  let keepLastGood = false;
  if (job.lead_id && full.completeness === "failed") {
    const { data: ex } = await service.from("lead_crawl_checks")
      .select(STORED_CRAWL_STATE_COLUMNS).eq("lead_id", job.lead_id).maybeSingle();
    keepLastGood = leadCrawlWriteDecision(ex ? { ...ex, failed: storedCrawlFailed(ex) } : null, { mode: "full", failed: true }, Date.now(), 0) === "keep_last_good";
    if (keepLastGood) {
      const { error: noteErr } = await service.from("lead_crawl_checks").update({
        last_failed_attempt: { at: checkedAt, mode: "full", url: job.start_url, requested_from: job.requested_from, job_id: jobId, kind: "full_crawl_failed" },
      }).eq("lead_id", job.lead_id);
      if (noteErr) console.error(`[crawl-job] failed-attempt note failed: ${noteErr.message}`);
    }
  }
  if (job.lead_id && !keepLastGood) {
    /* THE LEAD'S ONE CANONICAL ROW now describes this crawl. The previous job's rows stay as
       history; the lead row points only at the newest completed job, so a page that has gone is not
       part of the latest snapshot. */
    const { error } = await service.from("lead_crawl_checks").upsert({
      lead_id: job.lead_id, url: job.start_url, user_id: job.user_id, result, created_at: checkedAt,
      mode: "full", full_evidence: full, requested_from: job.requested_from, job_id: jobId, ...siteRiskColumns((home.siteRisk ?? null) as SiteRisk | null), last_failed_attempt: null,
      ...scoreCols,
    }, { onConflict: "lead_id" });
    if (error) {
      console.error(`[crawl-job] lead row write failed: ${error.message}`);
      await service.from("crawl_jobs").update({ error: `lead row write failed: ${error.message}` }).eq("id", jobId);
    }
  }
}
