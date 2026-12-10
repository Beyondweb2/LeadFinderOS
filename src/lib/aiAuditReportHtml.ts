import { hookReportCopy, type HookReportSummary } from './hookAudit.ts';
import { articleTrade } from './templateVars.ts';
import { AI_OVERVIEW_CONTEXT_LABEL, AI_OVERVIEW_LABEL, AI_OVERVIEW_NOT_SCORED, AI_OVERVIEW_REPORT_LABEL as AI_OVERVIEW_ROW_LABEL, NO_OVERVIEW_DETAIL, NO_OVERVIEW_TEXT, NOT_RECORDED_TEXT, OVERVIEW_NO_NAMES_TEXT, overviewChipText, overviewChipTitle, overviewChipTone, overviewChipValue, overviewTally, type OverviewTally } from './aiOverview.ts';
// Client-facing AI Visibility Audit report — shared data shape + a standalone,
// self-contained, PRINT-READY one-page HTML document for download (Findable-branded,
// inline styles, no dependencies). Deliberately client-friendly: no engine keys, no
// JSON, no vendor scores.
//
// renderReportHtml(data) is a PURE function of AiAuditReportData — it's the single
// source of the report design, used by the download AND the in-app preview (rendered
// in an iframe). A future PUBLIC shareable link only has to serve this same function
// with the same data (pass `shareUrl` to surface a "view online" footer) — no rewrite.
//
// Narrative flow is pain → solution → proof: hero verdict, a plain-English summary of
// the worst answer (NOT the raw AI paragraph), why it matters, then WHAT WE DO to fix
// it, then the per-engine proof + CTA.

/* RELATIVE paths with explicit .ts extensions, NOT the "@/" alias: this file is bundled into
   render-audit-report and apply-seo-paste, and Deno cannot resolve the Vite alias. Both are
   dependency-free constant files, so nothing heavy joins those bundles. */
import { FINDABLE_CONTACT_EMAIL, FINDABLE_CONTACT_WHATSAPP, FINDABLE_GUARANTEE } from './findableOffer.ts';
/* 2026-10-30: a new sale signs agreement v7, so the report speaks v7 (7-day claim window, everything paid back, two plans). */
import { NEW_SALE_GUARANTEE, NEW_SALE_MONTHLY_START_WORDS, V8_CLAIM_SENTENCE, plansReplyLine } from './paymentPlans.ts';
import { BASELINE_QUESTIONS } from './auditQuestionCounts.ts';
import { isGenericSchemaGap, type CrawlFault } from './crawlCheck.ts';
import { siteShotCaption } from './siteShot.ts';
import type { EvidenceKind, SiteEvidenceFinding } from './siteEvidence.ts';
import type { ReportContentIssue } from './contentTrust.ts';
import { answerExcerpt, cleanAnswerText, isJunkAnswer, isMapCardAnswer, type AnswerBlock } from './answerText.ts';

export interface ReportEngineRow {
  label: string;   // "ChatGPT", "Gemini", "AI Overview", "Google"
  named: number;   // how many tested questions named the business on this engine
  total: number;   // questions tested on this engine
}

/* ── Website SEO section (results.seo) ─────────────────────────────────────────
 * Populated manually for now (not yet from an actor). Renders a self-contained SVG
 * block: overall grade + three category grades + a radar of the three scores + the
 * lead findings. Grades are "A+".."F-" strings; scores 0–100. */
export interface SeoCategoryGrade {
  grade: string;   // "A+".."F-"
  score: number;   // 0–100
}
export interface SeoFinding {
  title: string;
  detail: string;
  severity: "high" | "med" | "low";
}
export interface AiAuditSeo {
  overallGrade: string;                 // "A+".."F-"
  categories: {
    onPage: SeoCategoryGrade;
    contentTechnical: SeoCategoryGrade;
  };
  leadFindings: SeoFinding[];
  // Stored before/after data — NEVER rendered to the client (grades/radar/findings only).
  baseline?: Record<string, unknown>;
}

export interface AiAuditReportData {
  businessName: string;
  businessType: string;          // for copy; may be ""
  locationText?: string;         // for copy; may be "" or absent on older payloads
  named: number;                 // AI answers that named the business
  total: number;                 // AI answers tested
  /* How the total is made up, so the headline can SHOW ITS WORKING rather than assert a number.
     Paul's call: "3 ways across 2 AI engines, 6 answers in total" is unarguable and sits right
     beside the 6, where "several ways of asking" was technically true but vaguer than the evidence.
     Optional so an older stored payload still renders — absent means the line is simply omitted,
     never a sentence with a hole in it. */
  questionsAsked?: number;
  enginesUsed?: number;
  pct: number;                   // 0–100
  perEngine: ReportEngineRow[];
  /* Google AI Overview across the audit (aiOverview.ts overviewTallyFromRows, 2026-10-19). DISPLAY ONLY.
     Absent on an older payload: the chip then reads "not recorded". */
  overview?: OverviewTally | null;
  /** Google AI is counted in named / total / pct (scoring method 2, 2026-10-19). Absent / false = not. */
  googleAiInScore?: boolean;
  competitors: string[];         // real brands AI named instead (aggregate)
  /* The audit-wide leaders WITH their grouped mention counts, most-named first. Optional so a
     caller built before this existed still renders — absent means the document simply omits the
     line rather than inventing one. */
  topCompetitors?: { name: string; count: number }[];
  /** Total grouped competitor mentions across the audit, for the denominator. */
  competitorMentions?: number;
  // The single worst example to lead with: the question, the engine, and the REAL
  // competitors AI recommended in that answer. The report writes a clean summary of
  // this — it never dumps the raw AI paragraph.
  /* answer/businesses are OPTIONAL so a payload built before the search-result card existed still
     typechecks (a caller that omits them simply gets no card). buildReportData always sets them. */
  gutPunch: { question: string; engineLabel: string; rivals: string[]; answer?: string; businesses?: string[] } | null;
  /** True when competitor names are withheld because the run's list could not be trusted.
   *  Absent on older payloads -> false, which is exactly what those documents already showed. */
  namesWithheld?: boolean;
  /** 🔴 True when the business's own name is nothing but its trade and its town, so the automated
   *  match cannot tell a mention of THEM from a mention of the search. The hero is replaced by a
   *  refusal — not annotated, replaced — and no named figure appears anywhere in the document.
   *  Derived in buildReportData (§27); absent on an older payload means the old behaviour. */
  nameNotJudgeable?: boolean;
  /* The full question-by-question detail. Each completed question, whether AI named the business
     (on any scored engine), and the real rival firms it named in that answer. Optional so a payload
     built before this existed still renders — absent means the detail pages are simply omitted,
     never a half-built section.
     🔴 IT IS NO LONGER CLIENT-FACING (2026-09-12, Paul). It used to be "page 2" on every prospect
     report and read as clutter at the moment the document is asking for the sale — a 12-question
     baseline ran to four extra sheets. The DATA is still built and still carried on the payload;
     only the RENDER is now gated on `internal`, because the operator's per-question winnability
     signal (winBlock) lives inside these cards and is the only winnability view in the product.
     ⚠️ SO A PROSPECT NO LONGER SEES WHICH SOURCES THE ENGINES READ. These cards were the only
     place the report showed citations; page 1 has none. Stated and accepted — see the note above
     `questionDetail`. */
  questionBreakdown?: {
    question: string; namedYou: boolean; namedCount?: number; answers?: number;
    rivals: string[]; citations?: { domain: string; url: string }[];
    /* Per-engine detail — ChatGPT / Gemini / AI Overview told apart, aggregated ACROSS runs.
       ranCount = how many runs the engine answered in; named = how many of those it named you in
       (a count now; older payloads carried a boolean, handled in the renderer). ran=false → the
       engine never returned an answer. */
    perEngine?: { label: string; ran: boolean; ranCount?: number; runs?: number; notShown?: number; overviewRecorded?: boolean; overviewAnswers?: Array<{ text: string; truncated: boolean; full: string }>; counted?: boolean; named: number | boolean; recommended?: number; cited?: number; rivals: string[]; rivalsRaw?: number; citations: { domain: string; url: string }[] }[];
    /* INTERNAL winnability signal (rendered only when `internal` is true — never on the client doc).
       Structural match for QuestionWinnability in auditReport.ts (kept inline to avoid a circular
       type import between this file and auditReport.ts). */
    winnability?: { label: 'named' | 'wide_open' | 'locked' | 'informational' | 'unclear'; reason: string; distinctFirms: number; topFirmCells: number; totalCells: number; sourceMix: { authority: number; business: number; other: number; total: number } };
  }[];
  /** How many times each question was asked (per engine) — the "× N asks each" in the working-out. */
  measurementRuns?: number;
  /** ⛔ INTERNAL VIEW ONLY. When true the report renders the winnability signal per question. The
   *  client-facing route (render-audit-report) NEVER sets it, so winnability can never leak to a
   *  customer (CLAUDE.md bans winnability in customer-facing docs). Only the in-app operator preview
   *  sets internal:true. */
  internal?: boolean;
  generatedAtLabel: string;      // e.g. "11 Jul 2026"
  shareUrl?: string;             // reserved: future public link (not built yet)
  seo?: AiAuditSeo;              // optional website-SEO section; slot renders only when present
  /** False when the business has no website at all. The SEO slot then shows what we will BUILD
   *  them instead of rendering nothing: a site is part of the setup, and silence sells nothing. */
  /** THREE STATES (2026-09-13): true = has a site (the "full check comes with the work" slot);
   *  false = Google was consulted and there is none (the "we'll build you one" slot); null/absent =
   *  unknown, and the report says NOTHING about their website. False is asserted, never inferred
   *  from a blank column — the blank is what told AD Locksmithing they had no site when they do. */
  hasWebsite?: boolean | null;
  /** STILL MEASURING (2026-09-13). Set by the caller when a run is genuinely in flight
   *  (src/lib/measuringState.ts). The renderer then WITHHOLDS every figure — hero, "who AI named",
   *  the website slot, the fix section that branches on the count — and shows a banner saying how
   *  many runs are done, because a number that will change must not appear at all. */
  measuring?: { runsDone: number; runsTarget: number } | null;
  /* ADAPTIVE HOOK (2026-09-20). Set only for a quick/hook audit that stopped on a visibility gap or
   *  on its question ceiling. The renderer then replaces the counted hero ("N times out of M
   *  answers") with the gap itself — the exact question, the engine, who it named instead — because
   *  a one-to-three-question snapshot must never read as a statistic. Everything else renders as
   *  before. Built by src/lib/hookAudit.ts; the copy is hookReportCopy, tested directly. */
  hook?: HookReportSummary | null;
  /** A six-result hook that ended without six valid results (2026-09-26). The renderer shows a plain
   *  "incomplete" notice with no figure instead of the ordinary count-over-whatever-answered hero. */
  hookIncomplete?: boolean;
  /** A current-version crawl of the prospect's own site COMPLETED (run-level or fresh lead-level).
   *  Only the quick report reads it: when true and nothing was found, it may say so truthfully
   *  rather than inventing a finding. Absent = unknown, and the report says nothing. */
  siteChecked?: boolean;
  /** The prospect's website address as a bare host (no scheme, no "www."), for the neutral site card in the quick report. Absent = the card says only "Your website". */
  siteHost?: string | null;
  /** A signed link to the picture of THEIR homepage that fn site-shot took, and when it was taken (src/lib/siteShot.ts). Set by render-audit-report only when the picture is of the very website the report is about. Absent = the neutral site card. */
  siteShotUrl?: string | null;
  siteShotAt?: string | null;
  /* ⛔ HOW THE WEBSITE SLOT IS PRESENTED. 'graded' (the DEFAULT) is the original: grade circles,
     /100 scores and a lead sentence naming the grade. 'issues' drops all of that and prints the
     findings alone under a plain heading.

     WHY, Paul's call 2026-09-01: a letter grade is REASSURING, and a business that AI never names
     reading "your overall SEO grade is B" is being told the wrong thing about the wrong problem —
     the grade measures how the pages are built, not whether an engine mentions them. Before a
     client has paid, that misdirection costs the sale it is meant to win.

     ⛔ THE DEFAULT IS 'graded' ON PURPOSE. Every caller that does not set this keeps today's
     output byte-for-byte, so the PAID BASELINE — the only place the grade is still wanted — is
     untouched by construction rather than by a filter someone has to remember. Only callers that
     KNOW they are not a paid baseline opt into 'issues'. */
  seoStyle?: 'graded' | 'issues' | 'pack';
  /* ⛔ THE WELCOME PACK'S WEBSITE SLOT ('pack', wave 1 integration — Paul 2026-10-04: KEEP the SEO grade in
     the pack, as a separate before / after website measure). `seo` is the BEFORE (the baseline's scan);
     `seoAfter` is an AFTER only when a later scan was genuinely measured — absent, the slot says it has
     not been measured, never a projected or promised grade. Neither is the guarantee's number. */
  seoAfter?: { seo: AiAuditSeo; measuredAt?: string | null } | null;
  /** Render the founder offer at the bottom. DEFAULTS TO FALSE — a renderer that shows a price
   *  unless told not to is the wrong default, because the callers that forget are the in-app preview
   *  and the download, and a client must never open their own report to a cheaper offer.
   *  Decided by showOffer() in buyOffer.ts; render-audit-report (the route a prospect
   *  actually opens) is what passes it. */
  showOffer?: boolean;
  /**
   * PROSPECT-ONLY COUNTRY (Australia, 2026-10-21, src/lib/prospectOnly.ts): the report carries NO price anywhere — no
   * sign-up button, no guarantee / refund line (it names £99), no offer summary in the no-website panel. Request a
   * call and Ask me anything stay. Set only by render-audit-report from the lead's country; absent = unchanged.
   */
  prospectOnly?: boolean;
  /**
   * Drop the three SELLING sections — "Why this matters" (the 45% stat), the three-step "why you're
   * named so rarely", and the "Ready to get started" CTA — leaving the measurement itself intact.
   *
   * ⛔ FOR THE WELCOME PACK, AND ONLY THE CLIENT RENDER PATH. The pack goes to someone who has
   * ALREADY paid: pitching them their own product back, with a "Ready to get started?" button and an
   * Email-us CTA, reads as a company that does not know who it is writing to. The numbers and the
   * per-question detail are exactly what they should keep.
   * ⚠️ DEFAULTS TO FALSE, so every existing caller — the prospect-facing render-audit-report route,
   * the in-app preview, the standalone download — is byte-identical to before. The edge function is
   * deliberately NOT changed; nothing server-side sets this.
   */
  hidePitch?: boolean;
  /**
   * PAID CLIENT DOCUMENTS ONLY — 'baseline' or 'remeasure' (src/lib/reportKind.ts decides which).
   *
   * When set, the top of the report is the PERCENTAGE-FIRST SUMMARY: overall AI visibility, then a
   * card per scored engine. It replaces the count-first hero and the single-engine chat recreation,
   * because a paying client opens this asking "where do I stand", and the chat card answered a
   * different question — it showed one engine's answer to one question, which reads as a sample
   * rather than a result (Paul, 2026-09-22).
   *
   * ⛔ ABSENT MEANS EVERY OTHER REPORT IS BYTE-IDENTICAL TO BEFORE. Discovery, hook audits, outreach
   * audits, free checks and ordinary re-audits all still get the hero and the chat card — those are
   * prospect documents, where one vivid real answer is the point. This is an additive branch, never
   * a redesign of the shared document.
   * ⚠️ The question-by-question list, the SEO slot, the competitor lines and everything below the
   * top are untouched in both shapes.
   */
  paidSummary?: 'baseline' | 'remeasure';
  /**
   * Where the offer button goes: this reader's own onboarding link, carrying their lead.
   *
   * ⛔ PASSED IN, NEVER BUILT HERE. It needs the lead id and the configured site origin (Deno env),
   * and this module is imported by the SPA as well as by edge functions, so it must stay pure —
   * the same reason `shareUrl` arrives this way.
   * ⛔ ABSENT MEANS NO BUTTON, AND THAT IS A PRICE GUARD, NOT A COSMETIC ONE. offerPriceForLead
   * returns the FULL £99 when there is no lead, so a button rendered without one would advertise
   * £19.99 and charge £99. Undefined/null/blank all render the offer text with no button — the
   * Email us / WhatsApp us buttons above are still a route.
   */
  offerUrl?: string | null;
  /** "What's stopping AI reading your site" — one line per real crawl-check fault, each carrying its
   *  own number. Built from the lead's STORED crawl-check by render-audit-report (buildFaultLines).
   *  Absent/empty, or a site that couldn't be fetched → the section does not render (Paul, 2026-09-16). */
  crawlFaults?: CrawlFault[];
  /** Deep-crawl Phase 1 findings for the "I had a look at your website too" block, already filtered
   *  by render-audit-report to the ones worth showing. Absent on every report whose crawl predates
   *  Phase 1 or ran shallow — and absent renders NOTHING, exactly as an absent crawlFaults does. */
  siteEvidence?: SiteEvidenceFinding[];
  /** The content & trust issues (src/lib/contentTrust.ts, 2026-10-11), worst first, already through the
   *  crawl's freshness gate. The quick report ranks them with the faults above and shows the top five.
   *  Absent on every crawl before that date → the report renders exactly as before. */
  contentIssues?: ReportContentIssue[];
  /** The audit id, so the "Request a call" form can POST it (recipient + phone are derived
   *  server-side from it — the prospect sends nothing but this id). Absent → no call button. */
  auditId?: string;
  /** The origin the "Request a call" form POSTs to (…/functions/v1/request-call). Absent → no call
   *  button. Passed in like offerUrl: this module is pure, the caller knows the site origin. */
  requestCallUrl?: string;
  /* NO PER-TERM WINNABILITY HERE, DELIBERATELY.
     This is the CUSTOMER report's data contract, and a "winnable" verdict is not something we can
     evidence. Measured over all 402 stored answered questions: 77.6% came back "open" (winnable)
     and 0% ever came back "locked", because the rule fires on `U >= 6` distinct firms named and
     the mean U is 15.3 - so it reads breadth as opportunity, which is backwards. It is also
     noise-driven: 12 of 67 repeated questions (17.9%) changed verdict between identical runs with
     no work done, because U straddles the threshold of 6.
     The field is gone from this type so the renderer cannot show it even by accident. The
     classification still exists (classifyWinnability) and the SPA shows it to the OPERATOR, clearly
     labelled unreliable, so the logic can be worked on. Fixing that logic - multi-run stability,
     inverted thresholds, citation-source analysis - is separate, scoped work. */
}

/* ⛔ "1 times ... showed up in AI search" was on a live report. Every count in this document is
   interpolated, so every one of them needs its noun agreeing — there is no template engine doing it.
   Kept as one helper so a new count cannot quietly reintroduce the fault. */
function plural(n: number, one: string, many = `${one}s`): string {
  return n === 1 ? one : many;
}

/* ⛔ "looking for a accountant". The trade word comes from the lead, so the article cannot be
   hardcoded. Vowel-initial is the rule that covers accountant/electrician/optician; the exceptions
   English has (a university, an hour) do not occur in trade nouns, and inventing a list for them
   would be more likely to introduce a bug than fix one. */
function article(word: string): "a" | "an" {
  return /^[aeiou]/i.test(String(word ?? "").trim()) ? "an" : "a";
}

/* ⛔ THE DESIGN COMMENTARY IN THIS FILE MUST NEVER REACH A PROSPECT. Every <!-- --> written inside
   the template literals below is served verbatim in the report, and 16 of them were: the rationale
   for the offer block's bullet count ("more than anyone reads at the moment they are deciding to
   pay"), and — added while fixing this document's own faults — sentences narrating those faults
   back, e.g. "on a report whose own verdict, two sections above, said the business was named once".

   This is a document a sceptical accountant is invited to check. Someone who opens view-source and
   finds us discussing how much copy a buyer will tolerate, or listing our own contradictions, has
   found something far worse than the contradictions themselves.

   ⚠️ STRIPPED AT THE BOUNDARY, NOT DELETED FROM THE SOURCE. The comments are worth keeping — they
   are why the copy is the way it is. Removing them at the point of render is the only version that
   also catches the next one somebody writes.
   ⚠️ Runs on the WHOLE document AFTER assembly, including any comment inside a nested helper's
   output, and cannot touch conditional comments because this document has none. */
function stripHtmlComments(html: string): string {
  return html.replace(/<!--[\s\S]*?-->/g, "");
}

export function esc(s: string): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** Small numbers as words, so "once in six" reads like a sentence rather than a statistic. */
function inWords(n: number): string {
  return ["zero", "once", "twice", "three times", "four times", "five times", "six times"][n] ?? `${n} times`;
}

/* ══ THE HERO VERDICT ═══════════════════════════════════════════════════════════════════════════
   ⛔ EVERY LINE MUST SURVIVE THE PROSPECT CHECKING IT. This is the first sentence on the artefact
   that sells, and it is the easiest thing in the document to disprove — they can open ChatGPT and
   look. Four faults were found at the EDGES of the old bands, all the same shape: a line that is
   true in the middle of its range and an overclaim at one end.

     1 of 6 read "AI sends your customers straight to your competitors."  A business AI DOES mention
     was being told it is absent. 1/6 is 17%, so it shared a band with 0.  → the `rare` band below.

     0 of 6 read "AI doesn’t know you exist."  That is a claim about what AI KNOWS, which we never
     measured — we measured what it ANSWERED to three questions. Ask it "have you heard of X?" and
     it may well say yes, and then the report is wrong.  → now states the measurement.

     The mid band asserted "your competitors get the rest" and the rare band would have said
     "your competitors are in nearly all of them" — unmeasured whenever the audit found no rival
     names at all.  → both halves are conditional on hasRivals.

     100% read "AI names you in most answers — let’s make it every time."  At 6 of 6 it already IS
     every time, so the line asks them to fix something that is not broken.  → its own line.

   ⚠️ THE NUMBERS ARE PASSED IN, NOT JUST THE PERCENTAGE. "once in six answers" is checkable and
   unarguable; "17%" is neither, and a percentage of six is false precision anyway. */
/* ⛔ THE FRONT-PAGE VERDICT IS BANDED ON THE NAMED RATE (Paul's wording, 2026-08-29). It used to
   assert "Your competitors are in nearly all of them" at any rate under a third — a fixed claim the
   measurement does not support once a client is genuinely being named somewhere, which is exactly
   ABLM's position (22 of 120 = 18%, named well on the towns that have pages).
   ⚠️ BOUNDARIES ARE INCLUSIVE AT THE TOP and read off the percentage, so 15% is "rarely", 16% is
   "not yet consistently", and there is no gap a rate can fall through: the final band is the
   fallthrough, not a fourth test. `questionsAsked` is the number of DISTINCT questions, which is
   what "ways customers ask" means — not the answer count. */
export function verdictBand(named: number, total: number): { band: "crit" | "low" | "mid" | "high"; key: 'rare' | 'inconsistent' | 'many' | 'default' } {
  const pct = total > 0 ? (named / total) * 100 : 0;
  if (pct <= 15) return { band: "crit", key: 'rare' };
  if (pct <= 40) return { band: "low", key: 'inconsistent' };
  if (pct <= 70) return { band: "mid", key: 'many' };
  return { band: "high", key: 'default' };
}

/* ⚠️ `hasRivals` WAS REMOVED, NOT LEFT UNUSED. The old bands hedged their competitor clauses on it;
   the new wording never mentions competitors, so the parameter had no reader. The gut-punch block
   below still gates its own competitor line on the same fact, so nothing about that claim changed. */
function heroVerdict(
  named: number,
  total: number,
  questionsAsked: number,
): { band: "crit" | "low" | "mid" | "high"; punch: string; sub: string } {
  const { band, key } = verdictBand(named, total);
  const N = questionsAsked > 0 ? questionsAsked : total;
  /* ⚠️ HEADLINE AND SUB ARE PAUL'S EXACT WORDING (2026-08-29). [X] [Y] [N] are the real figures —
     X = answers naming the client, Y = counted answers, N = distinct questions asked. Do not
     paraphrase these; they were written to be read by a client.
     🔴 TWO CLAUSES CUT, NOTHING REWORDED (2026-10-02). This hero renders on every report that is not
     a quick check, a hook, a paid baseline or still measuring, which INCLUDES THE FREE CHECK sent to
     prospects we have done no work for. Two clauses were written for ABLM (a client with pages) and
     were false or unmeasured there:
       · inconsistent: "Where we have built pages you show up well; where we have not, you are still
         invisible." (we have built nothing for a prospect);
       · many: ", ahead of most local competitors" (no comparison with competitors is measured).
     Everything else is Paul's text verbatim. To restore either, it must first be made conditional on
     data that proves it (scripts/verdict.test.ts asserts their absence). */
  if (key === 'rare') {
    return {
      band,
      punch: `AI rarely names you yet.`,
      sub: `Across ${N} way${N === 1 ? "" : "s"} customers ask, you were named in ${named} of ${total} answers. This is the starting point, and it is fixable.`,
    };
  }
  if (key === 'inconsistent') {
    return {
      band,
      punch: `You&rsquo;re being named, but not yet consistently.`,
      sub: `You were named in ${named} of ${total} answers. That gap is the opportunity.`,
    };
  }
  if (key === 'many') {
    return {
      band,
      punch: `You&rsquo;re being named across many of the questions that matter.`,
      sub: `You were named in ${named} of ${total} answers. The job now is to hold these and win the rest.`,
    };
  }
  return {
    band,
    punch: `You&rsquo;re one of the names AI reaches for.`,
    sub: `You were named in ${named} of ${total} answers. You are already a default recommendation across most of these questions.`,
  };
}

/** De-duplicate competitor names (case-insensitive), preserving first-seen order. */
function dedupeNames(names: string[]): string[] {
  const out: string[] = [];
  for (const raw of names) {
    const n = (raw || "").trim();
    if (n && !out.some((u) => u.toLowerCase() === n.toLowerCase())) out.push(n);
  }
  return out;
}

/* ── SEO section rendering (pure SVG + CSS; no chart lib) ──────────────────────── */

/** Grade → colour band. A/B green, C amber, D and below red (uses the report's tokens). */
function gradeColour(grade: string): string {
  const L = (grade || "").trim().charAt(0).toUpperCase();
  if (L === "A" || L === "B") return "var(--green)";
  if (L === "C") return "var(--amber)";
  return "var(--red)"; // D, E, F, or anything unexpected
}

const clamp100 = (n: number) => Math.max(0, Math.min(100, Number.isFinite(n) ? n : 0));

/** A grade "circle": a ring (coloured arc = score, or full ring when no score) with the
 *  letter grade in the middle, and a caption below. Pure SVG so it survives print/PDF. */
function gradeCircle(grade: string, score: number | null, size: number, label: string, showScore = false): string {
  const colour = gradeColour(grade);
  const r = 44;
  const circ = 2 * Math.PI * r;
  const frac = score == null ? 1 : clamp100(score) / 100;
  const dash = `${(frac * circ).toFixed(1)} ${circ.toFixed(1)}`;
  const g = (grade || "").trim();
  const fontSize = g.length > 1 ? 32 : 40; // "A+" vs "C"
  // Surface the numeric score under sub-grades (data already present) — more useful detail.
  const scoreCap = showScore && score != null ? `<div class="gc-score">${clamp100(score)}/100</div>` : "";
  return `
        <figure class="gc">
          <svg width="${size}" height="${size}" viewBox="0 0 100 100" role="img" aria-label="${esc(label)}: grade ${esc(g)}${score != null ? `, score ${clamp100(score)} of 100` : ""}">
            <circle cx="50" cy="50" r="${r}" fill="none" stroke="var(--line-strong)" stroke-width="8" />
            <circle cx="50" cy="50" r="${r}" fill="none" stroke="${colour}" stroke-width="8" stroke-linecap="round"
              stroke-dasharray="${dash}" transform="rotate(-90 50 50)" />
            <text x="50" y="50" text-anchor="middle" dominant-baseline="central" font-size="${fontSize}" font-weight="900" fill="${colour}">${esc(g)}</text>
          </svg>
          <figcaption class="gc-lbl">${esc(label)}</figcaption>${scoreCap}
        </figure>`;
}

/* ── Report contact details ──────────────────────────────────────────────────────
   The report is Findable-branded, so these should be Findable addresses. They are NOT yet,
   deliberately: findable.uk does not resolve and returns no MX record (checked 2026-07-26), and
   it appears in this repo only as an example inside a comment. Pointing report replies at a
   mailbox that does not exist would lose live leads silently — the same class of failure as a
   dropped payment, just cheaper to miss.

   So: hoisted out of the markup into one obvious place, still working, ready to switch in one
   line the moment a Findable inbox exists. The buttons are labelled "Email us"/"WhatsApp us",
   so neither value is DISPLAYED to the prospect; it is visible only in the link target.
   TODO(paul): set REPORT_CONTACT_EMAIL to the Findable inbox once findable.uk has mail. */
/* ⛔ THE CONTACT EMAIL IS NOT DEFINED HERE ANY MORE either. It was a second, unlocked copy of the
   site's CONTACT_EMAIL, and until 2026-09-13 it built a mailto: that this file rendered NOWHERE —
   a dead constant that read as live, the same trap as the guarantee that sat imported and
   unrendered for ten days. It is now FINDABLE_CONTACT_EMAIL, locked cross-repo, and RENDERED. */
/* ⛔ THE CONTACT NUMBER IS NOT DEFINED HERE ANY MORE. It was 447347041545, the Business API line,
   so "WhatsApp me" reached the automated sender rather than a person. It now comes from
   FINDABLE_CONTACT_WHATSAPP, byte-locked to findable.live's own founder number. */
/** Somewhere to go and check we are real. A prospect who reads the whole report and wants to know
 *  who wrote it had nowhere to click: two contact buttons, both of which mean starting a
 *  conversation. This is the third option, and the only one that costs them nothing.
 *  Labelled, never a bare URL — "https://findable.live" in a document reads as a footnote, "Who we
 *  are" reads as an invitation. */
const REPORT_SITE_URL = "https://findable.live";

/** WHERE "See how it works" GOES — the explainer video, by anchor, not the bare home page.
 *
 *  🔴 IT POINTED AT THE BARE ORIGIN UNTIL 2026-09-12, AND THAT IS HOW THE VIDEO CAME TO EXIST AT
 *  ALL. The button promised an explainer while findable.live had no <video> element on it; the
 *  video was added that day and landed SIXTH on the page, so a prospect pressing this still got
 *  the top of the home page and five sections of scrolling to find the thing the button named.
 *  The section then moved to slot 3 and this became an anchor: it is a jump to the thing, not a
 *  jump to a page that contains the thing.
 *
 *  ⛔ THE ANCHOR IS SAFE BECAUSE THE TARGET IS A RULE, NOT A LIST. findable-site's global.css
 *  applies scroll-margin-top to `section[id]` for every id, so #video clears the fixed nav the way
 *  every other jump target does — it needed no per-id CSS when it was created and needs none now.
 *  ⚠️ IF THE SECTION IS EVER REMOVED OR RENAMED, THIS LINK DEGRADES QUIETLY: a browser given an
 *  unknown fragment loads the page and stays at the top, which is exactly where this button used
 *  to land. It fails back to the old behaviour rather than to an error — worth knowing, because it
 *  also means nothing here will TELL you the anchor has gone. findable-site's Explainer header
 *  carries the matching warning. */
const REPORT_EXPLAINER_URL = `${REPORT_SITE_URL}/#video`;
/* The explainer file and its poster, served from findable-site's public/media (the same files the
   site's #video section and the WhatsApp video header use). The report page itself is served from
   findable.live/report/, so these are same-origin there and plain cross-origin media in the in-app
   preview — both fine for <video> and <img>. If either file moves, the site's Explainer.astro and
   whatsapp-send.ts's VIDEO_TEMPLATE_HEADER_URL move with it. */
const REPORT_EXPLAINER_VIDEO_URL = `${REPORT_SITE_URL}/media/findable-hook.mp4`;
const REPORT_EXPLAINER_POSTER_URL = `${REPORT_SITE_URL}/media/findable-hook-poster.jpg`;

const SEV_COLOUR: Record<SeoFinding["severity"], string> = { high: "var(--red)", med: "var(--amber)", low: "var(--muted)" };

/** No website at all: say what we will build, in the SEO slot's place. Distinct from a FAILED
 *  scan (has a website, grade unavailable) which still renders nothing rather than pretending. */
/* HAS A WEBSITE, NOT SCANNED YET — the email lane's audits skip the SEO scan up-front (Paul,
   2026-08-17: audit_and_push forces skip_seo; the scan runs on engagement instead). This section
   used to be an EMPTY STRING, which read as the report simply lacking a website opinion. One
   honest line instead: absence stated as sequencing, never as a gap. Reports render live from
   stored results, so the moment a scan runs this branch is replaced by the graded panel on the
   link the prospect already has. */
function siteCheckPendingSection(): string {
  return `
    <!-- WEBSITE NOT SCANNED YET &mdash; the check comes when we start work -->
    <section class="why" style="border-top:1px solid var(--line)">
      <div class="sec-eyebrow">Your website</div>
      <div class="sec-title">Your site&rsquo;s full check comes when we start work.</div>
      <p style="margin:0;max-width:70ch;font-size:14px;line-height:1.55;color:var(--muted)">
        This report measures whether AI names you today. When we start work we also run a full
        technical check of your site &mdash; how well its pages are built for search engines and AI
        to read &mdash; and fix what it finds as part of the setup.
      </p>
    </section>`;
}

/* 🔴 "nothing extra to pay" CAME OUT 2026-09-14, AND IT WAS THE ONLY SENTENCE IN THIS DOCUMENT
   THAT DESCRIBED THE PRICE. The report names no figure anywhere else by design, so this line was
   carrying the whole offer on its own — and it said the £99 was the end of it, on a product that
   is £99 to start and then a monthly (£99 a month for the 12-month minimum since 2026-09-23), with
   the build and hosting for exactly the customer who sees this panel (no website, so we build one).
   🔴 "Building it is included in your £99" CAME OUT 2026-09-23: a site we build is built, hosted and
   managed inside the 12-payment term and only transfers once it is paid, so pinning the build to the
   £99 alone understated what the customer commits to. The panel now says there is no separate build
   fee and names the whole offer from offerSummaryFor, so the figures cannot drift.
   🔴 2026-09-29: a business with no website can only be Findable Build, so the panel names that route
   alone (12 payments) — never both routes to a reader for whom one is impossible. */
/* The approved no-website words, ONE copy: the ordinary report's section below and the six-answer
   quick report's panel (renderQuickCheckReport) both print exactly these. */
const NO_WEBSITE_TITLE_HTML = "You don&rsquo;t have a website yet, so we&rsquo;ll build you one.";
/** The offer in one line for a prospect's report: both plans and when the monthly starts (v8, 2026-12-10). */
function reportPlansLine(): string {
  return 'There are two plans: ' + plansReplyLine() + '. Monthly payments start ' + NEW_SALE_MONTHLY_START_WORDS + '.';
}
/** v8 (2026-12-10): the guarantee under the report is the WEBSITE guarantee (agreement v8 5.3, 5.4), byte-locked words, and it
 *  is said plainly that no AI result is promised, so this page's score can never read as the thing the refund is judged on. */
const REPORT_PROMISE_TEXT = 'Our guarantee is about your new website. ' + NEW_SALE_GUARANTEE + ' ' + V8_CLAIM_SENTENCE + ' AI visibility work is included, but we never promise that AI will name you.';
function noWebsiteBodyHtml(prospectOnly = false): string {
  /* A prospect-only country (Australia) gets the same words WITHOUT the offer sentence — no price, no payment count. */
  return `AI can&rsquo;t recommend a business it can&rsquo;t read, and right now there&rsquo;s nothing for it to read.
        We&rsquo;ll build you a simple site that&rsquo;s set up properly for AI from the start: your services,
        your area, your credentials, all written the way AI quotes them.${prospectOnly ? '' : ` Building and hosting it are
        part of the service, with no separate build fee. ${esc(reportPlansLine())}`}`;
}
function noWebsiteSection(prospectOnly = false): string {
  return `
    <!-- NO WEBSITE &mdash; what we will build, where the SEO grade would be -->
    <section class="why" style="border-top:1px solid var(--line)">
      <div class="sec-eyebrow">Your website</div>
      <div class="sec-title">${NO_WEBSITE_TITLE_HTML}</div>
      <p style="margin:0;max-width:70ch;font-size:14px;line-height:1.55;color:var(--muted)">
        ${noWebsiteBodyHtml(prospectOnly)}
      </p>
    </section>`;
}

/* The quick check's truthful "clean website" words, ONE copy (the old quick section and Concept 4). */
const CLEAN_SITE_TITLE_HTML = "No technical faults found";
const CLEAN_SITE_BODY_HTML = "We checked your website and didn&rsquo;t find a technical fault stopping AI from reading it. So the work here isn&rsquo;t fixing faults: it&rsquo;s making sure your site clearly sets out the services you offer, the areas you cover and who you are.";

/* ══ THE FOUNDER OFFER ═════════════════════════════════════════════════════════════════════════
   The ask, not another pitch. The report has already made the argument; this is four sentences, what
   they get, the guarantee and one button.

   THREE RULES THIS SECTION MUST KEEP:
   · NO OUTCOME PROMISE. "so you see the before and after side by side" promises they will SEE the
     comparison, never that it will be favourable — the same work-based framing as the guarantee.
   · THE GUARANTEE IS FINDABLE_GUARANTEE, VERBATIM. Not paraphrased, not shortened. The price above it
     is temporary and the guarantee must not drift when the price changes.
   · NO BUTTON WITHOUT A REAL LINK. An absent offerUrl renders no button at all rather than a
     dead or placeholder one; the Email us / WhatsApp us buttons in the CTA above are still a route,
     which is why omitting it leaves the report perfectly usable.
     ⛔ AND HERE THAT RULE IS ALSO THE PRICE GUARD. The link carries the lead, and offerPriceForLead
     charges the FULL £99 when there is no lead — so a button built without one would say £19.99 and
     charge £99. No lead, no link, no button.
   Visual language is the existing .cta band — navy ground, yellow accent, the .cta-btn shape. No new
   colours and no new components. */
/* ⛔ THE OFFER PITCH BLOCK IS DELETED (2026-09-03). It was unrendered on 2026-09-02 and its four
   constants ("the first 10 at £49.99", "normally £99") described a tier that no longer exists -
   there is one flat price now. Keeping a function that cannot compile against the current
   constants would have been worse than deleting it; git holds the copy. The buy CTA lives in the
   .cta section below and gets its price, when it needs one, from offerPrice().*/

/** Build the whole SEO section, or "" when there's no seo data (slot renders nothing). */
function seoSection(seo: AiAuditSeo | undefined): string {
  if (!seo) return "";
  const { overallGrade, categories: c, leadFindings } = seo;
  const overallColour = gradeColour(overallGrade);
  const findings = (leadFindings ?? []).map((f) => `
          <li class="find">
            <span class="find-dot" style="background:${SEV_COLOUR[f.severity] ?? "var(--faint)"}"></span>
            <span class="find-body"><b class="find-title">${esc(f.title)}</b> <span class="find-detail">${esc(f.detail)}</span></span>
          </li>`).join("");
  return `
    <!-- WEBSITE SEO &mdash; grade circles + tight findings (radar dropped); renders only when seo present -->
    <section class="seo">
      <div class="sec-eyebrow">Your website</div>
      <div class="sec-title">How findable is your website?</div>
      <!-- ⛔ THE LEAD FOLLOWS THE GRADE. It used to say "Here's what's holding it back" at EVERY
           grade, so an A was announced and then immediately contradicted: a good result presented as
           a problem. To a sceptical accountant that reads as manufacturing an issue to sell against,
           which is the one thing that would undo the honest-measurement argument.
           A/B: the site is in good shape, these are the remaining small things.
           C and below: the original wording, which is accurate there. -->
      <p class="seo-intro">Your site&rsquo;s overall SEO grade is <b style="color:${overallColour}">${esc(overallGrade)}</b>. This scores how well your pages are built for search engines and AI to read - the on-page and technical foundations. ${
        /^[AB]/i.test(overallGrade.trim())
          ? "That is a good result: the foundations are sound. These are the small things still worth tidying."
          : "Here&rsquo;s what&rsquo;s holding it back."
      }</p>

      <div class="seo-body">
        <div class="seo-grades">
          <div class="seo-overall">${gradeCircle(overallGrade, null, 124, "Overall")}</div>
          <div class="seo-grade-split" aria-hidden="true"></div>
          <div class="seo-cats">
            ${gradeCircle(c.onPage.grade, c.onPage.score, 60, "On-Page SEO", true)}
            ${gradeCircle(c.contentTechnical.grade, c.contentTechnical.score, 60, "Content & Technical", true)}
          </div>
        </div>
        ${findings ? `<ul class="seo-findings">${findings}
        </ul>` : ""}
      </div>
    </section>`;
}

/** THE PRE-PAYMENT VERSION: the findings, and nothing that grades them.
 *
 *  ⛔ NO GRADE LANGUAGE ABOVE THE LIST. seoSection's lead sentence names the letter grade and then
 *  branches on it ("that is a good result" / "here's what's holding it back") — carrying any of that
 *  over would reintroduce exactly the reassurance this version exists to remove. The heading states
 *  the offer instead: these are things we can fix.
 *
 *  ⚠️ AN EMPTY LIST STILL RENDERS A LINE, never a bare heading over nothing. It is deliberately not
 *  reassuring: it says the sample was small and points back at the AI result, which is the finding
 *  that actually matters. Wording is Paul's, verbatim. */
function seoIssuesSection(seo: AiAuditSeo | undefined): string {
  if (!seo) return "";
  const findings = (seo.leadFindings ?? []).map((f) => `
          <li class="find">
            <span class="find-dot" style="background:${SEV_COLOUR[f.severity] ?? "var(--faint)"}"></span>
            <span class="find-body"><b class="find-title">${esc(f.title)}</b> <span class="find-detail">${esc(f.detail)}</span></span>
          </li>`).join("");
  return `
    <!-- WEBSITE ISSUES &mdash; the findings alone. No grade, no score: see seoStyle. -->
    <section class="seo">
      <div class="sec-eyebrow">Your website</div>
      <div class="sec-title">Website issues we can fix</div>
      <div class="seo-body">
        ${findings
          ? `<ul class="seo-findings">${findings}
        </ul>`
          : `<p class="seo-intro">We didn&rsquo;t flag any page-level issues on the pages we checked. That&rsquo;s a small sample and separate from whether AI names you, which the results above cover.</p>`}
      </div>
    </section>`;
}

/** THE WELCOME PACK'S WEBSITE GRADE (wave 1 integration). A factual measure of how the site is BUILT,
 *  shown before / after — and said, in so many words, NOT to be the money-back measure.
 *  ⛔ No grade-dependent spin ("a good result"), no target grade, no after grade unless one was measured. */
function seoPackSection(before: AiAuditSeo, after: { seo: AiAuditSeo; measuredAt?: string | null } | null): string {
  const findings = (before.leadFindings ?? []).map((f) => `
          <li class="find">
            <span class="find-dot" style="background:${SEV_COLOUR[f.severity] ?? "var(--faint)"}"></span>
            <span class="find-body"><b class="find-title">${esc(f.title)}</b> <span class="find-detail">${esc(f.detail)}</span></span>
          </li>`).join("");
  const grades = (s: AiAuditSeo) => `
        <div class="seo-grades">
          <div class="seo-overall">${gradeCircle(s.overallGrade, null, 124, "Overall")}</div>
          <div class="seo-grade-split" aria-hidden="true"></div>
          <div class="seo-cats">
            ${gradeCircle(s.categories.onPage.grade, s.categories.onPage.score, 60, "On-Page SEO", true)}
            ${gradeCircle(s.categories.contentTechnical.grade, s.categories.contentTechnical.score, 60, "Content & Technical", true)}
          </div>
        </div>`;
  const afterDay = after?.measuredAt && Number.isFinite(Date.parse(after.measuredAt))
    ? new Date(after.measuredAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : "";
  return `
    <!-- WEBSITE SEO GRADE (Welcome Pack) &mdash; a separate website measure, before / after; never the guarantee's number -->
    <section class="seo" data-seo="pack">
      <div class="sec-eyebrow">Your website &middot; a separate measure</div>
      <div class="sec-title">Your website&rsquo;s SEO grade</div>
      <p class="seo-intro">This grade scores how well your web pages are built for search engines and AI to read &mdash; the on-page and technical foundations. It is separate from your AI visibility. Your money-back guarantee is judged only on AI visibility, measured before we start and re-measured after four weeks; this grade does not decide it.</p>
      <p class="seo-intro"><b>Before</b> &mdash; your website as we measured it at the start: overall <b style="color:${gradeColour(before.overallGrade)}">${esc(before.overallGrade)}</b>.</p>
      <div class="seo-body">
        ${grades(before)}
        ${findings ? `<ul class="seo-findings">${findings}
        </ul>` : ""}
      </div>
      ${after
        ? `<p class="seo-intro"><b>After</b> &mdash; measured${afterDay ? ` on ${esc(afterDay)}` : ""}: overall <b style="color:${gradeColour(after.seo.overallGrade)}">${esc(after.seo.overallGrade)}</b>.</p>
      <div class="seo-body">${grades(after.seo)}</div>`
        : `<p class="seo-intro"><b>After</b> &mdash; not measured yet. An after grade appears here only once your website has actually been scanned again; we never estimate one.</p>`}
    </section>`;
}

/**
 * Build the full standalone one-page HTML document. Findable-branded (blue + yellow),
 * pain → solution → proof, colour-disciplined: colour (blue / yellow / red) lands only
 * on key words + numbers so they pop; everything else stays muted with generous white
 * space. Purposeful graphics only — no decorative fills.
 */
/* ================================================================================================
   SHARED REPORT CHROME - the Findable page identity (blue band + wordmark + wave, the
   "Prepared for" footer, the A4 sheet/print rules), exported so OTHER printable documents
   (src/lib/pagePlanReportHtml.ts) render in the IDENTICAL template. The audit renderer below
   consumes these same exports, so the two documents cannot drift apart.
   ================================================================================================ */
export const REPORT_CHROME_CSS_CORE = `
  :root{
    /* ══ THE BRAND: DARK WITH GOLD. LIGHT BODY. (Paul, 2026-09-13) ═══════════════════════════
       Everything that used to be Findable BLUE (#1a3d7c, the pale blue tints, the navy footer) is
       the site's charcoal now — its --color-band #101114, --color-foot #0A0B0D, gold #FFD13F — and
       the body stays light and readable. --blue KEEPS ITS NAME because 20 rules and three
       documents read it; renaming it would be a second edit for no pixel. Its VALUE is charcoal.
       ⚠️ Text on the band/CTA/footer: white on #101114 is 18:1, --on-band-muted 11:1, gold 13:1,
       charcoal text on a gold button 12:1 — every pairing that sat on blue was re-checked on
       charcoal and passes. Amber (--amber, chosen for a LIGHT ground) never sits on a dark surface
       in this document: the grade rings, the measuring banner and the severity dots are all on the
       light body. If one ever moves onto the band, it needs gold there and amber in print.
       ⚠️ PRINT NEEDS NOTHING NEW: the band and footer were already dark and already forced with
       print-color-adjust; charcoal prints exactly as navy did. */
    --blue:#101114; --blue-2:#2C2D34; --yellow:#FFD13F;
    --ink:#0f172a; --muted:#5b6472; --faint:#9aa3b2; --line:#e9edf3;
    --line-strong:#94a3b8; /* darker grey &mdash; for SEO graphics that must stay visible on the --page tint */
    --red:#e11d2a; --amber:#c2820b; --green:#15a34a; --paper:#ffffff; --page:#eef1f6;
    --foot:#0A0B0D;
    /* ── EVERY OTHER COLOUR IN THE DOCUMENT, NAMED (step 1 of the dark theme, 2026-09-13). ──
       These carry exactly the values that used to sit inline, so this step changes no pixel. They
       exist so a second token set (dark for screen, light for print) can swap ALL of them at once:
       a recolour over a half-tokenised file is how one path looks right and the other five wrong.
       ⚠️ Text on the band/footer/CTA is grouped as --on-band-* because those surfaces are dark;
       the -tint tokens are the pale panels of the light body. (No backticks in this comment: a
       backtick inside this template literal terminates the whole stylesheet — CLAUDE.md §3.) */
    --ink-2:#334155;                                            /* body copy one step lighter than --ink */
    /* On the charcoal surfaces: neutral greys from the site (its --color-faint / --color-panel-3),
       replacing the blue-cast greys that suited navy. */
    --on-band:#ffffff; --on-band-muted:#c9cbd1; --on-band-faint:#9C9FA7; --on-band-soft:#dcdee3;
    --foot-text:#c9cbd1; --foot-muted:#9C9FA7;
    --red-tint:#fff5f5; --red-tint-2:#fdeaea; --on-red-tint:#3d0f12;
    --green-tint:#e7f6ee; --amber-tint:#fff8ea; --amber-tint-2:#fdf3dd;
    /* The pale BLUE tints are the site's neutral panels now (--color-panel / --color-panel-2). */
    --blue-tint:#f0f1f3; --blue-tint-2:#e9eaed;
    --panel-tint:#f8fafc; --panel-tint-2:#f1f5f9;
    --gold:#FFD13F; --on-gold:#3a2d05;
    --gold-tint:#fffaeb; --gold-line:#e6c968; --on-gold-tint:#8a6d1a; --on-gold-tint-2:#6b5a1e;
    /* ── ENGINE IDENTITY COLOURS (paid summary only) ────────────────────────────────────────────
       ⛔ THESE IDENTIFY AN ENGINE, THEY DO NOT GRADE A RESULT. Green is ChatGPT and purple is
       Gemini whatever the numbers say — a client reading 2% next to a green card and 63% next to a
       purple one must not conclude that green means good. Red is deliberately absent: Gemini's low
       score is a measurement, not a failing, and colouring it red would grade it.
       ⚠️ Contrast measured, not eyeballed: #0f7a46 on #eef8f2 is 4.97:1 and #5f3fa8 on #f4f1fb is
       6.81:1 — both pass AA for normal text, never mind the 46px numerals they carry. */
    --eng-gpt:#0f7a46; --eng-gpt-tint:#eef8f2; --eng-gpt-line:#cfe7da;
    --eng-gem:#5f3fa8; --eng-gem-tint:#f4f1fb; --eng-gem-line:#ded5f2;
    /* Secondary copy that must stay READABLE while reading as secondary. --faint is 2.54:1 on
       white, which is decoration rather than text; size and spacing do the demoting instead. */
    --muted-2:#6b7280;
    /* The welcome pack's code boxes were navy; charcoal now (--color-navy-800), site ink on it. */
    --mono-bg:#17181C; --mono-text:#F7F7F5; --mono-light-text:#1e293b;
    --video-bg:#000000;
  }
  *{ box-sizing:border-box; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
  html,body{ margin:0; padding:0; }
  body{ background:var(--page); color:var(--ink);
    font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;
    line-height:1.5; -webkit-font-smoothing:antialiased; }
  .sheet{ max-width:760px; margin:24px auto; background:var(--paper); border-radius:14px; overflow:hidden;
    box-shadow:0 8px 40px rgba(15,23,42,.12); }

  /* Header band &mdash; Findable blue with a yellow wordmark and a wave bottom edge */
  .band{ position:relative; background:var(--blue); color:var(--on-band); padding:22px 28px 34px; }
  .band-row{ display:flex; align-items:baseline; justify-content:space-between; gap:12px; }
  .wordmark{ font-size:22px; font-weight:900; letter-spacing:-.02em; color:var(--yellow); }
  .wordmark .dot{ color:var(--on-band); }
  .band-meta{ font-size:11px; letter-spacing:.06em; text-transform:uppercase; color:var(--on-band-faint); font-weight:700; }
  .wave{ position:absolute; left:0; right:0; bottom:-1px; width:100%; height:38px; display:block; }
`;

export const REPORT_CHROME_CSS_FOOT = `
  .site-foot{ background:var(--foot); padding:12px 28px 14px; }
  .site-foot .row{ display:flex; justify-content:space-between; gap:10px; flex-wrap:wrap;
    font-size:11px; color:var(--foot-text); font-weight:400; }
  .site-foot .row b{ color:var(--on-band); font-weight:700; }
  .site-foot .row a{ color:var(--yellow); text-decoration:none; }
  .site-foot .note{ margin-top:8px; font-size:11px; font-weight:400; color:var(--foot-muted); }
  /* The note carries the contact links in the welcome pack. Unstyled they render browser-default
     blue on the near-black footer: unreadable and off-brand. Gold is 13:1 on this ground. */
  .site-foot .note a{ color:var(--yellow); text-decoration:none; font-weight:700; }
  .site-foot .site-link{ margin-top:8px; font-size:11px; font-weight:400; color:var(--foot-muted); }
  .site-foot .site-link a{ color:var(--yellow); text-decoration:none; font-weight:700; }
`;

export const REPORT_CHROME_CSS_PRINT = `  @page{ size:A4; margin:10mm; }
  @media print{
    html,body,.sheet,.band,.site-foot{ -webkit-print-color-adjust:exact !important; print-color-adjust:exact !important; }
    body{ background:var(--paper); }
    .sheet{ margin:0; max-width:none; box-shadow:none; border-radius:0; }
    .sheet + .sheet{ break-before:page; page-break-before:always; }
    .band,.site-foot{ break-inside:avoid; }
    /* A PDF cannot play video: hide the player, show the poster as a clickable caption.
       The link survives print-to-PDF; the play button would not. */
    .vid video{ display:none !important; }
    .vid .vid-poster{ display:block !important; width:196px; text-decoration:none; color:var(--ink); }
    .vid .vid-poster img{ display:block; width:196px; border-radius:12px; }
    .vid .vid-poster span{ display:block; margin-top:6px; font-size:11px; line-height:1.4; color:var(--blue); text-decoration:underline; }
    .vid-row{ break-inside:avoid; }
  }`;

/** The blue Findable header band with the wave bottom edge. NOTE: metaHtml is the right-hand
 *  label (section name, page X of Y) and must be pre-escaped HTML. */
export function renderWaveBand(metaHtml: string): string {
  return `<header class="band">
      <div class="band-row">
        <div class="wordmark">Findable<span class="dot">.</span></div>
        <div class="band-meta">${metaHtml}</div>
      </div>
      <svg class="wave" viewBox="0 0 1200 38" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M0,14 C220,42 420,-4 640,15 C860,34 1010,4 1200,19 L1200,38 L0,38 Z" style="fill:var(--paper)"/>
      </svg>
    </header>`;
}

/** The dark "Prepared for <client>" footer. metaHtml is the right-hand line, pre-escaped. */
export function renderSiteFooter(opts: { businessName: string; metaHtml: string; note: string }): string {
  /* The site link (Paul, 2026-09-13): this footer is shared by the report, the welcome pack and the
     page-plan document, so one line here puts findable.live on all three. Labelled, never a bare
     URL, and on the footer's own row so it prints on every sheet. */
  return `<footer class="site-foot">
      <div class="row">
        <span>Prepared for <b>${esc(opts.businessName)}</b></span>
        <span>${opts.metaHtml}</span>
      </div>
      <div class="note">${opts.note}</div>
      <div class="site-link"><a href="${esc(REPORT_SITE_URL)}" target="_blank" rel="noopener noreferrer">findable.live</a> &middot; Findable measures how often AI names local businesses, and fixes what it reads.</div>
    </footer>`;
}

/* Official engine marks — compact inline SVG (not the 40KB base64 blob). OpenAI is monochrome
   (white path on a black chip via .cc-*--oai); Gemini is its gradient spark. A gradient needs a
   unique id per instance, so the header mark and the avatar pass different ids.
   ⛔ MODULE SCOPE, not local to renderReportHtml: renderHookSection (below) needs the same marks for
   its own restored model/evidence box, and this file has already paid once for "one rule in N
   places" (CLAUDE.md §4) — a second copy of these SVGs would just be that again. */
const OAI_SVG = `<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path d="M22.2819 9.8211a5.9847 5.9847 0 0 0-.5157-4.9108 6.0462 6.0462 0 0 0-6.5098-2.9A6.0651 6.0651 0 0 0 4.9807 4.1818a5.9847 5.9847 0 0 0-3.9977 2.9 6.0462 6.0462 0 0 0 .7427 7.0966 5.98 5.98 0 0 0 .511 4.9107 6.051 6.051 0 0 0 6.5146 2.9001A5.9847 5.9847 0 0 0 13.2599 24a6.0557 6.0557 0 0 0 5.7718-4.2058 5.9894 5.9894 0 0 0 3.9977-2.9001 6.0557 6.0557 0 0 0-.7475-7.0729zm-9.022 12.6081a4.4755 4.4755 0 0 1-2.8764-1.0408l.1419-.0804 4.7783-2.7582a.7948.7948 0 0 0 .3927-.6813v-6.7369l2.02 1.1686a.071.071 0 0 1 .038.052v5.5826a4.504 4.504 0 0 1-4.4945 4.4944zm-9.6607-4.1254a4.4708 4.4708 0 0 1-.5346-3.0137l.1419.0852 4.783 2.7582a.7712.7712 0 0 0 .7806 0l5.8428-3.3685v2.3324a.0804.0804 0 0 1-.0332.0615L9.74 19.9502a4.4992 4.4992 0 0 1-6.1408-1.6464zM2.3408 7.8956a4.485 4.485 0 0 1 2.3655-1.9728V11.6a.7664.7664 0 0 0 .3879.6765l5.8144 3.3543-2.0201 1.1685a.0757.0757 0 0 1-.071 0l-4.8303-2.7865A4.504 4.504 0 0 1 2.3408 7.872zm16.5963 3.8558L13.1038 8.364 15.1192 7.2a.0757.0757 0 0 1 .071 0l4.8303 2.7913a4.4944 4.4944 0 0 1-.6765 8.1042v-5.6772a.79.79 0 0 0-.407-.6813zm2.0107-3.0231l-.142-.0852-4.7735-2.7818a.7759.7759 0 0 0-.7854 0L9.409 9.2297V6.8974a.0662.0662 0 0 1 .0284-.0615l4.8303-2.7866a4.4992 4.4992 0 0 1 6.6802 4.66zM8.3065 12.863l-2.02-1.1638a.0804.0804 0 0 1-.038-.0567V6.0742a4.4992 4.4992 0 0 1 7.3757-3.4537l-.142.0805L8.704 5.459a.7948.7948 0 0 0-.3927.6813zm1.0976-2.3654l2.602-1.4998 2.6069 1.4998v2.9994l-2.5974 1.4997-2.6067-1.4997Z"/></svg>`;
const geminiSvg = (id: string) => `<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4285f4"/><stop offset=".5" stop-color="#9b72cb"/><stop offset="1" stop-color="#d96570"/></linearGradient></defs><path fill="url(#${id})" d="M12 2c.45 5.1 3.4 8.05 8.5 8.5-5.1.45-8.05 3.4-8.5 8.5-.45-5.1-3.4-8.05-8.5-8.5 5.1-.45 8.05-3.4 8.5-8.5Z"/></svg>`;
const isOai = (label: string) => /chatgpt|openai|gpt/i.test(label);
const engineMark = (label: string) => isOai(label) ? `<span class="cc-mark cc-mark--oai">${OAI_SVG}</span>` : `<span class="cc-mark cc-mark--gem">${geminiSvg("gemMark")}</span>`;
const engineAvatar = (label: string) => isOai(label) ? `<div class="cc-avatar cc-avatar--oai">${OAI_SVG}</div>` : `<div class="cc-avatar cc-avatar--gem">${geminiSvg("gemAvatar")}</div>`;

/* ════════════════════════════════════════════════════════════════════════════════════════════════
   "I HAD A LOOK AT YOUR WEBSITE TOO" — the deep-crawl findings, for somebody sitting down to read.

   🔴 THE REPORT IS WHERE THE NUMBERS AND THE URLS LIVE, AND THAT IS THE WHOLE SPLIT. The WhatsApp
   version of these findings (src/lib/siteFindings.ts) carries no figure and no address, because a
   precise number in a cold message invites an argument about the number. Here the opposite is true:
   a prospect who has opened a report wants to see the actual line out of their sitemap, because that
   is the thing they can go and check. So every finding prints its own proof, verbatim.

   ⛔ FOUR AT MOST, AND THE WEAKEST GO. A list is a scan; two to four specific things is somebody
   who looked.
   ⛔ AND THE WORDING STAYS HEDGED HERE TOO. We can see what is on a site. We cannot see why an
   engine named somebody else, so "can give them conflicting information" and "may mean" are what
   the evidence supports — the same rule scripts/site-findings.test.ts enforces on the message.
   ════════════════════════════════════════════════════════════════════════════════════════════════ */

/** Findings shown in the report block. Four is already a page. */
const MAX_REPORT_EVIDENCE = 4;

/** Customer-facing words for each finding kind, and the one place they are written.
 *  ⚠️ NOT IN src/lib/siteEvidence.ts, deliberately. That module is the evidence layer and its
 *  `summary` is for an operator; a customer sentence written there would be a customer sentence
 *  neither this file's copy scan (scripts/client-copy-claims.test.ts) nor the message's copy scan
 *  reads. Prose that a prospect sees lives where a test is already looking at it. */
const EVIDENCE_REPORT_COPY: Record<EvidenceKind, { title: string; why: string; label: string }> = {
  sitemap_wrong_domain: {
    title: "Your sitemap points at a different website",
    why: "A sitemap is the file that lists your pages so search and AI tools can follow them. Yours lists pages on another web address, which can give them conflicting information about which website is really yours.",
    label: "Found in your sitemap",
  },
  canonical_off_domain: {
    title: "A page names a different website as the main version",
    why: "Inside each page there is a setting that says which address should be treated as the original. On this page it names a different website, which can create conflicting information about which site is meant to be treated as yours.",
    label: "Set on this page",
  },
  schema_wrong_domain: {
    title: "Your business details point at a different website",
    why: "Your pages carry a block of business information written for software to read. It gives a different web address to the one the site is on, which can make the business harder to tie back to one clear website.",
    label: "Written into the page",
  },
  noindex_important_page: {
    title: "A main page is marked not to be listed",
    why: "The page looks completely normal to a visitor, but it carries a line asking search tools to leave it out of their results. That may mean it is not there to be picked up when somebody searches for what you do.",
    label: "Found on this page",
  },
};

/** One finding: what it is, what it means, and the bytes underneath it. */
function renderEvidenceItem(f: SiteEvidenceFinding): string {
  const copy = EVIDENCE_REPORT_COPY[f.kind];
  if (!copy) return "";
  /* The counted line is printed ONLY when we actually hold a denominator, and it states BOTH halves.
     "34 of 40" is checkable; "34 URLs" invites the reader to assume it was all of them. */
  const counted = f.evidence.counted && f.evidence.counted.of > 0
    ? `<span class="ev-k">${f.evidence.counted.matched} of ${f.evidence.counted.of} checked${f.evidence.subject ? ` &middot; your site is on ${esc(f.evidence.subject)}` : ""}</span>`
    : f.evidence.subject ? `<span class="ev-k">Your site is on ${esc(f.evidence.subject)}</span>` : "";
  const observed = f.evidence.observed.map((o) => esc(o)).join("<br>");
  const where = f.pageUrl ? `<span class="ev-k">${esc(copy.label)}: ${esc(f.pageUrl)}</span>` : "";
  return `
        <div class="ev-item">
          <p class="ev-t">${esc(copy.title)}</p>
          <p class="ev-p">${esc(copy.why)}</p>
          <p class="ev-proof">${where}${counted}${observed}</p>
        </div>`;
}

/** How much of the engine's stored reply the evidence card quotes. The gap stores 600 characters;
 *  this is what fits the card without the quote becoming the page. Enough to be unmistakably a real
 *  answer rather than a pull-quote we chose the shape of. */
const HOOK_QUOTE_CHARS = 420;

/** Trim to a sentence boundary near `max`, so a quote never stops mid-word.
 *  ⚠️ auditReport.ts has its own copy for the gut-punch card and the two are NOT shared: this module
 *  is imported BY that one, so importing back would close a cycle. Trimming a string at a full stop
 *  is a primitive, not a rule (CLAUDE.md §4 is about rules living in one place). */
function trimQuote(text: string, max: number): string {
  const t = (text || "").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const stop = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
  return stop > max * 0.5 ? cut.slice(0, stop + 1).trim() : cut.trim() + "…";
}

/** THE EVIDENCE CARD — the whole hook gap narrative, in one place (2026-09-21: replaced the separate
 *  pink `.hook-card` block, which said the same "we asked / they answered with other suggestions /
 *  wasn't named" thing a second time right above this). Fed from the hook's own gap (the engine
 *  Gemini decided the hook on), never the generic cross-audit `gutPunch` picker, so it can never
 *  show a different engine's answer than the heading above it.
 *
 *  🔴 IT IS FINDABLE'S CARD AND IT QUOTES THE ENGINE — IT NO LONGER IMITATES ONE (2026-09-22, Paul).
 *  The previous version wore the official OpenAI / Gemini marks and a chat-bubble layout, and the
 *  thing INSIDE that chrome was our own summary: an engine's branding around Findable's words. A
 *  prospect reads a replica as a mock-up, and a mock-up is the one thing this page cannot afford to
 *  look like — the entire value of the report is that the measurement is real. So: the engine is
 *  NAMED IN TEXT, there is no engine logo and no chat bubble, and the quote inside the card is the
 *  engine's own words, clearly labelled and clearly separated from anything we wrote. A neutral card
 *  containing a real quote is more credible than a replica container holding our paraphrase.
 *
 *  🔴 AND THE GENUINE ANSWER IS BACK. `answerExcerpt` has been stored on every hook gap since the
 *  hook shipped (hookAudit.ts truncates the engine's reply at 600 chars, as measured); the box was
 *  built not to read it, with a comment saying so. Reading it is the cheapest credibility this
 *  report can buy — nothing new is captured, nothing is re-parsed, and the quote is verbatim.
 *
 *  ⛔ NOTHING HERE IS EVER FABRICATED, AND THE TWO ABSENT CASES ARE BOTH HANDLED EXPLICITLY:
 *    · NO EXCERPT (a gap stored before the field, or an engine that returned nothing quotable) → the
 *      quote block is OMITTED and the card falls back to exactly what it showed yesterday: the
 *      question, the names, the result. Never a placeholder, never "the engine said something else".
 *    · NO NAMES → the "named instead" block is omitted entirely (2026-09-21, Paul — the earlier
 *      "Other businesses were suggested." fallback read as an invented claim when in fact NO name had
 *      been extracted). The red line already states the one fact that IS true.
 *  Names are deduplicated case-insensitively (a single answer can repeat one) and capped to 5
 *  defensively, on top of the 5-cap already applied upstream. */
function renderHookEvidenceBox(g: HookReportSummary['gap'], businessName: string, dateLabel?: string, opts: { quote?: boolean } = {}): string {
  if (!g) return "";
  const withQuote = opts.quote !== false;
  const seen = new Set<string>();
  const competitors = g.namedInstead.filter((n) => {
    const key = n.trim().toLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, 5);
  /* The engine's own words — CLEANED AND JUDGED FIRST, never raw.
     🔴 A MAP-FORMATTED ANSWER IS NOT A QUOTE, AND THIS IS THE SECOND SURFACE TO LEARN IT. Gemini
     frequently answers a local question with a map card, and its stored text is then
     "https://maps.gstatic.com/…/star.png 5.0 stars Closes 10:00 PM Educational institution". Printed
     under "Gemini replied" that reads as a bad scrape, on the one page whose entire value is that
     the measurement is real. isJunkAnswer already refused exactly this for the gut-punch card;
     sharing it (src/lib/answerText.ts) is why this card does not have to learn it again.
     ⛔ A JUNK ANSWER IS TREATED AS NO ANSWER — the quote block is omitted and the card falls back to
     the question, the names and the result, all of which are still true without it. Never cleaned
     harder until something emerges: what survives is a list of opening hours.
     Trimmed to a sentence boundary so a real quote never stops mid-word. */
  const rawExcerpt = (g.answerExcerpt ?? "").replace(/\s+/g, " ").trim();
  /* ⚠️ TWO QUESTIONS, NOT ONE. isJunkAnswer is the shared rule the non-hook gut-punch card also uses
     and is kept exactly as it was; a Gemini MAP CARD passes it (the prose ratio stays high), so this
     card also asks isMapCardAnswer. Widening the shared rule instead would silently change the
     non-hook report — measured at 668 of 1,421 non-hook audits carrying such an answer somewhere. */
  const excerpt = (isJunkAnswer(rawExcerpt) || isMapCardAnswer(rawExcerpt))
    ? ""
    : trimQuote(cleanAnswerText(rawExcerpt), HOOK_QUOTE_CHARS);
  /* The quick report (six-result hook) passes quote:false: the question, the engine and the names are
     the evidence, and the model's prose is not (Paul, 2026-09-26). The answer stays stored. */
  const quoteBlock = excerpt && withQuote
    ? `
          <p class="cc-label">${esc(g.engineLabel)} replied</p>
          <blockquote class="ev-quote">${esc(excerpt)}</blockquote>`
    : "";
  const namedRow = competitors.length
    ? `
          <p class="cc-label">Businesses it named</p>
          <ol class="cc-list ev-list">${competitors.map((n) => `<li>${esc(n)}</li>`).join("")}</ol>`
    : "";
  const dateRow = dateLabel ? `<span class="cc-date">${esc(dateLabel)}</span>` : "";
  return `
      <section class="chatcard evcard">
        <div class="cc-head">
          <span class="cc-engine">Asked ${esc(g.engineLabel)}</span>${dateRow}
        </div>
        <div class="cc-body">
          <p class="cc-label">Question</p>
          <div class="cc-q-plain">&ldquo;${esc(g.question)}&rdquo;</div>${quoteBlock}${namedRow}
        </div>
        <div class="cc-callout"><span class="cc-bang">!</span>${esc(businessName)} wasn&rsquo;t named.</div>
      </section>`;
}

/** The adaptive hook hero: the missed search, verbatim, with who the engine named instead. Every
 *  word comes from hookReportCopy so the test can read the copy without rendering. No percentage,
 *  no "N of M answers" — a quick check is a snapshot, and this says so on its face.
 *  🔴 REGRESSION, FOUND AND FIXED 2026-09-21: this section replaced the whole hero (including
 *  `chatCard`, the AI model/evidence box) for every hook report the day the hook became adaptive
 *  (commit 11129185), and nothing here ever grew an equivalent — renderHookEvidenceBox above is
 *  that restoration, fed from the hook's own gap data. */
export function renderHookSection(h: HookReportSummary, businessName: string, dateLabel?: string): string {
  const c = hookReportCopy(h, businessName);
  if (!h.gap) {
    return `
    <!-- ADAPTIVE HOOK: no gap in the searches tested -->
    <section class="hook">
      <div class="hook-eyebrow">${esc(c.eyebrow)}</div>
      <div class="hook-vk">The verdict</div>
      <h1 class="hook-head ok">${esc(c.headline)}</h1>
      <p class="hook-named">${esc(c.lede)}</p>
      <p class="hook-caveat">${esc(c.caveat)}</p>
    </section>`;
  }
  const g = h.gap;
  return `
    <!-- ADAPTIVE HOOK (restored toward the original report layout, 2026-09-21 — page 1 of the
         baseline PDF is the visual reference). Shows ONLY the failed search: no list of every
         question tested, no earlier-successful-question line, no cross-engine qualifier, no
         process/execution-count wording — the adaptive question count is internal methodology,
         not something a prospect needs to see. The model/evidence box IS the result. -->
    <section class="hook">
      <div class="hook-eyebrow">${esc(c.eyebrow)}</div>
      <div class="hook-vk">The verdict</div>
      <h1 class="hook-head">${esc(c.headline)}</h1>
      ${renderHookEvidenceBox(g, businessName, dateLabel)}
      <p class="hook-caveat">${esc(c.caveat)}</p>
    </section>`;
}

/* THE QUICK AI VISIBILITY CHECK's 2026-09-26 layout (renderQuickCheckTop: percentage hero, a names-only
   evidence box, the question rows) was REPLACED on 2026-10-06 by Concept 4 — renderQuickCheckReport
   below. Deleted rather than left unused: one quick layout, not two. git holds it. */
/** The notice a six-result hook shows when it ended without six valid answers. No figure at all. */
function renderQuickCheckIncomplete(): string {
  return `
    <section class="measuring">
      <div class="sec-eyebrow">Quick AI Visibility Check</div>
      <div class="sec-title">This check didn&rsquo;t finish.</div>
      <p>An AI engine didn&rsquo;t return a usable answer to every question, so there is no score to show. A number built on missing answers would be wrong, so we don&rsquo;t show one.</p>
    </section>`;
}

/* ════════════════════════════════════════════════════════════════════════════════════════════════
   CONCEPT 4 · HOOK AUDIT HYBRID — the six-answer quick report (Paul, approved 2026-10-06).
   Concept gallery: docs/concepts/audit-report/ on branch concept/audit-report-redesigns.

   ORDER: header → your score → featured missed search → all questions we asked → website issues →
   why this matters → the EXISTING CTA + footer (rendered by renderReportHtml, untouched).

   🔴 PAUL REVERSED TWO EARLIER RULINGS FOR THIS SURFACE ON PURPOSE (2026-10-06): the AI's own words
   come back (2026-09-26 had taken them off) and so do the engine identifiers (2026-09-22). The card is
   still FINDABLE'S: our header, our labels, the engine named as "ChatGPT" / "Gemini" beside a
   small mark, never a copy of either product's interface.

   ⛔ NOTHING ON THIS SURFACE IS INVENTED. The excerpt is the stored answer with listing chrome removed
   (answerText.ts answerExcerpt — it drops lines, never writes them); nothing readable → no excerpt,
   and the card shows the question, the result and the names. Names come from the run's own cleaned
   competitor lists through the run-level suppression gate. A rival count is printed only when
   rivalsNamedInstead is a real number. Website issues are the stored findings only: serious → High,
   minor → Medium, and no "pages affected" figure because none is stored. 6/6 shows no missed search.

   ONLY a complete six-answer hook reaches this (renderReportHtml's concept4 flag). Version-1 hooks,
   incomplete checks, measuring/name-check states and every other report render exactly as before.
   ════════════════════════════════════════════════════════════════════════════════════════════════ */

/** Gemini's identifier on this report: a plain spark in Findable's own violet → rose → amber (not
 *  Google's trademark, and never blue — Paul, 2026-10-11).
 *  A gradient needs a unique id per instance on one page. */
const googleAiSvg = (id: string) => `<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8b5cf6"/><stop offset=".45" stop-color="#a855f7"/><stop offset=".75" stop-color="#e8578a"/><stop offset="1" stop-color="#f59e0b"/></linearGradient></defs><path fill="url(#${id})" d="M12 1.5c.5 5.7 3.8 9 9.5 9.5-5.7.5-9 3.8-9.5 9.5-.5-5.7-3.8-9-9.5-9.5 5.7-.5 9-3.8 9.5-9.5Z"/></svg>`;
let q4MarkSeq = 0;
/** The small engine identifier: ChatGPT = the OpenAI mark on black, Gemini / AI Overview = the spark. Keyed on the
 *  engine KEY ('chatgpt' / 'gemini'), never on a label. */
function q4Mark(engine: string): string {
  return engine === 'chatgpt'
    ? `<span class="q4-mk q4-mk--gpt">${OAI_SVG}</span>`
    : `<span class="q4-mk q4-mk--gai">${googleAiSvg(`q4gai${++q4MarkSeq}`)}</span>`;
}

/** An engine's X/3: none named → red, under half → amber, half or more → green. Proportional, so a
 *  different denominator still reads correctly. Absent denominator → no colour at all. */
export function quickEngineTone(named: number, total: number): 'red' | 'amber' | 'green' | '' {
  if (!(total > 0)) return '';
  if (named <= 0) return 'red';
  return named / total < 0.5 ? 'amber' : 'green';
}
/** The overall figure keeps the report's own verdict bands (verdictBand): ≤40% red, ≤70% amber. */
function quickOverallTone(named: number, total: number): 'red' | 'amber' | 'green' {
  const { band } = verdictBand(named, total);
  return band === 'high' ? 'green' : band === 'mid' ? 'amber' : 'red';
}

/** How an answer may write the client's own name: the full name, without "Ltd"/"Limited", "&" as
 *  "and" (and back), and its leading three-plus words not ending on a joining word ("5 Towns Roofing"
 *  for "5 Towns Roofing and Guttering" — measured on a real Google AI answer). USED ONLY INSIDE AN
 *  ANSWER ALREADY JUDGED NAMED (namedSignal's verdict), to find and mark the passage — it never
 *  decides whether anyone was named. */
export function ownNameVariants(businessName: string): string[] {
  const base = String(businessName || '').trim().replace(/\s+(?:ltd|limited)\.?$/i, '').trim();
  if (!base) return [];
  const out = new Set<string>([String(businessName).trim(), base, base.replace(/\s&\s/g, ' and '), base.replace(/\sand\s/gi, ' & ')]);
  const words = base.split(/\s+/);
  for (let n = words.length - 1; n >= 3; n--) {
    const last = words[n - 1].toLowerCase();
    if (['and', '&', 'the', 'of', 'for', 'in', 'at'].includes(last)) continue;
    out.add(words.slice(0, n).join(' '));
  }
  return [...out].filter((x) => x.length >= 3);
}

/** The website section's input, decided by renderReportHtml from the stored crawl only. */
/** One row of "Website issues we found". `severity` is set by the content & trust checks; the older faults
 *  leave it out and read minor → Medium, else High, as they always did. `evidence` is one verbatim line. */
export interface QuickIssue { title: string; detail: string; minor: boolean; severity?: 'high' | 'medium' | 'low'; evidence?: string | null; /** The finding's stable kind (crawl fault, evidence or content check), so "what to fix first" is keyed by what it IS, never its wording. */ kind?: string }
const QUICK_SEVERITY_RANK: Record<'high' | 'medium' | 'low', number> = { high: 0, medium: 1, low: 2 };
const QUICK_SEVERITY_WORD: Record<'high' | 'medium' | 'low', string> = { high: 'High', medium: 'Medium', low: 'Low' };
const QUICK_SEVERITY_CLASS: Record<'high' | 'medium' | 'low', string> = { high: 'high', medium: 'med', low: 'low' };
const quickSeverity = (i: QuickIssue) => i.severity ?? (i.minor ? 'medium' : 'high');

export type QuickWebsite =
  | { state: 'issues'; issues: QuickIssue[] }
  | { state: 'none' }
  | { state: 'clean' }
  | { state: 'unknown' };

/** The six-answer report's method line, built from the real score shape, never hard-coded. Printed in the
 *  hero band (it used to sit in the header; the header is now just the brand, the business and the date). */
export function quickMethodLine(h?: HookReportSummary | null): string {
  const s = h?.score;
  const engines = s ? s.perEngine.length : 0;
  return s && s.googleAiInScore && s.questions > 0 && engines > 0
    ? `${s.questions} ${plural(s.questions, 'question')} &times; ${engines} AI ${plural(engines, 'engine')}, plus Google AI where Google showed an AI answer &middot; ${s.total} ${plural(s.total, 'answer')} scored`
    : s && s.questions > 0 && engines > 0
    ? `${s.questions} ${plural(s.questions, 'question')} &times; ${engines} AI ${plural(engines, 'engine')} &times; 1 ask each &middot; ${s.total} ${plural(s.total, 'answer')} total${h?.overviews?.length ? (h?.score?.googleAiInScore ? ' &middot; plus Google AI where Google showed an AI answer' : ' &middot; plus Google AI, shown for context') : ''}`
    : '';
}

/** The six-answer report's header (2026-10-23 redesign): light, the brand on the left, who the report is
 *  for and its date on the right. The score band that follows is the hero. */
export function renderQuickCheckHeader(businessName: string, dateLabel: string, _h?: HookReportSummary | null): string {
  return `<header class="q4-head">
      <div class="q4-brand"><div class="q4-wm">Findable<span>.</span></div><div class="q4-sub">AI visibility quick audit</div></div>
      <div class="q4-meta">
        <div class="q4-meta-i"><span class="q4-meta-k">Report for</span><span class="q4-biz">${esc(businessName)}</span></div>
        <div class="q4-meta-i"><span class="q4-meta-k">Report date</span><span class="q4-date">${esc(dateLabel)}</span></div>
      </div>
    </header>`;
}

/* The reference design's small line icons, inline so the report needs no asset. Decorative only. */
const Q4_ICONS = {
  page: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M9 13h6M9 17h4"/></svg>',
  globe: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.6 2.6L16 9.8"/></svg>',
  chart: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="4" y="13" width="4" height="7" rx="1.2"/><rect x="10" y="9" width="4" height="11" rx="1.2"/><rect x="16" y="4" width="4" height="16" rx="1.2"/></svg>',
  people: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="8" cy="8" r="3"/><circle cx="16.5" cy="8.5" r="2.5"/><path d="M2.5 19c0-3.3 2.5-5.5 5.5-5.5s5.5 2.2 5.5 5.5z"/><path d="M13.6 19c.2-1.9-.4-3.6-1.5-4.8.9-.6 2-.9 3.3-.9 2.8 0 5.1 2 5.1 5.7z"/></svg>',
  spark: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.5c.5 5 3.6 8.1 8.6 8.6-5 .5-8.1 3.6-8.6 8.6-.5-5-3.6-8.1-8.6-8.6 5-.5 8.1-3.6 8.6-8.6Z"/></svg>',
};

/** How much of each answer the chat view quotes: a short real snippet, cut at a sentence or word
 *  boundary by answerExcerpt and clamped to two lines by CSS. The names are the point of the reply;
 *  the words under them only show the AI said it. */
export const QUICK_ANSWER_CHARS = 220;
/** At most this many competitors per reply, then "+N more" (Paul, 2026-10-13). */
export const QUICK_MAX_RIVALS = 5;

const reEscape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Where a name first appears in the answer (its own word, case-insensitive, also without a trailing
 *  "Ltd" / "Limited"), or Infinity when the text never writes it. Used only to ORDER the names. */
function firstMention(text: string, variants: string[]): number {
  let best = Infinity;
  for (const v of variants) {
    const t = String(v || '').trim();
    for (const form of [t, t.replace(/\s+(?:ltd|limited)\.?$/i, '').trim()]) {
      if (form.length < 3) continue;
      const m = new RegExp(`(?<![A-Za-z0-9])${reEscape(form)}(?![A-Za-z0-9])`, 'i').exec(text);
      if (m && m.index < best) best = m.index;
    }
  }
  return best;
}

/** One reply's names in the order the AI named them: each name's first appearance in the answer text;
 *  ties and names the text never writes keep the stored order (the order extraction read them in). The
 *  client — passed only when the answer NAMED them — sits at their own first mention, or first when the
 *  text never spells them out (the verdict said named). Names are printed exactly as stored. */
export function quickReplyOrder(answerText: string, rivals: string[], businessName: string | null): Array<{ name: string; me: boolean }> {
  const text = String(answerText || '');
  const rows = rivals.map((name, i) => ({ name, me: false, at: firstMention(text, [name]), i }));
  if (businessName) {
    const at = firstMention(text, ownNameVariants(businessName));
    rows.push({ name: businessName, me: true, at: Number.isFinite(at) ? at : -1, i: -1 });
  }
  return rows.sort((a, b) => (a.at === b.at ? 0 : a.at < b.at ? -1 : 1) || (a.i - b.i)).map(({ name, me }) => ({ name, me }));
}

/** A short real snippet of one answer, or '' when nothing readable survives. Never rewritten. */
function quickSnippet(text: string, focus: string[]): string {
  const ex = answerExcerpt(text, QUICK_ANSWER_CHARS, focus);
  if (!ex) return '';
  const plain = ex.blocks.map((b) => b.text.trim()).filter(Boolean).join(' ').replace(/\s+/g, ' ');
  return plain ? `<p class="q4-snip">&ldquo;${ex.lead ? '&hellip; ' : ''}${esc(plain)}${ex.truncated ? ' &hellip;' : ''}&rdquo;</p>` : '';
}

/** The list of who one reply named. GREEN + tick = the client; RED + cross = a competitor (every
 *  competitor the same red); up to QUICK_MAX_RIVALS competitors, then "+N more". */
function quickNameList(entries: Array<{ name: string; me: boolean }>): string {
  const shown: Array<{ name: string; me: boolean }> = [];
  let rivals = 0;
  let hidden = 0;
  for (const e of entries) {
    if (e.me) { shown.push(e); continue; }
    if (rivals < QUICK_MAX_RIVALS) { shown.push(e); rivals++; } else hidden++;
  }
  if (!shown.length) return '';
  return `<ul class="q4-list">${shown.map((e) => e.me
    ? `<li class="q4-who q4-who--me"><span class="q4-ico" aria-hidden="true">&#10003;</span><span class="q4-sr">Named you: </span><span class="q4-nm">${esc(e.name)}</span></li>`
    : `<li class="q4-who q4-who--rival"><span class="q4-ico" aria-hidden="true">&#10005;</span><span class="q4-sr">Competitor: </span><span class="q4-nm">${esc(e.name)}</span></li>`).join('')}${hidden > 0 ? `<li class="q4-more">+${hidden} more</li>` : ''}</ul>`;
}

/** One reply bubble: the engine's mark and name, who it named, a short real snippet. A miss says
 *  "You weren't mentioned" in NEUTRAL grey — never red (red means a competitor). */
function quickReply(o: { engine: string; label: string; tag?: string; named: boolean | null; names: string[]; answerText: string; businessName: string; emptyNote?: string }): string {
  const kind = o.engine === 'chatgpt' ? 'gpt' : o.engine === 'ai_overview' ? 'aio' : 'gai';
  const head = `<div class="q4-reply-h">${q4Mark(o.engine)}<span class="q4-reply-n">${esc(o.label)}</span>${o.tag ? `<span class="q4-tag">${esc(o.tag)}</span>` : ''}</div>`;
  if (o.named === null) return `
          <div class="q4-reply q4-reply--${kind}">${head}<p class="q4-none">${esc(o.emptyNote ?? 'No answer')}</p></div>`;
  const list = quickNameList(quickReplyOrder(o.answerText, o.names, o.named ? o.businessName : null));
  const miss = o.named ? '' : `<p class="q4-none">You weren&rsquo;t mentioned</p>`;
  const note = o.emptyNote && !o.names.length ? `<p class="q4-none">${esc(o.emptyNote)}</p>` : '';
  const snip = quickSnippet(o.answerText, o.named ? ownNameVariants(o.businessName) : o.names);
  return `
          <div class="q4-reply q4-reply--${kind}">${head}${miss}${list}${note}${snip}</div>`;
}

/** Google AI Overview beside the two engine cards (2026-10-19): one slim chip under them, never a third
 *  percentage — the overview is display only and is not in the score. Named N of the searches where
 *  Google showed one / "No AI Overview shown" / "not recorded" (overviewChipText). */
function quickOverviewChip(h: HookReportSummary): string {
  const t = overviewTally(h.overviews ?? []);
  const inScore = h.score?.googleAiInScore === true;
  /* In the score (method 2): no "not in score" tag; Google showing none says so in grey (aioDataState 'none'). */
  const tag = inScore ? (t && t.shown > 0 ? 'In score' : '') : AI_OVERVIEW_CONTEXT_LABEL;
  return `<div class="q4-aio q4-aio--${overviewChipTone(t)}" data-aio="${aioDataState(t)}" data-in-score="${inScore}" title="${esc(overviewChipTitle(t, inScore))}">${q4Mark('ai_overview')}<span class="q4-aio-t">${esc(overviewChipText(t))}</span>${tag ? `<span class="q4-aio-n">${esc(tag)}</span>` : ''}</div>`;
}
/** The full report's chip (2026-10-19): Google AI Overview beside the ChatGPT / Gemini figures, named N of
 *  the searches that showed one. Display only, said so on the chip. */
function reportOverviewChip(t: OverviewTally | null | undefined, inScore = false): string {
  const tt = t ?? null;
  const tag = inScore ? (tt && tt.shown > 0 ? 'In score' : '') : AI_OVERVIEW_CONTEXT_LABEL;
  return `<p class="aio-chip aio-chip--${overviewChipTone(tt)}" data-aio="${aioDataState(tt)}" data-in-score="${inScore}" title="${esc(overviewChipTitle(tt, inScore))}"><span class="aio-chip-t">${esc(overviewChipText(tt))}</span>${tag ? `<span class="aio-chip-n">${esc(tag)}</span>` : ''}</p>`;
}
/** shown / none / unknown — a test hook on every overview chip. */
function aioDataState(t: OverviewTally | null): string {
  return t && t.shown > 0 ? 'shown' : overviewChipValue(t) === NO_OVERVIEW_TEXT ? 'none' : 'unknown';
}

/** The neutral card that stands where the homepage picture will go (2026-10-23). Their address and the
 *  count of what we found — nothing drawn, nothing invented. When a real capture exists it replaces this. */
function quickSiteCard(siteHost: string | null | undefined, found: number, shot: { url: string; at: string | null } | null = null): string {
  const host = String(siteHost ?? '').trim();
  const count = `<span class="q4-site-n">${found} ${found === 1 ? 'thing' : 'things'} found</span>`;
  /* THE PICTURE (2026-10-23): a real capture of their homepage, taken by fn site-shot and judged by its own page text before it was kept.
     It sits ABOVE the neutral card, so a link that fails to load leaves the plain card showing, never a broken image. The caption carries
     the DATE, because a site changes after we look. */
  if (shot && shot.url) {
    return `<div class="q4-site q4-site--shot" aria-label="Your website">
          <div class="q4-site-bar"><b></b><b></b><b></b>${host ? `<span>${esc(host)}</span>` : ''}</div>
          <div class="q4-site-pic"><img src="${esc(shot.url)}" alt="" width="1280" height="800" loading="eager" decoding="async"></div>
          <div class="q4-site-cap"><span>${esc(siteShotCaption(shot.at))}</span>${count}</div>
        </div>`;
  }
  return `<div class="q4-site" aria-label="Your website">
          <div class="q4-site-bar"><b></b><b></b><b></b>${host ? `<span>${esc(host)}</span>` : ''}</div>
          <div class="q4-site-body">
            <span class="q4-site-k">Your website</span>
            <div class="q4-site-host">${host ? esc(host) : 'Your website'}</div>
            <p class="q4-site-p">We read your site and checked how AI tools can use it.</p>
            ${count}
          </div>
        </div>`;
}

/** The six-answer report's body (2026-10-23 redesign, Paul's v3): the dark hero band with the overall figure
 *  in a ring, one white tile per engine, then WHAT WE FOUND (their site beside the issues), then one box per
 *  question — the question as a dark bar, each engine's reply listing who it named.
 *  (A "What to fix first" row was built, then REMOVED at Paul's request on 2026-10-23; src/lib/siteFixLines.ts stays, unrendered, until he says otherwise.)
 *  The caller appends the CTA and footer (renderQuickCheckFooter). */
export function renderQuickCheckReport(h: HookReportSummary, businessName: string, website: QuickWebsite, prospectOnly = false, siteHost: string | null = null, siteShot: { url: string; at: string | null } | null = null): string {
  const s = h.score;
  if (h.shape !== 'six' || !s) return renderHookSection(h, businessName);
  q4MarkSeq = 0;
  const c = hookReportCopy(h, businessName);
  const overall = quickOverallTone(s.named, s.total);
  const misses = Math.max(0, s.total - s.named);
  const method = quickMethodLine(h);

  /* ── THE HERO BAND ── the question the report answers, the verdict, the overall figure in a ring. The ring's
     arc is the real percentage (--pct), clamped; the tone of the figure keeps the report's own bands. */
  const pct = Math.max(0, Math.min(100, Math.round(s.percent)));
  const hero = `
      <div class="q4-hero2">
        <div class="q4-hero2-t">
          <h1 class="q4-hero2-h">How visible is <em>${esc(businessName)}</em> in AI search?</h1>
          <p class="q4-verdict">${esc(c.headline)}</p>${method ? `
          <p class="q4-method">${method}</p>` : ''}
        </div>
        <div class="q4-overall">
          <div class="q4-ring" style="--pct:${pct}"><b class="q4-t-${overall}">${s.percent}%</b></div>
          <span class="q4-k"><i></i>Overall AI visibility</span>
          <span class="q4-overall-s">${s.named} of ${s.total} ${plural(s.total, 'answer')} named your business</span>
        </div>
      </div>`;

  /* ── ONE WHITE TILE PER ENGINE ── plus Google AI's chip as a tile: display only unless the audit's scoring method puts it in. */
  const engines = s.perEngine.map((e) => {
    const tone = quickEngineTone(e.named, e.total);
    const p = e.total > 0 ? Math.round((e.named / e.total) * 100) : 0;
    return `
          <div class="q4-eng q4-eng--${e.engine === 'chatgpt' ? 'gpt' : 'gai'}">
            <div class="q4-eng-h">${q4Mark(e.engine)}<span>${esc(e.label)}</span></div>
            <b class="q4-eng-v${tone ? ` q4-t-${tone}` : ''}">${p}%</b>
            <span class="q4-eng-s">${e.named} of ${e.total} ${plural(e.total, 'answer')}</span>
          </div>`;
  }).join('');
  const score = `
    <section class="q4-score">${hero}
      <div class="q4-engs">${engines}
        ${quickOverviewChip(h)}
      </div>
    </section>`;

  /* ── ONE LINE ── only figures this run supports: the rival figure is DIFFERENT businesses named in the
     answers that missed (hookAudit sameBusiness); null (names withheld) or 0 → that sentence is left out. */
  const rivals = h.rivalsNamedInstead;
  const summary = misses > 0
    ? `${misses} of ${s.total} ${plural(s.total, 'answer')} didn&rsquo;t name you.${typeof rivals === 'number' && rivals > 0 ? ` ${rivals} other ${rivals === 1 ? 'business was' : 'businesses were'} named instead.` : ''}`
    : `All ${s.total} ${plural(s.total, 'answer')} named you.`;

  /* ── ONE BOX PER QUESTION ── the scored engines in score order; the Google AI Overview (when this audit
     recorded one) as a further reply marked display only — never in the score. */
  const ovs = h.overviews ?? [];
  const withheld = h.rivalsNamedInstead === null;
  const chats = h.tested.map((q, qi) => {
    const replies = s.perEngine.map((e) => {
      const pe = q.perEngine.find((x) => x.engine === e.engine);
      return quickReply({ engine: e.engine, label: e.label, named: pe ? pe.named : null, names: pe?.names ?? [], answerText: pe?.answerText ?? '', businessName });
    }).join('');
    const o = ovs.find((x) => x.questionIndex === qi && (x.state === 'shown' || x.state === 'not_shown'));
    const aio = !o ? '' : quickReply({
      engine: 'ai_overview', label: AI_OVERVIEW_LABEL, tag: s.googleAiInScore ? (o.state === 'not_shown' ? 'Left out of the score' : 'In score') : 'Shown for context · not in score',
      named: o.state === 'not_shown' ? null : !!o.named, names: o.names, answerText: o.answerText, businessName,
      emptyNote: o.state === 'not_shown' ? NO_OVERVIEW_TEXT : (!o.named && !withheld ? OVERVIEW_NO_NAMES_TEXT : undefined),
    });
    return `
      <article class="q4-chat">
        <div class="q4-chat-q"><span class="q4-qn" aria-hidden="true">${qi + 1}</span><span class="q4-sr">Question ${qi + 1}: </span>${esc(q.question)}</div>
        <div class="q4-replies">${replies}${aio}
        </div>
      </article>`;
  }).join('');

  /* ── WHAT WE FOUND ── stored findings only, worst first: High / Medium / Low, with the one line of evidence a
     content & trust issue carries ("We found: …"). Their site stands beside the list — a neutral card for now
     (quickSiteCard), the homepage picture later. The other states keep their own full-width panel. */
  const issueRows = website.state === 'issues' ? website.issues.map((i) => { const sv = QUICK_SEVERITY_CLASS[quickSeverity(i)]; return `
          <div class="q4-issue"><span class="q4-ic q4-ic--${sv}">${Q4_ICONS.page}</span><div><div class="q4-issue-t">${esc(i.title)} <span class="q4-sev q4-sev--${sv}">${QUICK_SEVERITY_WORD[quickSeverity(i)]}</span></div><p class="q4-issue-p">${esc(i.detail)}</p>${i.evidence ? `<p class="q4-issue-ev"><b>We found:</b> ${esc(i.evidence)}</p>` : ''}</div></div>`; }).join('') : '';
  const found = website.state === 'issues' ? `
      <section class="q4-found">
        <h2 class="q4-h2">What we found on your website <small>Most important first</small></h2>
        <div class="q4-split">
          ${quickSiteCard(siteHost, website.issues.length, siteShot)}
          <div class="q4-panel q4-panel--site"><div class="q4-rows">${issueRows}
          </div></div>
        </div>
      </section>`
    : website.state === 'none' ? `
      <section class="q4-panel q4-panel--site">
        <h2 class="q4-h">Your website</h2>
        <div class="q4-issue"><span class="q4-ic q4-ic--high">${Q4_ICONS.globe}</span><div><div class="q4-issue-t">${NO_WEBSITE_TITLE_HTML}</div><p class="q4-issue-p">${noWebsiteBodyHtml(prospectOnly)}</p></div></div>
      </section>`
    : website.state === 'clean' ? `
      <section class="q4-panel q4-panel--site">
        <h2 class="q4-h">Your website</h2>
        <div class="q4-issue"><span class="q4-ic q4-ic--ok">${Q4_ICONS.check}</span><div><div class="q4-issue-t">${CLEAN_SITE_TITLE_HTML}</div><p class="q4-issue-p">${CLEAN_SITE_BODY_HTML}</p></div></div>
      </section>`
    : '';

  return `
    <style>${QUICK_REPORT_CSS}</style>${score}
    <div class="q4-body">${found}
      <h2 class="q4-h2">The questions we asked <small>Who each AI named</small></h2>
      <p class="q4-sum">${summary}</p>
      <section class="q4-chats" aria-label="What each AI said">${chats}
      </section>
      <p class="q4-caveat">${esc(c.caveat)}</p>
    </div>`;
}

/** The six-answer report's closing band (2026-10-11 restyle): the SAME buttons, links, form and locked
 *  guarantee sentence every report prints, set as cards on the dark Findable band. The caller builds the
 *  buttons (startBtn / requestCallBtn — the call form POSTs exactly as before) and passes them in. */
export function renderQuickCheckFooter(o: {
  pitch: boolean; startBtn: string; requestCallBtn: string; waHref: string; promiseHtml: string;
  businessName: string; dateLabel: string; measuredOnHtml: string; noteHtml: string;
}): string {
  return `
    <footer class="q4-foot">${o.pitch ? `
      <div class="q4-foot-cta">
        <h3>Want to be the one AI names?</h3>
        <div class="cta-actions">
          ${o.startBtn}
          ${o.requestCallBtn}
          <a class="cta-btn wa" href="${o.waHref}" target="_blank" rel="noopener noreferrer">Ask me anything</a>
        </div>
        <a class="cta-site" href="${esc(REPORT_SITE_URL)}" target="_blank" rel="noopener noreferrer">See how it works at findable.live &rarr;</a>
      </div>
      ${o.promiseHtml ? `<div class="q4-foot-card q4-foot-promise"><span class="foot-k">Your guarantee</span><p class="cta-promise">${o.promiseHtml}</p></div>` : ''}` : ''}
      <div class="q4-foot-grid">
        <div class="q4-foot-card"><span class="foot-k">Prepared for</span><span class="foot-v">${esc(o.businessName)}</span></div>
        <div class="q4-foot-card"><span class="foot-k">Report date</span><span class="foot-v">${esc(o.dateLabel)}</span></div>
        <div class="q4-foot-card"><span class="foot-k">Measured on</span><span class="foot-v">${o.measuredOnHtml}</span></div>
      </div>
      <div class="q4-foot-brand"><span class="foot-brand">Findable<span class="foot-dot">.</span></span><a class="foot-cta" href="${esc(REPORT_SITE_URL)}" target="_blank" rel="noopener noreferrer">findable.live</a></div>
      <div class="foot-note">${o.noteHtml}</div>
    </footer>`;
}

/* The six-answer report's own stylesheet — rendered INSIDE this report only, so no other report's
   bytes change. 2026-10-11 restyle (Paul): near-black band top and bottom (#101114, never navy), a warm
   cream page (#f7f5f1) between, white cards, Findable yellow (#fcc933) for the names named instead.
   ⛔ NO BLUE ANYWHERE on this report, the Gemini mark included. */
const QUICK_REPORT_CSS = `
  :root{color-scheme:light}
  body{background:#eeece6}
  .sheet{max-width:960px;background:#eeece6;box-shadow:none}
  .q4-head,.q4-score,.q4-body,.q4-foot,.q4-chat-q{-webkit-print-color-adjust:exact;print-color-adjust:exact}
  .q4-head{background:#eeece6;color:#101114;padding:20px 24px 14px;display:flex;justify-content:space-between;align-items:flex-end;gap:12px 24px;flex-wrap:wrap}
  .q4-wm{font-size:30px;font-weight:800;letter-spacing:-.035em;line-height:1;color:#101114}
  .q4-wm span{color:#fcc933}
  .q4-sub{margin-top:6px;font-size:10.5px;font-weight:700;letter-spacing:.24em;text-transform:uppercase;color:#5d5e63}
  .q4-meta{display:flex;gap:18px}
  .q4-meta-i{display:flex;flex-direction:column;gap:1px}
  .q4-meta-i + .q4-meta-i{border-left:1px solid #d5d2c9;padding-left:18px}
  .q4-meta-k{font-size:10.5px;color:#5d5e63}
  .q4-biz,.q4-date{font-size:15px;font-weight:700;color:#101114}
  .q4-score{padding:0 24px 4px}
  .q4-hero2{background:#101114;color:#fff;border-radius:20px;padding:22px 26px;display:grid;grid-template-columns:1fr auto;gap:18px 24px;align-items:center}
  .q4-hero2-h{margin:0 0 8px;font-size:30px;line-height:1.1;letter-spacing:-.02em;font-weight:800}
  .q4-hero2-h em{font-style:normal;color:#fcc933}
  .q4-verdict{margin:0;font-size:16px;font-weight:700;color:#fff}
  .q4-method{margin:8px 0 0;font-size:10px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:#fcc933;opacity:.9}
  .q4-overall{display:flex;flex-direction:column;align-items:center;text-align:center;gap:6px}
  .q4-ring{width:132px;height:132px;border-radius:50%;background:conic-gradient(#fcc933 calc(var(--pct) * 1%),#34363c 0);display:grid;place-items:center;position:relative}
  .q4-ring::before{content:"";position:absolute;inset:13px;border-radius:50%;background:#101114}
  .q4-ring b{position:relative;font-size:34px;font-weight:900;letter-spacing:-.05em;line-height:1}
  .q4-k{display:flex;align-items:center;gap:8px;font-size:11px;font-weight:800;letter-spacing:.16em;text-transform:uppercase;color:#dcdde0}
  .q4-k i{width:10px;height:10px;border-radius:3px;background:#fcc933;display:inline-block}
  .q4-overall-s{font-size:12.5px;color:#bdbec3}
  .q4-t-red{color:#ff6b75} .q4-t-amber{color:#ffbe3d} .q4-t-green{color:#4ade80}
  .q4-engs{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin:12px 0 0}
  .q4-eng{background:#fff;border:1px solid #e0ddd4;border-radius:16px;padding:12px 14px;display:flex;flex-direction:column;justify-content:center;gap:2px}
  .q4-eng-h{display:flex;align-items:center;gap:10px;font-size:13.5px;font-weight:700;color:#101114}
  .q4-eng-h .q4-mk{width:28px;height:28px}
  .q4-eng-v{font-size:28px;font-weight:900;letter-spacing:-.04em;line-height:1.1;margin-top:4px;color:#101114}
  .q4-eng-v.q4-t-red{color:#c81e2b} .q4-eng-v.q4-t-amber{color:#9a6200} .q4-eng-v.q4-t-green{color:#15803d}
  .q4-eng-s{font-size:12.5px;color:#5d5e63}
  .q4-aio{background:#fff;border:1px solid #e0ddd4;border-radius:16px;padding:12px 14px;display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;font-size:13px;color:#101114;min-width:0}
  .q4-aio .q4-mk{width:28px;height:28px}
  .q4-aio-t{font-weight:800;font-size:15px}
  .q4-aio--named .q4-aio-t{color:#15803d} .q4-aio--not_named .q4-aio-t{color:#5d5e63}
  .q4-aio-n{font-size:12px;color:#5d5e63;flex-basis:100%}
  .q4-mk{display:inline-flex;align-items:center;justify-content:center;flex:none;border-radius:50%;width:22px;height:22px;vertical-align:middle}
  .q4-mk svg{width:62%;height:62%;display:block}
  .q4-mk--gpt{background:#0d0d0d;box-shadow:inset 0 0 0 1px rgba(255,255,255,.18)} .q4-mk--gpt svg{fill:#fff}
  .q4-mk--gai{background:#fff;box-shadow:inset 0 0 0 1px #e2e0da} .q4-mk--gai svg{width:70%;height:70%}
  .q4-body{background:#eeece6;padding:18px 24px 8px}
  .q4-sr{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
  .q4-h2{margin:0 0 10px;font-size:21px;font-weight:800;letter-spacing:-.02em;color:#101114;display:flex;justify-content:space-between;align-items:baseline;gap:6px 12px;flex-wrap:wrap}
  .q4-h2 small{font-size:12.5px;font-weight:400;color:#5d5e63;letter-spacing:0}
  .q4-found{margin:0 0 22px}
  .q4-split{display:grid;grid-template-columns:1fr 1.15fr;gap:16px;align-items:stretch}
  .q4-site{background:#fff;border:1px solid #e0ddd4;border-radius:18px;overflow:hidden;display:flex;flex-direction:column;box-shadow:0 8px 24px -14px rgba(16,17,20,.35)}
  .q4-site-bar{display:flex;align-items:center;gap:5px;padding:9px 12px;background:#efeeea}
  .q4-site-bar b{width:9px;height:9px;border-radius:50%;background:#cfcdc7}
  .q4-site-bar span{margin-left:8px;font-size:11px;color:#5d5e63;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .q4-site-body{flex:1;display:flex;flex-direction:column;justify-content:center;gap:8px;padding:22px 20px;background:linear-gradient(135deg,#f6f4ef,#e7e4dc)}
  .q4-site-k{font-size:10.5px;font-weight:800;letter-spacing:.16em;text-transform:uppercase;color:#5d5e63}
  .q4-site-host{font-size:24px;font-weight:800;letter-spacing:-.02em;line-height:1.15;color:#101114;overflow-wrap:anywhere}
  .q4-site-p{margin:0;font-size:13.5px;color:#4f5056;max-width:34ch}
  .q4-site--shot{background:#fff}
  .q4-site-pic{aspect-ratio:16/10;background:linear-gradient(135deg,#f6f4ef,#e7e4dc);overflow:hidden}
  .q4-site-pic img{display:block;width:100%;height:100%;object-fit:cover;object-position:top left}
  .q4-site-cap{display:flex;justify-content:space-between;align-items:center;gap:8px 12px;flex-wrap:wrap;padding:9px 12px;border-top:1px solid #e0ddd4;font-size:12px;color:#5d5e63}
  .q4-site--shot .q4-site-n{align-self:auto}
  .q4-site-n{align-self:flex-start;font-size:12px;font-weight:800;background:#fde4e6;color:#b3121e;border-radius:999px;padding:3px 10px}
  .q4-sum{margin:0 0 12px;font-size:15px;font-weight:700;line-height:1.4;color:#101114}
  .q4-chats{display:grid;gap:12px}
  .q4-chat{background:#dedbd3;border:1px solid #c4c0b6;border-radius:16px;overflow:hidden;min-width:0;break-inside:avoid;page-break-inside:avoid;box-shadow:0 6px 16px -10px rgba(16,17,20,.45)}
  .q4-chat-q{margin:0;display:flex;gap:10px;align-items:center;background:#101114;color:#fff;font-size:15.5px;font-weight:700;line-height:1.35;padding:12px 14px;overflow-wrap:anywhere}
  .q4-qn{flex:none;width:26px;height:26px;border-radius:50%;background:#fcc933;color:#101114;display:inline-flex;align-items:center;justify-content:center;font-size:13px;font-weight:800}
  .q4-replies{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:8px;padding:12px}
  .q4-reply{background:#fff;border:1px solid #cfccc3;border-radius:12px;padding:9px 11px;min-width:0}
  .q4-reply-h{display:flex;align-items:center;flex-wrap:wrap;gap:6px 8px;margin:0 0 6px}
  .q4-reply-n{font-size:13.5px;font-weight:800;color:#101114}
  .q4-reply-h .q4-mk{width:22px;height:22px}
  .q4-tag{font-size:10.5px;font-weight:600;color:#5d5e63;background:#efeeea;border-radius:999px;padding:2px 8px}
  .q4-list{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:5px}
  .q4-who{display:inline-flex;align-items:center;gap:6px;font-size:12.5px;font-weight:700;line-height:1.3;padding:3px 10px 3px 5px;border-radius:999px;border:1px solid;min-width:0}
  .q4-nm{min-width:0;overflow-wrap:anywhere}
  .q4-ico{flex:none;width:16px;height:16px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;font-size:10px;font-weight:900;line-height:1;color:#fff}
  .q4-who--me{background:#e7f6ec;border-color:#b9e2c7;color:#0d5c2c}
  .q4-who--me .q4-ico{background:#15803d}
  .q4-who--rival{background:#fdecee;border-color:#f6ccd1;color:#b3121e}
  .q4-who--rival .q4-ico{background:#c81e2b}
  .q4-more{font-size:12.5px;font-weight:600;color:#5d5e63;padding:2px 2px 0}
  .q4-none{margin:0 0 6px;font-size:13px;font-weight:600;color:#5d5e63;font-style:italic}
  .q4-snip{display:none}
  .q4-caveat{margin:12px 2px 22px;font-size:12.5px;line-height:1.45;color:#5d5e63}
  .q4-panel{background:#fff;border:1px solid #e0ddd4;border-radius:18px;padding:6px 16px;margin:0 0 18px;break-inside:avoid;page-break-inside:avoid}
  .q4-split .q4-panel{margin:0}
  .q4-h{margin:10px 0 4px;font-size:12px;font-weight:800;letter-spacing:.14em;text-transform:uppercase;color:#101114;break-after:avoid;page-break-after:avoid}
  .q4-rows > div + div{border-top:1px solid rgba(16,17,20,.07)}
  .q4-issue{display:grid;grid-template-columns:36px 1fr;gap:12px;align-items:start;padding:10px 0;break-inside:avoid;page-break-inside:avoid}
  .q4-ic{width:32px;height:32px;border-radius:50%;display:flex;align-items:center;justify-content:center;flex:none;background:#efeeea;color:#55565c}
  .q4-ic svg{width:16px;height:16px}
  .q4-ic--high{background:#fde4e6;color:#b3121e} .q4-ic--med{background:#fff0cf;color:#8a5a00}
  .q4-issue-t{font-size:14.5px;font-weight:800;color:#101114;line-height:1.35}
  .q4-sev{display:inline-block;margin-left:6px;font-size:9.5px;font-weight:800;letter-spacing:.1em;text-transform:uppercase;padding:2px 7px;border-radius:999px;vertical-align:2px;background:#efeeea;color:#55565c}
  .q4-sev--high{background:#fde4e6;color:#b3121e} .q4-sev--med{background:#fff0cf;color:#8a5a00}
  .q4-issue-p{margin:3px 0 0;font-size:13px;color:#4f5056;line-height:1.45}
  .q4-issue-ev{margin:4px 0 0;font-size:12px;color:#6b6c72;line-height:1.4;overflow-wrap:anywhere} .q4-issue-ev b{color:#101114;font-weight:700}
  .q4-foot{background:#101114;color:#d4d5d9;padding:26px 28px 22px}
  .q4-foot-cta h3{margin:0 0 16px;font-size:26px;font-weight:800;letter-spacing:-.02em;color:#fff}
  .q4-foot .cta-actions{display:flex;flex-wrap:wrap;gap:10px;margin:0 0 14px}
  .q4-foot .cta-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;font-size:14px;font-weight:700;padding:11px 18px;border-radius:10px;text-decoration:none;line-height:1.2}
  .q4-foot .cta-btn.start{background:#fcc933;color:#101114}
  .q4-foot .cta-btn.call{background:#fff;color:#101114;border:1px solid transparent;font-family:inherit;cursor:pointer}
  .q4-foot .cta-btn.wa{background:transparent;color:#fff;border:1px solid rgba(255,255,255,.4)}
  .q4-foot .cta-site{display:inline-block;font-size:13.5px;font-weight:600;color:#fcc933;text-decoration:none;margin:0 0 18px}
  .q4-foot-card{background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.09);border-radius:14px;padding:12px 16px;min-width:0}
  .q4-foot-promise{margin:0 0 12px}
  .q4-foot-promise .cta-promise{margin:4px 0 0;padding:0;border:0;font-size:13px;line-height:1.5;color:#d4d5d9;max-width:none}
  .q4-foot .foot-k{display:block;font-size:10.5px;letter-spacing:.11em;text-transform:uppercase;color:#9c9da3}
  .q4-foot .foot-v{display:block;margin-top:3px;font-size:13.5px;font-weight:600;color:#fff;overflow-wrap:anywhere}
  .q4-foot-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin:0 0 18px}
  .q4-foot-brand{display:flex;align-items:baseline;justify-content:space-between;padding-top:14px;border-top:1px solid rgba(255,255,255,.10)}
  .q4-foot .foot-brand{font-size:19px;font-weight:800;letter-spacing:-.02em;color:#fff}
  .q4-foot .foot-dot{color:#fcc933}
  .q4-foot .foot-cta{font-size:13.5px;font-weight:600;color:#fcc933;text-decoration:none}
  .q4-foot .foot-note{margin-top:10px;font-size:12px;line-height:1.5;color:#9c9da3;max-width:62ch;padding:0;border:0}
  @media (max-width:760px){
    .q4-split{grid-template-columns:1fr}
    .q4-engs{grid-template-columns:1fr 1fr}
    .q4-aio{grid-column:1/-1}
  }
  @media (max-width:640px){
    .q4-head{padding:16px 16px 12px;align-items:flex-start}
    .q4-wm{font-size:26px}
    .q4-meta{gap:12px}
    .q4-meta-i + .q4-meta-i{padding-left:12px}
    .q4-score{padding:0 12px 2px}
    .q4-hero2{grid-template-columns:1fr;padding:18px}
    .q4-hero2-h{font-size:25px}
    .q4-overall{align-items:flex-start;text-align:left}
    .q4-ring{width:112px;height:112px}
    .q4-ring::before{inset:11px}
    .q4-ring b{font-size:28px}
    .q4-site-host{font-size:19px}
    .q4-h2{font-size:19px}
    .q4-body{padding:16px 12px 4px}
    .q4-sum{font-size:15px}
    .q4-chat-q{font-size:14.5px}
    .q4-replies{grid-template-columns:1fr;padding:10px}
    .q4-panel{padding:4px 14px;border-radius:16px}
    .q4-foot{padding:22px 16px 18px}
    .q4-foot-cta h3{font-size:22px}
    .q4-foot .cta-actions{flex-direction:column}
    .q4-foot .cta-btn{width:100%;min-height:44px}
    .q4-foot .cta-actions form{display:block !important;width:100%}
    .q4-foot-grid{grid-template-columns:1fr}
  }
  @media print{
    .sheet{max-width:none}
    .q4-head{padding:14px 22px 10px}
    .q4-score{padding:0 18px 2px}
    .q4-hero2{padding:16px 20px}
    .q4-body{padding:14px 18px 2px}
    .q4-chats{gap:10px}
    .q4-replies{grid-template-columns:repeat(3,minmax(0,1fr))}
  }
`;


/* ════════════════════════════════════════════════════════════════════════════════════════════════
   ONE PLAIN-ENGLISH LINE UNDER THE ENGINE CARDS (paid summary only).

   ⛔ IT IS NOT A SCORE, A GRADE OR A RANKING, AND IT MUST NOT BECOME ONE. It says which engine names
   the business more often and roughly how far apart the two are — nothing else. No "good", no
   "poor", no letter, no band name, no promise, and no number the cards above do not already show.
   ⛔ THREE BANDS AND A FLOOR. That is the entire rule. A finer scale would be inventing precision
   the measurement does not carry: the noise band on this product is already 5 percentage points
   (NOISE_BAND_PP), so a sentence that distinguished a 9-point gap from an 11-point one would be
   describing noise in words.
   ⚠️ LABELS COME FROM THE DATA. The sentence names whichever engines were actually measured, so a
   report with different engines reads correctly without a change here.
   ⚠️ Fewer than two engines → NO SENTENCE. There is nothing to compare, and "visibility is similar
   across 1 engine" is a sentence about nothing.
   ════════════════════════════════════════════════════════════════════════════════════════════════ */

/** Gap in percentage points below which two engines are described as similar. */
export const READING_SIMILAR_PP = 10;
/** Gap at or above which the difference is called "much stronger" rather than "stronger". */
export const READING_STRONG_PP = 25;
/** At or below this on BOTH engines, the honest sentence is about both, not about the gap. */
export const READING_LOW_PCT = 10;

/** The one interpretation line, or "" when there is nothing honest to say. */
export function engineVisibilitySentence(
  engines: Array<{ label: string; pct: number }>,
): string {
  if (!engines || engines.length < 2) return "";
  const sorted = [...engines].sort((a, b) => b.pct - a.pct);
  const hi = sorted[0];
  const lo = sorted[sorted.length - 1];
  /* The floor first: when nothing is showing up anywhere, the gap between two small numbers is not
     the story and leading with it would overstate the stronger engine. */
  if (hi.pct <= READING_LOW_PCT) {
    return "The business has limited visibility across both measured engines.";
  }
  const gap = hi.pct - lo.pct;
  if (gap < READING_SIMILAR_PP) {
    return `Visibility is currently similar across ${hi.label} and ${lo.label}.`;
  }
  if (gap < READING_STRONG_PP) {
    return `Visibility is somewhat stronger in ${hi.label} than in ${lo.label}.`;
  }
  return `Visibility is much stronger in ${hi.label} than in ${lo.label}.`;
}

const SIX_ANSWER_HOOK_USES_QUICK_LAYOUT = false;

/** `sixAnswerQuickLayout` overrides SIX_ANSWER_HOOK_USES_QUICK_LAYOUT for one render: the tests that fence the preserved
 *  Concept 4 page pass true; production never passes it. */
export function renderReportHtml(d: AiAuditReportData, opts: { sixAnswerQuickLayout?: boolean } = {}): string {
  const type = d.businessType.trim() || "business like yours";
  /* THE QUICK AI VISIBILITY CHECK (2026-09-26): a complete six-result hook gets the short,
     percentage-first layout (renderQuickCheckTop); an incomplete one gets a notice with no figure.
     Both drop the long "the fix" section so the page stays one to two pages. Every other report,
     version-1 hooks included, renders exactly as before. */
  const sixComplete = d.hook?.shape === 'six' && !!d.hook.score;
  /* 2026-11-03 (Paul): a complete six-answer hook renders in the FREE CHECK's long layout again; the
     short Concept 4 page is switched off for it. The code stays (renderQuickCheckReport is exported
     and tested); flipping this constant is the whole way back. */
  const quick = (opts.sixAnswerQuickLayout ?? SIX_ANSWER_HOOK_USES_QUICK_LAYOUT) && sixComplete;
  const quickIncomplete = !sixComplete && d.hookIncomplete === true;
  /* CONCEPT 4 owns the page only where the quick layout actually renders: a complete six-answer hook
     that is neither still measuring nor waiting on the name check (those two branches come first and
     keep the ordinary band + explainer). */
  const concept4 = quick && !!d.hook && !d.measuring && !d.nameNotJudgeable;
  /* "an electrician", not "an Electricians": businessType is stored plural on most audits. The quick
     report uses the WhatsApp templates' own singulariser; every other report is unchanged. */
  const quickTradeCheck = quick || quickIncomplete ? articleTrade(d.businessType) : null;
  const quickTrade = quickTradeCheck && quickTradeCheck.ok ? quickTradeCheck.value.toLowerCase() : null;
  /* hasRivals gates every clause that mentions competitors: with no rival names measured, saying
     they "get the rest" is a claim about data we do not have. */
  const v = heroVerdict(d.named, d.total, d.questionsAsked ?? 0);

  // ── Gut-punch: a clean SUMMARY of the worst answer, with the competitors AI named
  //    instead. Never the raw AI paragraph.
  /* ══ "WHO AI NAMED" — AN AUDIT-WIDE SUMMARY, CONSISTENT WITH THE HEADLINE ══════════════════
     ⛔ THIS REPLACED A SINGLE-QUESTION QUOTE BOX (the old "What AI actually said"). That box quoted
     ONE question that pickGutPunch chose PRECISELY BECAUSE the business was not named in it — so on
     a client named X times it sat two inches under the "named X times" headline saying "wasn't
     named", which read as cherry-picking and lost trust (Wilson's, and the reason David flagged it).
     The fix is to state the WHOLE audit, using the SAME numbers as the hero (d.named / d.total), so
     the two cannot disagree.
     ⚠️ THE "nothing is shown twice" REASONING IS SPENT ON THE CLIENT DOCUMENT (2026-09-12). It used
     to be safe to keep this summary short because the per-question detail followed on page 2; that
     detail is now operator-only, so on a prospect report THIS BOX IS THE ONLY PER-QUESTION-ADJACENT
     statement there is. Do not thin it further without replacing what it says.
     ⚠️ The audit-wide competitor leaders line is KEPT (it was the good part) with its counts, and
     the denominator is stated so the reader can size it. */
  let gutbox = "";
  {
    const leaders = (d.topCompetitors ?? []).filter((c) => c.name && c.count > 0);
    const qCount = d.questionsAsked ?? 0;
    /* ⛔ "INSTEAD" ONLY WHEN THEY WERE GENUINELY NOT NAMED (Paul, 2026-09-16). The heading and the
       firms line both used to say "instead" for every judgeable audit — so a business named 5 of 6
       read "Who AI named INSTEAD" directly above "AI named <them> 5 times", which contradicts itself
       and reads as the tool ignoring its own measurement. "Instead of you" is only true when the
       count is zero; when they were named at all, the firms were named ALONGSIDE them, not instead.
       nameNotJudgeable already suppresses it (we make no "instead of you" claim we can't support). */
    const saysInstead = !d.nameNotJudgeable && d.named === 0;
    // Same figures as the hero headline — reinforces it, never contradicts it.
    /* ⛔ THE SECOND PLACE THAT ASSERTED "AI never named you", AND IT HAD TO MOVE WITH THE HERO.
       Withholding the headline and leaving this box saying it four inches lower fixes nothing —
       the reader meets the same false claim, just later. When the name cannot be judged this
       states only what IS measured: which firms AI named. Note it does not say "instead", because
       "instead of you" is the very claim we are refusing to make. */
    const namedLine = d.nameNotJudgeable
      ? `We can&rsquo;t put a number on how often AI named <b>${esc(d.businessName)}</b> until a person checks it`
      : d.named > 0
      ? `AI named <b>${esc(d.businessName)}</b> <b>${d.named}</b> time${d.named === 1 ? "" : "s"}${d.total > 0 ? ` out of ${d.total} answers` : ""}`
      : `AI never named <b>${esc(d.businessName)}</b>${d.total > 0 ? ` &mdash; not once across ${d.total} answers` : ""}`;
    let body = `${namedLine}.`;
    if (leaders.length > 0) {
      /* ⛔ THE ORDER, NOT THE ARITHMETIC (Paul, 2026-09-14). This printed "53×, 42×, 41×" after each
         firm. Second and third differed by ONE mention — a gap well inside the noise this product
         already refuses per-question claims over (MIN_CELLS_FOR_QUESTION_CLAIM, NOISE_BAND_PP), so
         the numbers asserted a margin between the second and third firm that the data does not
         support. "then" carries the one thing that IS real — that this is a ranking rather than a
         list — without claiming a distance.
         ⚠️ THE DENOMINATOR STAYS. Without it "named most often" could be three mentions, and the
         reader has no way to size the claim. It is the count that survives, because it is the one
         doing honest work.
         ⚠️ The counts themselves are untouched upstream: they still decide WHICH three firms are
         named here and in what order (auditReport's `ranked`). Only the rendering changed. */
      const chips = leaders.map((c) => `<span class="rv">${esc(c.name)}</span>`);
      const list = chips.length === 1
        ? chips[0]
        : chips.join(", then ");
      const denom = d.competitorMentions && d.competitorMentions > 0
        ? ` &mdash; from ${d.competitorMentions} competitor mentions across ${qCount} question${qCount === 1 ? "" : "s"}`
        : "";
      body += ` The firms AI named most often${saysInstead ? " instead" : ""} were ${list}${denom}.`;
    }
    /* ⛔ THE POINTER IS GATED ON THE SAME CONDITION AS THE PAGES IT POINTS AT, AND THAT MATTERS
       MORE THAN IT LOOKS. It was gated on the DATA existing (`questionBreakdown?.length > 0`) while
       the pages it names are now gated on `internal` — two different conditions for one promise, so
       a prospect report would carry "listed on the next page" with no next page. A sentence that
       names a thing must be true or absent; there is no third option on a document we send. */
    const pointer = d.internal === true && (d.questionBreakdown?.length ?? 0) > 0
      ? ` <span class="gb-more">Every question, and how often AI named you in each, is listed on the next page.</span>`
      : "";
    gutbox = `
    <section class="gutbox">
      <div class="gb-eyebrow">${saysInstead ? "Who AI named instead" : "Who AI named"}</div>
      <p class="gb-sum">${body}${pointer}</p>
    </section>`;
  }


  /* THE HOOK REPORT'S OWN WEBSITE SLOT (2026-09-21). A hook audit never buys the paid SEO scan
     (SEO_SCAN_PURPOSES excludes it), so this covers the same two cases `seoSlot` does for every
     other report — real findings, or no website at all — but with the old baseline PDF's card
     treatment (below) instead of the ordinary report's unboxed .fault list. A clean or
     never-completed crawl renders NOTHING, same rule as every other report type: Paul's original
     "a site that couldn't be fetched yields no faults" silence, restored (a brief reassurance line
     was tried here and reverted the same day — it read as a claim worth making on its own). */
  /* ── "I HAD A LOOK AT YOUR WEBSITE TOO" (2026-09-22) ──────────────────────────────────────────
     The deep-crawl findings, after the AI evidence card, with their proof. When there is evidence
     this block leads and the existing dot list follows INSIDE THE SAME SECTION — two separate
     website sections one after the other would read as the report saying the same thing twice.
     ⛔ NO EVIDENCE → THIS RENDERS NOTHING AND hookCrawlSection BELOW IS EXACTLY WHAT IT WAS. Every
     report whose crawl predates Phase 1, ran shallow, or found nothing is byte-identical to
     yesterday's — which is the contract for shipping this without a backfill. */
  const evidenceItems = (d.siteEvidence ?? []).slice(0, MAX_REPORT_EVIDENCE);
  const evidenceSection = evidenceItems.length ? `
    <!-- DEEP-CRAWL EVIDENCE: what was found on the prospect's own site, each with the bytes it was
         read from. The proof is the point — it is what the prospect can go and check. -->
    <section class="seo">
      <div class="sec-eyebrow">Your website</div>
      <div class="sec-title">I had a look at your website too</div>
      <div class="seo-body">${evidenceItems.map(renderEvidenceItem).join("")}${
        (d.crawlFaults && d.crawlFaults.length) ? `
        <ul class="seo-findings" style="margin-top:14px">${d.crawlFaults.map((f) => `
          <li class="find">
            <span class="find-dot" style="background:${f.minor ? "var(--amber)" : "var(--red)"}"></span>
            <span class="find-body"><b class="find-title">${esc(f.title)}</b> <span class="find-detail">${esc(f.detail)}</span></span>
          </li>`).join("")}
        </ul>` : ""}
      </div>
    </section>` : "";

  const hookCrawlSection = evidenceSection ? evidenceSection
    : (d.crawlFaults && d.crawlFaults.length) ? `
    <!-- WEBSITE ISSUES, hook layout — the same card treatment page 1/3 of the old baseline PDF
         uses ("Website issues we can fix": bordered card, dot + bold lead-in + detail), not the
         ordinary report's unboxed .fault list. Reused classes (.seo/.find*), no new CSS. -->
    <section class="seo">
      <div class="sec-eyebrow">Your website</div>
      <div class="sec-title">Website issues we can fix</div>
      <div class="seo-body">
        <ul class="seo-findings">${d.crawlFaults.map((f) => `
          <li class="find">
            <span class="find-dot" style="background:${f.minor ? "var(--amber)" : "var(--red)"}"></span>
            <span class="find-body"><b class="find-title">${esc(f.title)}</b> <span class="find-detail">${esc(f.detail)}</span></span>
          </li>`).join("")}
        </ul>
      </div>
    </section>`
    : d.hasWebsite === false ? noWebsiteSection(d.prospectOnly === true)
    /* ⛔ SILENCE, NOT REASSURANCE (2026-09-21, Paul — reverting the previous session's "we also
       checked your website" line). A clean crawl or one that never completed both render nothing:
       the earlier reassurance text read as a claim worth making on its own, when it isn't one. */
    : "";

  /* ── THE QUICK CHECK'S WEBSITE SECTION (2026-09-26) ────────────────────────────────────────────
     The older report's "Website issues we can fix" card, capped at QUICK_MAX_WEBSITE_ISSUES so a
     prospect reads the strongest few, not a crawl dump. Deep-crawl evidence first (it carries proof),
     then the crawl-check faults, each as ISSUE + one plain sentence. No raw bytes on this page.
     ⛔ NOTHING INVENTED. No findings and a crawl that COMPLETED (siteChecked) → a truthful line that
     nothing technical was found. No completed crawl → nothing. No website → the build-one slot. */
  const QUICK_MAX_WEBSITE_ISSUES = 5;
  const quickIssues = ([
    ...(d.siteEvidence ?? []).flatMap((e) => {
      const copy = EVIDENCE_REPORT_COPY[e.kind];
      return copy ? [{ title: copy.title, detail: copy.why, minor: false, kind: e.kind }] : [];
    }),
    /* ⛔ NOT THE GENERIC "NO STRUCTURED DATA" LINE (Paul, 2026-10-06): absence of schema alone is not a
       defensible reason AI did not name someone (tested negative, CLAUDE.md §5), so it never takes a
       slot on the prospect hook report. Excluded FIRST, before the cap; nothing is added to replace it.
       Misleading schema still qualifies — it arrives as deep-crawl evidence (schema_wrong_domain) above.
       Every other surface keeps the line: this filter is the quick report's alone. */
    ...(d.crawlFaults ?? []).filter((f) => !isGenericSchemaGap(f)).map((f) => ({ title: f.title, detail: f.detail, minor: !!f.minor, kind: f.kind })),
    /* THE CONTENT & TRUST ISSUES (2026-10-11): ranked with the technical ones by severity — the faults and
       evidence above keep their place at the top of each tier, so "AI can't reach your site" still leads.
       robots.txt's own block is not said twice beside a real fetch that was refused. */
    ...(d.contentIssues ?? [])
      .filter((c) => !(c.kind === 'robots_blocks_ai' && (d.crawlFaults ?? []).some((f) => f.kind === 'search_blocked')))
      .map((c) => ({ title: c.title, detail: c.why, minor: c.severity !== 'high', severity: c.severity, evidence: c.evidence, kind: c.kind })),
  ] as QuickIssue[]).filter((x, i, all) => all.findIndex((y) => y.title.trim().toLowerCase() === x.title.trim().toLowerCase()) === i)
    .map((x, i) => ({ x, i, rank: QUICK_SEVERITY_RANK[quickSeverity(x)] }))
    .sort((a, b) => a.rank - b.rank || a.i - b.i).map((r) => r.x)
    .slice(0, QUICK_MAX_WEBSITE_ISSUES);
  /* Concept 4 (2026-10-06) draws these as "Website issues we found" — serious → High, minor → Medium.
     The four states and their order are unchanged from the section this replaced: findings, else no
     website, else a COMPLETED crawl that found nothing, else nothing at all. */
  const quickWebsite: QuickWebsite = quickIssues.length ? { state: 'issues', issues: quickIssues }
    : d.hasWebsite === false ? { state: 'none' }
    : d.siteChecked === true ? { state: 'clean' }
    : { state: 'unknown' };

  /* WHAT WE FOUND ON YOUR WEBSITE (2026-11-03, Paul). The free-check layout's website block: the crawl
     findings in plain English, at most five (quickIssues is already ranked, de-duplicated and capped).
     The "may make it harder" words are added HERE at render time, never stored, and the page never
     says a finding is the reason AI did not name them. No findings -> no section (no website and no
     completed crawl both reach here as an empty list). */
  const websiteFindingsSection = quickIssues.length ? `
    <section class="why" style="border-top:1px solid var(--line)">
      <div class="sec-eyebrow">Your website</div>
      <div class="sec-title">What we found on your website</div>
      <p style="margin:0 0 18px;max-width:70ch;font-size:14px;line-height:1.55;color:var(--muted)">We read your site the way ChatGPT and Gemini do. These things may make it harder for AI to recommend you.</p>
      ${quickIssues.map((f) => `
      <div class="fault">
        <div class="fault-dot${f.minor ? " fault-dot--minor" : ""}"></div>
        <div>
          <div class="fault-t">${esc(f.title)}</div>
          <p class="fault-p">${esc(f.detail)}</p>
        </div>
      </div>`).join("")}
    </section>` : "";

  /* THE WEBSITE SLOT. A PAID BASELINE keeps its graded Apify SEO — the deliverable it bought (Paul,
     2026-09-16: do not strip it). Every other report shows the free crawl-check faults instead; a
     no-website lead gets the "we'll build you one" slot; otherwise nothing. */
  const seoSlot = d.seo
    ? (d.seoStyle === 'issues' ? seoIssuesSection(d.seo) : d.seoStyle === 'pack' ? seoPackSection(d.seo, d.seoAfter ?? null) : seoSection(d.seo))
    : quickIssues.length ? websiteFindingsSection
    : d.hasWebsite === false ? noWebsiteSection(d.prospectOnly === true)
    : "";

  /* ── ONE REAL AI ANSWER, RECREATED (2026-09-16, Paul) ─────────────────────────────────────────
     ONE engine — the one that did NOT name them (pickGutPunch, scored engines only) — with its
     OFFICIAL mark in the header and as the avatar, the exact real question, and a NUMBERED LIST of
     the real firms it named instead (names only; we don't store descriptions and a clipped clause
     reads worse). Renders only when a not-named answer carries firms; the callout is true by
     construction. Withheld on the still-measuring and name-not-judgeable paths. */
  const gp = d.gutPunch;
  const chatCard = (gp && gp.answer && gp.answer.trim() && gp.businesses && gp.businesses.length)
    ? `
    <section class="chatcard">
      <div class="cc-head">
        <span class="cc-brand">${engineMark(gp.engineLabel)}${esc(gp.engineLabel)}</span>
        <span class="cc-date">${esc(d.generatedAtLabel)}</span>
      </div>
      <div class="cc-body">
        <div class="cc-q">${esc(gp.question)}</div>
        <div class="cc-arow">
          ${engineAvatar(gp.engineLabel)}
          <div class="cc-a">
            <p class="cc-atext">${esc(gp.answer)}</p>
            <ol class="cc-list">${gp.businesses.map((b) => `<li><b>${esc(b)}</b></li>`).join("")}</ol>
          </div>
        </div>
      </div>
      <div class="cc-callout"><span class="cc-bang">!</span>${esc(d.businessName)} wasn&rsquo;t mentioned in this search.</div>
    </section>`
    : "";

  /* ── THE OTHER QUESTIONS (2026-09-16, Paul) ───────────────────────────────────────────────────
     Under the card, the rest of the questions we asked — one row each, a marker per scored engine.
     GREEN = named, RED = not named (Paul's correction), grey dash = that engine didn't answer. Same
     questionBreakdown the internal pages use, shown here as a compact two-marker client view; the
     question the card already shows is excluded so nothing reads twice. */
  /* ⛔ THE TWO SCORED ENGINES, NAMED ONCE. These labels were already written out by hand in the
     question table below; the paid summary needs the same pair, and two hand-written copies of
     "which engines count" in one function is the shape that drifts. SCORED_ENGINES itself lives in
     auditReport.ts, which imports THIS file for its types, so importing it back would be circular —
     hence one local constant rather than a second literal. */
  const SCORED_LABELS = ["ChatGPT", "Gemini"] as const;

  /* ══ PAID BASELINE / REMEASUREMENT — THE PERCENTAGE-FIRST TOP ═══════════════════════════════════
     A paying client opens this asking one question: where do I stand. So the first thing on the page
     is the answer as a percentage, then the same answer split by engine.

     ⛔ IT REPLACES THE HERO AND THE CHAT CARD, FOR THESE TWO REPORT KINDS ONLY. The hero leads with
     a COUNT ("39 times you showed up") and the chat card recreates ONE engine answering ONE question
     — both are right for a prospect, who needs the finding to land vividly, and both bury the thing
     a client already knows they want. Every other report type keeps them (see `paidSummary`).
     ⛔ EVERY FIGURE IS DERIVED FROM THE PAYLOAD THIS DOCUMENT ALREADY RENDERS — d.pct, d.named,
     d.total and d.perEngine, the same numbers the rest of the report uses. Nothing is recomputed on
     a different rule, so the top and the detail cannot disagree, and nothing is hardcoded.
     ⛔ AN ENGINE WITH NO MEASURED ANSWERS IS OMITTED, NOT SHOWN AS 0%. A zero percent card claims we
     asked and it never named them; an engine that never answered is a different fact, and printing
     the first when the second is true is the "absent value falling through as a real one" rule.
     ⚠️ Percentages are computed per engine rather than read from the row: ReportEngineRow carries
     named/total only. Rounded the same way d.pct is, so 1 of 60 reads 2% in both places. */
  const paidSummarySection = (() => {
    /* The engine identity class. Matched on the label the payload already carries. */
    const engClass = (label: string) => label === "ChatGPT" ? "gpt" : label === "Gemini" ? "gem" : "";
    if (!d.paidSummary || d.measuring || d.nameNotJudgeable) return "";
    const engines = (d.perEngine ?? [])
      .filter((e) => (SCORED_LABELS as readonly string[]).includes(e.label) && e.total > 0)
      .map((e) => ({ label: e.label, named: e.named, total: e.total, pct: Math.round((e.named / e.total) * 100) }));
    const cards = engines.map((e) => `
        <div class="pv-card ${engClass(e.label)}">
          <div class="pv-card-label">${engineMark(e.label)}${esc(e.label)}</div>
          <div class="pv-card-pct">${e.pct}%</div>
          <div class="pv-card-sub">${e.named} of ${e.total}</div>
        </div>`).join("");
    /* The working-out line: the same components the hero used to print, so nothing is lost from the
       page — only demoted below the number it explains. */
    const working = d.questionsAsked && d.enginesUsed
      ? `${d.questionsAsked} question${d.questionsAsked === 1 ? "" : "s"} &times; ${d.enginesUsed} AI engine${d.enginesUsed === 1 ? "" : "s"}${(d.measurementRuns ?? 1) > 1 ? ` &times; ${d.measurementRuns} asks each` : ""}`
      : "";
    const reading = engineVisibilitySentence(engines);
    return `
    <!-- PAID ${d.paidSummary.toUpperCase()} SUMMARY: percentage-first. Replaces the hero + chat card. -->
    <section class="pv">
      <div class="pv-pill">${d.paidSummary === "remeasure" ? "Remeasurement" : "Baseline"}</div>
      <div class="pv-overall">
        <div class="pv-eyebrow">Overall AI visibility</div>
        <div class="pv-pct">${d.pct}%</div>
        <div class="pv-sub">${d.named} of ${d.total} measured ${plural(d.total, "answer")}${working ? ` &middot; ${working}` : ""}</div>
      </div>
      ${cards ? `<div class="pv-cards">${cards}</div>` : ""}
      ${reportOverviewChip(d.overview, d.googleAiInScore === true)}
      ${reading ? `<p class="pv-read">${esc(reading)}</p>` : ""}
    </section>
    <div class="pv-split"></div>`;
  })();

  /* 🔴 THE EXCLUSION EXISTS TO STOP A REPEAT, SO IT ONLY APPLIES WHERE THERE IS ONE.
     On a prospect report the chat card prints one question in full and the table then leaves it out
     so nothing reads twice — correct, and all the questions are still on the page: the table plus
     the card. The PAID branch renders no chat card, and for its first two days it kept filtering
     anyway, so the chosen question appeared NOWHERE. MCLocksmiths' client report showed 19 rows for
     a 20-question frozen baseline (found 2026-09-22 on the live document).
     ⛔ AND THE VICTIM WAS ARBITRARY, which is what made it hard to see. pickGutPunch reads the queue
     rows in the order they arrive, and all 60 of MCL's rows carry just 3 distinct created_at values
     (20 tied per run). Postgres returns ties in whatever order it likes, so the dropped question
     changed between renders of the same report — three reproductions gave three different victims.
     ⚠️ A paid report shows every question in questionBreakdown, always. The count a client can check
     against their own frozen set is the one thing this table exists to be. */
  const qOther = d.paidSummary
    ? (d.questionBreakdown ?? [])
    : (d.questionBreakdown ?? []).filter((q) => !gp || q.question !== gp.question);
  const engNamed = (q: NonNullable<typeof d.questionBreakdown>[number], label: string): boolean | null => {
    const e = q.perEngine?.find((pe) => pe.label === label);
    if (!e || !e.ran) return null;
    const n = typeof e.named === "number" ? e.named : (e.named ? 1 : 0);
    return n > 0;
  };
  const qMark = (v: boolean | null) => v === null
    ? `<span class="qm qm-na" title="didn&rsquo;t appear">&ndash;</span>`
    : v ? `<span class="qm qm-yes" title="named">&check;</span>`
        : `<span class="qm qm-no" title="not named">&times;</span>`;
  /* ⚠️ THE HEADING CHANGES WITH THE SHAPE ABOVE IT, and only the heading. On a paid report there is
     no chat card, so no question has been shown yet and "the OTHER questions" would be answering a
     question the reader was never asked. The rows, the markers and the data are identical. */
  /* Google AI Overview column (2026-10-11): only on an audit that RECORDED overviews (some question
     shows one or says none was shown), so every older report keeps its two columns. Display only:
     the note under the table says it is not counted. */
  const aioOf = (q: NonNullable<typeof d.questionBreakdown>[number]) => q.perEngine?.find((pe) => pe.label === AI_OVERVIEW_ROW_LABEL);
  /* Always shown since 2026-10-19 (Paul: "AI Overview everywhere"); a search the audit holds nothing
     about reads "–", like an engine that did not answer. */
  const aioRecorded = true;
  const aioMark = (q: NonNullable<typeof d.questionBreakdown>[number]): string => {
    const a = aioOf(q);
    if (a && a.ran) return qMark(engNamed(q, AI_OVERVIEW_ROW_LABEL));
    if (a && (a.notShown ?? 0) > 0) return `<span class="qm qm-none" title="${NO_OVERVIEW_TEXT}">none</span>`;
    return qMark(null);
  };
  /* Google AI Overview's own answer under the row (2026-10-19), folded: only where one was captured, quoted
     as captured (aiOverview.ts readable text, never a word written), labelled Google AI Overview. */
  const aioText = (q: NonNullable<typeof d.questionBreakdown>[number]): string => {
    const ans = (aioOf(q)?.overviewAnswers ?? []).slice(0, 3);
    if (!ans.length) return "";
    return `<details class="qrow-aio-ans"><summary>${esc(AI_OVERVIEW_LABEL)} said</summary>${ans.map((a) => `<p>&ldquo;${esc(a.full || a.text)}&rdquo;</p>`).join("")}</details>`;
  };
  const questionsList = qOther.length ? `
    <section class="qlist">
      <div class="sec-eyebrow">${d.paidSummary ? "Question by question" : "The other questions we asked"}</div>
      ${d.paidSummary ? "" : reportOverviewChip(d.overview, d.googleAiInScore === true)}
      <div class="qrow qrow-head"><span class="qrow-q"></span>${SCORED_LABELS.map((l) => `<span class="qrow-e">${l}</span>`).join("")}${aioRecorded ? `<span class="qrow-e qrow-aio">AI Overview</span>` : ""}</div>
      ${qOther.map((q) => `<div class="qrow"><span class="qrow-q">${esc(q.question)}</span>${SCORED_LABELS.map((l) => `<span class="qrow-e">${qMark(engNamed(q, l))}</span>`).join("")}${aioRecorded ? `<span class="qrow-e qrow-aio">${aioMark(q)}</span>` : ""}</div>${aioText(q)}`).join("")}
      ${aioRecorded ? `<p class="qlist-note">Google AI (Google&rsquo;s own AI answer) ${d.googleAiInScore ? 'is counted in the score wherever Google showed one; a search with none is left out, never counted against you.' : 'is shown for context and is not counted in this report&rsquo;s score.'} &ldquo;none&rdquo; = ${NO_OVERVIEW_TEXT} for that search; &ldquo;&ndash;&rdquo; = not recorded.</p>` : ""}
    </section>` : "";

  /* 🔴 THE NAME REFUSAL — IT REPLACES THE HERO. Paul's words, 2026-09-15, and the phrasing is his
     for two stated reasons worth keeping: it LEADS WITH THE NAME rather than with what we cannot
     do (an earlier draft read as blaming their name for our problem), and it says "an automated
     check can't" rather than "we cannot" — because a person CAN tell, it just takes a person.
     ⛔ DO NOT DEMOTE THIS TO A CAVEAT UNDER THE NUMBER. A true sentence below a false headline is
     still a false headline, and the headline this replaces was "AI never named X — not once across
     6 answers" for a business whose name we had no way to find. */
  const nameCheckSection = `
    <!-- NAME NOT JUDGEABLE: the hero and the named figure are withheld. See nameNotJudgeable. -->
    <section class="namecheck">
      <div class="sec-eyebrow">Before we show you a number</div>
      <div class="sec-title">We&rsquo;re checking this one by hand.</div>
      <p>Your business name is made of the same words as your trade and your town, so an automated check can&rsquo;t tell a mention of you apart from a mention of the search itself. We check this one by hand before we send it.</p>
    </section>`;

  const shareFoot = d.shareUrl ? ` &middot; <a href="${esc(d.shareUrl)}">View online</a>` : "";

  // Purpose-drawn inline icons for the "What we do" steps — one per step, 2px stroke,
  // consistent weight, brand blue (currentColor inherits var(--blue) from the tile).
  // 1 · Give AI a page to quote → stacked page cards (a page per service, per town).
  const icListed = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8V6a2 2 0 0 1 2-2h9"/><rect x="8" y="8" width="12" height="12" rx="2"/><line x1="11" y1="12" x2="17" y2="12"/><line x1="11" y1="16" x2="15" y2="16"/></svg>`;
  // 2 · Structure your info → a schema/node graph (structured data engines can read).
  const icStruct = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="5" r="2.4"/><circle cx="5.5" cy="18.5" r="2.4"/><circle cx="18.5" cy="18.5" r="2.4"/><line x1="11" y1="7.1" x2="6.6" y2="16.4"/><line x1="13" y1="7.1" x2="17.4" y2="16.4"/></svg>`;
  // 3 · Get you named → an answer bubble with a star (AI naming you in its reply).
  const icNamed = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5v9A1.5 1.5 0 0 1 18.5 16H9l-4 4V5.5Z"/><path d="M12 7.3l1.15 2.33 2.57.37-1.86 1.81.44 2.56L12 13.17l-2.3 1.2.44-2.56-1.86-1.81 2.57-.37Z"/></svg>`;

  // Findable f-mark favicon: blue bg, yellow PATH-DRAWN lowercase "f" (hooked top + crossbar),
  // white dot lower-right. Path-based (NOT SVG <text>) so it renders everywhere - some crawlers
  // don't render <text> in favicons. Carries its own brand mark so the report never falls back to
  // the site-root /favicon.ico (a stale Lovable asset).
  const favicon = "data:image/svg+xml," + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="#101114"/><path d="M20 8.5 Q14 8.5 14 13.5 L14 24.5 M9.5 14.8 H18.5" fill="none" stroke="#ffd23f" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="23" cy="22.5" r="2.4" fill="#fff"/></svg>',
  );

  // Personalised one-tap contact links. encodeURIComponent for the URL params (spaces, hyphen,
  // apostrophe, &), then esc() for HTML-attribute safety. Single-param each → no & separator.
  // Addresses come from REPORT_CONTACT_* at the top of this file — one place to change.
  const emailHref = esc(`mailto:${FINDABLE_CONTACT_EMAIL}?subject=${encodeURIComponent(`AI Visibility - ${d.businessName}`)}`);
/* 🔴 THE TRADE/TOWN CTA SUBJECT WAS DELETED WITH THE OLD CTA (2026-09-12) — and the MEASUREMENTS
     behind it are kept here because the next CTA that names a trade will need them, and they cost
     real reports to learn:
       · `businessType` is stored PLURAL on 649 of the 778 audits that carry one — 83%. So
         `${article(t)} ${t}` printed "a Locksmiths in Ashby-de-la-Zouch" on four reports in five,
         on the line that asks for the sale. Dropping the article reads correctly either way.
       · The test that worked: `/[^s]s$/i.test(t) || /ing$/i.test(t)` — the `ing$` clause catches
         "mobile valeting", where "a mobile valeting" is wrong; `ss` is excluded so "business" keeps
         its article. Residual, stated: "hospitality" still takes one, 2 of 778.
       · businessType may be "" and locationText is absent on older payloads, so all four
         combinations had to be written out, ending in a real sentence ("a business like yours"),
         never an interpolated gap.
     ⛔ DELETED RATHER THAN LEFT UNUSED. The new copy names neither trade nor town, so ctaTrade,
     ctaTown, pluralTrade, tradePhrase and ctaSubject all became unreferenced — and `noUnusedLocals`
     is off, so nothing would have said so. This file has already paid for that once: it kept
     IMPORTING FINDABLE_GUARANTEE and rendering it nowhere for ten days. Knowledge belongs in a
     comment; code that runs and is read by nothing does not.
     ⚠️ `article()` (line ~182) is UNTOUCHED and still used by the explainer at the top. */
  /* ⛔ THE GET-STARTED BUTTON, AND IT IS A PRICE GUARD AS MUCH AS A LINK (wired 2026-09-03).
     `offerUrl` is /onboarding/<slug>/?lead=<leadId>, and the `?lead=` is what makes
     offerPriceForLead quote the FOUNDER price - without it that same flow charges the full price.
     So an absent url renders NO BUTTON rather than falling back to the bare site: a button that
     silently costs the customer more is worse than no button. Same rule the old offer block had.

     ⛔ `showOffer === true`, STRICTLY. It is false once amount_paid > 0, so a paying
     customer is never invited to start again, and undefined (a caller that does not set it, e.g.
     an operator preview) shows nothing rather than guessing.

     🔴 WHY IT IS HERE AT ALL: outreach's audit_result_hook sends people to their report, and all
     16 leads it has been sent to opened it - 16 of 16. The report is where a clicker actually
     lands, so this is the door for them, and it needs no change to the Meta-approved template.
     ⚠️ It does NOT name a price. The pitch block was deliberately stripped from this document on
     2026-09-02; the price belongs on the onboarding page, which states it. */
  const startUrl = (d.offerUrl ?? "").trim();
  /* SIX-ANSWER QUICK REPORT ONLY (Paul, 2026-10-06): the primary button names the outcome, not the
     price — "Improve AI visibility" — and goes to the SAME onboarding link. Every other report keeps
     "Get started — £99". The price is still stated where it is binding: the guarantee line below and
     the onboarding flow itself. */
  const startLabel = concept4 ? "Improve AI visibility" : "Get started &mdash; &pound;99";
  /* ⛔ A prospect-only country (Australia) never gets the sign-up button, whatever showOffer says. */
  const startBtn = d.showOffer === true && d.prospectOnly !== true && startUrl
    ? `<a class="cta-btn start" href="${esc(startUrl)}" target="_blank" rel="noopener noreferrer">${startLabel}</a>`
    : "";
  if (d.showOffer === true && !startUrl) {
    console.warn("[report] get-started button omitted: no per-lead onboarding url (no lead_id, or the site origin is not configured)");
  }

  /* ⛔ REQUEST A CALL — a FORM POST, never a link. POST so link-prefetchers and messaging-app
     crawlers cannot fire it (an email side-effect on a GET would spam Paul). The only field is the
     audit id already in the report URL; the endpoint derives the business name + phone server-side
     and always emails Paul — the prospect cannot inject content or a recipient. request-call dedupes
     to one email per lead per 24h. No auditId/endpoint (e.g. the in-app preview) → no button. */
  const requestCallBtn = (d.auditId && d.requestCallUrl)
    ? `<form method="POST" action="${esc(d.requestCallUrl)}" style="margin:0;display:inline"><input type="hidden" name="audit" value="${esc(d.auditId)}"><button type="submit" class="cta-btn call">Request a call</button></form>`
    : "";

  const waHref = esc(`https://wa.me/${FINDABLE_CONTACT_WHATSAPP}?text=${encodeURIComponent(`Hi, this is ${d.businessName} - I saw my AI visibility report and I'm interested.`)}`);
  /* "Measured on" names what the page measured (2026-10-11): Gemini by its own name again, and Google AI
     Overview only on an audit that recorded overviews (display only, never scored). */
  const measuredOnHtml = d.hook?.overviews?.length ? "ChatGPT, Gemini and Google AI" : "ChatGPT &amp; Gemini";
  const footNoteHtml = d.paidSummary
    ? "A snapshot of where you stand today. After we make changes we ask the same questions again to show your before and after."
    : "A snapshot of where you stand today. If you join, we first measure a full " + BASELINE_QUESTIONS + " questions, then ask those again after the work to show your before and after.";
  /* THE SIX-ANSWER REPORT'S OWN CLOSING BAND (2026-10-11 restyle): the same buttons, form, links and locked
     guarantee sentence, as cards on the dark band. Every other report keeps the .cta + .site-foot below. */
  const quickFooter = concept4 ? renderQuickCheckFooter({
    pitch: !(d.hidePitch || d.paidSummary), startBtn, requestCallBtn, waHref,
    /* No guarantee card for a prospect-only country: the locked sentence names the £99 (renderQuickCheckFooter drops an empty one). */
    promiseHtml: d.prospectOnly === true ? '' : esc(REPORT_PROMISE_TEXT),
    businessName: d.businessName, dateLabel: d.generatedAtLabel, measuredOnHtml, noteHtml: footNoteHtml,
  }) : "";

  // ── QUESTION-BY-QUESTION DETAIL (page 2) — every question asked, whether AI named the business,
  //    and the real rival firms it named instead. A clean addition; the first-page summary above is
  //    untouched. Omitted entirely when the payload carries no breakdown (older/market payloads).
  /* The breakdown is its OWN sequence of page-sheets AFTER page 1 (not crammed onto one). Each
     chunk is a full themed .sheet (blue band + cards), so on screen they read as distinct client
     pages and in print each starts a fresh A4. QUESTIONS_PER_PAGE keeps a card from ever splitting
     across a break — a card lives wholly inside one sheet. A 20-question Full Measurement naturally
     runs to several pages; a small quick audit is one. */
  const qb = d.questionBreakdown ?? [];
  const QUESTIONS_PER_PAGE = 3; // cards are taller now (per-engine block); keep a page uncrowded
  const qChunks: typeof qb[] = [];
  for (let i = 0; i < qb.length; i += QUESTIONS_PER_PAGE) qChunks.push(qb.slice(i, i + QUESTIONS_PER_PAGE));

  /* THE SAME WAVE HEADER + FOOTER AS PAGE 1 — reused verbatim so every breakdown page is a full
     branded report page (Paul's ask). Byte-identical to page 1's inline band/footer below. */
  const waveBand = (meta: string) => renderWaveBand(meta);
  const siteFooter = renderSiteFooter({
    businessName: d.businessName,
    metaHtml: `Findable &middot; AI Visibility Audit &middot; ${esc(d.generatedAtLabel)}${shareFoot}`,
    note: "A snapshot of where you stand today. After we&rsquo;ve made changes we ask these questions again, alongside others, to show your before &amp; after.",
  });

  // One engine's row inside a question card: name → named X of R (across runs) → who → sources.
  const engineRow = (e: NonNullable<(typeof qb)[number]['perEngine']>[number]): string => {
    if (!e.ran) {
      /* Google AI Overview on a new audit: the queue recorded that Google showed none — a result,
         said as one. Anything else (and every old audit) keeps "Didn't appear". */
      const none = (e.notShown ?? 0) > 0 ? NO_OVERVIEW_TEXT : e.label === AI_OVERVIEW_ROW_LABEL ? NOT_RECORDED_TEXT : 'Didn&rsquo;t appear';
      return `<div class="qb-eng"><div class="qb-eng-head"><span class="qb-eng-name">${esc(e.label)}</span><span class="qb-eng-empty">${none}</span></div></div>`;
    }
    // named is a COUNT now (across runs); older payloads carried a boolean.
    const namedN = typeof e.named === 'number' ? e.named : (e.named ? 1 : 0);
    const outOf = e.ranCount ?? 1;
    const state = namedN > 0
      ? `<span class="qb-badge yes sm">Named you ${namedN} of ${outOf}</span>`
      : `<span class="qb-badge no sm">Not named${outOf > 1 ? ` (0 of ${outOf})` : ''}</span>`;
    /* ⛔ TWO FIGURES, BECAUSE THEY ARE TWO DIFFERENT THINGS. The stored `named` is "in the answer
       prose OR in a matching source title", so one number hid the difference between AI writing
       about the business and AI merely citing its website. Both are derived from stored data
       (auditReport.ts), so they cost nothing and exist on every historical audit.

       🔴 THIS LABEL SAID "RECOMMENDED" UNTIL 2026-08-30, AND THAT WAS AN OVERCLAIM ON A
       CLIENT-FACING DOCUMENT. The number it prints is `nameMatches(answer_text, businessName)` —
       presence of the name in the answer text. NOTHING in the codebase judges tone, endorsement or
       whether a competitor was preferred in the same sentence: there is no such signal on
       AiEngineResult, and the only tone-ish code (`isDamningSentence`) picks which sentence to QUOTE
       and makes no judgement about the client. So a business listed neutrally, or listed and then
       passed over in favour of a rival, was reported to that business as "Recommended".
       ⛔ THE COUNT IS UNCHANGED — this is the label only. `e.recommended` still comes from the same
       derivation and the header total still comes from the stored `named`. Renaming was the whole
       fix: the measurement was always honest, the word on top of it was not.
       ⚠️ UPDATE 2026-09-15: the sentence above about nameMatches now describes the FALLBACK only.
       The count comes from cellNamed() (namedSignal.ts), which prefers the model's own reading of
       the answer where extract-competitors has recorded one. That does NOT make the label
       "Recommended" honest again — self_named answers "is this business presented as an option",
       which is still presence-as-a-candidate and not endorsement. Do not rename it back.
       ⚠️ A REAL endorsement measure needs an LLM judgement per answer and is deliberately NOT built
       here. If it is ever added it must be a NEW field with its own name — never by quietly
       re-pointing this label at a different number, which is how the overclaim happened.

       ⚠️ The connector "in" is dropped from this half only: "Named in the answer in 2 of 3" reads
       as a stutter. The cited half keeps its wording verbatim, as asked.
       ⚠️ CITED IS PRINTED EVEN WHEN IT IS ZERO. "Cited as a source in 0 of 3" is a real finding —
       hiding it would let a reader assume it was simply not measured. Older payloads carry neither
       field; those fall back to the single badge exactly as before, so there is no second label
       path to keep in step (unlike the "Others named:" rename, which had two). */
    const split = (e.recommended != null || e.cited != null)
      ? `<div class="qb-eng-line qb-split">`
        + `<span class="qb-split-i"><b>Named in the answer</b> &mdash; ${e.recommended ?? 0} of ${outOf}</span>`
        + `<span class="qb-split-i"><b>Cited as a source</b> in ${e.cited ?? 0} of ${outOf}</span>`
        + `</div>`
      : '';
    /* An engine that RAN but does not feed the question total is said so plainly, so its count can
       never look like it should have been added to the header.
       🔴 THIS RENDERS ON REAL REPORTS: AI Overview IS being scraped again — measured live
       2026-08-29, it returned on 14 of 20 questions of ABLM's audit — even though several comments
       in this repo still say it is "no longer scraped". Its counts sit outside SCORED_ENGINES, so
       without this note a card reads as though its engine rows should add up to the header and
       don't. `counted !== false` keeps older payloads, which carry no flag, exactly as they were. */
    const uncounted = (e.ran && (e as { counted?: boolean }).counted === false)
      ? `<span class="qb-uncounted">not counted in the total above</span>` : '';
    const rivals = e.rivals.length
      /* ⛔ "OTHERS NAMED", NOT "NAMED" — the list is competitors-ONLY and the client is removed from
         it upstream, by extract-competitors (its prompt plus the cleanNames self-filter), so this
         renderer never receives the client's own name and could not show it. Labelled "Named:" it
         read as "everyone AI named", which contradicts the badge beside it: a client saw
         "Named you 2 of 3" next to a list they were absent from. Label only — the counts, the data
         and the exclusion itself are unchanged. */
      ? `<div class="qb-eng-line"><span class="qb-rlabel">Others named:</span> ${e.rivals.map((r) => `<span class="qb-chip">${esc(r)}</span>`).join(" ")}</div>`
      /* 🔴 THREE CAUSES, THREE SENTENCES. This was one line - "No businesses named." - for every
         empty rival list, and on a real prospect's document it sat directly under "Named in the
         answer - 1 of 1" (Hazlewood Locksmiths, 2026-09-02: two of its three occurrences). The report
         claimed the business was named and then that nobody was.
         The list is competitors-ONLY and always has been, so this sentence was never about "all
         businesses" - the POSITIVE label was corrected to "Others named:" for exactly this reason and
         the empty state was left behind. The same overclaim, in the opposite direction.
         ⛔ AND IT MUST NOT ASSERT WHAT WE DO NOT KNOW. An empty kept-list means one of:
           · names withheld because the run's list could not be trusted (namesWithheld),
           · AI returned names and every one was filtered out as junk (rivalsRaw > 0),
           · AI genuinely named nobody else (rivalsRaw === 0).
         Only the third is "nobody else was named". Older payloads carry no rivalsRaw and fall back to
         the scoped wording without claiming a cause. */
      : d.namesWithheld
        ? `<div class="qb-eng-line"><span class="qb-none">Competitor names withheld &mdash; this run&rsquo;s list could not be verified.</span></div>`
        /* 🔴 "COULD NOT BE VERIFIED" IS GONE AND CANNOT RECUR (2026-09-02). It existed because the
           renderer re-filtered the stored names and could end up with none, so it had to say why without
           claiming nobody was named. That filter is removed: `rivals` IS the stored list, cleaned once
           when the audit ran, so "AI returned names and we rejected them all" is no longer a state this
           document can be in.
           ⚠️ Withholding remains, because it is a different fact: a run whose stored list is provably junk
           has its names suppressed wholesale (competitorCleaning.ts), and saying so is honest. */
          : `<div class="qb-eng-line"><span class="qb-none">No other businesses named.</span></div>`;
    const sources = e.citations.length
      ? `<div class="qb-eng-line"><span class="qb-slabel">Sources:</span> ${e.citations.map((c) => `<a class="qb-cite" href="${esc(c.url)}" target="_blank" rel="noopener noreferrer nofollow">${esc(c.domain)}</a>`).join(" ")}</div>`
      : `<div class="qb-eng-line"><span class="qb-none">No sources cited.</span></div>`;
    /* Google AI Overview (2026-10-19): Google's own answer, quoted as captured (spaces restored, Google's
       controls cut, never a word written — aiOverview.ts). Only on the overview row; one block per distinct
       answer across runs, at most three; the whole overview behind "Read the full overview". */
    const aioAnswers = (e.overviewAnswers ?? []).slice(0, 3).map((a) => {
      const lead = a.text || a.full.slice(0, 420);
      const more = a.full && a.full.length > lead.length + 20;
      return `<div class="qb-aio-ans"><span class="qb-aio-k">${esc(AI_OVERVIEW_LABEL)} said</span>&ldquo;${esc(lead)}${a.truncated || more ? " &hellip;" : ""}&rdquo;${more ? `<details><summary>Read the full overview</summary>${esc(a.full)}</details>` : ""}</div>`;
    }).join("");
    return `<div class="qb-eng"><div class="qb-eng-head"><span class="qb-eng-name">${esc(e.label)}</span>${state}${uncounted}</div>${split}${rivals}${sources}${aioAnswers}</div>`;
  };

  // INTERNAL-ONLY winnability chip + the numbers behind it. Rendered only when d.internal === true,
  // so it can never appear on the client's report (render-audit-report never sets internal).
  /* ⛔ 'ALREADY NAMED' leads this map because it now outranks every other verdict: a question the
     client already wins is reported as won, never graded as a content target. */
  const WIN_LABEL: Record<string, string> = { named: 'ALREADY NAMED', wide_open: 'WIDE OPEN', locked: 'LOCKED', informational: 'INFORMATIONAL', unclear: 'UNCLEAR' };
  const winBlock = (w: NonNullable<(typeof qb)[number]['winnability']>): string => {
    const mix = w.sourceMix;
    const mixStr = mix.total > 0 ? `sources ${mix.authority} info / ${mix.business} business${mix.other ? ` / ${mix.other} other` : ''}` : 'no sources';
    return `<div class="qb-win win-${esc(w.label)}">
      <span class="qb-win-chip">${esc(WIN_LABEL[w.label] ?? w.label)}</span>
      <span class="qb-win-why">${esc(w.reason)}</span>
      <span class="qb-win-nums">${w.distinctFirms} distinct firm${w.distinctFirms === 1 ? '' : 's'} · top in ${w.topFirmCells}/${w.totalCells} answers · ${mixStr}</span>
    </div>`;
  };

  const qCard = (q: (typeof qb)[number]): string => {
    // Overall badge (headline-consistent): "Named you X of Y" sums to the "named X of Y" figure.
    const nc = q.namedCount;
    const outOf = q.answers;
    /* ⛔ "NAMED IN X OF Y ANSWERS" — a COMBINED total across the engines below, and it has to say so.
       As "Named you 2 of 6" it sat directly above rows reading "0 of 3" and "2 of 3" and read as a
       contradiction, because nothing on the line said the 6 was the two engines added together.
       The arithmetic was always right: Y counts only SCORED engines that actually returned
       (auditReport.ts skips an absent engine), so 3 + 3 = 6 and 0 + 2 = 2. Wording only. */
    const badge = nc != null
      ? (nc > 0
          ? `<span class="qb-badge yes">Named in ${nc}${outOf ? ` of ${outOf} answers` : '&times;'}</span>`
          : `<span class="qb-badge no">Not named${outOf ? ` in any of ${outOf} answers` : ''}</span>`)
      : (q.namedYou ? `<span class="qb-badge yes">Named you</span>` : `<span class="qb-badge no">Not named</span>`);
    // Per-engine breakdown when present; older payloads fall back to the folded rivals/sources.
    let body: string;
    if (q.perEngine && q.perEngine.length) {
      body = `<div class="qb-engines">${q.perEngine.map(engineRow).join("")}</div>`;
    } else {
      const rivals = q.rivals.length
        /* The pre-perEngine fallback path, folded across engines — same competitors-only list and
           the same client exclusion, so it carries the same label. Kept identical to the per-engine
           row above on purpose: two labels for one meaning is how they drift apart. */
        ? `<span class="qb-rlabel">Others named:</span> ${q.rivals.map((r) => `<span class="qb-chip">${esc(r)}</span>`).join(" ")}`
        : `<span class="qb-none">No specific businesses named.</span>`;
      const cites = q.citations ?? [];
      const sources = cites.length
        ? `<span class="qb-slabel">AI&rsquo;s sources:</span> ${cites.map((c) => `<a class="qb-cite" href="${esc(c.url)}" target="_blank" rel="noopener noreferrer nofollow">${esc(c.domain)}</a>`).join(" ")}`
        : `<span class="qb-none">No sources cited.</span>`;
      body = `<div class="qb-line">${rivals}</div><div class="qb-line qb-src">${sources}</div>`;
    }
    const win = (d.internal === true && q.winnability) ? winBlock(q.winnability) : '';
    return `<li class="qb-item">
      <div class="qb-top"><span class="qb-q">&ldquo;${esc(q.question)}&rdquo;</span>${badge}</div>
      ${body}
      ${win}
    </li>`;
  };

  /* 🔴 OPERATOR-ONLY SINCE 2026-09-12 (Paul's call). These sheets used to go to every prospect and
     read as clutter on the document that asks for the sale — QUESTIONS_PER_PAGE is 3, so a
     12-question baseline added FOUR full sheets after the CTA.
     ⛔ GATED, NOT DELETED, AND THE REASON IS winBlock. The per-question winnability signal renders
     only inside these cards (`d.internal === true && q.winnability`), and it is the ONLY winnability
     view in the product — deleting the cards would have taken it with them, silently, because a
     block that renders nowhere is not a compile error. Same trap that left FINDABLE_GUARANTEE
     imported-and-unrendered for ten days.
     ⚠️ WHAT IT COSTS A PROSPECT, STATED: these cards are the ONLY place the report shows which
     SOURCES each engine read. Page 1 carries no citations at all, so a prospect report no longer
     shows them anywhere. Accepted deliberately; if that is ever reconsidered, the fix is a
     sources summary on page 1, not un-gating these pages.
     ⚠️ `internal` is set ONLY by the in-app operator preview (AiAudit.tsx). render-audit-report —
     the route a prospect actually opens — never sets it, which is the same flag that already kept
     winnability off customer documents, so this inherits a rule that was already load-bearing. */
  const questionDetail = d.internal !== true || qb.length === 0 ? "" : qChunks.map((chunk, pi) => `
    <div class="sheet qpage">
      ${waveBand(`Questions &amp; sources${qChunks.length > 1 ? ` &middot; page ${pi + 1} of ${qChunks.length}` : ""}`)}
      <section class="qbreak">
        ${pi === 0 ? `<div class="sec-eyebrow">The detail</div>
        <div class="sec-title">Every question we asked, engine by engine</div>
        <p class="qb-intro">These are the exact questions we put to the AI engines. For each one, we show what <b>ChatGPT</b>, <b>Gemini</b> and <b>Google AI</b> each said &mdash; whether they named <b>${esc(d.businessName)}</b>, who they named instead, and the sources they drew on. The engines behave differently, so telling them apart matters.</p>` : ""}
        <ul class="qb-list">
          ${chunk.map(qCard).join("")}
        </ul>
      </section>
      ${siteFooter}
    </div>`).join("");

  return stripHtmlComments(`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<!-- ⛔ NEVER INDEXABLE. This document names the prospect's COMPETITORS and their own measured
     invisibility. It appearing in a Google result would be a genuine problem for them and for us,
     and it was fully indexable until 2026-08-05: no robots meta, no X-Robots-Tag on any route.
     In the DOCUMENT rather than only on a response header, so the downloaded file and every route
     that ever serves this HTML carry it — a header only protects the route that sets it.
     noarchive/nosnippet as well as noindex: a cached copy or a snippet naming their competitors is
     the same disclosure by another name. The proxy adds the header too; belt and braces. -->
<meta name="robots" content="noindex, nofollow, noarchive, nosnippet" />
<link rel="icon" type="image/svg+xml" href="${favicon}" />
<title>AI Visibility Report &mdash; ${esc(d.businessName)}</title>
<style>
${REPORT_CHROME_CSS_CORE}

  /* One-line explainer */
  .explainer{ padding:16px 28px 4px; font-size:17px; line-height:1.4; color:var(--ink-2); font-weight:400; max-width:70ch; }
  .explainer b{ color:var(--blue); font-weight:700; }

  /* ── EMPHASIS SYSTEM (one rule, whole document) ───────────────────────────────
     Key WORDS get a consistent accent at weight 850: brand --blue for neutral/positive
     terms (.hl, .explainer b) and --red for loss/negative terms (.rv, .was) &mdash; same
     strength, colour carries the meaning. Key NUMBERS/verdicts stay at 900 in their
     severity/brand colour (hero .num, why .big/.was, SEO grade). --blue holds strong on
     BOTH --paper and the --page tint, so the accent never reads weak in any section. */
  .hl{ color:var(--blue); font-weight:700; }

  /* ══ PAID SUMMARY (baseline / remeasurement only) ═════════════════════════════════════════════
     Percentage first, and deliberately quiet: no chart, no gauge, no colour-graded band. The number
     IS the design. Reuses the report's own tokens (--ink, --muted, --line, --panel-tint, --blue-2)
     so it sits inside the existing document rather than beside it, and the engine cards use the same
     .em engine marks the chat card and the per-question rows already use.
     ⚠️ NO SEVERITY COLOUR ON THE PERCENTAGES. The hero grades its number red/amber/green because it
     is selling a problem to a prospect; a client reading their own baseline does not need their
     result shouted at them in red, and a remeasurement that moved 2 points would change colour
     without changing meaning. */
  .pv{ padding:14px 28px 6px; }
  /* The report-type pill: small, understated, and the one place the saturated brand gold appears
     here — on a hairline chip where contrast is carried by the dark text, not by the gold. */
  .pv-pill{ display:inline-block; font-size:10.5px; font-weight:900; letter-spacing:.14em;
    text-transform:uppercase; color:var(--on-gold-tint-2); background:var(--gold-tint);
    border:1px solid var(--gold-line); border-radius:999px; padding:4px 11px; }
  /* The overall result sits ON a warm panel rather than floating in white. Gold hairline, gold
     tint, and a slightly heavier left edge so the panel reads as one object. */
  .pv-overall{ margin-top:12px; background:var(--gold-tint); border:1px solid var(--gold-line);
    border-left-width:4px; border-radius:14px; padding:18px 22px 20px; }
  .pv-eyebrow{ font-size:12.5px; letter-spacing:.11em; text-transform:uppercase; color:var(--muted);
    font-weight:800; }
  /* Smaller than the first pass (92px) and warm rather than navy, but still by far the biggest
     thing on the page. #8a6d1a on #fffaeb is 4.70:1. */
  .pv-pct{ font-size:76px; line-height:.9; font-weight:900; letter-spacing:-.04em;
    color:var(--on-gold-tint); margin-top:4px; }
  /* The working-out: smaller, lighter and pushed away from the number it explains. */
  .pv-sub{ font-size:12px; line-height:1.5; color:var(--muted-2); margin-top:14px; font-weight:500; }
  .pv-cards{ display:flex; gap:14px; margin-top:14px; flex-wrap:wrap; }
  .pv-card{ flex:1 1 200px; min-width:180px; border:1px solid var(--line); border-radius:14px;
    background:var(--panel-tint); padding:15px 17px 17px; }
  /* Engine identity — tint, hairline and numeral all from the same pair. See the token note. */
  .pv-card.gpt{ background:var(--eng-gpt-tint); border-color:var(--eng-gpt-line); }
  .pv-card.gem{ background:var(--eng-gem-tint); border-color:var(--eng-gem-line); }
  .pv-card.gpt .pv-card-label, .pv-card.gpt .pv-card-pct{ color:var(--eng-gpt); }
  .pv-card.gem .pv-card-label, .pv-card.gem .pv-card-pct{ color:var(--eng-gem); }
  .pv-card-label{ display:flex; align-items:center; gap:7px; font-size:12px; font-weight:800;
    letter-spacing:.07em; text-transform:uppercase; color:var(--blue-2); }
  .pv-card-pct{ font-size:46px; line-height:1; font-weight:900; letter-spacing:-.03em; color:var(--ink); margin-top:9px; }
  .pv-card-sub{ font-size:13px; color:var(--muted-2); margin-top:5px; font-weight:500; }
  /* One plain-English line under the cards, derived from the two percentages. */
  .pv-read{ font-size:14.5px; line-height:1.55; color:var(--ink); margin-top:16px; font-weight:500; max-width:62ch; }
  /* Separation from the question table: space plus one hairline, nothing more. */
  .pv-split{ height:1px; background:var(--line); margin:26px 28px 0; }

  /* HERO &mdash; balanced two-part: big number/label on the left, the verdict on the right */
  .hero{ display:flex; align-items:stretch; gap:26px; padding:14px 28px 20px; }
  .hero-num{ display:flex; align-items:center; gap:18px; flex:0 0 auto; }
  .num{ font-size:104px; line-height:.82; font-weight:900; letter-spacing:-.04em; }
  .num.pct{ font-size:84px; }
  .num.crit,.num.low{ color:var(--red); } .num.mid{ color:var(--amber); } .num.high{ color:var(--green); }
  .num-cap{ max-width:24ch; }
  .num-cap .l1{ font-size:17px; font-weight:700; color:var(--ink); line-height:1.1; }
  .num-cap .l2{ font-size:14px; font-weight:400; color:var(--muted); margin-top:3px; }
  /* The working-out under the total: deliberately smaller and quieter than the total itself. It is
     there for the prospect who checks, not for the one who skims. */
  .num-cap .l3{ font-size:12px; font-weight:400; color:var(--muted); margin-top:2px; opacity:.85; }
  .hero-rule{ width:1px; background:var(--line); align-self:stretch; }
  .hero-verdict{ flex:1; display:flex; flex-direction:column; justify-content:center; }
  .hero-verdict .vk{ font-size:11px; letter-spacing:.12em; text-transform:uppercase; color:var(--faint); font-weight:700; margin-bottom:8px; }
  .punch-sub{ font-size:13px; line-height:1.45; color:var(--ink); margin-top:6px; font-weight:500; }
  .punch{ font-size:22px; line-height:1.2; font-weight:900; letter-spacing:-.01em; color:var(--ink); }

  /* GUT-PUNCH &mdash; a written summary of the worst answer (never the raw AI text) */
  .gutbox{ margin:0 28px 16px; padding:14px 18px; background:var(--red-tint); border-left:6px solid var(--red); border-radius:0 12px 12px 0; }
  /* Quick AI Visibility Check (six-result hook): the percentage is the hero number. The % sign is
     smaller so "100%" still sits beside its caption on a phone-width column. */
  .qc-num{ font-size:92px; white-space:nowrap; }
  .qc-pct{ font-size:.5em; font-weight:800; letter-spacing:0; margin-left:2px; vertical-align:top; position:relative; top:.12em; }
  .qc-hero .num-cap{ max-width:22ch; }
  .qc-hero .num-cap .l1{ overflow-wrap:anywhere; }
  .qc-table .qrow-q{ overflow-wrap:anywhere; }
  .qc-caveat{ font-size:12.5px; color:var(--muted); font-style:italic; margin:12px 0 0; }
  .qc-web-p{ margin:0; max-width:70ch; font-size:14px; line-height:1.55; color:var(--muted); }
  .qc-web .find-body{ overflow-wrap:anywhere; }
  @media(max-width:560px){ .qc-num{ font-size:68px; } }
  @media print{ .qc-hero,.qc-table,.qc-web,.evcard{ break-inside:avoid; page-break-inside:avoid; } }
  /* Adaptive hook hero — the missed search IS the result, so it gets the size the number used to have. */
  .hook{ padding:14px 28px 20px; }
  .hook-eyebrow{ font-size:12px; letter-spacing:.14em; text-transform:uppercase; color:var(--muted); font-weight:700; margin-bottom:8px; }
  .hook-head{ font-size:30px; line-height:1.15; font-weight:800; letter-spacing:-.01em; margin:0 0 14px; }
  .hook-head.ok{ color:var(--green, #1b7f4b); }
  /* The old pink .hook-card (a second "we asked / answered with other suggestions / wasn't named")
     was removed 2026-09-21 — the model/evidence box (.chatcard, .cc-*) directly below the heading now
     carries that narrative once, not twice. .hook-named survives for the fully-named ("ok") branch's
     lede, which never used .hook-card. Same date: the question-list/qualifier/process-count
     wording (.hook-earlier, .hook-count, .hook-tested, .hook-eng, .hook-cites) is gone along with
     the elements that used it — the report shows only the failed search now (page 1 of the old
     baseline PDF is the visual reference; it never listed every question tested either). */
  .hook-named{ font-size:14px; margin:0 0 12px; color:var(--ink); }
  /* "The verdict" — same weight/spacing as the ordinary report's hero-verdict .vk, restored here
     without needing its .hero-verdict flex-layout parent. */
  .hook-vk{ font-size:11px; letter-spacing:.12em; text-transform:uppercase; color:var(--faint); font-weight:700; margin-bottom:8px; }
  /* Labels inside the restored model/evidence box ("Question", "AI named") — small, muted, uppercase,
     matching the eyebrow treatment used elsewhere in this document. The outer "Question" label sits
     directly in .cc-body (needs .cc-q's own 18px gutter); "AI named" sits inside the padded .cc-a
     bubble, which already provides that gutter. */
  .cc-label{ font-size:11px; letter-spacing:.06em; text-transform:uppercase; color:var(--muted); font-weight:700; margin:0 18px 4px; }
  .cc-a .cc-label{ margin:0 0 4px; }
  /* The hook box's own question line — same visual weight as .cc-q's bubble, but left-aligned block
     rather than a right-aligned "user typed this" bubble (that illusion belongs to the ordinary
     report's chatCard, which still uses .cc-q unchanged). */
  .cc-q-plain{ margin:0 18px 14px; background:var(--blue-tint); color:var(--ink); font-size:15px; font-weight:600; line-height:1.4; padding:10px 14px; border-radius:10px; }
  .hook-caveat{ font-size:13px; color:var(--muted); font-style:italic; margin:6px 0 0; }
  .gb-eyebrow{ font-size:11px; letter-spacing:.12em; text-transform:uppercase; color:var(--red); font-weight:700; margin-bottom:7px; }
  .gb-sum{ margin:0 0 7px; font-size:14px; line-height:1.4; font-weight:400; color:var(--on-red-tint); }
  .gb-sum .gb-q{ color:var(--ink); font-weight:700; }
  .gb-sum .rv{ color:var(--red); font-weight:700; white-space:normal; }
  /* The mention count beside each leader. Deliberately quieter than the name: it is the evidence
     for the name, not a second thing to read. */
  .gb-sum .rvn{ color:var(--muted); font-weight:600; font-size:.85em; white-space:nowrap; }
  .gb-sum b{ color:var(--ink); font-weight:700; }
  .gb-attr{ font-size:11px; color:var(--muted); font-weight:400; }
  .gb-sum .gb-more{ color:var(--muted); font-weight:400; }

  /* QUESTION-BY-QUESTION DETAIL — each chunk is its OWN .sheet page (.qpage) with the SAME wave band
     and footer as page 1, so it reads as a distinct, fully-branded client page on screen and prints
     as a fresh A4. .qbreak is just the body inside that sheet; the sheet does the paging.
     The footer sits at the bottom; a little breathing room above it. */
  .qpage{ display:flex; flex-direction:column; }
  .qpage .qbreak{ padding:16px 28px 22px; flex:1 0 auto; }
  .qpage .site-foot{ margin-top:auto; }
  .qb-intro{ margin:0 0 16px; font-size:14px; font-weight:400; color:var(--muted); max-width:64ch; }
  .qb-intro b{ color:var(--blue); font-weight:700; }
  .qb-list{ list-style:none; margin:0; padding:0; display:flex; flex-direction:column; gap:10px; }
  .qb-item{ padding:12px 14px; background:var(--page); border:1px solid var(--line); border-radius:10px;
    break-inside:avoid; page-break-inside:avoid; }
  .qb-top{ display:flex; align-items:baseline; justify-content:space-between; gap:12px; }
  .qb-q{ font-size:14px; font-weight:700; color:var(--ink); line-height:1.35; }
  .qb-badge{ flex:0 0 auto; font-size:10px; font-weight:800; letter-spacing:.04em; text-transform:uppercase;
    padding:3px 9px; border-radius:999px; white-space:nowrap; }
  .qb-badge.yes{ background:var(--green-tint); color:var(--green); }
  .qb-badge.no{ background:var(--red-tint-2); color:var(--red); }
  .qb-line{ margin-top:8px; font-size:13px; color:var(--muted); line-height:1.9; }
  .qb-split{ display:flex; gap:14px; flex-wrap:wrap; font-size:11px; color:var(--ink); margin:2px 0 1px; }
  .qb-split-i b{ font-weight:800; }
  .qm-none{ font-size:10px; color:#8a8f98; font-weight:600; }
  .aio-chip{ display:inline-flex; flex-wrap:wrap; align-items:center; gap:4px 8px; margin:10px 0 4px; padding:4px 10px; border-radius:999px; border:1px dashed #c9ccd2; background:#f6f7f9; font-size:12px; color:#374151; }
  .aio-chip-t{ font-weight:700; }
  .aio-chip--named .aio-chip-t{ color:#15803d; } .aio-chip--not_named .aio-chip-t{ color:#b91c1c; }
  .aio-chip-n{ font-size:11px; color:#6b7280; }
  .qb-aio-ans{ margin:6px 0 0; padding:8px 10px; border-left:3px solid #d1d5db; background:#f9fafb; border-radius:6px; font-size:12px; line-height:1.55; color:#374151; }
  .qb-aio-ans summary{ cursor:pointer; color:#6b7280; font-size:11px; margin-top:4px; }
  .qb-aio-k{ display:block; font-size:10px; font-weight:700; letter-spacing:.06em; text-transform:uppercase; color:#6b7280; margin-bottom:3px; }
  .qlist-note{ font-size:11px; color:#6b7280; margin:8px 0 0; font-style:italic; }
  .qb-uncounted{ font-size:10px; color:var(--muted); font-style:italic; margin-left:6px; }
  .qb-rlabel{ font-weight:700; color:var(--ink); font-size:12px; margin-right:2px; }
  .qb-chip{ display:inline-block; background:var(--paper); border:1px solid var(--line); border-radius:999px;
    padding:2px 9px; font-size:12px; font-weight:600; color:var(--ink); }
  /* Sources row — a light divider above it separates "who" (rivals) from "where" (sources). */
  .qb-src{ margin-top:9px; padding-top:9px; border-top:1px dashed var(--line); }
  .qb-slabel{ font-weight:700; color:var(--ink); font-size:12px; margin-right:2px; }
  .qb-cite{ display:inline-block; color:var(--blue-2); font-weight:600; font-size:12px; text-decoration:none;
    border-bottom:1px solid var(--line); word-break:break-word; }
  .qb-none{ font-style:italic; color:var(--faint); }
  /* PER-ENGINE block inside a card — ChatGPT / Gemini / AI Overview told apart. Each engine is a
     sub-row with a small caps name + its own named/not badge, then who it named and its sources. */
  .qb-engines{ margin-top:10px; display:flex; flex-direction:column; gap:9px; }
  .qb-eng{ padding-top:9px; border-top:1px dashed var(--line); }
  .qb-eng:first-child{ padding-top:0; border-top:none; }
  .qb-eng-head{ display:flex; align-items:center; gap:9px; }
  .qb-eng-name{ font-size:11px; font-weight:800; letter-spacing:.05em; text-transform:uppercase; color:var(--blue); }
  .qb-eng-empty{ font-size:11px; font-style:italic; color:var(--faint); }
  .qb-badge.sm{ font-size:9px; padding:2px 7px; }
  .qb-eng-line{ margin-top:5px; font-size:12.5px; line-height:1.75; color:var(--muted); }
  /* INTERNAL winnability chip — only rendered in the operator preview (d.internal), never on the
     client document. A tinted strip so it reads as a separate, internal annotation. */
  .qb-win{ margin-top:10px; padding:8px 10px; border-radius:8px; border:1px dashed var(--line-strong);
    background:var(--panel-tint); display:flex; flex-wrap:wrap; align-items:baseline; gap:8px; }
  .qb-win-chip{ font-size:10px; font-weight:800; letter-spacing:.06em; text-transform:uppercase;
    padding:2px 8px; border-radius:999px; color:var(--on-band); }
  .win-named .qb-win-chip{ background:var(--green); }
  .win-wide_open .qb-win-chip{ background:var(--green); }
  .win-locked .qb-win-chip{ background:var(--red); }
  .win-informational .qb-win-chip{ background:var(--blue-2); }
  .win-unclear .qb-win-chip{ background:var(--faint); }
  .qb-win-why{ font-size:12px; color:var(--ink); font-weight:600; }
  .qb-win-nums{ font-size:11px; color:var(--muted); width:100%; }

  /* WHY THIS MATTERS &mdash; stakes stats, big coloured numbers, muted supporting text */
  .why{ padding:18px 28px 18px; border-top:1px solid var(--line); }
  h2{ font-size:11px; letter-spacing:.12em; text-transform:uppercase; color:var(--faint); font-weight:700; margin:0 0 16px; }
  /* Consistent phase header: tiny eyebrow + human-readable title (pain &rarr; stakes &rarr; solution) */
  .sec-eyebrow{ font-size:11px; letter-spacing:.12em; text-transform:uppercase; color:var(--faint); font-weight:700; margin:0 0 4px; }
  .sec-title{ font-size:22px; line-height:1.15; letter-spacing:-.01em; font-weight:700; color:var(--ink); margin:0 0 16px; }
  /* Solution = THE standout moment: still the biggest/heaviest title, but standard ink/black
     colour (like every other .sec-title) &mdash; it stands out via its band + size, not colour. */
  .dowe .sec-eyebrow{ color:var(--blue); }
  .dowe .sec-title{ font-size:32px; font-weight:700; color:var(--ink); margin:0 0 18px; }
  .stats{ display:grid; grid-template-columns:1fr 1fr; gap:18px; }
  .stat{ display:flex; align-items:flex-start; gap:14px; }
  .stat .big{ font-size:46px; line-height:.9; font-weight:900; letter-spacing:-.03em; color:var(--blue); }
  .stat p{ margin:0; font-size:14px; font-weight:400; color:var(--muted); }
  .stat p .was{ color:var(--red); font-weight:700; font-size:14px; }
  .why-frame{ margin:12px 0 0; font-size:17px; font-weight:700; color:var(--ink); max-width:64ch; }
  .src{ margin-top:6px; font-size:11px; font-weight:400; color:var(--faint); }

  /* WHAT WE DO &mdash; the solution reveal (the money section): a tinted full-width band with a
     heavy brand-blue top rule so it visibly BREAKS from the section above; white card inside. */
  /* STILL MEASURING — replaces the hero, "who AI named", the website slot and the fix section
     while a run is in flight. Amber, not red: nothing is wrong, it is simply not finished. */
  .measuring,.namecheck{ margin:0 28px 20px; padding:18px 22px; border:1px solid var(--amber); border-left-width:6px; border-radius:12px; background:var(--amber-tint); }
  .measuring .sec-eyebrow,.namecheck .sec-eyebrow{ color:var(--amber); }
  .measuring .sec-title,.namecheck .sec-title{ font-size:24px; font-weight:700; color:var(--ink); margin:0 0 10px; }
  .measuring p,.namecheck p{ margin:0 0 8px; font-size:14px; line-height:1.55; color:var(--muted); max-width:70ch; }
  .measuring .measuring-progress{ color:var(--ink); }
  .measuring .measuring-progress b{ font-size:16px; }
  /* THE EXPLAINER BESIDE THE THREE STEPS. The video is 1080x1920 (vertical), so it takes its own
     narrow column and the steps stack beside it; on a phone it sits above them. */
  .vid-row{ display:flex; gap:22px; align-items:flex-start; }
  .vid{ flex:0 0 196px; }
  .vid video{ display:block; width:196px; aspect-ratio:9/16; border-radius:12px; background:var(--video-bg); box-shadow:0 4px 18px rgba(15,23,42,.14); }
  .vid .vid-poster{ display:none; }
  .vid-row .steps{ flex:1; grid-template-columns:1fr; gap:14px; }
  .vid-row .steps::before{ display:none; }
  /* Icon in the first column; label, title and copy STACKED in the second. (A flex row here put
     the title in its own narrow column and wrapped it one word per line — seen in the render check.) */
  .vid-row .step{ text-align:left; display:grid; grid-template-columns:46px minmax(0,1fr); column-gap:12px; align-items:start; }
  .vid-row .step-ic{ margin:0; grid-column:1; grid-row:1 / span 3; }
  .vid-row .step-n, .vid-row .st, .vid-row .step p{ grid-column:2; }
  .dowe{ padding:22px 28px 24px; border-top:3px solid var(--blue); background:var(--page); }
  .dowe h2{ margin-bottom:14px; }
  .dowe-panel{ background:var(--paper); border:1px solid var(--line); border-radius:16px; padding:18px 22px 20px; box-shadow:0 4px 24px rgba(15,23,42,.06); }
  .dowe-lead{ font-size:17px; font-weight:700; color:var(--ink); margin:0 0 16px; max-width:64ch; }
  .steps{ position:relative; display:grid; grid-template-columns:repeat(3,1fr); gap:18px; }
  /* connecting flow line behind the three icon tiles &rarr; reads as a process */
  .steps::before{ content:""; position:absolute; top:23px; left:16.67%; right:16.67%; height:2px; background:var(--line); z-index:0; }
  .step{ position:relative; text-align:center; }
  .step-ic{ position:relative; width:46px; height:46px; margin:0 auto 13px; z-index:1; }
  .step .ic{ width:46px; height:46px; border-radius:14px; background:var(--blue-tint); color:var(--blue);
    display:flex; align-items:center; justify-content:center; }
  .step .ic svg{ width:25px; height:25px; }
  .badge{ position:absolute; top:-7px; right:-7px; width:20px; height:20px; border-radius:50%;
    background:var(--blue); color:var(--on-band); font-size:11px; font-weight:700; display:flex; align-items:center; justify-content:center;
    box-shadow:0 0 0 3px var(--paper); }
  .step-n{ font-size:11px; letter-spacing:.12em; text-transform:uppercase; color:var(--faint); font-weight:700; }
  .st{ font-size:14px; font-weight:700; color:var(--ink); margin:2px 0 5px; }
  .step p{ margin:0; font-size:14px; line-height:1.45; font-weight:400; color:var(--muted); }


  /* WEBSITE SEO &mdash; grade circles + radar + findings (all inline SVG, no chart lib).
     Its own QUIET "chapter": a subtle --page tint for depth in the alternating rhythm
     (white hero/gutbox &rarr; tinted SEO &rarr; white 'why' &rarr; the stronger solution band). Kept
     lighter than .dowe &mdash; no blue rule, no white inner card &mdash; so it never competes with
     the solution peak. The white&rarr;tint bg change is the section separator (with the crisp
     --line top edge); the following white 'why' reopens the rhythm. */
  .seo{ padding:18px 28px 18px; border-top:2px solid var(--ink); border-bottom:2px solid var(--ink); background:var(--page); }
  .seo-intro{ margin:-2px 0 12px; font-size:14px; line-height:1.45; color:var(--muted); font-weight:400; max-width:74ch; }
  .seo-intro b{ font-weight:700; } /* the SEO verdict &mdash; bold accent, same as other numbers/verdicts */
  /* Grades ROW (radar dropped to reclaim height): Overall dominant, then the three
     sub-grades as a tidy secondary row past a hairline divider. Findings sit BELOW, full
     width, so they stay tight (1&ndash;2 lines) instead of wrapping in a narrow column. */
  .seo-body{ /* block wrapper: grades row, then full-width findings */ }
  .seo-grades{ display:flex; align-items:center; gap:20px; flex-wrap:wrap; }
  .seo-grade-split{ flex:0 0 auto; width:1px; height:80px; background:var(--line-strong); opacity:.55; }
  .seo-cats{ display:flex; gap:14px; flex-wrap:wrap; }
  .gc{ margin:0; text-align:center; }
  .gc svg{ display:block; margin:0 auto; }
  .gc-lbl{ margin-top:6px; font-size:11px; font-weight:700; color:var(--muted); max-width:11ch; line-height:1.2; }
  .gc-score{ margin-top:2px; font-size:11px; font-weight:700; color:var(--ink); font-variant-numeric:tabular-nums; }
  .seo-overall{ text-align:center; }
  .seo-overall .gc-lbl{ margin-top:8px; font-size:11px; color:var(--ink); font-weight:700; letter-spacing:.02em; }
  /* FINDINGS &mdash; tight full-width rows: a severity dot + bold title + short detail on the same
     flow. No big padded cards; far less vertical space, still reads as the key takeaways. */
  .seo-findings{ list-style:none; margin:12px 0 0; padding:0; }
  .find{ display:flex; gap:9px; padding:7px 0; border-bottom:1px solid var(--line); }
  .find:first-child{ padding-top:0; }
  .find:last-child{ border-bottom:0; padding-bottom:0; }
  .find-dot{ width:8px; height:8px; border-radius:50%; margin-top:5px; flex:0 0 auto; }
  .find-body{ flex:1; }
  .find-title{ font-weight:700; font-size:14px; color:var(--ink); }
  .find-detail{ font-size:14px; font-weight:400; line-height:1.45; color:var(--muted); }

  /* ONE REAL AI ANSWER, RECREATED &mdash; a chat-style card under "Who AI named instead". A visual
     recreation of stored audit data (see chatCard in renderReportHtml), never a screenshot. */
  .chatcard{ margin:0 28px 20px; border:1px solid var(--line); border-radius:14px; background:var(--paper);
    overflow:hidden; box-shadow:0 4px 24px rgba(15,23,42,.06); }
  .cc-head{ display:flex; align-items:center; justify-content:space-between; padding:11px 18px;
    border-bottom:1px solid var(--line); background:var(--page); }
  .cc-engine{ font-size:15px; font-weight:700; color:var(--ink); }
  .cc-date{ font-size:12px; color:var(--faint); }
  /* The question, as the customer would type it &mdash; a right-aligned user bubble. */
  .cc-q{ margin:16px 18px 0 auto; max-width:82%; width:fit-content; background:var(--blue-tint);
    color:var(--ink); font-size:14px; font-weight:600; padding:10px 14px; border-radius:14px 14px 4px 14px; }
  /* The AI's answer &mdash; a left-aligned assistant bubble. */
  .cc-a{ margin:12px 18px 0; max-width:88%; background:var(--page); border:1px solid var(--line);
    border-radius:4px 14px 14px 14px; padding:12px 14px; }
  .cc-atext{ margin:0; font-size:14px; line-height:1.55; color:var(--ink-2); }
  .cc-firms{ margin-top:10px; display:flex; flex-wrap:wrap; gap:6px; }
  .cc-firms .rv{ color:var(--red); font-weight:700; font-size:13px; }
  /* The truthful callout &mdash; only ever rendered for an answer that did NOT name the business. */
  .cc-callout{ display:flex; align-items:center; gap:9px; margin:16px 18px 18px; padding:11px 14px;
    border-radius:10px; background:var(--red-tint); color:var(--red); font-size:14px; font-weight:700; }
  .cc-bang{ flex:0 0 auto; width:20px; height:20px; border-radius:50%; background:var(--red);
    color:var(--paper); font-size:13px; font-weight:800; display:flex; align-items:center; justify-content:center; }

  /* CLOSING CTA &mdash; Findable blue band with a yellow highlight */
  .cta{ background:var(--blue); color:var(--on-band); padding:20px 28px 20px; }
  .cta h3{ margin:0 0 7px; font-size:22px; font-weight:700; color:var(--on-band); letter-spacing:-.01em; }
  .cta h3 .y{ color:var(--yellow); }
  .cta p{ margin:0 0 6px; font-size:14px; font-weight:400; color:var(--on-band-muted); max-width:66ch; }
  .cta p b{ color:var(--on-band); font-weight:700; }
  .cta .close{ margin-top:10px; font-size:14px; font-weight:700; color:var(--on-band); }
  /* Contact buttons — side by side, stacking on narrow screens. On-palette (yellow + white). */
  .cta-actions{ display:flex; flex-wrap:wrap; gap:12px; margin-top:16px; }
  /* The promise, under the buttons: read after deciding to look, not competing with the heading. */
  .cta-promise{ margin:16px 0 0; padding-top:14px; border-top:1px solid rgba(255,255,255,.16);
                font-size:13px; line-height:1.55; color:var(--on-band-muted); max-width:66ch; }
  .cta-btn{ display:inline-flex; align-items:center; justify-content:center; gap:8px;
    padding:13px 22px; border-radius:10px; font-size:15px; font-weight:700; line-height:1;
    text-decoration:none; border:1px solid transparent; }
  .cta-btn.email{ background:var(--yellow); color:var(--blue); }
  /* The primary action. Own class, not .email - that name meant "Email us" and the button is gone. */
  .cta-btn.start{ background:var(--yellow); color:var(--blue); }
  .cta-btn.wa{ background:var(--on-band); color:var(--blue); }
  .cta-btn.site{ background:transparent; color:var(--on-band); box-shadow:inset 0 0 0 1.5px rgba(255,255,255,.45); }

  /* FOOTER &mdash; a distinct darker navy bar so the text is clearly readable (no blue-on-blue) */
  /* THE FOUNDER OFFER reuses .cta wholesale — same navy ground, same yellow accent, same button
     shape. These rules only add the eyebrow, the list and the guarantee panel. A hairline above it
     separates the transaction from the close without introducing a second band colour. */
  .cta.offer{ border-top:1px solid rgba(255,255,255,.16); padding-top:18px; }
  .offer-eyebrow{ color:var(--yellow); margin-bottom:6px; }
  .offer-gets{ margin-top:14px; }
  .offer-gets .offer-h{ font-size:12px; font-weight:700; letter-spacing:.06em;
    text-transform:uppercase; color:var(--on-band-muted); margin-bottom:6px; }
  .offer-gets ul{ margin:0; padding-left:18px; max-width:66ch; }
  .offer-gets li{ font-size:14px; line-height:1.55; color:var(--on-band); margin-bottom:4px; }
  .offer-gtee{ margin-top:16px; border-left:3px solid var(--yellow); padding:10px 14px;
    background:rgba(255,255,255,.06); font-size:13px; line-height:1.55; color:var(--on-band-soft);
    max-width:70ch; border-radius:0 6px 6px 0; }
  .offer-after{ margin:10px 0 0; font-size:12.5px; color:var(--on-band-muted); max-width:66ch; }
${REPORT_CHROME_CSS_FOOT}

  /* MOBILE (~phones) — the report is opened mostly on phones via a WhatsApp link. Stack the
     multi-column sections, fix the hero's non-shrinking number block, make the CTA full-width
     tappable, and reclaim width by trimming the 28px side padding. Desktop/tablet + print
     (below) are untouched. */
  @media (max-width:560px){
    .sheet{ margin:12px; }
    /* Reclaim width: 28px side padding → 18px on every full-bleed section. */
    .band{ padding-left:18px; padding-right:18px; }
    .explainer{ padding-left:18px; padding-right:18px; }
    .hero{ padding-left:18px; padding-right:18px; }
    .pv{ padding-left:18px; padding-right:18px; }
    .gutbox{ margin-left:18px; margin-right:18px; }
    .chatcard{ margin-left:18px; margin-right:18px; }
    .why{ padding-left:18px; padding-right:18px; }
    .dowe{ padding-left:18px; padding-right:18px; }
    .seo{ padding-left:18px; padding-right:18px; }
    .cta{ padding-left:18px; padding-right:18px; }
    .site-foot{ padding-left:18px; padding-right:18px; }
    /* 1 · Hero stacks: number+caption on top, verdict below; drop the vertical rule. */
    .hero{ flex-direction:column; gap:14px; }
    .hero-num{ align-items:flex-start; }
    .hero-rule{ display:none; }
    .num{ font-size:72px; } .num.pct{ font-size:60px; }
    /* 1b · Paid summary: the overall number shrinks, and the two engine cards stack into one column
       so each percentage keeps its own line rather than being squeezed side by side on a phone. */
    /* The score must not eat the viewport: at 375px a 76px numeral plus its panel already fills a
       third of the screen, so it steps down again and the panel padding tightens with it. */
    .pv-pct{ font-size:58px; }
    .pv-overall{ padding:15px 16px 17px; border-radius:12px; }
    .pv-eyebrow{ font-size:11.5px; letter-spacing:.09em; }
    .pv-sub{ margin-top:11px; }
    .pv-split{ margin-left:18px; margin-right:18px; }
    .pv-cards{ flex-direction:column; gap:12px; }
    /* ⛔ THE FLEX BASIS HAS TO BE RESET, NOT JUST THE MIN-WIDTH. A basis of 200px sizes along the
       MAIN axis, and the main axis is now the column — so each card took a 200px HEIGHT and
       rendered with a slab of dead space under "38 of 60". Caught on the 375px capture.
       ⚠️ NO BACKTICKS IN THIS COMMENT. The whole stylesheet is inside a template literal, and the
       first draft of this note quoted the shorthand in backticks — which ended the literal and broke
       the build. CLAUDE.md §3 records three previous instances; this was the fourth. */
    .pv-card{ min-width:0; flex:0 0 auto; }
    /* 2 · Fix steps → single column; hide the horizontal connector line. The video stacks above. */
    .steps{ grid-template-columns:1fr; gap:14px; }
    .steps::before{ display:none; }
    .vid-row{ flex-direction:column; align-items:center; }
    .measuring,.namecheck{ margin-left:18px; margin-right:18px; }
    /* 3 · Stakes stats → single column. */
    .stats{ grid-template-columns:1fr; }
    /* 4 · Contact buttons → stacked, full-width, comfortable tap target. */
    .cta-actions{ flex-direction:column; }
    .cta-btn{ width:100%; min-height:44px; }
    /* 6 · Hide the stray vertical grade divider when the SEO grades wrap. */
    .seo-grade-split{ display:none; }
  }

${REPORT_CHROME_CSS_PRINT}
  @media print{
    /* Audit-specific print rules ON TOP of the shared chrome print CSS above: force the section
       tints/CTA/dots to colour-print and keep the audit blocks unsplit. */
    .hero,.gutbox,.why,.dowe,.cta,.seo,.find-dot,.step .ic{
      -webkit-print-color-adjust:exact !important; print-color-adjust:exact !important; }
    .hero,.gutbox,.why,.dowe,.cta,.seo{ break-inside:avoid; }
    .steps,.stats,.seo-grades,.seo-body,.dowe-panel{ break-inside:avoid; }
    .qb-item{ break-inside:avoid; page-break-inside:avoid; }
  }

  /* ══ 2026-09-16 REDESIGN — faults section, numbered-list chat card, new CTA + footer, darker
     surfaces. Appended so it overrides the base rules above (later wins), the way the mockup did. ══ */
  .fault{display:flex;gap:12px;align-items:flex-start;padding:14px 0;border-top:1px solid var(--line)}
  .fault:first-of-type{border-top:0;padding-top:0}
  .fault-dot{width:9px;height:9px;border-radius:50%;background:var(--red);margin-top:6px;flex:0 0 9px}
  .fault-dot--minor{background:var(--amber)}
  .fault-t{font-weight:700;font-size:15px;color:var(--ink);letter-spacing:-.01em}
  .fault-p{margin:4px 0 0;font-size:13.5px;line-height:1.5;color:var(--muted);max-width:66ch}

  /* The other questions — a row each, ChatGPT + Gemini markers (green named, red not named). */
  .qlist{padding:4px 28px 18px}
  .qrow{display:flex;align-items:center;gap:10px;padding:9px 0;border-top:1px solid var(--line)}
  .qrow-head{border-top:0;padding:0 0 4px}
  .qrow-head .qrow-e{font-size:10px;letter-spacing:.06em;text-transform:uppercase;color:var(--faint);font-weight:700}
  .qrow-q{flex:1;font-size:13.5px;color:var(--ink);line-height:1.35}
  .qrow-e{width:64px;text-align:center;flex:0 0 64px}
  .qm{display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;border-radius:50%;font-size:12px;font-weight:800}
  .qm-yes{background:var(--green-tint);color:var(--green)}
  .qm-no{background:var(--red-tint-2);color:var(--red)}
  .qm-na{background:var(--blue-tint);color:var(--faint)}
  .qrow-aio-ans{margin:-2px 0 8px;font-size:12.5px;color:var(--muted)}
  .qrow-aio-ans summary{cursor:pointer;font-size:11.5px;font-weight:600;color:var(--faint)}
  @media print{ .qrow-aio-ans::details-content{content-visibility:visible;display:block} .qrow-aio-ans summary{display:none} }
  .qrow-aio-ans p{margin:6px 0 0;padding:8px 10px;border-left:3px solid var(--line);background:rgba(0,0,0,.02);border-radius:6px;line-height:1.55;max-width:72ch}
  @media(max-width:560px){.qlist{padding-left:18px;padding-right:18px}.qrow-e{width:52px;flex-basis:52px}}

  /* Chat card — official mark in the header + as the avatar, a numbered list of the real firms. */
  /* THE EVIDENCE CARD (2026-09-22). Findable's own card: no engine logo, no chat bubble, no replica
     chrome. The engine is named in text and its words sit in a quote block that is visibly a QUOTE —
     ruled left edge, italic, its own background — so nothing inside this card can be mistaken for
     something we wrote, and nothing about the card can be mistaken for a screenshot. */
  .evcard{background:var(--paper)}
  .ev-quote{margin:0 18px 4px; padding:12px 14px; border-left:3px solid var(--blue);
    background:var(--page); border-radius:0 10px 10px 0; font-size:14px; line-height:1.6;
    color:var(--ink-2); font-style:italic}
  .ev-list{margin:8px 18px 0; padding-left:38px}
  .cc-body .cc-label + .ev-quote{margin-top:0}
  /* The deep-crawl findings block — one item per finding: what it is, what it means, and the actual
     bytes underneath. .ev-proof is monospaced because it is a URL a prospect is meant to copy and
     check, not prose.
     ⚠️ NO USER-FACING COPY IN THIS COMMENT, DELIBERATELY. The <style> block ships in EVERY report,
     so a heading quoted here appears in the HTML of reports that do not render the section at all —
     which is precisely how scripts/site-evidence-report.test.ts first "proved" the section rendered
     on a clean site. A negative can be your own check's fault (CLAUDE.md §4); so can a positive. */
  .ev-item{padding:14px 0; border-top:1px solid var(--line)}
  .ev-item:first-child{border-top:none; padding-top:2px}
  .ev-t{font-size:15px; font-weight:700; color:var(--ink); margin:0 0 5px}
  .ev-p{margin:0 0 9px; font-size:13.5px; line-height:1.55; color:var(--muted); max-width:70ch}
  .ev-proof{margin:0; padding:9px 12px; background:var(--page); border:1px solid var(--line);
    border-radius:8px; font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;
    font-size:12px; line-height:1.7; color:var(--ink-2); word-break:break-all}
  .ev-proof .ev-k{display:block; font-family:inherit; color:var(--faint)}
  .cc-body{padding:2px 0 16px}
  .cc-brand{display:flex;align-items:center;gap:8px;font-size:15px;font-weight:700;color:var(--ink)}
  .cc-mark{width:18px;height:18px;border-radius:50%;flex:0 0 18px}
  .cc-arow{display:flex;gap:10px;margin:12px 18px 0;align-items:flex-start}
  .cc-avatar{width:26px;height:26px;border-radius:50%;flex:0 0 26px;margin-top:2px}
  .cc-mark svg,.cc-avatar svg{width:100%;height:100%;display:block}
  .cc-avatar--oai{background:#0d0d0d;border-radius:50%;padding:5px;box-sizing:border-box}
  .cc-mark--oai{background:#0d0d0d;border-radius:6px;padding:3px;box-sizing:border-box}
  .cc-list{margin:8px 0 0;padding-left:20px;font-size:14px;line-height:1.55;color:var(--ink-2)}
  .cc-list li{margin:7px 0}
  .cc-head{background:var(--paper)}
  .cc-a{margin:0;max-width:none;background:var(--paper);border-radius:4px 14px 14px 14px;padding:12px 14px}

  /* New footer — brand row, key/value grid, note. */
  .site-foot{background:var(--foot);color:var(--foot-text);padding:26px 28px 22px}
  .foot-top{display:flex;align-items:baseline;justify-content:space-between;padding-bottom:16px;border-bottom:1px solid rgba(255,255,255,.10)}
  .foot-brand{font-size:19px;font-weight:800;letter-spacing:-.02em;color:#fff}
  .foot-dot{color:var(--gold)}
  .foot-cta{font-size:13.5px;font-weight:600;color:var(--gold);text-decoration:none}
  .foot-grid{display:flex;flex-wrap:wrap;gap:26px 44px;padding:16px 0 14px}
  .foot-grid > div{display:flex;flex-direction:column;gap:3px}
  .foot-k{font-size:10.5px;letter-spacing:.11em;text-transform:uppercase;color:var(--foot-muted)}
  .foot-v{font-size:13.5px;font-weight:600;color:#fff}
  .foot-note{font-size:12px;line-height:1.5;color:var(--foot-muted);max-width:62ch;padding-top:13px;border-top:1px solid rgba(255,255,255,.10)}
  @media(max-width:560px){.foot-grid{gap:16px 28px}}

  /* New CTA buttons + site link + one-line fix copy. */
  .fx-p{font-size:13.5px;line-height:1.5;margin:3px 0 0}
  .cta h3{font-size:26px;letter-spacing:-.02em;margin:0 0 18px}
  .cta-actions{display:flex;flex-wrap:wrap;gap:10px;margin:0 0 16px}
  .cta-btn.start{background:var(--gold);color:#0d0d0d}
  .cta-btn.call{background:#fff;color:#0d0d0d;border:1px solid transparent;font-family:inherit;cursor:pointer}
  .cta-btn.wa{background:transparent;color:#fff;border:1px solid rgba(255,255,255,.35)}
  .cta-site{display:inline-block;font-size:13.5px;font-weight:600;color:var(--gold);text-decoration:none;margin:0 0 18px}
  .cta-promise{font-size:12.5px;line-height:1.5;color:var(--foot-muted);margin:0;padding-top:14px;border-top:1px solid rgba(255,255,255,.10);max-width:56ch}

  /* Darker surfaces — the old tints were washed out (Paul, 2026-09-16). Overrides, later-wins. */
  :root{ --blue-tint:#dfe3ea; --blue-tint-2:#cfd5df; --page:#eef0f4; --line:#c8cede; }
  body{background:#c3c9d6}
  .chatcard{background:#dfe3ea;border-color:#c0c7d6}
  .cc-head{background:#fff;border-bottom-color:#d3d9e4}
  .cc-a{background:#fff;border-color:#d3d9e4}
  .cc-q{background:#cdd4e2}
  .fault{border-top-color:#d3d9e4}
  .sec-title{margin-bottom:6px}
  .ev-quote{background:#fff;border-color:#d3d9e4}
  .ev-item{border-top-color:#d3d9e4}
  .ev-proof{background:#eef1f6;border-color:#d3d9e4}
</style>
</head>
<body>
  <div class="sheet">
    ${concept4 ? renderQuickCheckHeader(d.businessName, d.generatedAtLabel, d.hook) : `${renderWaveBand(`${quick || quickIncomplete ? "Quick AI Visibility Check" : "AI Visibility Report"} &middot; ${esc(d.generatedAtLabel)}`)}

    <div class="explainer">We asked ${quick || quickIncomplete ? "ChatGPT and Gemini" : "AI"} the kinds of questions customers ask when they&rsquo;re looking for ${quickTrade ? `<b>${esc(quickTrade)}</b>` : `${article(type)} <b>${esc(type)}</b>`}, and checked how often <b>${esc(d.businessName)}</b> came up.</div>`}
${d.measuring ? `
    <!-- STILL MEASURING: every figure below this point is withheld. See AiAuditReportData.measuring. -->
    <section class="measuring">
      <div class="sec-eyebrow">Still measuring</div>
      <div class="sec-title">We&rsquo;re not finished asking yet.</div>
      <p>AI gives different answers to the same question on different days, so we ask every question ${d.measuring.runsTarget === 1 ? "and check the answer" : `${inWords(d.measuring.runsTarget)} times`} before we show you a number &mdash; otherwise the figure would change under you between one visit and the next.</p>
      <p class="measuring-progress"><b>${d.measuring.runsDone} of ${d.measuring.runsTarget}</b> ${plural(d.measuring.runsTarget, "round")} of questions ${d.measuring.runsDone === 1 ? "is" : "are"} complete. Each round takes a few minutes. This page updates itself &mdash; check back shortly.</p>
    </section>` : d.nameNotJudgeable ? `${nameCheckSection}
${seoSlot}
` : concept4 && d.hook ? `${renderQuickCheckReport(d.hook, d.businessName, quickWebsite, d.prospectOnly === true, d.siteHost ?? null, d.siteShotUrl ? { url: d.siteShotUrl, at: d.siteShotAt ?? null } : null)}
` : quickIncomplete ? `${renderQuickCheckIncomplete()}
` : d.hook && !sixComplete ? `${renderHookSection(d.hook, d.businessName, d.generatedAtLabel)}
${hookCrawlSection}
` : d.paidSummary ? `${paidSummarySection}
${questionsList}
${seoSlot}
` : `
    <!-- HERO -->
    <div class="hero">
      <div class="hero-num">
        <span class="num pct ${v.band}">${d.total > 0 ? Math.round((d.named / d.total) * 100) : 0}%</span>
        <div class="num-cap">
          <div class="l1">${esc(d.businessName)} showed up in AI search</div>
          <div class="l2">${d.named} of ${d.total} ${plural(d.total, "answer")}</div>
          ${d.questionsAsked && d.enginesUsed
            ? `<div class="l3">${d.questionsAsked} way${d.questionsAsked === 1 ? "" : "s"} of asking &times; ${d.enginesUsed} AI engine${d.enginesUsed === 1 ? "" : "s"}${(d.measurementRuns ?? 1) > 1 ? ` &times; ${d.measurementRuns} asks each` : ""}</div>`
            : ""}
        </div>
      </div>
      <div class="hero-rule"></div>
      <div class="hero-verdict">
        <div class="vk">The verdict</div>
        <div class="punch">${v.punch}</div>
        <div class="punch-sub">${v.sub}</div>
      </div>
    </div>
${chatCard}
${questionsList}
    <!-- ============================================================================
         SEO SECTION SLOT &mdash; renders results.seo when present (overall grade + three
         category grades + a radar of the three scores + the lead findings). With no scan
         it is THREE-WAY on d.hasWebsite: true = "the full check comes with the work",
         false = "we'll build you one", null/unknown = NOTHING. Silence beats a guess: the
         old two-way branch read a blank website column as "no website" and told a business
         with a site that we would build them one (AD Locksmithing, 2026-09-13).
         ============================================================================ -->
${seoSlot}
`}
    <!-- WHY THIS MATTERS / 45% STAKES SECTION: REMOVED from all audits (Paul, 2026-09-16). -->

    <!-- WHAT WE DO (solution) &mdash; the confident turn from problem to fix -->
    <!-- PITCH: hidden in the welcome pack (d.hidePitch) -->
${d.hidePitch || d.paidSummary || d.measuring || quick || quickIncomplete ? "" : `
    <section class="dowe">
      <div class="sec-eyebrow">The fix</div>
      <!-- The title names the ARGUMENT this section makes, not an inventory. It read "Here's what we
           do" while the three steps below carried the deliverables; once those became three causal
           claims (it has to exist, be readable, agree with itself) that title described the offer
           block instead. "What's included" is the inventory, a screen below. -->
      <!-- ⛔ CONDITIONAL ON THE BAND, like the SEO lead and the verdict. This said "Why you're not
           in the answer" and opened "Being absent is not bad luck" on a report whose own verdict,
           two sections above, said the business was named once. Three places in one document
           disagreeing about whether the business exists in AI answers is the same fault three times,
           and it is the one a sceptical reader notices first. -->
      <div class="sec-title">${d.nameNotJudgeable ? "What gets you named" : d.named > 0 ? "Where you show up, and where you don&rsquo;t yet" : "Why you&rsquo;re not in the answer"}</div>
      <div class="dowe-panel">
        <p class="dowe-lead">${d.nameNotJudgeable
        ? "Being named consistently is not luck."
        : d.named > 0
        ? "Being named occasionally rather than consistently is not bad luck."
        : "Being absent is not bad luck."} It comes down to <span class="hl">three things</span>, and all three are fixable.</p>
        <!-- ⛔ THREE IDEAS, NO QUANTITIES. THIS SECTION IS THE ARGUMENT, NOT THE INVENTORY.
             It used to carry the deliverables too - "a page for each service you do, in your town",
             "we mark up your details" - which is word for word what "What's included" says in the
             offer block a screen below. The reader met the same list twice and both readings got
             weaker: the argument read like a quote, and the quote read like a repeat.
             So the split is by JOB. Here: why being absent happens and what has to change, as three
             causal claims - it has to exist, it has to be readable, it has to agree with itself.
             There: the countable list someone weighs against the price, which is where "each service,
             each town" and "structured data" belong.
             ⚠️ Keep quantities, deliverables and anything with a number OUT of these three. The moment
             one appears here it is duplicated below, because the offer list is exhaustive by design. -->
        <!-- THE EXPLAINER BESIDE THREE CONCRETE STEPS (Paul, 2026-09-13). This replaced three
             abstract claims ("it quotes pages, not businesses" / "it has to be able to read you" /
             "it has to agree with itself") which read as weak on the document that sells. The three
             steps are now what we MEASURE, what we BUILD and what we RE-MEASURE — the shape of the
             guarantee — and they overlap "What's included" below on purpose: that list is the
             inventory someone weighs against the price, this is the method. Keep quantities and
             prices out of these three; the offer list is exhaustive by design.
             ⛔ VIDEO ON SCREEN, POSTER IN PRINT. The report is also printed to PDF and a PDF cannot
             play video, so the print stylesheet hides the player and shows the poster as a link
             with a caption. The poster is the same 1080x1920 frame the site uses.
             ⛔ NO LENGTH CLAIMED HERE (CLAUDE.md 13b): the file is re-cut in another repo. -->
        <div class="vid-row">
          <div class="vid">
            <video controls preload="metadata" playsinline poster="${esc(REPORT_EXPLAINER_POSTER_URL)}" src="${esc(REPORT_EXPLAINER_VIDEO_URL)}">
              Your browser cannot play this video. <a href="${esc(REPORT_EXPLAINER_URL)}">Watch it at findable.live</a>.
            </video>
            <a class="vid-poster" href="${esc(REPORT_EXPLAINER_URL)}" target="_blank" rel="noopener noreferrer">
              <img src="${esc(REPORT_EXPLAINER_POSTER_URL)}" alt="The Findable explainer video" />
              <span>Watch the explainer at findable.live</span>
            </a>
          </div>
          <div class="steps">
            <div class="step">
              <div class="step-ic"><span class="ic">${icNamed}</span><span class="badge">1</span></div>
              <div class="step-n">What we measure</div>
              <div class="st">How often AI names you</div>
              <p class="fx-p">We ask the questions your customers ask, and record who gets named.</p>
            </div>
            <div class="step">
              <div class="step-ic"><span class="ic">${icListed}</span><span class="badge">2</span></div>
              <div class="step-n">What we build</div>
              <div class="st">Pages AI can quote</div>
              <p class="fx-p">We find the questions you can win, then build new pages or fix your existing ones so AI can read and name you.</p>
            </div>
            <div class="step">
              <div class="step-ic"><span class="ic">${icStruct}</span><span class="badge">3</span></div>
              <div class="step-n">What we re-measure</div>
              <div class="st">The same questions, four weeks on</div>
              <p class="fx-p">Same questions, same engines. You see both numbers.</p>
            </div>
          </div>
        </div>
      </div>
    </section>`}

    <!-- CTA -->
    <!-- PITCH: hidden in the welcome pack (d.hidePitch) -->
    <!-- NOTE FOR THE CTA BELOW, KEPT OUTSIDE THE TEMPLATE LITERAL. It cannot live inside the
         backticked string because naming a variable in backticks TERMINATES THE STRING - the exact
         trap CLAUDE.md section 3 records, and it broke this file for one edit on 2026-09-12.

         WHY THE COPY IS SAFE WITH NO "Get started" BUTTON. startBtn is empty on every render path
         except render-audit-report: there is no offerUrl in the in-app preview, the PDF, the
         before/after iframes or the welcome pack. So the copy has to read correctly without it, and
         it does - the three steps describe what WE do, not steps the reader has to take, and the
         second line points only at the two buttons that ALWAYS render.

         IT DEPENDS ON SOMETHING OUTSIDE THIS REPO, AND IT BRIEFLY POINTED AT NOTHING. "See how it
         works" lands on findable.live, and when this copy first shipped that page had NO VIDEO on
         it - zero video elements, zero iframes, no reference to findable-hook.mp4 - while the file
         itself served a clean 200. It existed only as the WhatsApp template's header asset.
         Fixed the same day: findable-site now has an Explainer section above Pricing. If that
         section is ever removed, this line goes with it.

         AND IT NO LONGER CLAIMS A LENGTH. It said "the two minute explainer"; the file is 49
         SECONDS. Paul offered "60 second" as the alternative and I did not take it - 49 is not 60
         either, and this sentence is deployed from a different repo to the video it describes, so a
         number here goes stale the moment the cut changes and nobody is standing next to it to
         notice. The length IS claimed on findable.live ("under a minute"), which is true at 49s and
         sits directly above the player, where a re-cut cannot be made without seeing it. -->
${concept4 || d.hidePitch || d.paidSummary || quickIncomplete ? "" : `
    <!-- ⛔ NOT ON A PAID CLIENT'S OWN BASELINE / RE-MEASURE (2026-10-04, Session C C-34): "Want to be one
         of the names? Request a call" was printed to clients who had already paid. paidSummary is set
         only for those documents (reportKind.ts), so every prospect report is unchanged.
         🔴 STRIPPED BACK TO A HEADING, ONE LINE AND TWO BUTTONS (2026-09-02, Paul's call). What
         was here: "Ready to get started?", three paragraphs, Email us / WhatsApp us / Who we are,
         and directly below it the whole founder-offer block - "first 10 at £49.99", "normally £99",
         a What's included list, the guarantee box and week-eight references. All of it described a
         model that is no longer the offer, on the document a prospect reads first.

         ⛔ THE OFFER BLOCK IS NO LONGER RENDERED AT ALL - founderOfferSection() is not called. Read
         the note above that function before reinstating anything: the report was the only surface
         carrying the per-lead onboarding link, and that link is what made the founder price
         reachable. A bare findable.live URL cannot carry ?lead=, so a visitor arriving this way
         gets the standard funnel. That is the intended trade here - a short honest CTA over a stale
         price - but it IS a funnel change, not just copy.

         ⚠️ Who we are went with it. Email me came BACK on 2026-09-13 (Paul: the report must carry
         an email route), and WhatsApp now points at the personal number, not the Business API line,
         prefilled with the business name, so the one route that was actually used is unchanged. -->
    <section class="cta">
      <h3>Want to be one of the names?</h3>
      <div class="cta-actions">
        ${startBtn}
        ${requestCallBtn}
        <a class="cta-btn wa" href="${waHref}" target="_blank" rel="noopener noreferrer">Ask me anything</a>
      </div>
      <a class="cta-site" href="${esc(REPORT_SITE_URL)}" target="_blank" rel="noopener noreferrer">See how it works at findable.live &rarr;</a>
      <!-- 🔴 v8 (2026-12-10): THE PROMISE IS NOW THE WEBSITE GUARANTEE (REPORT_PROMISE_TEXT), byte-locked words, never an AI result.
           ⛔ THE REFUND SENTENCE IS REMEASURE_CLAIM_SENTENCE, VERBATIM/BYTE-LOCKED (Paul, 2026-09-16).
           The layout changed; the sentence does not. Not the shortened mockup version, not paraphrased
           — it is the promise the checkout and the refunds page carry, and it must read identically.
           ⛔ AND IT IS NOT JUDGED ON THIS PAGE'S NUMBER (2026-10-04, Session C C-06 / M-026). On a quick
           check the sentence sat directly under a 3-question score, so "that number" read as THIS
           figure. The line in front says which number the guarantee is judged on; the locked sentence
           follows it unchanged. -->
      ${d.prospectOnly === true ? '' : `<p class="cta-promise">${esc(REPORT_PROMISE_TEXT)}</p>`}
    </section>`}

${concept4 ? quickFooter : `
    <footer class="site-foot">
      <div class="foot-top">
        <div class="foot-brand">Findable<span class="foot-dot">.</span></div>
        <a class="foot-cta" href="${esc(REPORT_SITE_URL)}" target="_blank" rel="noopener noreferrer">findable.live</a>
      </div>
      <div class="foot-grid">
        <div><span class="foot-k">Prepared for</span><span class="foot-v">${esc(d.businessName)}</span></div>
        <div><span class="foot-k">Report date</span><span class="foot-v">${esc(d.generatedAtLabel)}</span></div>
        <div><span class="foot-k">Measured on</span><span class="foot-v">${measuredOnHtml}</span></div>
      </div>
      <!-- ⛔ "the same questions" is true of a paid baseline (the re-measure replays it word for word),
           NOT of a prospect's quick check — the guarantee is judged on the full measurement (C-06). -->
      <div class="foot-note">${footNoteHtml}</div>
    </footer>`}
  </div>
${questionDetail}
</body>
</html>`);
}

