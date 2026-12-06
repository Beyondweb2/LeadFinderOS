// SITE RISK — the network half (2026-12-06, feat/site-risk-check). The rules live in src/lib/siteRisk.ts (pure).
// ⛔ PASSIVE: only the homepage a visitor's browser gets (already fetched by crawl-check), plus — when the site runs WordPress —
// the free public wordpress.org API for "what is the current version" (that call goes to wordpress.org, never to the site).
// No probing, no login pages, no admin paths, no scanning, no paid calls. A lookup that fails says nothing (null).
import { assessSiteRisk, readPlugins, readWordPress, SECURITY_HEADER_NAMES, SITE_RISK_MAX_PLUGINS, type SiteRisk, type SiteRiskLatest } from "../../../src/lib/siteRisk.ts";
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

/** The response headers the risk check reads, lower-cased. */
export function securityHeadersOf(h: Headers): Record<string, string> {
  const out: Record<string, string> = {};
  for (const n of SECURITY_HEADER_NAMES) { const v = h.get(n); if (v) out[n] = v.slice(0, 400); }
  return out;
}

export interface HomeReadForRisk {
  url: string; finalUrl: string; responded: boolean; status: number; blocked: boolean; error?: string; html: string; ms: number | null; secHeaders: Record<string, string>;
}

/** When https failed to connect: does plain http answer? (One ordinary GET of the homepage, same honest crawler name.) */
async function plainHttpAnswers(httpsUrl: string): Promise<boolean> {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), 6_000);
  try {
    const res = await fetch(httpsUrl.replace(/^https:/i, "http:"), { headers: { ...SITE_CHECK_HEADERS }, redirect: "manual", signal: c.signal });
    try { await res.body?.cancel(); } catch { /* closed */ }
    return res.status > 0;
  } catch { return false; } finally { clearTimeout(t); }
}

/** When the homepage came over plain http: does the https address of the same site answer? (One ordinary GET, same honest crawler name.) */
async function httpsAnswers(httpUrl: string): Promise<boolean> {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), 8_000);
  try {
    const res = await fetch(httpUrl.replace(/^http:/i, "https:"), { headers: { ...SITE_CHECK_HEADERS }, redirect: "follow", signal: c.signal });
    try { await res.body?.cancel(); } catch { /* closed */ }
    return res.status > 0 && res.status < 500;
  } catch { return false; } finally { clearTimeout(t); }
}

/** Judge a homepage read. Never throws; null only when the rules themselves failed. */
export async function buildSiteRisk(homeUrl: string, r: HomeReadForRisk, checkedAt = new Date().toISOString()): Promise<SiteRisk | null> {
  try {
    const tlsOrRefused = !r.responded && /certificate|cert\b|tls|ssl|handshake|refused|reset|unreachable|econnrefused|connect/i.test(r.error ?? "");
    const certError = /certificate|cert\b|tls|ssl|handshake|self[- ]signed|expired/i.test(r.error ?? "");
    const plainHttpAnswered = tlsOrRefused && !certError && /^https:/i.test(homeUrl) ? await plainHttpAnswers(homeUrl) : null;
    const httpsAnswered = r.responded && /^http:/i.test(r.finalUrl || homeUrl) ? await httpsAnswers(r.finalUrl || homeUrl) : null;
    const latest = r.responded && !r.blocked ? await latestVersionsFor(r.html) : null;
    return assessSiteRisk({
      homeUrl, finalUrl: r.finalUrl || homeUrl, responded: r.responded, status: r.status, blocked: r.blocked, error: r.error ?? null,
      html: r.html, headers: r.secHeaders, ms: r.ms, plainHttpAnswered, httpsAnswered, checkedAt, latest,
    });
  } catch (e) {
    console.error("[site-risk] failed:", (e as Error).message);
    return null;
  }
}
