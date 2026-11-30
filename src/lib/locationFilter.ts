/* ════════════════════════════════════════════════════════════════════════════════════════════════
   OUTREACH'S "CITY, POSTCODE, AREA" BOX — ONE RULE (2026-11-30, Paul: "typing sydney doesn't filter, UK leads still show").
   It matched the address and country only. A Sydney web dev's address names its suburb ("Surry Hills NSW 2010"), not Sydney,
   and two UK leads are on a "Sydney St", so "sydney" showed UK leads and missed most of Sydney.
   Now:
     · every word must appear in the address, country, search location or derived town (the old rule, more fields);
     · an Australian STATE typed on its own ("nsw", "Queensland", "WA") matches Australian leads in that state, from the lead's
       own state (src/lib/auLeadZone.ts: address, coverage town, search, derived town; never guessed);
     · an Australian city that is not also a UK place (Sydney, Melbourne, Brisbane…) matches Australian leads only.
       Perth and Newcastle are UK places too, so they stay plain text and match both.
   Pure: no DOM, no Supabase.
   ════════════════════════════════════════════════════════════════════════════════════════════════ */
import { auLeadZone, type AuZoneLead } from './auLeadZone.ts';
import { AU_STATE_NAMES, auStateCode, isAustralianLead, type AustraliaStateCode } from './australiaTowns.ts';

export interface LocationLead extends AuZoneLead { country?: string | null }

/** Australian cities that are not UK places: typed alone, they mean the Australian city. */
export const AU_ONLY_CITIES: readonly string[] = [
  'sydney', 'melbourne', 'brisbane', 'adelaide', 'canberra', 'hobart', 'gold coast', 'sunshine coast', 'central coast', 'wollongong', 'geelong', 'townsville', 'cairns', 'toowoomba', 'ballarat', 'bendigo',
];
/** A state word that is also a common UK street or place word: it matches the state OR the text. */
const SHARED_STATE_WORDS: ReadonlySet<string> = new Set(['victoria']);

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');

/** The Australian state a query names on its own ("nsw", "New South Wales"), else null. */
export function stateQuery(q: string): AustraliaStateCode | null {
  const t = norm(q);
  if (!t) return null;
  const code = auStateCode(t);
  if (code) return code;
  const byName = (Object.entries(AU_STATE_NAMES) as Array<[AustraliaStateCode, string]>).find(([, name]) => name.toLowerCase() === t);
  return byName ? byName[0] : null;
}

function textMatch(lead: LocationLead, q: string): boolean {
  const tokens = norm(q).split(' ').filter(Boolean);
  const hay = [lead.address, lead.country, lead.search_location, lead.derived_town, lead.coverage_town]
    .map((v) => String(v ?? '')).join(' ').toLowerCase();
  return tokens.every((t) => hay.includes(t));
}

/** Does this lead match what was typed in the box? Empty = every lead. */
export function leadMatchesLocation(lead: LocationLead, query: string): boolean {
  const q = norm(query);
  if (!q) return true;
  const au = isAustralianLead(lead.country, lead.address);
  const state = stateQuery(q);
  if (state) {
    const inState = au && auLeadZone(lead).state === state;
    return SHARED_STATE_WORDS.has(q) ? inState || textMatch(lead, q) : inState;
  }
  if (AU_ONLY_CITIES.includes(q)) return au && textMatch(lead, q);
  return textMatch(lead, q);
}
