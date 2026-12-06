/* The website check page (src/lib/siteCheckReport.ts), the new-lead check queue, and the two new trades. */
import { canonicalTrade, TRADES, tradeSearchWord } from "../src/lib/trades.ts";
import {
  SITE_CHECK_BANNED, renderSiteCheckHtml, siteCheckAiBlock, siteCheckLines, siteCheckLinkAllowed, siteCheckUrl, splitCheckSlug, wpYearsBehind, domainOf, tradePhrase, tidyBusinessName, tradeCorroborated, wpMajorBehind,
} from "../src/lib/siteCheckReport.ts";
import { hasCheckableWebsite, makeCheckQueue, queueNewLeadSiteCheck } from "../src/lib/newLeadSiteCheck.ts";
import type { SiteRiskStoredFindings } from "../src/lib/siteRisk.ts";

let f = 0;
const ok = (c: boolean, l: string) => { if (!c) f++; console.log(`${c ? "PASS" : "FAIL"} ${l}`); };

/* link shape */
ok(siteCheckUrl("k4m2p9") === "https://findable.live/r/k4m2p9-check", "link is the audit short link plus -check");
ok(splitCheckSlug("k4m2p9-check") === "k4m2p9" && splitCheckSlug("K4M2P9-CHECK") === "K4M2P9", "suffix splits off");
ok(splitCheckSlug("k4m2p9") === null && splitCheckSlug("purcell-accountancy-e8d4a0b0") === null, "ordinary slugs are not check links");
ok(splitCheckSlug("0b1c2d3e-0000-4000-8000-000000000000-check") === "0b1c2d3e-0000-4000-8000-000000000000", "uuid form works too");
ok(siteCheckLinkAllowed("high") && siteCheckLinkAllowed("medium") && !siteCheckLinkAllowed("low") && !siteCheckLinkAllowed(null), "button only for high / medium");

/* findings */
const F = (id: string, kind: string, level: string, text: string) => ({ id, kind, level, text, evidence: "e" });
const stored = {
  version: 1, wordpress: { version: "5.8", source: "generator tag", plugins: [] },
  findings: [
    F("headers", "headers", "low", "The site does not send 4 of the basic security headers browsers look for."),
    F("plugin-a", "plugin", "medium", "The a plugin"), F("plugin-b", "plugin", "low", "The b plugin"),
    F("wp-core", "wordpress", "high", "The site is running WordPress 5.8; the current version is 6.9."),
    F("slow", "slow", "medium", "The homepage took 4.8 seconds to arrive, which is slow."),
    F("g", "google_warning", "high", "Google shows a warning on this site."),
  ],
} as unknown as SiteRiskStoredFindings;
const lines = siteCheckLines(stored, "2026-12-06T10:00:00Z");
ok(lines.length === 3, "at most 3 lines");
ok(siteCheckLines(stored, "2026-12-06T10:00:00Z", 99).length === 4, "all problems counted when asked (wp, google, slow, plugins)");
ok(lines.every((l) => l.level === "high" || l.level === "medium"), "no low finding shown");
ok(lines[0].level === "high" && lines[1].level === "high", "high first");
ok(/WordPress software that is over 5 years out of date/.test(lines.map((l) => l.text).join(" ")), "WordPress 5.8 vs 6.9 is a full version behind");
ok(!/security fixes/.test(lines.map((l) => l.text).join(" ")), "never claims security fixes ended");
const wp = (v: string, cur: string, level = "high") => siteCheckLines({ version: 1, wordpress: null, findings: [F("wp-core", "wordpress", level, `The site is running WordPress ${v}; the current version is ${cur}.`)] } as never, "2026-12-06T00:00:00Z");
ok(wp("6.7", "6.9", "medium").length === 0 && wp("6.4", "6.9", "high").length === 0, "WordPress only branches behind: not shown");
ok(wp("6.9", "7.0").length === 0 && wp("6.7", "7.0").length === 0, "6.x beside a new 7.0 is not shown (under 3 years old)");
ok(wp("5.9", "6.9").length === 1 && /over 4 years out of date/.test(wp("5.9", "6.9")[0].text) && wpMajorBehind("5.9", "6.9", "2026-12-06T00:00:00Z") && !wpMajorBehind("6.9", "6.9", "2026-12-06T00:00:00Z"), "a full major behind is shown");
ok(wpYearsBehind("5.8.3", "2026-12-06T00:00:00Z") === 5 && wpYearsBehind("6.9", "2026-06-01T00:00:00Z") === 0, "years behind from release month");
ok(siteCheckLines(null, "2026-12-06T00:00:00Z").length === 0, "no stored check, no lines");
ok(siteCheckLines({ version: 1, wordpress: null, findings: [F("headers", "headers", "low", "x")] } as never, "2026-12-06T00:00:00Z").length === 0, "low only = nothing to say");
const plug = siteCheckLines({ version: 1, wordpress: null, findings: [F("p1", "plugin", "medium", "x"), F("p2", "plugin", "medium", "y")] } as never, "2026-12-06T00:00:00Z");
ok(plug.length === 1 && /2 of the add-ons/.test(plug[0].text), "plugins fold into one line");

/* names */
ok(tidyBusinessName("J.L.RENOVATION LTD") === "J.L. Renovation", "J.L.RENOVATION LTD -> " + tidyBusinessName("J.L.RENOVATION LTD"));
ok(tidyBusinessName("M&S GAS AND HEATING LTD") === "M&S Gas and Heating", "M&S -> " + tidyBusinessName("M&S GAS AND HEATING LTD"));
ok(tidyBusinessName("JJ SERVICES LTD") === "JJ Services", "JJ -> " + tidyBusinessName("JJ SERVICES LTD"));
ok(tidyBusinessName("Wirral Boilers") === "Wirral Boilers" && tidyBusinessName("DM Roofing") === "DM Roofing", "mixed case untouched");
ok(tidyBusinessName("") === "", "empty");

/* trade corroboration */
ok(tradeCorroborated("Plumbers", "M&S GAS AND HEATING LTD", "mandsgasheating.com"), "gas and heating backs plumbers");
ok(!tradeCorroborated("Plumbers", "J.L.RENOVATION LTD", "jlrenovation.co.uk"), "renovation does not back plumbers");
ok(!tradeCorroborated("kava cafe", "Sinners", "x.com") && !tradeCorroborated("", "Plumb Co", ""), "unknown trade never backed");

/* AI line */
const m = (g: number, ga: number, ov: number, names: string[]) => ({ engines: { gemini: { named: g, answers: ga } }, overview: { named: ov }, rivals: names.map((name) => ({ name })) });
ok(JSON.stringify(siteCheckAiBlock(m(0, 6, 0, ["Ace", "Bolt", "Cox", "Dee"]), "a solicitor", "Chippenham")) === JSON.stringify({ what: "a solicitor", where: "Chippenham", names: ["Ace", "Bolt", "Cox"] }), "AI block lists three firms");
ok(siteCheckAiBlock(m(1, 6, 0, ["Ace"]), "a solicitor", "Chippenham") === null, "Gemini names them: no line");
ok(siteCheckAiBlock(m(0, 6, 2, ["Ace"]), "a solicitor", "Chippenham") === null, "Google AI names them: no line");
ok(siteCheckAiBlock(m(0, 0, 0, ["Ace"]), "a solicitor", "Chippenham") === null, "no Gemini answers: no line");
ok(siteCheckAiBlock(m(0, 6, 0, []), "a solicitor", "Chippenham") === null, "no firms: no line");

ok(tradePhrase("Plumbers") === "a plumber" && tradePhrase("Driving instructors") === "a driving instructor" && tradePhrase("locksmith") === "a locksmith" && tradePhrase("Accountants") === "an accountant" && tradePhrase("") === "", "trade phrase");
/* spam / redirect are shown and counted again (2026-12-06) */
const spam = siteCheckLines({ version: 1, wordpress: null, findings: [F("s", "hidden_spam", "high", "The homepage contains hidden links to casino or betting that a visitor cannot see."), F("r", "redirect_script", "high", "The homepage sends visitors straight to another website (x.com).")] } as never, "2026-12-06T00:00:00Z", 99);
ok(spam.length === 2 && spam[0].text.startsWith("Your homepage contains hidden links") && spam[1].text.startsWith("Your homepage sends visitors"), "hidden spam and redirect findings are shown and counted, in plain words");
const https = siteCheckLines({ version: 1, wordpress: null, findings: [F("no-https", "https", "high", "x")] } as never, "2026-12-06T00:00:00Z");
ok(https[0].text === `Your website has no padlock, so browsers warn visitors it's "Not secure".`, "padlock wording");
/* the page */
const html = renderSiteCheckHtml({ businessName: "Kingsley Pike <b>", town: "Chippenham", domain: domainOf("https://www.kingsleypike.co.uk/x"), lines, problemCount: 5, ai: { what: "a solicitor", where: "Chippenham", names: ["Ace", "Bolt"] }, dateLabel: "6 Dec 2026" });
ok(html.includes("Kingsley Pike &lt;b&gt;") && html.includes("Website check · 6 Dec 2026"), "name escaped; header date");
ok(html.includes("sc-bar--high") && html.includes("High risk") && html.includes("We found 5 problems on your website"), "high bar with count");
ok(html.indexOf("What we found") < html.indexOf("Why it matters") && html.indexOf("Why it matters") < html.indexOf("How we fix it") && html.indexOf("How we fix it") < html.indexOf("Free 10-minute call"), "order: found, stats, fix, call");
ok(html.includes("What we found on kingsleypike.co.uk"), "domain shown");
ok(html.includes("Free 10-minute call") && html.includes("https://wa.me/447943262742"), "dark theme, call, WhatsApp link");
ok(!/urgent/i.test(html) && !/hackers look for/.test(html), "never urgent; bar has no hackers line");
ok(!/https|plugin|version|WordPress \d/i.test(html.replace(/<style>[\s\S]*?<\/style>/, "").replace(/href="[^"]*"/g, "").replace(/<title>[\s\S]*?<\/title>/, "").replace(/\+44 \d+ \d+/, "")), "no HTTPS / plugin / version numbers on the page");
ok(html.includes("Who AI recommends instead of you") && html.includes("Not Kingsley Pike &lt;b&gt;") && /<span class="sc-n">1<\/span>/.test(html) && html.includes("9 in 10") && html.includes("WordPress security holes are in add-ons"), "AI block, numbered, Not {business}; new stat");
ok(["Get found on AI", "Much harder to hack", "Stays online", "We look after it"].every((t) => html.includes(t)), "four rows");
ok(html.includes("Nearly 1 in 2") && html.includes("9 in 10") && html.includes("Based on a public check of your website only."), "stats and footer");
ok(SITE_CHECK_BANNED.every((re) => !re.test(html)), "no banned words on the page");
const med = renderSiteCheckHtml({ businessName: "X", town: "", domain: "", lines: [{ level: "medium", text: "t" }], ai: null });
ok(med.includes("Needs attention") && med.includes("We found 1 problem on your website") && !med.includes("High risk"), "medium bar, singular");
const noAi = renderSiteCheckHtml({ businessName: "X", town: "", domain: "", lines: [], ai: null });
ok(!noAi.includes('data-testid="sc-ai"') && !noAi.includes("What we found") && !noAi.includes('data-testid="sc-bar"'), "no AI line, no findings = no section and no bar");

/* new-lead check queue */
ok(hasCheckableWebsite("example.co.uk") && !hasCheckableWebsite("") && !hasCheckableWebsite(null), "only a lead with a website is queued");
let running = 0, peak = 0, done = 0;
const q = makeCheckQueue(2);
for (let i = 0; i < 6; i++) q.push(async () => { running++; peak = Math.max(peak, running); await new Promise((r) => setTimeout(r, 5)); running--; done++; });
await new Promise((r) => setTimeout(r, 80));
ok(done === 6 && peak === 2, "queue runs everything, 2 at a time");
const calls: string[] = [];
ok(queueNewLeadSiteCheck("lead-1", "a.co.uk", async (id) => { calls.push(id); }) === true, "new lead queued");
ok(queueNewLeadSiteCheck("lead-1", "a.co.uk", async (id) => { calls.push(id); }) === false, "same lead not queued twice");
ok(queueNewLeadSiteCheck("lead-2", "", async (id) => { calls.push(id); }) === false, "no website, no check");
const fails = makeCheckQueue(1); fails.push(async () => { throw new Error("x"); }); fails.push(async () => { done++; });
await new Promise((r) => setTimeout(r, 20));
ok(done === 7, "a failed check never stops the queue");

/* trades */
ok(canonicalTrade("Solicitors")?.slug === "solicitor" && canonicalTrade("solicitor")?.slug === "solicitor", "Solicitors trade");
ok(["dentist", "physio", "aesthetics clinic", "Private clinics"].every((s) => canonicalTrade(s)?.slug === "private-clinic"), "Private clinics covers dental, physio, aesthetics");
ok(canonicalTrade("clinic") === null && canonicalTrade("vet") === null, "bare 'clinic' is not a trade");
ok(tradeSearchWord("Private clinics") === "Private clinics" && tradeSearchWord("Solicitors") === "Solicitors", "search words");
ok(new Set(TRADES.map((t) => t.slug)).size === TRADES.length, "no duplicate slugs");

console.log(f ? `\n${f} FAILED` : "\nALL PASSED");
process.exit(f ? 1 : 0);
