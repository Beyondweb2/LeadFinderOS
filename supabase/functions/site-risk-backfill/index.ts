// SITE RISK BACKFILL (2026-12-06, feat/site-risk-check). Gives the leads we ALREADY crawled their "Site risk".
// ⛔ ADMIN ONLY (requireAdmin) or the internal door (CRON_SECRET). Sends nothing to anyone.
// ⛔ PASSIVE: one ordinary GET of each lead's homepage under our own honest crawler name — what a visitor's browser gets —
// plus the free public wordpress.org version lookup. No other paths, no login pages, no scanning, no paid calls.
// Small batches: `limit` (default 15, max 25) leads per call, one site at a time with a pause, newest-first cursor `after`.
// Only leads with a stored website check and a UK country; a lead whose row already has a risk is skipped unless `redo`.
// `dry_run` judges and returns the levels without writing anything.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { refusalBody, requireAdmin } from "../_shared/access.ts";
import { buildSiteRisk, lookupWebRisk, securityHeadersOf, webRiskDiagnostic } from "../_shared/site-risk-fetch.ts";
import { siteRiskColumns, withWebRisk, type SiteRiskStoredFindings } from "../../../src/lib/siteRisk.ts";
import { SITE_CHECK_HEADERS, SITE_FETCH_TIMEOUT_MS } from "../../../src/lib/siteReadIdentity.ts";
import { crawlStartUrl } from "../../../src/lib/crawlUrl.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret, x-internal-job",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const DEFAULT_LIMIT = 15, MAX_LIMIT = 25, PAUSE_MS = 1_200, MAX_BYTES = 600_000;

async function readHome(url: string) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), SITE_FETCH_TIMEOUT_MS);
  const began = Date.now();
  try {
    const res = await fetch(url, { headers: { ...SITE_CHECK_HEADERS }, redirect: "follow", signal: c.signal });
    let html = "";
    if (res.body) {
      const reader = res.body.getReader(); const dec = new TextDecoder("utf-8", { fatal: false }); let total = 0;
      try { while (total < MAX_BYTES) { const { done, value } = await reader.read(); if (done) break; if (value) { total += value.byteLength; html += dec.decode(value, { stream: true }); } } } catch { /* keep what we have */ }
      try { await reader.cancel(); } catch { /* closed */ }
    }
    const ms = Date.now() - began;
    const blocked = (res.headers.get("cf-mitigated") || "").toLowerCase() === "challenge" || res.status === 401 || res.status === 403 || res.status === 429 || /just a moment|attention required|are you a robot/i.test(html.slice(0, 3000));
    return { url, finalUrl: res.url && /^https?:\/\//i.test(res.url) ? res.url : url, responded: true, status: res.status, blocked, html, ms, secHeaders: securityHeadersOf(res.headers) };
  } catch (e) {
    const err = e as Error;
    return { url, finalUrl: url, responded: false, status: 0, blocked: false, html: "", ms: null as number | null, secHeaders: {}, error: err?.name === "AbortError" ? "timeout" : String(err?.message ?? e).slice(0, 200) };
  } finally { clearTimeout(t); }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  try {
    const service = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
    const internal = req.headers.get("x-internal-job") === "1" && (req.headers.get("x-cron-secret") || "") === (Deno.env.get("CRON_SECRET") || "\u0000__unset__");
    if (!internal) {
      const who = await requireAdmin(req, service);
      if (!who.ok) return json(refusalBody(who), who.status);
    }
    const body = await req.json().catch(() => ({})) as { limit?: number; after?: string | null; dry_run?: boolean; redo?: boolean; google_only?: boolean };
    const dry = body.dry_run === true;

    /* GOOGLE-ONLY PASS (2026-12-06): for leads already checked without Google ("not run"), ask Google Web Risk about the domain and merge its
       answer into the stored risk. No request to the site, no re-crawl; one Google call per lead. Needs GOOGLE_WEB_RISK_API_KEY. */
    if (body.google_only === true) {
      const gLimit = Math.max(1, Math.min(50, Math.floor(Number(body.limit) || 40)));
      let gq = service.from("lead_crawl_checks").select("lead_id, url, site_risk_findings, outreach_leads!inner(id, website, country)")
        .in("outreach_leads.country", ["UK", "GB", "United Kingdom"]).not("site_risk", "is", null)
        .or("site_risk_findings->checks->>webRisk.is.null,site_risk_findings->checks->>webRisk.eq.not_run")
        .order("lead_id", { ascending: true }).limit(gLimit);
      if (body.after) gq = gq.gt("lead_id", body.after);
      const { data: gdata, error: gerr } = await gq;
      if (gerr) return json({ ok: false, error: "read_failed", detail: gerr.message }, 500);
      const grows = (gdata ?? []) as unknown as { lead_id: string; url: string | null; site_risk_findings: SiteRiskStoredFindings | null; outreach_leads: { website?: string | null } | { website?: string | null }[] }[];
      const counts = { clear: 0, flagged: 0, no_answer: 0, no_site: 0 };
      for (const r of grows) {
        const lead = Array.isArray(r.outreach_leads) ? r.outreach_leads[0] : r.outreach_leads;
        const site = lead?.website || r.url;
        if (!site) { counts.no_site++; continue; }
        const homeUrl = crawlStartUrl(/^https?:\/\//i.test(site) ? site : `https://${site}`);
        const verdict = await lookupWebRisk(homeUrl);
        const cols = withWebRisk(r.site_risk_findings, new URL(homeUrl).hostname, verdict, new Date().toISOString());
        if (!cols) { counts.no_answer++; continue; }
        if (!dry) {
          const { error: upErr } = await service.from("lead_crawl_checks").update(cols).eq("lead_id", r.lead_id);
          if (upErr) { counts.no_answer++; continue; }
        }
        if (verdict!.threats.length) counts.flagged++; else counts.clear++;
      }
      const lastG = grows.length ? grows[grows.length - 1].lead_id : null;
      return json({ ok: true, google_only: true, dry_run: dry, checked: grows.length, ...counts, ...(counts.no_answer ? { google: webRiskDiagnostic() } : {}), next_after: grows.length >= gLimit ? lastG : null });
    }

    const limit = Math.max(1, Math.min(MAX_LIMIT, Math.floor(Number(body.limit) || DEFAULT_LIMIT)));

    /* UK leads that already have a stored website check. Ordered by lead id so `after` pages through them. */
    let q = service.from("lead_crawl_checks").select("lead_id, url, site_risk, outreach_leads!inner(id, website, country)")
      .in("outreach_leads.country", ["UK", "GB", "United Kingdom"]).order("lead_id", { ascending: true }).limit(limit);
    if (body.after) q = q.gt("lead_id", body.after);
    if (body.redo !== true) q = q.is("site_risk", null);
    const { data, error } = await q;
    if (error) return json({ ok: false, error: "read_failed", detail: error.message }, 500);
    const rows = (data ?? []) as unknown as { lead_id: string; url: string | null; outreach_leads: { website?: string | null } | { website?: string | null }[] }[];

    const done: { lead_id: string; site: string; level: string | null; findings: number; said?: string[] }[] = [];
    let failed = 0;
    for (const r of rows) {
      const lead = Array.isArray(r.outreach_leads) ? r.outreach_leads[0] : r.outreach_leads;
      const site = lead?.website || r.url;
      if (!site) { done.push({ lead_id: r.lead_id, site: "", level: null, findings: 0 }); continue; }
      const homeUrl = crawlStartUrl(/^https?:\/\//i.test(site) ? site : `https://${site}`);
      const home = await readHome(homeUrl);
      const risk = await buildSiteRisk(homeUrl, home);
      if (!risk) { failed++; continue; }
      if (!dry) {
        const { error: upErr } = await service.from("lead_crawl_checks").update(siteRiskColumns(risk)).eq("lead_id", r.lead_id);
        if (upErr) { failed++; continue; }
      }
      done.push({ lead_id: r.lead_id, site: homeUrl, level: risk.level, findings: risk.findings.length, ...(dry ? { said: risk.findings.map((f) => f.text) } : {}) });
      await new Promise((res) => setTimeout(res, PAUSE_MS));
    }
    const last = rows.length ? rows[rows.length - 1].lead_id : null;
    return json({ ok: true, dry_run: dry, checked: done.length, failed, next_after: rows.length >= limit ? last : null, done });
  } catch (e) {
    return json({ ok: false, error: "unexpected", detail: String((e as Error)?.message ?? e).slice(0, 300) }, 500);
  }
});
