/* READY TO MESSAGE (2026-12-08): the view's rule, the plain-words line, the progress count, and that the server mode is bounded. */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { isReadyCampaign, isReadyToMessage, neverMessaged, readySecurityText, scanProgress } from '../src/lib/readyToMessage.ts';

let f = 0;
const ok = (c: boolean, l: string) => { if (!c) f++; console.log(`${c ? 'PASS' : 'FAIL'} ${l}`); };
const read = (p: string) => readFileSync(path.join(path.resolve(import.meta.dirname, '..'), p), 'utf8');

const risk = (findings: unknown[]) => ({ site_risk: 'high', site_risk_at: '2026-12-08T10:00:00Z', site_risk_findings: { version: 1, findings, wordpress: null } }) as never;
const noHttps = risk([{ id: 'no-https', kind: 'https', level: 'high', text: 'Your site shows a Not secure warning.', evidence: 'x' }]);
const seoOnly = risk([{ id: 's', kind: 'slow', level: 'medium', text: 'Slow.', evidence: 'x' }]);
const lead = { status: 'not_contacted', phone: '07700 900123' };

ok(isReadyCampaign('Secure sites – Dec') && isReadyCampaign('secure sites - dec') && isReadyCampaign('Secure sites — Dec'), 'campaign name matches whatever dash is used');
ok(!isReadyCampaign('Secure sites – Jan') && !isReadyCampaign(null), 'other campaigns do not match');
ok(isReadyToMessage(lead, 'Secure sites – Dec', noHttps), 'campaign + UK mobile + security finding + never messaged = ready');
ok(!isReadyToMessage({ ...lead, phone: '01223 123456' }, 'Secure sites – Dec', noHttps), 'a landline is not ready');
ok(!isReadyToMessage(lead, 'Secure sites – Dec', seoOnly), 'an SEO / speed note is not a security finding');
ok(!isReadyToMessage(lead, 'Secure sites – Dec', null), 'an unchecked site is not ready');
ok(!isReadyToMessage(lead, 'Other', noHttps), 'wrong campaign is not ready');
ok(!isReadyToMessage({ ...lead, whatsapp_sent_at: '2026-12-01T00:00:00Z' }, 'Secure sites – Dec', noHttps), 'already messaged is not ready');
ok(!neverMessaged({ status: 'queued' }) && !neverMessaged({ status: 'not_contacted', queued_at: 'x' }), 'queued leads are not "never messaged"');
ok(readySecurityText(noHttps) === 'Your site shows a Not secure warning.' && readySecurityText(seoOnly) === '', 'the finding is shown in its plain words; none for SEO-only');
const rows = [{ lead_id: 'a', site_risk_at: '2026-12-08T10:00:10Z' }, { lead_id: 'b', site_risk_at: '2026-12-07T10:00:00Z' }, { lead_id: 'c', site_risk_at: null }, { lead_id: 'z', site_risk_at: '2026-12-08T10:00:10Z' }];
const pr = scanProgress(['a', 'b', 'c'], rows, '2026-12-08T10:00:00Z');
ok(pr.done === 1 && pr.total === 3, 'progress counts only the listed leads checked since the press');

const fn = read('supabase/functions/site-risk-backfill/index.ts');
ok(/SEL_LANES = 6, SEL_MAX_LANES = 8/.test(fn) && /SEL_MAX_IDS = 300/.test(fn), 'server mode: 6 lanes default, 8 max, 300 ids max');
ok(/selb\.selected === true[\s\S]*fireNext\(\{ selected: true/.test(fn), 'server mode hands the rest to a fresh invocation');
ok(/if \(!internal\) \{\s*const who = await requireAdmin/.test(fn), 'server mode sits behind admin / internal door');
const ot = read('src/components/OutreachTable.tsx');
ok(/handleQueueForWhatsApp\(READY_TEMPLATE, \{ only: ids \}\)/.test(ot) && READY_OK(), 'queue-all reuses the existing bulk queue with the short opener');
function READY_OK() { return read('src/lib/readyToMessage.ts').includes("'initial_contact_short'"); }
if (f) { console.log(`\n${f} FAILED`); process.exit(1); } else console.log('\nall passed');
