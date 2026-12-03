/* ============================================================
   video_how_it_works (Paul, 2026-12-03; src/lib/videoHowItWorks.ts): the exact words, the video header, blocked for every Meta status but
   APPROVED, only outside the 24 hours, only a LeadFinderOS lead, never twice, paced from every door, never automatic, "Not for me" in the
   database (the webhook is held), Meta's answer re-read by the 15-minute health check.

   Run: npx tsx scripts/video-how-it-works.test.ts
   ============================================================ */
import fs from 'node:fs';
import path from 'node:path';
import { WA_TEMPLATES, claimTemplatePayload, renderTemplateBody } from '../supabase/functions/_shared/whatsapp-send.ts';
import { readableTemplateBody } from '../src/lib/templateBodies.ts';
import { coldRulesApply, isColdOutreachTemplate, NEEDS_PRIOR_WHATSAPP } from '../src/lib/coldOutreach.ts';
import { isInitialOpener } from '../src/lib/openerVariant.ts';
import { WHATSAPP_TEMPLATES } from '../src/types/outreach.ts';
import { getTemplateSendability } from '../src/lib/whatsappTemplates.ts';
import { planBulkSend } from '../src/lib/inboxBulkSend.ts';
import { queueDropWords } from '../src/lib/reportOfferTemplate.ts';
import { OUTREACH_LIST_COLUMNS } from '../src/lib/outreachLeadColumns.ts';
import { WHATS_NEW } from '../src/lib/whatsNew.ts';
import { NEVER_AUTO_TEMPLATES, PACED_FOLLOWUPS, VIDEO_HOW_IT_WORKS as V, VIDEO_HOW_IT_WORKS_URL, setVideoStatus, videoRefusal, videoSentAtInThread, videoStatusNote, videoThreadRefusal, type VideoFacts } from '../src/lib/videoHowItWorks.ts';

let f = 0;
const ok = (c: boolean, l: string) => { if (!c) f++; console.log(`${c ? 'PASS' : 'FAIL'} ${l}`); };
const read = (p: string) => fs.readFileSync(path.resolve(p), 'utf8').replace(/\r\n/g, '\n');
const META = "Hi, Paul again ✌️\n\nHere's a 50 second video showing how it finds local businesses with weak websites and poor AI visibility.\n\nTry it on any town, free for 7 days: leadfinderos.com/?ref=wa";

console.log('── words and payload');
ok(renderTemplateBody(V, 'Acme', '') === META && readableTemplateBody(null, V, { businessName: 'Acme', sentAt: new Date().toISOString() }) === META, 'sender and screens show the exact submitted body');
const p = claimTemplatePayload(V, 'en', 'Acme', '', {}) as { template: { name: string; components?: Array<{ type: string; parameters: unknown[] }> } };
ok(p.template.name === V && JSON.stringify(p.template.components) === JSON.stringify([{ type: 'header', parameters: [{ type: 'video', video: { link: VIDEO_HOW_IT_WORKS_URL } }] }]), 'payload: the video header and nothing else');
ok(WA_TEMPLATES[V]?.lang === 'en' && /video_how_it_works: \{ lang: "en", vars: \[\] \}/.test(read('supabase/functions/process-whatsapp-queue/index.ts')), 'English, no variables, mirrored in the queue');
const file = 'public' + new URL(VIDEO_HOW_IT_WORKS_URL).pathname;
ok(new URL(VIDEO_HOW_IT_WORKS_URL).host === 'app.leadfinderos.com' && fs.statSync(file).size < 16 * 1024 * 1024 && fs.statSync(file).size > 1_000_000, "the video is in this app's public files, under WhatsApp's 16 MB");

console.log('── may it go?');
const now = Date.parse('2026-12-03T12:00:00Z');
const good: VideoFacts = { status: 'APPROVED', lead: { status: 'initial_contact', isClient: false, videoSentAt: null, reportStyle: 'leadfinderos' }, suppressed: false, lastInboundMs: null, sentToNumber: false, now };
const code = (o: Partial<VideoFacts>) => videoRefusal({ ...good, ...o })?.code ?? null;
const lead = (o: Partial<NonNullable<VideoFacts['lead']>>) => ({ lead: { ...good.lead!, ...o } });
ok(code({}) === null && code({ status: 'approved' }) === null, 'approved + a quiet LeadFinderOS lead: goes');
for (const s of ['PENDING', 'REJECTED', 'PAUSED', 'DISABLED', 'IN_APPEAL', 'NOT_FOUND', 'UNKNOWN', '', null]) ok(code({ status: s }) !== null && !videoStatusNote(s).approved, `blocked while Meta says ${s === null ? 'nothing' : s || '(empty)'}`);
ok(videoRefusal({ ...good, status: 'UNKNOWN' })?.retry === true && !videoRefusal({ ...good, status: 'PENDING' })?.retry, 'an unread status is tried again later; pending is not');
ok(code({ lastInboundMs: now - 23 * 3600e3 }) === 'video_window_open' && code({ lastInboundMs: now - 25 * 3600e3 }) === null, 'only outside their 24 hours');
ok(code(lead({ videoSentAt: '2026-12-01T00:00:00Z' })) === 'template_already_sent' && code({ sentToNumber: true }) === 'template_already_sent', 'never twice: this lead, or another lead row with the number');
ok(code({ suppressed: true }) === 'do_not_contact' && code(lead({ status: 'not_interested' })) === 'do_not_contact', 'opted out / not interested: never');
ok(code(lead({ reportStyle: 'findable' })) === 'video_wrong_audience' && code(lead({ reportStyle: null })) === 'video_wrong_audience', 'a Findable prospect never gets it');
ok(code(lead({ isClient: true })) === 'video_client' && code({ lead: null }) === 'template_needs_lead', 'not a client; needs a lead');
ok(code({ lastInboundMs: undefined }) === 'contact_guard_unreadable' && code({ sentToNumber: undefined }) === 'contact_guard_unreadable', 'unreadable history refuses');

console.log('── the screens');
ok(WHATSAPP_TEMPLATES.some((t) => t.value === V), 'in the one template list');
setVideoStatus(null);
ok(!getTemplateSendability(V, { shareToken: null }, {}).ok, 'blocked before the status is read');
setVideoStatus('PENDING');
ok(!getTemplateSendability(V, { shareToken: null }, {}).ok && /Waiting for Meta approval/.test(getTemplateSendability(V, { shareToken: null }, {}).reason ?? ''), 'pending: blocked, and says so');
const cand = [{ key: 'a', label: 'A', leadId: 'l1', phone: '1' }] as unknown as Parameters<typeof planBulkSend>[0];
ok(planBulkSend(cand, V, { auditByLeadId: {} } as never).send.length === 0, 'pending: a selected Inbox list sends to nobody');
setVideoStatus('APPROVED');
ok(getTemplateSendability(V, { shareToken: null }, {}).ok && planBulkSend(cand, V, { auditByLeadId: {} } as never).send.length === 1, 'approved: offered to one lead and to a selected list');
ok(!getTemplateSendability(V, { shareToken: null }, { videoRefusal: 'x' }).ok, 'the open conversation can still refuse it');
const sent = { direction: 'outbound', created_at: '2026-12-01T10:00:00Z', status: 'delivered', template_name: V };
ok(videoSentAtInThread([sent]) === sent.created_at && videoSentAtInThread([{ ...sent, status: 'failed' }]) === null && !!videoThreadRefusal([sent], now), '"Video sent" only for one that really went');
ok(!!videoThreadRefusal([{ direction: 'inbound', created_at: new Date(now - 3600e3).toISOString() }], now) && videoThreadRefusal([], now) === null, 'the open window greys it');
ok((OUTREACH_LIST_COLUMNS as readonly string[]).includes('video_sent_at') && ['src/components/OutreachTable.tsx', 'src/components/OutreachMobileCard.tsx', 'src/components/LeadDetailDialog.tsx', 'src/pages/Inbox.tsx', 'src/components/LeadWhatsAppPanel.tsx'].every((x) => read(x).includes('<VideoSentTag')), '"Video sent" on the Outreach row, phone card, lead popup, Inbox and lead WhatsApp panel');
ok(/!perms\.queueControls \|\| template === VIDEO_HOW_IT_WORKS\) return handleSalesQueue/.test(read('src/components/OutreachTable.tsx')), 'the admin queues it through the checked database function too');
ok(!!queueDropWords('video_window_open') && !!queueDropWords('video_wrong_audience'), 'a dropped queue row says why');

console.log('── pacing and senders');
ok(!isInitialOpener(V) && !isColdOutreachTemplate(V) && NEEDS_PRIOR_WHATSAPP.has(V) && !coldRulesApply(V, true), 'a follow-up, never a first message');
ok(PACED_FOLLOWUPS.has(V) && NEVER_AUTO_TEMPLATES.has(V), 'paced like a cold send; never an automatic reply');
const s = read('supabase/functions/send-whatsapp-message/index.ts'), q = read('supabase/functions/process-whatsapp-queue/index.ts');
ok(s.includes('|| PACED_FOLLOWUPS.has(usedTemplate)) && qa.kind === "live"') && read('supabase/functions/_shared/inbox-scheduled-drain.ts').includes('PACED_FOLLOWUPS.has(row.template_name ?? "")'), 'the Inbox and its queue take the one cold slot');
ok(s.indexOf('await videoCheck(') > 0 && s.indexOf('await videoCheck(') < s.indexOf('await videoClaim(') && s.indexOf('await videoClaim(') < s.lastIndexOf('await sendViaGraph('), 'Inbox sender: check, then claim, then Meta');
ok(q.indexOf('await videoCheck(') > 0 && q.indexOf('await videoCheck(') < q.indexOf('await videoClaim(') && q.indexOf('await videoClaim(') < q.lastIndexOf('https://graph.facebook.com/${GRAPH_VERSION}/${phoneNumberId}/messages'), 'queue: check, then claim, then Meta');
ok((q.match(/NEVER_AUTO_TEMPLATES\.has\(/g) ?? []).length === 3, 'both auto-reply settings and the lane refuse it');
const h = read('supabase/functions/whatsapp-number-health/index.ts');
ok(h.includes('await templateAvailability(service, VIDEO_HOW_IT_WORKS, { force: true });'), 'the 15-minute health check re-reads the approval');

console.log('── the database');
const m = read('supabase/migrations/20261231090000_video_how_it_works.sql');
ok(/v_followups text\[\] := array\[[^\]]*'video_how_it_works'/.test(m) && m.includes("<> 'APPROVED' then\n    return jsonb_build_object('ok', false, 'error', 'template_not_approved');"), 'sales_queue_opener refuses it until APPROVED');
ok(["'video_window_open'", "'video_wrong_audience'", 'v_lead.video_sent_at is not null'].every((x) => m.includes(x)), 'and checks the window, the audience and never twice per lead');
ok(m.includes("'opted_out', 'whatsapp_not_for_me'") && m.includes("set status = 'not_interested'") && m.includes("= 'not for me'") && m.includes('before update of status on public.outreach_leads'), '"Not for me": Not interested, opted out, and the held webhook cannot undo it');
ok(/if public\.my_role\(\) is null|when public\.my_role\(\) is null then null/.test(m) && m.includes('revoke all on function public.video_template_status() from public, anon;'), 'the status read needs an account role');
const old = read('supabase/migrations/20261227090000_polite_hook3.sql'), fn = (x: string) => x.slice(x.indexOf('CREATE OR REPLACE FUNCTION public.sales_queue_opener'), x.indexOf('end $function$;'));
const newLines = fn(m).split('\n');
ok(fn(old).split('\n').every((l) => newLines.includes(l) || /polite_hook3|contact_followup_queued_at into v_lead/.test(l)), 'every other line of sales_queue_opener is the live one');
ok(WHATS_NEW.some((w) => w.id === '2026-12-03-video-how-it-works'), "a What's New entry");

if (f) { console.log(`\n${f} FAILED`); process.exit(1); }
console.log('\nall passed');
