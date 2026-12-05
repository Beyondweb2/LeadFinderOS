/* Prospect email never goes to a bounced, mail-less or mistyped address, nor to a lead already in a chat (2026-12-05).
   src/lib/emailAddressCheck.ts, src/lib/emailSenderLabel.ts, supabase/functions/_shared/email-sendable.ts.
   A fake Supabase client and a fake DNS answer stand in; nothing here can send anything or reach the network. */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { checkAddress, isInternalAddress, mxVerdict } from '../src/lib/emailAddressCheck.ts';
import { emailSenderLabel } from '../src/lib/emailSenderLabel.ts';
import { chatRefusal, checkEmailSendable, leadHasChat } from '../supabase/functions/_shared/email-sendable.ts';

let failures = 0;
const ok = (condition: boolean, label: string) => { if (!condition) failures++; console.log(`${condition ? 'PASS' : 'FAIL'} ${label}`); };
const ROOT = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const read = (p: string) => readFileSync(path.join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');

console.log('── shape and typos ──');
for (const good of ['info@bs4electricalservices.co.uk', 'bob@gmail.com', 'a.b+c@sub.example.org', 'x@firm.eu', 'x@firm.ai', 'x@firm.cc', 'x@firm.london', 'x@firm.ltd', 'x@firm.ink', 'x@firm.cam', 'x@firm.co']) {
  ok(checkAddress(good).ok, `accepted: ${good}`);
}
for (const [bad, why] of [['bob@gmial.com', 'typo'], ['bob@hotmial.co.uk', 'typo'], ['bob@firm.con', 'typo'], ['bob@firm.cmo', 'typo'], ['bob@firm.co.um', 'typo'],
  ['bob@firm.ogr', 'typo'], ['bob@firm.nett', 'typo'], ['bob firm.com', 'bad_shape'], ['bob@firm', 'bad_shape'], ['bob@firm.c0m', 'bad_shape'], ['', 'bad_shape']] as const) {
  const v = checkAddress(bad);
  ok(!v.ok && v.reason === why, `refused (${why}): ${bad || '(empty)'}`);
}
ok(isInternalAddress('paul@move37.fun') && isInternalAddress('alerts@findable.live') && !isInternalAddress('bob@findable.com'), 'our own domains are internal; findable.com is not');

console.log('── the mail record ──');
ok(mxVerdict('nx.example', { Status: 3 }).kind === 'no_domain', 'NXDOMAIN -> refused');
ok(mxVerdict('a.co.uk', { Status: 0, Answer: [] }).kind === 'no_mail', 'no MX -> refused');
ok(mxVerdict('a.co.uk', { Status: 0, Answer: [{ type: 15, data: '0 .' }] }).kind === 'no_mail', 'null MX -> refused');
ok(mxVerdict('a.co.uk', { Status: 0, Answer: [{ type: 15, data: '10 mx.a.co.uk.' }] }).kind === 'ok', 'an MX -> fine');
ok(mxVerdict('a.co.uk', { Status: 2 }).kind === 'unknown' && mxVerdict('a.co.uk', null).kind === 'unknown', 'SERVFAIL / junk -> unknown (the send goes)');

console.log('── who sent it ──');
ok(emailSenderLabel('LeadFinderOS <hello@mail.leadfinderos.com>', 'Confirm your email').startsWith('V2'), 'V2 sign-up email is labelled V2');
ok(emailSenderLabel('Valentin at Findable <hello@findable.live>', 'x') === 'V1 Send more info (salesperson email)', 'Send more info labelled');
ok(emailSenderLabel('Findable <reports@findable.live>', 'Your AI visibility check — Bob') === 'V1 free check result', 'free check result labelled');
ok(emailSenderLabel('', '').startsWith('unknown'), 'no From -> unknown');

/* ── fake db ── */
type Row = Record<string, unknown>;
function fakeDb(tables: Record<string, Row[]>, fail: string[] = []) {
  return {
    from: (t: string) => {
      let rows = [...(tables[t] ?? [])];
      const q: Record<string, unknown> = {
        select: () => q,
        eq: (c: string, v: unknown) => { rows = rows.filter((r) => r[c] === v); return q; },
        limit: (n: number) => Promise.resolve(fail.includes(t) ? { data: null, error: { message: 'boom' } } : { data: rows.slice(0, n), error: null }),
      };
      return q;
    },
  };
}
const dns = (answer: unknown) => (async () => new Response(JSON.stringify(answer), { status: 200 })) as unknown as typeof fetch;
const dnsDown = (async () => { throw new Error('offline'); }) as unknown as typeof fetch;
const MX_OK = { Status: 0, Answer: [{ type: 15, data: '10 mx.firm.co.uk.' }] };

console.log('── the send check ──');
const db = fakeDb({ email_bounce_list: [{ email: 'contact@bizllionaire.com' }] });
let v = await checkEmailSendable(db, 'Contact@Bizllionaire.com ', { fetchImpl: dns(MX_OK) });
ok(!v.ok && v.reason === 'bounced_before', 'an address that bounced before is never emailed again (case/space ignored)');
v = await checkEmailSendable(db, 'bob@firm.co.uk', { fetchImpl: dns(MX_OK) });
ok(v.ok, 'a clean address with a mail server -> sendable');
v = await checkEmailSendable(db, 'bob@firm.co.uk', { fetchImpl: dns({ Status: 0, Answer: [] }) });
ok(!v.ok && v.reason === 'no_mail', 'no MX record -> not sent');
v = await checkEmailSendable(db, 'bob@firm.co.uk', { fetchImpl: dnsDown });
ok(v.ok, 'DNS lookup failing -> the send goes (a hiccup never stops a real email)');
v = await checkEmailSendable(fakeDb({}, ['email_bounce_list']), 'bob@firm.co.uk', { fetchImpl: dns(MX_OK) });
ok(!v.ok && v.reason === 'check_failed', 'bounce list unreadable -> refused (fails closed)');

console.log('── already in a chat ──');
const chatDb = fakeDb({ whatsapp_messages: [{ id: 1, lead_id: 'L1', direction: 'inbound' }, { id: 2, lead_id: 'L2', direction: 'outbound' }], sms_messages: [{ id: 3, lead_id: 'L3', direction: 'inbound' }] });
ok(!!chatRefusal(await leadHasChat(chatDb, 'L1'))?.includes('WhatsApp'), 'they replied on WhatsApp -> report goes in the chat, not email');
ok(chatRefusal(await leadHasChat(chatDb, 'L2')) === null, 'only our cold opener, no reply -> not a chat');
ok(!!chatRefusal(await leadHasChat(chatDb, 'L3'))?.includes('text'), 'they texted us -> report goes in the text chat');
let threw = false;
try { await leadHasChat(fakeDb({}, ['whatsapp_messages']), 'L1'); } catch { threw = true; }
ok(threw, 'chat check unreadable -> throws (callers refuse the email)');

console.log('── wired in ──');
const smi = read('supabase/functions/send-more-info/index.ts');
ok(smi.includes('chatRefusal(await leadHasChat(service, leadId))') && smi.includes('checkEmailSendable(service, emailTo)') && smi.includes('SCRAPED_EMAIL_METHODS.has('), 'Send more info: chat, scraped-address and send checks');
const fcr = read('supabase/functions/_shared/free-check-result.ts');
ok(fcr.includes('leadHasChat(service, lead.id)') && fcr.includes('checkEmailSendable(service, email)') && fcr.includes('if (emailSkip) {'), 'free-check result: chat and send checks before the email');
ok(read('supabase/functions/_shared/free-check-audit.ts').includes('already in a WhatsApp/text chat with a report on file'), 'free check: no second audit for a lead in a chat with a report');
const wh = read('supabase/functions/resend-webhook/index.ts');
ok(wh.includes('addToBounceList(service') && wh.includes('emailSenderLabel(fromAddr, subject)'), 'webhook: bounce list + who sent it');

if (failures) { console.log(`\n${failures} FAILED`); process.exit(1); }
console.log('\nall passed');
