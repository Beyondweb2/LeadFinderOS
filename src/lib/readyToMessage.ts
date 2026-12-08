import { isPlausibleUkMobile } from './smsStatus.ts';
import { securityFindingState, securityLabels, splitFindings, findingLabel, wordPressRisk } from './secureSites.ts';
import type { StoredSiteRisk } from './siteRisk.ts';

/* ══ READY TO MESSAGE (2026-12-08, feat/ready-to-message) — the short list for the Secure sites push ══
   A VIEW only: nothing here sends, queues or skips a lead. A lead is "ready" when it is in the campaign "Secure sites – Dec", has a UK
   mobile (07), has Security finding = Yes (a real security problem, secureSites.securityFindingState) and was never messaged.
   The queue button reuses the existing bulk WhatsApp queue with the short opener, so every send guard still runs. */

export const READY_CAMPAIGN_NAME = 'Secure sites – Dec';
export const READY_TEMPLATE = 'initial_contact_short';

/** Dash and case tolerant: "Secure sites – Dec", "secure sites - dec" and "Secure sites — Dec" are the same campaign. */
export const normaliseCampaignName = (n: string | null | undefined): string =>
  (n ?? '').toLowerCase().replace(/[\u2010-\u2015\u2212-]+/g, '-').replace(/\s+/g, ' ').trim();
export const isReadyCampaign = (name: string | null | undefined): boolean => normaliseCampaignName(name) === normaliseCampaignName(READY_CAMPAIGN_NAME);

export interface ReadyLeadFacts {
  id?: string; status?: string | null; phone?: string | null;
  whatsapp_sent_at?: string | null; last_outreach_attempt_at?: string | null; instantly_pushed_at?: string | null;
  sms_queued_at?: string | null; queued_at?: string | null; contact_followup_queued_at?: string | null;
}
/** Never messaged: not contacted, nothing queued, no send or attempt on record. A positive test on evidence, like coverage's `contacted`.
 *  2026-12-08: the lead's own columns are NOT enough — an opener sent through the queue or from the Inbox can sit in whatsapp_messages /
 *  sms_messages with the lead row still "not_contacted" (Trelawney + Surfside Guest House). `messagedIds` = lead ids with ANY outbound
 *  WhatsApp (template or free text) or SMS on record: undefined = not supplied (columns only); null = still loading or failed, so nobody
 *  counts as never messaged (fails closed). */
export function neverMessaged(l: ReadyLeadFacts, messagedIds?: ReadonlySet<string> | null): boolean {
  if (messagedIds === null) return false;
  if (messagedIds && l.id && messagedIds.has(l.id)) return false;
  return (l.status ?? 'not_contacted') === 'not_contacted' && !l.whatsapp_sent_at && !l.last_outreach_attempt_at && !l.instantly_pushed_at
    && !l.sms_queued_at && !l.queued_at && !l.contact_followup_queued_at;
}
export function isReadyToMessage(l: ReadyLeadFacts, campaignName: string | null | undefined, risk: StoredSiteRisk | null | undefined, messagedIds?: ReadonlySet<string> | null): boolean {
  return isReadyCampaign(campaignName) && isPlausibleUkMobile(l.phone ?? null) && securityFindingState(risk) === 'yes' && neverMessaged(l, messagedIds);
}

/** WORDPRESS RISK view (2026-12-08): same list as Ready to message, but WordPress risk (secureSites.wordPressRisk) instead of Security finding.
 *  A Security finding lead is never here (it is in Ready to message). Nothing is sent by this. */
export function isWordPressRiskReady(l: ReadyLeadFacts, campaignName: string | null | undefined, risk: StoredSiteRisk | null | undefined, messagedIds?: ReadonlySet<string> | null): boolean {
  return isReadyCampaign(campaignName) && isPlausibleUkMobile(l.phone ?? null) && !!wordPressRisk(risk) && neverMessaged(l, messagedIds);
}
/** The security finding in plain words, most serious first, for the one-line row. Only real security findings (never SEO / speed notes). */
export function readySecurityText(risk: StoredSiteRisk | null | undefined): string {
  const sec = splitFindings(risk).security;
  if (!sec.length) return '';
  const labels = [...new Set(sec.map(findingLabel))];
  const lead = sec[0].text;
  return labels.length > 1 ? `${lead} (+${labels.length - 1} more: ${labels.slice(1).join(', ').toLowerCase()})` : lead;
}
export { securityLabels };

/** "8 of 15 done" — how many of the ids have a risk newer than `since` (ISO), from rows of { lead_id, site_risk_at }. */
export function scanProgress(ids: readonly string[], rows: readonly { lead_id: string; site_risk_at: string | null }[], since: string): { done: number; total: number } {
  const want = new Set(ids);
  const t0 = Date.parse(since);
  const done = new Set(rows.filter((r) => want.has(r.lead_id) && r.site_risk_at && Date.parse(r.site_risk_at) >= t0).map((r) => r.lead_id));
  return { done: done.size, total: want.size };
}
