/* ════════════════════════════════════════════════════════════════════════════════════════════
   EXACT SEARCH TERMS ON COVERAGE (Paul, 2026-12-01: agency outreach).

   The "Web designers / digital agencies" trade (trades.ts) folds a dozen spellings into ONE row per town
   — right for "have I worked this kind of business here", wrong for "which towns have I run THIS search
   in". Agency outreach runs several different searches per town, and each finds different businesses,
   so each needs its own done/not-done list.

   ⛔ THESE ARE NOT TRADES. They live here, not in TRADES, on purpose: adding them to TRADES would put
   their words into canonicalTrade's alias index, where "web designer" already belongs to the umbrella
   trade — the umbrella would lose them, or they would lose to it. The umbrella keeps working exactly as
   before; an option here is a NARROWED VIEW of the same facts: only the leads / searches whose stored
   words are this term (singular or plural, case and punctuation ignored), graded the same way.

   ⚠️ EXACT, NOT FUZZY. "web designers uk" or "freelance web designer" is not "web designer" — a near
   match would claim a town done by a different search. A lead counts by its search_keyword (the words
   searched), falling back to its category only when no keyword was stored — the endpoint's own rule.

   Read 2026-12-01 (outreach_leads not archived / search_history): "web designers" 2,520 leads / 66 searches,
   "web design agency" 335 / 9. The other six terms had never been searched, so they start empty and fill
   from the first search.
   ════════════════════════════════════════════════════════════════════════════════════════════ */

export interface SearchTermOption {
  /** Stable key. */
  slug: string;
  /** The exact words searched (and so stored on each lead as search_keyword). */
  term: string;
  /** What the picker shows — also the ?trade= value in the URL, so it must never collide with a TRADES label. */
  label: string;
}

const option = (slug: string, term: string): SearchTermOption => ({ slug, term, label: `Search term: ${term}` });

/* Add a term here when a new agency search starts. Order = the picker's order. */
export const SEARCH_TERM_OPTIONS: SearchTermOption[] = [
  option('web-designer', 'web designer'),
  option('website-designer', 'website designer'),
  option('web-design-agency', 'web design agency'),
  option('wordpress-developer', 'WordPress developer'),
  option('shopify-developer', 'Shopify developer'),
  option('seo-agency', 'SEO agency'),
  option('seo-consultant', 'SEO consultant'),
  option('digital-marketing-agency', 'digital marketing agency'),
];

/** Same normalisation as trades.ts norm(): lowercase, punctuation to spaces, single spaces. */
function norm(s: string | null | undefined): string {
  return String(s ?? '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
}

/** The term and its plural: "web designer(s)", "SEO agency / agencies". */
function variants(term: string): string[] {
  const t = norm(term);
  const plural = /[^aeiou]y$/.test(t) ? `${t.slice(0, -1)}ies` : `${t}s`;
  return [t, plural];
}

const VARIANTS = new Map(SEARCH_TERM_OPTIONS.map((o) => [o.slug, new Set(variants(o.term))]));
const BY_LABEL = new Map(SEARCH_TERM_OPTIONS.map((o) => [o.label, o]));

/** The search-term option a Coverage ?trade= value names, or null for an ordinary trade. */
export function searchTermOption(label: string | null | undefined): SearchTermOption | null {
  return BY_LABEL.get(String(label ?? '')) ?? null;
}

/** True when stored words ARE this term (singular or plural), nothing more and nothing less. */
export function matchesSearchTerm(opt: SearchTermOption, stored: string | null | undefined): boolean {
  return VARIANTS.get(opt.slug)?.has(norm(stored)) ?? false;
}

/** Every pair-shaped fact the coverage endpoint sends carries a `trade` (the stored words). */
type WithTrade = { trade: string };

/**
 * The endpoint's pairs cut to ONE search term, each surviving entry's trade rewritten to the term so
 * "web designers" and "Web Designer" fold onto one key with the term itself. Fields absent from the input
 * stay absent (an older deploy that sends no `pooled` / `runs` must still read as "not known").
 */
export function narrowPairsToTerm<P extends Record<string, unknown>>(pairs: P, opt: SearchTermOption): P {
  const out: Record<string, unknown> = { ...pairs };
  for (const [k, v] of Object.entries(pairs)) {
    if (!Array.isArray(v)) continue;
    if (!v.every((e) => e && typeof e === 'object' && typeof (e as WithTrade).trade === 'string')) continue;
    out[k] = (v as WithTrade[]).filter((e) => matchesSearchTerm(opt, e.trade)).map((e) => ({ ...e, trade: opt.term }));
  }
  return out as P;
}

/** The words Coverage grades with and Find Leads searches for this picker value: an exact term as typed,
 *  else whatever the caller's trade rule gives (tradeSearchWord). */
export function coverageSearchWord(label: string, tradeWord: (label: string) => string): string {
  return searchTermOption(label)?.term ?? tradeWord(label);
}
