/* ══ THE ONE LIFT OF PROSPECT-ONLY: LEADFINDEROS-STYLE CAMPAIGNS, REPLIES ONLY (Paul, 2026-11-30) ═══════════════════════════════
   Australia is prospect-only (src/lib/prospectOnly.ts): no price, no sign-up, no checkout. The Web devs / agencies campaign
   (campaigns.report_style 'leadfinderos', the only such campaign on 30 Nov) sells LeadFinderOS (leadfinderos.com, free 7 days),
   not Findable. Its REPLIES to an Australian web dev may carry the leadfinderos.com link and say "sign up" / "join" / "free
   trial". Nothing else is lifted, for any campaign:
     · no Findable price, £ or $ amount, the guarantee, money back, a refund, a checkout or a findable.live link;
     · no Findable sign-up / set-up / onboarding link (Quick Close, findable-checkout, link templates: prospectOnlyLead, unchanged);
     · the report stays priceless (render-audit-report, unchanged).
   Every other campaign keeps the full prospect-only rule.
   Pure, no imports: edge-reachable (bulkDraftRule.ts, ai-reply-drafts). Kept out of prospectOnly.ts so the many functions that
   read that file are untouched. */

/** A campaign whose replies may carry the LeadFinderOS link to an Australian lead. Absent / unreadable = no lift. */
export function prospectOnlyLiftedFor(campaign: { report_style?: string | null } | null | undefined): boolean {
  return campaign?.report_style === 'leadfinderos';
}

/** The words a reply to an Australian lead may never say, even in a lifted campaign: a price, the guarantee or a Findable link. */
export const AU_ALWAYS_REFUSED_WORDS = /(£|\$\s?\d|\bprice|\bpricing|\bcost|\bguarantee|money.?back|refund|pay\s+a\s+penny|everything\s+you'?ve\s+paid|checkout|findable\.live|\/start\b)/i;
