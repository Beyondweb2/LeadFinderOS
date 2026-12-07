/* SITE RISK (2026-12-06, feat/site-risk-check) — is this business's website at risk of being hacked or going down?
   A team-only fact sheet read off what an ordinary visitor's browser gets for the homepage: the page, the response headers, the
   certificate handshake, how long it took. ⛔ Passive only: no probing, no login attempts, no scanning tools, no guessed paths.
   ⛔ Every finding is a FACT we could say to the owner, with the evidence beside it ("running WordPress 5.8; current is 6.9").
   Never a guess: when we could not tell (a site that blocked our check, no current-version data) the finding is simply absent.
   Pure — no network. The edge function fetches; this judges. Shared by crawl-check, the deep job and the backfill. */

import { compromiseFindings, googleWarningFinding, type WebRiskVerdict } from './siteCompromise.ts';
import { classifyLeadWebsite } from './leadWebsiteKind.ts';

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
  /** 'directory' = the stored website (or where it redirects) is a listing / directory / booking site, not the business's own: nothing is judged or stored. */
  skipped?: 'directory';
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
  /** When the homepage came over plain http: did the https address of the same site answer? null / undefined = not tried (then nothing is said).
   *  Superseded by httpsState (which tells an error page from a certificate warning from no answer); kept so older callers still work. */
  httpsAnswered?: boolean | null;
  /** When the homepage came over plain http: what a browser meets at the https address of the same host (see HttpsState). */
  httpsState?: HttpsState | null;
  /** When https did not connect and plain http did: did that plain-http page answer with an error page (5xx / 403, not a bot challenge)? */
  plainHttpErrorPage?: boolean | null;
  /** The homepage we read answered with an error page (a 5xx, or a plain 403 that is not a bot challenge). */
  homeErrorPage?: boolean | null;
  /** The other spelling of the host (www. added or removed): what a browser meets at ITS https address. null / undefined = not tried. */
  otherHostState?: HttpsState | null;
  /** Which host that is (e.g. "example.co.uk" when the stored site is www.example.co.uk). */
  otherHost?: string | null;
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

/* ── what a visitor meets at an https address (2026-12-07, fix/site-risk-accuracy) ──
   'ok' = a page (any status below 500, bar a plain 403) came over a valid certificate; 'error_page' = the site answered with a 5xx or a 403 (an
   error page, not a certificate or HTTPS problem); the three cert_* = the browser's full-page security warning; 'no_answer' = nothing on port 443. */
export type HttpsState = 'ok' | 'error_page' | 'no_answer' | 'cert_expired' | 'cert_name_mismatch' | 'cert_untrusted';
export type CertProblem = 'expired' | 'name_mismatch' | 'untrusted';

/** Which certificate problem a connection error names (Deno / rustls wording), or null when it is not a certificate error. */
export function certProblemOf(error: string | null | undefined): CertProblem | null {
  const e = String(error ?? '');
  if (/NotValidForName|name mismatch|not valid for name|does not match|hostname mismatch/i.test(e)) return 'name_mismatch';
  if (/Expired|NotValidYet|has expired|not yet valid/i.test(e)) return 'expired';
  if (/UnknownIssuer|self[- ]signed|unknown ca|unable to get (?:local )?issuer|invalid peer certificate|certificate|BadSignature|UnsupportedCertVersion|InvalidCertificate/i.test(e)) return 'untrusted';
  return null;
}
/** A TLS failure that is not about the certificate (wrong protocol / cipher, the port does not speak TLS): the site has no usable HTTPS. */
export const isTlsProtocolError = (error: string | null | undefined): boolean => !certProblemOf(error) && /tls|ssl|handshake|protocol|alert|peer is incompatible|unexpected eof/i.test(String(error ?? ''));
export const httpsStateOfCert = (p: CertProblem): HttpsState => (p === 'expired' ? 'cert_expired' : p === 'name_mismatch' ? 'cert_name_mismatch' : 'cert_untrusted');
export const certProblemOfState = (s: HttpsState | null | undefined): CertProblem | null =>
  s === 'cert_expired' ? 'expired' : s === 'cert_name_mismatch' ? 'name_mismatch' : s === 'cert_untrusted' ? 'untrusted' : null;

const CERT_WORDS: Record<CertProblem, string> = {
  expired: "The site's security certificate has expired, so visitors' browsers show a full-page security warning",
  name_mismatch: "The site's security certificate was issued for a different web address, so visitors' browsers show a full-page security warning",
  untrusted: "The site's security certificate is not trusted, so visitors' browsers show a full-page security warning",
};

/** The web address "with www" and "without" are two hosts with their own certificate coverage: the other spelling of this host. */
export function otherHostOf(host: string): string { return /^www\./i.test(host) ? host.replace(/^www\./i, '') : `www.${host}`; }

/* A listing / directory / booking site is never the business's own website (aggregators.ts + leadWebsiteKind.ts), plus the holiday-listing
   sites those lists do not carry. The risk of such a site says nothing about the business. */
const EXTRA_LISTING_HOSTS = ['booking.com', 'thebest100hotels.com', 'airbnb.co.uk', 'airbnb.com', 'expedia.co.uk', 'expedia.com', 'hotels.com', 'vrbo.com', 'holidaylettings.co.uk', 'cottages.com', 'sykescottages.co.uk', 'tripadvisor.co.uk'];
export function isListingSite(url: string | null | undefined): boolean {
  const raw = String(url ?? '').trim();
  if (!raw) return false;
  if (classifyLeadWebsite(raw).source !== 'own_site') return true;
  const host = hostOf(raw);
  return EXTRA_LISTING_HOSTS.some((d) => host === d || host.endsWith(`.${d}`));
}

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

function fullHostOf(u: string): string { try { return new URL(u).hostname.toLowerCase(); } catch { return ''; } }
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
  /* A listing / directory site (stored, or where the stored address redirects) is not the business's own website: nothing is judged. */
  if (isListingSite(i.homeUrl) || (i.responded && isListingSite(i.finalUrl))) {
    return { version: SITE_RISK_VERSION, skipped: 'directory', level: 'low', findings: [], wordpress: null, checks: { webRisk: 'not_run' }, checkedAt: i.checkedAt };
  }
  const findings: SiteRiskFinding[] = [];
  const host = hostOf(i.finalUrl || i.homeUrl) || hostOf(i.homeUrl);
  const readable = i.responded && !i.blocked && i.status > 0 && i.status < 400 && (i.html ?? '').trim().length > 0;
  const fhost = fullHostOf(i.finalUrl || i.homeUrl) || fullHostOf(i.homeUrl);
  const stamp = i.checkedAt.slice(0, 16).replace('T', ' ');
  const addOnce = (f: SiteRiskFinding) => { if (!findings.some((x) => x.id === f.id)) findings.push(f); };

  /* A certificate warning page. If the OTHER spelling of the host (www / bare) has a valid certificate and this one fails only on the NAME,
     it is a weaker finding of its own ("certificate-www"): one address warns, the other works. */
  const certFinding = (problem: CertProblem, h: string, detail: string | null) => {
    const tail = detail ? ` (${detail.replace(/\s+/g, ' ')})` : '';
    const otherOk = i.otherHostState === 'ok' || i.otherHostState === 'error_page';
    if (problem === 'name_mismatch' && otherOk) {
      addOnce({
        id: 'certificate-www', kind: 'certificate', level: 'medium',
        text: `The certificate does not cover ${h}, so anyone who uses that address sees a browser security warning (the ${i.otherHost ?? otherHostOf(h)} address works).${tail}`,
        evidence: `https://${h}/ fails the certificate name check; https://${i.otherHost ?? otherHostOf(h)}/ answers with a valid certificate.`,
      });
      return;
    }
    addOnce({
      id: 'certificate', kind: 'certificate', level: 'high',
      text: `${CERT_WORDS[problem]}${tail}.`,
      evidence: `Connecting to https://${h}/ failed at the certificate step (${problem === 'expired' ? 'expired' : problem === 'name_mismatch' ? 'wrong name' : 'not trusted'})${detail ? `: ${detail}` : ''}. Checked the way a browser does, including any intermediate certificate the server left out.`,
    });
  };
  const errorPage = (status: number | null, where: string) => addOnce({
    id: 'error-page', kind: 'down', level: 'medium',
    text: `The site shows an error page${status ? ` (HTTP ${status})` : ''} when a visitor opens it.`,
    evidence: `${where} answered with an error page${status ? ` (HTTP ${status})` : ''} at ${stamp} UTC, not a connection or certificate problem.`,
  });

  /* 1 — HTTPS, certificate. */
  const certProblem = !i.responded ? certProblemOf(i.error) : null;
  const tlsProtocol = !i.responded && isTlsProtocolError(i.error);
  const tlsError = certProblem !== null;
  const httpsState: HttpsState | null = i.httpsState ?? (i.httpsAnswered === true ? 'ok' : i.httpsAnswered === false ? 'no_answer' : null);
  if (certProblem) {
    const detail = (String(i.error ?? '').split(/client error \(Connect\):\s*/i).pop() ?? '').slice(0, 160);
    certFinding(certProblem, fhost, detail);
  } else if (i.responded && isHttp(i.finalUrl) && i.homeErrorPage === true) {
    errorPage(i.status || null, i.finalUrl); /* what a visitor gets over http is an error page: not "Not secure" */
  } else if (i.responded && isHttp(i.finalUrl) && httpsState === 'no_answer') {
    findings.push({
      id: 'no-https', kind: 'https', level: 'high',
      text: 'The site is not on HTTPS, so browsers label it "Not secure".',
      evidence: `The homepage was served from ${i.finalUrl} (plain http) and https://${fhost}/ did not answer (no HTTPS on the server).`,
    });
  } else if (i.responded && isHttp(i.finalUrl) && httpsState === 'ok') {
    findings.push({
      id: 'http-no-redirect', kind: 'https', level: 'medium',
      text: 'Anyone who types the plain http address gets the site without HTTPS, so browsers label it "Not secure".',
      evidence: `${i.finalUrl} loaded over plain http with no redirect to https, although https://${fhost}/ also answers.`,
    });
  } else if (i.responded && isHttp(i.finalUrl) && httpsState === 'error_page') {
    errorPage(null, `https://${fhost}/`);
  } else if (i.responded && isHttp(i.finalUrl) && certProblemOfState(httpsState)) {
    certFinding(certProblemOfState(httpsState)!, fhost, null);
  } else if (!i.responded && i.plainHttpAnswered === true && (tlsProtocol || /refused|reset|unreachable|econnrefused|connect/i.test(i.error ?? ''))) {
    if (i.plainHttpErrorPage) errorPage(null, `http://${fhost}/`);
    else findings.push({
      id: 'no-https', kind: 'https', level: 'high',
      text: 'The site is not on HTTPS, so browsers label it "Not secure".',
      evidence: `Nothing usable on https://${fhost}/ (${String(i.error).slice(0, 120)}) but plain http://${fhost}/ did answer.`,
    });
  }
  /* The other spelling of the fhost (www / bare) has a broken certificate while the one we read is fine: its own weaker finding. */
  const otherProblem = certProblemOfState(i.otherHostState);
  if (otherProblem && !certProblem && !certProblemOfState(httpsState) && i.responded && !isHttp(i.finalUrl)) {
    const oh = i.otherHost ?? otherHostOf(fhost);
    addOnce({
      id: 'certificate-www', kind: 'certificate', level: 'medium',
      text: `The certificate does not work for ${oh}, so anyone who uses that address sees a browser security warning (the ${fhost} address works).`,
      evidence: `https://${oh}/ fails the certificate check (${otherProblem === 'expired' ? 'expired' : otherProblem === 'name_mismatch' ? 'wrong name' : 'not trusted'}); https://${fhost}/ answers with a valid certificate.`,
    });
  }

  /* 2 — down, or very slow, at check time. A refusal of OUR check (blocked) is never "down". */
  if (!tlsError && !i.blocked) {
    if (!i.responded && i.plainHttpAnswered !== true) {
      findings.push({
        id: 'down', kind: 'down', level: 'medium',
        text: 'The site did not answer when we checked it.',
        evidence: `No response from ${host} on two tries at ${stamp} UTC (${String(i.error ?? 'no answer').slice(0, 120)}).`,
      });
    } else if (i.responded && i.status >= 500) {
      const f: SiteRiskFinding = {
        id: 'error-page', kind: 'down', level: 'high',
        text: `The site shows an error page (HTTP ${i.status}) when a visitor opens it.`,
        evidence: `${host} answered with HTTP ${i.status} at ${stamp} UTC.`,
      };
      const at = findings.findIndex((x) => x.id === 'error-page');
      if (at >= 0) findings[at] = f; else findings.push(f);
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
export interface SiteRiskStoredFindings { version: number; findings: SiteRiskFinding[]; wordpress: SiteRiskWordPress | null; checks?: SiteRiskChecks;
  /** Set by hand (2026-12-07) on a lead whose page crashes the check worker: its stored findings are kept but NOT trusted, so it is "unknown" for Security finding / Site down and gets no check link until a fresh check rewrites the column (which clears this). */
  couldntCheck?: string }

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
  /* A directory / listing site: no risk is stored for it (and any older one is cleared). */
  if (r?.skipped) return { site_risk: null, site_risk_findings: null, site_risk_at: r.checkedAt };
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
