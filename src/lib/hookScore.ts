/* ════════════════════════════════════════════════════════════════════════════════════════════════
   THE HOOK VISIBILITY SCORE: 3 QUESTIONS × 2 ENGINES = 6 RESULTS (Paul, 2026-09-25).

   WHAT CHANGED AND WHY. From 2026-09-20 the hook audit was ADAPTIVE (src/lib/hookAudit.ts, state
   version 1): it asked one question at a time and stopped at the first Gemini miss. That found a
   hook cheaply, but it stopped giving a clear picture of whether the business is actually being
   named. Paul preferred the older multi-question format, so a new hook audit now asks THREE
   customer-style questions, each on BOTH engines, and always completes all six results. Nothing
   stops early, whatever the first answer says.

   ⛔ THE SAME THREE QUESTIONS ON BOTH ENGINES — STRUCTURALLY. One ai_audit_queue row is one question,
   and one row runs every engine it lists (chatgpt + gemini) in a single scrape. So "Question 2 on
   ChatGPT" and "Question 2 on Google AI" are two cells of the SAME row. The two engines cannot
   be asked different questions, because that is not something a row can express.

   ⛔ ONE RULER. "Named" is cellNamed() from namedSignal.ts with the SAME NamedContext the report
   passes (business name, trade, town). This file never matches a name itself. The Inbox card, the
   report and the deep-crawl gate all call scoreHookRun() (the auto Not Interested rule that also did was removed 2026-10-04), so a result
   cannot be named in one place and not named in another.

   ⛔ A FAILURE IS NEVER A "NOT NAMED". A failed row or an engine that returned no answer is
   `failed`. The score is COMPLETE only when every expected result is a valid answer. Until then
   there is no percentage and no hook, and callers must label the audit as incomplete. Five valid
   results plus one failure is not 5/6 and not 4/6. It is incomplete.

   ⛔ HISTORICAL AUDITS KEEP THEIR OWN DENOMINATOR. A version-1 (adaptive) hook that stopped after
   one question has two results, not six, and it is scored out of two. Nothing here rewrites an
   old audit as a six-result one.

   Plain TypeScript, no Deno, no React, relative imports with explicit `.ts`. Edge functions
   reach this file.
   ════════════════════════════════════════════════════════════════════════════════════════════════ */

import { cellNamed, type NamedCell, type NamedContext } from './namedSignal.ts';
import { articleTrade } from './templateVars.ts';
import { RIVALS_REQUIRED, excludeSelfRivals } from './rivalHook.ts';
import { nameMatches } from './nameMatch.ts';
import { auditRecordsOverviews, overviewFor, type AiOverviewView, type ScoringMethod } from './aiOverview.ts';

/** The engines a hook asks, in DISPLAY order. Each queue row lists these, so every question
 *  runs on both. */
export const HOOK_ENGINES = ['chatgpt', 'gemini'] as const;

/** The order a MISSED search is chosen for the outreach hook: Google AI first, then ChatGPT
 *  (Paul, 2026-09-25). Named once so the pick and its test cannot disagree. */
export const HOOK_PICK_ENGINE_ORDER = ['gemini', 'chatgpt'] as const;

/** The engine names SHOWN on every hook-audit screen: the Inbox card, the audit window, the public
 *  report (Paul, 2026-10-11: "Gemini" again, everywhere a person reads it — was "Google AI" since
 *  2026-09-26). `gemini` stays the internal key; "Google AI Overview" is a different thing and keeps
 *  its own name (aiOverview.ts). */
export const HOOK_ENGINE_LABELS: Record<string, string> = { chatgpt: 'ChatGPT', gemini: 'Gemini' };

/** The label for an engine key, for any hook screen. */
export function hookEngineLabel(engine: string): string {
  return HOOK_ENGINE_LABELS[engine] ?? engine;
}

/** The engine as it is SAID — call scripts, the cold-call playbook, voice-note scripts and reply drafts.
 *  Gemini is said "Gemini" (Paul, 2026-10-13; was "Google AI" until then). "Google AI Overview" is a
 *  different thing and keeps its own name (aiOverview.ts). Approved Meta template bodies are untouched. */
export const HOOK_SPOKEN_ENGINE_LABELS: Record<string, string> = { chatgpt: 'ChatGPT', gemini: 'Gemini' };

/** The spoken name for an engine key. */
export function hookSpokenEngineLabel(engine: string): string {
  return HOOK_SPOKEN_ENGINE_LABELS[engine] ?? engine;
}

/** Questions per new hook audit. */
export const HOOK_SCORE_QUESTIONS = 3;

/** Results in a complete new hook audit: HOOK_SCORE_QUESTIONS × HOOK_ENGINES. Derived, never typed. */
export const HOOK_SCORE_RESULTS = HOOK_SCORE_QUESTIONS * HOOK_ENGINES.length;

/** The internal reason written when a 6/6 hook takes the lead out of active outreach. */
export const HOOK_ALL_NAMED_REASON = `Hook audit: named in ${HOOK_SCORE_RESULTS}/${HOOK_SCORE_RESULTS} ChatGPT + Google AI results`;

/* ── The version-2 state (results.hook on the run; existing jsonb, no migration) ──────────────── */

export interface HookStateV2 {
  version: 2;
  /** The three questions, in order. Every one is queued at creation, and each runs on every
   *  engine in `engines`. */
  planned: string[];
  engines: string[];
  /** Set once, by the queue, when a complete 6/6 took the lead out of active outreach. It records
   *  the reason and never deletes anything. */
  auto_not_interested?: { reason: string; lead_id: string; at: string } | null;
  /* ── SEQUENTIAL MODE (2026-10-15, Paul) — every field optional, so every earlier v2 run reads as it did.
     Only the FIRST planned question is queued at creation; the queue processor asks the next one only
     while every engine that answered named the business (advanceSequentialHook). `planned` is the
     ORDERED PLAN and its length is the ceiling (the 3 / 4 / 5 the operator picked; a hook is 3). */
  /** True = questions are asked one at a time. Absent = all of `planned` was queued at once. */
  sequential?: true;
  /** Questions queued so far (= index of the next planned question to ask). */
  next_index?: number;
  /** Questions that settled and were evaluated. Set when the run stops. */
  executed?: number;
  /** Why it stopped. A sequential run with NO stop_reason is still running, so it is never complete. */
  stop_reason?: SequentialStopReason | null;
}

export type SequentialStopReason =
  /** A question was answered and an engine did not name the business: that answer is the proof. */
  | 'not_named'
  /** Every answer named the business, up to the ceiling. */
  | 'max_questions_reached'
  /** An answer failed or never came back: no score, never a "not named". */
  | 'provider_failure'
  /** The run's spend cap stopped it. */
  | 'capped';

export function isHookStateV2(v: unknown): v is HookStateV2 {
  return !!v && typeof v === 'object' && (v as { version?: unknown }).version === 2 &&
    Array.isArray((v as { planned?: unknown }).planned);
}

export function initialHookStateV2(planned: readonly string[], engines: readonly string[] = HOOK_ENGINES): HookStateV2 {
  return { version: 2, planned: [...planned], engines: [...engines] };
}

/** A sequential hook: ONE question queued, the rest planned. `planned` is the ceiling. */
export function initialSequentialHookStateV2(planned: readonly string[], engines: readonly string[] = HOOK_ENGINES): HookStateV2 {
  return { version: 2, planned: [...planned], engines: [...engines], sequential: true, next_index: 1, executed: 0, stop_reason: null };
}

export function isSequentialHookState(v: unknown): v is HookStateV2 & { sequential: true } {
  return isHookStateV2(v) && (v as HookStateV2).sequential === true;
}

/** The questions a hook ACTUALLY asked (or has queued so far): all of `planned` for the all-at-once
 *  shapes, the asked prefix for a sequential one. ONE rule for the score, the report and the card. */
export function askedHookQuestions(state: HookStateV2): string[] {
  if (!isSequentialHookState(state)) return state.planned;
  const n = state.stop_reason ? Number(state.executed) || 0 : Number(state.next_index) || 0;
  return state.planned.slice(0, Math.max(0, Math.min(state.planned.length, n)));
}

export type SequentialStep =
  | { action: 'next'; state: HookStateV2; nextQuestion: string }
  | { action: 'stop'; state: HookStateV2; nextQuestion: null };

/**
 * ⛔ THE SEQUENTIAL RULE (Paul, 2026-10-15). Evaluate the question that just settled (`cells` = its
 * stored row result, null when the row failed):
 *   · an engine in `state.engines` gave no valid answer      → stop, provider_failure (no score);
 *   · every engine answered and named the business            → ask the next planned question, or
 *                                                                stop at the ceiling;
 *   · any engine answered and did NOT name the business       → stop, not_named. THAT answer is the proof.
 * Absence is never a "named" and never a "not named": the failure branch is checked FIRST, so a
 * failed engine can neither continue the run nor be scored as a miss. Pure; the caller persists.
 * "Named" is cellNamed with the caller's NamedContext, the ruler scoreHookRun uses.
 */
export function advanceSequentialHook(
  state: HookStateV2,
  cells: Record<string, unknown> | null | undefined,
  named?: NamedContext,
): SequentialStep {
  const asked = Math.max(1, Number(state.next_index) || 1);
  const stop = (stop_reason: SequentialStopReason): SequentialStep =>
    ({ action: 'stop', nextQuestion: null, state: { ...state, executed: asked, next_index: asked, stop_reason } });
  const engines = (state.engines.length ? state.engines : [...HOOK_ENGINES]);
  if (!cells || typeof cells !== 'object' || engines.some((e) => !hasAnswer((cells as Record<string, unknown>)[e]))) {
    return stop('provider_failure');
  }
  if (engines.some((e) => !cellNamed((cells as Record<string, NamedCell>)[e], named))) return stop('not_named');
  if (asked >= state.planned.length) return stop('max_questions_reached');
  return { action: 'next', nextQuestion: state.planned[asked], state: { ...state, executed: asked, next_index: asked + 1 } };
}

/* ── Exactly three questions (Paul, 2026-09-26) ─────────────────────────────────────────────────
   A new hook is 3 questions × 2 engines. When the generator (and its guards) leave fewer than three,
   the plan is TOPPED UP with safe generic trade + place questions. They are commercial and local,
   and they name no service, so nothing is invented. The trade goes through articleTrade (the same
   vocabulary the WhatsApp templates use), which REFUSES a trade it cannot read. In that case, or
   with no place, nothing is added and the audit stays short. A short v2 hook is never complete
   (scoreHookRun): no X/6, no hook, no 6/6. */
function genericHookQuestions(trade: string, place: string): string[] {
  const t = articleTrade(trade);
  const where = place.trim();
  if (!t.ok || !where) return [];
  const noun = t.value.replace(/^an? /, '');
  return [
    /* Plain, the way a person asks (Paul, 2026-09-30): no "reliable", no "recommended local", and no
       superlative ("Who is the best …" was dropped the same day). */
    `${noun} in ${where}`,
    `Can you recommend ${t.value} in ${where}?`,
    `I need ${t.value} in ${where}, who should I call?`,
  ];
}

/* ── Question 1 is always "Who is the best [trade] in [town]?" (Paul, 2026-10-23) ─────────────────
   A NEW hook's first question, for every trade, built from the lead's real trade and town. The
   trade goes through articleTrade (it REFUSES a trade it cannot read; then null = no best question
   and the plan is exactly what it was). Existing audits keep their stored questions: nothing reads
   this to rewrite a stored plan, and the pick below prefers it only when the stored question IS
   this shape. */
export function bestFirstHookQuestion(trade: string, place: string): string | null {
  const t = articleTrade(trade);
  const where = place.trim();
  if (!t.ok || !where) return null;
  return `Who is the best ${t.value.replace(/^an? /, '')} in ${where}?`;
}

/** True for "Who is the best … in …?" (the question bestFirstHookQuestion writes). */
export function isBestFirstQuestion(question: string): boolean {
  return /^who is the best .+ in .+\?$/i.test(question.trim());
}

/** Top the ordered plan up to HOOK_SCORE_QUESTIONS with generic questions it does not already hold.
 *  Never reorders or drops a planned question, and never returns more than three. */
export function topUpHookQuestions(planned: readonly string[], ctx: { trade: string; place: string }): string[] {
  const out = planned.slice(0, HOOK_SCORE_QUESTIONS);
  const seen = new Set(out.map((q) => q.trim().toLowerCase()));
  for (const q of genericHookQuestions(ctx.trade, ctx.place)) {
    if (out.length >= HOOK_SCORE_QUESTIONS) break;
    if (seen.has(q.toLowerCase())) continue;
    seen.add(q.toLowerCase());
    out.push(q);
  }
  return out;
}

/* ── Shared cell helpers (hookAudit.ts re-exports these; one copy) ───────────────────────────── */

export function hasAnswer(cell: unknown): cell is NamedCell & { answer_text: string } {
  return !!cell && typeof cell === 'object' &&
    typeof (cell as { answer_text?: unknown }).answer_text === 'string' &&
    ((cell as { answer_text: string }).answer_text).trim().length > 0;
}

/** How broadly commercial and local a question reads. Higher is stronger. Deterministic and cheap.
 *  It ranks wording only and invents nothing. */
export function hookBreadthScore(question: string, town: string): number {
  const q = question.toLowerCase();
  let score = 0;
  if (/\brecommend/.test(q)) score += 4;
  if (/\b(best|good|top|reliable|trusted|reputable)\b/.test(q)) score += 2;
  if (/\bwho\b/.test(q)) score += 1;
  const t = town.split(',')[0].trim().toLowerCase();
  if (t && q.includes(t)) score += 2;
  if (/\b(near me|nearby|local|in my area)\b/.test(q)) score += 1;
  // Narrow intents: a price, an emergency, a named service or a comparison run later.
  if (/\b(cost|price|how much|cheap|quote)\b/.test(q)) score -= 2;
  if (/\b(emergency|24|out of hours|same day|urgent)\b/.test(q)) score -= 1;
  if (/\b(vs|versus|compare|difference)\b/.test(q)) score -= 2;
  if (q.length > 110) score -= 1;
  return score;
}

function stringList(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string' && !!s.trim()).map((s) => s.trim()) : [];
}

/** A cell's stored citations, cleaned: http(s) URLs only, deduped, at most 12. */
function citationList(v: unknown): Array<{ title: string; url: string }> {
  if (!Array.isArray(v)) return [];
  const out: Array<{ title: string; url: string }> = [];
  for (const c of v) {
    const url = typeof (c as { url?: unknown })?.url === 'string' ? (c as { url: string }).url.trim() : typeof c === 'string' ? c.trim() : '';
    if (!/^https?:\/\//i.test(url) || out.some((o) => o.url === url)) continue;
    const title = typeof (c as { title?: unknown })?.title === 'string' ? (c as { title: string }).title.trim() : '';
    out.push({ title, url });
    if (out.length >= 12) break;
  }
  return out;
}

/* ── The score ─────────────────────────────────────────────────────────────────────────────── */

export type HookResultStatus = 'named' | 'not_named' | 'failed' | 'pending';

export interface HookResult {
  questionIndex: number;
  question: string;
  engine: string;
  label: string;
  status: HookResultStatus;
  /** Who THIS engine named for THIS question. Never merged across cells. Empty unless the
   *  answer is valid. */
  competitors: string[];
  answerExcerpt: string;
  /** The sources this engine cited for this answer, as stored (title + URL). Display only — being
   *  cited is not being named, and nothing scores on it. Added 2026-10-05 (the detailed audit view);
   *  empty when the answer is not valid or carried none. */
  citations?: Array<{ title: string; url: string }>;
  /** The answer is stored but the firm-reading step never read it (no `firms_read` mark on an audit that carries
   *  those marks). Display only, set by auditScore.ts markFirmsUnread — never here, never in the score. 2026-12-04. */
  firmsUnread?: boolean;
}

export interface HookEngineTally {
  engine: string;
  label: string;
  named: number;
  valid: number;
  expected: number;
  failed: number;
  pending: number;
}

export interface HookPick {
  questionIndex: number;
  question: string;
  engine: string;
  label: string;
  /** From the SAME engine and question as `question`. See pickHookResult. */
  competitors: string[];
  answerExcerpt: string;
}

export type HookShape =
  /** A new hook: 3 questions × 2 engines, all queued at once. */
  | 'six'
  /** A version-1 adaptive hook: scored on the questions it actually executed. */
  | 'adaptive_legacy'
  /** An ordinary audit with no hook marker: scored on every question it queued. */
  | 'legacy';

export interface HookScore {
  shape: HookShape;
  expected: number;
  valid: number;
  named: number;
  failed: number;
  pending: number;
  /** True only when every expected result is a valid answer. */
  complete: boolean;
  /** Rounded percentage named. NULL until complete, so a partial audit can never show one. */
  percent: number | null;
  perEngine: HookEngineTally[];
  results: HookResult[];
  /** Valid answers that did not name the business, in question order. */
  misses: HookResult[];
  /** The one search to use for outreach. Null when incomplete or when nothing was missed. */
  hook: HookPick | null;
  /** Complete, and every expected result named the business. */
  allNamed: boolean;
  /** A NEW hook that could not be given three valid questions. It is never complete. */
  questionShortfall: boolean;
  /** Google AI Overview per question (2026-10-11). DISPLAY ONLY: never in a count, the percentage,
   *  the hook pick or the 6/6. One entry per question (2026-10-19); an audit that holds nothing about
   *  the overview reads 'not_recorded' (aiOverview.ts overviewReadingOf). */
  overviews: HookOverview[];
  /** THE DISPLAYED SCORE, VERSIONED (aiOverview.ts scoringMethodFor, 2026-10-19). Method 1 = the fields above.
   *  Method 2 adds Google AI on every question where Google showed an AI answer (none shown = left out, never a
   *  penalty). ⛔ Display only: send gates, the hook pick and allNamed keep reading method 1. */
  scored: HookScored;
}

export interface HookScored {
  method: ScoringMethod;
  named: number;
  expected: number;
  /** Null until complete (same rule as `percent`). */
  percent: number | null;
  /** Google AI on this audit: answers shown / named in, and whether they are in this score. */
  googleAi: { shown: number; named: number; notShown: number; inScore: boolean };
}

export interface HookOverview extends AiOverviewView {
  questionIndex: number;
  question: string;
  /** As HookResult.firmsUnread, for the Google AI answer. */
  firmsUnread?: boolean;
}

export interface HookScoreRow {
  question: string;
  status?: string | null;
  result?: unknown;
  /** The engines this row asked. Absent on some older rows; HOOK_ENGINES is assumed then. */
  engines?: unknown;
}

export interface HookScoreContext {
  /** The same context the report passes to cellNamed. Keep it identical across surfaces. */
  named?: NamedContext;
  /** Used only to rank missed searches for the hook. */
  town?: string | null;
  trade?: string | null;
  /** Operator/report cleanliness rules for competitor names (self-exclusion, suppression). Applied
   *  to each cell's own list. It never moves names between cells. */
  cleanCompetitors?: (names: string[]) => string[];
  /** The audit's scoring method (aiOverview.ts scoringMethodFor(audit.created_at)). Absent = 1. */
  scoringMethod?: ScoringMethod;
}

const PENDING_ROW = new Set(['pending', 'running', 'processing', 'queued']);

function rowEngines(row: HookScoreRow | undefined, fallback: readonly string[]): string[] {
  const e = row?.engines;
  return Array.isArray(e) && e.length ? e.filter((x): x is string => typeof x === 'string') : [...fallback];
}

/** Adapt a finalised run's `results.questions` ({question, status, engines: cells}) to rows. */
export function rowsFromRunResults(runResults: unknown): HookScoreRow[] {
  const qs = (runResults as { questions?: unknown } | null | undefined)?.questions;
  if (!Array.isArray(qs)) return [];
  return qs.flatMap((q) => {
    const question = (q as { question?: unknown })?.question;
    if (typeof question !== 'string') return [];
    const cells = (q as { engines?: unknown }).engines;
    return [{ question, status: (q as { status?: string | null }).status ?? null, result: cells && typeof cells === 'object' ? cells : null }];
  });
}

/**
 * Score a hook run from its state (results.hook) and its queue rows.
 *   · version 2: expected = planned × engines. Every planned question counts, queued or not.
 *   · version 1: expected = executed questions × engines. A stopped adaptive hook is scored on
 *     what it asked, never padded to six. A provider-failure stop is never complete.
 *   · no hook marker: expected = the queued questions × the engines each row asked.
 */
export function scoreHookRun(state: unknown, rows: readonly HookScoreRow[], ctx: HookScoreContext = {}): HookScore {
  const v1 = !isHookStateV2(state) && isV1(state) ? state as V1Like : null;
  const v2 = isHookStateV2(state) ? state : null;
  const shape: HookShape = v2 ? 'six' : v1 ? 'adaptive_legacy' : 'legacy';

  /* ⛔ ONE ROW PER QUESTION. A retry reuses its row. If a duplicate row for the same question
     ever appeared, the done one wins, and a question is still only counted once per engine. */
  const byQuestion = new Map<string, HookScoreRow>();
  for (const r of rows) {
    const k = String(r.question ?? '').trim().toLowerCase();
    if (!k) continue;
    const prev = byQuestion.get(k);
    if (!prev || (prev.status !== 'done' && r.status === 'done')) byQuestion.set(k, r);
  }

  const questions: string[] = v2 ? askedHookQuestions(v2)
    : v1 ? v1.planned.slice(0, Math.max(0, Math.min(v1.planned.length, Number(v1.executed) || 0)))
    : [...byQuestion.values()].map((r) => r.question);

  const results: HookResult[] = [];
  const stamped = auditRecordsOverviews(rows.map((r) => ({ cells: r.result })));
  const overviews: HookOverview[] = [];
  questions.forEach((question, questionIndex) => {
    const row = byQuestion.get(question.trim().toLowerCase());
    const engines = v2 ? (v2.engines.length ? v2.engines : [...HOOK_ENGINES]) : rowEngines(row, HOOK_ENGINES);
    const cells = row?.status === 'done' && row.result && typeof row.result === 'object' ? row.result as Record<string, unknown> : null;
    const rowPending = !row || PENDING_ROW.has(String(row.status ?? ''));
    for (const engine of HOOK_ENGINES.filter((e) => engines.includes(e))) {
      const label = HOOK_ENGINE_LABELS[engine] ?? engine;
      const cell = cells ? cells[engine] : undefined;
      let status: HookResultStatus;
      if (cells && hasAnswer(cell)) status = cellNamed(cell as NamedCell, ctx.named) ? 'named' : 'not_named';
      else if (rowPending) status = 'pending';
      else status = 'failed';
      const valid = status === 'named' || status === 'not_named';
      const raw = valid ? stringList((cell as { competitors?: unknown }).competitors) : [];
      results.push({
        questionIndex, question, engine, label, status,
        competitors: ctx.cleanCompetitors ? ctx.cleanCompetitors(raw) : raw,
        answerExcerpt: valid ? String((cell as { answer_text: string }).answer_text).trim().slice(0, 600) : '',
        citations: valid ? citationList((cell as { citations?: unknown }).citations) : [],
      });
    }
    /* Every question gets an overview entry (2026-10-19): the chip is always drawn; an audit that holds
       nothing about the overview reads 'not_recorded', never "not shown". */
    {
      const ov = overviewFor(row ? { status: row.status, cells: row.result } : null, { stamped, named: ctx.named });
      overviews.push({
        ...ov, questionIndex, question,
        citations: citationList(ov.citations),
        competitors: ctx.cleanCompetitors ? ctx.cleanCompetitors(ov.competitors) : ov.competitors,
      });
    }
  });

  const count = (s: HookResultStatus, list = results) => list.filter((r) => r.status === s).length;
  const named = count('named');
  const valid = named + count('not_named');
  const expected = results.length;
  /* A version-1 hook that stopped on a provider failure, or never stopped, is not complete, even
     if the cells it has are all valid: the plan itself did not finish. */
  const v1Finished = !v1 || v1.stop_reason === 'visibility_gap_found' || v1.stop_reason === 'max_questions_reached';
  /* A SEQUENTIAL hook is finished only once it STOPPED for a scoreable reason: a run still asking, a
     failure or a spend cap never has a score (a stop while some answer failed is also caught by
     valid === expected below). */
  const seqFinished = !isSequentialHookState(v2) || v2.stop_reason === 'not_named' || v2.stop_reason === 'max_questions_reached';
  /* A NEW hook must have exactly three questions. Fewer (the plan could not be topped up) means
     incomplete, whatever the results say. Old audits keep their own denominators. */
  const questionShortfall = !!v2 && v2.planned.length < HOOK_SCORE_QUESTIONS;
  const complete = expected > 0 && valid === expected && v1Finished && seqFinished && !questionShortfall;

  const perEngine: HookEngineTally[] = HOOK_ENGINES.map((engine) => {
    const mine = results.filter((r) => r.engine === engine);
    return {
      engine, label: HOOK_ENGINE_LABELS[engine] ?? engine,
      named: count('named', mine), valid: count('named', mine) + count('not_named', mine),
      expected: mine.length, failed: count('failed', mine), pending: count('pending', mine),
    };
  }).filter((t) => t.expected > 0);

  const misses = results.filter((r) => r.status === 'not_named');
  /* ⛔ AN EARLY-STOP (v1) HOOK ALREADY NAMED ITS GAP (2026-09-27). The report, the Call Script and the
     send path (resolveAuditReplyVars → the report's hook gap) quote the gap the audit STORED when it
     stopped. Re-ranking that audit's misses here picked a different question for the Inbox card and the
     voice note (Locksmiths-Manchester: stored Q3, re-ranked Q1). So a v1 hook's pick IS its stored gap,
     whenever that exact question + engine is a valid miss; only a gap that cannot be found falls back. */
  const storedGap = v1?.gap && typeof v1.gap === 'object'
    ? misses.find((m) => m.questionIndex === Number(v1.gap!.question_index) && m.engine === v1.gap!.engine) ?? null
    : null;
  const pick: HookPick | null = storedGap
    ? { questionIndex: storedGap.questionIndex, question: storedGap.question, engine: storedGap.engine, label: storedGap.label, competitors: [...storedGap.competitors], answerExcerpt: storedGap.answerExcerpt }
    : pickHookResult(misses, { town: ctx.town ?? '', trade: ctx.trade ?? '', businessName: ctx.named?.businessName });
  const gaShown = overviews.filter((o) => o.state === 'shown').length;
  const gaNamed = overviews.filter((o) => o.state === 'shown' && o.named === true).length;
  const method: ScoringMethod = ctx.scoringMethod === 2 ? 2 : 1;
  const sNamed = method === 2 ? named + gaNamed : named;
  const sExpected = method === 2 ? expected + gaShown : expected;
  const scored: HookScored = {
    method, named: sNamed, expected: sExpected,
    percent: complete && sExpected > 0 ? Math.round((sNamed / sExpected) * 100) : null,
    googleAi: { shown: gaShown, named: gaNamed, notShown: overviews.filter((o) => o.state === 'not_shown').length, inScore: method === 2 },
  };
  return {
    scored,
    shape, expected, valid, named,
    failed: count('failed'), pending: count('pending'),
    complete,
    percent: complete ? Math.round((named / expected) * 100) : null,
    perEngine, results, misses,
    hook: complete ? pick : null,
    allNamed: complete && named === expected,
    questionShortfall,
    overviews,
  };
}

interface V1Like { version: 1; planned: string[]; executed: number; stop_reason: string | null; gap?: { question_index?: unknown; engine?: string } | null }
function isV1(v: unknown): boolean {
  return !!v && typeof v === 'object' && (v as { version?: unknown }).version === 1 &&
    Array.isArray((v as { planned?: unknown }).planned);
}

/* ── The hook pick ─────────────────────────────────────────────────────────────────────────── */

/** Does the question name the business's own core trade? A crude stem match that only ever ADDS
 *  to a question's rank and never invents a service. */
function mentionsTrade(question: string, trade: string): boolean {
  const q = question.toLowerCase();
  return trade.toLowerCase().split(/[^a-z]+/).filter((w) => w.length >= 4)
    .some((w) => q.includes(w.replace(/(ies|es|s)$/, '')));
}

/** Rank one missed search as an outreach hook: commercial intent, local relevance, understandable
 *  wording (hookBreadthScore), the core trade, and useful competitor names (up to three, the
 *  number the competitor hook needs). */
export function hookMissScore(r: Pick<HookResult, 'question' | 'competitors'>, ctx: { town: string; trade: string }): number {
  return hookBreadthScore(r.question, ctx.town) +
    (ctx.trade && mentionsTrade(r.question, ctx.trade) ? 2 : 0) +
    Math.min(3, r.competitors.length);
}

/**
 * The strongest genuine missed search. Gemini misses first, then ChatGPT — inside each pass below.
 * No miss on either engine means no hook, and nothing is fabricated. Ties keep question order.
 * ⛔ THE COMPETITORS TRAVEL WITH THE RESULT. They are the picked cell's own list, never another
 * question's and never another engine's.
 * ⛔ A MISS THAT CAN FILL THE COMPETITOR TEMPLATE WINS (2026-10-01, Paul: "it should find 3 competitors
 * and use them in the template"). Within an engine, a miss naming at least RIVALS_REQUIRED rivals ranks
 * above one that cannot, then the score. DM Roofing: the emergency search (2 names) out-scored the
 * roof-repair search (5 names) on the trade-word bonus, so the follow-up was refused with 5-name
 * evidence in hand. The voice-note script already ranked this way (voiceNoteScript.ts). Nothing is
 * padded or borrowed: fewer than three in every miss still refuses.
 * ⛔ THREE RIVALS BEAT THE ENGINE ORDER (2026-10-30, Paul). FIRST PASS: the best miss naming at least
 * RIVALS_REQUIRED rivals, engines in HOOK_PICK_ENGINE_ORDER — so a Gemini miss with three still wins, but a
 * ChatGPT miss with three now beats a Gemini miss with one (WSH Electrical: Gemini 1 name, ChatGPT 3, the
 * follow-up was refused). Only when no miss on any engine has three does the old rule run unchanged.
 * The business itself never counts as its own rival (excludeSelfRivals, when the caller gives the name).
 */
export function pickHookResult(
  misses: readonly HookResult[],
  ctx: { town: string; trade: string; businessName?: string | null },
): HookPick | null {
  const pool = misses
    .filter((m) => m.status === 'not_named')
    .map((m) => ({ ...m, competitors: excludeSelfRivals(m.competitors, ctx.businessName, nameMatches) }));
  const best = (list: typeof pool) => list
    .map((m) => ({ m, s: hookMissScore(m, ctx), full: m.competitors.length >= RIVALS_REQUIRED, first: m.questionIndex === 0 && isBestFirstQuestion(m.question) }))
    /* ⛔ The hook quotes question 1 ("Who is the best … in …?") when it is a miss that can name three rivals
       (Paul, 2026-10-23). Old audits have no such Q1, so nothing about them changes. */
    .sort((a, b) => Number(b.full && b.first) - Number(a.full && a.first) || Number(b.full) - Number(a.full) || b.s - a.s || a.m.questionIndex - b.m.questionIndex)[0].m;
  const asPick = (m: (typeof pool)[number]): HookPick => ({
    questionIndex: m.questionIndex, question: m.question, engine: m.engine, label: m.label,
    competitors: [...m.competitors], answerExcerpt: m.answerExcerpt,
  });
  for (const engine of HOOK_PICK_ENGINE_ORDER) {
    const full = pool.filter((m) => m.engine === engine && m.competitors.length >= RIVALS_REQUIRED);
    if (full.length) return asPick(best(full));
  }
  for (const engine of HOOK_PICK_ENGINE_ORDER) {
    const mine = pool.filter((m) => m.engine === engine);
    if (mine.length) return asPick(best(mine));
  }
  return null;
}

/** "67% named (4/6)". Only for a complete score. The caller shows progress otherwise. */
export function hookScoreHeadline(score: Pick<HookScore, 'complete' | 'percent' | 'named' | 'expected'>): string | null {
  if (!score.complete || score.percent === null) return null;
  return `${score.percent}% named (${score.named}/${score.expected})`;
}

/** The engine-specific sentence for a miss. It never says "AI" when only one engine missed. */
export function hookMissSentence(engineLabel: string): string {
  return `${engineLabel} didn't name you for this search.`;
}
