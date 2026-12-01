/* Coverage's exact agency search terms (src/lib/coverageSearchTerms.ts, 2026-12-01): each term grades towns from
   ONLY the leads / searches typed with exactly that term (or its plural), the umbrella trade is unchanged, and the
   Find leads link carries the exact term. */
import {
  SEARCH_TERM_OPTIONS, searchTermOption, matchesSearchTerm, narrowPairsToTerm, coverageSearchWord,
} from "../src/lib/coverageSearchTerms.ts";
import { TRADES, canonicalTrade, tradeSearchWord } from "../src/lib/trades.ts";
import {
  coverageKey, coverageStateFor, countLeadsByPair, findLeadsHref, type CoverageFacts,
} from "../src/lib/coverageState.ts";

let f = 0;
const ok = (c: boolean, l: string) => { if (!c) f++; console.log(`${c ? "PASS" : "FAIL"} ${l}`); };

console.log("── THE EIGHT TERMS PAUL ASKED FOR ──");
const WANT = ["web designer", "website designer", "web design agency", "WordPress developer", "Shopify developer",
  "SEO agency", "SEO consultant", "digital marketing agency"];
ok(SEARCH_TERM_OPTIONS.map((o) => o.term).join("|") === WANT.join("|"), "all eight, in order, spelled as searched");
ok(SEARCH_TERM_OPTIONS.every((o) => !TRADES.some((t) => t.label === o.label)), "no term label collides with a trade label");
ok(new Set(SEARCH_TERM_OPTIONS.map((o) => o.slug)).size === 8, "slugs unique");
ok(searchTermOption("Plumbers") === null, "a trade label is not a term");
ok(searchTermOption("Search term: SEO agency")?.term === "SEO agency", "a term label resolves");

console.log("\n── EXACT MATCH: SINGULAR / PLURAL / CASE ONLY ──");
const t = (label: string) => searchTermOption(`Search term: ${label}`)!;
ok(matchesSearchTerm(t("web designer"), "web designers"), "'web designers' (2,520 real leads) counts as web designer");
ok(matchesSearchTerm(t("web designer"), "Web Designer"), "case ignored");
ok(matchesSearchTerm(t("web design agency"), "web design agencies"), "agency -> agencies");
ok(matchesSearchTerm(t("SEO agency"), "seo agencies"), "SEO agencies");
ok(matchesSearchTerm(t("WordPress developer"), "wordpress developers"), "wordpress developers");
ok(!matchesSearchTerm(t("web designer"), "website designer"), "website designer is its own term");
ok(!matchesSearchTerm(t("web designer"), "web designers uk"), "extra words do not match");
ok(!matchesSearchTerm(t("web designer"), "freelance web designer"), "prefixed words do not match");
ok(!matchesSearchTerm(t("SEO agency"), "agency"), "bare 'agency' matches nothing");
ok(!matchesSearchTerm(t("digital marketing agency"), "digital agency"), "digital agency is not digital marketing agency");

console.log("\n── NARROWED FACTS GRADE ONLY THAT TERM ──");
const pairs = {
  measured: [] as { trade: string; town: string }[],
  leads: [
    { trade: "web designers", town: "Luton" }, { trade: "web designers", town: "Luton" },
    { trade: "web design agency", town: "Bedford" },
    { trade: "plumber", town: "Luton" },
  ],
  worked: [{ trade: "Web Designer", town: "Luton" }],
  runs: [
    { trade: "web designers", town: "Luton", found: null, added: null },
    { trade: "SEO agency", town: "Derby", found: null, added: null },
  ],
};
const factsOf = (p: typeof pairs): CoverageFacts => ({
  leadPairs: new Set(p.leads.map((x) => coverageKey(x.trade, x.town))),
  workedPairs: new Set(p.worked.map((x) => coverageKey(x.trade, x.town))),
  searchedPairs: new Set(p.runs.map((x) => coverageKey(x.trade, x.town))),
});
const town = (name: string) => ({ id: name, name, region: null, population: 50_000 });

const wd = t("web designer");
const nWd = narrowPairsToTerm(pairs, wd);
ok(nWd.leads.length === 2 && nWd.leads.every((l) => l.trade === "web designer"), "web designer keeps its 2 Luton leads, rewritten to the term");
ok(nWd.measured.length === 0, "empty arrays stay empty");
ok(coverageStateFor(wd.term, town("Luton"), factsOf(nWd)) === "worked", "Luton = contacted for web designer");
ok(coverageStateFor(wd.term, town("Bedford"), factsOf(nWd)) === "untouched", "Bedford's web design agency lead does NOT count for web designer");
ok(countLeadsByPair(nWd.leads).get(coverageKey(wd.term, "Luton")) === 2, "lead count 2 in Luton");

const wda = t("web design agency");
const nWda = narrowPairsToTerm(pairs, wda);
ok(coverageStateFor(wda.term, town("Bedford"), factsOf(nWda)) === "leads", "Bedford = added for web design agency");
ok(coverageStateFor(wda.term, town("Luton"), factsOf(nWda)) === "untouched", "Luton untouched for web design agency");

const seo = t("SEO agency");
const nSeo = narrowPairsToTerm(pairs, seo);
ok(coverageStateFor(seo.term, town("Derby"), factsOf(nSeo)) === "searched", "Derby = searched for SEO agency (search, no leads)");

const noRuns = narrowPairsToTerm({ leads: [] as { trade: string; town: string }[] } as { leads: { trade: string; town: string }[]; runs?: unknown[] }, seo);
ok(!("runs" in noRuns), "a field the endpoint did not send stays absent (older deploy = not known)");

console.log("\n── THE UMBRELLA TRADE IS UNCHANGED ──");
ok(canonicalTrade("web designers")?.slug === "web-designer", "'web designers' still folds into the umbrella");
ok(canonicalTrade("SEO agency") === null, "the new terms are NOT added to the trade aliases");
const umbrella = factsOf(pairs);
ok(coverageStateFor("Web designers / digital agencies", town("Bedford"), umbrella) === "leads", "umbrella still sees Bedford");

console.log("\n── FIND LEADS CARRIES THE EXACT TERM ──");
const word = (l: string) => coverageSearchWord(l, tradeSearchWord);
ok(word("Search term: web designer") === "web designer", "term -> exact words (not the umbrella's 'web designers')");
ok(word("Search term: Shopify developer") === "Shopify developer", "Shopify developer as typed");
ok(word("Web designers / digital agencies") === "web designers", "umbrella trade still searches its searchAs");
ok(word("Plumbers") === "Plumbers", "ordinary trade unchanged");
const href = findLeadsHref(word("Search term: SEO consultant"), "Milton Keynes", "UK");
const q = new URLSearchParams(href.split("?")[1]);
ok(q.get("keyword") === "SEO consultant" && q.get("location") === "Milton Keynes", `link: ${href}`);

console.log(`\n${f ? `${f} FAILED` : "ALL PASS"}`);
if (f) process.exit(1);
