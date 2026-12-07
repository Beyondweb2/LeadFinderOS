// render-audit-report — PUBLIC (no-auth) server-rendered AI-visibility audit report page.
//
// Given ?slug=<slug>, it resolves the mapping row in business_reports, loads that audit's latest
// run + queue rows with the SERVICE ROLE (ai_audit_runs is owner-only RLS — anon can't read it),
// and renders the report LIVE via the SHARED report logic:
//   ai_audit_queue rows + run → buildReportData()  (src/lib/auditReport.ts, the Stage-1 module)
//                             → renderReportHtml()  (src/lib/aiAuditReportHtml.ts, the pure renderer)
// Returns the COMPLETE self-contained HTML document directly (NOT via functions/r/[slug].ts, which
// would double-wrap it). Rendering live means the page always reflects the newest report logic.
//
// Reuses the SAME TS the SPA uses (single source of truth) by importing src/lib across the repo —
// those modules are pure (no React/DOM), so Deno runs them (proven by `deno check`).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { buildReportData, seoStyleForAudit, isRealCompetitor, type QueueRow, type RunRow } from "../../../src/lib/auditReport.ts";
import { cellNamed } from "../../../src/lib/namedSignal.ts";
import { theirAreas, type OppContext, type OppRow } from "../../../src/lib/reportOpportunity.ts";
import { buildReportModel, websiteSectionFromCheck, type WebsiteSection } from "../../../src/lib/reportModel.ts";
import { chooseReportDesign, renderReport } from "../../../src/lib/reportDesign.ts";
import { auditRulesFor } from "../../../src/lib/auditVerdict.ts";
import { reportPlaceLabel } from "../../../src/lib/alreadyNamed.ts";
import { alreadyNamedForBaseline } from "../_shared/already-named.ts";
import { isAggregatorUrl } from "../_shared/aggregators.ts";
import { renderReportHtml } from "../../../src/lib/aiAuditReportHtml.ts";
import { measuringState } from "../../../src/lib/measuringState.ts";
import { showOffer } from "../../../src/lib/buyOffer.ts";
import { prospectOnlyLead } from "../../../src/lib/prospectOnly.ts";
import { onboardingUrl, resolveSiteOrigin, ORIGIN_ENV } from "../_shared/onboarding-followup.ts";
import { SITE_SHOT_BUCKET } from "../../../src/lib/siteShot.ts";
import { botReasonFor } from "../../../src/lib/engagementBots.ts";

import { auditCodeFromSlug, isShortCode, shortReportUrl } from "../../../src/lib/reportSlug.ts";
import { paidReportKind } from "../../../src/lib/reportKind.ts";
import { NAMED_RECHECK_AUDIT_PURPOSE, WEEKLY_CHECK_AUDIT_PURPOSE } from "../../../src/lib/auditKind.ts";
import { isRecheckPurpose, recheckLabel, RECHECK_RUNS } from "../../../src/lib/prospectRecheck.ts";
import { unavailableWords } from "../../../src/lib/quickCheckRetry.ts";
import { healVerdict, type HealRow } from "../../../src/lib/auditSelfHeal.ts";
import { buildFaultLines, CRAWL_CHECK_VERSION, CRAWL_FRESH_MS, type CrawlSignals } from "../../../src/lib/crawlCheck.ts";
import { usableSiteEvidence, type SiteEvidence } from "../../../src/lib/siteEvidence.ts";
import { reportContentIssues } from "../../../src/lib/contentTrust.ts";
import { issueLine, websiteCheckFor } from "../../../src/lib/websiteCheck.ts";
import { readabilityFromCheck, type AiReadability } from "../../../src/lib/aiReadability.ts";
import { LFOS_BRAND_PARAM, LFOS_BRAND_VALUE, lfosReportUrl, reportStyleOf, type ReportStyle } from "../../../src/lib/reportBrand.ts";
import { domainOf, isLeadCheckCode, renderSiteCheckHtml, siteCheckAiBlock, siteCheckLines, splitCheckSlug, tradeCorroborated, tradePhrase } from "../../../src/lib/siteCheckReport.ts";
import { renderLeadfinderMeasuring, renderLeadfinderReport, renderLeadfinderUnavailable } from "../../../src/lib/leadfinderReport.ts";

/** The stored crawl shape this function reads, from either the run's results or the lead-level row.
 *  `evidence` / `evidenceVersion` are optional because every row written before 2026-09-22 has
 *  neither, and those rows must keep rendering exactly the report they rendered yesterday. */
type StoredCrawl = {
  status?: string;
  version?: number;
  checked_at?: string;
  signals?: CrawlSignals;
  evidence?: SiteEvidence | null;
  evidenceVersion?: number;
  /** The content & trust checks (2026-10-11). Absent on every row written before — those render as before. */
  contentTrust?: unknown;
};

/* ⛔ THE "VIEW ONLINE" FOOTER LINK WAS DEAD IN EVERY REPORT EVER SENT.
   It was built from a hardcoded SITE_ORIGIN of https://yoursites.uk plus /a/<slug> — a route that
   was never fronted, on an origin that 404s. Nobody noticed because the PITCH links Paul sends are
   the UUID form straight at this function, which has always worked; the broken one was the link
   printed INSIDE the document.

   ⚠️ IT IS THE IDENTIFIER THAT WAS WRONG, NOT THE ORIGIN — and an earlier fix today got that
   backwards, pointing this at THIS function's own URL. Do not do that again: the Supabase gateway
   serves render-audit-report as `text/plain` with `X-Content-Type-Options: nosniff` and
   `Content-Security-Policy: default-src 'none'; sandbox`, whatever content-type the function sets.
   A browser opening that URL gets raw HTML source as text. The function is upstream plumbing; it
   must never be the URL a human is given.

   WHY THE AUDIT ID AND NOT THE SLUG: a UUID resolves DIRECTLY here (see the resolution note below) —
   no business_reports lookup at all, so it cannot fail. The slug form needs the stored slug to end
   in the 8-hex code, and only 69 of 123 report rows do; the other 54 include published ones, so a
   slug link would be dead for those. That is the whole original bug.

   THE ORIGIN IS A PROXY THAT FORCES text/html — findable.live/report/<id>, a Pages Function in the
   findable-site repo (functions/report/[id].ts). Verified on production 2026-08-05: HTTP 200,
   text/html; charset=utf-8, x-robots-tag noindex, the real report.
   ⛔ yoursites.uk/a/<id> IS NO LONGER A PROXY — it is a 301 onto this same origin (2026-09-09,
   Paul: "all audit reports should be from the findable.live domain"). It used to SERVE the report
   at that address, which is why the barber domain kept showing up in front of prospects. The 64
   pitch links already sent still work; they now land on findable.live/report/<id>. See
   functions/a/[slug].ts. This constant only decides what NEW documents print.
   One template string, not spread through the file. */
const REPORT_PUBLIC_ORIGIN = "https://findable.live";
const shareUrlFor = (_supabaseUrl: string, auditId: string) =>
  `${REPORT_PUBLIC_ORIGIN}/report/${auditId}`;

function htmlResponse(html: string, status = 200, opts: { noStore?: boolean } = {}): Response {
  // Return the HTML as a STRING body (Deno encodes string bodies as UTF-8) with an explicit
  // text/html; charset=utf-8 header. IMPORTANT: a Uint8Array / TextEncoder().encode() body made the
  // Supabase edge runtime serve the response as `text/plain` (dropping our content-type), so the
  // browser Latin-1-decoded the correct UTF-8 bytes -> mojibake on every non-ASCII char (accents,
  // em/en-dashes) in the DYNAMIC data. A string body lets the content-type stick; bytes stay UTF-8.
  return new Response(html, {
    status,
    headers: {
      "content-type": "text/html; charset=utf-8",
      // Belt and braces with the document's own robots meta: a header protects only this route,
      // a meta travels with the file. A prospect's competitors must never reach a search index.
      "x-robots-tag": "noindex, nofollow, noarchive, nosnippet",
      // Short cache: the page renders live, but a few minutes of CDN/edge caching is fine —
      // EXCEPT while the measurement is still going (noStore), when the page changes by the minute.
      "cache-control": opts.noStore
        ? "no-store"
        : status === 200 ? "public, max-age=120" : "public, max-age=0, must-revalidate",
    },
  });
}

/** Minimal, crawlable, noindex fallback for a missing / not-yet-ready report. */
function unavailable(msg: string): Response {
  return htmlResponse(
    `<!doctype html><html lang="en"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width, initial-scale=1"><title>Report unavailable</title>` +
    `<meta name="robots" content="noindex"></head>` +
    `<body style="font-family:system-ui,sans-serif;max-width:640px;margin:80px auto;padding:0 20px;color:#0f172a">` +
    `<h1>Report unavailable</h1><p>${msg}</p></body></html>`,
    404,
  );
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Link-unfurlers / crawlers that fetch the URL without a human opening it — WhatsApp + Meta
// preview it the moment the pitch sends, so counting them would inflate every "opened" to 1
// instantly. Case-insensitive substring match on the User-Agent. Residual imprecision accepted.
const BOT_UA_RE = /facebookexternalhit|whatsapp|telegrambot|slackbot|bot|crawler|preview|spider/i;

/** Record a genuine human open against the AUDIT (stable /a/<auditId> identity, survives re-runs):
 *  first_opened_at set once, open_count incremented atomically via the bump_audit_open() RPC.
 *  NEVER throws and NEVER blocks rendering — a bot UA, a missing migration (RPC 404 until the SQL
 *  is run), or any DB error is swallowed. Fire-and-forget from the render path. */
// deno-lint-ignore no-explicit-any
async function recordAuditOpen(service: any, auditId: string, userAgent: string): Promise<void> {
  try {
    if (BOT_UA_RE.test(userAgent)) return;                 // preview/crawler fetch — not a human open
    const { error } = await service.rpc("bump_audit_open", { p_audit_id: auditId });
    if (error) console.warn("[render-audit-report] open-tracking skipped:", error.message);
  } catch (e) {
    console.warn("[render-audit-report] open-tracking error (non-fatal):", e instanceof Error ? e.message : e);
  }
}

/* ══ THE REPORT VIEW LOG (2026-11-22, docs/campaign-performance.md) ══════════════════════════════════════════════════
   Every public (non-preview) load is one report_views row, bots INCLUDED but marked (src/lib/engagementBots.ts), so the
   campaign table can count people and still show how many previews it left out. The page then carries a few bytes of
   script that ping track-engagement once: a page whose script ran is a real browser, however fast after the send.
   NEVER throws, NEVER blocks the report: any failure = no row, no ping, the page as before. */
// deno-lint-ignore no-explicit-any
async function logReportView(service: any, auditId: string, userAgent: string): Promise<string | null> {
  try {
    const { data, error } = await service.rpc("log_report_view", { p_audit_id: auditId, p_user_agent: userAgent, p_bot_reason: botReasonFor(userAgent) });
    if (error) { console.warn("[render-audit-report] view log skipped:", error.message); return null; }
    return typeof data === "string" && UUID_RE.test(data) ? data : null;
  } catch (e) {
    console.warn("[render-audit-report] view log error (non-fatal):", e instanceof Error ? e.message : e);
    return null;
  }
}

/** The page's ping, placed before the LAST </body>. No id = the page unchanged. */
function withViewPing(html: string, supabaseUrl: string, viewId: string | null): string {
  if (!viewId) return html;
  const u = `${supabaseUrl}/functions/v1/track-engagement?ping=${viewId}`;
  const s = `<script>(function(){try{var u=${JSON.stringify(u)};if(navigator.sendBeacon){navigator.sendBeacon(u)}else{fetch(u,{method:"POST",mode:"no-cors",keepalive:true})}}catch(e){}})()</script>`;
  const at = html.lastIndexOf("</body>");
  return at < 0 ? html + s : html.slice(0, at) + s + html.slice(at);
}

Deno.serve(async (req) => {
  try {
    const url = new URL(req.url);
    /* ══ REPORT STYLE (Paul, 2026-11-15; src/lib/reportBrand.ts) ═══════════════════════════════════════════════════════
       brand=leadfinderos = the request came in on the LeadFinderOS address (V1's functions/r/[slug].ts). There, every refusal
       is the LeadFinderOS page (never another brand's), and ONLY a LeadFinderOS-style report is served: a Findable client's
       report is refused, so the brands never cross. The style itself is the lead's campaign's, read at render time below. */
    const lfosHost = url.searchParams.get(LFOS_BRAND_PARAM) === LFOS_BRAND_VALUE;
    const no = (msg: string): Response => lfosHost ? htmlResponse(renderLeadfinderUnavailable(msg), 404) : unavailable(msg);
    // Accept ?slug=… or a trailing path segment (…/render-audit-report/<slug>).
    const rawSlug = (url.searchParams.get("slug") || url.pathname.split("/").filter(Boolean).pop() || "").trim();
    /* WEBSITE CHECK PAGE (src/lib/siteCheckReport.ts): the SAME audit link with a "-check" suffix. Strip it, resolve the audit as always. */
    const checkSlug = splitCheckSlug(rawSlug);
    const wantCheck = checkSlug !== null;
    const slug = wantCheck ? checkSlug : rawSlug;
    if (!slug) return no("No report specified.");

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    const service = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

    /* ══ THE NO-AUDIT WEBSITE CHECK LINK (2026-12-07, feat/secure-sites-pipeline) ═══════════════════════════════════════
       /r/<8-char lead code>-check → the lead's own site-check row (lead_crawl_checks.check_code). No audit is read, so there is no
       AI block, and no audit open to count (an open needs an audit id). Same refusals as the audit-based page: not a LeadFinderOS-host
       link, not a paying client, not a prospect-only country, and nothing to say = a dead link. Findings only from stored site risk. */
    if (wantCheck && isLeadCheckCode(slug)) {
      if (lfosHost) return no("This report link is no longer valid.");
      const { data: row } = await service.from("lead_crawl_checks").select("lead_id, site_risk_findings, site_risk_at").eq("check_code", slug.toLowerCase()).maybeSingle();
      const r = row as { lead_id?: string | null; site_risk_findings?: unknown; site_risk_at?: string | null } | null;
      if (!r?.lead_id) return no("This report link is no longer valid.");
      const { data: ld } = await service.from("outreach_leads").select("business_name, derived_town, website, amount_paid, country, address, campaign_id").eq("id", r.lead_id).maybeSingle();
      const l = ld as { business_name?: string | null; derived_town?: string | null; website?: string | null; amount_paid?: unknown; country?: string | null; address?: string | null; campaign_id?: string | null } | null;
      if (!l || (Number(l.amount_paid ?? 0) || 0) > 0 || prospectOnlyLead(l)) return no("This report link is no longer valid.");
      if (l.campaign_id) {
        const { data: camp } = await service.from("campaigns").select("report_style").eq("id", l.campaign_id).maybeSingle();
        if (reportStyleOf(camp as { report_style?: string | null } | null) === "leadfinderos") return no("This report link is no longer valid.");
      }
      const checkedAt = String(r.site_risk_at ?? "");
      const checkedIso = checkedAt || new Date().toISOString();
      const lines = siteCheckLines(r.site_risk_findings as never ?? null, checkedIso);
      if (!lines.length) return no("There is no website check to show for this business.");
      const d = checkedAt ? new Date(checkedAt) : new Date();
      return htmlResponse(renderSiteCheckHtml({
        businessName: l.business_name ?? "", town: String(l.derived_town ?? "").trim(), domain: domainOf(String(l.website ?? "")),
        lines, problemCount: siteCheckLines(r.site_risk_findings as never ?? null, checkedIso, 99).length, ai: null,
        dateLabel: d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }),
      }), 200);
    }

    /* 1) Resolve the audit id.
       A UUID path segment IS the audit id, resolved directly — every pitch link ever sent is that
       form (64 of them) and must never stop working.
       Otherwise the slug must END in the 8-hex audit code; the business-name part is cosmetic and is
       NOT matched. That is the security fix: this used to look the slug up by exact string, so the
       bare slugified name resolved and /a/dan-electrician served that report to anyone who could
       guess a company name. Matching on the code suffix also means renaming a business cannot break
       a link already sent — the stored slug keeps the old name, the code does not change. */
    let auditId: string;
    if (UUID_RE.test(slug)) {
      auditId = slug;
    } else if (isShortCode(slug)) {
      /* The SHORT link a prospect receives: /r/<code> → ai_audits.short_code. Unguessable (a random
         code, not the id or the name), unique in the DB. A miss is an ordinary dead link, refused the
         same way a bad code suffix is — no sentinel, nothing echoed back. */
      const { data: bySc } = await service
        .from("ai_audits").select("id").eq("short_code", slug.toLowerCase()).maybeSingle();
      const scId = (bySc as { id?: string } | null)?.id ?? null;
      if (!scId) return no("This report link is no longer valid.");
      auditId = scId;
    } else {
      const code = auditCodeFromSlug(slug);
      // No code → a bare name, or junk. Either way there is nothing to resolve.
      if (!code) return no("This report link is no longer valid.");
      const { data: reps } = await service
        .from("business_reports")
        .select("audit_id")
        .like("slug", `%-${code}`).eq("status", "published").limit(2);
      const matches = (reps ?? []) as Array<{ audit_id: string | null }>;
      /* Exactly one, or nothing. On a code collision we refuse rather than pick: handing someone a
         stranger's report would be far worse than a dead link. See the note in reportSlug.ts. */
      if (matches.length !== 1 || !matches[0].audit_id) {
        if (matches.length > 1) console.error(`[render-audit-report] code ${code} matched ${matches.length} reports — refusing to guess.`);
        return no("This report doesn’t exist or isn’t published.");
      }
      auditId = matches[0].audit_id as string;
    }

    // 2) audit_id → ai_audits (business context for the report copy).
    const { data: audit } = await service
      .from("ai_audits")
      // lead_id joins the payment check below: a client must never open their own report to a
      // cheaper founder offer.
      // baseline_target_runs decides the website section: graded for a paid baseline, plain issues
      // for everything a prospect sees before paying (seoStyleForAudit).
      // audit_purpose decides the one purpose refused below (the weekly check). Measurement audits ARE
      // served as client reports since 15634d49 (Paul, 2026-09-18).
      .select("id, short_code, business_name, business_type, location_text, specialism, website, has_website, is_market, lead_id, baseline_target_runs, is_measurement, audit_purpose, created_at, business_address, business_scope, country")
      .eq("id", auditId).maybeSingle();
    if (!audit) return no("Audit not found.");
    // Every non-market audit is rendered as the same client-facing report, whether it contains a
    // single audit run or a multi-run measurement. Operator controls exist only in the SPA.
    /* ⛔ THE PUBLIC RENDERER REFUSES MARKET AUDITS. This is the one an outsider could reach with a
       URL, so it refuses the same way it refuses a missing audit — no error page, no sentinel name
       echoed back. A market audit has no business, so there is nothing here to show anybody.
       Reads the column, never the name. */
    if ((audit as { is_market?: boolean }).is_market === true) {
      console.log(`[render-audit-report] REFUSED market audit ${audit.id}: no business attached.`);
      return no("No report for this audit.");
    }
    /* ⛔ THE WEEKLY VISIBILITY CHECK IS NEVER A CLIENT REPORT (Admin control centre, release 4,
       2026-09-30). It is Paul's directional monitoring — often a partial set, one run — and a client who
       reached its link could read it as their guarantee result. Refused exactly like a market audit.
       Keyed on the stored purpose, the one marker. Nothing else changes: every other audit renders as
       before. */
    /* The quarterly named re-check (2026-11-15) is internal in exactly the same way. */
    if ([WEEKLY_CHECK_AUDIT_PURPOSE, NAMED_RECHECK_AUDIT_PURPOSE].includes(String((audit as { audit_purpose?: string | null }).audit_purpose ?? ""))) {
      console.log(`[render-audit-report] REFUSED weekly check ${audit.id}: internal monitoring.`);
      return no("No report for this audit.");
    }

    // 3) latest run for the audit.
    const { data: run } = await service
      .from("ai_audit_runs")
      .select("id, audit_id, run_number, status, mention_rate, results, created_at")
      .eq("audit_id", audit.id).order("run_number", { ascending: false }).limit(1).maybeSingle();
    if (!run) return no("No audit run yet for this business.");

    /* 4) queue rows across ALL runs of the audit. A Full Measurement asks each question over several
       runs; buildReportData groups by question and aggregates across them so "named X of Y" is the
       real frequency (questions × scored engines × runs), not one lucky ask. For a single-run audit
       this is just that one run's rows — identical to before. */
    /* Every run's id AND status/created_at: the ids scope the queue read, the statuses decide
       whether the measurement is still going (below). */
    const { data: allRuns } = await service
      .from("ai_audit_runs").select("id, status, created_at").eq("audit_id", audit.id);
    const runRows = (allRuns ?? []) as Array<{ id: string; status: string; created_at: string }>;
    const runIds = runRows.map((r) => r.id);
    const { data: qrows } = await service
      .from("ai_audit_queue")
      .select("id, question, status, result, updated_at")
      .in("run_id", runIds.length ? runIds : [run.id]).order("created_at", { ascending: true });
    const queueRows = (qrows ?? []) as QueueRow[];

    /* ── THE LEAD, READ ONCE, FOR TWO FACTS ─────────────────────────────────────────────────────
       (a) `amount_paid` — does this reader get the offer (CLAUDE.md §6: paid = amount_paid > 0).
       (b) `website` + `place_id` — the website slot's THREE-WAY answer (2026-09-13). The audit's own
           website column is a snapshot copied from the lead at creation, and for AD Locksmithing it
           was blank because Google never resolved the business, so the report told a firm WITH a
           site that we would build them one. Now: a site on the audit OR the lead → true; no site
           but a place_id → Google was consulted and returned none → false; no place_id → nobody
           ever looked → null, and the report says nothing about their website.
       Fully guarded: a failed read leaves amountPaid 0 (the offer shows — a prospect seeing no
       offer is a lost sale) and the website unknown (silence, never a guess). */
    let leadBaselineAuditId: string | null = null;
    let leadRemeasureAuditId: string | null = null;
    let leadRemeasureDue: string | null = null;
    /* The stored website check, in plain terms, for the redesigned pages. No score number (team-only by rule). */
    let websiteSection: WebsiteSection = { state: "not_checked", issues: [] };
    let amountPaid = 0;
    let leadWebsite = "";
    let leadPlaceId: string | null = null;
    /* Australia (prospect-only, src/lib/prospectOnly.ts): read from the lead's country / address. */
    let leadProspectOnly = false;
    /* The client's own services and areas (client record), for the baseline's website score. */
    let leadServices: string[] = [];
    let leadAreas: string[] = [];
    let readability: AiReadability | null = null;
    let reportStyle: ReportStyle = "findable";
    const leadId =(audit as { lead_id?: string | null }).lead_id ?? null;
    if (leadId) {
      const { data: svc } = await service.from("outreach_leads").select("services_included, service_areas").eq("id", leadId).maybeSingle();
      const asList = (v: unknown) => Array.isArray(v) ? v.map(String).filter(Boolean) : [];
      leadServices = asList((svc as { services_included?: unknown } | null)?.services_included);
      leadAreas = asList((svc as { service_areas?: unknown } | null)?.service_areas);
      const { data: lead } = await service
        /* ⚠️ baseline_audit_id / remeasure_audit_id ARE READ FOR ONE REASON: the three clients who
           paid before audit_purpose existed (2026-09-12) carry NULL on their baseline rows, and the
           lead claiming an audit is the only evidence those are paid baselines. Both columns are set
           by DB triggers and are immutable once set (src/lib/reportKind.ts). */
        .from("outreach_leads").select("amount_paid, website, place_id, baseline_audit_id, remeasure_audit_id, country, address, remeasure_due_date, campaign_id").eq("id", leadId).maybeSingle();
      const l = lead as { amount_paid?: unknown; website?: string | null; place_id?: string | null; baseline_audit_id?: string | null; remeasure_audit_id?: string | null; country?: string | null; address?: string | null; remeasure_due_date?: string | null; campaign_id?: string | null } | null;
      /* The report style follows the lead's campaign NOW (reportBrand.ts): a failed read is Findable, the default. */
      if (l?.campaign_id) {
        const { data: camp } = await service.from("campaigns").select("report_style").eq("id", l.campaign_id).maybeSingle();
        reportStyle = reportStyleOf(camp as { report_style?: string | null } | null);
      }
      leadRemeasureDue = l?.remeasure_due_date ? String(l.remeasure_due_date) : null;
      leadProspectOnly = prospectOnlyLead(l);
      amountPaid = Number(l?.amount_paid ?? 0) || 0;
      leadWebsite = String(l?.website ?? "").trim();
      leadPlaceId = l?.place_id ? String(l.place_id) : null;
      leadBaselineAuditId = l?.baseline_audit_id ? String(l.baseline_audit_id) : null;
      leadRemeasureAuditId = l?.remeasure_audit_id ? String(l.remeasure_audit_id) : null;
    }
    const lfos = reportStyle === "leadfinderos";
    /* ⛔ The LeadFinderOS address serves only LeadFinderOS-style reports (a Findable client's report is not shown there). */
    if (lfosHost && !lfos) return no("This report link is no longer valid.");
    const auditWebsite = String(audit.website ?? "").trim();
    const ownWebsite = auditWebsite || leadWebsite;
    /* The website check page. Findings come ONLY from the lead's stored site risk (high / medium); the AI line only from a model the caller passes. */
    let openCounted = false;
    const renderCheck = async (ai: import("../../../src/lib/siteCheckReport.ts").SiteCheckAi | null): Promise<Response> => {
      if (lfos || amountPaid > 0 || leadProspectOnly || !leadId) return no("This report link is no longer valid.");
      const { data: sr } = await service.from("lead_crawl_checks").select("site_risk, site_risk_findings, site_risk_at").eq("lead_id", leadId).maybeSingle();
      const stored = (sr as { site_risk_findings?: unknown } | null)?.site_risk_findings as never ?? null;
      const checkedAt = String((sr as { site_risk_at?: string | null } | null)?.site_risk_at ?? "");
      const checkedIso = checkedAt || new Date().toISOString();
      const lines = siteCheckLines(stored, checkedIso);
      const problemCount = siteCheckLines(stored, checkedIso, 99).length;
      if (!lines.length && !ai) return no("There is no website check to show for this business.");
      if (!openCounted && url.searchParams.get("preview") !== "1") {
        await recordAuditOpen(service, audit.id, req.headers.get("user-agent") ?? "");
        await logReportView(service, audit.id, req.headers.get("user-agent") ?? "");
      }
      const d = checkedAt ? new Date(checkedAt) : new Date();
      return htmlResponse(renderSiteCheckHtml({
        businessName: audit.business_name ?? "", town: String(audit.location_text ?? "").trim(), domain: domainOf(ownWebsite),
        lines, problemCount, ai, dateLabel: d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }),
      }), 200);
    };
    /* No lead (a wizard audit): the operator answered the website question themselves, so the
       stored boolean IS a real answer and is used as given. */
    const hasWebsite: boolean | null = ownWebsite
      ? true
      : leadId
        ? (leadPlaceId ? false : null)
        : ((audit as { has_website?: unknown }).has_website === true ? true
          : (audit as { has_website?: unknown }).has_website === false ? false : null);

    // 5) build the report data with the SHARED logic (identical to the in-app report), then render.
    const data = buildReportData(queueRows, run as RunRow, {
      businessName: audit.business_name ?? "",
      businessType: audit.business_type ?? "",
      locationText: audit.location_text ?? "",
      specialisms: audit.specialism ?? "",
      isAggregatorUrl,
      ownWebsite,
      hasWebsite,
      /* The audit's own date decides its scoring method (Google AI in the score from 2026-10-19; older audits unchanged). */
      auditCreatedAt: (audit as { created_at?: string | null }).created_at ?? null,
      /* Graded only for a paid baseline; every prospect-facing report gets the plain issues list. */
      seoStyle: seoStyleForAudit(
        (audit as { baseline_target_runs?: unknown }).baseline_target_runs,
        (audit as { is_measurement?: unknown }).is_measurement,
      ),
    });
    /* No result to show. Still coming (a run in flight, or a Quick check's one automatic retry is due) → "check back
       shortly"; finished without a result → "This check couldn't be completed, ask your contact to run it again"
       (src/lib/quickCheckRetry.ts, Paul 2026-11-16 — the 12 Quick checks whose links said "check back shortly" for ever). */
    if (!data && wantCheck) return await renderCheck(null);
    if (!data) {
      const anyInFlight = runRows.some((r) => ["pending", "queued", "running", "processing"].includes(String(r.status)));
      let newerAudit = false;
      if (!anyInFlight && leadId) {
        const { data: newer } = await service.from("ai_audits").select("id").eq("lead_id", leadId)
          .gt("created_at", String((audit as { created_at?: string | null }).created_at ?? "")).limit(1);
        newerAudit = Array.isArray(newer) && newer.length > 0;
      }
      const verdict = anyInFlight ? null : healVerdict({
        audit: audit as never, runs: runRows.map((r) => ({ status: r.status, results: r.id === run.id ? (run as { results?: Record<string, unknown> | null }).results ?? null : null })),
        rows: queueRows as unknown as HealRow[], newerAudit, nowMs: Date.now(),
      });
      return no(unavailableWords({ anyInFlight, verdict }));
    }

    /* ── STILL MEASURING? (2026-09-13) ─────────────────────────────────────────────────────────
       AD Locksmithing's report read "4 of 12 answers" while run 3 was going and "5 of 18" twenty
       minutes later, with nothing on the page saying it was partial. While a run is genuinely in
       flight the renderer withholds every figure and says how many runs are done, and this response
       is NOT cached — a two-minute CDN cache on a page that changes every few minutes is how an
       early open stays wrong after the run has finished. Same predicate the free-check sender uses
       to decide when to email, so the link and the email agree (including the stall release). */
    const state = measuringState(runRows, (audit as { baseline_target_runs?: unknown }).baseline_target_runs);
    if (state.measuring) data.measuring = { runsDone: state.runsDone, runsTarget: state.runsTarget };
    if (wantCheck && state.measuring) return await renderCheck(null);

    /* ══ PAID BASELINE / REMEASUREMENT — THE PERCENTAGE-FIRST TOP ═══════════════════════════════
       Set ONLY for those two client documents (src/lib/reportKind.ts, a positive allowlist on the
       recorded purpose, with the lead's immutable claim covering the legacy NULL rows). Every other
       report — Discovery, hook, free check, ordinary re-audit, market — leaves it undefined and
       renders byte-identically to before. */
    const kind = paidReportKind({
      auditId: audit.id,
      auditPurpose: (audit as { audit_purpose?: string | null }).audit_purpose ?? null,
      leadBaselineAuditId,
      leadRemeasureAuditId,
    });
    if (kind) data.paidSummary = kind;

    /* ⛔ PROSPECT-ONLY COUNTRY (Australia, 2026-10-21): no offer, no sign-up link, no price anywhere on the page. */
    data.prospectOnly = leadProspectOnly;
    data.showOffer = !leadProspectOnly && showOffer({ auditId: audit.id, amountPaid });

    /* ── WHERE THE OFFER BUTTON GOES ────────────────────────────────────────────────────────────
       ⛔ THE ONBOARDING FLOW, NOT STRIPE. It used to be a raw Stripe Payment Link, which skipped the
       serve gate AND left the payment invisible: stripe-webhook's Findable branch is keyed on
       `metadata.onboarding_id`, and a static link cannot carry a per-payer row id, so nothing was
       marked paid, no lead was updated and no baseline started. Through the flow it becomes
       questionnaire -> findable-checkout -> stripe-webhook, which records all three.

       ⛔ NO LEAD, NO LINK, AND THAT IS THE PRICE GUARD. offerPriceForLead charges the FULL £99 for
       `no_lead`, so a button without one would advertise £19.99 and charge £99. Same for an
       unconfigured origin: a relative or wrong-host link is worse than no button, which is why
       resolveSiteOrigin() has no fallback. Either missing → offerUrl stays null → the offer
       renders its copy and guarantee with no button, and Email us / WhatsApp us still work.

       ⚠️ SAME BUILDER AS THE LIVE onboarding_followup TEMPLATE (_shared/onboarding-followup.ts), so
       the URL shape lives in exactly one place — and that shape is proven: three of those links were
       sent and opened on 28 July. */
    const offerOrigin = resolveSiteOrigin();
    data.offerUrl = leadId && offerOrigin && !leadProspectOnly
      ? onboardingUrl(offerOrigin, leadId, audit.business_name ?? null)
      : null;
    if (data.showOffer === true && !data.offerUrl) {
      console.warn(
        `[render-audit-report] audit ${audit.id}: offer shown WITHOUT a button — `
        + `${!leadId ? "no lead_id on the audit" : `${ORIGIN_ENV} not configured`}`,
      );
    }

    /* "View online" footer link — the short /r/<code> a prospect gets everywhere else, falling back
       to the UUID /report/ form only if a code is somehow absent (backfill + insert trigger mean it
       never is). See shareUrlFor and reportSlug.ts. */
    const auditShortCode = (audit as { short_code?: string | null }).short_code ?? null;
    data.shareUrl = auditShortCode ? shortReportUrl(auditShortCode) : shareUrlFor(supabaseUrl, audit.id);
    /* LeadFinderOS style: its own address, and no Findable offer / sign-up of any kind. */
    if (lfos) {
      if (auditShortCode) data.shareUrl = lfosReportUrl(auditShortCode);
      data.showOffer = false;
      data.offerUrl = null;
    }
    /* The prospect's own site as a bare host, for the quick report's site card. An aggregator page (a Facebook
       or directory listing) is not their website, so it never names one. */
    if (ownWebsite && !isAggregatorUrl(ownWebsite)) {
      try {
        const u = new URL(/^https?:\/\//i.test(ownWebsite) ? ownWebsite : `https://${ownWebsite}`);
        data.siteHost = u.hostname.replace(/^www\./i, "") || null;
      } catch { /* an unparseable address names nothing */ }
    }
    /* THE HOMEPAGE PICTURE (2026-10-23). READ-ONLY: opening a report never takes a picture (site-shot does that, from the audit queue). A
       finished picture is shown only when it is of the very website this report is about (its source host equals the report's host), and
       its link is minted fresh here — short-lived, from the private bucket. Anything else, or any failure, leaves the neutral site card. */
    if (leadId && data.siteHost) {
      try {
        const { data: shotRow } = await service.from("lead_site_shots").select("status, path, shot_at, source_url").eq("lead_id", leadId).maybeSingle();
        const srcHost = shotRow?.source_url ? new URL(String(shotRow.source_url)).hostname.replace(/^www\./i, "") : "";
        if (shotRow?.status === "ok" && shotRow.path && shotRow.shot_at && srcHost && srcHost.toLowerCase() === data.siteHost.toLowerCase()) {
          const { data: signed } = await service.storage.from(SITE_SHOT_BUCKET).createSignedUrl(String(shotRow.path), 7200);
          if (signed?.signedUrl) { data.siteShotUrl = signed.signedUrl; data.siteShotAt = String(shotRow.shot_at); }
        }
      } catch { /* a picture is never worth a failed report */ }
    }

    /* ── WHAT'S STOPPING AI READING YOUR SITE + the Request-a-call button (2026-09-16) ────────────
       The faults come from the lead's STORED crawl-check (crawl-check writes lead_crawl_checks); we
       render buildFaultLines from its signals. A site that couldn't be fetched yields no faults, so
       the section is absent (Paul's rule). auditId + requestCallUrl arm the POST form — recipient and
       phone are derived server-side by request-call from this id alone. */
    data.auditId = audit.id;
    data.requestCallUrl = `${supabaseUrl}/functions/v1/request-call`;
    // Prefer the crawl attached to this exact run. This covers standalone audits and keeps a
    // lead's newer crawl from leaking into an older/different audit. Unavailable crawls are
    // intentionally represented by silence; no findings are invented.
    const runCrawl = (run.results as { crawl_check?: StoredCrawl } | null)?.crawl_check;
    if (runCrawl?.status === "complete" && (runCrawl.version ?? 0) >= CRAWL_CHECK_VERSION && runCrawl.signals) {
      // A current crawl completed: the quick report may say truthfully that it found nothing.
      if (!runCrawl.signals.fetchFailed) data.siteChecked = true;
      const faults = buildFaultLines(runCrawl.signals);
      if (faults.length) data.crawlFaults = faults;
    }
    /* ── "I HAD A LOOK AT YOUR WEBSITE TOO" (deep crawl, Phase 1 — 2026-09-22) ────────────────────
       The evidence findings for the report block, read under the SAME freshness window the faults
       use and under their OWN version. A crawl with no evidence key (every row written before this,
       and every deliberately shallow crawl) yields [], the field is left unset, and the report
       renders exactly what it rendered yesterday.
       ⛔ TIER A AND B BOTH SHOW HERE, and that is the difference between this and the message. The
       message takes Tier A only, because it has one shot at somebody who did not ask. The report is
       being read by somebody who opened it, so a supporting finding earns its place — but a Tier C
       one (a noindex on a privacy page) never does, because it is not a problem. */
    const evidenceOf = (stored: StoredCrawl | null | undefined, atMs: number) =>
      usableSiteEvidence(stored, atMs, CRAWL_FRESH_MS).filter((f) => f.tier === "A" || f.tier === "B");
    const runEvidence = runCrawl?.status === "complete"
      ? evidenceOf(runCrawl, runCrawl.checked_at ? new Date(runCrawl.checked_at).getTime() : Date.now())
      : [];
    if (runEvidence.length) data.siteEvidence = runEvidence;
    /* THE CONTENT & TRUST ISSUES (2026-10-11, src/lib/contentTrust.ts): the run's own crawl first, under the
       same freshness window; the report shows the top five beside the technical faults. A row without the
       block (every crawl before today) yields nothing and the report renders as it did. */
    if (runCrawl?.status === "complete" && (runCrawl.version ?? 0) >= CRAWL_CHECK_VERSION
      && (Date.now() - (runCrawl.checked_at ? new Date(runCrawl.checked_at).getTime() : Date.now())) < CRAWL_FRESH_MS) {
      const runIssues = reportContentIssues(runCrawl.contentTrust);
      if (runIssues.length) data.contentIssues = runIssues;
    }
    if (leadId) {
      const { data: cc } = await service
        .from("lead_crawl_checks").select("result, created_at")
        .eq("lead_id", leadId).order("created_at", { ascending: false }).limit(1).maybeSingle();
      const fresh = !!cc && (Date.now() - new Date((cc as { created_at: string }).created_at).getTime()) < 30 * 86_400_000;
      const stored = (cc as { result?: StoredCrawl } | null)?.result;
      /* ⛔ ONLY v2+ RESULTS RENDER. Pre-v2 rows were fetched as GPTBot (a training crawler) and can
         carry FALSE findings (a legitimate GPTBot block read as "client-rendered"). We ignore them
         and re-populate below rather than show a diagnosis we no longer trust (Paul, 2026-09-16). */
      const currentVer = (stored?.version ?? 1) >= CRAWL_CHECK_VERSION;
      const sig = stored?.signals;
      if (fresh && currentVer && sig) {
        if (!sig.fetchFailed) data.siteChecked = true;
        const faults = buildFaultLines(sig);
        if (faults.length && !data.crawlFaults) data.crawlFaults = faults;
      }
      // Same lead-level fallback for the evidence: the run's own crawl first, this only if it had none.
      if (!data.siteEvidence?.length && cc) {
        const leadEvidence = evidenceOf(stored, new Date((cc as { created_at: string }).created_at).getTime());
        if (leadEvidence.length) data.siteEvidence = leadEvidence;
      }
      // …and the content & trust issues, the same way (run first, then the fresh lead row).
      if (!data.contentIssues?.length && fresh && currentVer) {
        const leadIssues = reportContentIssues(stored?.contentTrust);
        if (leadIssues.length) data.contentIssues = leadIssues;
      }
      /* ⛔ THE ONE WEBSITE CHECK (2026-10-15, src/lib/websiteCheck.ts). A lead's report says what the lead's ONE stored
         check says — the same issues the call script, the Inbox and the lead's audit show — so it REPLACES the three
         older picks above (the run's quick-crawl faults, the evidence tiers, the content issues). Serious issues only
         (high / medium), each the issue's title + what was seen. A clean check says so; no row keeps the old path. */
      const wc = cc ? websiteCheckFor({ result: stored as never, created_at: (cc as { created_at: string }).created_at }, { website: ownWebsite ?? null, audience: "client" }) : null;
      if (wc) websiteSection = websiteSectionFromCheck(wc);
      /* "How easy your website is for AI to read" — the baseline's website score (aiReadability.ts), from this same check. */
      const targeted = String((audit as { audit_purpose?: string | null }).audit_purpose ?? "") === "targeted";
      if (wc && (kind === "baseline" || targeted)) readability = readabilityFromCheck(wc, stored as never, { services: leadServices, areas: leadAreas, town: audit.location_text ?? null });
      if (wc && (wc.state === "issues" || wc.state === "clean")) {
        data.siteChecked = true;
        const lines = wc.serious.map((i) => ({ title: issueLine(i), detail: i.saw, minor: i.severity !== "high", kind: i.id as never }));
        if (lines.length) data.crawlFaults = lines; else delete data.crawlFaults;
        delete data.siteEvidence;
        delete data.contentIssues;
      }
      /* Background-populate when there's no fresh CURRENT-version check and they have a real site, so
         the section is there on the next open. Fire-and-forget via waitUntil — never blocks this
         render (it would add the crawl's ~5-12s to the page). crawl-check's internal branch accepts
         CRON_SECRET. */
      if ((!fresh || !currentVer) && ownWebsite) {
        // deno-lint-ignore no-explicit-any
        const rt = (globalThis as any).EdgeRuntime;
        const fire = () => fetch(`${supabaseUrl}/functions/v1/crawl-check`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "apikey": serviceKey,
            "Authorization": `Bearer ${serviceKey}`,
            "x-internal-job": "1",
            "x-cron-secret": Deno.env.get("CRON_SECRET") ?? "",
          },
          body: JSON.stringify({ lead_id: leadId }),
        }).then(() => {}).catch(() => {});
        if (rt && typeof rt.waitUntil === "function") rt.waitUntil(fire());
      }
    }
    // Genuine render succeeded → record the open (non-bot only). Awaited but fully guarded, so a
    // tracking failure can never break the report the visitor came for.
    /* ⛔ THE APP'S OWN OPENS ARE NOT PROSPECT OPENS (2026-09-28). Every "Open report" button inside
       LeadFinderOS adds preview=1 (the findable.live proxies pass it through). first_opened_at is set
       ONCE, so a salesperson checking the report before sending it used to take the prospect's first
       open for ever. What counts as an open: a non-bot load of the public report WITHOUT preview=1.
       Anyone can append the flag, which can only UNDER-count — never invent an open. */
    let viewId: string | null = null;
    if (url.searchParams.get("preview") !== "1") {
      await recordAuditOpen(service, audit.id, req.headers.get("user-agent") ?? "");
      viewId = await logReportView(service, audit.id, req.headers.get("user-agent") ?? "");
      openCounted = true;
    }
    const page = (html: string) => withViewPing(html, supabaseUrl, viewId);
    /* ══ THE REDESIGNED CLIENT PAGES (2026-11-11) ═══════════════════════════════════════════════════════
       Discovery -> opportunity report; paid baseline -> baseline report; a complete six-answer hook -> hook
       report. PRESENTATION ONLY: they read the same stored answers (counts), never a score, and never run the
       audit. Anything measuring / name-unjudgeable / the day-28 re-measure keeps the classic page, and
       ?design=classic always shows it. See src/lib/reportDesign.ts + reportOpportunity.ts. */
    /* ══ LEADFINDEROS STYLE (src/lib/leadfinderReport.ts): always its own page, built from the same model; never the classic
       Findable page, never ?design=classic. A hook (three searches or fewer) shows each search; a longer audit shows them all. */
    if (lfos && data.measuring) {
      return htmlResponse(page(renderLeadfinderMeasuring(audit.business_name ?? "", data.generatedAtLabel, data.measuring.runsDone, data.measuring.runsTarget)), 200, { noStore: true });
    }
    /* A prospect re-check (3 searches, asked 3 times each) is judged per search like a Discovery, never as a hook. */
    const isRecheckAudit = isRecheckPurpose((audit as { audit_purpose?: string | null }).audit_purpose);
    const lfosKind = isRecheckAudit || new Set(queueRows.map((r) => r.question.trim())).size > 3 ? "opportunity" as const : "hook" as const;
    const designKind = lfos ? lfosKind : chooseReportDesign({
      auditPurpose: (audit as { audit_purpose?: string | null }).audit_purpose ?? null,
      paidKind: kind,
      hookComplete: data.hook?.shape === "six" && !!data.hook.score,
      measuring: !!data.measuring,
      nameNotJudgeable: data.nameNotJudgeable === true,
      classic: url.searchParams.get("design") === "classic",
    });
    /* The website check wants the answers' model even for a page that keeps the classic design (a hook / AI check is classic): build it as a hook
       (the few searches) only to read who AI named. A measuring or name-unjudgeable audit has nothing to say, so it gets no model. */
    const modelKind = designKind ?? (wantCheck && !data.measuring && data.nameNotJudgeable !== true ? "hook" as const : null);
    if (modelKind) {
      try {
        const bizName = audit.business_name ?? "";
        const trade = audit.business_type ?? "";
        const town = audit.location_text ?? "";
        const nctx = { businessName: bizName, trade: trade || null, town: town || null };
        /* Which verdict rules (src/lib/auditVerdict.ts, docs/AUDIT_RULES.md): v2 for an audit made after v2 shipped or a
           re-scored copy; the old rule for every audit before, so a link already sent keeps its page. */
        const { data: crawlRuns } = await service
          .from("ai_audit_runs").select("run_number, crawl:results->crawl_check, rules:results->report_rules").eq("audit_id", audit.id).order("run_number", { ascending: true });
        const rules = auditRulesFor({ createdAt: (audit as { created_at?: string }).created_at ?? null, runRules: ((crawlRuns ?? []) as Array<{ rules?: unknown }>).map((r) => r.rules) });
        /* v2: a FAILED queue row is kept (its empty answers make the search "re-run needed", never a verdict). */
        const oppRows: OppRow[] = queueRows.filter((r) => r.status === "done" || r.result || (rules >= 2 && r.status === "failed")).map((r) => ({ question: r.question, result: r.result as unknown as Record<string, unknown> | null }));
        const questions = [...new Set(oppRows.map((r) => r.question.trim()))];
        /* A standalone audit (no lead) has no lead-level check: use the website check stored with its own run. */
        if (websiteSection.state === "not_checked" && runCrawl?.status === "complete") {
          websiteSection = websiteSectionFromCheck(websiteCheckFor({ result: runCrawl as never, created_at: runCrawl.checked_at ?? new Date().toISOString() }, { website: ownWebsite || null, audience: "client" }));
        }
        /* No website at all (Google was asked and found none): the page says so and pitches "a site AI can read". */
        if (!ownWebsite && hasWebsite === false) websiteSection = { state: "no_website", issues: [] };
        /* The website check's services, from whichever run stored one (a Discovery's crawl sits on run 1). Without one the
           "service on your website" test is skipped rather than guessed. */
        // deno-lint-ignore no-explicit-any
        const crawl = ((crawlRuns ?? []) as any[]).map((r) => r.crawl).find((c) => Array.isArray(c?.insights?.services) && c.insights.services.length) ?? null;
        const services = crawl ? (crawl.insights.services as Array<{ name?: string; coverage?: string }>).map((x) => ({ name: String(x.name ?? ""), dedicated: x.coverage === "dedicated" })) : [];
        const pageUrls: string[] = crawl ? ((crawl.signals?.checkedPages ?? []) as Array<{ url?: string }>).map((x) => String(x.url ?? "")) : [];
        const octx: OppContext = {
          businessName: bizName, services, pageUrls, town,
          siteText: crawl ? [bizName, trade, ...services.map((x) => x.name), ...pageUrls].join(" ").toLowerCase() : undefined,
          areas: theirAreas({ locationText: town, pageUrls, questions, fromDiscovery: true }),
          isDirectoryHost: (h: string) => isAggregatorUrl("https://" + h),
          isNamed: (c: unknown) => cellNamed(c as never, nctx),
          isRival: (n: string) => isRealCompetitor(n, town),
          /* v2: the strict name match — exact name, website domain or Google profile; near-names flagged, not counted. */
          rules,
          identity: rules >= 2 ? { name: bizName, domains: ownWebsite ? [ownWebsite] : [], placeIds: leadPlaceId ? [leadPlaceId] : [] } : undefined,
        };
        /* A first-contact report is the few searches of the hook: one answer per AI per search. */
        const hookQs = questions.slice(0, 3);
        const hookRows = modelKind === "hook" ? hookQs.map((q) => oppRows.find((r) => r.question.trim() === q)).filter((r): r is OppRow => !!r) : oppRows;
        const model = buildReportModel(hookRows, octx, {
          kind: modelKind, businessName: bizName, town, dateLabel: data.generatedAtLabel, shareUrl: data.shareUrl,
          website: websiteSection, order: questions, hookQuestions: hookQs, bestCount: 10, readability,
          /* The SAME sign-up door the classic report uses (offerUrl: /onboarding/<slug>/?lead=<id>), only when the offer is shown:
             never to a paying client (showOffer), never in a prospect-only country, never without a lead (no attribution). */
          signupUrl: data.showOffer === true && data.prospectOnly !== true && data.offerUrl ? data.offerUrl : null,
          /* "We check again on <date>": the lead's stored day-28 date. Absent = the page says "in 4 weeks". */
          /* A baseline built from a Discovery is not the client's guarantee baseline: never show the paid client's re-measure date on it. */
          checkAgainLabel: leadRemeasureDue && String((audit as { audit_purpose?: string | null }).audit_purpose ?? "") !== "targeted" ? new Date(leadRemeasureDue).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : undefined,
        });
        /* THE HEADER'S PLACE (Paul, 2026-11-15): what is KNOWN about the business — its town, else its stored address, else
           (nationwide) the country. Never the commonest place in the search list: that put "Clare" on Moments' baseline. */
        const au = audit as { business_address?: string | null; business_scope?: string | null; country?: string | null };
        /* The header says what the audit was SET UP to ask (39 searches x 3 asks), not what came back (94 answers read as 29 x 2). */
        if (modelKind !== "hook" && questions.length > 0 && (crawlRuns ?? []).length > 0) model.planned = { searches: questions.length, asks: (crawlRuns ?? []).length };
        model.place = reportPlaceLabel({ town, address: au.business_address ?? null, scope: au.business_scope ?? null, country: au.country ?? null, fromSearches: model.where });
        /* "Re-check: 3 searches, asked 3 times each" beside the date (src/lib/prospectRecheck.ts). */
        if (isRecheckAudit) model.recheckLabel = recheckLabel(questions.length, Number((audit as { baseline_target_runs?: number | null }).baseline_target_runs ?? RECHECK_RUNS) || RECHECK_RUNS);
        if (wantCheck) {
          const aiTown = String(town).trim() || model.where;
          const aiWhat = tradePhrase(String(trade));
          /* The trade is the SEARCH the lead was found with, not its own word: say it only when the name or site backs it up. */
          const trusted = tradeCorroborated(String(trade), String(bizName), domainOf(ownWebsite));
          return await renderCheck(trusted ? siteCheckAiBlock(model, aiWhat, aiTown) : null);
        }
        if (lfos) {
          model.signupUrl = null;
          return htmlResponse(page(renderLeadfinderReport(model, { print: url.searchParams.get("print") === "1", nameNotJudgeable: data.nameNotJudgeable === true })), 200);
        }
        /* "YOU'RE ALREADY NAMED ON X SEARCHES" (Paul, 2026-11-15; src/lib/alreadyNamed.ts): a rules-v2 baseline opens with the
           searches its Discovery's STORED answers already name it on. Shown once, never re-measured for the client, never part
           of the guarantee: nothing above (the 20 targets, their counts, the frozen day-0 numbers) reads it. Older baselines
           (rules 1, incl. every paid baseline sold before v2) are unchanged. A failed read shows no section. */
        if (modelKind === "baseline" && rules >= 2) {
          try {
            const an = await alreadyNamedForBaseline(service, { id: audit.id, business_name: audit.business_name ?? null, website: ownWebsite || null, lead_id: leadId, created_at: (audit as { created_at: string }).created_at }, questions, { placeId: leadPlaceId });
            if (an) model.alreadyNamed = { dateLabel: an.dateLabel, searches: an.searches };
          } catch (e) {
            console.error("[render-audit-report] already-named read failed (no section shown):", e instanceof Error ? e.message : e);
          }
        }
        return htmlResponse(page(renderReport(model, { print: url.searchParams.get("print") === "1" })), 200);
      } catch (e) {
        // A design that cannot render must never cost the reader their report: fall through to the classic page.
        console.error("[render-audit-report] redesign failed, serving classic:", e instanceof Error ? e.message : e);
        /* ⛔ A LeadFinderOS-style lead must never fall through to the Findable classic page. */
        if (lfos) return no("Something went wrong rendering this report.");
      }
    }
    if (wantCheck) return await renderCheck(null);
    return htmlResponse(page(renderReportHtml(data)), 200, { noStore: !!data.measuring });
  } catch (e) {
    console.error("[render-audit-report] error:", e instanceof Error ? e.message : e);
    const msg = "Something went wrong rendering this report.";
    let onLfos = false;
    try { onLfos = new URL(req.url).searchParams.get(LFOS_BRAND_PARAM) === LFOS_BRAND_VALUE; } catch { /* plain page */ }
    return onLfos ? htmlResponse(renderLeadfinderUnavailable(msg), 404) : unavailable(msg);
  }
});
