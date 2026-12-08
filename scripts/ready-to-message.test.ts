/* READY TO MESSAGE (2026-12-08): the view's rule, the plain-words line, the progress count, and that the server mode is bounded. */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { isWordPressRiskReady, isReadyCampaign, isReadyToMessage, neverMessaged, readySecurityText, scanProgress } from '../src/lib/readyToMessage.ts';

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
/* WordPress risk tier (2026-12-08) */
import { riskBadgeView, wordPressRisk } from '../src/lib/secureSites.ts';
const wpRisk = (findings: unknown[], wordpress: unknown = { version: '6.5.2', source: 'generator tag', plugins: [] }, extra: object = {}) => ({ site_risk: 'medium', site_risk_at: '2026-12-08T10:00:00Z', site_risk_findings: { version: 1, findings, wordpress, ...extra } }) as never;
const plug = { id: 'plugin-x', kind: 'plugin', level: 'low', text: 'The "x" plugin is on version 1; the current version is 2.', evidence: 'x' };
const core = { id: 'wp-core', kind: 'wordpress', level: 'high', text: 'The site is running WordPress 6.8.1; the current version is 7.1.5.', evidence: 'x' };
const plugOnly = wpRisk([plug]);
ok(wordPressRisk(plugOnly)?.reason === '1 plugin out of date', 'one old plugin = WordPress risk');
ok(wordPressRisk(wpRisk([core]))?.reason === 'WordPress 6.8, current 7.1', 'core a major behind (but recent, so not a Security finding) = WordPress risk');
ok(riskBadgeView(plugOnly)?.tone === 'amber' && riskBadgeView(plugOnly)?.label === 'WordPress risk', 'badge is amber WordPress risk');
ok(isWordPressRiskReady(lead, 'Secure sites – Dec', plugOnly), 'campaign + UK mobile + WP risk + never messaged = in the WP view');
ok(!isReadyToMessage(lead, 'Secure sites – Dec', plugOnly), 'WP risk is not in Ready to message');
const both = wpRisk([plug, { id: 'no-https', kind: 'https', level: 'high', text: 'Not secure.', evidence: 'x' }]);
ok(riskBadgeView(both)?.tone === 'red' && !isWordPressRiskReady(lead, 'Secure sites – Dec', both) && isReadyToMessage(lead, 'Secure sites – Dec', both), 'a Security finding wins: red, Ready to message, not the WP view');
ok(wordPressRisk(wpRisk([plug], null)) === null, 'not WordPress = never');
ok(wordPressRisk(wpRisk([plug], undefined, { couldntCheck: true })) === null, "couldn't check = never");
ok(wordPressRisk(wpRisk([plug, { id: 'down', kind: 'down', level: 'high', text: 'Site did not answer.', evidence: 'x' }])) === null, 'site down / does not exist = never');
ok(wordPressRisk(wpRisk([])) === null && wordPressRisk(null) === null, 'WordPress with nothing out of date, or unchecked = never');
ok(!isWordPressRiskReady({ ...lead, phone: '01223 123456' }, 'Secure sites – Dec', plugOnly) && !isWordPressRiskReady({ ...lead, queued_at: 'x' }, 'Secure sites – Dec', plugOnly) && !isWordPressRiskReady(lead, 'Other', plugOnly), 'landline, already queued, wrong campaign = not in the WP view');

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

/* Never messaged = no outbound WhatsApp / SMS in the message tables either (2026-12-08, Trelawney + Surfside) */
const idLead = { ...lead, id: 'L1' };
ok(isReadyToMessage(idLead, 'Secure sites – Dec', noHttps, new Set<string>()), 'no outbound message on record = still ready');
ok(!isReadyToMessage(idLead, 'Secure sites – Dec', noHttps, new Set(['L1'])), 'an outbound WhatsApp or SMS on record = not ready, even with clean lead columns');
ok(!isWordPressRiskReady(idLead, 'Secure sites – Dec', plugOnly, new Set(['L1'])) && isWordPressRiskReady(idLead, 'Secure sites – Dec', plugOnly, new Set(['L2'])), 'same for the WordPress risk view; other leads unaffected');
ok(!isReadyToMessage(idLead, 'Secure sites – Dec', noHttps, null) && !isWordPressRiskReady(idLead, 'Secure sites – Dec', plugOnly, null), 'messages not read yet (or the read failed) = nothing shows as ready');
const tbl = read('src/components/OutreachTable.tsx');
ok(/whatsapp_messages/.test(read('src/hooks/useMessagedLeadIds.ts')) && /sms_messages/.test(read('src/hooks/useMessagedLeadIds.ts')) && /direction', 'outbound'/.test(read('src/hooks/useMessagedLeadIds.ts')), 'the message read covers outbound WhatsApp and SMS');
ok(/isReadyToMessage\(.*messagedIds\)/.test(tbl) && /isWordPressRiskReady\(.*messagedIds\)/.test(tbl), 'the table passes the message read into both views');
ok(!/window\.(confirm|alert)/.test(tbl) && !/window\.(confirm|alert)/.test(read('src/components/BulkAssignSelect.tsx')), 'Outreach bulk actions use the in-page confirm, not a native box');

