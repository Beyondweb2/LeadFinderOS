/* SITE RISK (2026-12-06, feat/site-risk-check) — is this business's website at risk of being hacked or going down?
   A team-only fact sheet read off what an ordinary visitor's browser gets for the homepage: the page, the response headers, the
   certificate handshake, how long it took. ⛔ Passive only: no probing, no login attempts, no scanning tools, no guessed paths.
   ⛔ Every finding is a FACT we could say to the owner, with the evidence beside it ("running WordPress 5.8; current is 6.9").
   Never a guess: when we could not tell (a site that blocked our check, no current-version data) the finding is simply absent.
   Pure — no network. The edge function fetches; this judges. Shared by crawl-check, the deep job and the backfill. */

import { compromiseFindings, googleWarningFinding, type WebRiskVerdict } from './siteCompromise.ts';

export const SITE_RISK_VERSION = 1;

export type SiteRiskLevel = 'low' | 'medium' | 'high';
export type SiteRiskKind = 'https' | 'certificate' | 'down' | 'slow' | 'headers' | 'wordpress' | 'plugin' | 'google_warning' | 'hidden_spam' | 'redirect_script';
/** What the compromise checks did: Google's lookup ran and was clear / flagged the domain, or was not run (no key, or it failed). */
export interface SiteRiskChecks { webRisk: 'clear' | 'flagged' | 'not_run' }

export interface SiteRiskFinding {
  id: string;
  kind: SiteRiskKind;
  level: SiteRiskLevel;
  /** One plain-English line we can say to the owner. */
  text: string;
  /** What was read, so the line can be checked. */
  evidence: string;
}

export interface SiteRiskWordPress {
  version: string | null;
  /** Where the version was read from. */
  source: 'generator tag' | 'core asset version' | null;
  plugins: { slug: string; version: string; latest: string | null }[];
}

export interface SiteRisk {
  version: number;
  level: SiteRiskLevel;
  findings: SiteRiskFinding[];
  wordpress: SiteRiskWordPress | null;
  checks?: SiteRiskChecks;
  checkedAt: string;
}

/** The "current" versions, read from wordpress.org's public API by the caller. null / missing = unknown = nothing said. */
export interface SiteRiskLatest { core: string | null; plugins: Record<string, string | null> }

export interface SiteRiskInput {
  /** The URL we asked for, and where it ended up after redirects. */
  homeUrl: string;
  finalUrl: string;
  responded: boolean;
  status: number;
  /** The site refused OUR check (challenge / 401 / 403 / 429): what it sent back says nothing about the site. */
  blocked: boolean;
  /** The network error text when nothing answered. */
  error?: string | null;
  html: string;
  /** Lower-cased response header name → value (only the ones in SECURITY_HEADER_NAMES need be present). */
  headers: Record<string, string>;
  /** Milliseconds the homepage took to arrive (headers + body, capped). */
  ms: number | null;
  /** When https failed with a certificate / connection error: did plain http answer? null = not tried. */
  plainHttpAnswered?: boolean | null;
  /** When the homepage came over plain http: did the https address of the same site answer? null / undefined = not tried (then nothing is said). */
  httpsAnswered?: boolean | null;
  checkedAt: string;
  latest?: SiteRiskLatest | null;
  /** Google Web Risk's verdict on the domain (siteCompromise.ts). undefined / null = the lookup was not run (no key); { threats: [] } = clear. */
  webRisk?: WebRiskVerdict | null;
}

export const SECURITY_HEADER_NAMES = ['strict-transport-security', 'x-content-type-options', 'x-frame-options', 'content-security-policy', 'referrer-policy'] as const;

export const SITE_RISK_SLOW_MS = 4_000;
export const SITE_RISK_SLOWISH_MS = 2_500;
/** How many missing headers (of the 4 that apply) it takes to be worth saying. Most small sites lack one or two. */
export const SITE_RISK_HEADERS_SAID_AT = 3;
export const SITE_RISK_MAX_PLUGINS = 8;

export const SITE_RISK_LEVEL_LABELS: Record<SiteRiskLevel, string> = { low: 'Low', medium: 'Medium', high: 'High' };

/* ── versions ── */

export function parseVersion(v: string | null | undefined): number[] | null {
  const m = /^\s*v?(\d+)(?:\.(\d+))?(?:\.(\d+))?/.exec(String(v ?? ''));
  if (!m) return null;
  return [Number(m[1]), Number(m[2] ?? 0), Number(m[3] ?? 0)];
}

/** How far `have` is behind `latest`: 'major' (a whole major release or more), 'minor' (a branch), 'patch', or null (current / ahead / unreadable). */
export function versionBehind(have: string | null | undefined, latest: string | null | undefined): 'major' | 'minor' | 'patch' | null {
  const a = parseVersion(have), b = parseVersion(latest);
  if (!a || !b) return null;
  if (a[0] < b[0]) return 'major';
  if (a[0] > b[0]) return null;
  if (a[1] < b[1]) return 'minor';
  if (a[1] > b[1]) return null;
  return a[2] < b[2] ? 'patch' : null;
}

/** WordPress numbers its branches 6.7 → 6.8 → 6.9 → 7.0, so a "minor" gap of 3+ or any major gap is several releases old. */
export function wpCoreLevel(have: string, latest: string): SiteRiskLevel | null {
  const gap = versionBehind(have, latest);
  if (!gap) return null;
  if (gap === 'patch') return 'low';
  if (gap === 'major') return 'high';
  const a = parseVersion(have)!, b = parseVersion(latest)!;
  return b[1] - a[1] >= 3 ? 'high' : 'medium';
}

/* ── reading the page ── */

const decode = (s: string) => s.replace(/&#0*38;|&amp;/g, '&');

export function readWordPress(html: string): { version: string | null; source: 'generator tag' | 'core asset version' | null; isWordPress: boolean } {
  const src = html || '';
  const gen = /<meta[^>]+name=["']generator["'][^>]*content=["']WordPress\s+([0-9]+[.][0-9][0-9.]*)["']/i.exec(src)
    ?? /<meta[^>]+content=["']WordPress\s+([0-9]+[.][0-9][0-9.]*)["'][^>]*name=["']generator["']/i.exec(src);
  if (gen) return { version: gen[1], source: 'generator tag', isWordPress: true };
  /* Only files WordPress itself ships with its own version number: the emoji loader and the block-library stylesheet. */
  const core = /\/wp-(?:includes\/js\/wp-emoji-release\.min\.js|includes\/css\/dist\/block-library\/style(?:\.min)?\.css|includes\/css\/buttons(?:\.min)?\.css)\?[^"'\s>]*?ver=([0-9]+[.][0-9][0-9.]*)/i.exec(decode(src));
  if (core) return { version: core[1], source: 'core asset version', isWordPress: true };
  return { version: null, source: null, isWordPress: /\/wp-content\/|\/wp-includes\//i.test(src) || /<meta[^>]+name=["']generator["'][^>]*content=["']WordPress/i.test(src) };
}

/** Plugin slugs + the version their own files carry (`?ver=`). A version is only taken from the plugin's own folder. */
export function readPlugins(html: string): { slug: string; version: string }[] {
  const out = new Map<string, string>();
  const re = /\/wp-content\/plugins\/([a-z0-9][a-z0-9_-]*)\/[^"'\s>]*?\?[^"'\s>]*?ver=([0-9]+\.[0-9][0-9.]*)/gi;
  const text = decode(html || '');
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const slug = m[1].toLowerCase();
    if (!out.has(slug)) out.set(slug, m[2]);
  }
  return [...out].map(([slug, version]) => ({ slug, version }));
}

function hostOf(u: string): string { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } }
const isHttp = (u: string) => /^http:\/\//i.test(u);

const SECURITY_HEADER_WORDS: Record<string, string> = {
  'strict-transport-security': 'HSTS (Strict-Transport-Security)',
  'x-content-type-options': 'X-Content-Type-Options',
  'x-frame-options': 'clickjacking protection (X-Frame-Options)',
  'content-security-policy': 'Content-Security-Policy',
  'referrer-policy': 'Referrer-Policy',
};

/** Which of the basic security headers the homepage did not send. HSTS only counts on https; clickjacking protection is also met by a CSP frame-ancestors rule. */
export function missingSecurityHeaders(headers: Record<string, string>, https: boolean): string[] {
  const has = (n: string) => (headers[n] ?? '').trim().length > 0;
  const missing: string[] = [];
  if (https && !has('strict-transport-security')) missing.push('strict-transport-security');
  if (!has('x-content-type-options')) missing.push('x-content-type-options');
  if (!has('x-frame-options') && !/frame-ancestors/i.test(headers['content-security-policy'] ?? '')) missing.push('x-frame-options');
  if (!has('content-security-policy')) missing.push('content-security-policy');
  if (!has('referrer-policy')) missing.push('referrer-policy');
  return missing;
}

const LEVEL_RANK: Record<SiteRiskLevel, number> = { low: 0, medium: 1, high: 2 };
export const worstLevel = (fs: readonly SiteRiskFinding[]): SiteRiskLevel => fs.reduce<SiteRiskLevel>((w, f) => (LEVEL_RANK[f.level] > LEVEL_RANK[w] ? f.level : w), 'low');

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} seconds`;

/** The judgement. A homepage we could not read because the site refused OUR check is not judged for headers, WordPress or speed. */
export function assessSiteRisk(i: SiteRiskInput): SiteRisk {
  const findings: SiteRiskFinding[] = [];
  const host = hostOf(i.finalUrl || i.homeUrl) || hostOf(i.homeUrl);
  const readable = i.responded && !i.blocked && i.status > 0 && i.status < 400 && (i.html ?? '').trim().length > 0;

  /* 1 — HTTPS, certificate. */
  const tlsError = !i.responded && /certificate|cert\b|tls|ssl|handshake|self[- ]signed|expired/i.test(i.error ?? '');
  if (tlsError) {
    const detail = (String(i.error ?? '').split(/client error \(Connect\):\s*/i).pop() ?? '').slice(0, 160);
    findings.push({
      id: 'certificate', kind: 'certificate', level: 'high',
      text: `The site's security certificate is not valid, so visitors' browsers warn them off (${detail.replace(/\s+/g, ' ')}).`,
      evidence: `Connecting to https://${host}/ failed at the certificate step: ${detail}`,
    });
  } else if (i.responded && isHttp(i.finalUrl) && i.httpsAnswered === false) {
    findings.push({
      id: 'no-https', kind: 'https', level: 'high',
      text: 'The site is not on HTTPS, so browsers label it "Not secure".',
      evidence: `The homepage was served from ${i.finalUrl} (plain http) and https://${host}/ did not answer a normal visit (connection or certificate error).`,
    });
  } else if (i.responded && isHttp(i.finalUrl) && i.httpsAnswered === true) {
    findings.push({
      id: 'http-no-redirect', kind: 'https', level: 'medium',
      text: 'Anyone who types the plain http address gets the site without HTTPS, so browsers label it "Not secure".',
      evidence: `${i.finalUrl} loaded over plain http with no redirect to https, although https://${host}/ also answers.`,
    });
  } else if (!i.responded && i.plainHttpAnswered === true && /refused|reset|unreachable|econnrefused|connect/i.test(i.error ?? '')) {
    findings.push({
      id: 'no-https', kind: 'https', level: 'high',
      text: 'The site is not on HTTPS, so browsers label it "Not secure".',
      evidence: `Nothing answered on https://${host}/ (${String(i.error).slice(0, 120)}) but plain http://${host}/ did.`,
    });
  }

  /* 2 — down, or very slow, at check time. A refusal of OUR check (blocked) is never "down". */
  if (!tlsError && !i.blocked) {
    if (!i.responded && i.plainHttpAnswered !== true) {
      findings.push({
        id: 'down', kind: 'down', level: 'medium',
        text: 'The site did not answer when we checked it.',
        evidence: `No response from ${host} on two tries at ${i.checkedAt.slice(0, 16).replace('T', ' ')} UTC (${String(i.error ?? 'no answer').slice(0, 120)}).`,
      });
    } else if (i.responded && i.status >= 500) {
      findings.push({
        id: 'down', kind: 'down', level: 'high',
        text: `The site was showing a server error (${i.status}) when we checked it.`,
        evidence: `${host} answered with HTTP ${i.status} at ${i.checkedAt.slice(0, 16).replace('T', ' ')} UTC.`,
      });
    }
  }
  if (readable && i.ms != null && i.ms >= SITE_RISK_SLOWISH_MS) {
    const slow = i.ms >= SITE_RISK_SLOW_MS;
    findings.push({
      id: 'slow', kind: 'slow', level: slow ? 'medium' : 'low',
      text: `The homepage took ${seconds(i.ms)} to arrive${slow ? ', which is slow' : ''}.`,
      evidence: `Our check downloaded the homepage in ${seconds(i.ms)} (slow is ${SITE_RISK_SLOW_MS / 1000}+ seconds). Measured from our servers, not a full browser test.`,
    });
  }

  /* 3 — security headers (only on a page that really came from the site). */
  const https = !isHttp(i.finalUrl || i.homeUrl);
  if (readable) {
    const missing = missingSecurityHeaders(i.headers, https);
    if (missing.length >= SITE_RISK_HEADERS_SAID_AT) {
      const names = missing.map((n) => SECURITY_HEADER_WORDS[n] ?? n);
      findings.push({
        id: 'headers', kind: 'headers', level: 'low', // missing headers are common and never decide the pill on their own
        text: `The site does not send ${missing.length} of the basic security headers browsers look for.`,
        evidence: `Missing from the homepage response: ${names.join(', ')}.`,
      });
    }
  }

  /* 4 — WordPress, plugins. */
  let wordpress: SiteRiskWordPress | null = null;
  if (readable) {
    const wp = readWordPress(i.html);
    if (wp.isWordPress) {
      const plugins = readPlugins(i.html).slice(0, SITE_RISK_MAX_PLUGINS).map((p) => ({ ...p, latest: i.latest?.plugins?.[p.slug] ?? null }));
      wordpress = { version: wp.version, source: wp.source, plugins };
      const latestCore = i.latest?.core ?? null;
      if (wp.version && latestCore) {
        const level = wpCoreLevel(wp.version, latestCore);
        if (level) {
          findings.push({
            id: 'wp-core', kind: 'wordpress', level,
            text: `The site is running WordPress ${wp.version}; the current version is ${latestCore}.`,
            evidence: `Version ${wp.version} read from the page's ${wp.source}; wordpress.org lists ${latestCore} as the current release.`,
          });
        }
      }
      for (const p of plugins) {
        if (!p.latest) continue;
        const gap = versionBehind(p.version, p.latest);
        if (!gap) continue;
        findings.push({
          id: `plugin-${p.slug}`, kind: 'plugin', level: gap === 'major' ? 'medium' : 'low',
          text: `The "${p.slug}" plugin is on version ${p.version}; the current version is ${p.latest}.`,
          evidence: `${p.slug} files on the page carry ver=${p.version}; wordpress.org lists ${p.latest} as the current release. (The page's file version is usually, not always, the plugin's version.)`,
        });
      }
    }
  }

  /* 5 — signs of a compromise (siteCompromise.ts): Google's warning, hidden spam, redirect scripts. Always HIGH, quoted, never "hacked". */
  for (const c of compromiseFindings({ html: i.html, host, webRisk: i.webRisk ?? null, checkedAt: i.checkedAt, readable })) findings.push({ ...c, level: 'high' });
  const webRiskState: SiteRiskChecks['webRisk'] = !i.webRisk ? 'not_run' : i.webRisk.threats.length ? 'flagged' : 'clear';

  findings.sort((a, b) => LEVEL_RANK[b.level] - LEVEL_RANK[a.level]);
  return { version: SITE_RISK_VERSION, level: worstLevel(findings), findings, wordpress, checks: { webRisk: webRiskState }, checkedAt: i.checkedAt };
}

/* ── storage + display ── */

export interface StoredSiteRisk {
  site_risk: SiteRiskLevel | null;
  site_risk_findings: SiteRiskStoredFindings | null;
  site_risk_at?: string | null;
}
export interface SiteRiskStoredFindings { version: number; findings: SiteRiskFinding[]; wordpress: SiteRiskWordPress | null; checks?: SiteRiskChecks }

/** Google-only pass: add (or clear) Google's verdict on a stored risk without re-reading the site. Everything else stays exactly as stored.
 *  Returns the columns to write, or null when there is nothing to do (no lookup answer, or nothing stored). */
export function withWebRisk(stored: SiteRiskStoredFindings | null | undefined, host: string, verdict: WebRiskVerdict | null, checkedAt: string): Record<string, unknown> | null {
  if (!stored || !verdict) return null;
  const rest = (stored.findings ?? []).filter((f) => f.id !== 'google-warning');
  const g = googleWarningFinding(host, verdict, checkedAt);
  const findings: SiteRiskFinding[] = g ? [{ ...g, level: 'high' }, ...rest] : rest;
  const state: SiteRiskChecks['webRisk'] = verdict.threats.length ? 'flagged' : 'clear';
  return {
    site_risk: worstLevel(findings),
    site_risk_findings: { ...stored, findings, checks: { ...(stored.checks ?? {}), webRisk: state } },
  };
}

export function siteRiskColumns(r: SiteRisk | null): Record<string, unknown> {
  return r
    ? { site_risk: r.level, site_risk_findings: { version: r.version, findings: r.findings, wordpress: r.wordpress, checks: r.checks }, site_risk_at: r.checkedAt }
    : {};
}

export type SiteRiskFilter = 'all' | 'high' | 'medium' | 'low' | 'not_checked';
export const SITE_RISK_FILTER_LABELS: Record<Exclude<SiteRiskFilter, 'all'>, string> = {
  high: 'Site risk: high', medium: 'Site risk: medium', low: 'Site risk: low', not_checked: 'Site risk: not checked',
};

export function siteRiskLevelOf(s: StoredSiteRisk | null | undefined): SiteRiskLevel | null {
  const v = s?.site_risk;
  return v === 'low' || v === 'medium' || v === 'high' ? v : null;
}
export function siteRiskMatches(s: StoredSiteRisk | null | undefined, f: SiteRiskFilter): boolean {
  if (f === 'all') return true;
  const l = siteRiskLevelOf(s);
  return f === 'not_checked' ? l === null : l === f;
}

/** The pill's words: "Site risk: high", with a short hover line. */
export function siteRiskPillView(s: StoredSiteRisk | null | undefined): { level: SiteRiskLevel; label: string; summary: string } | null {
  const level = siteRiskLevelOf(s);
  if (!level) return null;
  const fs = s?.site_risk_findings?.findings ?? [];
  const summary = fs.length ? fs.slice(0, 3).map((f) => f.text).join(' ') : 'No risks found on the homepage check.';
  return { level, label: `Site risk: ${level}`, summary };
}
