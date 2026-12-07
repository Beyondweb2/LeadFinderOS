/* Security finding filter (2026-12-07, feat/security-finding-filter): Yes only for a REAL security problem, never SEO / speed / hygiene. */
import { readFileSync } from "node:fs";
import { isSecurityFinding, securityFindingMatches, securityFindingState, securityLabels, splitFindings } from "../src/lib/secureSites.ts";

let f = 0;
const ok = (c: boolean, l: string) => { if (!c) f++; console.log(`${c ? "PASS" : "FAIL"} ${l}`); };

const F = (id: string, kind: string, level: string) => ({ id, kind, level, text: id, evidence: "e" });
const risk = (findings: ReturnType<typeof F>[], level = "high") => ({ site_risk: level, site_risk_findings: { version: 1, findings, wordpress: null } }) as never;

/* each real security kind counts */
ok(securityFindingState(risk([F("wp-core", "wordpress", "high")])) === "yes", "WordPress several releases behind = security");
ok(securityFindingState(risk([F("wp-core", "wordpress", "medium")], "medium")) === "yes", "WordPress a few releases behind = security");
ok(securityFindingState(risk([F("no-https", "https", "high")])) === "yes", "no HTTPS = security");
ok(securityFindingState(risk([F("certificate", "certificate", "high")])) === "yes", "certificate error = security");
ok(securityFindingState(risk([F("hidden-spam", "hidden_spam", "high")])) === "yes" && securityFindingState(risk([F("redirect", "redirect_script", "high")])) === "yes", "spam / hacked content = security");
ok(securityFindingState(risk([F("down", "down", "medium")], "medium")) === "yes", "site down = security");
ok(securityFindingState(risk([F("google-warning", "google_warning", "high")])) === "yes", "Web Risk flag = security");

/* SEO / content / hygiene never count, even when they push the pill to medium or high */
ok(securityFindingState(risk([F("slow", "slow", "medium")], "medium")) === "no", "slow page is not security");
ok(securityFindingState(risk([F("headers", "headers", "low")], "low")) === "no", "missing headers are not security");
ok(securityFindingState(risk([F("plugin-a", "plugin", "medium")], "medium")) === "no", "an old plugin on its own is not counted");
ok(securityFindingState(risk([F("wp-core", "wordpress", "low")], "low")) === "no", "WordPress one patch behind is not said");
ok(securityFindingState(risk([F("http-no-redirect", "https", "medium")], "medium")) === "no", "http without redirect (https works) is not 'no HTTPS'");
ok(!isSecurityFinding(F("x", "mystery", "high")), "an unknown kind is not counted");

/* split + labels + filter */
const mixed = risk([F("no-https", "https", "high"), F("hidden-spam", "hidden_spam", "high"), F("redirect", "redirect_script", "high"), F("slow", "slow", "medium"), F("headers", "headers", "low")]);
const s = splitFindings(mixed);
ok(s.security.length === 3 && s.other.length === 2, "the panel split: 3 security, 2 other");
ok(securityLabels(mixed).join("|") === "No HTTPS|Spam / hacked content", "labels de-duplicated (spam and redirect read the same)");
ok(securityFindingMatches(mixed, "yes") && !securityFindingMatches(mixed, "no") && securityFindingMatches(mixed, "all"), "Yes keeps it, No drops it");
const clean = risk([F("slow", "slow", "medium")], "medium");
ok(!securityFindingMatches(clean, "yes") && securityFindingMatches(clean, "no"), "a checked site with only SEO notes is a No");
ok(securityFindingState(null) === "unknown" && !securityFindingMatches(null, "yes") && !securityFindingMatches(null, "no") && securityFindingMatches(null, "all"), "an unchecked lead is in neither Yes nor No");
ok(securityFindingState({ site_risk: "low", site_risk_findings: null } as never) === "unknown", "a level with no stored findings is unknown, not No");

/* wiring */
const table = readFileSync(new URL("../src/components/OutreachTable.tsx", import.meta.url), "utf8");
ok(/securityFindingMatches\(crawlByLeadId\.get\(lead\.id\)\?\.siteRisk, secFilter\)/.test(table) && /isYesNoFilter\(parsed\.secFilter\)/.test(table) && /setSecFilter\('all'\)/.test(table), "Outreach filters, remembers and clears the security filter");
const panel = readFileSync(new URL("../src/components/SiteRiskBadge.tsx", import.meta.url), "utf8");
ok(/data-testid="security-finding-state"/.test(panel) && /site-risk-security/.test(panel) && /site-risk-other/.test(panel), "lead panel shows the Yes/No and the split");

/* server-side scan: bounded, internal door only, sends nothing */
const fn = readFileSync(new URL("../supabase/functions/site-risk-backfill/index.ts", import.meta.url), "utf8");
ok(/requireAdmin/.test(fn) && /x-internal-job/.test(fn) && /scan === true/.test(fn), "scan is admin / internal only");
ok(/SCAN_MAX_LIMIT = 8/.test(fn) && /SCAN_MAX_BATCHES = 2_500/.test(fn) && /batchesLeft > 1/.test(fn), "scan batches and chain length are capped");
ok(!/whatsapp|send-sms|send-email|queue/i.test(fn.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "")), "the scan touches no sender or queue");

ok(/site_risk_scan_settings/.test(fn) && /gate\.stopped !== false/.test(fn) && /action: act, stopped/.test(fn), "stop switch: read before every batch, unreadable = stopped, admin can stop / resume / status");
const mig2 = readFileSync(new URL("../supabase/migrations/20270104090000_site_risk_scan_stop.sql", import.meta.url), "utf8");
ok(/enable row level security/.test(mig2) && /revoke all on public\.site_risk_scan_settings from anon, authenticated/.test(mig2) && !/drop |delete |truncate /i.test(mig2), "stop-switch migration is additive, RLS on, service role only");

console.log(f ? `\n${f} FAILED` : "\nALL PASSED");
process.exit(f ? 1 : 0);
