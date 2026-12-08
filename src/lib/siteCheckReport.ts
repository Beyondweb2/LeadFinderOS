/* ════════════════════════════════════════════════════════════════════════════════════════════════
   THE WEBSITE CHECK PAGE (2026-12-06, feat/site-risk-report) — one personalised screen per lead, sent as a link in WhatsApp / email.

   ⛔ IT IS NOT A SECOND LINK SYSTEM. It is the SAME audit link with a suffix: findable.live/r/<code>-check (or /report/<audit id>-check).
   The findable.live proxies hand the whole segment to render-audit-report as ?slug=…, so no other repo changes; render-audit-report
   strips the suffix, resolves the audit exactly as it always does (short code → audit → lead), counts the open the same way, and
   renders THIS page instead of the report. The audit is what ties the link to a lead; no audit = no link.

   ⛔ FACTS ONLY. Every line about the site comes from a stored site-risk finding (siteRisk.ts, high / medium only, 3 at most);
   a finding the check did not make is never shown. The AI line appears only when the audit shows Gemini AND Google's AI did not
   name the business, and it names the firms the audit's answers named. Never "hacked", "unhackable", "guaranteed", "zero downtime".
   Pure — no network. Edge-imported with relative .ts imports only. Test: scripts/site-check-report.test.ts.
   ════════════════════════════════════════════════════════════════════════════════════════════════ */

import { FINDABLE_CONTACT_WHATSAPP, findableContactPhoneDisplay } from './findableOffer.ts';
import { canonicalTrade } from './trades.ts';
import { REPORT_SHORT_ORIGIN } from './reportSlug.ts';
import type { SiteRiskFinding, SiteRiskLevel, SiteRiskStoredFindings } from './siteRisk.ts';

/** The suffix that turns an audit link into its website-check page. Case-insensitive on the way in. */
export const SITE_CHECK_SUFFIX = '-check';

/** `k4m2p9-check` → `k4m2p9`; anything without the suffix → null. The caller then resolves the rest as any audit slug. */
export function splitCheckSlug(slug: string): string | null {
  const m = /^(.+)-check$/i.exec((slug || '').trim());
  return m ? m[1] : null;
}

/** The link that goes in the message: the audit's own short link with the suffix. */
export function siteCheckUrl(shortCode: string): string {
  return `${REPORT_SHORT_ORIGIN}/r/${shortCode}${SITE_CHECK_SUFFIX}`;
}

/* THE NO-AUDIT LINK (2026-12-07, feat/secure-sites-pipeline): a lead with a risky site but no AI audit gets its own code on its site-check row
   (lead_crawl_checks.check_code, migration 20270103090000): 8 characters from the audit short-code alphabet (audit codes are 6, so the two
   never clash). The link is the same /r/<code>-check; the page simply has no AI block. ⛔ Keep in step with lead_check_code() in that migration. */
export const LEAD_CHECK_CODE_LEN = 8;
const LEAD_CHECK_CODE_RE = /^[23456789abcdefghjkmnpqrstuvwxyz]{8}$/i;
export function isLeadCheckCode(s: string): boolean { return LEAD_CHECK_CODE_RE.test((s || '').trim()); }

/** The button / link is offered only when the stored site risk is high or medium. */
export function siteCheckLinkAllowed(level: string | null | undefined): boolean {
  return level === 'high' || level === 'medium';
}

/* ── the two stat boxes, and the sources line ── */
export const SITE_CHECK_STATS: readonly { big: string; text: string; source: string }[] = [
  { big: 'Nearly 1 in 2', text: 'UK small businesses were hit by a cyber attack or breach last year', source: 'UK Government Cyber Security Breaches Survey' },
  { big: '9 in 10', text: 'WordPress security holes are in add-ons', source: 'Patchstack, 2026' },
];
export const SITE_CHECK_AI_LINE = "AI is making cyber attacks more frequent and more effective. The UK's National Cyber Security Centre (part of GCHQ) says AI tools are helping attackers find weak websites faster.";
export const SITE_CHECK_SOURCES = 'Sources: UK Government, Cyber Security Breaches Survey; Patchstack, 2026; National Cyber Security Centre, Impact of AI on cyber threat from now to 2027.';
export const SITE_CHECK_BASIS = 'Based on a public check of your website only.';

/** Words that must never appear on the page (the test scans every rendered string for them). */
export const SITE_CHECK_BANNED = [/\bhacked\b/i, /unhackable/i, /guarantee/i, /zero downtime/i];

/* ── WordPress release dates, so "out of date" can say HOW out of date, from a fact ──
   Branch (major.minor) → release month. Older than 4.9 is all "several years". */
const WP_RELEASED: Record<string, string> = {
  '4.9': '2017-11', '5.0': '2018-12', '5.1': '2019-02', '5.2': '2019-05', '5.3': '2019-11', '5.4': '2020-03', '5.5': '2020-08',
  '5.6': '2020-12', '5.7': '2021-03', '5.8': '2021-07', '5.9': '2022-01', '6.0': '2022-05', '6.1': '2022-11', '6.2': '2023-03',
  '6.3': '2023-08', '6.4': '2023-11', '6.5': '2024-04', '6.6': '2024-07', '6.7': '2024-11', '6.8': '2025-04', '6.9': '2025-12',
};

/** Whole years between the branch's release and the check date; null when the branch is unknown. */
export function wpYearsBehind(version: string, checkedAtIso: string): number | null {
  const m = /^(\d+)\.(\d+)/.exec(version);
  if (!m) return null;
  const rel = WP_RELEASED[`${m[1]}.${m[2]}`];
  if (!rel) return Number(m[1]) < 4 || (Number(m[1]) === 4 && Number(m[2]) < 9) ? 9 : null;
  const [ry, rm] = rel.split('-').map(Number);
  const c = new Date(checkedAtIso);
  if (Number.isNaN(c.getTime())) return null;
  const months = (c.getUTCFullYear() - ry) * 12 + (c.getUTCMonth() + 1 - rm);
  return Math.floor(months / 12);
}

/** The year the WordPress branch was released (display only), or null when the branch is not in the list. */
export function wpReleaseYear(version: string): number | null {
  const m = /^(\d+)\.(\d+)/.exec(version);
  const rel = m ? WP_RELEASED[`${m[1]}.${m[2]}`] : undefined;
  return rel ? Number(rel.split('-')[0]) : null;
}

export interface SiteCheckLine { level: Exclude<SiteRiskLevel, 'low'>; text: string }
export const SITE_CHECK_MAX_FINDINGS = 3;

/** The current version named in a stored WordPress finding ("…the current version is 6.9."). */
function latestWpIn(text: string): string | null {
  return /current version is ([0-9]+(?:\.[0-9]+)*)/i.exec(text)?.[1] ?? null;
}
const WP_VERSION = /WordPress\s+([0-9]+(?:\.[0-9]+)*)/i;

/** ⛔ WORDPRESS IS SAID ONLY WHEN IT IS CLEARLY TRUE (Paul, 2026-12-06): a FULL MAJOR VERSION behind the current one (5.x when 6.x is
 *  current) AND released at least 3 years before the check, so 6.9 beside a new 7.0 is NOT said. One or two branches behind (6.7 → 6.9)
 *  still gets fixes in practice and is not shown. We hold no verified list of when each branch stopped getting security fixes, so the
 *  words "no longer getting security fixes" are never used. */
export function wpMajorBehind(version: string, latest: string, checkedAtIso: string): boolean {
  const a = /^(\d+)/.exec(version), b = /^(\d+)/.exec(latest);
  if (!a || !b || Number(a[1]) >= Number(b[1])) return false;
  const yrs = wpYearsBehind(version, checkedAtIso);
  return yrs !== null && yrs >= 3;
}

/** One plain line per stored finding (high / medium only), high first, plugins folded into one line. `max` caps the list (default 3);
 *  pass a big number to COUNT every problem. Nothing is invented: a line exists only for a finding in `stored`. */
export function siteCheckLines(stored: SiteRiskStoredFindings | null | undefined, checkedAtIso: string, max = SITE_CHECK_MAX_FINDINGS): SiteCheckLine[] {
  if (stored?.couldntCheck) return []; /* a check that could not be completed says nothing to the owner */
  const all = (stored?.findings ?? []).filter((f): f is SiteRiskFinding & { level: 'high' | 'medium' } => f.level === 'high' || f.level === 'medium');
  const out: SiteCheckLine[] = [];
  const plugins = all.filter((f) => f.kind === 'plugin');
  for (const f of all) {
    if (f.kind === 'plugin') continue;
    let text: string | null = null;
    switch (f.kind) {
      case 'wordpress': {
        const v = WP_VERSION.exec(f.text)?.[1] ?? stored?.wordpress?.version ?? null;
        const latest = latestWpIn(f.text);
        if (!v || !latest || !wpMajorBehind(v, latest, checkedAtIso)) { text = null; break; }
        text = `Your website runs on WordPress software that is over ${wpYearsBehind(v, checkedAtIso)} years out of date.`;
        break;
      }
      case 'https':
        text = f.id === 'http-no-redirect'
          ? 'Anyone who types your plain web address gets a page with no padlock, which browsers label "Not secure".'
          : `Your website has no padlock, so browsers warn visitors it's "Not secure".`;
        break;
      case 'certificate': text = f.id === 'certificate-www'
        ? "Your website's security certificate does not cover one version of your web address (with or without www), so visitors who use it get a browser warning."
        : "Your website's security certificate is not valid, so visitors' browsers warn them before they get in."; break;
      case 'down': text = f.id === 'error-page' ? 'Your website was showing an error page when we checked it.' : f.level === 'high' ? 'Your website was showing a server error when we checked it.' : 'Your website did not answer when we checked it.'; break;
      case 'slow': text = f.text.replace(/^The homepage took/, 'Your homepage took'); break;
      case 'google_warning': text = 'Google is showing a warning on your website.'; break;
      /* Shown again 2026-12-06, after the detector's three fixes (visible text only, real gambling terms only, links must go to another
         domain) and Paul's spot-check of the 8 flagged leads (docs/site-risk-spam-spotcheck.md). */
      case 'hidden_spam': text = f.text.replace(/^The homepage contains/, 'Your homepage contains'); break;
      case 'redirect_script': text = f.text.replace(/^The homepage/, 'Your homepage'); break;
      default: text = null;
    }
    if (text) out.push({ level: f.level, text });
  }
  if (plugins.length) {
    out.push({
      level: plugins.some((p) => p.level === 'high') ? 'high' : 'medium',
      text: plugins.length === 1 ? 'One of the add-ons on your website is out of date.' : `${plugins.length} of the add-ons on your website are out of date.`,
    });
  }
  const rank = { high: 1, medium: 0 } as const;
  return out.map((l, i) => ({ l, i })).sort((a, b) => rank[b.l.level] - rank[a.l.level] || a.i - b.i).map((x) => x.l).slice(0, max);
}

/* ── names ── */

const SMALL = new Set(['and', 'of', 'the', 'for', 'in', 'on', 'at', 'to', '&']);
/** "J.L.RENOVATION LTD" → "J.L. Renovation"; "M&S GAS AND HEATING LTD" → "M&S Gas and Heating". Shouting (no lower-case letter) is
 *  title-cased; a name with mixed case is left alone. A trailing Ltd / Limited is dropped for display (it is only the company form). */
export function tidyBusinessName(raw: string | null | undefined): string {
  let s = String(raw ?? '').replace(/\s+/g, ' ').trim();
  if (!s) return '';
  s = s.replace(/[\s,]+(?:ltd|limited)\.?$/i, '').trim();
  if (/[a-z]/.test(s)) return s;
  s = s.replace(/([A-Za-z])\.(?=[A-Za-z]{2,})/g, '$1. ');
  return s.split(' ').map((w, i) => {
    const lower = w.toLowerCase();
    if (i > 0 && SMALL.has(lower)) return lower;
    if (/\./.test(w) && /^(?:[A-Za-z]\.)+$/.test(w)) return w.toUpperCase();   // initials: J.L.
    if (/&/.test(w) && w.length <= 5) return w.toUpperCase();                    // M&S
    if (w.length <= 3 && !/[aeiou]/i.test(w)) return w.toUpperCase();            // JJ, MRB
    return lower.replace(/(^|[-'])([a-z])/g, (_m, p, c) => p + c.toUpperCase());
  }).join(' ');
}

/* ── the AI line ── */

/** "Plumbers" → "a plumber", "Driving instructors" → "a driving instructor". Empty in, empty out. */
export function tradePhrase(businessType: string | null | undefined): string {
  let t = String(businessType ?? '').trim().toLowerCase().split(/\s*(?:,|\/| or | and )\s*/)[0].trim();
  if (!t) return '';
  if (/[^s]s$/.test(t) && !/(ss|us|is)$/.test(t)) t = t.slice(0, -1);
  return `${/^[aeiou]/.test(t) ? 'an' : 'a'} ${t}`;
}

/* ⛔ THE TRADE IS NOT THE BUSINESS'S OWN WORD (2026-12-06). audit.business_type is the SEARCH the lead was found with ("Plumbers"),
   copied from search_keyword; Google returns businesses that are not that trade (J.L. Renovation turned up under "Plumbers").
   So the AI line says "We asked AI for a plumber" only when the business's own name or website corroborates the trade. No match,
   an unknown trade or no name = no AI line. */
const TRADE_WORDS: Record<string, RegExp> = {
  plumber: /plumb|heating|boiler|\bgas\b|drain/i,
  locksmith: /lock|\bkeys?\b/i,
  electrician: /electric|sparks/i,
  accountant: /account|bookkeep|\btax\b|payroll/i,
  'driving-instructor': /driv|motoring|tuition|instructor|lessons/i,
  'mobile-mechanic': /mechanic|garage|\bauto|motor|repair/i,
  'mobile-valeting': /valet|detail|car ?wash/i,
  roofer: /roof/i,
  'web-designer': /web|design|digital|\bseo\b|marketing|agency/i,
  'language-school': /language|english|school/i,
  solicitor: /solicitor|\blaw|legal|llp/i,
  'private-clinic': /clinic|dental|dentist|physio|aesthet|medical|health/i,
};
/** True when the business's name or website domain carries a word of the trade it was searched under. */
export function tradeCorroborated(businessType: string | null | undefined, businessName: string, domain: string): boolean {
  const slug = canonicalTrade(businessType)?.slug;
  const re = slug ? TRADE_WORDS[slug] : null;
  return !!re && re.test(`${businessName} ${domain}`);
}

export interface SiteCheckAi { what: string; where: string; names: string[] }

/** The "who AI recommends instead" block's data, only when Gemini AND Google's AI Overview did not name the business and the audit's
 *  answers named other firms (up to 3, tidied). Returns null otherwise: never a guess. */
export function siteCheckAiBlock(m: {
  engines: { gemini: { named: number; answers: number } };
  overview: { named: number };
  rivals: { name: string }[];
}, what: string, where: string): SiteCheckAi | null {
  if (!(m.engines.gemini.answers > 0 && m.engines.gemini.named === 0 && m.overview.named === 0)) return null;
  const names = [...new Set(m.rivals.map((r) => tidyBusinessName(r.name)).filter(Boolean))].slice(0, 3);
  if (!names.length || !what.trim() || !where.trim()) return null;
  return { what: what.trim(), where: where.trim(), names };
}

/* ── the page ── */

export interface SiteCheckInput {
  businessName: string;
  town: string;
  /** Domain only, e.g. "example.co.uk". */
  domain: string;
  /** The (up to 3) findings shown. */
  lines: SiteCheckLine[];
  /** Every high / medium problem the check made, for the bar's count and colour (>= lines.length). Absent = lines. */
  problemCount?: number;
  ai: SiteCheckAi | null;
  /** "6 Dec 2026" — top right of the header. */
  dateLabel?: string | null;
}

export function esc(s: unknown): string {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

export function domainOf(url: string): string {
  try { return new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`).hostname.replace(/^www\./i, ''); } catch { return ''; }
}

const TICK = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>';

/** How we fix it — four plain lines. No promise of a result: being named is never guaranteed. */
export const SITE_CHECK_DOES: readonly { title: string; line: string }[] = [
  { title: 'Get found on AI', line: 'We make your website easy for AI to read, so it can name you when customers ask who to call.' },
  { title: 'Much harder to hack', line: 'Up-to-date software and tighter settings close the gaps most attacks use.' },
  { title: 'Stays online', line: 'We watch your site, so a problem is spotted and fixed before your customers find it.' },
  { title: 'We look after it', line: 'Updates, backups and fixes are ours to handle, not yours.' },
];

const CSS = `:root{--ink:#101114;--txt:#1d1f24;--mut:#5f636c;--line:#e4e1d8;--paper:#fff;--btn:#f5b301;--red:#c62828;--amb:#f5a623}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}
body{margin:0;background:#f1efe9;color:var(--txt);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;line-height:1.45}
.sc{max-width:760px;margin:0 auto;background:var(--paper);min-height:100vh}
.sc-head{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:16px 22px;border-bottom:1px solid var(--line)}
.sc-wm{font-weight:800;font-size:21px;letter-spacing:-.01em;color:var(--ink)}.sc-wm i{font-style:normal;color:var(--btn)}
.sc-date{font-size:13px;color:var(--mut);text-align:right}
.sc-bar{padding:14px 22px;display:flex;flex-direction:column;gap:2px}
.sc-bar b{font-size:19px;font-weight:800}.sc-bar span{font-size:15px}
.sc-bar--high{background:var(--red);color:#fff}.sc-bar--medium{background:var(--amb);color:#2a1c00}
.sc-body{padding:22px 22px 8px}
.sc-name{margin:0;font-size:30px;line-height:1.15;font-weight:800;color:var(--ink)}
.sc-town{margin:4px 0 0;color:var(--mut);font-size:15px}
.sc-ailine{margin:14px 0 0;font-size:15px;line-height:1.5}
.sc h2{margin:26px 0 10px;font-size:12px;font-weight:800;letter-spacing:.14em;text-transform:uppercase;color:var(--mut)}
.sc-find{list-style:none;margin:0;padding:0;display:grid;gap:10px}
.sc-find li{display:flex;gap:12px;align-items:flex-start;border:1px solid var(--line);border-radius:12px;padding:13px 14px;font-size:16px}
.sc-tag{flex:none;margin-top:1px;font-size:11px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;padding:3px 8px;border-radius:6px;min-width:64px;text-align:center}
.sc-tag--high{background:#fde8e8;color:var(--red)}.sc-tag--medium{background:#fff1d6;color:#8a5a00}
.sc-ai{background:#f7f5f1;border:1px solid var(--line);border-radius:12px;padding:14px;font-size:16px}.sc-ai-q{margin:0 0 10px;color:var(--mut);font-size:14px}.sc-rank{list-style:none;margin:0;padding:0;display:grid;gap:8px}.sc-rank li{display:flex;align-items:center;gap:10px;font-weight:600}.sc-n{flex:none;width:22px;height:22px;border-radius:50%;background:#e4e1d8;color:var(--ink);font-size:12px;font-weight:800;display:flex;align-items:center;justify-content:center}.sc-not{margin:12px 0 0;padding-top:10px;border-top:1px solid var(--line);color:var(--red);font-weight:800}
.sc-stats{display:grid;grid-template-columns:1fr;gap:10px}
.sc-stat{border:1px solid var(--line);border-top:3px solid var(--red);border-radius:10px;padding:11px 13px}
.sc-stat b{display:block;font-size:20px;line-height:1.1;color:var(--ink)}.sc-stat span{display:block;font-size:13.5px;margin-top:3px}.sc-stat small{display:block;margin-top:4px;color:var(--mut);font-size:11.5px}
.sc-fix{list-style:none;margin:0;padding:0;display:grid;gap:12px}
.sc-fix li{display:flex;gap:12px;align-items:flex-start}
.sc-tick{flex:none;width:30px;height:30px;border-radius:50%;background:#e6f4ea;color:#1e7a3c;display:flex;align-items:center;justify-content:center}
.sc-fix b{display:block;font-size:16px;color:var(--ink)}.sc-fix span{display:block;color:var(--mut);font-size:14.5px}
.sc-call{margin:26px 22px 0;background:var(--ink);color:#f3f1ec;border-radius:16px;padding:22px 18px;text-align:center}
.sc-call h3{margin:0 0 6px;font-size:22px}.sc-call p{margin:0 0 16px;color:#b6b8bf;font-size:15px}
.sc-btn{display:inline-flex;align-items:center;justify-content:center;min-height:50px;padding:13px 26px;border-radius:999px;background:var(--btn);color:#101114;font-weight:800;font-size:16px;text-decoration:none}
.sc-foot{padding:18px 22px 30px;color:var(--mut);font-size:12px;line-height:1.5}.sc-foot p{margin:0 0 4px}
@media(min-width:640px){.sc-head{padding:20px 32px}.sc-bar{padding:16px 32px}.sc-body{padding:28px 32px 8px}.sc-call{margin:30px 32px 0}.sc-foot{padding:20px 32px 36px}.sc-name{font-size:38px}.sc-stats{grid-template-columns:1fr 1fr}}
@media print{body{background:#fff}.sc{max-width:none}}`;

/** The complete, self-contained HTML document: a white printed-report page, dark only for the call box. */
export function renderSiteCheckHtml(i: SiteCheckInput): string {
  const name = tidyBusinessName(i.businessName) || i.businessName;
  const n = Math.max(i.problemCount ?? 0, i.lines.length);
  const worst = i.lines.some((l) => l.level === 'high') ? 'high' : i.lines.length ? 'medium' : null;
  const bar = worst ? `<div class="sc-bar sc-bar--${worst}" data-testid="sc-bar" data-level="${worst}"><b>${worst === 'high' ? 'High risk' : 'Needs attention'}</b><span>We found ${n} problem${n === 1 ? '' : 's'} on your website</span></div>` : '';
  const wa = `https://wa.me/${FINDABLE_CONTACT_WHATSAPP}?text=${encodeURIComponent(`Hi, this is ${name} - I saw my website check and I'd like the free 10-minute call.`)}`;
  const found = i.lines.length || i.ai ? `
<h2 data-testid="sc-found">What we found${i.domain ? ` on ${esc(i.domain)}` : ''}</h2>
${i.lines.length ? `<ul class="sc-find">${i.lines.map((l) => `<li data-level="${l.level}"><span class="sc-tag sc-tag--${l.level}">${l.level === 'high' ? 'High' : 'Medium'}</span><span>${esc(l.text)}</span></li>`).join('')}</ul>` : ''}
` : '';
  const aiBlock = i.ai ? `
<h2>Who AI recommends instead of you</h2>
<div class="sc-ai" data-testid="sc-ai"><p class="sc-ai-q">We asked AI for ${esc(i.ai.what)} in ${esc(i.ai.where)}.</p>
<ol class="sc-rank">${i.ai.names.map((n, k) => `<li><span class="sc-n">${k + 1}</span><span>${esc(n)}</span></li>`).join('')}</ol>
<p class="sc-not">Not ${esc(name)}</p></div>` : '';
  return `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Website check for ${esc(name)} | Findable</title><meta name="robots" content="noindex, nofollow, noarchive, nosnippet"><meta name="theme-color" content="#ffffff">
<style>${CSS}</style></head><body><div class="sc">
<header class="sc-head"><div class="sc-wm">Findable<i>.</i></div><div class="sc-date">Website check${i.dateLabel ? ` · ${esc(i.dateLabel)}` : ''}</div></header>
${bar}
<main class="sc-body">
<h1 class="sc-name" data-testid="sc-for">${esc(name)}</h1>${i.town ? `<p class="sc-town">${esc(i.town)}</p>` : ''}
${found ? `<p class="sc-ailine" data-testid="sc-ai-line">${esc(SITE_CHECK_AI_LINE)}</p>` : ''}${found}${aiBlock}
<h2>Why it matters</h2>
<div class="sc-stats">${SITE_CHECK_STATS.map((s) => `<div class="sc-stat"><b>${esc(s.big)}</b><span>${esc(s.text)}</span><small>${esc(s.source)}</small></div>`).join('')}</div>
<h2>How we fix it</h2>
<ul class="sc-fix">${SITE_CHECK_DOES.map((d) => `<li><span class="sc-tick">${TICK}</span><div><b>${esc(d.title)}</b><span>${esc(d.line)}</span></div></li>`).join('')}</ul>
</main>
<section class="sc-call"><h3>Free 10-minute call</h3><p>No pressure. We talk through what we found and what it would take to fix it.</p><a class="sc-btn" href="${esc(wa)}" data-testid="sc-whatsapp">Message us on WhatsApp</a><p style="margin:12px 0 0;font-size:13px">${esc(findableContactPhoneDisplay())}</p></section>
<footer class="sc-foot"><p>${esc(SITE_CHECK_SOURCES)}</p><p>${esc(SITE_CHECK_BASIS)}</p></footer>
</div></body></html>`;
}
