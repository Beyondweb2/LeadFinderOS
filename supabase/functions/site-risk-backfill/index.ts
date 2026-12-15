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
import { isPlausibleUkMobile } from "../../../src/lib/smsStatus.ts";
import { hasCheckableWebsite } from "../../../src/lib/newLeadSiteCheck.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret, x-internal-job",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const DEFAULT_LIMIT = 15, MAX_LIMIT = 25, PAUSE_MS = 1_200, MAX_BYTES = 600_000;
const UK = ["UK", "GB", "United Kingdom"];

/* SERVER-SIDE SCAN (2026-12-07, feat/security-finding-filter) — `scan: true`. Runs the site-risk check for UK leads that have none, in
   small batches that CHAIN themselves (the next batch is fired from this one, so no browser tab has to stay open). Three phases, in order:
   'stored' (leads that already have a website check but no risk), then 'mobile' (UK leads with a 07 mobile and NO website check yet:
   a quick crawl-check each, which writes the check AND the risk), then 'rest' (the other UK leads with a website and no check).
   ⛔ Passive and free: crawl-check = one homepage read + wordpress.org's public API (+ Google Web Risk only if its key exists; free to
   100k calls a month). Sends nothing to anyone. Bounded: `limit` ≤ 8 leads per batch, 2 at a time, `max_batches` (default 2000, hard cap
   2500) counts down along the chain, and any failed hand-off ends the chain. Resume by sending `{scan:true, phase, after}` from the last reply. */
const SCAN_LIMIT = 6, SCAN_MAX_LIMIT = 8, SCAN_PAGE = 300, SCAN_MAX_BATCHES = 2_500, SCAN_GAP_MS = 1_500;
const SEL_LANES = 6, SEL_MAX_LANES = 8, SEL_PER_LANE = 3, SEL_MAX_IDS = 300, SEL_GAP_MS = 400, SEL_RETRY_PAUSE_MS = 8_000;
type ScanPhase = "stored" | "mobile" | "rest";
const NEXT_PHASE: Record<ScanPhase, ScanPhase | null> = { stored: "mobile", mobile: "rest", rest: null };

/* ONCE PER LEAD (2026-12-15, fix/site-risk-once-per-lead): every try is written to site_risk_attempts, whatever came back, and the scan, the new-lead sweep
   and the cron skip a lead that has a row. A page that crashes the checker, or never gets a stored result, is therefore tried once, not on every restart. */
// deno-lint-ignore no-explicit-any
let attemptClient: any = null;
async function noteAttempt(leadId: string, outcome: "ok" | "couldnt_check") {
  try {
    attemptClient ??= createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
    await attemptClient.from("site_risk_attempts").upsert({ lead_id: leadId, attempted_at: new Date().toISOString(), outcome }, { onConflict: "lead_id" });
  } catch { /* the scan carries on; the worst case is one extra try */ }
}
/** Which of these leads were already tried. A read that fails says "all tried": better to skip a lead than to spend on it again. */
// deno-lint-ignore no-explicit-any
async function triedSet(service: any, ids: string[]): Promise<Set<string>> {
  if (!ids.length) return new Set();
  const { data, error } = await service.from("site_risk_attempts").select("lead_id").in("lead_id", ids);
  if (error) return new Set(ids);
  return new Set(((data ?? []) as { lead_id: string }[]).map((r) => r.lead_id));
}

async function crawlOne(leadId: string): Promise<"ok" | "failed" | "heavy"> {
  const r = await crawlOneRaw(leadId);
  await noteAttempt(leadId, r === "ok" ? "ok" : "couldnt_check");
  return r;
}
async function crawlOneRaw(leadId: string): Promise<"ok" | "failed" | "heavy"> {
  try {
    const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const res = await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/crawl-check`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: key, Authorization: `Bearer ${key}`, "x-internal-job": "1", "x-cron-secret": Deno.env.get("CRON_SECRET") ?? "" },
      body: JSON.stringify({ lead_id: leadId, requested_from: "site-risk-scan" }),
    });
    await res.text().catch(() => "");
    if (res.ok) return "ok";
    return [429, 503, 504, 546].includes(res.status) ? "heavy" : "failed";
  } catch { return "failed"; }
}

/** Next UK leads with a website and NO stored check, for the phase (mobile or not). Reads outreach_leads by id, pages until `limit` found. */
// deno-lint-ignore no-explicit-any
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function pickUnchecked(service: any, phase: "mobile" | "rest", after: string | null, limit: number): Promise<{ ids: string[]; next_after: string | null; exhausted: boolean }> {
  const ids: string[] = [];
  let cursor = after, lastSeen = after;
  for (let page = 0; page < 6 && ids.length < limit; page++) {
    let q = service.from("outreach_leads").select("id, website, phone").in("country", UK).not("website", "is", null).neq("website", "").order("id", { ascending: true }).limit(SCAN_PAGE);
    if (cursor) q = q.gt("id", cursor);
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    const leads = (data ?? []) as { id: string; website: string | null; phone: string | null }[];
    if (!leads.length) return { ids, next_after: null, exhausted: true };
    const { data: have } = await service.from("lead_crawl_checks").select("lead_id").in("lead_id", leads.map((l) => l.id));
    const haveSet = new Set(((have ?? []) as { lead_id: string }[]).map((r) => r.lead_id));
    for (const t of await triedSet(service, leads.map((l) => l.id))) haveSet.add(t);
    for (const l of leads) {
      lastSeen = l.id;
      if (ids.length >= limit) { lastSeen = ids[ids.length - 1]; break; }
      if (haveSet.has(l.id) || !hasCheckableWebsite(l.website)) continue;
      if (isPlausibleUkMobile(l.phone) !== (phase === "mobile")) continue;
      ids.push(l.id);
    }
    if (ids.length >= limit) { lastSeen = ids[ids.length - 1]; return { ids, next_after: lastSeen, exhausted: false }; }
    cursor = leads[leads.length - 1].id; lastSeen = cursor;
    if (leads.length < SCAN_PAGE) return { ids, next_after: null, exhausted: true };
  }
  return { ids, next_after: lastSeen, exhausted: false };
}

/** Hand the next batch to a fresh invocation (waitUntil, so this reply is not held). A failed hand-off simply ends the chain. */
function fireNext(payload: Record<string, unknown>) {
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const go = () => fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/site-risk-backfill`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: key, Authorization: `Bearer ${key}`, "x-internal-job": "1", "x-cron-secret": Deno.env.get("CRON_SECRET") ?? "" },
    body: JSON.stringify(payload),
  }).then((r) => r.text()).catch(() => "");
  // deno-lint-ignore no-explicit-any
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rt = (globalThis as any).EdgeRuntime;
  if (rt && typeof rt.waitUntil === "function") rt.waitUntil(new Promise((res) => setTimeout(res, 2_000)).then(go)); else void go();
}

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
    const body = await req.json().catch(() => ({})) as { limit?: number; after?: string | null; dry_run?: boolean; redo?: boolean; google_only?: boolean; lead_ids?: string[]; dbg?: string[] };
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

    /* THE STOP SWITCH (migration 20270104090000): {action:"stop"} / {action:"resume"} / {action:"status"}, admin or the internal door.
       A scan batch reads it before doing anything; stopped, or a row we cannot read, means the batch does nothing and the chain ends. */
    const act = (body as { action?: string }).action;
    if (act === "stop" || act === "resume" || act === "status") {
      if (act !== "status") {
        const { error: we } = await service.from("site_risk_scan_settings").update({ stopped: act === "stop", updated_at: new Date().toISOString() }).eq("id", true);
        if (we) return json({ ok: false, error: "write_failed", detail: we.message }, 500);
      }
      const { data: st, error: re } = await service.from("site_risk_scan_settings").select("stopped").eq("id", true).maybeSingle();
      if (re || !st) return json({ ok: false, error: "read_failed", detail: re?.message ?? "no settings row" }, 500);
      return json({ ok: true, action: act, stopped: st.stopped === true });
    }

    /* CHECK THESE LEADS, PARALLEL (2026-12-08, feat/ready-to-message) — `{selected:true, lead_ids:[…]}`: the Outreach "Check site risk" button
       hands its ticked leads here instead of looping in the browser. Admin or the internal door only. SEL_LANES (default 6, max 8) crawl-checks
       run at once; each is its own function call, so none shares a compute budget with another. A batch takes SEL_BATCH ids, retries a "too heavy"
       page once after a pause, then hands the rest to a fresh invocation (same chain as the scan), so closing the tab changes nothing. Progress is
       read by the browser from lead_crawl_checks.site_risk_at. Ignores the background-scan stop switch (a person pressed it), but is bounded:
       300 ids max, any failed hand-off ends the chain. Passive and free, exactly like crawl-check. Sends nothing to anyone. */
    const selb = body as { selected?: boolean; lead_ids?: unknown; lanes?: number };
    if (selb.selected === true) {
      const ids = [...new Set((Array.isArray(selb.lead_ids) ? selb.lead_ids : []).filter((x): x is string => typeof x === "string" && /^[0-9a-f-]{36}$/i.test(x)))].slice(0, SEL_MAX_IDS);
      if (!ids.length) return json({ ok: false, error: "no_lead_ids" }, 400);
      const lanes = Math.max(1, Math.min(SEL_MAX_LANES, Math.floor(Number(selb.lanes) || SEL_LANES)));
      const batch = ids.slice(0, lanes * SEL_PER_LANE), rest = ids.slice(lanes * SEL_PER_LANE);
      const out = { checked: 0, done: 0, failed: 0, heavy: 0 };
      if (!dry) {
        const work = [...batch];
        const lane = async () => {
          for (let id = work.shift(); id; id = work.shift()) {
            out.checked++;
            let r = await crawlOne(id);
            if (r === "heavy") { await new Promise((rr) => setTimeout(rr, SEL_RETRY_PAUSE_MS)); r = await crawlOne(id); }
            out[r === "ok" ? "done" : r === "heavy" ? "heavy" : "failed"]++;
            await new Promise((rr) => setTimeout(rr, SEL_GAP_MS));
          }
        };
        await Promise.all(Array.from({ length: Math.min(lanes, batch.length) }, lane));
        if (rest.length) fireNext({ selected: true, lead_ids: rest, lanes });
      } else out.checked = batch.length;
      return json({ ok: true, selected: true, dry_run: dry, lanes, total: ids.length, ...out, remaining: rest.length, chained: !dry && rest.length > 0 });
    }

    /* SERVER-SIDE SCAN — see the block at the top. */
    const sb = body as { scan?: boolean; phase?: ScanPhase; max_batches?: number; chain?: boolean; limit?: number; after?: string | null };
    if (sb.scan === true) {
      const { data: gate } = await service.from("site_risk_scan_settings").select("stopped").eq("id", true).maybeSingle();
      if (!gate || gate.stopped !== false) return json({ ok: true, scan: true, stopped: true, checked: 0, chained: false });
      /* NEW-LEAD SWEEP (2026-12-07, feat/secure-sites-autopilot): `{scan:true, recent:true}` — UK leads with a website, added in the last
         3 days, with NO stored check yet: a quick crawl-check each (writes the check AND the risk). Called every 10 minutes by pg_cron
         (invoke_site_risk_new_leads) only when it has work. One bounded batch, never chains, same stop switch as above (read first). */
      if ((sb as { recent?: boolean }).recent === true) {
        const since = new Date(Date.now() - 3 * 86_400_000).toISOString();
        const { data: nd, error: ne } = await service.from("outreach_leads").select("id, website")
          .in("country", UK).not("website", "is", null).neq("website", "").gte("created_at", since).order("created_at", { ascending: true }).limit(60);
        if (ne) return json({ ok: false, error: "read_failed", detail: ne.message }, 500);
        const cand = ((nd ?? []) as { id: string; website: string | null }[]).filter((l) => hasCheckableWebsite(l.website));
        const { data: have } = cand.length ? await service.from("lead_crawl_checks").select("lead_id").in("lead_id", cand.map((l) => l.id)) : { data: [] };
        const haveSet = new Set(((have ?? []) as { lead_id: string }[]).map((r) => r.lead_id));
        for (const t of await triedSet(service, cand.map((l) => l.id))) haveSet.add(t);
        const work = cand.filter((l) => !haveSet.has(l.id)).slice(0, SCAN_MAX_LIMIT).map((l) => l.id);
        const res = { checked: 0, done: 0, failed: 0, heavy: 0 };
        if (!dry) {
          const lane = async () => { for (let id = work.shift(); id; id = work.shift()) { res.checked++; const r = await crawlOne(id); res[r === "ok" ? "done" : r === "heavy" ? "heavy" : "failed"]++; await new Promise((rr) => setTimeout(rr, SCAN_GAP_MS)); } };
          await Promise.all([lane(), lane()]);
        } else res.checked = work.length;
        return json({ ok: true, scan: true, recent: true, dry_run: dry, ...res, chained: false });
      }
      const phase: ScanPhase = sb.phase === "mobile" || sb.phase === "rest" ? sb.phase : "stored";
      const batchLimit = Math.max(1, Math.min(SCAN_MAX_LIMIT, Math.floor(Number(sb.limit) || SCAN_LIMIT)));
      const batchesLeft = Math.max(0, Math.min(SCAN_MAX_BATCHES, Math.floor(Number(sb.max_batches) || 2_000)));
      let nextAfter: string | null = null, exhausted = false;
      const out = { checked: 0, done: 0, failed: 0, heavy: 0 };
      let ids: string[] = [];
      if (phase === "stored") {
        /* Leads that already have a website check but no risk: a quick crawl-check each rewrites the check with its risk (the same call the other phases make). */
        let cursor: string | null = sb.after ?? null;
        exhausted = false;
        for (let page = 0; page < 6 && ids.length < batchLimit && !exhausted; page++) {
          let sq = service.from("lead_crawl_checks").select("lead_id, outreach_leads!inner(country)")
            .in("outreach_leads.country", UK).is("site_risk", null).order("lead_id", { ascending: true }).limit(SCAN_PAGE);
          if (cursor) sq = sq.gt("lead_id", cursor);
          const { data: sd, error: se } = await sq;
          if (se) return json({ ok: false, error: "read_failed", detail: se.message }, 500);
          const srows = (sd ?? []) as unknown as { lead_id: string }[];
          const tried = await triedSet(service, srows.map((r) => r.lead_id));
          for (const r of srows) {
            cursor = r.lead_id;
            if (tried.has(r.lead_id)) continue;
            ids.push(r.lead_id);
            if (ids.length >= batchLimit) break;
          }
          if (srows.length < SCAN_PAGE && ids.length < batchLimit) exhausted = true;
        }
        nextAfter = cursor;
      } else {
        const picked = await pickUnchecked(service, phase, sb.after ?? null, batchLimit);
        ids = picked.ids; exhausted = picked.exhausted; nextAfter = picked.next_after;
      }
      if (!dry) {
        const work = [...ids];
        const lane = async () => { for (let id = work.shift(); id; id = work.shift()) { out.checked++; const r = await crawlOne(id); out[r === "ok" ? "done" : r === "heavy" ? "heavy" : "failed"]++; await new Promise((res) => setTimeout(res, SCAN_GAP_MS)); } };
        await Promise.all([lane(), lane()]);
      } else out.checked = ids.length;
      const nextPhase: ScanPhase | null = exhausted ? NEXT_PHASE[phase] : phase;
      const more = !dry && sb.chain !== false && batchesLeft > 1 && (nextPhase !== null);
      if (more) fireNext({ scan: true, phase: nextPhase, after: exhausted ? null : nextAfter, limit: batchLimit, max_batches: batchesLeft - 1 });
      return json({ ok: true, scan: true, dry_run: dry, phase, ...out, next_phase: nextPhase, next_after: exhausted ? null : nextAfter, chained: more, batches_left: batchesLeft - 1 });
    }

    const limit = Math.max(1, Math.min(MAX_LIMIT, Math.floor(Number(body.limit) || DEFAULT_LIMIT)));

    /* UK leads that already have a stored website check. Ordered by lead id so `after` pages through them. */
    let q = service.from("lead_crawl_checks").select("lead_id, url, site_risk, outreach_leads!inner(id, website, country)")
      .in("outreach_leads.country", ["UK", "GB", "United Kingdom"]).order("lead_id", { ascending: true }).limit(limit);
    /* RE-CHECK A NAMED LIST (2026-12-07, fix/site-risk-accuracy): `lead_ids` (max 25 uuids) re-judges exactly those leads with the current rules. */
    const named = Array.isArray(body.lead_ids) ? body.lead_ids.filter((x) => typeof x === "string" && /^[0-9a-f-]{36}$/i.test(x)).slice(0, MAX_LIMIT) : null;
    if (named) q = q.in("lead_id", named);
    else {
      if (body.after) q = q.gt("lead_id", body.after);
      if (body.redo !== true) q = q.is("site_risk", null);
    }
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
      const risk = await buildSiteRisk(homeUrl, home, undefined, Array.isArray(body.dbg) ? body.dbg.map(String) : []);
      if (!risk) { failed++; continue; }
      if (!dry) {
        const { error: upErr } = await service.from("lead_crawl_checks").update(siteRiskColumns(risk)).eq("lead_id", r.lead_id);
        if (upErr) { failed++; continue; }
      }
      done.push({ lead_id: r.lead_id, site: homeUrl, level: risk.skipped ? null : risk.level, findings: risk.findings.length, said: risk.skipped ? ["skipped: directory"] : risk.findings.map((f) => f.id) });
      await new Promise((res) => setTimeout(res, PAUSE_MS));
    }
    const last = rows.length ? rows[rows.length - 1].lead_id : null;
    return json({ ok: true, dry_run: dry, checked: done.length, failed, next_after: !named && rows.length >= limit ? last : null, done });
  } catch (e) {
    return json({ ok: false, error: "unexpected", detail: String((e as Error)?.message ?? e).slice(0, 300) }, 500);
  }
});
