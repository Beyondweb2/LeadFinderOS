/* ============================================================
   INDIA READINESS — the country-portability fixes of 2026-09-28, and that the UK path is unchanged.

   ⛔ 2026-10-15: INDIA IS NO LONGER AN OUTREACH MARKET. The country-portability pins below (phone normalisation of
   a historical +91 number, country from the address, geobias, "Pune India" audit questions) STAY — old India
   leads and AI checks still use them. What changed: there is no India send window, no +91 queue line, the SQL
   cold test is UK-only, and Add a lead no longer offers India. Cold WhatsApp rejection is pinned in
   scripts/outreach-uk-only.test.ts.

   Pins:
     · +91 phones: every stored form reaches WhatsApp as 91…; the UK rule is byte-identical to the
       old hand-kept copy on every UK input; a typed Indian number is stored the way Google stores one;
     · the lead's country comes from Google's address, never from the form's hidden choice;
     · a bare Indian city is geocoded with an India bias, and UK inputs keep their GB bias;
     · audit questions name "Pune India", never "Pune UK" — and UK questions are unchanged;
     · (retired 2026-10-15) the India send window and the Indian-mobile queue test — now pinned ABSENT below;
     · the admin's name dedupe does not collide across countries; place id stays country-blind;
     · Add a lead asks for the country (no hard-coded UK; India no longer offered).

   Run: npx tsx scripts/india-readiness.test.ts
   ============================================================ */
import fs from 'node:fs';
import path from 'node:path';
import { toWhatsAppDigits } from '../src/lib/waNumber.ts';
import { internationalPhone, classifyLineType } from '../src/lib/lineType.ts';
import { countryFromAddress, leadCountryFor, indiaStateFromAddress } from '../src/lib/leadCountry.ts';
import { resolveGeoBias, qualifierInfo, normCountry } from '../supabase/functions/_shared/geobias.ts';
import { qualifyPlace, placeSuffixForCountry } from '../src/lib/seedGuard.ts';
import { sendWindowForDigits, windowOpenForDigits, anyWindowOpen, LONDON_SEND_WINDOW } from '../src/lib/sendWindow.ts';
import { salesAddPayload } from '../src/lib/salesAddPayload.ts';
import { queuedLeadLine } from '../src/lib/queueLine.ts';
import { nameMatches } from '../src/lib/nameMatch.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');
let failures = 0;
function ok(cond: unknown, label: string) {
  if (cond) console.log(`  PASS ${label}`);
  else { failures++; console.log(`  FAIL ${label}`); }
}

/* The UK rule as it stood in all four copies before 2026-09-28 — kept here verbatim so the new leaf is
   proven identical on UK input, not merely "similar". */
function legacyToWhatsAppNumber(raw: string, country?: string | null): string | null {
  let s = (raw || '').replace(/[^\d+]/g, '');
  if (!s) return null;
  if (s.startsWith('00')) s = '+' + s.slice(2);
  if (s.startsWith('+')) return s.slice(1).replace(/\D/g, '') || null;
  const cc = (country || 'UK').toUpperCase();
  if (s.startsWith('0')) {
    if (cc === 'UK' || cc === 'GB') return '44' + s.slice(1);
    return s.replace(/\D/g, '');
  }
  return s.replace(/\D/g, '') || null;
}

console.log('\n── +91: every stored form of an Indian number reaches WhatsApp as 91… ──');
for (const [raw, want] of [
  ['+91 98765 43210', '919876543210'], ['98765 43210', '919876543210'], ['098765 43210', '919876543210'],
  ['+919876543210', '919876543210'], ['0091 98765 43210', '919876543210'], ['919876543210', '919876543210'],
  ['080 2345 6789', '918023456789'],
] as const) ok(toWhatsAppDigits(raw, 'India') === want, `India "${raw}" → ${want} (got ${toWhatsAppDigits(raw, 'India')})`);
ok(toWhatsAppDigits('+91 98765 43210', 'UK') === '919876543210', 'a +91 number on a lead labelled UK keeps its own code — no 44 rewrite');
ok(toWhatsAppDigits('+91 98765 43210', null) === '919876543210', '…and on a lead with no country');
ok(!/^44/.test(toWhatsAppDigits('098765 43210', 'India') ?? ''), 'an India lead\'s 0… number is never turned into a UK 44… number');

console.log('\n── UK +44: the new leaf is identical to the old rule on every UK input ──');
const ukInputs = ['07700 900123', '+44 7700 900123', '0044 7700 900123', '447700900123', '01632 960001', '+44 (0)20 7946 0000', '', ' ', '-', '+', '7700900123', '(01234) 567890'];
/* 'Australia' left this loop on 2026-10-07 ON PURPOSE: an Australia lead's national number now gets 61 and an
   unplaceable one answers null (scripts/au-location-parity.test.ts pins that). Every UK input is still identical. */
for (const c of ['UK', 'GB', null, undefined, 'USA']) {
  const diffs = ukInputs.filter((r) => toWhatsAppDigits(r, c as string | null) !== legacyToWhatsAppNumber(r, c as string | null));
  ok(diffs.length === 0, `country ${String(c)}: identical on ${ukInputs.length} inputs${diffs.length ? ' — differs on ' + JSON.stringify(diffs) : ''}`);
}
ok(toWhatsAppDigits('07700 900123', 'UK') === '447700900123', 'UK 07… → 447… (unchanged)');

console.log('\n── one rule: every copy delegates to src/lib/waNumber.ts ──');
ok(/return toWhatsAppDigits\(raw, country\);/.test(read('supabase/functions/_shared/whatsapp-send.ts')), '_shared/whatsapp-send.ts toWhatsAppNumber delegates');
ok(/return toWhatsAppDigits\(raw, country\);/.test(read('supabase/functions/process-whatsapp-queue/index.ts')), 'the queue\'s mirror delegates');
ok(/return toWhatsAppDigits\(raw, country\);/.test(read('src/hooks/useInbox.ts')), 'useInbox normalizeWaNumber delegates');
ok(/return toWhatsAppDigits\(raw, country\);/.test(read('src/hooks/useColdCallPlaybook.ts')), 'useColdCallPlaybook waDigits delegates');
ok(/formatPhoneForWhatsApp\(l\.phone, l\.country\)/.test(read('src/components/OutreachTable.tsx')), 'the queue-suppression key passes the lead\'s country');

console.log('\n── a typed number is stored the way Google stores one; line type ──');
ok(internationalPhone('98765 43210', 'India') === '+91 98765 43210', '"98765 43210" (India) → "+91 98765 43210"');
ok(internationalPhone('098765 43210', 'India') === '+91 98765 43210', '"098765 43210" (India) → "+91 98765 43210"');
ok(internationalPhone('+91 98765 43210', 'India') === '+91 98765 43210', 'already international: unchanged');
ok(internationalPhone('+44 7700 900123', 'India') === null, 'a UK number typed on an India lead is refused, not relabelled');
ok(internationalPhone('12345', 'India') === null, 'an invalid number answers null');
ok(classifyLineType('+91 98765 43210', 'India').lineType === 'mobile' && classifyLineType('+91 98765 43210', 'India').whatsappEligible, 'an Indian mobile is WhatsApp-eligible');
ok(classifyLineType('+91 80 2345 6789', 'India').lineType === 'landline', 'a Bengaluru landline is classified landline (not queued)');
ok(classifyLineType('07911 123456', 'UK').lineType === 'mobile' && classifyLineType('07700 900123', 'UK').lineType === 'unknown', 'UK unchanged (07911 mobile; the 07700 900 drama range stays unknown/eligible)');

console.log('\n── country from Google\'s address, not the hidden form choice ──');
ok(countryFromAddress('12, MG Road, Pune, Maharashtra 411001, India') === 'India', 'Pune address → India');
ok(countryFromAddress('120 Gloucester Ave, Grimsby DN34 5BT, UK') === 'UK', 'Grimsby address → UK');
ok(countryFromAddress('1 Main St, Tampa, FL 33602, USA') === 'USA', 'Tampa address → USA');
ok(countryFromAddress('Pune') === null && countryFromAddress(null) === null && countryFromAddress('Somewhere, Atlantis') === null, 'no address / unknown country → null (never guessed)');
ok(leadCountryFor('120 Gloucester Ave, Grimsby DN34 5BT, UK', 'USA') === 'UK', 'a UK address on a search labelled USA stores UK (the 349-row bug)');
ok(leadCountryFor(null, 'India') === 'India', 'no address → the search\'s country');
ok(indiaStateFromAddress('12, MG Road, Pune, Maharashtra 411001, India') === 'Maharashtra', 'state read from the address: Maharashtra');
ok(indiaStateFromAddress('Sector 29, Gurugram, Haryana 122001, India') === 'Haryana', '…Haryana');
ok(indiaStateFromAddress('120 Gloucester Ave, Grimsby DN34 5BT, UK') === null, 'no state for a UK address');
{
  const base = { lead: { id: 'p1', name: 'Smile Dental', googleMapsUrl: 'https://maps.google.com/?cid=1' }, email: null, searchKeyword: 'dentist', searchLocation: 'Pune, India', listType: 'no_website', campaignId: null };
  const p = salesAddPayload({ ...base, country: 'UK', details: { phone: '+91 98765 43210', address: '12, MG Road, Pune, Maharashtra 411001, India', derivedTown: 'Pune', townNote: null } });
  ok(p.country === 'India' && p.phone === '+91 98765 43210' && p.derived_town === 'Pune', 'Sales add (Find Leads): India lead carries country India, +91 phone, town Pune — even if the form said UK');
  const u = salesAddPayload({ ...base, country: 'UK', details: { phone: '+44 7700 900123', address: '1 High St, Wisbech PE13 1AA, UK', derivedTown: 'Wisbech', townNote: null } });
  ok(u.country === 'UK', 'Sales add (Find Leads): UK lead still UK');
  const n = salesAddPayload({ ...base, country: 'India', details: null });
  ok(n.country === 'India', 'Sales add: a failed lookup keeps the search\'s country');
}
ok(/countryFromAddress\(details\.address\)/.test(read('src/hooks/useOutreach.ts')) && /updates\.country = addressCountry/.test(read('src/hooks/useOutreach.ts')), 'Admin add: the Place Details write stores the address\'s country');
ok(/resolvedCountry: countryFromAddress\(debug\.resolvedLocation/.test(read('supabase/functions/search-leads/index.ts')), 'search-leads reports the country Google resolved');
ok(/data\.resolvedCountry/.test(read('src/contexts/LeadSearchContext.tsx')), '…and Find Leads stores it on the search the adds read');
ok(/data-testid="find-leads-country"/.test(read('src/components/SearchForm.tsx')), 'Find Leads shows the country it searches (no hidden setting)');

console.log('\n── Find Leads geocode bias: India scoped to India, UK unchanged ──');
ok(resolveGeoBias('Pune', 'India') === 'IN' && resolveGeoBias('Kochi', 'India') === 'IN' && resolveGeoBias('Gurugram', 'India') === 'IN', 'a bare Indian city with country India → IN bias (was GB)');
ok(normCountry('India') === 'IN', 'normCountry("India") → IN');
ok(qualifierInfo('Pune, India').country === 'IN', '"Pune, India" is recognised as India (wrong-country guard active)');
ok(qualifierInfo('Bengaluru, Karnataka').country === 'IN' && qualifierInfo('Bengaluru, Karnataka').appendCountry === 'India', '"Bengaluru, Karnataka" → India, appended');
ok(qualifierInfo('Kochi, Keralam, India').country === 'IN' && qualifierInfo('Kochi, Keralam').appendCountry === 'India', 'Google\'s own spelling "Keralam" is recognised');
ok(qualifierInfo('Lahore, Punjab').country === null, 'Punjab alone does not force India (Pakistan has one)');
for (const [loc, c, want] of [['Reading', 'UK', 'GB'], ['Reading', undefined, 'GB'], ['Manchester', 'UK', 'GB'], ['Washington', undefined, 'GB'], ['Reading, Berkshire', 'UK', null], ['Reading', 'USA', 'US'], ['Sydney', 'Australia', 'AU']] as const)
  ok(resolveGeoBias(loc, c) === want, `UK/other unchanged: ${loc} (${String(c)}) → ${String(want)}`);
{
  const sl = read('supabase/functions/search-leads/index.ts');
  /* 2026-10-07: + the picked-country suffix (geobias pickedCountryKeySuffix; '' for every UK input). */
  ok(/keyBias && keyBias !== 'GB' \? `\$\{location\}##\$\{keyBias\}` : (pickSuffix \? `\$\{location\}##\$\{pickSuffix\}` : )?location/.test(sl), 'a non-GB bias is part of the results cache key; a GB one adds nothing (UK keys unchanged)');
}

console.log('\n── Hook Audit: "Pune India", never "Pune UK"; UK wording unchanged ──');
ok(placeSuffixForCountry('India') === 'India' && placeSuffixForCountry('UK') === 'UK' && placeSuffixForCountry(null) === 'UK' && placeSuffixForCountry('Narnia') === 'UK', 'suffix: India → India; UK, blank, unknown → UK (as before)');
{
  const q = ['Who are the best dentists in Pune?', 'dental clinic in Pune for root canal', 'emergency dentist Pune India'];
  const r = qualifyPlace(q, 'Pune', placeSuffixForCountry('India')).questions;
  ok(r[0] === 'Who are the best dentists in Pune India?' && r[1] === 'dental clinic in Pune India for root canal', 'India questions pinned with India');
  ok(r[2] === 'emergency dentist Pune India', 'never "Pune India India" (idempotent)');
  ok(!r.some((x) => /\bUK\b/.test(x)), 'no "UK" in an India question');
  const u = qualifyPlace(['locksmith in Wisbech', 'locksmith Wisbech UK'], 'Wisbech');
  const u2 = qualifyPlace(['locksmith in Wisbech', 'locksmith Wisbech UK'], 'Wisbech', placeSuffixForCountry('UK'));
  ok(u.questions[0] === 'locksmith in Wisbech UK' && u.questions[1] === 'locksmith Wisbech UK' && JSON.stringify(u) === JSON.stringify(u2), 'UK questions exactly as before');
}
{
  const cai = read('supabase/functions/create-ai-audit/index.ts');
  ok((cai.match(/qualifyPlace\([^)]*questionPlaceSuffix\(country\)\)/g) ?? []).length === 2 && !/qualifyPlace\((localised|spread)\.questions, town\)/.test(cai), 'both create-ai-audit call sites pass the lead\'s country');
  ok(/abroadQ && locationText && !mentionsCountryWord\(locationText, abroadQ\)/.test(cai), 'the generator prompt names the place "Pune India" for an India lead');
  ok(/isUK && locationText \? ukLocalPlaceName\(locationText\)/.test(cai) && !/\$\{locationText\} UK`/.test(cai), '…and the natural town, never "<town> UK", for a UK lead (2026-11-20)');
}

console.log('\n── Send window: ONE window (London); a +91 number gets no special hours (India removed 2026-10-15) ──');
const at = (iso: string) => new Date(iso);
ok(sendWindowForDigits('919876543210') === LONDON_SEND_WINDOW && sendWindowForDigits('447700900123') === LONDON_SEND_WINDOW && sendWindowForDigits(null) === LONDON_SEND_WINDOW, 'every destination, +91 included, gets the London window');
// 2026-09-28 is BST (UTC+1).
ok(windowOpenForDigits('919876543210', at('2026-09-28T04:30:00Z')) === false, 'a +91 number at 10:00 IST (05:30 London) → CLOSED (the old India window is gone)');
ok(windowOpenForDigits('919876543210', at('2026-09-28T17:00:00Z')) === true, 'a +91 number is just London hours: 18:00 London → open (and it is refused as a cold send anyway)');
ok(windowOpenForDigits('447700900123', at('2026-09-28T04:30:00Z')) === false, 'UK lead at 05:30 London → closed (unchanged)');
ok(windowOpenForDigits('447700900123', at('2026-09-28T17:00:00Z')) === true, 'UK lead at 18:00 London → open (unchanged)');
ok(windowOpenForDigits('447700900123', at('2026-09-28T06:00:00Z')) === true && windowOpenForDigits('447700900123', at('2026-09-28T05:59:00Z')) === false, 'UK opens at 07:00 London (BST)');
ok(windowOpenForDigits('447700900123', at('2026-09-28T20:29:00Z')) === true && windowOpenForDigits('447700900123', at('2026-09-28T20:30:00Z')) === false, 'UK closes at 21:30 London (BST)');
ok(windowOpenForDigits('447700900123', at('2026-12-01T07:00:00Z')) === true && windowOpenForDigits('447700900123', at('2026-12-01T06:59:00Z')) === false, 'UK in GMT: 07:00 London is 07:00 UTC');
ok(!anyWindowOpen(at('2026-09-28T04:30:00Z')) && anyWindowOpen(at('2026-09-28T17:00:00Z')), 'the tick runs only while London is open (05:30 London closed, 18:00 open)');
{
  const q = read('supabase/functions/process-whatsapp-queue/index.ts');
  ok(/const WINDOW_START = 7;/.test(q) && /const WINDOW_END_MIN = 21 \* 60 \+ 30;/.test(q), 'the London constants are unchanged');
  ok(/if \(!anyWindowOpen && !force && !qaDrill\) return json\(\{ ok: true, skipped: "outside_window"/.test(q), 'the outer gate is the (London) window; only the QA drill skips it');
  ok(/const inWindow = qaDrill \? scannedAll : scannedAll\.filter\(leadSendable\);[\s\S]{0,600}const scanned = qaDrill \? inWindow : inWindow\.filter\([\s\S]{0,1400}const candidates = \(fairQueueOrder\(scanned, lastQueueSendBySender[,)][\s\S]{0,300}\.slice\(0, QUEUE_LOOKAHEAD\)/.test(q), 'opener lane: held leads are filtered BEFORE the fair order and look-ahead slice');
  ok(/windowOpenForDigits\(toWhatsAppNumber\(/.test(q) && !/leadWindowOpen[^\n]*\.country\b(?![^\n]*toWhatsAppNumber)/.test(q), 'the window is chosen from the send digits, not from the country column');
  ok(!/INDIA_SEND_WINDOW|indiaWindowOpen/.test(q), 'the queue carries no India window and queue_state reports none');
  ok(/isColdOutreachTemplate\(templateName\) && !isUkColdDestination\(toNumber\)/.test(q), 'the queue refuses a cold send to anything that is not a UK mobile');
}
ok(!/10am IST|India/.test(queuedLeadLine({ paused: false, windowOpen: true, windowStartHour: 7 }, '+91 98765 43210').text) && queuedLeadLine({ paused: false, windowOpen: true, windowStartHour: 7 }, '+91 98765 43210').tone === 'sending', 'a +91 lead\'s queued line has no India hours (it is the ordinary line)');
ok(queuedLeadLine({ paused: false, windowOpen: false, windowStartHour: 7 }, '+44 7700 900123').text.includes('7am UK'), 'a UK lead\'s line is unchanged');
ok(queuedLeadLine({ paused: true, windowOpen: true, windowStartHour: 7 }, '+91 98765 43210').tone === 'paused', 'paused still outranks everything');

console.log('\n── Sales can NOT queue an Indian mobile any more; UK rule unchanged (2026-10-15) ──');
{
  const dir = path.join(ROOT, 'supabase/migrations');
  const latest = fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()
    .filter((f) => /create or replace function public\.sales_queue_opener/i.test(read('supabase/migrations/' + f))).pop()!;
  const m = read('supabase/migrations/' + latest);
  const fn = m.slice(m.toLowerCase().indexOf('create or replace function public.sales_queue_opener'));
  /* 2026-10-14: 20261024110000 re-creates it (the live body, plus the team-default daily limit) — the checks below run on it. */
  /* 2026-10-14: 20261025090000 re-creates it — the UK-only line becomes THE market rule (public.mobile_market) + the per-country
     switch. The UK half of mobile_market is the old test, character for character; India is still never a market. */
  /* 2026-10-14: 20261026090000 re-creates it (the live body + the report-offer template + queued_by_user_id); the market rule is unchanged. */
  /* 2026-10-15: 20261029090000 re-creates it (the live body + the Call-campaign confirm); the market rule is unchanged. */
  /* 2026-10-15: 20261030090000 re-creates it (the live body + 'initial_contact_short' in the allowlist); the market rule is unchanged. */
  /* 2026-10-22: 20261123090000 re-creates it (the live body; mobile_market is given phone_market_country(country, phone) so an
     explicit +44 is UK whatever the label — docs/country-refusals.md). The market rule is otherwise unchanged; India never a market. */
  /* 2026-11-16: 20261219090000 re-creates it (the live body, read back; salespeople queue every approved template — follow-ups in
     their own branch). The cold branch and the market rule are unchanged. */
  /* 2026-11-22: 20261226100000 re-creates it (the live body, read back; 'initial_with_link' joins the cold list). Cold branch and market rule unchanged. */
  /* 2026-11-23: 20261227090000 re-creates it (the live body, read back; 'polite_hook3' joins the follow-ups). Cold branch and market rule unchanged. */
  /* 2026-12-03: 20261231090000 re-creates it again (video_how_it_works joins the follow-ups with its own checks). */
  ok(latest === '20261231090000_video_how_it_works.sql', 'the newest sales_queue_opener is the video_how_it_works migration (' + latest + ')');
  ok(fn.includes("elsif public.mobile_market(public.phone_market_country(v_lead.country, v_lead.phone), v_pk) is null then v_reason := 'not_a_uk_mobile';")
    && fn.includes("elsif not public.outreach_channel_on(public.mobile_market(public.phone_market_country(v_lead.country, v_lead.phone), v_pk), 'whatsapp') then v_reason := 'country_off';"),
    'the one cold test: a mobile in a market whose WhatsApp switch is on');
  ok(!/\^9|91/.test(m.slice(m.indexOf('function public.phone_market_country'), m.indexOf('comment on function public.phone_market_country'))), 'phone_market_country names only the UK code (no India)');
  ok(read('supabase/migrations/20261025090000_my_sg_markets.sql').includes("when coalesce(_country, 'UK') = 'UK' and _pk ~ '^7[0-9]{9}$' then 'UK'"), '…whose UK half is the old UK test, unchanged');
  ok(!/\^91/.test(fn), 'no India (91) alternative in it');
  for (const g of ["'not_yours'", "'archived'", "'client'", "'not_new'", "'already_contacted'", "'opted_out'", "'daily_limit'", "'no_phone'", "opener_contact_block"]) ok(fn.includes(g), '…every other guard kept: ' + g);
  const ukm = read('supabase/migrations/20261015090000_outreach_uk_only.sql');
  const cc = ukm.slice(ukm.toLowerCase().indexOf('create or replace function public.campaign_candidates'));
  ok(!/\^91/.test(cc) && /coalesce\(o\.country, 'UK'\) = 'UK' and public\.phone_key\(o\.phone\) ~ '\^7\[0-9\]\{9\}\$'/.test(cc), 'campaign_candidates "sendable" is UK-only too');
  const sc = read('src/lib/salesCrm.ts');
  /* 2026-10-22: the words come from src/lib/countrySkipWords.ts (one wording for every list); still no India. */
  ok(/not_a_uk_mobile: NOT_A_MOBILE_WE_MESSAGE_WORDS/.test(sc) && !/Indian/.test(read('src/lib/countrySkipWords.ts')), 'the refusal reads "not a mobile we message" (code not_a_uk_mobile unchanged, no India)');
  ok(!/Indian/.test(read('src/lib/campaignRules.ts')), 'campaign launch wording has no India either');
}

console.log('\n── Dedupe: names never collide across countries; place id stays the identity ──');
{
  const o = read('src/hooks/useOutreach.ts');
  ok(/const sameCountry = \(c: string \| null \| undefined\) => \(c \|\| 'UK'\) === \(country \|\| 'UK'\);/.test(o), 'one sameCountry rule (null = the UK default)');
  ok(/\(h\.business_name === lead\.name && sameCountry\(h\.country\)\) \|\| \(lead\.googleMapsUrl && h\.google_maps_url === lead\.googleMapsUrl\)/.test(o), 'history pre-filter: name within the country, Maps URL country-blind');
  ok(/nameQ\.or\('country\.is\.null,country\.eq\.UK'\)/.test(o) && /nameQ\.eq\('country', country\)/.test(o), 'database name check scoped to the country');
  ok(/\.eq\('place_id', lead\.id\)\.limit\(1\)\.maybeSingle\(\)/.test(o), 'place id check unchanged and first');
  ok(/select\('id, business_name, google_maps_url, country'\)/.test(o), 'the history read carries the country');
}

console.log('\n── Add a lead (Sales + Admin share it) asks for the country ──');
{
  const d = read('src/components/AddLeadDialog.tsx');
  ok(!/country: 'UK', address/.test(d) && /country: f\.country, address/.test(d), 'no hard-coded UK; the chosen country is sent');
  ok(/data-testid="add-lead-country"/.test(d) && !/value: 'India'/.test(d) && /country: 'UK', businessName/.test(d), 'a Country field, UK by default, India no longer offered (2026-10-15)');
  /* 2026-11-14: the phone box may hold a Maps link, so the number is `phone` (the box minus a Maps link). */
  ok(/if \(f\.country !== 'UK' && phone\.trim\(\)\)/.test(d) && /internationalPhone\(phone, f\.country\)/.test(d),'a non-UK number is stored in international form; a UK one exactly as typed');
}

console.log('\n── Free-check / backfill place resolver sends a real region code ──');
ok(/regionCode: normCountry\(country \?\? "UK"\) \?\? "GB"/.test(read('supabase/functions/_shared/place-resolve.ts')), 'regionCode via normCountry (India → IN; UK → GB as before)');

console.log('\n── Naming: a title is not a name (live Jaipur hook, 2026-09-28) ──');
{
  const ctx = { trade: 'lawyer', town: 'Jaipur' };
  const rival = 'Top picks: **Advocate Hemant Sharma:** frequently recommended for civil matters. Advocate Shruti Goyal handles family law.';
  ok(!nameMatches(rival, 'Advocate Umesh Sharma', ctx), '"Advocate Umesh Sharma" is NOT named by an answer about other advocates (was 6/6)');
  ok(nameMatches('You could try Advocate Umesh Sharma in Jaipur.', 'Advocate Umesh Sharma', ctx), '…and IS named when the answer names him');
  ok(nameMatches('Umesh Sharma is a well-regarded advocate.', 'Umesh Sharma Advocate', ctx), 'a name with the title last still matches its core');
  ok(nameMatches('Try MC Locksmiths centre, they are quick.', 'MCLocksmiths centre', { trade: 'locksmith', town: 'Canterbury' }), 'UK unchanged: the lone-token rule still names MCLocksmiths');
}

if (failures) { console.log(`\n${failures} FAILED`); process.exit(1); }
console.log('\nALL PASS');
