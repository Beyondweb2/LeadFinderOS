/* ============================================================
   SIGNS OF A COMPROMISE (2026-12-06, feat/site-compromise-signals): Google's warning, hidden spam links / text, redirect scripts.
   Pins: each is HIGH with the evidence quoted; wording is factual (never "hacked"); a normal site (hidden mobile menu, language redirect,
   a casino's own page) is NOT flagged; no Google key = "not run", never a claim; the key goes in a header, never a URL; passive.

   Run: npx tsx scripts/site-compromise.test.ts
   ============================================================ */
import fs from 'node:fs';
import path from 'node:path';
import { baseDomain, findHiddenSpam, findRedirectScripts, googleWarningFinding } from '../src/lib/siteCompromise.ts';
import { assessSiteRisk, siteRiskColumns, withWebRisk, type SiteRiskInput } from '../src/lib/siteRisk.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');
let failures = 0;
function ok(cond: unknown, label: string) {
  if (cond) console.log(`  PASS ${label}`);
  else { failures++; console.log(`  FAIL ${label}`); }
}

const HEADERS = { 'strict-transport-security': 'x', 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'content-security-policy': 'x', 'referrer-policy': 'x' };
const base = (html: string, over: Partial<SiteRiskInput> = {}): SiteRiskInput => ({
  homeUrl: 'https://smithplumbing.co.uk/', finalUrl: 'https://smithplumbing.co.uk/', responded: true, status: 200, blocked: false, html, headers: HEADERS, ms: 500, checkedAt: '2026-12-06T10:00:00.000Z', ...over,
});

const SPAM_HTML = `<html lang="en-GB"><body><h1>Smith Plumbing</h1><p>Call us</p>
<div style="position:absolute;left:-9999px"><a href="https://cheap-viagra-shop.example/buy">Buy Viagra online</a> <a href="https://best-online-casino.example/">online casino bonus</a></div>
</body></html>`;

console.log('hidden spam');
let f = findHiddenSpam(SPAM_HTML);
ok(f.length === 1 && f[0].kind === 'hidden_spam' && f[0].text === 'The homepage contains hidden links to pharmacy and casino or betting that a visitor cannot see.', 'hidden links to pharmacy + casino sites: factual line');
ok(f[0].evidence.includes('Buy Viagra online') && f[0].evidence.includes('left:-9999px') && f[0].evidence.includes('cheap-viagra-shop.example'), 'evidence quotes the hidden text, the style and the link host');
ok(findHiddenSpam('<div style="display:none"><a href="/about">About us</a><a href="/contact">Contact</a></div>').length === 0, 'a hidden mobile menu with normal links is NOT flagged');
ok(findHiddenSpam('<html><body><h1>Lucky Star Casino</h1><a href="/casino-games">Casino games</a><p>Slots and poker</p></body></html>').length === 0, 'a visible casino business page is NOT flagged (only hidden blocks count)');
ok(findHiddenSpam('<span style="display:none">payday loans cheap payday loan online</span>').length === 1, 'hidden plain text of loan spam is flagged, as text');
ok(findHiddenSpam('<span style="display:none">payday loans</span>')[0].text.includes('hidden text'), '...worded as text, not links');
const JP = '<html lang="en"><head><title>Smith Plumbing</title></head><body><p>' + 'ブランドコピー品激安通販専門店ルイヴィトン財布コピーシャネル'.repeat(2) + '</p></body></html>';
f = findHiddenSpam(JP);
ok(f.length === 1 && f[0].id === 'japanese-text' && /Japanese characters although the page is not in Japanese/.test(f[0].text) && f[0].evidence.includes('ブランド'), 'Japanese text on an English page is flagged with the text quoted');
ok(findHiddenSpam(JP.replace('lang="en"', 'lang="ja"')).length === 0, 'a Japanese-language page is not flagged');
ok(findHiddenSpam('<html lang="en"><body>Sushi 寿司 ラーメン</body></html>').length === 0, 'a few Japanese words (a restaurant menu) are not flagged');

console.log('redirect scripts');
ok(findRedirectScripts('<script>window.location="https://spam-site.example/land";</script>', 'smithplumbing.co.uk').length === 1, 'an unconditional redirect to another site is flagged');
const obf = findRedirectScripts('<script>var u=atob("aHR0cHM6Ly9zcGFt");window.location.href=u;</script>', 'smithplumbing.co.uk');
ok(obf.length === 1 && obf[0].text.includes('hides where it sends visitors') && obf[0].evidence.includes('atob('), 'a redirect to an encoded address is flagged, script quoted');
ok(findRedirectScripts('<script>document.write(unescape("%3Cscript src=%27http://x.example/a.js%27%3E%3C/script%3E"));</script>', 'a.co.uk').length === 1, 'a script writing an encoded script is flagged');
ok(findRedirectScripts('<meta http-equiv="refresh" content="0;url=https://other-domain.example/x">', 'smithplumbing.co.uk').length === 1, 'an instant meta refresh to another site is flagged');
ok(findRedirectScripts('<meta http-equiv="refresh" content="0;url=https://www.smithplumbing.co.uk/home">', 'smithplumbing.co.uk').length === 0, 'a meta refresh within the same site is not');
ok(findRedirectScripts('<script>if (navigator.language==="fr") { window.location = "https://smith.fr/"; }</script>', 'smithplumbing.co.uk').length === 0, 'a language redirect inside an if is not');
ok(findRedirectScripts('<script>window.location = "/new-page";</script>', 'smithplumbing.co.uk').length === 0, 'a redirect inside the site is not');
ok(findRedirectScripts('<script>function go(){ window.location = "https://booking.example/"; }</script>', 'smithplumbing.co.uk').length === 0, 'a redirect inside a function (a button) is not');
/* ⛔ 2026-12-06: the 9 UK "redirect" flags were all ordinary old scripts. None may flag. */
const BENIGN_SCRIPTS = [
  String.raw`<script>var gaJsHost = (("https:" == document.location.protocol) ? "https://ssl." : "http://www."); document.write(unescape("%3Cscript src='" + gaJsHost + "google-analytics.com/ga.js' type='text/javascript'%3E%3C/script%3E"));</script>`,
  String.raw`<script>var jqJsHost = (("https:" == document.location.protocol) ? "https://" : "http://"); document.write(unescape("%3Cscript src='" + jqJsHost + "ajax.googleapis.com/ajax/libs/jquery/1.11.0/jquery.min.js' type='text/javascript'%3E%3C/script%3E"));</script>`,
  String.raw`<script>//<![CDATA[ var tlJsHost = ((window.location.protocol == "https:") ? "https://secure.trust-provider.com/" : "http://www.trustlogo.com/"); document.write(unescape("%3Cscript src='" + tlJsHost + "trustlogo/javascript/trustlogo.js' type='text/javascript'%3E%3C/script%3E")); //]]></script>`,
  String.raw`<script>document.write(unescape("%3Ciframe id=\"fb_iframe\" src=\"JH_Roofing.php\" + window.location.search + \" width=\"100%\" height=\"1042\"%3E%3C/iframe%3E"));</script>`,
  String.raw`<script>var __eae_open = function (str) { document.location.href = __eae_decode(str); }; var __eae_decode = function (str) { return str.replace(/[a-zA-Z]/g, function(c) { return String.fromCharCode((c <= "Z" ? 90 : 122) >= (c = c.charCodeAt(0) + 1) ? c : c - 26); }); };</script>`,
];
for (const b of BENIGN_SCRIPTS) ok(findRedirectScripts(b, 'smithplumbing.co.uk').length === 0, 'a normal old script is not a redirect: ' + b.slice(0, 50));
ok(findRedirectScripts('<script>document.write(unescape("' + '%61'.repeat(60) + '"));var u=atob("x");</script>', 'a.co.uk').length === 1, 'a long run of encoded characters written as a script is still flagged');
ok(baseDomain('www.smithplumbing.co.uk') === 'smithplumbing.co.uk' && baseDomain('shop.example.com') === 'example.com', 'base domain');

console.log('Google warning');
const g = googleWarningFinding('smithplumbing.co.uk', { threats: ['MALWARE', 'SOCIAL_ENGINEERING'] }, '2026-12-06T10:00:00Z');
ok(g?.text === 'Google shows a warning on this site (flagged for malware and deceptive content (phishing)).' && g.evidence.includes('MALWARE, SOCIAL_ENGINEERING') && g.evidence.includes('2026-12-06'), 'Google warning: factual line, threat types and date quoted');
ok(googleWarningFinding('a.co.uk', { threats: [] }, '2026-12-06T10:00:00Z') === null && googleWarningFinding('a.co.uk', null, '2026-12-06T10:00:00Z') === null, 'clear or not run = no finding');

console.log('in the risk');
let r = assessSiteRisk(base(SPAM_HTML));
ok(r.level === 'high' && r.findings[0].kind === 'hidden_spam' && r.findings[0].level === 'high', 'hidden spam makes the site HIGH risk');
r = assessSiteRisk(base('<html><body>ok</body></html>', { webRisk: { threats: ['MALWARE'] } }));
ok(r.level === 'high' && r.findings[0].id === 'google-warning' && r.checks?.webRisk === 'flagged', 'a Google warning makes it HIGH, check recorded as flagged');
r = assessSiteRisk(base('<html><body>ok</body></html>', { webRisk: { threats: [] } }));
ok(r.level === 'low' && r.checks?.webRisk === 'clear', 'Google clear is recorded as clear');
r = assessSiteRisk(base('<html><body>ok</body></html>'));
ok(r.checks?.webRisk === 'not_run' && r.level === 'low', 'no lookup = not run, nothing said');
r = assessSiteRisk(base(SPAM_HTML, { blocked: true, status: 403 }));
ok(r.findings.length === 0, 'a page that blocked OUR check is not scanned for spam');
ok(!/hack|compromis|infect/i.test(JSON.stringify(assessSiteRisk(base(SPAM_HTML, { webRisk: { threats: ['MALWARE'] } })).findings.map((x) => x.text))), 'no finding text says hacked / compromised / infected');
ok((siteRiskColumns(r).site_risk_findings as { checks: unknown }).checks !== undefined, 'the stored findings carry which checks ran');

console.log('Google-only pass');
const before = assessSiteRisk(base(SPAM_HTML)); // checked without Google: not_run
const stored = (siteRiskColumns(before) as { site_risk_findings: never }).site_risk_findings;
const flagged = withWebRisk(stored, 'smithplumbing.co.uk', { threats: ['MALWARE'] }, '2026-12-07T10:00:00Z') as { site_risk: string; site_risk_findings: { findings: { id: string; level: string }[]; checks: { webRisk: string }; wordpress: unknown } };
ok(flagged.site_risk === 'high' && flagged.site_risk_findings.findings[0].id === 'google-warning' && flagged.site_risk_findings.checks.webRisk === 'flagged' && flagged.site_risk_findings.findings.length === before.findings.length + 1, 'a Google warning is added in front of what was stored; nothing else changes');
const lowStored = (siteRiskColumns(assessSiteRisk(base('<html><body>ok</body></html>'))) as { site_risk_findings: never }).site_risk_findings;
const clear = withWebRisk(lowStored, 'a.co.uk', { threats: [] }, '2026-12-07T10:00:00Z') as { site_risk: string; site_risk_findings: { checks: { webRisk: string } } };
ok(clear.site_risk === 'low' && clear.site_risk_findings.checks.webRisk === 'clear', 'a clear answer is recorded and the level is unchanged');
ok(withWebRisk(lowStored, 'a.co.uk', null, '2026-12-07T10:00:00Z') === null && withWebRisk(null, 'a.co.uk', { threats: [] }, 'x') === null, 'no answer from Google (or nothing stored) = nothing is written');
const again = withWebRisk(flagged.site_risk_findings as never, 'smithplumbing.co.uk', { threats: [] }, '2026-12-08T10:00:00Z') as { site_risk_findings: { findings: { id: string }[] } };
ok(!again.site_risk_findings.findings.some((f) => f.id === 'google-warning'), 'a later clear answer removes an old Google warning (never a stale one)');
const bf = read('supabase/functions/site-risk-backfill/index.ts');
ok(bf.includes('google_only') && bf.includes('lookupWebRisk') && bf.indexOf('body.google_only === true') > 0 && bf.indexOf('body.google_only === true') < bf.indexOf('readHome(homeUrl)'), 'the backfill has a Google-only mode that returns before any site fetch');

console.log('wiring (passive)');
const fetchSrc = read('supabase/functions/_shared/site-risk-fetch.ts');
ok(fetchSrc.includes('GOOGLE_WEB_RISK_API_KEY') && fetchSrc.includes('X-Goog-Api-Key') && !/uris:search\?[^`"']*key=/.test(fetchSrc), 'the Google key is read from an env secret and sent in a header, never in the URL');
ok(/if \(!key\) return null/.test(fetchSrc), 'no key = the lookup is off');
ok(fetchSrc.includes('WEB_RISK_MAX_PER_INVOCATION'), 'a per-run cap on Google calls');
ok(!/wp-login|wp-admin|xmlrpc/i.test(fetchSrc + read('src/lib/siteCompromise.ts').replace(/\/\*[\s\S]*?\*\//g, '')), 'no login / admin paths are touched');

/* ── Paul's spot-check of the 8 flagged leads (2026-12-06): 6 false alarms must pass clean, the 2 real ones must still flag ── */
import { SPAM_SPOTCHECK } from './site-risk-spam-fixtures.ts';
import { compromiseFindings, visibleText } from '../src/lib/siteCompromise.ts';
for (const x of SPAM_SPOTCHECK) {
  const hits = compromiseFindings({ html: x.html, host: x.host, webRisk: null, checkedAt: '2026-12-06T00:00:00Z', readable: true });
  ok(x.flag ? hits.some((h) => h.kind === 'hidden_spam') : hits.length === 0, `spot-check #${x.n} ${x.name}: ${x.flag ? 'still flagged' : 'clean'} (${x.why})`);
}
ok(findHiddenSpam('<div style="display:none">weekly slot lesson booking</div>', 'x.co.uk').length === 0, '"slot" alone in hidden text is not gambling');
ok(findHiddenSpam('<div style="display:none"><a href="https://example-casino.com/">Play</a></div>', 'x.co.uk').length === 1, 'a gambling domain is enough');
ok(findHiddenSpam('<div style="display:none"><a href="https://other.com/">slot gacor online</a></div>', 'x.co.uk').length === 1, 'a real slot phrase to another domain flags');
ok(findHiddenSpam('<div style="display:none"><a href="/slot-gacor-online">slot gacor online</a></div>', 'x.co.uk').length === 0, 'hidden links that stay on the site are not link spam');
ok(visibleText('<head><style>a{x:y}</style></head><body><p style="font-family:メイリオ">Hello</p><script>var a="ヒラギノ"</script></body>') === 'Hello', 'visible text drops head, style, attributes, scripts');
ok(findHiddenSpam('<html lang="en"><body>' + 'こんにちは世界ラーメン寿司カレーうどん'.repeat(3) + '</body></html>').length === 1, 'real visible Japanese text on an English page still flags');

console.log(failures ? `\n${failures} FAILED` : '\nall passed');
process.exit(failures ? 1 : 0);
