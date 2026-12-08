/* ════════════════════════════════════════════════════════════════════════════════════════════════
   COLD OUTREACH vs CONTINUATION — which templates may never go to a number we have messaged.

   🔴 WHY THIS EXISTS. The phone-history seatbelt in process-whatsapp-queue was written on
   2026-08-18 as `if (templateName === "initial_contact")`, when initial_contact was the only cold
   opener the queue could carry. On 2026-09-02 the audit-first flow started queueing
   `video_template` instead — and the guard, keyed to a NAME rather than to a PROPERTY, stopped
   applying to the traffic that had replaced it. Measured that afternoon: 16 hook sends, 12 of them
   to numbers already in conversation, 9 of those had already replied and 4 were marked
   not_interested. No guard was deleted; the sends simply walked around the one that mattered.

   ⛔ SO THE TEST IS A PROPERTY OF THE TEMPLATE, NOT A LIST OF THE ONES WE HAPPEN TO SEND TODAY.
   The next template will be added by someone who has never read this file, and it must be covered
   the moment it is registered rather than the day someone remembers this guard exists.

   ⛔ UNKNOWN AND BLANK ARE COLD. This is the absent-value law (CLAUDE.md §6) pointed the safe way:
   every other guard in this codebase lets absence pass, and this one must not, for the same reason
   suppression fails closed. If we cannot tell what a template is for, we do not know it is safe to
   send to someone we have already contacted. The cost of being wrong here is one message not sent,
   visible in the delivery status; the cost of being wrong the other way is messaging a business
   that told us no. A new FOLLOW-UP template therefore has to be named below before it can reach an
   existing conversation — it fails safe and it fails loudly.

   ⚠️ THIS IS NOT `TemplateGroup` AND MUST NOT BE MERGED WITH IT. whatsappTemplates.ts's `group`
   says so itself: "for optional visual labelling only, NOT for auto-hiding". It also disagrees with
   this question on a real case — `re_engage_49` is group 'opener' while being, by design, a message to
   a lead who already has a conversation. A labelling field is not a safety field.
   ════════════════════════════════════════════════════════════════════════════════════════════════ */

/** Templates whose whole purpose is to reach a conversation that already exists. Exempt from the
 *  phone-history guard, because applying it would make them unsendable to exactly the leads they
 *  are written for. Each entry is a deliberate decision, not a convenience. */
export const CONTINUATION_TEMPLATES: ReadonlySet<string> = new Set([
  // The reply chain: all four are answers to, or chases of, a live thread.
  "audit_reply",
  /* ⛔ audit_reply_warm IS THE WARM VERSION AND MUST BE NAMED HERE, which is exactly what this
     file's header demands of a new follow-up. It is defined by going to a lead who has ALREADY
     answered the opener — so leaving it unlisted would make it COLD by default (correct, safe
     default) and the phone-history seatbelt would refuse it for every single lead it is written
     for. It would be selectable, appear to send, and be dropped as phone_already_contacted. */
  "audit_reply_warm",
  "hook_followup",
  "contact_followup",
  "report_followup",
  /* ⛔ audit_followup IS A CONTINUATION, AND ITS NAME IS NOT WHY. It was listed as COLD for a few
     hours on the reasoning that it opens the pitch — the prospect has had no report yet. That reads
     the word "cold" as "has not seen a report", and in this file it means something else:
     MAY NOT REACH AN EXISTING CONVERSATION. That is the property the guard tests, and it is the
     2026-09-02 lesson — test the property, never the instance.
     By its own definition this message goes to a lead who REPLIED to initial_contact, so it only
     ever reaches a conversation that already exists. Left cold it was refused for every lead it was
     written for: the seatbelt's query is `.eq(phone).neq(status,'failed')` with NO direction
     filter, so the outbound opener AND the inbound reply both match it. Exactly the trap
     audit_reply_warm's note above describes.
     ⚠️ THE STATED COST, PAUL'S CALL 2026-09-15 AND THE SAME EXPOSURE re_engage_49 ALREADY CARRIES:
     a continuation is exempt from the phone-history seatbelt, so if audit_followup were ever
     QUEUED to a number with no history it would go out as a first touch. Nothing else catches that
     — process-whatsapp-queue's already-sent guard needs prior contact to trip, and a stranger has
     none. The containment is operational rather than structural: **it is sent from the Inbox, never
     the queue.** If that ever changes, this exposure is the thing to close first. */
  "audit_followup",
  /* audit_followup_call — the same note with a call offer instead of a report link, 2026-09-16.
     Same classification for the same reason: it is written for a lead who has already answered, so
     COLD would refuse it for every lead it exists for.
     ⛔ AND ITS CLASSIFICATION IS NOW LOAD-BEARING TWICE. Since 2026-09-16 rivalHookDecision reads
     this set: a rival-naming CONTINUATION that cannot fill three names holds, where a cold one
     falls back to video_template. Listing it here is therefore what stops a cold opener being
     substituted into a live thread — not only what lets it send at all.
     ⚠️ Same accepted exposure as its sibling: exempt from the phone-history seatbelt, so queueing
     it to a number with no history would send a first touch. It is never queued — it carries no
     audit_url, so the drip cannot select it, and the Inbox is the only door. */
  "audit_followup_call",
  /* audit_followup_fault — audit_followup_call PLUS a named site fault and the report link, 2026-09-17.
     Same classification for the same reason: written for a lead who has already answered, so COLD
     would refuse it for every lead it exists for. And, like audit_followup_call, its classification
     is load-bearing in rivalHookDecision: a rival-naming CONTINUATION short of three names HOLDS
     rather than falling back to the cold video_template.
     ⚠️ Same accepted exposure as audit_followup: it DOES carry audit_url, so the drip could select a
     lead queued with it — but it is never queued (Inbox only, the picker gates it on a site fault),
     and if it ever were, the phone-history seatbelt is bypassed for continuations. Inbox is the door. */
  "audit_followup_fault",
  /* ai_site_findings_v2 — audit_followup_fault's successor, 2026-09-22. Same classification for the
     same reason, and the reason is the one this file keeps having to restate: "cold" here does NOT
     mean "has not seen a report", it means MAY NOT REACH AN EXISTING CONVERSATION. This message is
     written for a lead who has already answered, so left unlisted it would be COLD by default and
     the phone-history seatbelt would refuse it for every single lead it exists for — selectable,
     apparently sending, silently dropped as phone_already_contacted. The audit_reply_warm trap.
     ⛔ AND THE CLASSIFICATION IS LOAD-BEARING A SECOND TIME, exactly as its sibling's is:
     rivalHookDecision reads this set, so a rival-naming CONTINUATION that cannot fill three names
     HOLDS rather than falling back to the cold video_template. Listing it here is what stops a cold
     opener being substituted into a live thread.
     ⚠️ Same accepted exposure as audit_followup_fault: it carries audit_url, so the drip could in
     principle select a lead queued with it, and continuations bypass the phone-history seatbelt. It
     is never queued — Inbox only, and the picker gates it on findings. Inbox is the door. */
  "ai_site_findings_v2",
  /* explain_offer — the full pitch, Inbox only, 2026-09-15. Same reasoning as audit_followup above:
     it is sent into a conversation that already exists, so COLD would refuse it for every lead it
     is written for. ⚠️ It carries the same accepted exposure — exempt from the phone-history
     seatbelt, so queueing it to a number with no history would send a first touch. It is never
     queued: process-whatsapp-queue cannot select it anyway (no audit_url, and the already-sent
     guard is template-blind), and the Inbox is the only door. */
  "explain_offer",
  /* explain_offer_v2 — the same pitch with the proof paragraph, 2026-09-16. Same classification, same
     reasoning, same accepted exposure: Inbox only, never queued. */
  "explain_offer_v2",
  // Post-engagement: the lead has asked for something or paid for it.
  "onboarding_followup",
  "questionnaire_followup",
  "payment_recieved", // Meta's registered spelling — do not "correct" it
  /* ⚠️ re_engage_49 is the one that looks wrong and is right. It exists to restart a conversation
     that went quiet, so a guard reading "never message a number with history" would block the one
     template written for people who have history. Same reasoning as its needsAudit note in
     whatsappTemplates.ts. */
  "re_engage_49",
  /* The two link templates (2026-10-07, whatsappLinkTemplates.ts): the sign-up link goes to someone a salesperson
     has just closed (usually on the phone — a logged contact, which the cold guard would refuse), the onboarding
     link to a PAYING client. Neither is a first approach; both are one per lead unless deliberately resent. */
  "findable_signup_link",
  "findable_onboarding",
  /* welcome_pack_ready (2026-10-29, welcomePackWhatsApp.ts): a PAYING client's welcome pack, sent only by Paul's button. */
  "welcome_pack_ready",
  /* The admin dashboard's six (2026-10-26, dashboardTemplates.ts): each goes to someone who filled in the questionnaire,
     is a paying client, or is already in the conversation — never a first approach. */
  "questionnaire_domain_help",
  "questionnaire_payment_help",
  "needs_from_you",
  /* security_finding_reengage (2026-12-08): re-engages a lead we already messaged, with their website problem. Admin Inbox picker only. */
  "security_finding_reengage",
  "agency_access",
  "agreement_next_steps",
  "nudge_24h",
  /* pick_up_conversation (2026-10-26): to a lead whose message is the latest — always an existing conversation. */
  "pick_up_conversation",
  /* initial_question (Paul, 2026-11-15: "initial_question is a follow-up, not an opener"). It goes to a number we have
     ALREADY messaged on WhatsApp. ⛔ Unlike the accepted exposure of audit_followup / re_engage_49, this one is closed
     structurally: NEEDS_PRIOR_WHATSAPP below refuses it at both senders when the number has no WhatsApp history. */
  "initial_question",
  /* webdev_report (Paul, 2026-11-15: "same setup as initial_question" — a follow-up, never a cold first message). Closed the
     same way: NEEDS_PRIOR_WHATSAPP refuses it at both senders for a number with no WhatsApp history. */
  "webdev_report",
  /* webdev_hook (Paul, 2026-11-15: "set up exactly like webdev_report") — a follow-up only, closed by NEEDS_PRIOR_WHATSAPP. */
  "webdev_hook",
  /* webdev_example (Paul, 2026-11-15) — the same pitch with the sample report link; a follow-up only, like webdev_report. */
  "webdev_example",
  /* polite_hook + polite_hook2 (Paul, 2026-11-16) — short follow-ups set up exactly like webdev_hook; closed by NEEDS_PRIOR_WHATSAPP. */
  "polite_hook",
  "polite_hook2",
  /* polite_hook3 (Paul, 2026-11-23) — the same follow-up with the lead's tracked link in the free-text version. */
  "polite_hook3",
  /* video_how_it_works (Paul, 2026-12-03, src/lib/videoHowItWorks.ts) — "Hi, Paul again": a follow-up only, paced like a cold send. */
  "video_how_it_works",
  /* gone_cold (Paul, 2026-11-21) — "did you get my last message?" to a lead who has not replied; manual only (src/lib/goneCold.ts). */
  "gone_cold",
  /* The research templates (Paul, 2026-11-25, src/lib/researchTemplates.ts) — follow-ups only, never a first touch. */
  "webdev_which_town",
  "webdev_town_ready",
  "ai_check_question",
  "ai_answer_named",
  "ai_answer_not_named",
]);

/** Continuations that must NEVER be a first touch: refused (both senders) for a number with no WhatsApp message yet
 *  (sent or received, failed sends not counted). Paul, 2026-11-15. */
export const NEEDS_PRIOR_WHATSAPP: ReadonlySet<string> = new Set(["initial_question", "webdev_report", "webdev_hook", "webdev_example", "polite_hook", "polite_hook2", "polite_hook3", "gone_cold", "video_how_it_works",
  "webdev_which_town", "webdev_town_ready", "ai_check_question", "ai_answer_named", "ai_answer_not_named"]);
export const NEEDS_PRIOR_WHATSAPP_REASON = "This template is a follow-up: it only goes to a number we have already messaged on WhatsApp. Nothing was sent. Send an opener first.";

/** Cold-opener rules apply only while the prospect has never written to us (Paul, 2026-11-15, the Eon Graphics bug:
 *  "May not send: phone_already_contacted" on a lead who had replied). Once they have replied — the 24-hour window open
 *  or not — every template is a message into a live conversation, so the cold rules (phone history, UK-only, already
 *  texted, logged contact, the cold cap/gap) do not block it. Opt-outs, the mobile check, Meta's approval and the
 *  repeat-pitch confirm still apply. */
export function coldRulesApply(templateName: string | null | undefined, prospectHasReplied: boolean): boolean {
  return isColdOutreachTemplate(templateName) && !prospectHasReplied;
}

/** True when this template is a COLD approach — a first contact that must never land on a number
 *  we have already messaged, whatever lead row it arrives on. Unknown and blank are cold. */
export function isColdOutreachTemplate(name: string | null | undefined): boolean {
  const n = String(name ?? "").trim();
  return !CONTINUATION_TEMPLATES.has(n);
}
