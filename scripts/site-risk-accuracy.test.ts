/* ============================================================
   SITE RISK ACCURACY (2026-12-07, fix/site-risk-accuracy). Pins the five fixes that came out of the 88-site browser audit:
   1 a missing intermediate certificate is fetched like a browser does   2 a 5xx / 403 on https is an "Error page", not "no HTTPS"
   3 www and the bare domain are both checked; a www-only name mismatch is a weaker finding   4 a directory / listing site is skipped
   5 findings are labelled by what a visitor sees, and "Security finding: Yes" is exactly the strong set.

   Run: npx tsx scripts/site-risk-accuracy.test.ts
   ============================================================ */
import fs from 'node:fs';
import path from 'node:path';
import { assessSiteRisk, certProblemOf, isListingSite, isTlsProtocolError, siteRiskColumns, type SiteRiskInput } from '../src/lib/siteRisk.ts';
import { siteCheckLines } from '../src/lib/siteCheckReport.ts';
import { findingLabel, siteDownState, securityFindingState, splitFindings, visitorLabels } from '../src/lib/secureSites.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');
let failures = 0;
const ok = (c: unknown, l: string) => { if (c) console.log(`  PASS ${l}`); else { failures++; console.log(`  FAIL ${l}`); } };

const H = { 'strict-transport-security': 'max-age=1', 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'content-security-policy': "default-src 'self'", 'referrer-policy': 'no-referrer' };
const base = (o: Partial<SiteRiskInput> = {}): SiteRiskInput => ({
  homeUrl: 'https://www.shop.example.co.uk/', finalUrl: 'https://www.shop.example.co.uk/', responded: true, status: 200, blocked: false,
  html: '<html><body>ok</body></html>', headers: { ...H }, ms: 500, checkedAt: '2026-12-07T10:00:00.000Z', latest: null, ...o,
});
const down = (error: string, o: Partial<SiteRiskInput> = {}) => base({ responded: false, status: 0, html: '', headers: {}, error, ...o });
const ids = (r: ReturnType<typeof assessSiteRisk>) => r.findings.map((f) => f.id).join(',');
const stored = (r: ReturnType<typeof assessSiteRisk>) => ({ ...siteRiskColumns(r), site_risk_at: r.checkedAt }) as never;

console.log('certificate errors are told apart');
ok(certProblemOf('client error (Connect): invalid peer certificate: UnknownIssuer') === 'untrusted', 'UnknownIssuer = not trusted');
ok(certProblemOf('invalid peer certificate: NotValidForName') === 'name_mismatch', 'NotValidForName = wrong name');
ok(certProblemOf('invalid peer certificate: Expired') === 'expired', 'Expired = expired');
ok(certProblemOf('received fatal alert: ProtocolVersion') === null && isTlsProtocolError('received fatal alert: ProtocolVersion'), 'a protocol alert is not a certificate problem');
ok(certProblemOf('error sending request: tcp connect error: Connection refused') === null && !isTlsProtocolError('tcp connect error: Connection refused'), 'a refused connection is neither');

console.log('1 + 5: certificate = "Security warning page"');
let r = assessSiteRisk(down('client error (Connect): invalid peer certificate: Expired'));
ok(ids(r) === 'certificate' && findingLabel(r.findings[0]) === 'Security warning page' && /expired/.test(r.findings[0].text), 'expired certificate: one finding, labelled Security warning page, says expired');
ok(securityFindingState(stored(r)) === 'yes', 'a broken certificate is Security finding: Yes');
r = assessSiteRisk(base({ homeUrl: 'http://old.example.co.uk/', finalUrl: 'http://old.example.co.uk/', httpsState: 'cert_untrusted' }));
ok(ids(r) === 'certificate' && securityFindingState(stored(r)) === 'yes', 'served over http while https shows a certificate warning = Security warning page (what a visitor meets on https)');

console.log('1: no HTTPS = "Not secure" only when nothing usable is on https');
r = assessSiteRisk(base({ homeUrl: 'http://old.example.co.uk/', finalUrl: 'http://old.example.co.uk/', httpsState: 'no_answer' }));
ok(ids(r) === 'no-https' && findingLabel(r.findings[0]) === 'Not secure' && securityFindingState(stored(r)) === 'yes', 'http + nothing on https = Not secure, Yes');
r = assessSiteRisk(down('received fatal alert: HandshakeFailure', { plainHttpAnswered: true }));
ok(ids(r) === 'no-https', 'https speaks no usable TLS but http answers = Not secure');

console.log('2: a 5xx / 403 on https is an Error page, not "no HTTPS"');
r = assessSiteRisk(base({ homeUrl: 'http://x.example.co.uk/', finalUrl: 'http://x.example.co.uk/', httpsState: 'error_page' }));
ok(ids(r) === 'error-page' && !r.findings.some((f) => f.kind === 'https') && findingLabel(r.findings[0]) === 'Error page' && securityFindingState(stored(r)) === 'no', 'https answers with an error page: Error page, no HTTPS finding, not a Yes');
r = assessSiteRisk(base({ status: 500, html: '<h1>Database Error</h1>' }));
ok(ids(r) === 'error-page' && findingLabel(r.findings[0]) === 'Error page', 'a 500 homepage = Error page');
r = assessSiteRisk(down('received fatal alert: HandshakeFailure', { plainHttpAnswered: true, plainHttpErrorPage: true }));
ok(ids(r) === 'error-page' && !r.findings.some((f) => f.kind === 'https'), 'https broken, http gives a 403 / 5xx = Error page (the visitor never reaches a "Not secure" page)');
r = assessSiteRisk(base({ homeUrl: 'http://x.example.co.uk/', finalUrl: 'http://x.example.co.uk/', status: 403, blocked: true, html: 'Forbidden', homeErrorPage: true, httpsState: 'no_answer' }));
ok(ids(r) === 'error-page' && !r.findings.some((f) => f.kind === 'https'), 'http answers 403 and https is broken = Error page, not Not secure (nigelmoranplumbing case)');
r = assessSiteRisk(base({ homeUrl: 'http://x.example.co.uk/', finalUrl: 'http://x.example.co.uk/', httpsState: 'ok' }));
ok(ids(r) === 'http-no-redirect' && securityFindingState(stored(r)) === 'no', 'http without redirect while https is fine is still only the weaker note');
ok(findingLabel({ id: 'down', kind: 'down', level: 'high', text: 'The site was showing a server error (503) when we checked it.', evidence: '' }) === 'Error page', 'an older stored 5xx finding reads as Error page too');

console.log('3: www and the bare domain');
r = assessSiteRisk(down('invalid peer certificate: NotValidForName', { otherHost: 'shop.example.co.uk', otherHostState: 'ok' }));
ok(ids(r) === 'certificate-www' && r.findings[0].level === 'medium' && securityFindingState(stored(r)) === 'no', 'name mismatch on www only, the bare domain is fine = weaker finding, NOT a Yes');
r = assessSiteRisk(down('invalid peer certificate: NotValidForName', { otherHost: 'shop.example.co.uk', otherHostState: 'cert_name_mismatch' }));
ok(ids(r) === 'certificate' && securityFindingState(stored(r)) === 'yes', 'both spellings fail = the full certificate finding');
r = assessSiteRisk(down('invalid peer certificate: NotValidForName'));
ok(ids(r) === 'certificate', 'other spelling not tried = the full finding (never a guess in the weaker direction)');
r = assessSiteRisk(down('invalid peer certificate: Expired', { otherHost: 'shop.example.co.uk', otherHostState: 'ok' }));
ok(ids(r) === 'certificate', 'an EXPIRED certificate on www is the full finding even if the bare domain works');
r = assessSiteRisk(base({ otherHost: 'shop.example.co.uk', otherHostState: 'cert_name_mismatch' }));
ok(ids(r) === 'certificate-www' && /shop\.example\.co\.uk/.test(r.findings[0].text) && securityFindingState(stored(r)) === 'no', 'the page we read is fine but the OTHER spelling warns = weaker finding naming that address');
r = assessSiteRisk(base({ otherHost: 'shop.example.co.uk', otherHostState: null }));
ok(ids(r) === '', 'other spelling does not answer = nothing said');
r = assessSiteRisk(base({ homeUrl: 'http://x.example.co.uk/', finalUrl: 'http://x.example.co.uk/', httpsState: 'cert_name_mismatch', otherHost: 'www.x.example.co.uk', otherHostState: 'ok' }));
ok(ids(r) === 'certificate-www', 'http page, https name mismatch, the other spelling valid = weaker finding');

console.log('4: directory / listing sites are skipped');
ok(isListingSite('https://www.booking.com/hotel/gb/x.html') && isListingSite('http://www.facebook.com/shop') && isListingSite('https://www.checkatrade.com/trades/x') && !isListingSite('https://www.firmusheat.co.uk/'), 'listing hosts are recognised, a business site is not');
r = assessSiteRisk(base({ homeUrl: 'https://www.ukcoastalholidays.com/', finalUrl: 'https://www.booking.com/hotel/x.html', html: '<meta name="generator" content="WordPress 5.8.20">', latest: { core: '7.1.5', plugins: {} } }));
ok(r.skipped === 'directory' && r.findings.length === 0, 'a site that redirects to a directory is not judged (the WordPress version belongs to the directory)');
const cols = siteRiskColumns(r);
ok(cols.site_risk === null && cols.site_risk_findings === null && 'site_risk_at' in cols, 'a skipped site stores no risk (and clears an older one)');
ok(securityFindingState({ site_risk: null, site_risk_findings: null } as never) === 'unknown', 'a skipped site is "unknown", in neither Yes nor No');

console.log('5: labels and the Yes definition');
const mixed = assessSiteRisk(base({ homeUrl: 'http://a.co.uk/', finalUrl: 'http://a.co.uk/', httpsState: 'no_answer', status: 200 }));
ok(visitorLabels(stored(mixed)).join('|') === 'Not secure', 'visitorLabels: Not secure');
ok(visitorLabels(stored(assessSiteRisk(base({ status: 503, html: 'x' })))).join('|') === 'Error page', 'visitorLabels: Error page');
ok(visitorLabels(stored(assessSiteRisk(down('invalid peer certificate: Expired')))).join('|') === 'Security warning page', 'visitorLabels: Security warning page');
const w = (id: string, kind: string, text = id) => ({ id, kind, level: 'high', text, evidence: '' }) as never;
const yes = (fs2: unknown[]) => securityFindingState({ site_risk: 'high', site_risk_at: '2026-12-07T10:00:00Z', site_risk_findings: { version: 1, findings: fs2, wordpress: null } } as never);
ok(yes([w('no-https', 'https')]) === 'yes' && yes([w('certificate', 'certificate')]) === 'yes' && yes([w('hidden-spam-1', 'hidden_spam')]) === 'yes' && yes([w('google-warning', 'google_warning')]) === 'yes', 'Yes = Not secure, Security warning page, hacked / spam, Google warning');
ok(yes([w('error-page', 'down')]) === 'no' && yes([w('certificate-www', 'certificate')]) === 'no' && yes([w('http-no-redirect', 'https')]) === 'no', 'Error page, the www-only warning and no-redirect are not a Yes');
ok(splitFindings(stored(assessSiteRisk(base({ otherHost: 'x.co.uk', otherHostState: 'cert_untrusted' })))).other.length === 1, 'the weaker finding sits in the "other" list of the panel');

console.log("couldn't check");
const cc = { site_risk: 'high', site_risk_at: '2026-12-07T10:00:00Z', site_risk_findings: { version: 1, findings: [w('no-https', 'https')], wordpress: null, couldntCheck: 'worker limit' } } as never;
ok(securityFindingState(cc) === 'unknown' && siteDownState(cc) === 'unknown', "a couldn't-check lead is in neither Yes nor No (Security finding, Site down)");
ok(siteCheckLines((cc as unknown as { site_risk_findings: never }).site_risk_findings, '2026-12-07T10:00:00Z').length === 0, "a couldn't-check lead gets no website-check lines (so no check link)");

console.log('wiring');
const fetchSrc = read('supabase/functions/_shared/site-risk-fetch.ts');
ok(fetchSrc.includes('createHttpClient') && fetchSrc.includes('SITE_RISK_INTERMEDIATES') && fetchSrc.includes('readHomeViaIntermediates'), 'an UnknownIssuer failure is retried with the intermediates');
ok(fetchSrc.includes('if (!r.responded && certProblemOf(r.error) === "untrusted")'),'the retry also covers an http address that redirects to a bad-chain https one');
ok(/BEGIN CERTIFICATE/.test(read('supabase/functions/_shared/site-risk-intermediates.ts')) && !/PRIVATE KEY/.test(read('supabase/functions/_shared/site-risk-intermediates.ts')), 'the bundle holds public certificates only');
ok(fetchSrc.includes('otherHostOf') && fetchSrc.includes('otherHostState'), 'both spellings of the host are probed');
ok(!/wp-login|wp-admin|xmlrpc/i.test(fetchSrc), 'still passive: no login / admin paths');
ok(read('src/components/SiteRiskBadge.tsx').includes('visitorLabels') && read('src/components/SiteRiskBadge.tsx').includes('findingLabel'), 'the panel and the Outreach pill show the visitor labels');
ok(read('supabase/functions/site-risk-backfill/index.ts').includes('lead_ids'), 'the backfill can re-check a named list of leads');

console.log(failures ? `\n${failures} FAILED` : '\nall passed');
process.exit(failures ? 1 : 0);
