/* Secure sites outreach (2026-12-07): the no-audit check code, the plain findings, and the Outreach filters (src/lib/secureSites.ts). */
import { readFileSync } from "node:fs";
import { isLeadCheckCode, siteCheckUrl, splitCheckSlug, siteCheckLines, LEAD_CHECK_CODE_LEN } from "../src/lib/siteCheckReport.ts";
import { SHORT_CODE_ALPHABET, isShortCode } from "../src/lib/reportSlug.ts";
import { plainFindings, ukMobileMatches, wordPressMatches, wordPressState, isLtdOrLlpLead } from "../src/lib/secureSites.ts";
import type { CompaniesHouseCheckRow } from "../src/lib/companiesHouse.ts";

let f = 0;
const ok = (c: boolean, l: string) => { if (!c) f++; console.log(`${c ? "PASS" : "FAIL"} ${l}`); };

/* the code: 8 chars, never an audit code (6) */
ok(isLeadCheckCode("k4m2p9xz") && isLeadCheckCode("K4M2P9XZ"), "an 8-char code from the alphabet is a lead check code");
ok(!isLeadCheckCode("k4m2p9") && !isShortCode("k4m2p9xz"), "6-char audit codes and 8-char lead codes never clash");
ok(!isLeadCheckCode("k4m2p9x0") && !isLeadCheckCode("k4m2p9x-") && !isLeadCheckCode(""), "ambiguous / junk characters are refused");
ok(splitCheckSlug("k4m2p9xz-check") === "k4m2p9xz" && siteCheckUrl("k4m2p9xz") === "https://findable.live/r/k4m2p9xz-check", "same -check link shape");
const mig = readFileSync(new URL("../supabase/migrations/20270103090000_lead_check_code.sql", import.meta.url), "utf8");
ok(mig.includes(`'${SHORT_CODE_ALPHABET}'`) && mig.includes(`for i in 1..${LEAD_CHECK_CODE_LEN} loop`), "migration alphabet and length match the lib");
const code = mig.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
ok(code.includes("uuid_send(gen_random_uuid())") && !/[^_]random\(\)/.test(code), "the code comes from the cryptographic source, never random()");
ok(/my_role\(\) is distinct from 'admin' and not public\.can_work_lead/.test(mig) && /revoke all on function public\.lead_check_code\(uuid\) from public, anon/.test(mig), "mint is role-checked and not open to anon");
ok(/risk_not_high_or_medium/.test(mig), "a code is only minted for a high / medium site");

/* findings */
const F = (id: string, kind: string, level: string, text: string) => ({ id, kind, level, text, evidence: "e" });
const risk = (findings: ReturnType<typeof F>[], wordpress: unknown, level = "high") => ({ site_risk: level, site_risk_findings: { version: 1, findings, wordpress } }) as never;
const r = risk([
  F("headers", "headers", "low", "no headers"), F("plugin-a", "plugin", "medium", "a"), F("plugin-b", "plugin", "low", "b"),
  F("no-https", "https", "high", 'The site is not on HTTPS, so browsers label it "Not secure".'), F("slow", "slow", "medium", "slow"),
], { version: "5.8", source: "generator tag", plugins: [] });
const pf = plainFindings(r);
ok(pf.lines.length === 3 && pf.lines[0].level === "high" && pf.lines[0].text.includes("HTTPS"), "high first, plain text kept");
ok(pf.lines.filter((l) => /add-on/.test(l.text)).length === 1 && pf.minor === 2, "plugins fold to one line; low ones only counted");
ok(plainFindings(null).lines.length === 0 && plainFindings(risk([], null, "low")).lines.length === 0, "no stored risk / no findings = nothing said");
ok(siteCheckLines(null, new Date().toISOString()).length === 0, "page lines unchanged for no findings");

/* filters */
ok(wordPressState(r) === "yes" && wordPressState(risk([], null, "low")) === "no" && wordPressState(null) === "unknown" && wordPressState({ site_risk: null, site_risk_findings: null }) === "unknown", "WordPress is yes / no / unknown, never guessed");
ok(wordPressMatches(r, "yes") && !wordPressMatches(r, "no") && wordPressMatches(null, "all") && !wordPressMatches(null, "yes") && !wordPressMatches(null, "no"), "an unchecked site is in neither yes nor no");
ok(ukMobileMatches("07700 900123", "yes") && ukMobileMatches("+447700900123", "yes") && !ukMobileMatches("01632 960001", "yes") && ukMobileMatches("01632 960001", "no") && ukMobileMatches(null, "no") && ukMobileMatches("x", "all"), "UK mobile (07) yes / no");
const row = (type: string, status = "active", match = "strong") => ({ place_id: "p1", match, company_status: status, company_type: type }) as unknown as CompaniesHouseCheckRow;
const lead = { id: "l1", place_id: "p1", address: "1 High St, Leeds LS1 1AA, UK" };
ok(isLtdOrLlpLead(lead, new Map([["p1", row("ltd")]])) && isLtdOrLlpLead(lead, new Map([["p1", row("llp")]])), "strong active Ltd / LLP kept");
ok(!isLtdOrLlpLead(lead, new Map([["p1", row("ltd", "dissolved")]])) && !isLtdOrLlpLead(lead, new Map([["p1", row("ltd", "active", "possible")]])) && !isLtdOrLlpLead(lead, new Map()) && !isLtdOrLlpLead({ ...lead, place_id: null }, new Map([["p1", row("ltd")]])), "dissolved, possible, unchecked and no place id are not kept");

console.log(f ? `\n${f} FAILED` : "\nALL PASSED");
process.exit(f ? 1 : 0);
