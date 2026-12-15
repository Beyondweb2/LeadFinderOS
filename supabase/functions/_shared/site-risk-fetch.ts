// SITE RISK — the network half (2026-12-06, feat/site-risk-check). The rules live in src/lib/siteRisk.ts (pure).
// ⛔ PASSIVE: only the homepage a visitor's browser gets (already fetched by crawl-check), plus — when the site runs WordPress —
// the free public wordpress.org API for "what is the current version" (that call goes to wordpress.org, never to the site).
// No probing, no login pages, no admin paths, no scanning, no paid calls. A lookup that fails says nothing (null).
import { assessSiteRisk, certProblemOf, httpsStateOfCert, isListingSite, isTlsProtocolError, otherHostOf, readPlugins, readWordPress, SECURITY_HEADER_NAMES, SITE_RISK_MAX_PLUGINS, type HttpsState, type SiteRisk, type SiteRiskLatest } from "../../../src/lib/siteRisk.ts";
import { SITE_RISK_INTERMEDIATES } from "./site-risk-intermediates.ts";
import type { WebRiskVerdict } from "../../../src/lib/siteCompromise.ts";
import { SITE_CHECK_HEADERS } from "../../../src/lib/siteReadIdentity.ts";

const LOOKUP_TIMEOUT_MS = 4_000;
const CACHE_MS = 6 * 60 * 60 * 1000;
const cache = new Map<string, { at: number; value: string | null }>();

async function cachedLookup(key: string, load: () => Promise<string | null>): Promise<string | null> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;
  const value = await load().catch(() => null);
  /* A failed lookup is cached for a short while too, so a wordpress.org outage never slows a whole batch. */
  cache.set(key, { at: value ? Date.now() : Date.now() - CACHE_MS + 5 * 60 * 1000, value });
  return value;
}

async function getJson(url: string): Promise<unknown> {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), LOOKUP_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: c.signal, headers: { Accept: "application/json" } });
    if (!res.ok) return null;
    return await res.json();
  } finally { clearTimeout(t); }
}

export function currentWordPressVersion(): Promise<string | null> {
  return cachedLookup("core", async () => {
    const j = await getJson("https://api.wordpress.org/core/version-check/1.7/") as { offers?: { current?: string }[] } | null;
    const v = j?.offers?.[0]?.current;
    return typeof v === "string" && /^\d+\.\d+/.test(v) ? v : null;
  });
}

export function currentPluginVersion(slug: string): Promise<string | null> {
  if (!/^[a-z0-9][a-z0-9_-]*$/.test(slug)) return Promise.resolve(null);
  return cachedLookup(`plugin:${slug}`, async () => {
    const j = await getJson(`https://api.wordpress.org/plugins/info/1.0/${slug}.json`) as { version?: string } | null;
    const v = j?.version;
    return typeof v === "string" && /^\d+\.\d+|^\d+$/.test(v) ? v : null;
  });
}

/** Current versions for what this page shows. Only asked when the page is WordPress. */
export async function latestVersionsFor(html: string): Promise<SiteRiskLatest | null> {
  const wp = readWordPress(html);
  if (!wp.isWordPress) return null;
  const slugs = readPlugins(html).slice(0, SITE_RISK_MAX_PLUGINS).map((p) => p.slug);
  const [core, ...plugs] = await Promise.all([currentWordPressVersion(), ...slugs.map(currentPluginVersion)]);
  return { core, plugins: Object.fromEntries(slugs.map((s, i) => [s, plugs[i]])) };
}

/* GOOGLE WEB RISK LOOKUP (2026-12-06, siteCompromise.ts): does Google show a warning on this domain? One GET to Google, never to the site.
   ⛔ OFF until the edge secret GOOGLE_WEB_RISK_API_KEY exists (Paul's to create) — without it this returns null = "not run", and nothing is said.
   Cost: Web Risk Lookup (uris.search) is free up to 100,000 calls a month, then $0.50 per 1,000 (cloud.google.com/web-risk/pricing).
   2026-12-15 (fix/site-risk-once-per-lead): a restart loop made ~72,000 calls a day. Now ONE homepage host per call, and before any call:
   (1) the verdict is read from web_risk_cache (30 days, shared by every function instance);
   (2) a call is taken from the DAILY allowance (web_risk_daily_calls, WEB_RISK_DAILY_CAP, atomic in the database); over it = null = "not run", logged.
   Google's own 429 gives the allowance back. The key goes in a header, never a URL. */
export const WEB_RISK_DAILY_CAP = 2_000;
export const WEB_RISK_CACHE_DAYS = 30;
const WEB_RISK_MAX_PER_INVOCATION = 120; // per minute, per function instance (a second guard; the daily cap is the real one)
let webRiskCalls = 0;
let webRiskWindowAt = 0;
let webRiskLastStatus: number | null = null;
let webRiskLastError: string | null = null;
/** For the Google-only pass: why the last lookup failed (HTTP status + Google's message), so a bad key / disabled API is visible. */
export const webRiskDiagnostic = () => ({ status: webRiskLastStatus, error: webRiskLastError });
const webRiskCache = new Map<string, { at: number; v: WebRiskVerdict | null }>();

/** Our own database (service role), over REST so this shared file needs no client library. Never throws. */
async function webRiskDb(path: string, body: unknown): Promise<unknown | null> {
  const url = Deno.env.get("SUPABASE_URL"), sk = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !sk) return null;
  try {
    const res = await fetch(`${url}/rest/v1/${path}`, { method: "POST", headers: { "Content-Type": "application/json", apikey: sk, Authorization: `Bearer ${sk}`, Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify(body), signal: AbortSignal.timeout(LOOKUP_TIMEOUT_MS) });
    if (!res.ok) { await res.text().catch(() => ""); return null; }
    const txt = await res.text().catch(() => "");
    return txt ? JSON.parse(txt) : {};
  } catch { return null; }
}

export async function lookupWebRisk(siteUrl: string): Promise<WebRiskVerdict | null> {
  const key = Deno.env.get("GOOGLE_WEB_RISK_API_KEY");
  if (!key) return null;
  let host = "";
  try { host = new URL(siteUrl).hostname.toLowerCase(); } catch { return null; }
  const hit = webRiskCache.get(host);
  if (hit && Date.now() - hit.at < 12 * 60 * 60 * 1000) return hit.v;
  /* The database decides: a stored answer under 30 days old, else one call from today's allowance. If the database cannot answer, NO Google call is made. */
  const claim = await webRiskDb("rpc/web_risk_claim", { p_host: host, p_cap: WEB_RISK_DAILY_CAP, p_ttl_days: WEB_RISK_CACHE_DAYS }) as { hit?: boolean; threats?: unknown; allowed?: boolean } | null;
  if (!claim) return null;
  if (claim.hit === true) {
    const v: WebRiskVerdict = { threats: Array.isArray(claim.threats) ? (claim.threats as unknown[]).filter((x): x is string => typeof x === "string") : [] };
    webRiskCache.set(host, { at: Date.now(), v });
    return v;
  }
  if (claim.allowed !== true) { console.warn(`[web-risk] daily cap of ${WEB_RISK_DAILY_CAP} Google calls reached: ${host} not checked (not run)`); return null; }
  /* A per-minute cap (not per isolate lifetime: a warm function serves many runs). */
  if (Date.now() - webRiskWindowAt > 60_000) { webRiskWindowAt = Date.now(); webRiskCalls = 0; }
  if (webRiskCalls >= WEB_RISK_MAX_PER_INVOCATION) { await webRiskDb("rpc/web_risk_refund", {}); return null; }
  webRiskCalls++;
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), LOOKUP_TIMEOUT_MS);
  try {
    const qs = new URLSearchParams({ uri: `https://${host}/` });
    for (const th of ["MALWARE", "SOCIAL_ENGINEERING", "UNWANTED_SOFTWARE"]) qs.append("threatTypes", th);
    const res = await fetch(`https://webrisk.googleapis.com/v1/uris:search?${qs}`, { signal: c.signal, headers: { "X-Goog-Api-Key": key } });
    webRiskLastStatus = res.status;
    if (!res.ok) {
      /* Google's error text names the cause (API not enabled, key restricted, quota) and never contains the key. */
      webRiskLastError = (await res.text().catch(() => "")).replace(/\s+/g, " ").slice(0, 1200);
      if (res.status === 429) await webRiskDb("rpc/web_risk_refund", {}); // Google did not serve it: not spent
      return null;
    }
    const j = await res.json() as { threat?: { threatTypes?: string[] } };
    const v: WebRiskVerdict = { threats: Array.isArray(j?.threat?.threatTypes) ? j.threat!.threatTypes!.filter((x) => typeof x === "string") : [] };
    webRiskCache.set(host, { at: Date.now(), v });
    await webRiskDb("web_risk_cache?on_conflict=host", { host, threats: v.threats, checked_at: new Date().toISOString() });
    return v;
  } catch { return null; } finally { clearTimeout(t); }
}

/** The response headers the risk check reads, lower-cased. */
export function securityHeadersOf(h: Headers): Record<string, string> {
  const out: Record<string, string> = {};
  for (const n of SECURITY_HEADER_NAMES) { const v = h.get(n); if (v) out[n] = v.slice(0, 400); }
  return out;
}

export interface HomeReadForRisk {
  url: string; finalUrl: string; responded: boolean; status: number; blocked: boolean; error?: string; html: string; ms: number | null; secHeaders: Record<string, string>;
}

/* HOW A BROWSER JUDGES A CERTIFICATE, NOT HOW A STRICT VERIFIER DOES (2026-12-07, fix/site-risk-accuracy).
   Chrome / Edge / Safari fetch a missing intermediate certificate (AIA); Deno's fetch does not and says "UnknownIssuer". Audit of 88 sites in a real
   browser: firmusheat.co.uk and one more were flagged "certificate" though the browser shows a padlock. So an UnknownIssuer failure is retried with a client
   that also trusts the intermediates in site-risk-intermediates.ts. Only the intermediates are trusted in that retry (it replaces the default roots), so
   a self-signed or wrongly issued certificate still fails. If this runtime has no createHttpClient the retry is simply not made (nothing worse than before). */
let interClient: unknown | null | undefined;
function intermediatesClient(): unknown | null {
  if (interClient !== undefined) return interClient;
  try {
    // deno-lint-ignore no-explicit-any
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const make = (Deno as any).createHttpClient;
    interClient = typeof make === "function" ? make({ caCerts: SITE_RISK_INTERMEDIATES.map((c) => c.pem) }) : null;
  } catch (e) { console.error("[site-risk] no intermediates client:", (e as Error).message); interClient = null; }
  return interClient;
}

/** The probes only need the status and the first few KB (a challenge page says so up front): never the whole page (the first version read 600 KB per probe and hit the worker memory limit). */
const PROBE_BYTES = 4_000;
const CHALLENGE_RE = /just a moment|attention required|are you a robot|captcha|checking your browser/i;

async function getWith(url: string, timeoutMs: number, client: unknown | null, redirect: RequestRedirect = "follow", maxBytes = 600_000): Promise<{ res: Response | null; error: string | null; html: string; ms: number }> {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), timeoutMs);
  const began = Date.now();
  try {
    const init: RequestInit & { client?: unknown } = { headers: { ...SITE_CHECK_HEADERS }, redirect, signal: c.signal };
    if (client) init.client = client;
    const res = await fetch(url, init);
    let html = "";
    if (res.body) {
      const reader = res.body.getReader(); const dec = new TextDecoder("utf-8", { fatal: false }); let total = 0;
      try { while (total < maxBytes) { const { done, value } = await reader.read(); if (done) break; if (value) { total += value.byteLength; html += dec.decode(value, { stream: true }); } } } catch { /* keep what we have */ }
      try { await reader.cancel(); } catch { /* closed */ }
    }
    return { res, error: null, html, ms: Date.now() - began };
  } catch (e) {
    const err = e as Error;
    return { res: null, error: err?.name === "AbortError" ? "timeout" : String(err?.message ?? e).slice(0, 200), html: "", ms: Date.now() - began };
  } finally { clearTimeout(t); }
}

/** An error page: a 5xx, or a plain 403 that is not a bot challenge (a challenge says nothing about the site). */
function isErrorPage(res: Response, html: string): boolean {
  if (res.status >= 500) return true;
  if (res.status === 403) return (res.headers.get("cf-mitigated") || "").toLowerCase() !== "challenge" && !CHALLENGE_RE.test(html.slice(0, 3000));
  return false;
}

/** What a browser meets at this https address: a page, an error page, a certificate warning, or nothing. */
export async function probeHttps(httpsUrl: string): Promise<HttpsState> {
  let r = await getWith(httpsUrl, 8_000, null, "follow", PROBE_BYTES);
  if (!r.res && certProblemOf(r.error) === "untrusted") {
    const client = intermediatesClient();
    if (client) { const again = await getWith(httpsUrl, 8_000, client, "follow", PROBE_BYTES); if (again.res || again.error !== r.error) r = again; }
  }
  if (r.res) return isErrorPage(r.res, r.html) ? "error_page" : "ok";
  const problem = certProblemOf(r.error);
  return problem ? httpsStateOfCert(problem) : "no_answer";
}

/** The homepage read again the way a browser would (missing intermediate fetched). null when it still fails or the runtime cannot do it. */
async function readHomeViaIntermediates(url: string): Promise<HomeReadForRisk | null> {
  const client = intermediatesClient();
  if (!client) return null;
  const r = await getWith(url, 12_000, client);
  if (!r.res) return null;
  const res = r.res;
  const blocked = (res.headers.get("cf-mitigated") || "").toLowerCase() === "challenge" || res.status === 401 || res.status === 403 || res.status === 429 || CHALLENGE_RE.test(r.html.slice(0, 3000));
  return { url, finalUrl: res.url && /^https?:\/\//i.test(res.url) ? res.url : url, responded: true, status: res.status, blocked, html: r.html, ms: r.ms, secHeaders: securityHeadersOf(res.headers) };
}

/** When https failed to connect: does plain http answer, and with a page or an error page? (One ordinary GET of the homepage, same honest crawler name.) */
async function plainHttpAnswers(httpsUrl: string): Promise<{ answered: boolean; errorPage: boolean }> {
  const r = await getWith(httpsUrl.replace(/^https:/i, "http:"), 6_000, null, "manual", PROBE_BYTES);
  if (!r.res) return { answered: false, errorPage: false };
  return { answered: r.res.status > 0, errorPage: isErrorPage(r.res, r.html) };
}

/** Judge a homepage read. Never throws; null only when the rules themselves failed. */
export async function buildSiteRisk(homeUrl: string, r0: HomeReadForRisk, checkedAt = new Date().toISOString(), dbg: string[] = []): Promise<SiteRisk | null> {
  try {
    /* A listing / directory site is never judged (no extra requests either). */
    if (isListingSite(homeUrl) || (r0.responded && isListingSite(r0.finalUrl))) {
      return assessSiteRisk({ homeUrl, finalUrl: r0.finalUrl || homeUrl, responded: r0.responded, status: r0.status, blocked: r0.blocked, error: null, html: "", headers: {}, ms: null, checkedAt });
    }
    let r = r0;
    /* A browser fetches a missing intermediate certificate; so do we, before calling the certificate bad. */
    if (!r.responded && certProblemOf(r.error) === "untrusted") {
      const fixed = await readHomeViaIntermediates(homeUrl);
      if (fixed) r = fixed;
    }
    const certError = !r.responded && certProblemOf(r.error) !== null;
    const tlsOrRefused = !r.responded && (isTlsProtocolError(r.error) || /refused|reset|unreachable|econnrefused|connect/i.test(r.error ?? ""));
    const plain = dbg.includes("noplain") ? null : tlsOrRefused && !certError && /^https:/i.test(homeUrl) ? await plainHttpAnswers(homeUrl) : null;
    const landed = r.finalUrl || homeUrl;
    /* What a browser meets at the https address of the same host, when the page came over plain http. */
    const httpsState: HttpsState | null = !dbg.includes("nohttps") && r.responded && /^http:/i.test(landed) ? await probeHttps(landed.replace(/^http:/i, "https:")) : null;
    /* BOTH spellings: www and the bare domain have their own certificate coverage. Probe the other one (nothing said when it does not answer). */
    let otherHost: string | null = null, otherHostState: HttpsState | null = null;
    if ((!r.blocked || certError) && !dbg.includes("noother")) {
      try {
        const h = new URL(landed).hostname.toLowerCase();
        otherHost = otherHostOf(h);
        const st = await probeHttps(`https://${otherHost}/`);
        otherHostState = st === "no_answer" ? null : st;
      } catch { /* unreadable host: nothing said */ }
    }
    /* The page a visitor gets is an error page (5xx, or a plain 403 that is not a bot challenge). */
    const homeErrorPage = r.responded && (r.status >= 500 || (r.status === 403 && !CHALLENGE_RE.test((r.html || "").slice(0, 3000))));
    const latest = !dbg.includes("nolatest") && r.responded && !r.blocked ? await latestVersionsFor(r.html) : null;
    const webRisk = dbg.includes("nowebrisk") ? null : await lookupWebRisk(landed);
    return assessSiteRisk({
      homeUrl, finalUrl: landed, responded: r.responded, status: r.status, blocked: r.blocked, error: r.error ?? null,
      html: r.html, headers: r.secHeaders, ms: r.ms, plainHttpAnswered: plain ? plain.answered : null, plainHttpErrorPage: plain ? plain.errorPage : null, homeErrorPage,
      httpsState, otherHost, otherHostState, checkedAt, latest, webRisk,
    });
  } catch (e) {
    console.error("[site-risk] failed:", (e as Error).message);
    return null;
  }
}
