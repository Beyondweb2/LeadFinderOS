/* ============================================================
   SITE RISK (2026-12-06, feat/site-risk-check): the passive facts about a site's hacking / downtime risk.
   Pins: WordPress + plugin versions read only from what the page shows; "out of date" only against a known current
   version; no HTTPS / bad certificate / down / slow / missing headers; a site that blocked OUR check is never judged;
   the filter and pill read the stored level; and the edge wiring stays passive (no extra paths, no paid calls).

   Run: npx tsx scripts/site-risk.test.ts
   ============================================================ */
import fs from 'node:fs';
import path from 'node:path';
import {
  assessSiteRisk, missingSecurityHeaders, readPlugins, readWordPress, siteRiskColumns, siteRiskMatches, siteRiskPillView, versionBehind, wpCoreLevel,
  type SiteRiskInput,
} from '../src/lib/siteRisk.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');
let failures = 0;
function ok(cond: unknown, label: string) {
  if (cond) console.log(`  PASS ${label}`);
  else { failures++; console.log(`  FAIL ${label}`); }
}

const ALL_HEADERS = { 'strict-transport-security': 'max-age=1', 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'content-security-policy': "default-src 'self'", 'referrer-policy': 'no-referrer' };
const WP58 = '<html><head><meta name="generator" content="WordPress 5.8.1" /><link rel="stylesheet" href="/wp-content/plugins/contact-form-7/includes/css/styles.css?ver=5.4"><script src="/wp-content/plugins/elementor/assets/js/x.js?ver=3.5.0"></script></head><body>Hi</body></html>';
function input(over: Partial<SiteRiskInput> = {}): SiteRiskInput {
  return {
    homeUrl: 'https://shop.example.co.uk/', finalUrl: 'https://shop.example.co.uk/', responded: true, status: 200, blocked: false, html: '<html><body>ok</body></html>',
    headers: { ...ALL_HEADERS }, ms: 600, checkedAt: '2026-12-06T10:00:00.000Z', latest: { core: '6.9.1', plugins: { 'contact-form-7': '6.0.1', elementor: '3.5.0' } }, ...over,
  };
}

console.log('versions');
ok(versionBehind('5.8.1', '6.9.1') === 'major' && versionBehind('6.7', '6.9.1') === 'minor' && versionBehind('6.9.0', '6.9.1') === 'patch' && versionBehind('6.9.1', '6.9.1') === null && versionBehind('7.0', '6.9') === null, 'behind is major / minor / patch / none');
ok(wpCoreLevel('5.8', '6.9.1') === 'high' && wpCoreLevel('6.7', '6.9') === 'medium' && wpCoreLevel('6.5', '6.9') === 'high' && wpCoreLevel('6.9.0', '6.9.1') === 'low', 'core: a major gap or 3+ branches is high, 1-2 branches medium, a patch low');

console.log('reading the page');
const wp = readWordPress(WP58);
ok(wp.version === '5.8.1' && wp.source === 'generator tag', 'WordPress version from the generator tag');
ok(readWordPress('<script src="/wp-includes/js/wp-emoji-release.min.js?ver=6.2.4"></script>').version === '6.2.4', 'version from the emoji loader asset');
ok(readWordPress('<script src="/wp-includes/js/jquery/jquery.min.js?ver=3.6.0"></script>').version === null && readWordPress('<script src="/wp-includes/js/jquery/jquery.min.js?ver=3.6.0"></script>').isWordPress, 'jQuery ver is NOT taken as the WordPress version');
ok(!readWordPress('<html><body>plain</body></html>').isWordPress, 'a plain page is not WordPress');
ok(readPlugins(WP58).map((p) => `${p.slug}@${p.version}`).join() === 'contact-form-7@5.4,elementor@3.5.0', 'plugins and their file versions');
ok(readPlugins('<link href="/wp-content/themes/x/style.css?ver=9.9">').length === 0, 'a theme is not a plugin');

console.log('findings');
let r = assessSiteRisk(input({ html: WP58 }));
ok(r.level === 'high' && r.findings[0].id === 'wp-core' && r.findings[0].text === 'The site is running WordPress 5.8.1; the current version is 6.9.1.', 'old WordPress is HIGH and says it in the owner\'s words');
ok(r.findings.some((f) => f.id === 'plugin-contact-form-7' && f.level === 'medium') && !r.findings.some((f) => f.id === 'plugin-elementor'), 'an out-of-date plugin is named; a current one is not');
ok(r.findings.every((f) => f.evidence.length > 20), 'every finding carries its evidence');
r = assessSiteRisk(input({ html: WP58, latest: null }));
ok(r.findings.length === 0 && r.level === 'low' && r.wordpress?.version === '5.8.1', 'no current-version data: WordPress is recorded but nothing is said about "out of date"');
r = assessSiteRisk(input());
ok(r.level === 'low' && r.findings.length === 0 && r.wordpress === null, 'a clean https site is low with no findings');
r = assessSiteRisk(input({ homeUrl: 'http://old.example.co.uk/', finalUrl: 'http://old.example.co.uk/', httpsAnswered: false }));
ok(r.level === 'high' && r.findings[0].id === 'no-https', 'served over http and https does not answer = no HTTPS is high');
r = assessSiteRisk(input({ homeUrl: 'http://old.example.co.uk/', finalUrl: 'http://old.example.co.uk/', httpsAnswered: true }));
ok(r.level === 'medium' && r.findings[0].id === 'http-no-redirect', 'http that does not redirect although https works is medium, not "no HTTPS"');
r = assessSiteRisk(input({ homeUrl: 'http://old.example.co.uk/', finalUrl: 'http://old.example.co.uk/' }));
ok(!r.findings.some((f) => f.kind === 'https'), 'https not tried = nothing said about HTTPS');
ok(readWordPress('<meta name="generator" content="WordPress 3">').version === null && readWordPress('<meta name="generator" content="WordPress 3">').isWordPress, 'a bare "WordPress 3" is not taken as a version');
ok(assessSiteRisk(input({ responded: false, status: 0, html: '', error: 'error sending request for url (https://x.uk/): client error (Connect): invalid peer certificate: Expired', headers: {} })).findings[0].text.includes('invalid peer certificate: Expired') && !assessSiteRisk(input({ responded: false, status: 0, html: '', error: 'error sending request for url (https://x.uk/): client error (Connect): invalid peer certificate: Expired', headers: {} })).findings[0].text.includes('error sending request'), 'the certificate line quotes the reason, not the plumbing');
r = assessSiteRisk(input({ responded: false, status: 0, html: '', error: 'invalid peer certificate: Expired', headers: {} }));
ok(r.level === 'high' && r.findings[0].id === 'certificate' && !r.findings.some((f) => f.id === 'down'), 'an invalid certificate is high, and is not also called "down"');
r = assessSiteRisk(input({ responded: false, status: 0, html: '', error: 'connection refused', plainHttpAnswered: true, headers: {} }));
ok(r.findings[0].id === 'no-https' && r.level === 'high', 'https refused but plain http answers = no HTTPS');
r = assessSiteRisk(input({ responded: false, status: 0, html: '', error: 'timeout', headers: {} }));
ok(r.findings.length === 1 && r.findings[0].id === 'down' && r.level === 'medium', 'no answer at all is "did not answer when we checked" (medium, one check)');
r = assessSiteRisk(input({ status: 503, html: '<h1>Service Unavailable</h1>', headers: {} }));
ok(r.findings.some((f) => f.id === 'error-page' && f.kind === 'down' && f.level === 'high') && !r.findings.some((f) => f.id === 'headers'), 'a 5xx is high and its headers are not judged');
r = assessSiteRisk(input({ ms: 6200 }));
ok(r.findings[0].id === 'slow' && r.findings[0].level === 'medium' && r.findings[0].text.includes('6.2 seconds'), 'a 6.2 s homepage is slow (medium)');
r = assessSiteRisk(input({ ms: 3000 }));
ok(r.findings[0].level === 'low' && r.level === 'low', '3 s is a low note only');
r = assessSiteRisk(input({ headers: {} }));
ok(r.findings.length === 1 && r.findings[0].id === 'headers' && r.findings[0].level === 'low' && r.level === 'low' && r.findings[0].evidence.includes('HSTS'), 'all headers missing is said once, with the names, and is only ever low');
ok(readPlugins('<link href="/wp-content/plugins/wp-job-manager/a.css?ver=1">').length === 0, 'a bare ver=1 cache-buster is not a plugin version');
ok(assessSiteRisk(input({ headers: { 'x-content-type-options': 'nosniff', 'referrer-policy': 'x' } })).findings.length === 1, 'two or fewer missing... 3 missing is said');
ok(assessSiteRisk(input({ headers: { ...ALL_HEADERS, 'content-security-policy': '', 'referrer-policy': '' } })).findings.length === 0, 'two missing is not said');
ok(missingSecurityHeaders({ 'content-security-policy': "frame-ancestors 'none'" }, true).includes('x-frame-options') === false, 'a CSP frame-ancestors rule covers clickjacking');
ok(!missingSecurityHeaders({}, false).includes('strict-transport-security'), 'HSTS is not asked of a plain-http site');
r = assessSiteRisk(input({ blocked: true, status: 403, html: '<title>Just a moment...</title>', headers: {} }));
ok(r.findings.length === 0 && r.level === 'low', 'a site that blocked OUR check is not judged (no down, no headers)');
r = assessSiteRisk(input({ html: WP58, headers: {}, ms: 5000, homeUrl: 'http://a.co.uk/', finalUrl: 'http://a.co.uk/' }));
ok(r.findings.map((f) => f.level).join() === [...r.findings.map((f) => f.level)].sort((a, b) => ({ high: 0, medium: 1, low: 2 } as Record<string, number>)[a] - ({ high: 0, medium: 1, low: 2 } as Record<string, number>)[b]).join(), 'findings are listed worst first');

console.log('storage, pill, filter');
const stored = siteRiskColumns(assessSiteRisk(input({ html: WP58 })));
ok(stored.site_risk === 'high' && (stored.site_risk_findings as { findings: unknown[] }).findings.length >= 2 && stored.site_risk_at === '2026-12-06T10:00:00.000Z', 'columns carry level, findings, time');
ok(Object.keys(siteRiskColumns(null)).length === 0, 'no assessment writes nothing (never blanks an older one)');
const row = stored as never;
ok(siteRiskMatches(row, 'high') && !siteRiskMatches(row, 'low') && siteRiskMatches(row, 'all') && !siteRiskMatches(row, 'not_checked') && siteRiskMatches(null, 'not_checked') && !siteRiskMatches(null, 'high'), 'filter matches the stored level; unchecked leads only match "not checked"');
ok(siteRiskPillView(row)?.label === 'Site risk: high' && siteRiskPillView(null) === null, 'pill label, none when unchecked');

console.log('wiring (passive, no extra cost)');
const edge = read('supabase/functions/crawl-check/index.ts');
const job = read('supabase/functions/_shared/crawl-job.ts');
ok(edge.includes('buildSiteRisk') && edge.includes('siteRiskColumns') && read('supabase/functions/_shared/site-risk-fetch.ts').includes('assessSiteRisk'), 'crawl-check judges the homepage it already fetched');
ok(job.includes('siteRisk'), 'the deep job carries the risk onto the row it writes');
const bf = read('supabase/functions/site-risk-backfill/index.ts');
ok(/requireAdmin|resolveActor|x-cron-secret/.test(bf) && bf.includes('lead_crawl_checks') && !/wp-login|wp-admin|xmlrpc|\/\.env|wp-json\/wp\/v2\/users/i.test(bf + edge), 'backfill is admin/cron only and probes no login / admin / user-listing paths');
ok(!/openai|apify|anthropic/i.test(bf), 'backfill makes no paid calls');
ok(read('supabase/config.toml').includes('[functions.site-risk-backfill]'), 'the new function has its verify_jwt entry');

console.log(failures ? `\n${failures} FAILED` : '\nall passed');
process.exit(failures ? 1 : 0);
