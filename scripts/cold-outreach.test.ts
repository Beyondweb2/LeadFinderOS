/* ============================================================
   WHICH TEMPLATES MAY NEVER GO TO A NUMBER WE HAVE MESSAGED

   ⛔ THE BUG THIS PINS (2026-09-02): the phone-history seatbelt read
   `templateName === "initial_contact"`. The audit-first flow began queueing
   `video_template`, and the guard — keyed to a name, not a property — stopped applying.
   12 of 16 hook sends went to numbers already in conversation; 4 were marked not_interested.

   ⛔ AND THE DEFAULT MUST BE COLD. Written as a list of cold templates, the NEXT template added
   would default to exempt and repeat this incident exactly. The unknown/blank cases below are the
   whole point of the file.
   ============================================================ */
import { isColdOutreachTemplate, CONTINUATION_TEMPLATES } from "../src/lib/coldOutreach.ts";

let f = 0;
const ok = (c: boolean, l: string) => { if (!c) f++; console.log(`${c ? "PASS" : "FAIL"} ${l}`); };

console.log("── THE TWO TEMPLATES THIS INCIDENT WAS ABOUT ──");
ok(isColdOutreachTemplate("initial_contact"), "initial_contact is cold (the original guard)");
ok(isColdOutreachTemplate("video_template"), "video_template is cold — THE FIX");

console.log("\n── EVERY OTHER COLD OPENER THE QUEUE CAN CARRY ──");
for (const t of ["book_call", "booking_page_intro", "no_website_barbers", "barber_poor_website",
                 "booking_switch_barbers", "barber_fresha_booksy"]) {
  ok(isColdOutreachTemplate(t), `${t} is cold`);
}

console.log("\n── CONTINUATIONS ARE EXEMPT, OR THEY BECOME UNSENDABLE ──");
for (const t of ["audit_reply", "hook_followup", "contact_followup", "report_followup",
                 "onboarding_followup", "questionnaire_followup", "payment_recieved"]) {
  ok(!isColdOutreachTemplate(t), `${t} is a continuation`);
}
ok(!isColdOutreachTemplate("re_engage_49"),
   "re_engage_49 is a continuation — it EXISTS for leads with history, so guarding it would block its only audience");

console.log("\n── ABSENCE IS COLD (the safe direction, and the reason this file exists) ──");
ok(isColdOutreachTemplate(null), "null is cold");
ok(isColdOutreachTemplate(undefined), "undefined is cold");
ok(isColdOutreachTemplate(""), "empty string is cold");
ok(isColdOutreachTemplate("   "), "whitespace is cold");
ok(isColdOutreachTemplate("a_template_nobody_has_written_yet"), "an UNKNOWN template is cold, not exempt");
ok(isColdOutreachTemplate("AUDIT_REPLY"), "wrong case does NOT get an exemption — Meta names are exact");
ok(!isColdOutreachTemplate(" audit_reply"), "a leading space trims to a real continuation (the name is trimmed, never fuzzy-matched)");
ok(!isColdOutreachTemplate("audit_reply "), "trailing space trims to a real continuation");

console.log("\n── SUBSTRING TRAPS (CLAUDE.md §4: 'bing' matches plumbing) ──");
ok(isColdOutreachTemplate("audit_reply_v2"), "audit_reply_v2 is NOT audit_reply — no prefix matching");
ok(isColdOutreachTemplate("re_engage_cold"), "re_engage_cold is NOT re_engage_49");
ok(isColdOutreachTemplate("pre_engage"), "pre_engage does not match re_engage_49 as a substring");

console.log("\n── THE SET ITSELF ──");
/* ⛔ THE EXACT SET, NOT ITS SIZE. This was `size === 8`, a tripwire meant to force a deliberate
   decision whenever a template joins the exempt list — and it worked: adding audit_reply_warm on
   2026-09-08 broke it. But nothing runs these scripts, so it sat red for a day and the only thing
   it said was "8 (got 9)", which tells you a number changed, not WHICH template was exempted from
   the guard that stops us cold-messaging someone we have already contacted.
   Listing the members keeps the tripwire AND names the change. Adding a template here is still a
   two-place edit, on purpose: the point is that exempting one is a decision, not a convenience. */
const EXPECTED_CONTINUATIONS = [
  "audit_reply",
  "audit_reply_warm",
  "hook_followup",
  "contact_followup",
  "report_followup",
  "onboarding_followup",
  "questionnaire_followup",
  "payment_recieved", // Meta's registered spelling — do not "correct" it
  "re_engage_49",
  /* welcome_pack_ready — added 2026-10-29, Paul's call: a PAYING client's welcome pack, sent only from Paul's button
     on the client hub. Never a first approach. */
  "welcome_pack_ready",
  /* audit_followup — added 2026-09-15, Paul's call, and the tripwire did its job: it went red on
     the classification change and named the template rather than a number.
     THE DECISION IT IS RECORDING: this is the second step of the two-step flow, sent to a lead who
     REPLIED to initial_contact. It only ever reaches a conversation that already exists, so cold
     would refuse it for every lead it is written for (the seatbelt matches the inbound reply as
     well as the outbound opener — no direction filter).
     ⚠️ THE COST, ACCEPTED AND THE SAME ONE re_engage_49 CARRIES: exempt means that if it were ever
     QUEUED to a number with NO history it would go out as a first touch. It is sent from the Inbox,
     never the queue — the containment is operational, not structural. */
  "audit_followup",
  /* audit_followup_call — added 2026-09-16, the same note with a call offer instead of a report
     link. Same classification for the same reason: it is written for a lead who has already
     answered, so cold would refuse it for its whole audience. Same accepted cost.
     ⛔ AND ITS CLASSIFICATION DOES A SECOND JOB NOW. rivalHookDecision reads this set: a
     rival-naming CONTINUATION that cannot fill three names HOLDS, where a cold one falls back to
     video_template. So listing it here is also what stops a cold opener being substituted into a
     live thread — see scripts/article-trade-and-hold.test.ts. */
  "audit_followup_call",
  /* audit_followup_fault — added 2026-09-17, audit_followup_call PLUS a named site fault and the
     report link. Same classification for the same reason: written for a lead who has already
     answered, so cold would refuse it for its whole audience. Its classification also does the
     rivalHookDecision HOLD job (a rival-naming continuation short of three names holds rather than
     falling back to the cold video_template).
     ⚠️ Same accepted cost, and slightly more exposed than audit_followup_call because it DOES carry
     audit_url: the drip could select a lead queued with it. It is never queued — Inbox only, gated
     on a site fault — but if that ever changes this is the exposure to close. */
  "audit_followup_fault",
  /* ai_site_findings_v2 — added 2026-09-22, audit_followup_fault's successor with 2-3 plain-English
     findings in {{6}} instead of one report sentence. ⛔ THE ANSWER TO THIS TEST'S OWN QUESTION —
     "can it now be sent to a number we have already messaged: is that right?" — IS YES, DELIBERATELY:
     it is written for a lead who has already answered, so left cold the phone-history seatbelt would
     refuse it for its entire audience, exactly as it would have for audit_followup_fault. Its
     classification also does the rivalHookDecision HOLD job (a rival-naming continuation short of
     three names holds rather than falling back to the cold video_template).
     ⚠️ Same accepted cost and the same audit_url exposure as audit_followup_fault directly above:
     the drip could in principle select a lead queued with it. It is never queued — Inbox only, gated
     on findings AND on Meta approval — but if that ever changes this is the exposure to close. */
  "ai_site_findings_v2",
  /* explain_offer — added 2026-09-15 with audit_followup's reasoning: Inbox-only, sent into a live
     conversation, so cold would refuse it for its whole audience. Same accepted cost. */
  "explain_offer",
  /* explain_offer_v2 — 2026-09-16, the same pitch with the proof paragraph. Same decision. */
  "explain_offer_v2",
  /* findable_signup_link / findable_onboarding — added 2026-10-07 (Paul's brief). THE ANSWER IS YES, DELIBERATELY:
     the sign-up link goes to someone a salesperson has just closed — usually on the phone, a LOGGED contact the
     cold guard (opener_contact_block) would refuse — and the onboarding link to a PAYING client, who always has
     history. Left cold, both would be refused for their entire audience. ⚠️ The accepted exposure is small and
     fenced: neither is ever queued (the queue mirror lists them only for parity), both are sent only from Quick
     Close / Paid Clients through send-whatsapp-message, both need a usable server-resolved link, and both are
     one per lead unless deliberately resent. */
  "findable_signup_link",
  "findable_onboarding",
  /* The admin dashboard's six — added 2026-10-26 (Paul). YES, DELIBERATELY: each goes to someone who filled in the
     questionnaire, a paying client, or someone already in the conversation; never a first approach. Admin only. */
  "questionnaire_domain_help",
  "questionnaire_payment_help",
  "needs_from_you",
  "security_finding_reengage",
  "agency_access",
  "agreement_next_steps",
  "nudge_24h",
  "pick_up_conversation",
  /* Paul, 2026-11-15: "initial_question is a follow-up, not an opener" — never a first touch (NEEDS_PRIOR_WHATSAPP). */
  "initial_question",
  /* Paul, 2026-11-15: webdev_report, "same setup as initial_question" — a follow-up, never a first touch (NEEDS_PRIOR_WHATSAPP). */
  "webdev_report",
  /* Paul, 2026-11-15: webdev_hook, set up exactly like webdev_report. */
  "webdev_hook",
  /* Paul, 2026-11-15: webdev_example, set up exactly like webdev_report. */
  "webdev_example",
  /* Paul, 2026-11-16: polite_hook + polite_hook2, set up exactly like webdev_hook. */
  "polite_hook",
  "polite_hook2",
  /* Paul, 2026-11-23: polite_hook3, the same follow-up with a tracked link in its free-text version. */
  "polite_hook3",
  /* Paul, 2026-12-03: video_how_it_works, a paced follow-up (src/lib/videoHowItWorks.ts). */
  "video_how_it_works",
  /* Paul, 2026-11-21: gone_cold, manual only (src/lib/goneCold.ts). */
  "gone_cold",
  /* Paul, 2026-11-25: the research templates, follow-ups only (src/lib/researchTemplates.ts). */
  "webdev_which_town",
  "webdev_town_ready",
  "ai_check_question",
  "ai_answer_named",
  "ai_answer_not_named",
].sort();
const actual = [...CONTINUATION_TEMPLATES].sort();
const added = actual.filter((t) => !EXPECTED_CONTINUATIONS.includes(t));
const removed = EXPECTED_CONTINUATIONS.filter((t) => !actual.includes(t));
ok(
  added.length === 0 && removed.length === 0,
  added.length || removed.length
    ? `the exempt set changed — NEWLY EXEMPT: [${added.join(", ") || "none"}] NO LONGER EXEMPT: [${removed.join(", ") || "none"}]. `
      + `Anything newly exempt can now be sent to a number we have already messaged: is that right?`
    : `all ${actual.length} continuations are the expected ones`,
);
ok(!CONTINUATION_TEMPLATES.has("initial_contact"), "the opener is never in the exempt set");
ok(!CONTINUATION_TEMPLATES.has("video_template"), "the hook is never in the exempt set");

console.log(f === 0 ? "\nALL PASS" : `\n${f} FAILURES`);
if (f) process.exit(1);
