/* SIGNS OF A COMPROMISE (2026-12-06, feat/site-compromise-signals) — part of Site risk (siteRisk.ts). PASSIVE ONLY: it reads the homepage
   HTML crawl-check already fetched, plus Google's own verdict on the domain (Web Risk lookup, done by the caller).
   ⛔ WORDING IS FACTUAL, NEVER "hacked": "Google shows a warning on this site", "the homepage contains hidden links to casino sites". We say
   what is on the page, with the text quoted; we do not say how it got there. ⛔ Strict on purpose: a hidden block counts only when its own
   text or links carry spam words, a redirect only when the script does something a normal site does not. A false claim to a business owner
   costs more than a missed site. Pure — no network. */

export interface CompromiseFinding {
  id: string;
  kind: 'google_warning' | 'hidden_spam' | 'redirect_script';
  text: string;
  evidence: string;
}

/** Spam topics, each a word list. Whole-word, case-insensitive. */
const SPAM_TOPICS: { topic: string; re: RegExp }[] = [
  /* ⛔ "slot" ALONE IS NOT GAMBLING (Paul, 2026-12-06: a driving school's "a weekly slot lesson booking"). A real gambling term is needed:
     casino, betting, poker…, or a slot PHRASE (slot online / gacor / demo / maxwin / 88, "situs slot", "link alternatif"). */
  { topic: 'casino or betting', re: /\b(casino|casinos|poker|roulette|blackjack|sportsbook|betting|bookmaker|togel|judi|slot (?:online|gacor|demo|maxwin|88|777|terpercaya)|situs slot|link alternatif|daftar slot)\b/i },
  { topic: 'pharmacy', re: /\b(viagra|cialis|levitra|kamagra|tramadol|xanax|pharmacy online|buy (?:generic )?(?:viagra|cialis)|erectile)\b/i },
  { topic: 'payday loans', re: /\b(payday loans?|cash advance|instant loans?|online loans?|no credit check loans?)\b/i },
  { topic: 'adult content', re: /\b(porn|porno|xxx|escort|sex cams?|hentai)\b/i },
  { topic: 'counterfeit goods', re: /\b(replica (?:watches|bags)|fake rolex|cheap (?:nike|jerseys|ugg)|louis vuitton outlet|ray[- ]?ban outlet)\b/i },
];

/* Japanese spam: kana (hiragana / katakana) in a page that is not Japanese. Kanji alone is not used (shared with Chinese). */
const KANA = /[぀-ヿ]/g;
const KANA_MIN = 20;

const HIDDEN_STYLE = /(display\s*:\s*none|visibility\s*:\s*hidden|(?:left|top|text-indent)\s*:\s*-\s*\d{3,}|font-size\s*:\s*0(?:px|pt|em)?\s*(?:;|$|["'])|height\s*:\s*0(?:px)?\s*;[^"']*overflow\s*:\s*hidden|opacity\s*:\s*0\s*(?:;|["']))/i;

const decodeEntities = (s: string) => s.replace(/&amp;/g, '&').replace(/&#0*39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&nbsp;/g, ' ');
const stripTags = (s: string) => decodeEntities(s.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const snippet = (s: string, n = 220) => { const t = s.replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n) + '…' : t; };

function hostOf(u: string): string { try { return new URL(u).hostname.toLowerCase().replace(/^www\./, ''); } catch { return ''; } }
/** The last two labels (three for co.uk-style) — enough to tell "another site" from the same one. */
export function baseDomain(host: string): string {
  const p = host.replace(/^www\./, '').split('.').filter(Boolean);
  if (p.length <= 2) return p.join('.');
  const second = p[p.length - 2];
  return ['co', 'org', 'com', 'ac', 'gov', 'net', 'ltd', 'plc', 'me'].includes(second) && p[p.length - 1].length === 2 ? p.slice(-3).join('.') : p.slice(-2).join('.');
}

/** A link host that is itself a gambling site name (casino, bet365-style, slot, poker, judi, togel). */
const GAMBLING_HOST = /casino|\bbet\b|bet\d|\dbet|betting|slot|poker|judi|togel|sportsbook/i;
const absUrl = (h: string) => (h.startsWith('//') ? `https:${h}` : h);

function spamTopicsIn(text: string): string[] {
  return SPAM_TOPICS.filter((t) => t.re.test(text)).map((t) => t.topic);
}

/** The text a visitor reads: no comments, head, scripts, styles, templates, noscript, svg, tags or attributes, and no CSS that leaked into the text. */
export function visibleText(html: string): string {
  let t = (html || '')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<head\b[\s\S]*?<\/head>/gi, ' ')
    .replace(/<(script|style|noscript|template|svg|textarea)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]*>/g, ' ');
  t = decodeEntities(t);
  /* CSS written out as text ("…{display:flex;font-family:…}") is not reading matter. */
  for (let i = 0; i < 3; i++) t = t.replace(/[^{}]*\{[^{}]*:[^{}]*\}/g, ' ');
  return t.replace(/\s+/g, ' ').trim();
}

/** Hidden blocks (inline-styled invisible) whose own links or text carry spam words. */
export function findHiddenSpam(html: string, siteHost = ''): CompromiseFinding[] {
  const out: CompromiseFinding[] = [];
  const src = html || '';
  /* An element with an invisible inline style: take its opening tag and what follows up to its closing tag (a bounded window). */
  const re = /<(div|span|p|ul|li|section|aside|font|small|a)\b([^>]*\bstyle\s*=\s*["'][^"']*["'][^>]*)>/gi;
  let m: RegExpExecArray | null;
  const seen = new Set<string>();
  while ((m = re.exec(src))) {
    const styleMatch = /\bstyle\s*=\s*["']([^"']*)["']/i.exec(m[2]);
    if (!styleMatch || !HIDDEN_STYLE.test(styleMatch[1])) continue;
    const from = m.index;
    const close = new RegExp(`</${m[1]}>`, 'i').exec(src.slice(from + m[0].length, from + m[0].length + 6000));
    const block = src.slice(from, from + m[0].length + (close ? close.index + close[0].length : 1500));
    const links = [...block.matchAll(/<a\b[^>]*\bhref\s*=\s*["']([^"'#][^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi)].map((l) => ({ href: decodeEntities(l[1]), text: stripTags(l[2]) }));
    const own = m[1].toLowerCase() === 'a' ? [{ href: /href\s*=\s*["']([^"']*)["']/i.exec(m[2])?.[1] ?? '', text: stripTags(block) }] : [];
    const all = [...links, ...own];
    /* ⛔ HIDDEN-LINK SPAM MUST LINK OUT (Paul, 2026-12-06): a hidden block whose links all stay on the site's own domain (a driving school's
       own lesson text) is not link spam. Only links to ANOTHER domain count. */
    const outside = all.filter((l) => /^(?:https?:)?\/\//i.test(l.href) && !!hostOf(absUrl(l.href)) && (!siteHost || baseDomain(hostOf(absUrl(l.href))) !== baseDomain(siteHost)));
    if (all.length && !outside.length) continue;
    const topicsFound = new Set<string>();
    for (const l of outside) {
      for (const t of spamTopicsIn(`${l.text} ${decodeEntities(l.href).replace(/[-_/.]/g, ' ')}`)) topicsFound.add(t);
      if (GAMBLING_HOST.test(hostOf(absUrl(l.href)))) topicsFound.add('casino or betting');
    }
    /* Spam words in plain hidden text (no link at all) also count, but only when the block is mostly spam words, not a page that sells them. */
    const plain = stripTags(block);
    if (!all.length && spamTopicsIn(plain).length && plain.length < 600) for (const t of spamTopicsIn(plain)) topicsFound.add(t);
    if (!topicsFound.size) continue;
    const external = outside;
    const key = [...topicsFound].sort().join('|');
    if (seen.has(key)) continue;
    seen.add(key);
    const topics = [...topicsFound];
    out.push({
      id: `hidden-spam-${out.length + 1}`, kind: 'hidden_spam',
      text: `The homepage contains hidden ${all.length ? 'links' : 'text'} to ${topics.join(' and ')} that a visitor cannot see.`,
      evidence: `A block hidden with the style "${snippet(styleMatch[1], 90)}" contains: ${snippet(plain || all.map((l) => l.href).join(' '))}${external.length ? ` (links to ${[...new Set(external.map((l) => hostOf(l.href)))].filter(Boolean).slice(0, 4).join(', ')})` : ''}`,
    });
    if (out.length >= 3) break;
  }

  /* Japanese-keyword spam: kana text on a page that does not declare Japanese. */
  const lang = /<html[^>]*\blang\s*=\s*["']([a-z-]+)/i.exec(src)?.[1]?.toLowerCase() ?? '';
  if (!lang.startsWith('ja')) {
    /* ⛔ VISIBLE TEXT ONLY (Paul, 2026-12-06): Wix pages carry font lists (メイリオ, ヒラギノ角ゴ) in CSS, style attributes and scripts. */
    const visibleSrc = visibleText(src);
    const kana = visibleSrc.match(KANA) ?? [];
    if (kana.length >= KANA_MIN) {
      const at = visibleSrc.search(KANA);
      out.push({
        id: 'japanese-text', kind: 'hidden_spam',
        text: `The homepage contains ${kana.length} Japanese characters although the page is not in Japanese.`,
        evidence: `Page language is ${lang ? `"${lang}"` : 'not declared'}; text found near: ${snippet(visibleSrc.slice(Math.max(0, at - 60), at + 160))}`,
      });
    }
  }
  return out;
}

/** Hosts a normal site loads scripts from. */
const KNOWN_SCRIPT_HOSTS = /(?:^|\.)(?:google-analytics\.com|googleapis\.com|googletagmanager\.com|gstatic\.com|trust-provider\.com|trustlogo\.com|facebook\.net|facebook\.com|twitter\.com|jquery\.com|cloudflare\.com|bootstrapcdn\.com)$/i;

/** Scripts and tags that send a visitor to another site in a way a normal business site does not. */
export function findRedirectScripts(html: string, siteHost: string): CompromiseFinding[] {
  const out: CompromiseFinding[] = [];
  const src = html || '';
  const mine = baseDomain(siteHost);
  const foreign = (u: string) => { const h = hostOf(u); return !!h && baseDomain(h) !== mine; };

  /* A meta refresh to another site. */
  for (const m of src.matchAll(/<meta[^>]+http-equiv\s*=\s*["']refresh["'][^>]*content\s*=\s*["']\s*(\d+)\s*;\s*url=([^"']+)["']/gi)) {
    if (Number(m[1]) <= 2 && foreign(decodeEntities(m[2]).trim())) {
      out.push({ id: 'redirect-meta', kind: 'redirect_script', text: `The homepage sends visitors straight to another website (${hostOf(decodeEntities(m[2]).trim())}).`, evidence: `Meta refresh after ${m[1]}s to ${snippet(decodeEntities(m[2]).trim(), 160)}` });
      break;
    }
  }
  const scripts = [...src.matchAll(/<script\b(?![^>]*\bsrc\s*=)[^>]*>([\s\S]*?)<\/script>/gi)].map((s) => s[1]);
  for (const body of scripts) {
    if (body.length > 60_000) continue;
    const assignsLocation = /(?:window\.|document\.|top\.|self\.)?location(?:\.href)?\s*=\s*|location\.(?:replace|assign)\s*\(/i.test(body);
    /* Obfuscated: the target is built from base64 / char codes / a long run of %xx escapes and then used as a location or written as a script.
       ⛔ NOT the old protocol-switch idiom document.write(unescape("%3Cscript src='"+host+"google-analytics.com/ga.js'…")) (Google Analytics, jQuery,
       trust logos, iframe wrappers: 9 of 9 UK "redirect" flags on 2026-12-06 were these), and NOT an email-address scrambler (mailto / __eae_decode). */
    const emailScrambler = /mailto:|__eae_|eae_decode|email-decode/i.test(body);
    const longEscapes = /unescape\s*\(\s*["'](?:%[0-9a-f]{2}){40,}/i.test(body);
    const obfuscated = /(?:atob\s*\(|String\.fromCharCode|eval\s*\(\s*function\s*\(\s*p\s*,\s*a\s*,\s*c\s*,\s*k)/i.test(body) || longEscapes;
    if (assignsLocation && !emailScrambler && (obfuscated || /unescape\s*\(/i.test(body))) {
      out.push({ id: 'redirect-obfuscated', kind: 'redirect_script', text: 'The homepage contains a script that hides where it sends visitors (the address is encoded before the redirect).', evidence: snippet(body, 240) });
      break;
    }
    if (obfuscated && !emailScrambler && /document\.write\s*\(\s*(?:unescape|atob)/i.test(body)) {
      out.push({ id: 'redirect-written-script', kind: 'redirect_script', text: 'The homepage contains a script that writes another encoded script into the page.', evidence: snippet(body, 240) });
      break;
    }
    /* A script written from a plain encoded string whose src is a LITERAL address on another, unknown site. */
    const lit = /document\.write\s*\(\s*unescape\s*\(\s*["']([^"']+)["']/i.exec(body);
    if (lit && !emailScrambler) {
      let dec = lit[1]; try { dec = decodeURIComponent(lit[1]); } catch { /* keep raw */ }
      const sm = /<(?:script|iframe)[^>]+src\s*=\s*['"]?(?:https?:)?\/\/([^'"\/>\s]+)/i.exec(dec);
      if (sm && foreign(`https://${sm[1]}/`) && !KNOWN_SCRIPT_HOSTS.test(sm[1])) {
        out.push({ id: 'redirect-written-script', kind: 'redirect_script', text: 'The homepage contains a script that writes another encoded script into the page.', evidence: snippet(body, 240) });
        break;
      }
    }
    const plainTarget = /(?:window\.|document\.|top\.|self\.)?location(?:\.href)?\s*=\s*["'](https?:\/\/[^"']+)["']|location\.(?:replace|assign)\s*\(\s*["'](https?:\/\/[^"']+)["']/i.exec(body);
    const target = plainTarget?.[1] ?? plainTarget?.[2];
    /* Only when it fires unconditionally at load — not inside an if / function a normal site uses (language, mobile, login). */
    if (target && foreign(target) && !/\bif\s*\(|function\s*\w*\s*\(|=>|addEventListener|onclick|setTimeout/i.test(body.replace(/^\s*(?:\/\/[^\n]*\n|\/\*[\s\S]*?\*\/)*/g, '')) && body.length < 600) {
      out.push({ id: 'redirect-external', kind: 'redirect_script', text: `The homepage contains a script that sends every visitor to another website (${hostOf(target)}).`, evidence: snippet(body, 240) });
      break;
    }
  }
  return out;
}

export interface WebRiskVerdict { threats: string[] }
const THREAT_WORDS: Record<string, string> = { MALWARE: 'malware', SOCIAL_ENGINEERING: 'deceptive content (phishing)', UNWANTED_SOFTWARE: 'unwanted software' };

export function googleWarningFinding(host: string, v: WebRiskVerdict | null, checkedAt: string): CompromiseFinding | null {
  if (!v || !v.threats.length) return null;
  const words = v.threats.map((t) => THREAT_WORDS[t] ?? t.toLowerCase().replace(/_/g, ' '));
  return {
    id: 'google-warning', kind: 'google_warning',
    text: `Google shows a warning on this site (flagged for ${words.join(' and ')}).`,
    evidence: `Google Web Risk lookup of ${host} on ${checkedAt.slice(0, 10)} returned: ${v.threats.join(', ')}.`,
  };
}

export function compromiseFindings(i: { html: string; host: string; webRisk: WebRiskVerdict | null; checkedAt: string; readable: boolean }): CompromiseFinding[] {
  const out: CompromiseFinding[] = [];
  const g = googleWarningFinding(i.host, i.webRisk, i.checkedAt);
  if (g) out.push(g);
  if (i.readable) out.push(...findHiddenSpam(i.html, i.host), ...findRedirectScripts(i.html, i.host));
  return out;
}
