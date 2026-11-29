/* ════════════════════════════════════════════════════════════════════════════════════════════════
   SPLIT ACROSS TEMPLATES — Queue WhatsApp (Paul, 2026-11-29; docs/queue-template-split.md).

   The person queueing picks 2 or 3 approved templates and a split (even, or exact counts). The
   selected leads are SHUFFLED AT RANDOM and dealt out, so list order (rating, town, newest first)
   can never decide which template a lead gets — that is what makes the reply rates comparable.

   ⛔ WHAT THIS IS NOT. It is not the 2026-09-22 hidden lead-id hash or the 2026-09-23 global
   selection (src/lib/openerVariant.ts). Nothing here runs unless a person turns the split on for
   ONE batch and sees every group's count before pressing Queue. Each group is then queued through
   the ordinary Queue WhatsApp path with its own template, so every check (opt-outs, duplicates,
   contact history, report offer, call campaigns, owners) and everything about the queue itself
   (pacing, daily limits, send hours) is exactly what one template's batch gets.

   ⛔ THE RECORD. Each lead's stored whatsapp_template IS its group: the queue sends it as stored,
   and the sent message's template_name is what the template reply-rate stats read
   (src/lib/adminIntelligence.ts). No second copy that could disagree.

   Pure leaf: no imports, no randomness of its own (the caller passes rng; the dialog uses crypto).
   ════════════════════════════════════════════════════════════════════════════════════════════════ */

export const SPLIT_MIN_TEMPLATES = 2;
export const SPLIT_MAX_TEMPLATES = 3;

export type SplitMode = 'even' | 'counts';

export interface SplitGroup {
  template: string;
  ids: string[];
}

/** Even split of n over k groups. The odd leftovers go one each to the first groups (7 over 2 → 4/3). */
export function evenCounts(n: number, k: number): number[] {
  if (k <= 0 || n < 0) return [];
  const base = Math.floor(n / k);
  const extra = n % k;
  return Array.from({ length: k }, (_, i) => base + (i < extra ? 1 : 0));
}

/** Why this split cannot be queued yet, in plain English — or null when it can. */
export function splitProblem(templates: readonly string[], counts: readonly number[], selected: number): string | null {
  const picked = templates.filter(Boolean);
  if (picked.length < SPLIT_MIN_TEMPLATES) return `Pick at least ${SPLIT_MIN_TEMPLATES} templates.`;
  if (picked.length !== templates.length) return 'Pick a template for every group, or remove the empty one.';
  if (picked.length > SPLIT_MAX_TEMPLATES) return `At most ${SPLIT_MAX_TEMPLATES} templates.`;
  if (new Set(picked).size !== picked.length) return 'Each group needs a different template.';
  if (counts.length !== picked.length) return 'Set a count for every template.';
  if (counts.some((c) => !Number.isInteger(c) || c < 1)) return 'Every template needs at least 1 lead.';
  const total = counts.reduce((s, c) => s + c, 0);
  if (total !== selected) return `The counts add up to ${total}, but ${selected} leads are selected. They must match.`;
  return null;
}

/** Fisher–Yates with the caller's rng (0 ≤ rng() < 1). Returns a new array. */
export function shuffled<T>(items: readonly T[], rng: () => number): T[] {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Shuffle the leads, then deal them out by count. Throws if the split is not valid (the dialog checks first). */
export function assignSplit(ids: readonly string[], templates: readonly string[], counts: readonly number[], rng: () => number): SplitGroup[] {
  const problem = splitProblem(templates, counts, ids.length);
  if (problem) throw new Error(problem);
  const order = shuffled(ids, rng);
  const out: SplitGroup[] = [];
  let at = 0;
  templates.forEach((template, i) => {
    out.push({ template, ids: order.slice(at, at + counts[i]) });
    at += counts[i];
  });
  return out;
}

/** A browser-strength rng: crypto when it exists (the dialog), Math.random only as a last resort. */
export function cryptoRng(): () => number {
  const c = (globalThis as { crypto?: { getRandomValues?: (a: Uint32Array) => Uint32Array } }).crypto;
  if (c?.getRandomValues) {
    const buf = new Uint32Array(1);
    return () => { c.getRandomValues!(buf); return buf[0] / 4294967296; };
  }
  return Math.random;
}

/** Templates that can't be one side of a split: the no-reply follow-up drains in its own lane, not the queue the split uses. */
export const NOT_SPLITTABLE: ReadonlySet<string> = new Set(['contact_followup']);
