/* Security finding filter (2026-12-07, feat/security-finding-filter): Yes only for a REAL security problem, never SEO / speed / hygiene. */
import { readFileSync } from "node:fs";
import { securityFindingSentence, isSecurityFinding, siteDownMatches, siteDownState, securityFindingMatches, securityFindingState, securityLabels, splitFindings, riskBadgeView } from "../src/lib/secureSites.ts";

let f = 0;
const ok = (c: boolean, l: string) => { if (!c) f++; console.log(`${c ? "PASS" : "FAIL"} ${l}`); };

const F = (id: string, kind: string, level: string, text = id) => ({ id, kind, level, text, evidence: "e" });
const WP = (have: string, level = "high") => F("wp-core", "wordpress", level, `The site is running WordPress ${have}; the current version is 7.1.5.`);
const risk = (findings: ReturnType<typeof F>[], level = "high") => ({ site_risk: level, site_risk_at: "2026-12-07T12:00:00Z", site_risk_findings: { version: 1, findings, wordpress: null } }) as never;

/* each real security kind counts */
ok(securityFindingState(risk([WP("6.0.1")])) === "yes" && securityFindingState(risk([WP("5.8")])) === "yes", "WordPress a major version behind AND 3+ years old = security");
/* the 11 leads Paul named: 6.8.13 / 7.0.9 beside 7.1.5 are high / medium in the stored level but NOT said by the page rule */
ok(securityFindingState(risk([WP("6.8.13")])) === "no" && securityFindingState(risk([WP("7.0.9", "medium")], "medium")) === "no" && securityFindingState(risk([WP("6.9.4")])) === "no", "recent WordPress (6.8 / 6.9 / 7.0) is NOT security, whatever the stored level says");
ok(securityFindingState(risk([F("no-https", "https", "high")])) === "yes", "no HTTPS = security");
ok(securityFindingState(risk([F("certificate", "certificate", "high")])) === "yes", "certificate error = security");
ok(securityFindingState(risk([F("hidden-spam", "hidden_spam", "high")])) === "yes" && securityFindingState(risk([F("redirect", "redirect_script", "high")])) === "yes", "spam / hacked content = security");
ok(securityFindingState(risk([F("down", "down", "medium")], "medium")) === "no", "site down is NOT inside Security finding");
ok(siteDownState(risk([F("down", "down", "medium")], "medium")) === "yes" && siteDownMatches(risk([F("down", "down", "medium")], "medium"), "yes") && !siteDownMatches(risk([F("down", "down", "medium")], "medium"), "no") && siteDownState(risk([F("slow", "slow", "medium")], "medium")) === "no" && siteDownState(null) === "unknown", "Site down is its own Yes / No filter");
ok(securityFindingState(risk([F("google-warning", "google_warning", "high")])) === "yes", "Web Risk flag = security");

/* SEO / content / hygiene never count, even when they push the pill to medium or high */
ok(securityFindingState(risk([F("slow", "slow", "medium")], "medium")) === "no", "slow page is not security");
ok(securityFindingState(risk([F("headers", "headers", "low")], "low")) === "no", "missing headers are not security");
ok(securityFindingState(risk([F("plugin-a", "plugin", "medium")], "medium")) === "no", "an old plugin on its own is not counted");
ok(securityFindingState(risk([WP("7.1.0", "low")], "low")) === "no", "WordPress one patch behind is not said");
ok(!isSecurityFinding(WP("6.8.13"), "2026-12-07T12:00:00Z") && isSecurityFinding(WP("6.0.1"), "2026-12-07T12:00:00Z") && !isSecurityFinding(WP("6.0.1"), "2023-01-01T00:00:00Z"), "the years are counted from the check date");
ok(securityFindingState(risk([F("http-no-redirect", "https", "medium")], "medium")) === "no", "http without redirect (https works) is not 'no HTTPS'");
ok(!isSecurityFinding(F("x", "mystery", "high")), "an unknown kind is not counted");

/* split + labels + filter */
const mixed = risk([F("no-https", "https", "high"), F("hidden-spam", "hidden_spam", "high"), F("redirect", "redirect_script", "high"), F("slow", "slow", "medium"), F("headers", "headers", "low"), F("down", "down", "medium")]);
const s = splitFindings(mixed);
ok(s.security.length === 3 && s.other.length === 3, "the panel split: 3 security, 3 other (slow, headers, down)");
ok(securityLabels(mixed).join("|") === "Not secure|Spam / hacked content", "labels de-duplicated (spam and redirect read the same)");
ok(securityFindingMatches(mixed, "yes") && !securityFindingMatches(mixed, "no") && securityFindingMatches(mixed, "all"), "Yes keeps it, No drops it");
const clean = risk([F("slow", "slow", "medium")], "medium");
ok(!securityFindingMatches(clean, "yes") && securityFindingMatches(clean, "no"), "a checked site with only SEO notes is a No");
ok(securityFindingState(null) === "unknown" && !securityFindingMatches(null, "yes") && !securityFindingMatches(null, "no") && securityFindingMatches(null, "all"), "an unchecked lead is in neither Yes nor No");
ok(securityFindingState({ site_risk: "low", site_risk_findings: null } as never) === "unknown", "a level with no stored findings is unknown, not No");

/* Outreach badge (2026-12-08): red only for Security finding Yes, plain words; everything else grey */
const wp65 = (x: string) => F("wp-core", "wordpress", "high", `The site is running WordPress ${x}; the current version is 7.1.5.`);
const b = (r: never) => riskBadgeView(r);
ok(b(risk([wp65("6.5.15"), F("plugin-a", "plugin", "medium")]))?.tone === "grey" && b(risk([wp65("6.5.15"), F("plugin-a", "plugin", "medium")]))?.label === "Minor notes", "WP 6.5.15 + old plugin = grey Minor notes, not red");
ok(b(risk([wp65("5.8")]))?.tone === "red" && b(risk([wp65("5.8")]))?.label === "Old WordPress (2021)", "WP 5.8 = red Old WordPress (2021)");
ok(b(risk([F("no-https", "https", "high")]))?.label === "Not secure" && b(risk([F("certificate", "certificate", "high")]))?.label === "Warning page" && b(risk([F("google-warning", "google_warning", "high")]))?.label === "Google warning" && b(risk([F("hidden-spam", "hidden_spam", "high")]))?.label === "Spam / hacked content", "real security kinds are red with plain words");
ok(b(risk([F("slow", "slow", "medium")], "medium"))?.tone === "grey" && b(risk([F("down", "down", "medium")], "medium"))?.tone === "grey", "slow / down = grey");
ok(b(null) === null && b({ site_risk: "high", site_risk_findings: { version: 1, findings: [], wordpress: null, couldntCheck: true } } as never) === null, "unchecked / couldn't check keep the old display");
ok(b(risk([], "low"))?.label === "No notes", "clean site = grey No notes");

/* wiring */
const table = readFileSync(new URL("../src/components/OutreachTable.tsx", import.meta.url), "utf8");
ok(/securityFindingMatches\(crawlByLeadId\.get\(lead\.id\)\?\.siteRisk, secFilter\)/.test(table) && /isYesNoFilter\(parsed\.secFilter\)/.test(table) && /setSecFilter\('all'\)/.test(table), "Outreach filters, remembers and clears the security filter");
const panel = readFileSync(new URL("../src/components/SiteRiskBadge.tsx", import.meta.url), "utf8");
ok(/data-testid="site-down-state"/.test(panel) && /siteDownMatches[(]crawlByLeadId/.test(table) && /data-testid="security-finding-state"/.test(panel) && /site-risk-security/.test(panel) && /site-risk-other/.test(panel), "lead panel shows the Yes/No and the split");

/* server-side scan: bounded, internal door only, sends nothing */
const fn = readFileSync(new URL("../supabase/functions/site-risk-backfill/index.ts", import.meta.url), "utf8");
ok(/requireAdmin/.test(fn) && /x-internal-job/.test(fn) && /scan === true/.test(fn), "scan is admin / internal only");
ok(/SCAN_MAX_LIMIT = 8/.test(fn) && /SCAN_MAX_BATCHES = 2_500/.test(fn) && /batchesLeft > 1/.test(fn), "scan batches and chain length are capped");
ok(!/whatsapp|send-sms|send-email|queue/i.test(fn.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "")), "the scan touches no sender or queue");

ok(/site_risk_scan_settings/.test(fn) && /gate\.stopped !== false/.test(fn) && /action: act, stopped/.test(fn), "stop switch: read before every batch, unreadable = stopped, admin can stop / resume / status");
const mig2 = readFileSync(new URL("../supabase/migrations/20270104090000_site_risk_scan_stop.sql", import.meta.url), "utf8");
ok(/enable row level security/.test(mig2) && /revoke all on public\.site_risk_scan_settings from anon, authenticated/.test(mig2) && !/drop |delete |truncate /i.test(mig2), "stop-switch migration is additive, RLS on, service role only");

/* security_finding_reengage {{2}} suggestion (2026-12-08): plain words, only for a real security finding, never "hacked". */
ok(securityFindingSentence(risk([F("no-https", "https", "high")])) === 'your website shows visitors a "Not secure" warning', "no HTTPS reads as a Not secure warning");
ok(securityFindingSentence(risk([F("cert", "certificate", "high")])) === "your website shows visitors a security warning page", "certificate error reads as a security warning page");
ok(/spam content/.test(securityFindingSentence(risk([F("spam", "hidden_spam", "high")]))) && !/hack/i.test(securityFindingSentence(risk([F("spam", "hidden_spam", "high")]))), "hidden spam says spam, never hacked");
ok(securityFindingSentence(risk([F("slow", "slow", "medium"), F("hdr", "headers", "low")])) === "", "SEO / speed / header notes give no suggestion");
ok(securityFindingSentence(null) === "" && securityFindingSentence({ site_risk: "high", site_risk_at: "2026-12-07T12:00:00Z", site_risk_findings: { version: 1, findings: [F("no-https", "https", "high")], couldntCheck: true } } as never) === "", "unchecked / couldn't check = no suggestion");
ok(securityFindingSentence(risk([F("no-https", "https", "high"), F("cert", "certificate", "high")])).includes("security warning page"), "the most serious finding wins");

console.log(f ? `\n${f} FAILED` : "\nALL PASSED");
process.exit(f ? 1 : 0);
