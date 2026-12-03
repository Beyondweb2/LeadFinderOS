/* ════════════════════════════════════════════════════════════════════════════════════════════════
   THE AUDITS A CLIENT ARRIVES WITH (2026-12-03, docs/earlier-audits-paid-client.md).

   WHY. London Domestic Maintenance paid on 2 Dec with ten AI audits on the SAME lead, and their paid-client page said
   "No hook audit on file" and "Needs questions". No id was wrong. The page only knew two kinds of audit: the 3-question
   hook ('audit' / 'free_check' / no purpose) and the paid baseline ('baseline', by pointer). Theirs were 'discovery' and
   'targeted' (a baseline made from a Discovery), so every reader skipped them.

   TWO RULES, ONCE:
     1. earlierAudits: everything asked before they paid, one line per REAL measurement. A re-scored copy holds the same
        answers as its original, so it is the same line (the newest copy is the one linked).
     2. presaleBaseline: the full baseline among them, decided by SHAPE: exactly 20 questions, 3 finished runs, every one
        answered by ChatGPT AND Gemini. Never by a label, never "near enough".

   ⛔ A pre-sale baseline is only RECOGNISED here. It becomes the paid baseline through the normal approve → Access Date →
      start path (_shared/presale-baseline.ts), so day 0, the four-week re-measure and the first monthly payment run from
      the day it is adopted, never from the day a prospect was measured.

   Pure. Edge-reachable: relative .ts imports only.
   ════════════════════════════════════════════════════════════════════════════════════════════════ */
import { BASELINE_QUESTIONS, BASELINE_RUNS } from './auditQuestionCounts.ts';
import { EMERGENCY } from './baselineMix.ts';
import { nameIsTextJudgeable, nameMatches } from './nameMatch.ts';
import { buildServiceScope, questionScope } from './serviceScope.ts';

/** One row of public.lead_audit_history (migration 20270101090000). */
export interface AuditHistoryRow {
  id: string; short_code: string | null; created_at: string; archived: boolean; audit_purpose: string | null; is_market: boolean; is_measurement: boolean;
  target_runs: number; total_runs: number; complete_runs: number; questions: number; question_rows: number; full_rows: number; answers: number; named: number;
  first_run_at: string | null; copied_from: string | null; question_list: string[] | null;
}

export type EarlierKind = 'hook' | 'free_check' | 'discovery' | 'targeted';
export const EARLIER_KIND_LABEL: Record<EarlierKind, string> = {
  hook: 'Quick AI check', free_check: 'Free check', discovery: 'Discovery (wide check)', targeted: '20-question baseline (from the Discovery)',
};

export interface EarlierAudit {
  audit_id: string; short_code: string | null; kind: EarlierKind; label: string;
  /** When the answers were ASKED (a copy or a baseline made from a Discovery keeps the Discovery's date). */
  measured_at: string;
  questions: number; runs: number; answers: number; named: number;
  /** Exactly 20 questions x 3 runs, every one answered by ChatGPT and Gemini. */
  full_baseline: boolean;
  question_list: string[];
}

/** Old enough that the answers no longer describe "before we started". */
export const PRESALE_BASELINE_MAX_DAYS = 90;

/** ⛔ Positive: the four kinds a prospect can arrive with. A baseline, a measurement, a replay, a weekly check or an unknown purpose is none. */
export function earlierKind(r: Pick<AuditHistoryRow, 'audit_purpose' | 'is_market' | 'is_measurement' | 'target_runs'>): EarlierKind | null {
  if (r.is_market || r.is_measurement) return null;
  const p = (r.audit_purpose ?? '').trim().toLowerCase();
  if (p === 'audit') return 'hook';
  if (p === 'free_check') return 'free_check';
  if (p === 'discovery') return 'discovery';
  if (p === 'targeted') return 'targeted';
  /* No recorded purpose (before 2026-09-12): a multi-run one may be an old paid baseline, so only a single-run one is a hook. */
  return p === '' && !(Number(r.target_runs) > 1) ? 'hook' : null;
}

export const isFullBaseline = (r: Pick<AuditHistoryRow, 'questions' | 'total_runs' | 'complete_runs' | 'question_rows' | 'full_rows'>): boolean =>
  r.questions === BASELINE_QUESTIONS && r.total_runs === BASELINE_RUNS && r.complete_runs === BASELINE_RUNS
  && r.question_rows === BASELINE_QUESTIONS * BASELINE_RUNS && r.full_rows === r.question_rows;

const norm = (q: string) => q.trim().replace(/\s+/g, ' ').toLowerCase();
const ms = (iso: string | null | undefined) => { const t = Date.parse(String(iso ?? '')); return Number.isFinite(t) ? t : null; };

/** The run date of the audit the answers were first asked in, following the copies back. */
function askedAt(r: AuditHistoryRow, byId: Map<string, AuditHistoryRow>): string {
  let cur = r;
  for (let hop = 0; hop < 10 && cur.copied_from; hop++) {
    const next = byId.get(cur.copied_from);
    if (!next) break;
    cur = next;
  }
  return cur.first_run_at ?? cur.created_at;
}

/**
 * Every real measurement on file, newest first. `paidAt` keeps only what was asked before they paid (a Discovery run for the
 * client's own baseline afterwards is not something they arrived with); null keeps everything.
 */
export function earlierAudits(rows: readonly AuditHistoryRow[], opts: { paidAt?: string | null; baselineAuditId?: string | null } = {}): EarlierAudit[] {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const paid = ms(opts.paidAt);
  const seen = new Map<string, EarlierAudit & { made: number }>();
  for (const r of rows) {
    const kind = earlierKind(r);
    if (!kind || r.archived || r.id === opts.baselineAuditId || r.complete_runs < 1 || r.answers < 1) continue;
    const measured_at = askedAt(r, byId);
    const asked = ms(measured_at);
    if (paid !== null && (asked === null || asked > paid)) continue;
    const list = (r.question_list ?? []).filter((q) => typeof q === 'string' && !!q.trim());
    const key = `${kind}|${measured_at}|${list.map(norm).sort().join('|')}`;
    const made = ms(r.created_at) ?? 0;
    const cur = seen.get(key);
    if (cur && cur.made >= made) continue;
    seen.set(key, {
      audit_id: r.id, short_code: r.short_code, kind, label: EARLIER_KIND_LABEL[kind], measured_at,
      questions: r.questions, runs: r.complete_runs, answers: r.answers, named: r.named, full_baseline: isFullBaseline(r), question_list: list, made,
    });
  }
  return [...seen.values()].sort((a, b) => (ms(b.measured_at)! - ms(a.measured_at)!) || (b.made - a.made)).map(({ made: _made, ...e }) => e);
}

/** The full baseline measured before they paid, or null. A hand-picked 20 ('targeted') is preferred, then the newest answers.
 *  ⛔ Unknown payment time → null: "before they paid" must be a fact before it can decide a refund. */
export function presaleBaseline(rows: readonly AuditHistoryRow[], opts: { paidAt: string | null | undefined; nowMs: number }): EarlierAudit | null {
  if (ms(opts.paidAt) === null) return null;
  const full = earlierAudits(rows, { paidAt: opts.paidAt }).filter((a) => a.full_baseline && opts.nowMs - ms(a.measured_at)! <= PRESALE_BASELINE_MAX_DAYS * 86_400_000);
  return full.find((a) => a.kind === 'targeted') ?? full[0] ?? null;
}

/** The payment instant: the sale stamp, else the END of the recorded payment day. */
export function paidAtOf(lead: { sold_at?: string | null; payment_date?: string | null } | null | undefined): string | null {
  if (ms(lead?.sold_at) !== null) return String(lead!.sold_at);
  const d = String(lead?.payment_date ?? '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(d) ? `${d}T23:59:59Z` : null;
}

export interface PresaleConcern { question: string; reason: string }

/**
 * Why a pre-sale set should not become the refund's measuring stick without Paul looking. ⛔ Only facts the CLIENT gave us
 * since: a question about work they do not offer or do not want pushed, or one that names the business itself. Everything else
 * was Paul's own choice when he picked the 20.
 */
export function presaleConcerns(questions: readonly string[], i: { businessName: string; trade: string; town: string; services: string[]; excluded: string[] }): PresaleConcern[] {
  const scope = buildServiceScope({ services: i.services, notOffered: i.excluded, trade: i.trade, towns: [i.town].filter(Boolean) });
  const ctx = { trade: i.trade || null, town: i.town || null };
  const judge = !!i.businessName.trim() && nameIsTextJudgeable(i.businessName, ctx);
  /* "emergency callouts": the word that matters is the urgency, and the scope reader treats urgency as generic. Only an entry with
     nothing but urgency in it ("emergency callouts", "24/7 call outs") covers every urgent question; "emergency boiler repair" does not. */
  const urgentOnly = i.excluded.find((e) => EMERGENCY.test(e) && !e.replace(/24 ?\/ ?7|24[- ]?hours?|out of hours|emergency|emergencies|urgent|call[- ]?outs?|work|jobs?|services?|\band\b|\bor\b|[^a-z]/gi, '').trim());
  const out: PresaleConcern[] = [];
  for (const question of questions) {
    const s = questionScope(question, scope);
    if (s.verdict === 'not_offered') out.push({ question, reason: `about "${s.notOffered}", which they said to leave out` });
    else if (urgentOnly && s.urgent) out.push({ question, reason: `about "${urgentOnly}", which they said to leave out` });
    else if (judge && nameMatches(question, i.businessName, ctx)) out.push({ question, reason: 'names the business itself' });
  }
  return out;
}

/** The mark an approval carries when the answers already exist (onboarding_responses.baseline_meta.presale_baseline). */
export interface PresaleMark { audit_id: string; short_code: string | null; measured_at: string; by: 'auto' | 'paul'; at: string; reason?: string | null; concerns?: PresaleConcern[] }
export function presaleMarkOf(meta: unknown): PresaleMark | null {
  const m = (meta && typeof meta === 'object' ? (meta as { presale_baseline?: unknown }).presale_baseline : null) as Partial<PresaleMark> | null | undefined;
  return m && typeof m === 'object' && typeof m.audit_id === 'string' && !!m.audit_id ? (m as PresaleMark) : null;
}

/** What the paid-client page shows about it. */
export interface PresaleView {
  audit_id: string; short_code: string | null; measured_at: string; answers: number; named: number; questions: string[];
  concerns: PresaleConcern[];
  /** in_use = approved, the answers are copied in once the Access Date is confirmed; offered = Paul decides; declined = he chose a fresh run. */
  state: 'in_use' | 'offered' | 'declined';
}
