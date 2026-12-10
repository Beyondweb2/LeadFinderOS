/* Renders docs/agreement-v8.md from the v8 block in src/lib/clientAgreement.ts, so the solicitor reads exactly what clients
   will sign. Every point Claude decided carries a [CHECK] note here, never in the live text. findable.live's copy is generated
   from this file (its scripts/generate-agreement-v8.mjs).
   Run: npx tsx scripts/render-agreement-v8-doc.ts   (writes docs/agreement-v8.md) */
import { writeFileSync } from 'node:fs';
import { agreementVersion, V8_CHANGED_CLAUSES } from '../src/lib/clientAgreement.ts';
import { CLIENT_PAYMENT_PLANS, planAgreementWordsV7 } from '../src/lib/paymentPlans.ts';

/** The decisions Claude made, by clause. Paul gave (2026-12-10): the guarantee in his exact words; refund only if the site is
 *  not live within 10 days of domain access (everything paid back, and the client can cancel), no other refund; monthly payments
 *  start 30 days after the site goes live; £999 up front gets the same delivery rule; AI visibility included, never promised. */
export const V8_CHECKS: Record<string, string> = {
  '2.1': 'Leads with the secure website; the AI visibility work is described as included. Otherwise v7.1 word for word.',
  '2.7': 'The old sentence tied the measurement to the money-back guarantee. It now says no measurement decides money.',
  '5.2': 'NEW DEFINITION. Paul said "giving us access to your domain". We define it as the access we need to connect the domain (a registrar or DNS login, or a DNS change the client makes as asked), confirmed in writing, so the 10 days start on a provable date.',
  '5.3': `Paul's exact words first, then what "live" and "no browser warnings" mean: HTTPS with a valid certificate and no security warning in current Chrome, Safari, Edge and Firefox. WE CHOSE THE FOUR BROWSERS and excluded warnings caused by a visitor's own device or network. The Deadline is the end of day 10 after the Domain Access Date.`,
  '5.4': 'CLAIM WINDOW: Paul gave none. We chose: any time after the Deadline is missed, up to 7 days after the site does go live. Without an end date a client could claim months later. Is 7 days after go-live right?',
  '5.6': `Paul: 30 days after the site goes live. The fallback (six weeks from the initial payment where the guarantee does not apply, e.g. no domain access within 30 days) is v7.1's, kept so a client who never gives access is still billed eventually. ⚠️ BILLING DOES NOT DO THIS YET: it starts monthly payments from the four-week results. v8 must not be signed until it does.`,
  '5.7': 'Client-caused delay (DNS change not made, settings changed, access withdrawn, asking us to hold the launch) moves the Deadline by the same time. We do not need content approval to go live.',
  '5.8': 'Same four exclusions as v7.1, reworded for domain access; (b) names an expired, locked or disputed domain. (d) keeps its letter because 7.6 points to it.',
  '5.9': 'NEW. States the guarantee is about going live without warnings, not a promise the site can never be attacked, and not an AI visibility promise. Paul: never "unhackable" or "guaranteed secure".',
  '5.10': 'The baseline and four-week audit stay in the service (Essential is sold with them) but nothing depends on them. Baseline Date is still defined because Schedule 1 uses it.',
  '6.2': 'Points at the website guarantee instead of the money back guarantee. Otherwise v7.1.',
};
const KEYPOINT_CHECK = `Point 2 is the new guarantee, in Paul's words, with "no other refund" qualified by our serious breach and the law (we cannot contract out of the second). Point 3 is the new payment start. Points 1 and 4 to 7 are v7.1 word for word.`;
const SCHEDULE_CHECK = 'Website row says secure, on your domain, over HTTPS; a Guarantee row is added; "Guarantee re-measurement" became "Four-week audit", for information. Everything else is v7.1.';
const SERVICE_CHECK = 'Leads with the secure website and the 10 days; AI visibility described as included. Prices and payments are v7.1 word for word.';

const v = agreementVersion('v8');
const out: string[] = [];
out.push('# Findable Client Service Agreement — version 8 (v8)');
out.push('');
out.push('Generated from `src/lib/clientAgreement.ts` (the text clients will sign) by `scripts/render-agreement-v8-doc.ts`. **v8** replaces the AI visibility money-back guarantee with the website guarantee: live within 10 days of domain access, with no browser warnings, or a full refund. Monthly payments start 30 days after the site goes live. Prices, plans and scope are v7.1. Clients who signed v7.1 or earlier stay on what they signed.');
out.push('');
out.push('Every point Claude decided is marked **[CHECK]** with a note. Clauses not marked as changed are v7.1 word for word.');
out.push('');
out.push('## Intro'); out.push(''); out.push(v.intro); out.push('');
out.push('## Client details (filled in per client)'); out.push('');
for (const l of Object.values(v.clientDetailLabels)) out.push(`- ${l}`);
out.push(''); out.push('The "Payment plan" line prints one of:'); out.push('');
for (const p of CLIENT_PAYMENT_PLANS) out.push(`- ${planAgreementWordsV7(p)}`);
out.push(''); out.push('**[CHECK]** Part of the signed, fingerprinted text, as in v7.1.'); out.push('');
out.push('## Your service'); out.push(''); out.push(`**${v.services.build.name}.** ${v.services.build.description}`); out.push(''); out.push(`**[CHECK]** ${SERVICE_CHECK}`); out.push('');
out.push(`## ${v.keyPoints!.title}`); out.push('');
for (const p of v.keyPoints!.points) out.push(`- ${p}`);
out.push(''); out.push(`**[CHECK]** ${KEYPOINT_CHECK}`); out.push('');
const replaced = new Set(V8_CHANGED_CLAUSES);
for (const b of v.body) {
  if (b.kind === 'heading') { out.push(`## ${b.text}`); out.push(''); continue; }
  if (b.kind === 'clause') {
    const mark = replaced.has(b.num) ? ' *(changed from v7.1)*' : '';
    out.push(`**${b.num}** ${b.lead ? `**${b.lead}** ` : ''}${b.text}${mark}`);
    if (V8_CHECKS[b.num]) out.push('', `> **[CHECK]** ${V8_CHECKS[b.num]}`);
    out.push('');
    continue;
  }
  out.push(b.kind === 'bullet' ? `- ${b.text}` : b.kind === 'item' ? `${b.label} ${b.text}` : b.text); out.push('');
}
out.push(`## ${v.schedule.title}`); out.push('');
out.push(`| | ${v.schedule.columns.join(' | ')} |`); out.push(`|---|${v.schedule.columns.map(() => '---').join('|')}|`);
for (const [a, ...cells] of v.schedule.rows) out.push(`| ${a} | ${cells.join(' | ')} |`);
out.push(''); out.push(`**[CHECK]** ${SCHEDULE_CHECK}`); out.push('');
writeFileSync(new URL('../docs/agreement-v8.md', import.meta.url), out.join('\n'));
console.log('wrote docs/agreement-v8.md');
