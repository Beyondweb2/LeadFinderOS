import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  resolveWhatsAppEnv,
  toWhatsAppNumber,
  sendViaGraph,
  errorColumns,
  textPayload,
  videoPayload,
  claimTemplatePayload,
  renderTemplateBody,
  WA_TEMPLATES,
  TEMPLATES_NEEDING_REAL_NAME,
  TEMPLATES_ALLOWING_NO_FIRST_NAME,
  firstNameFrom,
} from "../_shared/whatsapp-send.ts";
import { resolveAuditReplyVars } from "../_shared/audit-reply.ts";
import { goLink, initialWithLinkBody } from "../../../src/lib/initialWithLink.ts";
import { POLITE_HOOK3_TEMPLATE, politeHook3Body } from "../../../src/lib/webdevReport.ts";
import { goCodeFor, trackReportLink } from "../_shared/tracked-link.ts";
import type { SendErrorParts } from "../../../src/lib/sendErrorMeaning.ts";
import { buildsFromAudit } from "../../../src/lib/templateRouting.ts";
/* 🔴 THE SAME LEAF THE QUEUE READS, AND IT WAS USED HERE FOR A DAY WITHOUT BEING IMPORTED.
   `rivalHookDecision` and `templateNeedsRivals` were written into the audit branch on 2026-09-14 and
   the import line was never added — a plain ReferenceError that nothing local could see, because
   `npm run typecheck` does not cover supabase/functions and the parse gate never resolves names.
   It surfaced only once the branch became reachable AND the error path started reporting honestly.
   `scripts/check-edge-undefined.mjs` is the gate. */
import { rivalHookDecision, templateNeedsRivals } from "../../../src/lib/rivalHook.ts";
import { pitchEverSent } from "../_shared/auto-reply-rules.ts";
import { coldRulesApply, NEEDS_PRIOR_WHATSAPP, NEEDS_PRIOR_WHATSAPP_REASON } from "../../../src/lib/coldOutreach.ts";
import { DASHBOARD_PENDING_QUEUE_STATUSES, DASHBOARD_RESEND_WINDOW_MS, DASHBOARD_TEMPLATES, RECENTLY_SENT_REASON, cleanNeededItem, noDoubleSendTemplate, dashboardGreeting, dashboardTemplateTranscript, isDashboardTemplate, neededItemFromTranscript } from "../../../src/lib/dashboardTemplates.ts";
import { displayBusinessName } from "../../../src/lib/displayName.ts";
import { isUkColdDestination, NOT_A_UK_MOBILE } from "../../../src/lib/ukColdDestination.ts";
import { COUNTRY_OFF, MARKET_NAME, channelOn, mobileMarketOf } from "../../../src/lib/outreachMarkets.ts";
import { applyStrike, claimColdSlot, coldGateFor, loadColdFacts, whatsappStruckOut } from "../_shared/cold-whatsapp-gate.ts";
import { STRUCK_OUT_WORDS } from "../../../src/lib/whatsappOneStrike.ts";
import { COLD_SLOT_QUEUED_WORDS, coldGapMs } from "../../../src/lib/whatsappColdGuard.ts";
import { coldOpenerFor } from "../../../src/lib/openerVariant.ts";
import { phoneProblemWords } from "../../../src/lib/phoneCountry.ts";
import { NOT_A_MOBILE, NOT_A_MOBILE_REASON, templateDestinationRefusal } from "../../../src/lib/whatsAppDestination.ts";
import { loadCountrySettings } from "../_shared/country-settings.ts";
import { resolveOnboardingFollowupVars } from "../_shared/onboarding-followup.ts";
import { createTemplateSnapshot } from "../../../src/lib/whatsappTemplateSnapshot.ts";
import { canWorkLead, isClientLead, isInternalCall, refusalBody, resolveActor, type Actor } from "../_shared/access.ts";
/** The x-internal-job value for the server's hand test (test_send only, CRON_SECRET required). */
const HAND_TEST_JOB_HEADER = "wa-hand-test";
import { guardAction } from "../_shared/protection.ts";
import { checkOptedOut, checkSuppressed, checkWrongNumber } from "../_shared/suppression.ts";
import { GONE_COLD_APPROVED, GONE_COLD_STOP_STATUSES, GONE_COLD_TEMPLATE, goneColdRefusal } from "../../../src/lib/goneCold.ts";
import { OPT_OUT_REFUSAL_REASON, optOutBlocksTemplate } from "../../../src/lib/marketingConsent.ts";
import { STRONG_STATUSES, postgrestList } from "../../../src/lib/strongStatuses.ts";
import { QA_REFUSAL_REASON } from "../../../src/lib/qaSafety.ts";
import { qaSendHold } from "../_shared/qa-guard.ts";
import { videoCheck, videoClaim, videoRelease } from "../_shared/video-how-it-works.ts";
import { PACED_FOLLOWUPS, VIDEO_HOW_IT_WORKS, videoStatusNote } from "../../../src/lib/videoHowItWorks.ts";
import { templateAvailability } from "../_shared/template-status.ts";
import { queueGate, replyWindowForDest, replyWindowOpenNow, scheduledSendFor } from "../_shared/inbox-schedule.ts";
import { keepsSendHours } from "../../../src/lib/inboxSendWindow.ts";
import { bareTrade, normaliseTrade, withTradeArticle } from "../../../src/lib/templateVars.ts";
import { freeTextVersionOf, inWindowShape, QUEUED_WORDS_UNREADABLE_REASON, WOULD_BE_PAID_REASON, freeWindowOpen, type SendOrigin } from "../../../src/lib/inWindowFreeText.ts";
import { formatVisibilityScore, REPORT_OFFER_REFUSAL_WORDS, REPORT_OFFER_TEMPLATE, reportOfferRefusal, UK_WORDED_TEMPLATES, ukWordedTemplateRefusal } from "../../../src/lib/reportOfferTemplate.ts";
import { prospectOnlyTemplateRefusal } from "../../../src/lib/prospectOnly.ts";
import { senderMessageName } from "../_shared/sender-name.ts";
import { resolveOnboardingFormVars, resolveSignupLinkVars } from "../_shared/link-template-vars.ts";
import { resolveWelcomePackVars } from "../_shared/welcome-pack-vars.ts";
import { WELCOME_PACK_TEMPLATE_NAME } from "../../../src/lib/welcomePackWhatsApp.ts";
import { aiEngineWord, audienceRefusal, AI_CHECK_QUESTION, aiClaimRefusal, FINDABLE_ONLY_TEMPLATES, LFOS_ONLY_TEMPLATES, WAITING_META_REASON, windowOnlyTemplate } from "../../../src/lib/researchTemplates.ts";
import { LINK_TEMPLATE_NAMES, SIGNUP_LINK_TEMPLATE_NAME, TEMPLATE_UNAVAILABLE_CODES, templateSendFailureText, templateSendState } from "../../../src/lib/whatsappLinkTemplates.ts";

// send-whatsapp-message — the Inbox reply sender (Phase A).
//
// Per-operator. Reuses the SAME proven send mechanism as process-whatsapp-queue
// (env + test-mode gate + Graph POST, all from _shared/whatsapp-send.ts). It sends
// ONE message to ONE number: a free-form TEXT inside the 24h window, or a claim
// TEMPLATE outside it. TEST_MODE is respected identically — nothing hits Meta unless
// WHATSAPP_TEST_MODE === "off" and both secrets exist. Every attempt is logged to
// whatsapp_messages as an outbound row owned by the sending operator.
//
// ⛔ IT DOES NOT ENFORCE THE DAILY OUTREACH CAP — in-window replies are exempt by design; the cap
// (DAILY_CAP) lives in process-whatsapp-queue for the outreach campaign.
//    ⚠️ THIS LINE SAID "the 10/day outreach cap". The cap has been 40, then 60, then 100, and is 120
//    as of 2026-08-12 — the number here was stale by more than 10x. It is the SECOND time this exact
//    fault has been recorded in this codebase (process-whatsapp-queue's own header once said 40 while
//    the constant was 100, and Paul believed his cap was 40 because of it). Never write the number in
//    prose: name the constant, which cannot go stale.
// ⚠️ AND EXEMPT IS NOT THE SAME AS FREE. Every send here writes a whatsapp_sends row, and
// process-whatsapp-queue's `sentToday` counts EVERY row in that table — so replies SPEND the queue's
// daily allowance while being immune to it. On 2026-08-11, 37 of 85 sends came from this path.
// A busy reply day therefore throttles the outreach queue, not this function.

const CLAIM_ORIGIN = "https://yoursites.uk";
const WINDOW_MS = 24 * 60 * 60 * 1000;

/* ⛔ THE BUILD MARKER — THE ONLY THING ON THIS ENDPOINT THAT CAN PROVE WHICH BYTES ARE LIVE.
   Three faults in a row on one button were each diagnosed against `main` because there was no way
   to read the DEPLOYED version: the routing fix changed behaviour only, so a deploy timestamp
   eleven seconds from a file's mtime was the entire evidence base (CLAUDE.md §30c).
   ⛔ IT RIDES ON `corsHeaders`, SO IT IS ON THE **OPTIONS PREFLIGHT** — which needs no credential.
   That is the whole design: anyone can `curl -X OPTIONS` this function and read exactly which build
   is answering, with no operator session, no key, and nothing sent. It carries no secret.
   ⛔ `CAPABILITIES` IS NOT DECORATION AND MUST NOT BE HAND-WAVED. `scripts/dry-run-preview.test.ts`
   asserts "dry_run" is listed IF AND ONLY IF this file actually contains the dry-run return, so the
   marker cannot claim a feature these bytes do not have — a constant that can lie is worse than no
   constant. BUMP `BUILD_ID` in the same commit as any change worth proving live. */
const CAPABILITIES = ["dry_run", "build_phase_hold", "routing_leaf", "any_approved_opener", "link_templates", "uk_only_cold", "short_opener_meta_gate"] as const;
/* 2026-10-15b: initial_contact_short (Marketing, in review at Meta) - Meta's LIVE status is read first and a template that is
   not approved is refused with Meta's own word, nothing sent (same shape as the queue's META_STATUS_GATED). */
/* 2026-10-15a: cold WhatsApp is UK-only (src/lib/ukColdDestination.ts) - a cold template to a non-UK destination is refused. */
/* 2026-10-07a: findable_signup_link / findable_onboarding — server-resolved links, Meta's LIVE template status
   (_shared/template-status.ts), one send per lead unless resent on purpose. */
/* 2026-09-25a: ai_site_findings_v2 APPROVED — six body params (no report link) + the clean-site {{6}}.
   2026-09-23b: the first build refusing an initial opener other than the SELECTED one
   (whatsapp_outreach_state.initial_opener_template; the 50/50 opener split is gone).
   2026-09-23a: the first build carrying findings_shown on the message log and the server-side
   approval gate (templateAwaitingApproval) that refuses ai_site_findings_v2 while it is pending.
   ⚠️ The deploy of 2026-09-23 shipped both WITHOUT this bump, so for that window the preflight
   read 2026-09-22a over new bytes — exactly the lie this marker exists to prevent. Bumped in the
   follow-up so the live header proves what is running.
   (Before that, 2026-09-22a: the first build carrying initial_opener_v2 in WA_TEMPLATES.) */
/* 2026-09-27b: multi-user — role required, sales on assigned leads only, sent_by_user_id.
   2026-09-27c: NO SELECTED OPENER — either approved opener sends as chosen (opener_not_selected is
   gone; the capability reads any_approved_opener).
   2026-09-30b: an explicit opt-out refuses MARKETING templates here too (src/lib/marketingConsent.ts).
   2026-10-04a: QA safety — a QA fixture is simulated, a test-account lead is refused (src/lib/qaSafety.ts).
   2026-10-19a: EVERY template refuses a UK / MY / SG number that is not a mobile (src/lib/whatsAppDestination.ts).
   2026-10-21a: a sign-up-link or £-priced template is refused to an Australian number (src/lib/prospectOnly.ts).
   2026-10-21a: the Inbox send window — via:"inbox" outside the lead's hours is QUEUED, not sent (src/lib/inboxSendWindow.ts).
   2026-10-21c: both of the above (the send window + Australia prospect-only).
   2026-10-22a: Australia is a WhatsApp market (its own switch); its Inbox hours are read in the lead's zone (src/lib/auLeadZone.ts). */
/* 2026-10-26a: the admin dashboard's six templates (src/lib/dashboardTemplates.ts), admin only, template_vars.needed_item.
   2026-10-26b: a dashboard template to the same lead again within DASHBOARD_RESEND_WINDOW_MS, or while one is queued, is refused. */
/* 2026-10-29b: test_send also takes FREE TEXT (body.body, no template) — still only to WHATSAPP_TEST_NUMBER, still lead-free
   (the welcome pack's "Send a test to me", paid-client-hub). */
/* 2026-10-29c: welcome_pack_ready (a paying client's welcome pack, admin only, variables resolved here, Meta's live status
   first); test_send auto_window: free text inside the test number's 24 hours, else the template. */
/* 2026-10-31a: inside the 24-hour window an Inbox template send (and a queued one, judged when it runs) goes as FREE TEXT of
   the same wording, still recorded as that template (src/lib/inWindowFreeText.ts); as_free_text sends the composer's edit. */
/* 2026-10-31b: the four video templates go in-window as a normal VIDEO message (the header's video, the words as its caption);
   a queued needs_from_you whose words cannot be read back sends those words if the window is open, else refuses with a reason. */
/* 2026-11-02: a person's cold send asks the cold guard (src/lib/whatsappColdGuard.ts): one cap, one gap, the cool-down, the tripwire. */
/* 2026-11-15a: initial_question opener (no variables) - Meta's LIVE status is read first, like initial_contact_short. */
/* 2026-11-15c: webdev_report follow-up ({{1}} name, {{2}} the latest report link, link-only audit resolve; needs prior WhatsApp). */
/* 2026-11-15d: webdev_hook follow-up (no variables; needs prior WhatsApp; Meta live status first). */
/* 2026-11-15e: webdev_example follow-up (no variables, fixed sample report link; needs prior WhatsApp; Meta live status first). */
/* 2026-11-16a: in-window free text from EVERY door (lead popup, dashboard, Quick Close, welcome pack, bulk), judged with the landing
   margin (inWindowFreeText.ts freeWindowOpen); free_only:true refuses anything that would go as the paid template (would_be_paid). */
/* 2026-11-16b: polite_hook + polite_hook2 follow-ups (no variables; needs prior WhatsApp; Meta live status first). */
/* 2026-11-21a: gone_cold (no variables; manual only; only to a lead we messaged who has not replied, outside the window; opt-out and
   Do Not Contact block; sends only when Meta's LIVE status is APPROVED, UNKNOWN refuses too). */
/* 2026-11-25a: the research templates (src/lib/researchTemplates.ts): free text inside the 24 hours only until Meta approves; web-dev
   wording only for LeadFinderOS-style campaigns, local-business wording never; the ChatGPT wording only when the audit shows it. */
const BUILD_ID = "2026-12-03a-video-how-it-works";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret, x-internal-job",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  /* Exposed so a browser can read it too, not only curl. */
  "Access-Control-Expose-Headers": "x-swm-build, x-swm-caps",
  "x-swm-build": BUILD_ID,
  "x-swm-caps": CAPABILITIES.join(","),
};

/** A dashboard template's double-send guard: "recently_sent" when the same template went to this lead (any status but failed,
 *  NULL included) inside DASHBOARD_RESEND_WINDOW_MS or is still queued (other than the drain's own row); "recent_check_failed"
 *  when either read errors (a sending path fails closed); null = clear to send. */
async function recentDashboardSend(service: ReturnType<typeof createClient>, leadId: string, templateName: string, ownScheduledId: string | null): Promise<"recently_sent" | "recent_check_failed" | null> {
  const since = new Date(Date.now() - DASHBOARD_RESEND_WINDOW_MS).toISOString();
  const { data: sent, error: sErr } = await service.from("whatsapp_messages").select("id")
    .eq("lead_id", leadId).eq("direction", "outbound").eq("template_name", templateName)
    .or("status.is.null,status.neq.failed").gte("created_at", since).limit(1);
  if (sErr) return "recent_check_failed";
  if (Array.isArray(sent) && sent.length) return "recently_sent";
  let q = service.from("inbox_scheduled_sends").select("id")
    .eq("lead_id", leadId).eq("template_name", templateName).in("status", [...DASHBOARD_PENDING_QUEUE_STATUSES]);
  if (ownScheduledId) q = q.neq("id", ownScheduledId);
  const { data: queued, error: qErr } = await q.limit(1);
  if (qErr) return "recent_check_failed";
  return Array.isArray(queued) && queued.length ? "recently_sent" : null;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  /* 🔴 DECLARED OUT HERE, ABOVE THE `try`, AND THAT IS THE WHOLE POINT — IT WAS INSIDE IT FOR ONE
     DEPLOY AND BROKE THE CATCH ITSELF (2026-09-15). A `catch` clause is a SIBLING scope, not a child
     of the `try` block, so a `let` declared inside the try is not visible to the catch: every throw
     produced a ReferenceError *inside the error handler*, which escaped Deno.serve, and the runtime
     answered with its own 500 carrying NONE of our CORS headers. The browser could not read it, so
     supabase-js reported "Failed to send a request to the Edge Function" — a THIRD distinct symptom
     for what was still just "something threw".
     ⛔ NOTHING LOCAL COULD SEE IT: `npm run typecheck` does not cover supabase/functions (§3), the
     esbuild parse gate only parses and never resolves names, and Deno is not on this machine. The
     gate is `scripts/edge-catch-scope.test.ts`, which now asserts the outer catch of every edge
     entrypoint references only names declared above its `try`. */
  let phase: "build" | "send" = "build";

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";

    void anonKey;
    const service = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

    // --- Parse (first: the drain's door is named in the body) ---
    const body = await req.json().catch(() => ({}));
    /* ⛔ THE INBOX SEND WINDOW'S DRAIN (2026-10-21, _shared/inbox-schedule.ts). A CRON_SECRET call naming a CLAIMED
       inbox_scheduled_sends row sends that row AS the person who queued it (role re-read now). Everything the send is made of —
       number, lead, words, template — is taken from the ROW; the request carries nothing else. Every check below runs again. */
    const sched = await scheduledSendFor(req, service, body.scheduled_id, "whatsapp");
    if (sched && !sched.ok) return json({ ok: false, error: sched.error }, 403);
    if (sched) {
      const r = sched.row;
      if (r.kind !== "text" && r.kind !== "template") return json({ ok: false, error: "scheduled_wrong_kind" }, 400);
      body.phone = r.phone; body.lead_id = r.lead_id; body.country = null;
      /* A template row's stored words ride along too: if the 24-hour window is open when it runs, they go as free text. */
      body.body = r.body ?? "";
      body.template_name = r.kind === "template" ? r.template_name : null;
      body.allow_resend = r.allow_resend === true; body.link_variant = r.link_variant; body.mode = undefined; body.via = undefined;
      /* needs_from_you's {{2}} is read back from the row's stored line (the exact inverse of how it was written). */
      body.template_vars = r.kind === "template" && (r.template_name === "needs_from_you" || r.template_name === "security_finding_reengage") ? { needed_item: neededItemFromTranscript(r.body) } : undefined;
    }

    // --- Auth the operator: a signed-in team member with a role (admin or sales) ---
    /* ⛔ THE SERVER'S HAND TEST (2026-11-23, fix-wa-sends). A CRON_SECRET call with the hand-test job header may run test_send and
       NOTHING else: same fixed destination (the WHATSAPP_TEST_NUMBER secret, Paul's own phone), same payload builder. It exists so
       "is the number sending again?" can be proved from the server when no admin is signed in. A matching header without the
       secret, or with any other mode, is refused — never a fall-through. */
    const handTest = !sched && req.headers.get("x-internal-job") === HAND_TEST_JOB_HEADER;
    if (handTest && (!isInternalCall(req) || body.mode !== "test_send")) return json({ ok: false, error: "forbidden" }, 403);
    let actor: Actor;
    if (sched) actor = sched.actor;
    else if (handTest) actor = { id: "internal-hand-test", role: "admin" };
    else {
      const who = await resolveActor(req, service);
      if (!who.ok) return json(refusalBody(who), who.status);
      actor = who.actor;
    }
    const operatorId = actor.id;
    /* ⛔ THE SCREEN SAYS WHERE IT IS SENDING FROM. The Inbox (via:"inbox") and the Outreach WhatsApp popup (via:"lead_panel") — the
       SEND_WINDOW_SURFACES list, scripts/inbox-send-window.test.ts sweeps them — are queued below outside the lead's send hours. */
    const viaInbox = !sched && keepsSendHours(body.via);
    /* ⛔ IN-WINDOW FREE TEXT (2026-10-31, src/lib/inWindowFreeText.ts) — from EVERY door since 2026-11-16 (Paul: never pay for a
       template when it doesn't have to). The origin now only decides who may send typed words (the Inbox). */
    const sendOrigin: SendOrigin = sched ? "scheduled" : body.via === "inbox" ? "inbox" : "other";
    /* The bulk "send only the free ones": a send that would go as the paid template is refused, never sent (or queued). */
    const freeOnly = !sched && body.free_only === true;
    /* The composer's own words for a saved template (the Inbox filled it, the person may have edited it). */
    const typedFreeText = !sched && sendOrigin === "inbox" && body.as_free_text === true;
    const rawPhone: string = typeof body.phone === "string" ? body.phone : "";
    const leadId: string | null = typeof body.lead_id === "string" && body.lead_id ? body.lead_id : null;
    const text: string = typeof body.body === "string" ? body.body.trim() : "";
    /* ⚠️ `let`, and ONLY because a rival-naming template can fall back to video_template when the
       lead's audit cannot supply three competitor names (src/lib/rivalHook.ts). It is reassigned in
       exactly one place; everything downstream — the payload, the stored body, the message row —
       then describes what was ACTUALLY sent, which is the point. */
    /* ⛔ THE COLD OPENER IS initial_contact (2026-11-02, src/lib/openerVariant.ts). */
    let templateName: string | null = typeof body.template_name === "string" && body.template_name ? coldOpenerFor(body.template_name) : null;
    /* Non-empty only after a fallback, so the operator who pressed send is told what went instead. */
    let fellBackReason = "";
    // Set by the Inbox ONLY after the operator confirmed a repeat send. Strict === true so a
    // stray truthy value ("false", 1) can't wave the duplicate guard through.
    const allowResend: boolean = body.allow_resend === true;
    /* findable_signup_link only: 'setup' = the Full Setup link (the client's own questions → agreement → payment);
       anything else = the Agreement & Payment link. Positive match — an unknown value is the default, never a third link. */
    const signupLinkVariant: "agreement" | "setup" = body.link_variant === "setup" ? "setup" : "agreement";
    const country: string | null = typeof body.country === "string" ? body.country : null;
    /* Caller-supplied template values — read ONLY by the admin dashboard's templates (needs_from_you {{2}}), cleaned there. */
    const templateVars: Record<string, unknown> = body.template_vars && typeof body.template_vars === "object" ? body.template_vars as Record<string, unknown> : {};
    /* ══ mode 'dry_run' — PROVE A SEND WILL WORK WITHOUT SENDING ═════════════════════════════════
       Built 2026-09-15, after two live prospects were burned on `audit_followup` 500s (CLAUDE.md
       §30b). The reason a failure was only ever discovered in front of a prospect is that there was
       no way to ask this function what it WOULD do: every refusal and every throw needed a real
       attempt on a real lead to provoke.

       ⛔ IT IS THE SAME CODE PATH, NOT A SECOND ONE. Every guard, every resolver and the real
       `claimTemplatePayload` run exactly as they do for a send; the ONLY difference is that it
       returns the built payload immediately before the Graph POST instead of making it. A separate
       "preview" that rebuilt the payload its own way would be the one-rule-in-two-places failure
       this codebase has recorded seven times — and it would agree with the sender right up to the
       day it mattered.

       ⛔ SO A REFUSAL IS REPORTED, NEVER SKIPPED. pitch_already_sent, phone_already_contacted,
       audit_reply_unavailable, unsafe_template_var and the rest all return their normal 200 with
       ok:false — that IS the answer to "would this send". A dry run that waved the guards through
       to show a payload would be lying about the send it is previewing.

       ⚠️ IT WRITES NOTHING AND SENDS NOTHING: it returns before the Graph POST, before the
       whatsapp_messages insert, before the whatsapp_sends row and before the status move. Unlike
       `test_send` (which costs a real message on purpose, because only Meta can prove Meta accepts
       a template) this proves only OUR half — which is the half that has failed twice.
       ⚠️ AND IT IS THE DEPLOY MARKER. `mode:"dry_run"` exists only in this version, so a response
       carrying `mode:"dry_run"` is proof the live function is running these bytes — §4's rule that
       you assert on something only the target can produce. */
    const dryRun: boolean = body.mode === "dry_run";

    const to = toWhatsAppNumber(rawPhone, country);
    /* ⚠️ test_send is the one mode that does NOT need a phone in the request — it takes its
       destination from WHATSAPP_TEST_NUMBER (see below). Refusing here would make the safest
       form of the call impossible. Every other path still requires a readable number. */
    if (!to && body.mode !== "test_send") return json({ ok: false, error: "invalid_phone" }, 400);

    /* ══ mode 'test_send' — THE ONLY HONEST WAY TO PROVE A TEMPLATE ACTUALLY SENDS ═══════════════
       Built 2026-09-12 on the `instantly-push` mode:'auth_probe' precedent, and for the same
       reason that one exists: every other path through this function reads a lead, writes rows and
       mutates lead status, so "does video_template work" could previously only be answered by
       messaging a real prospect and seeing what happened.

       ⛔ WHAT IT DOES NOT TOUCH, and this list IS the feature:
         · no lead is read, and NO LEAD IS ADOPTED BY PHONE LOOKUP — this returns before the
           conversation lookup below, which would otherwise attach a bare number to whatever lead
           happens to own it;
         · no whatsapp_messages row, no whatsapp_sends row;
         · no lead status change (the live path sets report_sent on success — not here);
         · no queue, no pacing clock, no suppression state.
       It builds the payload with the REAL claimTemplatePayload and posts it with the REAL
       sendViaGraph, so what it proves is the thing we needed proven: our header component, our
       variable order, and Meta accepting both.

       ⛔ HARD-GATED TO ONE NUMBER, AND IT FAILS CLOSED. The destination IS WHATSAPP_TEST_NUMBER —
       read from the secret, never taken from the request (see the note at `dest`). With that secret
       UNSET the mode refuses outright rather than falling back to "any number the caller typed":
       the failure this guards is a mistyped digit reaching a stranger, and an admin typo is exactly
       as damaging as a hostile call. Absence is never permission.
       ⚠️ ADMIN ONLY, using the same user_roles check every other admin mode here uses.
       ⚠️ It sends a REAL message and costs a real template send. It is a diagnostic, not a preview:
       there is no dry-run, because a dry-run would prove nothing about Meta. */
    if (body.mode === "test_send") {
      if (actor.role !== "admin") return json({ ok: false, error: "admin_only" }, 403);

      /* ⛔ THE DESTINATION IS THE SECRET, NOT THE REQUEST (2026-09-12). It first REQUIRED the caller
         to supply a matching phone, which turned out to be unusable for the one job this mode has:
         `supabase secrets list` returns SHA-256 DIGESTS, so nobody operating the function can read
         the number back to retype it — and retyping it was the only way to get a digit wrong.
         Taking the destination straight from WHATSAPP_TEST_NUMBER removes the typo surface
         entirely: there is no longer any input through which this mode can address anyone else.
         ⚠️ A supplied phone is kept as an OPTIONAL CONFIRMATION and must still match — a caller who
         names a number is told when it is the wrong one rather than having it quietly ignored. */
      const dest = toWhatsAppNumber(Deno.env.get("WHATSAPP_TEST_NUMBER") ?? "", "UK");
      if (!dest) return json({ ok: false, error: "test_number_not_configured" }, 400);
      if (to && to !== dest) return json({ ok: false, error: "phone_not_the_test_number" }, 403);

      /* FREE TEXT (2026-10-29b): the same destination, the same lead-free rules, the real textPayload. Meta delivers it
         only while the test number's own 24-hour window is open, and its refusal comes back verbatim. */
      /* AUTO (2026-10-29c, the welcome pack's "Send a test to me"): free text while the TEST NUMBER's own 24-hour window is
         open (any inbound from it inside WINDOW_MS), else the named template. The number never leaves this function. */
      let useText = !templateName && !!text;
      if (body.auto_window === true && templateName && text) {
        const { data: tIn } = await service.from("whatsapp_messages").select("created_at").eq("phone", dest).eq("direction", "inbound")
          .gte("created_at", new Date(Date.now() - WINDOW_MS).toISOString()).limit(1);
        useText = !!(tIn && tIn.length);
      }
      if (useText) {
        const envT = resolveWhatsAppEnv();
        if (!envT.live) return json({ ok: false, error: "not_live", detail: "WHATSAPP_TEST_MODE is on, or the WhatsApp secrets are missing — nothing was sent." }, 400);
        const rt = await sendViaGraph(envT.accessToken, envT.phoneNumberId, dest, textPayload(text));
        console.log(`[send-whatsapp-message] test_send text -> ${dest}: ${rt.ok ? "ok " + rt.messageId : "FAILED " + rt.error}`);
        return json({ ok: rt.ok, mode: "test_send", template: null, to: dest, messageId: rt.messageId, failCode: rt.failCode ?? null, error: rt.error, errorParts: rt.errorParts ?? null });
      }
      if (!templateName) return json({ ok: false, error: "empty_message" }, 400);
      const entry = WA_TEMPLATES[templateName];
      if (!entry) return json({ ok: false, error: "unknown_template", detail: templateName }, 400);

      /* Literal values, straight from the caller. This mode deliberately resolves NOTHING from the
         database — supplying the variables by hand is what keeps it lead-free, and it also lets a
         specific trade/town be driven through the normaliser on purpose. */
      const v = (body.vars ?? {}) as Record<string, string>;
      /* welcome_pack_ready: Meta's live status first (a test of an unapproved template is refused with Meta's word), and the
         language Meta registered (the registry's is the fallback) — the same as the live send. */
      let testLang = entry.lang;
      if (templateName === VIDEO_HOW_IT_WORKS) {
        const av = await templateAvailability(service, templateName);
        const note = videoStatusNote(av.status);
        if (!note.approved) return json({ ok: false, mode: "test_send", error: "template_not_approved", status: av.status, detail: `${note.label}. Nothing was sent.` }, 200);
        if (av.language) testLang = av.language;
      }
      if (templateName === WELCOME_PACK_TEMPLATE_NAME) {
        const av = await templateAvailability(service, templateName);
        if (["PENDING", "IN_APPEAL", "REJECTED", "PAUSED", "DISABLED", "LIMIT_EXCEEDED", "NOT_FOUND"].includes(av.status)) {
          return json({ ok: false, mode: "test_send", error: "template_not_approved", status: av.status, detail: `Meta says the ${templateName} template is ${av.status.toLowerCase().replace("_", " ")} — nothing was sent.` }, 200);
        }
        if (av.language) testLang = av.language;
      }
      let payload: Record<string, unknown>;
      try {
        payload = claimTemplatePayload(templateName, testLang, v.name ?? "", v.url ?? "", {
          trade: v.trade, town: v.town, auditUrl: v.audit_url,
          competitors: v.competitors, onboardingUrl: v.onboarding_url, contactName: v.contact_first_name,
          greetingName: v.greeting_name, welcomePackUrl: v.welcome_pack_url,
        }) as Record<string, unknown>;
      } catch (e) {
        /* The trade/town guards throw here exactly as they do on the live path, so a test send is
           refused for the same reasons a real one would be — which is part of what it proves. */
        return json({ ok: false, error: "payload_refused", detail: (e as Error).message }, 400);
      }

      const env = resolveWhatsAppEnv();
      if (!env.live) {
        return json({ ok: false, error: "not_live", detail: "WHATSAPP_TEST_MODE is on, or the WhatsApp secrets are missing — nothing was sent." }, 400);
      }
      const r = await sendViaGraph(env.accessToken, env.phoneNumberId, dest, payload);
      console.log(`[send-whatsapp-message] test_send ${templateName} -> ${dest}: ${r.ok ? "ok " + r.messageId : "FAILED " + r.error}`);
      /* The server's hand test leaves ONE whatsapp_messages row (test_mode, no lead) so the webhook can write Meta's delivered /
         failed onto it — that status is the proof. Not whatsapp_sends: the queue's day count and failure breaker read that table. */
      if (handTest && r.ok && r.messageId) {
        const { error: logErr } = await service.from("whatsapp_messages").insert({
          direction: "outbound", phone: dest, message_type: "template", template_name: templateName,
          wa_message_id: r.messageId, status: "sent", test_mode: true, body: `[hand test] ${templateName}`,
        });
        if (logErr) console.error(`[send-whatsapp-message] hand test row not written: ${logErr.message}`);
      }
      return json({
        ok: r.ok, mode: "test_send", template: templateName, to: dest,
        messageId: r.messageId, failCode: r.failCode ?? null, error: r.error, errorParts: r.errorParts ?? null,
        /* Echoed so the payload that was actually posted is inspectable without a redeploy. */
        payload,
      });
    }

    if (!text && !templateName) return json({ ok: false, error: "empty_message" }, 400);

    /* ⛔ WHOSE BOOK, AND WHO PRESSED SEND (2026-09-27, multi-user). Every conversation lives in the
       book (whatsapp_messages.user_id = the data account), so the queue's opener, the reply and a
       salesperson's follow-up are ONE thread. admin: the book is their own id — every lookup below is
       byte-identical to before. sales: must name a lead, it must be assigned to them, not a client,
       and its phone must be the number being messaged; the book is then that lead's owner. The
       person is recorded in sent_by_user_id. */
    let bookUserId = operatorId;
    if (actor.role !== "admin") {
      if (!leadId) return json({ ok: false, error: "lead_required", detail: "Open the lead to message it." }, 400);
      const { data: salesLead, error: salesLeadErr } = await service.from("outreach_leads")
        .select("id, user_id, assigned_to_user_id, phone, country, amount_paid, status")
        .eq("id", leadId).maybeSingle();
      if (salesLeadErr) return json({ ok: false, error: "lead_lookup_failed" }, 503);
      const sl = salesLead as { id: string; user_id: string; assigned_to_user_id: string | null; phone: string; country: string | null; amount_paid: unknown; status: unknown } | null;
      if (!sl || !canWorkLead(actor, sl) || isClientLead(sl) || toWhatsAppNumber(sl.phone, sl.country) !== to) {
        return json({ ok: false, error: "forbidden" }, 403);
      }
      bookUserId = sl.user_id;
    }

    // --- Ownership check: the operator must own this conversation ---
    // Either they already have a message thread with this number, OR they own a lead
    // whose number normalises to it (new conversation started from a lead).
    let ownsConversation = false;
    let resolvedLeadId = leadId;
    let businessName = "";
    /* The lead's own town, for displayNameFor's IDENTIFY style — it drops a trailing town from
       the greeting name. `initial_contact` is the only identify template and it is sent from the
       plain branch below, which declares no town VARIABLE; this is the name rule's evidence, not
       a Meta parameter. Empty when the caller has no lead, and the strip then does not run. */
    let leadTown = "";

    const { data: existing } = await service
      .from("whatsapp_messages")
      .select("id, lead_id")
      .eq("user_id", bookUserId)
      .eq("phone", to)
      .limit(1);
    if (existing && existing.length && actor.role === "admin") {
      ownsConversation = true;
      if (!resolvedLeadId) resolvedLeadId = (existing[0] as { lead_id: string | null }).lead_id;
    }

    /* is_archived comes back so an archived lead can be refused below. Archiving means "stop
       contacting this business"; the Inbox no longer lists archived leads, so the UI route is
       already closed, but this function is callable directly and was the last path that would
       still send to one. */
    let leadArchived = false;
    if (resolvedLeadId) {
      const { data: lead } = await service
        .from("outreach_leads")
        .select("id, user_id, business_name, phone, country, is_archived, derived_town, search_location")
        .eq("id", resolvedLeadId)
        .maybeSingle();
      const l = lead as { user_id: string; business_name: string; phone: string; country: string | null; is_archived: boolean | null; derived_town: string | null; search_location: string | null } | null;
      if (l && l.user_id === bookUserId && toWhatsAppNumber(l.phone, l.country) === to) {
        ownsConversation = true;
        businessName = l.business_name ?? "";
        leadTown = (l.derived_town ?? l.search_location ?? "").trim();
        leadArchived = l.is_archived === true;
      }
    }
    if (!ownsConversation) return json({ ok: false, error: "forbidden" }, 403);
    /* Checked AFTER ownership so an outsider probing lead ids still gets 403 rather than learning
       which ids exist and are archived. 409, not 403: the caller is allowed here, the lead's state
       is what refuses. */
    if (leadArchived) return json({ ok: false, error: "lead_archived" }, 409);
    /* ⛔ WRONG NUMBER: NO TEMPLATE GOES TO IT (2026-09-29, Paul). The canonical state is the number's
       contact_suppressions row (_shared/suppression.ts) — the same row every automated sender already
       refuses on. Checked before the payload and the dry-run return, so Preview and the Inbox's bulk
       pre-check report it and skip the lead. A free-text reply inside an open conversation (they wrote
       to us) is not outreach and is not refused. The admin clears the mark on the lead. */
    if (templateName && await checkWrongNumber(service, "+" + to)) {
      return json({ ok: false, error: "wrong_number", reason: "This number is marked Wrong number — no templates or automated messages go to it. The admin can clear it on the lead." }, 200);
    }
    /* ⛔ AN EXPLICIT OPT-OUT: NO MARKETING TEMPLATE GOES TO IT (2026-09-30, Paul: "being a paying client
       must not override an explicit marketing opt-out"). Every automated sender already refuses a
       suppressed number; this is the manual door. Service templates (SERVICE_TEMPLATES) and a free-text
       reply to their own message still go. Fails closed: a failed lookup refuses the template. */
    if (templateName && optOutBlocksTemplate(templateName, await checkOptedOut(service, { phone: "+" + to, leadId: resolvedLeadId }))) {
      return json({ ok: false, error: "opted_out", reason: OPT_OUT_REFUSAL_REASON }, 200);
    }

    // --- 24h customer-service window (from the operator's own inbound rows) ---
    const { data: lastIn } = await service
      .from("whatsapp_messages")
      .select("created_at")
      .eq("user_id", bookUserId)
      .eq("phone", to)
      .eq("direction", "inbound")
      .order("created_at", { ascending: false })
      .limit(1);
    const lastInboundAt = lastIn && lastIn.length ? new Date((lastIn[0] as { created_at: string }).created_at).getTime() : null;
    const windowOpen = lastInboundAt != null && Date.now() - lastInboundAt < WINDOW_MS;
    /* For turning a template into a FREE message: open only if it lands inside the 24 hours with the margin to spare. */
    const freeWindow = freeWindowOpen(lastInboundAt);

    /* ⛔ gone_cold (2026-11-21, src/lib/goneCold.ts) — before the payload and the dry-run return, so Preview reports it too.
       The switch first; then Meta's LIVE status must be APPROVED (an unreadable status refuses, never "try it"); then opt-outs,
       Do Not Contact (any suppression row or a stopped lead status) and the thread: messaged, no reply, window closed. Fails closed. */
    if (templateName === GONE_COLD_TEMPLATE) {
      /* Paul, 2026-11-21: no Meta live-status pre-check for gone_cold any more — the switch alone; Meta's own send error shows if it refuses. */
      const approved = GONE_COLD_APPROVED;
      const gcOpt = await checkOptedOut(service, { phone: "+" + to, leadId: resolvedLeadId });
      const gcSupp = await checkSuppressed(service, { phone: "+" + to, leadId: resolvedLeadId });
      const { data: gcLead, error: gcLeadErr } = resolvedLeadId
        ? await service.from("outreach_leads").select("status").eq("id", resolvedLeadId).maybeSingle()
        : { data: null, error: null };
      const gcStatus = String((gcLead as { status?: string | null } | null)?.status ?? "");
      const { data: gcThread, error: gcThreadErr } = await service.from("whatsapp_messages")
        .select("direction, created_at, status, template_name").eq("phone", to).order("created_at", { ascending: false }).limit(200);
      const gc = goneColdRefusal({
        approved,
        optedOut: gcOpt,
        doNotContact: gcLeadErr ? null : (gcSupp.suppressed || GONE_COLD_STOP_STATUSES.has(gcStatus)),
        thread: gcThreadErr ? null : ((gcThread ?? []) as { direction: "inbound" | "outbound"; created_at: string; status?: string | null; template_name?: string | null }[]),
        now: Date.now(),
      });
      if (gc) return json({ ok: false, error: gc.code, template: templateName, reason: gc.reason }, 200);
    }

    /* ⛔ video_how_it_works (2026-12-03, src/lib/videoHowItWorks.ts): Meta APPROVED now, a LeadFinderOS lead, outside their 24 hours, never
       twice. Before the payload and the dry-run return, so Preview says why. No override (allow_resend is not read). */
    let videoLang: string | null = null;
    if (templateName === VIDEO_HOW_IT_WORKS) {
      const vc = await videoCheck(service, { leadId: resolvedLeadId, to });
      if (vc.refusal) return json({ ok: false, error: vc.refusal.code, template: templateName, reason: vc.refusal.reason }, 200);
      videoLang = vc.language;
    }

    /* ⛔ QA SAFETY (2026-10-04, src/lib/qaSafety.ts). A QA fixture gets the TEST-MODE env for this one
       request — every branch below (window, payload, simulated record, response) then behaves exactly
       as it does with WHATSAPP_TEST_MODE on, and nothing reaches Meta. A real lead held by a test
       account, or a send pressed by one, is refused. A failed read throws (500) — fail closed. */
    /* ⛔ THE FOUR UK-WORDED TEMPLATES NEVER GO OUTSIDE THE UK (2026-10-14, src/lib/reportOfferTemplate.ts). */
    const ukWorded = templateName ? ukWordedTemplateRefusal(templateName, mobileMarketOf(to)) : null;
    if (ukWorded) return json({ ok: false, error: "uk_template_wrong_country", reason: ukWorded }, 200);
    /* ⛔ AUSTRALIA IS PROSPECT-ONLY (2026-10-21, src/lib/prospectOnly.ts): no template carrying a sign-up / onboarding
       link (judged by its variables) or a £ price goes to an Australian number. Not overridable. */
    const prospectOnly = templateName && WA_TEMPLATES[templateName]
      ? prospectOnlyTemplateRefusal({ name: templateName, vars: WA_TEMPLATES[templateName].vars }, to, UK_WORDED_TEMPLATES)
      : null;
    if (prospectOnly) return json({ ok: false, error: "prospect_only_country", reason: prospectOnly }, 200);
    const qa = await qaSendHold(service, { leadId: resolvedLeadId, to, actorUserId: actor.id });
    if (qa.kind === "refuse") return json({ ok: false, error: "qa_test_account", reason: QA_REFUSAL_REASON }, 200);
    const liveEnv = resolveWhatsAppEnv();
    const env = qa.kind === "simulate" ? { ...liveEnv, live: false, testMode: true } : liveEnv;

    // --- Decide payload: template (out-of-window) vs text (in-window) ---
    /* ⛔ A PAYLOAD THAT CANNOT BE BUILT IS A REFUSAL, NEVER A 500 — and that distinction is the
       whole reason `audit_followup` cost two live prospects. Every DESIGNED refusal on this endpoint
       answers 200 with ok:false; the branch predicate sent it down a path whose resolver threw, and
       a throw here reached the outer catch as `internal` 500 with the reason in an edge log the CLI
       cannot read. The operator was shown "Edge Function returned a non-2xx status code" and had
       nothing to act on.
       ⚠️ The individual branches still catch their own `unsafe_template_var:` throws and return the
       specific, already-tested shape — this is the net UNDER them, so a branch that forgets (or a
       throw that carries no prefix, like the empty audit_url / onboarding_url guards) degrades to a
       readable hold instead of a 500. Two layers, one rule. */
    let payload: Record<string, unknown>;
    let messageType: "text" | "template" | "video";
    let usedTemplate: string | null = null;
    // What we STORE as the message body: the text for free-form, or the rendered
    // template copy (real wording + business name + claim URL) so the Inbox shows
    // what the barber actually receives — not the internal template name.
    let storedBody: string | null = null;
    let polite3Code: string | undefined;   /* polite_hook3: this lead's tracking code, for the free-text words */
    /* The ordered deep-crawl finding kinds this message's {{6}} actually carried, for
       whatsapp_messages.findings_shown. Null for every template that does not carry site findings,
       which is all of them but one. Hoisted for the same reason storedBody is: the insert happens
       after the branches. */
    let findingsShown: string[] | null = null;
    /* The findings sentence itself, so an in-window free-text send that the person edited keeps findings_shown only while the
       words still carry it. */
    let findingsText: string | null = null;
    /* The template payload, kept when an in-window send goes as free text: the snapshot still records the template it was. */
    let templatePayload: Record<string, unknown> | null = null;
    /* Set when a vowel trade was written "an <trade>" for in-window free text (the audit branch); such a send must go as text. */
    let vowelArticleFixed = false;
    /* Set when the window was open but the template has no plain-text version, so it went as the template (the Inbox says why). */
    let noFreeTextReason = "";
    // What the SEND-AUDIT row records: the business name and the link actually placed in the
    // template. Hoisted out of the branches below because whatsapp_sends is written after them.
    // For audit_reply the "claim url" IS the report link — the same column, the send's outbound URL.
    let auditBusinessName = businessName;
    let auditClaimUrl = "";
    /* The language actually sent, when it is Meta's live registration rather than the registry's (link templates). */
    let sentLang: string | null = null;

    if (templateName) {
      if (!WA_TEMPLATES[templateName]) return json({ ok: false, error: "unknown_template" }, 400);
      /* Both approved initial openers send exactly as chosen (src/lib/openerVariant.ts, 2026-09-27):
         there is no selected-opener refusal and nothing is substituted. The approval gate, the
         cold-outreach phone-history rule and every guard below still apply to both. */
      /* ⛔ THE PHONE-HISTORY SEATBELT, SAME RULE AS THE DRIP. The comment in the opener branch
         below used to say "openers are guarded in the queue, not here" - and that was the hole.
         Measured 2026-09-02: a manual audit_result_hook went to SJA Locksmiths a day after their
         opener. Its whatsapp_ever_delivered was already true, so the QUEUE would have refused it at
         the already_sent guard; this path never runs that guard, and pitchEverSent could not help
         because it is per-TEMPLATE (initial_contact != audit_result_hook).

         ⛔ IT SITS ABOVE EVERY BRANCH ON PURPOSE. Placed inside them it would need writing three
         times - opener, audit, contact_followup - which is how the queue and this function drifted
         apart in the first place. One check, before anything is built.

         ⚠️ A FREE-FORM MESSAGE IS EXEMPT, AND THAT IS NOT THE ABSENT-VALUE TRAP. No templateName
         means the operator typed a reply into an open thread: prior contact is the PRECONDITION for
         that, not a hazard. The guard is about cold TEMPLATE sends, and `isColdOutreachTemplate`
         treats an unknown NAME as cold - it is only reached when a name was actually given.

         ⚠️ OVERRIDABLE BY allow_resend, matching the audit_reply guard below rather than the
         drip. The drip is a machine draining a list and must never be talked round; here a human is
         looking at the thread and can have a good reason (they asked again, the first went to a dead
         handset). The UI sends allow_resend only after an explicit confirm, so an ACCIDENTAL repeat -
         the actual failure mode - is still refused. */
      /* ⛔ COLD WHATSAPP IS UK-ONLY (2026-10-15, src/lib/ukColdDestination.ts). A cold template to a number that is not a
         UK mobile is refused, NOT overridable by allow_resend — it is a market rule, not a repeat-send confirm.
         Property of the digits we would send to; a continuation or a free-form reply never reaches this. */
      /* 2026-10-14 (src/lib/outreachMarkets.ts): a Malaysia / Singapore mobile may take a cold template while its
         country's WhatsApp switch is on; while it is off the answer is country_off. The UK rule is unchanged. */
      /* ⛔ COLD RULES ONLY WHILE THE PROSPECT HAS NEVER WRITTEN (Paul, 2026-11-15, coldRulesApply): the Eon Graphics bug was
         "phone_already_contacted" on a lead who had replied. Once they have replied (lastInboundAt, the book's own inbound rows),
         every template below is a message into a live conversation: phone history, UK-only, already-texted, logged-contact and the
         cold cap/gap do not block it. Opt-outs (above), the mobile check, Meta's approval and the repeat-pitch confirm still do. */
      const prospectReplied = lastInboundAt != null;
      const coldSend = coldRulesApply(templateName, prospectReplied);
      /* ⛔ A FOLLOW-UP THAT MUST NEVER BE A FIRST TOUCH (initial_question, NEEDS_PRIOR_WHATSAPP): refused when the number has no
         WhatsApp message yet, sent or received (a failed send is not contact). Fails closed. */
      if (NEEDS_PRIOR_WHATSAPP.has(templateName) && !prospectReplied) {
        const { data: priorWa, error: priorWaErr } = await service.from("whatsapp_messages").select("id").eq("phone", to)
          .or("status.is.null,status.not.in.(failed,failed_temporary,simulated)").limit(1);
        if (priorWaErr) return json({ ok: false, error: "contact_guard_unreadable", template: templateName, reason: "Could not check this number's WhatsApp history - nothing was sent." }, 200);
        if (!priorWa || priorWa.length === 0) return json({ ok: false, error: "follow_up_needs_contact", template: templateName, reason: NEEDS_PRIOR_WHATSAPP_REASON }, 200);
      }
      /* ⛔ THE RESEARCH TEMPLATES (2026-11-25, src/lib/researchTemplates.ts). Web-dev wording only to a lead in a LeadFinderOS-style
         campaign, local-business wording never to one; the ChatGPT wording only when the lead's own audit shows it (its hook answer
         was ChatGPT's and they were not in it; "today" = that run started in the last 24 hours; two usable names for the named one).
         All before the payload and the dry-run return, so Preview says why. Every unreadable answer refuses. */
      if (LFOS_ONLY_TEMPLATES.has(templateName) || FINDABLE_ONLY_TEMPLATES.has(templateName)) {
        if (!resolvedLeadId) return json({ ok: false, error: "template_needs_lead", template: templateName }, 400);
        const { data: rtLead, error: rtLeadErr } = await service.from("outreach_leads").select("campaign_id").eq("id", resolvedLeadId).maybeSingle();
        if (rtLeadErr) return json({ ok: false, error: "campaign_unreadable", template: templateName, reason: "Could not read the lead's campaign, so nothing was sent. Try again." }, 200);
        const rtCampaignId = (rtLead as { campaign_id?: string | null } | null)?.campaign_id ?? null;
        let rtStyle = "findable";
        if (rtCampaignId) {
          const { data: rtCamp, error: rtCampErr } = await service.from("campaigns").select("report_style").eq("id", rtCampaignId).maybeSingle();
          if (rtCampErr) return json({ ok: false, error: "campaign_unreadable", template: templateName, reason: "Could not read the lead's campaign, so nothing was sent. Try again." }, 200);
          rtStyle = String((rtCamp as { report_style?: string | null } | null)?.report_style ?? "findable");
        }
        const audience = audienceRefusal(templateName, rtStyle);
        if (audience) return json({ ok: false, error: "wrong_audience", template: templateName, reason: audience }, 200);
        if (FINDABLE_ONLY_TEMPLATES.has(templateName)) {
          const rt = await resolveAuditReplyVars(service, resolvedLeadId, { templateName });
          if (!rt.ok) return json({ ok: false, error: "audit_reply_unavailable", template: templateName, reason: rt.reason }, 200);
          let doneAt: number | null = null;
          if (templateName === AI_CHECK_QUESTION) {
            const { data: rtRun, error: rtRunErr } = await service.from("ai_audit_runs").select("created_at")
              .eq("audit_id", rt.auditId).in("status", ["complete", "capped"]).order("run_number", { ascending: false }).limit(1).maybeSingle();
            const t = rtRunErr ? NaN : Date.parse(String((rtRun as { created_at?: string } | null)?.created_at ?? ""));
            doneAt = Number.isFinite(t) ? t : null;
          }
          const claim = aiClaimRefusal(templateName, { hookEngine: rt.hookEngine, rivalCount: rt.rivals.length, auditDoneAt: doneAt });
          if (claim) return json({ ok: false, error: "ai_claim_unsupported", template: templateName, reason: claim }, 200);
        }
      }
      const coldMarket = coldSend ? mobileMarketOf(to) : null;
      if (coldMarket && coldMarket !== "UK" && !channelOn(await loadCountrySettings(service), coldMarket, "whatsapp")) {
        return json({ ok: false, error: COUNTRY_OFF, template: templateName,
          reason: `WhatsApp to ${MARKET_NAME[coldMarket]} is switched off, so nothing was sent. Paul can turn it on in the WhatsApp queue settings.` }, 200);
      }
      if (coldSend && !isUkColdDestination(to) && !(coldMarket && coldMarket !== "UK")) {
        return json({ ok: false, error: NOT_A_UK_MOBILE, template: templateName,
          /* 2026-10-22 (src/lib/phoneCountry.ts): what is actually wrong with the number, never the stale "UK only". */
          reason: `${phoneProblemWords(rawPhone, country) ?? "This is not a mobile we message."} Nothing was sent. Use a reply or a follow-up in an open conversation.` }, 200);
      }
      /* ⛔ EVERY TEMPLATE, NOT ONLY COLD (2026-10-19, src/lib/whatsAppDestination.ts): since landlines are added to the CRM,
         a follow-up, the sign-up / onboarding link (Quick Close, the client hub) or any other template is refused for a
         UK / Malaysian / Singapore number that is not a mobile. Not overridable by allow_resend. Free-form replies in an
         open thread never reach this block. */
      if (templateDestinationRefusal(to) === NOT_A_MOBILE) {
        return json({ ok: false, error: NOT_A_MOBILE, template: templateName, reason: NOT_A_MOBILE_REASON }, 200);
      }
      /* ⛔ allow_resend confirms repeating a pitch on THIS lead's own thread. For a salesperson it never reaches
         across lead rows (test-day roles check, 2026-10-14): a number already messaged on ANOTHER row — a duplicate
         that may belong to someone else — refuses the cold opener whatever the flag says. The admin keeps the
         override, as before. */
      if (coldSend && (!allowResend || actor.role !== "admin")) {
        const { data: priorAny } = await service
          .from("whatsapp_messages")
          .select("id, lead_id")
          .eq("phone", to)
          // A send that never left is not prior contact; a NULL status still blocks (sending path).
          .or("status.is.null,status.not.in.(failed,failed_temporary,simulated)")
          .limit(50);
        const blocking = (priorAny ?? []).filter((m: { lead_id?: string | null }) => !allowResend || !resolvedLeadId || m.lead_id !== resolvedLeadId);
        if (blocking.length > 0) {
          return json({ ok: false, error: "phone_already_contacted", template: templateName }, 200);
        }
      }
      /* ⛔ A NUMBER ALREADY TEXTED NEVER GETS A COLD WHATSAPP OPENER (2026-10-14) — the mirror of the text queue's
         rule (queue_sms_openers 'already_texted'), across every lead row and owner, both roles. One SQL rule,
         public.phone_already_texted (the drip asks the same function); not overridable; fails closed. */
      if (coldSend) {
        const { data: texted, error: textedErr } = await service.rpc("phone_already_texted", { _phone: to });
        if (textedErr) return json({ ok: false, error: "contact_guard_unreadable", template: templateName, reason: "Could not check whether this number was already texted - nothing was sent." }, 200);
        if (texted === true) {
          return json({ ok: false, error: "phone_already_texted", template: templateName,
            reason: "This number has already been sent a text - a cold WhatsApp opener never goes to a number we have already texted. Reply in the text thread instead." }, 200);
        }
      }
      /* ⛔ THE REAL-CONTACT GUARD (2026-10-05, opener consistency fix): a COLD template never goes to a lead
         with a genuine logged conversation — the ONE rule (SQL opener_contact_block) the queue and campaign
         launches use. NOT overridable by allow_resend: that flag confirms repeating a pitch, and a cold opener
         after a real conversation is never the right message — a continuation template, or a reply in the open
         24-hour window, is. Free-form replies and continuations never reach this (isColdOutreachTemplate).
         Fails closed: an unreadable answer refuses the cold send. */
      if (coldSend && resolvedLeadId) {
        const { data: block, error: blockErr } = await service.rpc("opener_contact_block", { _lead_id: resolvedLeadId });
        if (blockErr) return json({ ok: false, error: "contact_guard_unreadable", template: templateName, reason: "Could not check the lead's logged contact history — nothing was sent." }, 200);
        if (block === "contacted_by_phone" || block === "contacted_logged") {
          return json({ ok: false, error: block, template: templateName,
            reason: `${block === "contacted_by_phone" ? "Already contacted by phone" : "Already in conversation (a logged contact)"} — initial opener not sent. Use a follow-up template, or reply once they have messaged.` }, 200);
        }
      }
      /* ⚠️ `let` for ONE reason: a template that names three competitors and cannot get three falls
         back to video_template (rivalHookDecision, in the audit branch below). One-way, nothing
         else reassigns them. */
      let tvars = WA_TEMPLATES[templateName].vars;
      let lang = videoLang ?? WA_TEMPLATES[templateName].lang;
      if (videoLang) sentLang = videoLang;
      /* Refuse before building anything: this template greets by name, so a blank name would send
         "Hi your business, Paul here" - visibly automated in the one message meant to sound human. */
      if (TEMPLATES_NEEDING_REAL_NAME.has(templateName) && !businessName.trim()) {
        return json({ ok: false, error: "no_business_name" }, 200);
      }
      /* ⛔ initial_contact_short (2026-10-15): registered while IN REVIEW at Meta. Its live status is read before anything is
         built; anything but APPROVED / UNKNOWN is refused with Meta's word and nothing is sent (UNKNOWN still tries — Meta decides). */
      /* initial_question (2026-11-15) is gated the same way: registered while Meta's review was still running. */
      /* webdev_report (2026-11-15) too: added the same day it was submitted. */
      if (templateName === "initial_contact_short" || templateName === "initial_question" || templateName === "webdev_report" || templateName === "webdev_hook" || templateName === "webdev_example" || templateName === "polite_hook" || templateName === "polite_hook2") {
        const shortAvail = await templateAvailability(service, templateName);
        if (["PENDING", "IN_APPEAL", "REJECTED", "PAUSED", "DISABLED", "LIMIT_EXCEEDED", "NOT_FOUND"].includes(shortAvail.status)) {
          return json({ ok: false, error: "template_" + shortAvail.status.toLowerCase(), reason: "Meta says this template is " + shortAvail.status.toLowerCase().replace("_", " ") + " - nothing was sent." }, 200);
        }
      }
      /* ⛔ ONE RULE, SHARED WITH THE QUEUE — src/lib/templateRouting.ts. This was
         `tvars.includes("trade") || tvars.includes("competitors")` here AND, identically, in
         process-whatsapp-queue, and both were wrong the same way: audit_followup and
         competitor_hook declare `trade_plural`, `rival_*` and `audit_url` and NOT `trade`, so they
         answered NO, fell to the plain opener branch with no audit resolved, and threw where no
         catch exists — a 500 in front of the operator with the reason in an unreadable edge log.
         The predicate named the variables of the day instead of the property that decides. */
      const needsAudit = buildsFromAudit(tvars);
      const needsOnboardingUrl = tvars.includes("onboarding_url");
      const needsContactName = tvars.includes("contact_first_name");
      /* ══ THE TWO LINK TEMPLATES (2026-10-07, src/lib/whatsappLinkTemplates.ts) ════════════════════════════
         findable_signup_link (a prospect's sign-up link after a close) / findable_onboarding (a paid client's form).
         ⛔ META'S LIVE STATUS DECIDES, never a flag: APPROVED sends; in review / rejected / paused / not found
            refuses with the reason (the screen offers Copy); unreadable → Meta decides on the send.
         ⛔ The language is the one Meta registered (the status read), the registry's only a fallback.
         ⛔ Both variables are resolved HERE from the lead's own records — the link is never the caller's — and
            the link must be the findable.live sign-up / onboarding shape (templateBodyParams), never Stripe.
         ⛔ ONE PER LEAD BY DEFAULT: a second send needs the operator's explicit resend (allow_resend), so a
            double press or a retry never messages the client twice.
         A salesperson can reach only the sign-up template on a lead they work (the role guard above); the
         onboarding template is for a PAID client, which a salesperson's request is refused for (isClientLead). */
      const linkKind = tvars.includes("signup_url") ? "signup" : tvars.includes("onboarding_form_url") ? "onboarding" : null;
      /* ⛔ NO DOUBLE SEND (2026-10-26b, src/lib/dashboardTemplates.ts): a dashboard row's template (the dashboard's own and
         re_engage_49) to the same lead inside DASHBOARD_RESEND_WINDOW_MS, or while one is queued, is refused — from any screen.
         Fails closed: an unreadable log refuses. The drain's own row is not "another queued one". */
      if (resolvedLeadId && noDoubleSendTemplate(templateName)) {
        const recent = await recentDashboardSend(service, resolvedLeadId, templateName, sched ? sched.row.id : null);
        if (recent) return json({ ok: false, error: recent, reason: recent === "recently_sent" ? RECENTLY_SENT_REASON : "Could not check whether this already went to them, so nothing was sent. Try again." }, 200);
      }
      if (templateName === WELCOME_PACK_TEMPLATE_NAME) {
        /* ══ welcome_pack_ready (2026-10-29, src/lib/welcomePackWhatsApp.ts) — a PAYING client's welcome pack ══════════
           ⛔ Admin only (Paul's button in paid-client-hub). ⛔ Meta's LIVE status decides, exactly as for the link templates:
              approved sends; in review / rejected / paused / not found refuses with the reason; unreadable → Meta decides.
           ⛔ All three variables are resolved HERE from the client's own records (_shared/welcome-pack-vars.ts).
           ⛔ One per client unless the operator explicitly resends. Every other check above and below still runs. */
        if (actor.role !== "admin") return json({ ok: false, error: "admin_only", reason: "Only an admin can send the welcome pack." }, 403);
        if (!resolvedLeadId) return json({ ok: false, error: "template_needs_lead" }, 400);
        if (!allowResend && await pitchEverSent(service, resolvedLeadId, templateName)) {
          return json({ ok: false, error: "pitch_already_sent", reason: "The welcome pack template already went to them — confirm to send it again." }, 200);
        }
        const avail = await templateAvailability(service, templateName);
        if (["PENDING", "IN_APPEAL", "REJECTED", "PAUSED", "DISABLED", "LIMIT_EXCEEDED", "NOT_FOUND"].includes(avail.status)) {
          return json({ ok: false, error: "template_not_approved", status: avail.status, reason: `Meta says the ${templateName} template is ${avail.status.toLowerCase().replace("_", " ")} — nothing was sent.` }, 200);
        }
        if (avail.language) lang = avail.language;
        const wv = await resolveWelcomePackVars(service, resolvedLeadId);
        if (!wv.ok) return json({ ok: false, error: "welcome_pack_unavailable", reason: wv.reason }, 200);
        try {
          payload = claimTemplatePayload(templateName, lang, wv.business, "", { greetingName: wv.greeting, welcomePackUrl: wv.url });
        } catch (e) {
          const msg = (e as Error).message ?? "";
          if (msg.startsWith("unsafe_template_var:")) {
            const [, reason, detail] = msg.split(":");
            return json({ ok: false, error: "unsafe_template_var", reason, detail: detail ?? "" }, 200);
          }
          throw e;
        }
        storedBody = renderTemplateBody(templateName, wv.business, wv.url, undefined, undefined, wv.greeting);
        auditBusinessName = wv.business;
        auditClaimUrl = wv.url;
        sentLang = lang;
      } else if (linkKind) {
        if (!resolvedLeadId) return json({ ok: false, error: "template_needs_lead" }, 400);
        if (!allowResend && await pitchEverSent(service, resolvedLeadId, templateName)) {
          return json({ ok: false, error: "pitch_already_sent", reason: "Already sent to them on WhatsApp — confirm to send it again." }, 200);
        }
        const avail = await templateAvailability(service, templateName);
        const st = templateSendState(avail, linkKind);
        if (!st.sendable && !st.tryable) return json({ ok: false, error: "template_not_approved", status: avail.status, reason: st.say }, 200);
        if (avail.language) lang = avail.language;
        const v = linkKind === "signup" ? await resolveSignupLinkVars(service, resolvedLeadId, signupLinkVariant) : await resolveOnboardingFormVars(service, resolvedLeadId);
        if (!v.ok) return json({ ok: false, error: "link_unavailable", reason: v.reason }, 200);
        try {
          payload = claimTemplatePayload(templateName, lang, v.business, "", linkKind === "signup" ? { greetingName: v.greeting, signupUrl: v.url } : { greetingName: v.greeting, onboardingFormUrl: v.url });
        } catch (e) {
          const msg = (e as Error).message ?? "";
          if (msg.startsWith("unsafe_template_var:")) {
            const [, reason, detail] = msg.split(":");
            return json({ ok: false, error: "unsafe_template_var", reason, detail: detail ?? "" }, 200);
          }
          throw e;
        }
        storedBody = renderTemplateBody(templateName, v.greeting, v.url);
        auditBusinessName = v.business;
        auditClaimUrl = v.url;
        sentLang = lang;
      } else if (isDashboardTemplate(templateName)) {
        /* ══ THE ADMIN DASHBOARD'S SIX (2026-10-26, src/lib/dashboardTemplates.ts) ══════════════════════════════════
           ⛔ Admin only: they are sent from the admin home's row. ⛔ Every check above and below still runs (opt-out,
           24-hour rule, send hours → queued, QA hold, destination). ⛔ Meta decides if the template can go: a refusal is
           stored with Meta's code on the failed row, and the dashboard turns the button off from it.
           {{1}} = the business name, or (first-name templates) the owner's first name, else the business name.
           needs_from_you {{2}} = the item needed, from the caller, cleaned (cleanNeededItem); blank refuses. */
        if (actor.role !== "admin") return json({ ok: false, error: "admin_only", reason: "Only an admin can send this template." }, 403);
        if (!resolvedLeadId) return json({ ok: false, error: "template_needs_lead" }, 400);
        const dvars = DASHBOARD_TEMPLATES[templateName].vars;
        const shownName = displayBusinessName(businessName, { style: "greet" }) || businessName.trim();
        if (!shownName) return json({ ok: false, error: "no_business_name", reason: "This lead has no business name to use." }, 200);
        let greeting = "";
        if (dvars.includes("greeting_name")) {
          const { data: cn } = await service.from("outreach_leads").select("contact_name").eq("id", resolvedLeadId).maybeSingle();
          greeting = dashboardGreeting((cn as { contact_name: string | null } | null)?.contact_name, shownName);
        }
        let neededItem = "";
        /* ⛔ A QUEUED SEND WHOSE WORDS CANNOT BE READ BACK (2026-10-31b, src/lib/inWindowFreeText.ts): the row holds the person's
           own wording, not the transcript line {{2}} is read from. Open window → those words go as a normal message (below);
           closed → refused with the reason the Inbox shows on the failed row. Never silent, never the template's wording instead. */
        let queuedWordsOnly = false;
        if (dvars.includes("needed_item")) {
          const c = cleanNeededItem(templateVars.needed_item);
          if (!c.ok) {
            if (!(sched && text)) return json({ ok: false, error: "unsafe_template_var", reason: c.reason, detail: "Say what you need from them." }, 200);
            if (!windowOpen) return json({ ok: false, error: "queued_words_unreadable", reason: QUEUED_WORDS_UNREADABLE_REASON }, 200);
            queuedWordsOnly = true;
          } else neededItem = c.value;
        }
        if (queuedWordsOnly) {
          /* No template payload can be built; the in-window shape below sends `text` (a payload with no header) as free text. */
          payload = textPayload(text);
          storedBody = text;
        } else {
          try {
            payload = claimTemplatePayload(templateName, lang, businessName, "", { greetingName: greeting, neededItem });
          } catch (e) {
            const msg = (e as Error).message ?? "";
            if (msg.startsWith("unsafe_template_var:")) {
              const [, reason, detail] = msg.split(":");
              return json({ ok: false, error: "unsafe_template_var", reason, detail: detail ?? "" }, 200);
            }
            throw e;
          }
          storedBody = dashboardTemplateTranscript(templateName, { business: shownName, greeting, neededItem });
        }
        auditClaimUrl = "";
      } else if (needsContactName) {
        /* questionnaire_followup: {{1}} = the OWNER'S first name (first word of the lead's
           contact_name), {{2}} = business name. The one template that greets a person, so a blank
           name refuses with a code the UI turns into "type their first name" — never "Hi there".
           ⛔ ONE SEND PER LEAD, NO OVERRIDE. audit_reply's guard is overridable because a re-pitch
           is sometimes service; a second "just the payment step left" nudge to the same person is
           pressure, never service — Paul's rule 2026-08-17. No allow_resend read here on purpose. */
        if (!resolvedLeadId) return json({ ok: false, error: "template_needs_lead" }, 400);
        if (await pitchEverSent(service, resolvedLeadId, templateName)) {
          return json({ ok: false, error: "pitch_already_sent" }, 200);
        }
        const { data: cn } = await service
          .from("outreach_leads").select("contact_name").eq("id", resolvedLeadId).maybeSingle();
        const first = firstNameFrom((cn as { contact_name: string | null } | null)?.contact_name);
        /* A blank first name refuses — UNLESS this template allows the "there" fallback
           (hook_followup, for cold report leads we often have no name for). questionnaire_followup is
           not in that set, so its refusal is unchanged. When allowed and blank, `first` stays "" and
           the resolver + body renderer both degrade {{1}} to "there". */
        if (!first && !TEMPLATES_ALLOWING_NO_FIRST_NAME.has(templateName)) {
          return json({ ok: false, error: "no_contact_name" }, 200);
        }
        payload = claimTemplatePayload(templateName, lang, businessName, "", { contactName: first });
        storedBody = renderTemplateBody(templateName, businessName, "", undefined, undefined, first);
        auditClaimUrl = "";
      } else if (needsOnboardingUrl) {
        /* onboarding_followup: {{1}} business name, {{2}} that lead's onboarding URL, both resolved
           server-side from the lead's own row. Refuses rather than sending a partial — the entire
           message is a pointer to that link, so a follow-up without a correct one is spam that also
           burns a warm lead. Same contract as the audit branch below. */
        if (!resolvedLeadId) return json({ ok: false, error: "template_needs_lead" }, 400);
        const f = await resolveOnboardingFollowupVars(service, resolvedLeadId);
        if (!f.ok) return json({ ok: false, error: "followup_unavailable", reason: f.reason }, 200);
        /* ⛔ A TEMPLATE THAT NAMES A TOWN MUST NOT SEND A BLANK ONE, AND THIS IS THE SAME CLASS OF
           FAULT AS AN EMPTY LINK. `templateBodyParams`' town case returns "" for a blank rather than
           throwing — a deliberate carve-out for free_check_result, whose sentence still reads
           without it — but an EMPTY Meta parameter is rejected outright (#132000-class) and takes
           the whole send with it. That is how video_template failed for its entire life.
           ⚠️ REFUSED HERE, NOT IN THE RESOLVER, so onboarding_followup is untouched: it declares no
           town, and 58 leads have none — refusing in the shared resolver would have quietly made a
           LIVE template stricter to serve a new one. Measured 2026-09-15: the town-less leads are a
           SUBSET of the trade-less ones the resolver already refuses, so this costs nothing.
           ⚠️ AND IT IS A PROPERTY TEST, never a template name — a future town-bearing template on
           this branch is covered the day it is registered. */
        if (tvars.includes("town") && !f.town) {
          return json({ ok: false, error: "followup_unavailable", reason: "That lead has no town stored, and this template names one — add the town on the lead and try again." }, 200);
        }
        if (tvars.includes("trade_plural") && !f.trade) {
          return json({ ok: false, error: "followup_unavailable", reason: "That lead has no trade stored, and this template names one." }, 200);
        }
        payload = claimTemplatePayload(templateName, lang, f.business, "", { onboardingUrl: f.url, trade: f.trade, town: f.town });
        storedBody = renderTemplateBody(templateName, f.business, f.url, f.trade, undefined, undefined, f.town);
        auditBusinessName = f.business;
        auditClaimUrl = f.url; // the outbound URL for this send, recorded like any other
      } else if (needsAudit) {
        // audit_reply: 4 vars resolved server-side STRICTLY from the lead's own completed audit
        // (report link = /a/<auditId>, competitors from that audit). Refuse (don't send a broken
        // template) when the lead has no completed audit / no competitors.
        if (!resolvedLeadId) return json({ ok: false, error: "template_needs_lead" }, 400);
        /* ONCE PER LEAD BY DEFAULT, DELIBERATELY OVERRIDABLE. The auto path has always had this
           guard; this path never called it, even though pitchEverSent's contract is "has this
           template EVER gone to this lead" and it reads the message log precisely so manual sends
           are covered. Two leads were pitched twice as a result.

           Not an absolute block: a second pitch is sometimes the right call (they replied and asked
           for it again, the first went to a dead handset). An absolute block would make the product
           wrong in those cases. So the refusal is the DEFAULT and the operator can override it by
           confirming — the UI sends allow_resend only after an explicit yes.

           The guard still stands for anything that does not ask for the override, which is what
           protects against an accidental repeat or a caller looping over leads. */
        if (!allowResend && await pitchEverSent(service, resolvedLeadId, templateName)) {
          return json({ ok: false, error: "pitch_already_sent" }, 200);
        }
        let a = await resolveAuditReplyVars(service, resolvedLeadId, { templateName });
        /* ⛔ TRIGGER THE CLEANER AND SEND WHEN READY — DON'T REFUSE (Paul, 2026-09-16). The common
           refusal here is "the cleaner hasn't run": extract-competitors ran at finalisation but gpt-4o
           returned a malformed batch, so it stamped complete:false and left no competitors. Refusing
           left the lead sitting until the operator remembered to come back. Instead: re-invoke the
           cleaner for the lead's newest completed run (a fresh model call clears the flaky omission
           nearly always), await it, and re-resolve. If it still can't, THEN refuse. */
        if (!a.ok && /cleaner hasn.?t run|haven.?t been extracted/i.test(a.reason)) {
          const { data: auds } = await service.from("ai_audits").select("id").eq("lead_id", resolvedLeadId);
          const auditIds = ((auds ?? []) as Array<{ id: string }>).map((x) => x.id);
          let runId: string | null = null;
          if (auditIds.length) {
            const { data: run } = await service.from("ai_audit_runs").select("id")
              .in("audit_id", auditIds).eq("status", "complete")
              .order("created_at", { ascending: false }).limit(1).maybeSingle();
            runId = (run as { id?: string } | null)?.id ?? null;
          }
          if (runId) {
            try {
              const res = await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/extract-competitors`, {
                method: "POST",
                headers: { "Content-Type": "application/json", "x-cron-secret": Deno.env.get("CRON_SECRET") ?? "", "x-internal-job": "1" },
                body: JSON.stringify({ runId }),
              });
              if (!res.ok) console.error(`[send-whatsapp-message] on-send cleaner invoke HTTP ${res.status} for run ${runId}`);
            } catch (e) {
              console.error(`[send-whatsapp-message] on-send cleaner invoke error for run ${runId}:`, (e as Error).message);
            }
            a = await resolveAuditReplyVars(service, resolvedLeadId, { templateName });   // re-resolve after the fresh clean
          }
        }
        if (!a.ok) return json({ ok: false, error: "audit_reply_unavailable", reason: a.reason }, 200);
        /* ⛔ THREE NAMES OR A DIFFERENT MESSAGE (src/lib/rivalHook.ts). Same decision as the drip,
           from the same leaf, so the two paths cannot fall back to different templates.
           ⚠️ THE OPERATOR IS TOLD, because on this path a person pressed send and is owed the truth
           about what went out: `fell_back` comes back with the send and the UI shows it. A silent
           substitution here would be the worse half of both options — they would believe the
           competitor message went and never check.
           ⚠️ `allowResend`'s pitchEverSent check above was keyed to the REQUESTED template and stays
           that way: it asks "have we already sent THIS message to this lead", and the answer about
           competitor_hook does not change because today's attempt fell back. The fallback's own
           once-per-lead protection is the cold-outreach machinery it already lives under. */
        const rivalCall = rivalHookDecision(templateName, templateNeedsRivals(tvars), a.rivals.length);
        /* ⛔ A CONTINUATION HOLDS — NOTHING IS SUBSTITUTED AND NOTHING IS SENT (2026-09-16).
           ⚠️ AND THIS IS A BUG FIX, NOT A NEW RULE. The phone-history seatbelt above runs ONCE, on
           the REQUESTED name, before any branch. The substitution happens HERE, after it. So a
           continuation (audit_followup, audit_followup_call) passed the seatbelt and then sent
           video_template — a COLD opener, "is this the right number", into a conversation the
           prospect had already replied to, with the one guard written for that exact mistake
           already behind it. Measured shape: 6 of 147 recent audits supply fewer than three names.
           Re-running the seatbelt after the swap would not fix it either — it would refuse with
           "phone_already_contacted" for a template the operator never chose. The honest answer is
           to send nothing and say why, which is what src/lib/rivalHook.ts now decides. */
        if (rivalCall.held) {
          console.warn(`[send-whatsapp-message] HELD ${resolvedLeadId} (${templateName}): ${rivalCall.reason}`);
          return json({ ok: false, error: "rivals_unavailable", reason: rivalCall.reason, template: templateName }, 200);
        }
        if (rivalCall.fellBack) {
          console.warn(`[send-whatsapp-message] ${resolvedLeadId}: ${rivalCall.reason}`);
          templateName = rivalCall.template;
          tvars = WA_TEMPLATES[templateName].vars;
          lang = WA_TEMPLATES[templateName].lang;
          fellBackReason = rivalCall.reason;
        }
        /* ⛔ THE TRACKED REPORT LINK (2026-11-22, _shared/tracked-link.ts, docs/campaign-performance.md). A report link this
           template carries goes as findable.live/l/<code> (or app.leadfinderos.com/l/<code>), which logs the click and opens the
           same report. Everything after this line uses it — payload, free-text words, stored body. Fail-open: any problem keeps
           the original link. A dry run makes no link. */
        if (!dryRun && (tvars.includes("url") || tvars.includes("audit_url"))) {
          a = { ...a, link: await trackReportLink(service, { leadId: resolvedLeadId, template: templateName, url: a.link }) };
        }
        /* ⛔ BUILT FROM THE TEMPLATE'S DECLARED VARS - see the identical note in
           process-whatsapp-queue. `needsAudit` is `trade || competitors`, so audit_result_hook
           enters here as well, and a fixed `{ trade, competitors }` would leave its `town` and
           `audit_url` empty (templateBodyParams throws on the latter). */
        const auditExtra: Record<string, string | string[]> = { trade: a.trade };
        if (tvars.includes("competitors")) auditExtra.competitors = a.competitors;
        if (templateNeedsRivals(tvars)) auditExtra.rivals = a.rivals;
        if (tvars.includes("town")) auditExtra.town = a.town;
        /* ai_engine (researchTemplates.ts): the engine of the one answer they were missing from; none → the payload refuses. */
        if (tvars.includes("ai_engine")) auditExtra.aiEngine = aiEngineWord(a.hookEngine) ?? "";
        if (tvars.includes("audit_url")) auditExtra.auditUrl = a.link;
        /* audit_followup_fault's {{6}}: the site's main crawl fault, resolved beside the rivals. An
           empty value makes templateBodyParams throw unsafe_template_var (Meta rejects a blank
           parameter), which the catch below returns as a visible hold — the fail-closed gate for a
           lead with no fault. The picker keeps this template off a clean-site lead in the first
           place. */
        if (tvars.includes("site_fault")) auditExtra.siteFault = a.siteFault ?? "";
        /* ai_site_findings_v2's {{6}}. Same contract as site_fault directly above: an empty value
           makes templateBodyParams throw unsafe_template_var, which the catch below turns into a
           visible hold rather than a failed Meta send. The picker keeps the template off a lead with
           no findings in the first place; this is the layer that saves us when it does not. */
        if (tvars.includes("site_findings")) auditExtra.siteFindings = a.siteFindings ?? "";
        /* ⛔ RECORDED ONLY WHEN THE TEMPLATE ACTUALLY CARRIES THE FINDINGS. The resolver computes
           them for any lead with a usable crawl, so writing them on every send would attach a claim
           about what this message said to messages that never said it — and the whole point of the
           column is to be able to trust it later. Same condition as the variable itself. */
        if (tvars.includes("site_findings")) { findingsShown = a.siteFindingsKinds ?? null; findingsText = a.siteFindings ?? null; }
        /* ai_visibility_report_offer (2026-10-14): {{4}} the check's score, {{6}} the PERSON PRESSING SEND's own message
           name (never anyone else's). Every missing piece refuses with the template's own words, before Meta. */
        if (tvars.includes("visibility_score")) auditExtra.visibilityScore = formatVisibilityScore(a.visibilityPct);
        if (tvars.includes("sender_name")) auditExtra.senderName = await senderMessageName(service, operatorId);
        if (templateName === REPORT_OFFER_TEMPLATE) {
          const refusal = reportOfferRefusal({ hasAudit: true, competitors: a.competitors, score: String(auditExtra.visibilityScore ?? ""), link: a.link, namedInAnswers: false })
            ?? (auditExtra.senderName ? null : "no_sender");
          if (refusal) return json({ ok: false, error: "report_offer_" + refusal, reason: REPORT_OFFER_REFUSAL_WORDS[refusal] }, 200);
          const avail = await templateAvailability(service, templateName);
          if (["PENDING", "IN_APPEAL", "REJECTED", "PAUSED", "DISABLED", "LIMIT_EXCEEDED", "NOT_FOUND"].includes(avail.status)) {
            return json({ ok: false, error: "template_" + avail.status.toLowerCase(), reason: "Meta says this template is " + avail.status.toLowerCase().replace("_", " ") + " — nothing was sent." }, 200);
          }
        }
        /* ⛔ THE SAME TRADE/TOWN HOLD AS THE QUEUE (2026-09-12), and it matters MORE here because
           this is the manual path: the operator pressed send and is owed an answer. A plural trade
           or a town like "Bourne uk" would render "for a Locksmiths in Bourne uk" to a prospect, so
           templateBodyParams throws and this returns the reason to the UI instead of sending.
           ⚠️ 200 with ok:false, matching every other refusal on this endpoint — the operator sees
           why, and nothing is written to whatsapp_messages as though it went out. */
        /* ⛔ THE TRADE IN FREE TEXT (Paul, 2026-11-16). audit_reply / video_template / audit_reply_warm say "for a {{trade}}". As a PAID
           template a vowel trade stays HELD (Meta's registered "a"). Inside the open 24-hour window the words go as free text, so the
           article is fixed instead ("an electrician") and the send is refused below if it would not go as free text after all. The
           transcript/free-text words also get the normalised trade ("plumber", not the typed "Plumbers"). */
        const tradeCheck = tvars.includes("trade") ? normaliseTrade(a.trade) : null;
        const vowelFreeText = !!tradeCheck && !tradeCheck.ok && tradeCheck.reason === "trade_starts_with_vowel_sound" && freeWindow;
        const bareCheck = vowelFreeText ? bareTrade(a.trade) : null;
        const bodyTrade = tradeCheck?.ok ? tradeCheck.value : bareCheck?.ok ? bareCheck.value : a.trade;
        try {
          payload = claimTemplatePayload(templateName, lang, a.business, a.link, vowelFreeText ? { ...auditExtra, freeTextOnly: true } : auditExtra);
        } catch (e) {
          const msg = (e as Error).message ?? "";
          if (msg.startsWith("unsafe_template_var:")) {
            const [, reason, detail] = msg.split(":");
            console.warn(`[send-whatsapp-message] HELD ${resolvedLeadId} (${templateName}): ${msg}`);
            return json({ ok: false, error: "unsafe_template_var", reason, detail: detail ?? "" }, 200);
          }
          throw e;
        }
        auditBusinessName = a.business;
        auditClaimUrl = a.link;
        storedBody = renderTemplateBody(templateName, a.business, a.link, bodyTrade, a.competitors, undefined, a.town, a.siteFault ?? undefined, a.siteFindings ?? undefined, (auditExtra.visibilityScore as string | undefined), (auditExtra.senderName as string | undefined), (auditExtra.aiEngine as string | undefined));
        if (vowelFreeText) { storedBody = withTradeArticle(storedBody, a.trade); vowelArticleFixed = true; }
      } else {
        /* ⛔ contact_followup — a MANUAL follow-up, so ONE PER LEAD, NO OVERRIDE. It is a ["name"]
           template and would otherwise fall through this opener branch with no history guard at all
           (openers are guarded in the queue, not here). Same contract as hook_followup: a lead, then
           pitchEverSent for THIS template — a second "is this the right number" nudge is pressure. */
        /* ⛔ initial_with_link's tracking code (2026-11-22, src/lib/initialWithLink.ts): fail-closed, only for a lead in a
           LeadFinderOS-style campaign. 2026-11-22b (fix/initial-with-link-parity): the dry run asks for the REAL code too (this lead's
           one code, made once and reused — _shared/tracked-link.ts), so the preview and "Put in message box" show the real link. */
        let goCode: string | undefined;
        /* polite_hook3 (2026-11-23): no Meta variable, but its free-text version carries this lead's tracked link, so it needs the code too
           (same fail-closed rule, same LeadFinderOS-style-only rule). */
        if (tvars.includes("go_code") || templateName === POLITE_HOOK3_TEMPLATE) {
          const gc = await goCodeFor(service, resolvedLeadId, templateName);
          if (!gc.ok) return json({ ok: false, error: "go_link_unavailable", reason: gc.reason, template: templateName }, 200);
          goCode = gc.code;
        }
        if (templateName === "contact_followup") {
          if (!resolvedLeadId) return json({ ok: false, error: "template_needs_lead" }, 400);
          if (await pitchEverSent(service, resolvedLeadId, templateName)) {
            return json({ ok: false, error: "pitch_already_sent" }, 200);
          }
        }
        // Claim/opener template. The claim link is required ONLY for templates that use a url var;
        // a url-less opener (e.g. initial_contact, vars ["name"]) sends with no link (claimUrl "").
        const needsUrl = tvars.includes("url");
        let claimUrl = "";
        if (needsUrl) {
          if (!resolvedLeadId) return json({ ok: false, error: "template_needs_lead" }, 400);
          const { data: site } = await service
            .from("generated_sites")
            .select("share_token")
            .eq("lead_id", resolvedLeadId)
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();
          const shareToken = (site as { share_token: string | null } | null)?.share_token ?? null;
          if (!shareToken) return json({ ok: false, error: "no_claim_link" }, 400);
          claimUrl = `${CLAIM_ORIGIN}/s/${shareToken}`;
        }
        payload = claimTemplatePayload(templateName, lang, businessName, claimUrl, { town: leadTown, goCode });
        storedBody = renderTemplateBody(templateName, businessName, claimUrl, undefined, undefined, undefined, leadTown);
        /* initial_with_link: Meta's approved wording with THIS lead's real link (not the "[initial_with_link]" placeholder), so it has a
           plain-text version like every other template — free text inside the 24 hours, the template ({{1}} = the code) outside. */
        if (goCode && templateName !== POLITE_HOOK3_TEMPLATE) storedBody = initialWithLinkBody(goCode);
        auditClaimUrl = goCode && templateName !== POLITE_HOOK3_TEMPLATE ? goLink(goCode) : claimUrl;
        if (goCode && templateName === POLITE_HOOK3_TEMPLATE) polite3Code = goCode;
      }
      messageType = "template";
      usedTemplate = templateName;
      /* ⛔ INSIDE THE 24-HOUR WINDOW, FREE TEXT OF THE SAME WORDING (2026-10-31, src/lib/inWindowFreeText.ts). Everything above —
         every guard, every resolver, the real payload — has run for the template, so only the payload changes: the row keeps
         template_name (pitchEverSent, report_sent, the snapshot all see it), and a queued send is judged again when it runs. */
      /* polite_hook3: the free-text words carry the lead's tracked link; the template (storedBody, plain link) is what Meta's body says. */
      const freeWords = templateName === POLITE_HOOK3_TEMPLATE && polite3Code ? politeHook3Body(polite3Code) : storedBody;
      const ownWords = (typedFreeText || sched) && text ? text : freeWords;
      const shape = inWindowShape({ origin: sendOrigin, windowOpen: freeWindow, allowClosedText: !env.live, typed: typedFreeText, version: freeTextVersionOf(payload, ownWords), freeOnly,
        /* A research template Meta has not approved (src/lib/researchTemplates.ts): free text inside the 24 hours, or nothing. */
        windowOnly: windowOnlyTemplate(templateName) ? { reason: WAITING_META_REASON } : null });
      if (shape.as === "refuse") return json({ ok: false, error: shape.error, reason: shape.reason, template: templateName }, 200);
      /* The article was fixed for FREE TEXT only: if this would go as the paid template after all, it is the old hold. */
      if (vowelArticleFixed && shape.as !== "text") return json({ ok: false, error: "unsafe_template_var", reason: "trade_starts_with_vowel_sound", detail: "outside the 24-hour window this template says \"for a\" before their trade" }, 200);
      if (shape.as === "text") {
        templatePayload = payload;
        if (findingsShown?.length && findingsText && !shape.text.includes(findingsText.trim())) findingsShown = null;
        /* A video template: the same video as a normal video message, the words as its caption (recorded as message_type video). */
        payload = shape.videoUrl ? videoPayload(shape.videoUrl, shape.text) : textPayload(shape.text);
        messageType = shape.videoUrl ? "video" : "text";
        storedBody = shape.text;
      } else if ("noFreeText" in shape) noFreeTextReason = shape.noFreeText;
    } else {
      /* free_only names a template send; plain words are free by construction (refused below when the window is shut). */
      // Free-form text — only deliverable inside the 24h window when LIVE. In test
      // mode we allow it (simulated) so the UI can be exercised before the webhook.
      if (env.live && !windowOpen) return json({ ok: false, error: "window_closed" }, 200);
      payload = textPayload(text);
      messageType = "text";
      storedBody = text;
    }

    /* ⛔ THE INBOX SEND WINDOW (2026-10-21). Here — after every guard above and the real payload build, before the usage guard and
       anything that leaves — an Inbox send outside the lead's own hours is QUEUED: one inbox_scheduled_sends row, nothing sent,
       nothing else written. Inside the hours this answers null and the send goes on exactly as before. The drain's own call must
       find the window open NOW, so there is no door around the hours. */
    if (viaInbox && !dryRun) {
      const gate = await queueGate(service, {
        /* A template send that would go as free text is queued AS THE TEMPLATE with these words: when it runs, an open window
           sends the words, a closed one the approved template (it is never refused for the window closing first). */
        bookUserId, leadId: resolvedLeadId, phone: to, channel: "whatsapp", kind: usedTemplate ? "template" : "text",
        body: storedBody, templateName: usedTemplate, allowResend, linkVariant: usedTemplate ? signupLinkVariant : null, queuedBy: operatorId,
      }, lastInboundAt,
      /* free_only: a queued template send is judged again when it runs and goes as the paid template if the window has shut by
         then — so a "free only" send outside their hours is refused here, nothing queued. */
      freeOnly && usedTemplate ? async () => ({ ok: false as const, error: "would_be_paid", reason: `${WOULD_BE_PAID_REASON} It is outside their send hours, and by the time it went it could need the paid template.` }) : undefined);
      if (gate) return json({ ...gate, ...(gate.ok && fellBackReason ? { template: usedTemplate, fell_back: fellBackReason } : {}), ...(gate.ok && usedTemplate ? { sent_as: messageType } : {}) }, 200);
    }
    /* ⛔ THE COLD GUARD (2026-11-02, src/lib/whatsappColdGuard.ts). A person's cold template was the one send that skipped the rating,
       the cap and the gap. Inside the hours it now asks the same rule as the queue. A stop, a cool-down or a cap is refused with the
       reason. The gap or a probe waiting for its reports only queues it for the next slot. The drain's own row already took its slot.
       Free text, in-window sends and continuations never reach this; a QA fixture is simulated and spends nothing. */
    if (!sched && !dryRun && usedTemplate && messageType === "template" && (coldRulesApply(usedTemplate, lastInboundAt != null) || PACED_FOLLOWUPS.has(usedTemplate)) && qa.kind === "live") {
      const coldM = mobileMarketOf(to);
      const facts = await loadColdFacts(service);
      if (!facts) return json({ ok: false, error: "cold_guard_unreadable", template: usedTemplate, reason: "Could not check today's WhatsApp limits, so nothing was sent. Try again." }, 200);
      /* ⛔ ONE STRIKE (2026-11-23, src/lib/whatsappOneStrike.ts): a number WhatsApp could not deliver to is never sent a cold
         template again. Unreadable = refused, nothing sent. A reply to a message they send us is not cold and never reaches this. */
      const struck = await whatsappStruckOut(service, resolvedLeadId ?? null, to);
      if (struck !== false) {
        if (struck && resolvedLeadId) await applyStrike(service, resolvedLeadId, null);
        return json({ ok: false, error: struck ? "no_whatsapp_struck_out" : "strike_check_failed", template: usedTemplate,
          reason: struck ? STRUCK_OUT_WORDS : "Could not check this number's WhatsApp history, so nothing was sent. Try again." }, 200);
      }
      const verdict = coldM ? await coldGateFor(service, facts, coldM) : null;
      if (verdict && !verdict.go && verdict.code !== "probe_wait") {
        return json({ ok: false, error: verdict.code, template: usedTemplate, reason: verdict.reason }, 200);
      }
      if ((verdict && !verdict.go) || !(await claimColdSlot(service))) {
        if (!viaInbox) return json({ ok: false, error: "cold_gap", template: usedTemplate, reason: "Cold messages go one at a time, 1 to 2 minutes apart. Try again in a minute." }, 200);
        const sendAt = new Date(Date.now() + coldGapMs()).toISOString();
        const w = await replyWindowForDest(service, "whatsapp", to, { leadId: resolvedLeadId });
        const { data: slotRow, error: slotErr } = await service.from("inbox_scheduled_sends").insert({
          user_id: bookUserId, lead_id: resolvedLeadId, phone: to, channel: "whatsapp", kind: "template", body: storedBody,
          template_name: usedTemplate, allow_resend: allowResend, link_variant: signupLinkVariant, send_at: sendAt, tz: w.tz,
          status: "scheduled", queued_by: operatorId, checked_at: new Date().toISOString(),
        }).select("id, send_at, tz").single();
        if (slotErr || !slotRow) return json({ ok: false, error: "queue_failed", template: usedTemplate, reason: "Could not queue it for the next slot, so nothing was sent. Try again." }, 200);
        return json({ ok: true, scheduled: { id: slotRow.id, send_at: slotRow.send_at, tz: slotRow.tz, status: "scheduled" }, template: usedTemplate, sent_as: messageType, reason: COLD_SLOT_QUEUED_WORDS }, 200);
      }
    }
    /* Australia (2026-10-22): the row's stored zone is the lead's, resolved when it was queued. */
    if (sched && !(await replyWindowOpenNow(service, "whatsapp", to, new Date(), { leadId: sched.row.lead_id, leadTz: sched.row.tz }))) return json({ ok: false, error: "outside_reply_window" }, 200);

    /* ⛔ A SUSPENDED SALESPERSON SENDS NOTHING (2026-09-29, docs/abuse-cost-protection.md). The guard is
       asked for a REAL send only — a dry run leaves nothing and costs nothing — and only for a
       salesperson (the admin's sends are already on whatsapp_sends). WhatsApp is not paid API, so the
       pause modes never touch it; suspension does. */
    if (!dryRun && actor.role !== "admin") {
      const guard = await guardAction(service, actor.id, "whatsapp_send", { fn: "send-whatsapp-message", leadId: resolvedLeadId, role: actor.role });
      if (!guard.ok) return json(guard.body, guard.status);
    }

    /* ⛔ THE DRY RUN STOPS HERE — after every guard and the real payload build, before anything
       leaves the building. Nothing below this line has run. */
    if (dryRun) {
      return json({
        ok: true,
        mode: "dry_run",
        sent: false,
        template: usedTemplate,
        message_type: messageType,
        live: env.live,
        window_open: windowOpen,
        to,
        lead_id: resolvedLeadId,
        /* The exact object that would be POSTed to Meta, so a wrong parameter ORDER or a missing
           header component is visible without a send (the fault `test_send` was built to expose). */
        payload,
        /* What the Inbox would store as the transcript — what the prospect reads. */
        body: storedBody,
        ...(messageType === "template" && usedTemplate ? { template_snapshot: createTemplateSnapshot({ templateName: usedTemplate, language: sentLang ?? WA_TEMPLATES[usedTemplate].lang, body: storedBody, payload }) } : {}),
        ...(fellBackReason ? { fell_back: fellBackReason } : {}),
        ...(noFreeTextReason ? { no_free_text: noFreeTextReason } : {}),
      });
    }

    phase = "send";
    // --- Send (or simulate in test mode) ---
    let status = "simulated";
    let messageId: string | null = null;
    let sendError: string | null = null;
    let failCode: number | null = null;
    let sendParts: SendErrorParts | null = null;

    /* The video goes once: one conditional write on the lead, right before Meta is called. */
    if (env.live && usedTemplate === VIDEO_HOW_IT_WORKS && !(await videoClaim(service, resolvedLeadId!))) {
      return json({ ok: false, error: "template_already_sent", template: usedTemplate, reason: "They have already been sent the video. It never goes twice." }, 200);
    }
    if (env.live) {
      const r = await sendViaGraph(env.accessToken, env.phoneNumberId, to, payload);
      if (r.ok) { status = "sent"; messageId = r.messageId; }
      else { status = "failed"; sendError = r.error; failCode = r.failCode ?? null; sendParts = r.errorParts ?? null; }
      if (!r.ok && usedTemplate === VIDEO_HOW_IT_WORKS) {
        await videoRelease(service, resolvedLeadId!, sendParts);
        if (failCode !== null && TEMPLATE_UNAVAILABLE_CODES.has(failCode)) await templateAvailability(service, usedTemplate, { force: true });
      }
    }
    /* A link template Meta refused as unavailable (not approved yet, paused, disabled): re-read its status now,
       so the next screen load says so instead of offering the button again. */
    const linkFailKind = status === "failed" && usedTemplate && (LINK_TEMPLATE_NAMES as readonly string[]).includes(usedTemplate)
      ? (usedTemplate === SIGNUP_LINK_TEMPLATE_NAME ? "signup" : "onboarding") as "signup" | "onboarding" : null;
    if (linkFailKind && failCode !== null && TEMPLATE_UNAVAILABLE_CODES.has(failCode)) await templateAvailability(service, usedTemplate!, { force: true }); else {
      console.log(`WOULD SEND (${messageType}) to ${to}${usedTemplate ? ` [${usedTemplate}]` : ""}: ${text || "(template)"}`);
    }

    // --- Log the outbound row: in the BOOK, with the person who sent it ---
    const { data: inserted, error: insErr } = await service.from("whatsapp_messages").insert({
      direction: "outbound",
      user_id: bookUserId,
      sent_by_user_id: operatorId,
      lead_id: resolvedLeadId,
      phone: to,
      body: storedBody,
      message_type: messageType,
      template_name: usedTemplate,
      wa_message_id: messageId,
      status,
      test_mode: env.testMode,
      error: sendError,
      ...errorColumns(sendParts),
      /* An in-window free-text send of a template keeps that template's snapshot (built from the template payload, with the words sent). */
      ...(usedTemplate ? { template_snapshot: createTemplateSnapshot({ templateName: usedTemplate, language: sentLang ?? WA_TEMPLATES[usedTemplate].lang, body: storedBody, payload: templatePayload ?? payload }) } : {}),
      ...(findingsShown?.length ? { findings_shown: findingsShown } : {}),
    }).select("*").maybeSingle();
    if (insErr) console.error("[send-whatsapp-message] log insert failed:", insErr.message);

    /* THE SEND AUDIT ROW. Until now only the campaign queue wrote whatsapp_sends, so every send
       from this path was missing from it — 45 audit_reply sends existed in the message log and
       nowhere in the audit table. Two things depended on that table and were therefore wrong:
       the delivery-receipt mirror, and the DAILY CAP (process-whatsapp-queue counts whatsapp_sends
       rows since the London day start), which was undercounting real volume against Meta.

       Non-blocking, deliberately: the message is already gone by this point, so a failed log must
       never throw, retry, or double-send. Same contract as the queue's own message-log insert. */
    try {
      const { error: sendLogErr } = await service.from("whatsapp_sends").insert({
        lead_id: resolvedLeadId,
        user_id: operatorId, // the operator who sent it; the queue writes null for automated sends
        template: usedTemplate, // null for a free-form text — still a real send against the cap
        phone: to,
        business_name: auditBusinessName || null,
        claim_url: auditClaimUrl,
        test_mode: env.testMode,
        message_id: messageId,
        delivery_status: status,
        error: sendError,
        ...errorColumns(sendParts),
      });
      if (sendLogErr) {
        console.error("[send-whatsapp-message] send-audit insert failed (non-blocking):", sendLogErr.message);
      }
    } catch (e) {
      console.error("[send-whatsapp-message] send-audit insert threw (non-blocking):", (e as Error).message);
    }

    // A successful LIVE send of a PITCH-CLASS template (a template built from the lead's own audit)
    // moves the lead to report_sent. Forward-only (mirrors the webhook's pattern): never overwrites
    // the interested/paid-class statuses. Free-form texts and openers don't move the pipeline here.
    /* ⚠️ `trade_plural` HAD TO JOIN THIS TEST, and missing it would have been invisible.
       competitor_hook declares `trade_plural` rather than `trade`, so a lead sent their report by
       the new hook would have stayed at its old status while the same lead sent video_template moved
       to report_sent — two templates delivering the same report, disagreeing about whether it had
       been delivered. The class is "was this built from the lead's audit", and the variable names
       are how a template says so. */
    /* ⛔ THE CONTACT-METHOD TAG, SERVER-SIDE (2026-09-28). The admin's Outreach WhatsApp click set the
       pill in the browser; a salesperson cannot write the lead row, and a send from the Inbox set it for
       nobody — so a lead a rep had actually messaged never showed WhatsApp. A real live send is the fact;
       it fills ONLY an empty tag (.is null), never overwrites a method somebody chose. Both roles. */
    /* ⛔ QA: a SIMULATED fixture send advances the lead exactly as a live send does (2026-10-04) — the
       certification must exercise these transitions; a plain test-mode simulation still does not. */
    const advancesLead = (env.live && status === "sent") || (qa.kind === "simulate" && status === "simulated");
    if (advancesLead && resolvedLeadId) {
      try {
        await service.from("outreach_leads").update({ contact_method: "whatsapp" })
          .eq("id", resolvedLeadId).is("contact_method", null);
      } catch (e) {
        console.error(`[send-whatsapp-message] contact_method tag write failed for lead ${resolvedLeadId}:`, (e as Error).message);
      }
    }
    if (advancesLead && resolvedLeadId) {
      const tvars = usedTemplate ? (WA_TEMPLATES[usedTemplate]?.vars ?? []) : [];
      const isReportSend = tvars.includes("trade") || tvars.includes("trade_plural") || tvars.includes("competitors");
      if (isReportSend) {
        try {
          await service.from("outreach_leads")
            .update({ status: "report_sent" })
            .eq("id", resolvedLeadId)
            .not("status", "in", postgrestList(STRONG_STATUSES));
        } catch (e) {
          console.error(`[send-whatsapp-message] report_sent status write failed for lead ${resolvedLeadId}:`, (e as Error).message);
        }
      } else {
        /* ⛔ ANY OTHER SEND TO A REPLIED LEAD → 'awaiting_reply' ("You replied"), so the operator's
           Replied list holds only leads that still need them (Paul, 2026-09-16). This covers the
           templates that are NOT report deliverers (book_call, audit_followup_call, onboarding_followup,
           re_engage_49, …) and a FREE-FORM typed reply (usedTemplate null) — the case that used to
           leave a lead stuck on Replied after the operator had already answered.
           ⛔ SCOPED .eq(status=replied) ON PURPOSE: it moves ONLY a lead currently on the Replied
           list, so it can never overwrite a later pipeline status (report_sent, interested, price_given,
           paid, in_delivery, completed) or a lead the operator has not actually just answered. Report
           sends keep 'report_sent' above; both leave the Replied list, and the two stay distinct.
           ⚠️ whatsapp_template + whatsapp_sent_at record WHAT was sent and WHEN, for the status hover
           (awaitingReplyTooltip). A free-form reply stores a null template → the hover reads
           "You replied · <when>". These columns are the lead's "last sent" markers (the queue writes
           them too; WhatsAppLeadControls already displays them), and an awaiting_reply lead is never in
           the queue, so overwriting them here starts no automated send.
           ⛔ THE AUDIT IS UNAFFECTED. A prospect's reply flips this back to 'replied' in
           whatsapp-inbound and runs the reply trigger, which is gated by the once-per-lead
           whatsapp_auto_replies slot (claimed on their FIRST reply) and the completed-audit check —
           neither of which this status touches. So no reply-to-an-inbox-message can start a 2nd audit. */
        try {
          await service.from("outreach_leads")
            .update({ status: "awaiting_reply", whatsapp_template: usedTemplate ?? null, whatsapp_sent_at: new Date().toISOString() })
            .eq("id", resolvedLeadId)
            .eq("status", "replied");
        } catch (e) {
          console.error(`[send-whatsapp-message] awaiting_reply status write failed for lead ${resolvedLeadId}:`, (e as Error).message);
        }
      }
    }

    return json({
      ok: status !== "failed",
      status,
      ...(failCode !== null ? { failCode } : {}),
      ...(sendParts ? { errorParts: sendParts } : {}),
      ...(linkFailKind ? { reason: templateSendFailureText(failCode, linkFailKind) } : {}),
      simulated: !env.live,
      windowOpen,
      messageId,
      message: inserted ?? null,
      error: sendError,
      /* Present ONLY after a substitution. The operator pressed send on one template and a different
         one went out; saying nothing would leave them believing the competitor message had gone. */
      ...(fellBackReason ? { template: usedTemplate, fell_back: fellBackReason } : {}),
      ...(usedTemplate ? { sent_as: messageType } : {}),
      ...(noFreeTextReason ? { no_free_text: noFreeTextReason } : {}),
    });
  } catch (e) {
    const msg = (e as Error)?.message ?? String(e);
    /* ⛔ THE REASON IS WRITTEN DOWN, NOT ONLY LOGGED. The CLI has no `functions logs` subcommand
       (§4), so until now every crash on this endpoint was undiagnosable after the fact — which is
       why three separate faults on one button each cost a live prospect to find. Best-effort and
       wrapped: a failure to record must never change what the caller is told. */
    try {
      const url = Deno.env.get("SUPABASE_URL") ?? "";
      const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
      if (url && key) {
        await createClient(url, key, { auth: { persistSession: false } })
          .from("client_error_reports")
          /* ⛔ `error_id` + `context` ONLY, AND THAT IS NOT A STYLE CHOICE: `client_error_reports`
             HAS NO `message` COLUMN. Ten call sites across the edge functions insert one, so every
             one of those rows has been silently rejected — the diagnostic layer this codebase built
             precisely because the CLI cannot read logs (§4) is, for those writers, writing nothing.
             Checked against the live table, not inherited from a neighbouring file. */
          .insert({
            error_id: `send_whatsapp_threw_during_${phase}`,
            context: { message: msg.slice(0, 2000), phase, at: new Date().toISOString(), build: BUILD_ID },
          });
      }
    } catch { /* recording is never allowed to matter */ }
    /* ⛔ A BUILD FAILURE IS A HOLD WITH ITS REASON, NOT AN OPAQUE 500. See the note at `phase`.
       `phase` is still "build" only if nothing has been sent and nothing has been written, so this
       cannot turn a half-completed send into a cheerful refusal. */
    if (phase === "build") {
      console.warn(`[send-whatsapp-message] HELD before send: ${msg}`);
      if (msg.startsWith("unsafe_template_var:")) {
        const [, reason, detail] = msg.split(":");
        return json({ ok: false, error: "unsafe_template_var", reason, detail: detail ?? "" }, 200);
      }
      return json({ ok: false, error: "template_not_buildable", reason: msg }, 200);
    }
    console.error("[send-whatsapp-message] error:", msg);
    return json({ ok: false, error: "internal" }, 500);
  }
});

/* ⛔ WHY THERE IS NO SECOND WRAPPER AROUND THIS. The catch above now references only `e`, `phase`
   (hoisted above the try) and module-level names, so it has nothing left that can throw a
   ReferenceError — and the test asserts that property rather than trusting this comment. A
   belt-and-braces outer try would hide the next instance of the same mistake instead of failing the
   build on it, which is the trade this codebase has repeatedly got wrong in the other direction. */
