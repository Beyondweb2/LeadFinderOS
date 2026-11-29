// Search-results (Find Leads) view preferences — page + website filter.
//
// Same safe, per-user persistence as the rest of the app (see usePersistLastRoute
// / outreachPrefs): write to BOTH localStorage and sessionStorage behind try/catch,
// keyed by user id. Survives navigation + reload + re-login; silently no-ops where
// web storage is blocked. No DB call.

const PREFIX = 'leadfinder_search_results_view';

export interface SearchResultsView {
  /** Active website-status filters (validated by the caller against known values). */
  filters: string[];
  /** Current results page (1-based; clamped to the live result set by the caller). */
  page: number;
  /** Active listing-social filters ('instagram' | 'facebook'; validated by the caller). */
  socials?: string[];
  /** The result set this view was set on (resultSetSignature). The table restores the view only onto
   *  the same results — a later search starts unfiltered (2026-09-28). Absent on older entries, which
   *  therefore restore nothing. */
  sig?: string;
}

function key(userId?: string | null): string {
  return userId ? `${PREFIX}:${userId}` : PREFIX;
}

export function readSearchResultsView(userId?: string | null): SearchResultsView | null {
  try {
    const k = key(userId);
    const raw = localStorage.getItem(k) || sessionStorage.getItem(k);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SearchResultsView>;
    const filters = Array.isArray(parsed.filters) ? parsed.filters.filter((f): f is string => typeof f === 'string') : [];
    const page = typeof parsed.page === 'number' && parsed.page > 0 ? Math.floor(parsed.page) : 1;
    const socials = Array.isArray(parsed.socials) ? parsed.socials.filter((s): s is string => typeof s === 'string') : [];
    const sig = typeof parsed.sig === 'string' ? parsed.sig : undefined;
    return { filters, page, socials, sig };
  } catch {
    return null;
  }
}

/* The site-management ticks are a standing preference ("hide agency sites"), not a view of one result set, so
   they are remembered apart from the view above and apply to later searches too (the notice + Show all say so).
   Anything unreadable = every box ticked. */
const SITE_KEY = 'leadfinder_search_site_filters';
export function readSiteFilters<T extends string>(userId: string | null | undefined, all: readonly T[]): T[] {
  try {
    const k = userId ? `${SITE_KEY}:${userId}` : SITE_KEY;
    const raw = localStorage.getItem(k);
    if (!raw) return [...all];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [...all];
    return all.filter((v) => parsed.includes(v));
  } catch {
    return [...all];
  }
}
export function writeSiteFilters(userId: string | null | undefined, ticked: readonly string[]): void {
  try {
    localStorage.setItem(userId ? `${SITE_KEY}:${userId}` : SITE_KEY, JSON.stringify(ticked));
  } catch {
    // ignore quota / privacy-mode / blocked-storage issues
  }
}

/* AUTO AGENCY CHECK ON / OFF (Paul, 2026-11-29: "I don't always want it to run"). A standing per-person switch in
   the Find Leads filter menu. ON (the default, and anything unreadable) = every result's site is checked as the
   results arrive. OFF = only answers already stored are shown; nothing new is crawled until it is switched on. */
const AGENCY_AUTO_KEY = 'leadfinder_search_agency_auto';
export function readAgencyAutoCheck(userId: string | null | undefined): boolean {
  try {
    return localStorage.getItem(userId ? `${AGENCY_AUTO_KEY}:${userId}` : AGENCY_AUTO_KEY) !== 'off';
  } catch {
    return true;
  }
}
export function writeAgencyAutoCheck(userId: string | null | undefined, on: boolean): void {
  try {
    localStorage.setItem(userId ? `${AGENCY_AUTO_KEY}:${userId}` : AGENCY_AUTO_KEY, on ? 'on' : 'off');
  } catch {
    // ignore quota / privacy-mode / blocked-storage issues
  }
}

export function writeSearchResultsView(userId: string | null | undefined, view: SearchResultsView): void {
  try {
    const k = key(userId);
    const raw = JSON.stringify(view);
    localStorage.setItem(k, raw);
    sessionStorage.setItem(k, raw);
  } catch {
    // ignore quota / privacy-mode / blocked-storage issues
  }
}
