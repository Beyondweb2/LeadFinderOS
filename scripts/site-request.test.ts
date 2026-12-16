/* Requests from findable.live (src/lib/siteRequest.ts): the alert says what they asked for, never that they "stopped at payment",
   and both edge functions treat the three sources as requests, not as unpaid sign-ups. */
import fs from 'node:fs';
import { SITE_REQUEST_SOURCES, isSiteRequest, siteRequestEmail } from '../src/lib/siteRequest.ts';

let f = 0;
const ok = (c: boolean, l: string) => { if (!c) f++; console.log(`${c ? 'PASS' : 'FAIL'} ${l}`); };
const row = { business_name: 'ZZ QA <Plumbing>', contact_name: 'Jo', contact_email: 'jo@example.com', confirmed_phone: '07700 900123', business_website: 'https://zz-qa.example/' };

for (const s of SITE_REQUEST_SOURCES) {
  const m = siteRequestEmail(s, row), all = `${m.subject}\n${m.text}\n${m.html}`;
  ok(!/payment screen|not paid|has not paid|questionnaire|stopped|AI check/i.test(all), `${s}: never says they reached payment, did not pay, or asked for an AI check`);
  ok(['Jo', 'https://zz-qa.example/', 'jo@example.com', '07700 900123'].every((v) => m.text.includes(v) && m.html.includes(v)), `${s}: carries the name, website, email and mobile`);
  ok(/NEXT STEP: /.test(m.text) && /Next step:/.test(m.html), `${s}: says what to do next`);
  ok(!m.html.includes('<Plumbing>') && m.html.includes('&lt;Plumbing&gt;'), `${s}: what they typed is escaped`);
}
ok(/^FREE WEBSITE CHECK: /.test(siteRequestEmail('website_check', row).subject), 'a website check has its own subject');
ok(/Findable Secure/.test(siteRequestEmail('signup_secure', row).text) && !/Findable Standard/.test(siteRequestEmail('signup_secure', row).text), 'Secure names only Secure');
ok(/Findable Standard/.test(siteRequestEmail('signup_standard', row).text) && !/Findable Secure/.test(siteRequestEmail('signup_standard', row).text), 'Standard names only Standard');
ok(!/[\r\n]/.test(siteRequestEmail('website_check', { ...row, business_name: 'a\r\nBcc: x' }).subject), 'a line break cannot get into the subject');
const bare = siteRequestEmail('website_check', { business_name: null, contact_email: null });
ok(/^Someone asked/.test(bare.text) && !/Mobile|undefined|null/.test(bare.text), 'missing details are left out, not printed as blanks');
ok(!isSiteRequest('free_check') && !isSiteRequest('signup') && !isSiteRequest(null) && !isSiteRequest('quick_close'), 'the other sources are not requests');

const onb = fs.readFileSync('supabase/functions/findable-onboarding/index.ts', 'utf8'), n = fs.readFileSync('supabase/functions/notify-onboarding-submit/index.ts', 'utf8');
ok(/SUBMISSION_SOURCES = new Set<string>\(\["free_check", "signup", \.\.\.SITE_REQUEST_SOURCES\]\)/.test(onb), 'findable-onboarding accepts the three sources');
ok(!/isSiteRequest|submissionSource === "(website_check|signup_secure|signup_standard)"/.test(onb), 'and does nothing more with them: no lead, no audit, no checkout');
ok(/s\.source !== "free_check" && !isSiteRequest\(s\.source\)/.test(n), 'a request is never judged as part of a sign-up, so it cannot hide or trigger a "not paid" alert');
ok(/subject: request \? request\.subject/.test(n) && /text: request\?\.text \?\? text, html: request\?\.html \?\? html/.test(n), 'the alert uses the request wording for subject, text and html');
console.log(f === 0 ? '\nALL PASS' : `\n${f} FAILURE(S)`);
process.exit(f === 0 ? 0 : 1);
