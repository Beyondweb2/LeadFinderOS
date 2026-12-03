/* AUDITS RUN BEFORE THEY PAID (2026-12-03, docs/earlier-audits-paid-client.md).
   The fixture is London Domestic Maintenance's real shape: ten rows, three real measurements, one set of 20. */
import fs from "node:fs";
import { earlierAudits, isFullBaseline, paidAtOf, presaleBaseline, presaleConcerns, presaleMarkOf, type AuditHistoryRow } from "../src/lib/earlierAudits.ts";
import { describeStartSkip } from "../src/lib/paidBaselineState.ts";

let pass = 0, fail = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => { if (cond) pass++; else { fail++; console.error("✗ " + name, extra ?? ""); } };
const read = (f: string) => fs.readFileSync(f, "utf8").replace(/\r\n/g, "\n");

const TWENTY = [
  "plumber in Tower Hamlets", "boiler service in Hackney", "gas engineer in Tower Hamlets", "electrician in Bow", "electrician in East London",
  "EICR certificate in Tower Hamlets", "maintenance company for property managers in London", "emergency electrician in London", "emergency plumber in Bow",
  "gas safety certificate in Tower Hamlets", "emergency plumber in Hackney", "plumber in Stratford", "emergency electrician in Hackney", "electrician in Mile End",
  "property maintenance company in East London", "property maintenance in Mile End", "emergency plumber in East London", "gas engineer in East London",
  "boiler service in Bow", "consumer unit replacement in Hackney",
];
const qs = (n: number, t: string) => Array.from({ length: n }, (_, i) => `${t} question ${i}`);
const row = (id: string, p: Partial<AuditHistoryRow> & { questions: number }): AuditHistoryRow => ({
  id, short_code: id, created_at: "2026-11-11T10:00:00Z", archived: false, audit_purpose: "discovery", is_market: false, is_measurement: false,
  target_runs: 3, total_runs: 3, complete_runs: 3, question_rows: p.questions * 3, full_rows: p.questions * 3, answers: p.questions * 6, named: 0,
  first_run_at: p.created_at ?? "2026-11-11T10:00:00Z", copied_from: null, question_list: qs(p.questions, id), ...p,
});
const d11 = qs(40, "d11"), d16 = qs(40, "d16");
const LDM: AuditHistoryRow[] = [
  row("d11", { questions: 40, question_list: d11 }),
  row("d11copy", { questions: 40, question_list: d11, created_at: "2026-11-15T10:00:00Z", copied_from: "d11" }),
  row("d16", { questions: 40, question_list: d16, created_at: "2026-11-16T10:00:00Z" }),
  row("d16copy1", { questions: 40, question_list: d16, created_at: "2026-11-17T10:00:00Z", copied_from: "d16" }),
  row("d16copy2", { questions: 40, question_list: d16, created_at: "2026-11-18T10:00:00Z", copied_from: "d16copy1" }),
  row("d21", { questions: 39, created_at: "2026-11-21T10:00:00Z" }),
  row("t0", { questions: 20, audit_purpose: "targeted", archived: true, created_at: "2026-11-14T09:00:00Z", copied_from: "d11" }),
  row("t1", { questions: 20, audit_purpose: "targeted", question_list: TWENTY, created_at: "2026-11-14T10:00:00Z", copied_from: "d11" }),
  row("t2", { questions: 20, audit_purpose: "targeted", question_list: [...TWENTY].reverse(), created_at: "2026-11-14T11:00:00Z", copied_from: "d11" }),
  row("t3", { questions: 20, audit_purpose: "targeted", question_list: TWENTY, created_at: "2026-11-15T11:00:00Z", copied_from: "t2" }),
];
const paidAt = "2026-12-02T06:39:14Z", nowMs = Date.parse("2026-12-03T12:00:00Z");

const list = earlierAudits(LDM, { paidAt });
ok("ten rows are four lines: three wide checks and one set of 20", list.length === 4 && list.filter((a) => a.kind === "discovery").length === 3, list.map((a) => a.audit_id));
ok("the newest copy is the linked one", list.some((a) => a.audit_id === "d16copy2") && list.some((a) => a.audit_id === "t3"));
ok("a copy keeps the day the answers were ASKED", list.find((a) => a.audit_id === "t3")?.measured_at === "2026-11-11T10:00:00Z");
ok("newest first", list[0].audit_id === "d21");
const found = presaleBaseline(LDM, { paidAt, nowMs });
ok("the full baseline is the hand-picked 20, not a wide check", found?.audit_id === "t3" && found.full_baseline && found.answers === 120);

ok("asked after they paid is not something they arrived with", presaleBaseline(LDM, { paidAt: "2026-11-10T00:00:00Z", nowMs }) === null && earlierAudits(LDM, { paidAt: "2026-11-10T00:00:00Z" }).length === 0);
ok("an unknown payment time decides nothing", presaleBaseline(LDM, { paidAt: null, nowMs }) === null);
ok("answers older than 90 days are not day 0", presaleBaseline(LDM, { paidAt, nowMs: Date.parse("2027-03-01T00:00:00Z") }) === null);
const t3 = LDM[9];
ok("19 questions is not a baseline", !isFullBaseline({ ...t3, questions: 19 }));
ok("two finished runs is not a baseline", !isFullBaseline({ ...t3, complete_runs: 2 }));
ok("one answer missing from one engine is not a baseline", !isFullBaseline({ ...t3, full_rows: 59 }));
ok("a paid baseline, a re-measure, a market audit and an unknown purpose are never listed",
  earlierAudits([row("a", { questions: 20, audit_purpose: "baseline" }), row("b", { questions: 20, is_measurement: true }), row("c", { questions: 20, is_market: true }), row("d", { questions: 20, audit_purpose: "weekly_check" }), row("e", { questions: 20, audit_purpose: null })], { paidAt }).length === 0);
ok("the sale stamp wins over the payment day; a bare day is its end", paidAtOf({ sold_at: paidAt, payment_date: "2026-12-01" }) === paidAt && paidAtOf({ payment_date: "2026-12-01" }) === "2026-12-01T23:59:59Z" && paidAtOf({}) === null);

const ctx = { businessName: "London Domestic Maintenance", trade: "Property maintenance", town: "Tower Hamlets", services: ["Plumbing", "Gas safety certificates", "Boiler servicing", "Electrical work", "Landlord certificates"] };
const c = presaleConcerns(TWENTY, { ...ctx, excluded: ["emergency callouts"] });
ok("the five emergency questions are flagged once they say no emergency callouts, and nothing else", c.length === 5 && c.every((x) => /emergency/.test(x.question)), c);
ok("nothing excluded: nothing flagged", presaleConcerns(TWENTY, { ...ctx, excluded: [] }).length === 0);
ok("a mark needs an audit id", presaleMarkOf({ presale_baseline: {} }) === null && presaleMarkOf({ presale_baseline: { audit_id: "x" } })?.audit_id === "x" && presaleMarkOf(null) === null);

/* ── The engine ── */
const engine = read("supabase/functions/_shared/audit-baseline.ts");
const start = engine.slice(engine.indexOf("export async function startPaidBaseline("), engine.indexOf("export async function ensureBaselinesForPaidOnboardings("));
const adoptAt = start.indexOf("adoptPresaleBaseline(service"), askAt = start.indexOf("/functions/v1/create-ai-audit");
ok("the stored answers are used BEFORE anything could be asked", adoptAt > 0 && askAt > adoptAt);
ok("after the Access Date gate and after the claim", start.indexOf("awaiting_access_date") > 0 && start.indexOf("awaiting_access_date") < adoptAt && start.indexOf("claimHeld = true;") < adoptAt);
const branch = start.slice(start.indexOf("if (presale) {"), askAt);
ok("a refusal releases the claim and never falls through to a paid run", /if \(!adopted\.ok\) \{\s*await releaseClaim\(\);\s*return \{ ok: false/.test(branch) && /return \{ ok: true, audit_id: adopted\.audit_id \};\s*\}/.test(branch));
ok("the backstop only reads rows that can start", /\.in\("baseline_status", \["approved", "starting"\]\)\s*\.order\("updated_at"/.test(engine));
ok("waiting for the Access Date is said in words", /Access Date/.test(describeStartSkip("awaiting_access_date")));

const shared = read("supabase/functions/_shared/presale-baseline.ts");
ok("nothing here asks an engine, messages a client or touches Stripe", !/fetch\(|create-ai-audit|sendEmail|stripe/i.test(shared));
ok("automatic only when nothing is flagged, and never over drafted questions", shared.includes("if (!found || found.concerns.length) continue;") && shared.includes("o.baseline_questions.length)"));
ok("a fresh set approved afterwards: the old answers are history, not offered", shared.includes('const declined = !mark && (str(onboarding.baseline_status) === "approved"'));
const fn = read("supabase/functions/paid-baseline/index.ts");
ok("a prospect report is never read as the baseline", !/baseline_audit_id \?\? \(typeof row\.audit_id/.test(fn) && !/baseline_audit_id \|\| onboarding\?\.audit_id/.test(read("src/pages/ClientHub.tsx")));
ok("keeping flagged questions needs a written reason", fn.includes('"presale_reason_required"'));

const sql = read("supabase/migrations/20270101090000_presale_baseline.sql");
ok("both functions are service role only", (sql.match(/from public, anon, authenticated;/g) ?? []).length === 2 && (sql.match(/to service_role;/g) ?? []).length === 2);
ok("the pre-sale audit is copied, never changed", !/update public\.ai_|delete /i.test(sql));
ok("every approved question must be answered by both engines in every run", /q\.result \? 'chatgpt' and q\.result \? 'gemini'/.test(sql) && /if n <> 20/.test(sql));

const card = read("src/components/ClientIntakeCard.tsx");
ok("'No hook audit on file' only when nothing at all is on file", card.includes("if (!h && earlier.length) return null;"));

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
