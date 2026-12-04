/* THE IDS THE FIRM-READING MODEL SEES (extract-competitors, fix/audit-firm-reading 2026-12-04).

   The stored id of an answer is `<queue row uuid>::<engine>`. On a one-question audit every answer shares the same
   uuid AND the same question, and gpt-4o returned ONE entry under an id that matched none of the three — at
   temperature 0, on every retry. Caterfix Kitchens (report 9xe76f) kept three unread answers while its receipt said
   "1 cleaned", because the ghost entry was counted.

   So: the model sees short ids ("A1", "A2", …), one per answer in the batch, and only an id that maps back to an
   answer in THAT batch is accepted. Anything else is returned as unknown so the receipt can say so — it is never
   counted as read. Pure, no imports: reached by the edge function through a relative `.ts` import. */

/** What a screen says for a stored answer the firm-reading step never read — never "no competitor names". */
export const FIRMS_UNREAD_TEXT = 'firms not read yet: the firm-reading step did not finish, so this is not "none named"';

export function shortIdsFor(count: number): string[] {
  return Array.from({ length: Math.max(0, count) }, (_, i) => `A${i + 1}`);
}

export interface MappedEntry<T> { id: string; entry: T }

/** Map the model's `results` array back to stored ids. Accepts the short id however the model wrapped it
 *  ("A2", "a2", "[id: A2]") and, as a fallback, an exact stored id. First entry for an id wins. */
export function mapModelResults<T extends { id?: unknown }>(
  results: unknown,
  storedIds: readonly string[],
): { matched: MappedEntry<T>[]; unknownIds: string[] } {
  const matched: MappedEntry<T>[] = [];
  const unknownIds: string[] = [];
  const taken = new Set<string>();
  const stored = new Set(storedIds);
  for (const r of Array.isArray(results) ? results as T[] : []) {
    const raw = typeof r?.id === 'string' ? r.id.trim() : typeof r?.id === 'number' ? String(r.id) : '';
    if (!raw) { unknownIds.push('(blank)'); continue; }
    let id: string | null = null;
    if (stored.has(raw)) id = raw;
    else {
      const m = /^\[?\s*(?:id\s*:\s*)?A(\d+)\s*\]?$/i.exec(raw);
      const n = m ? Number(m[1]) : NaN;
      if (Number.isInteger(n) && n >= 1 && n <= storedIds.length) id = storedIds[n - 1];
    }
    if (!id) { unknownIds.push(raw.slice(0, 60)); continue; }
    if (taken.has(id)) continue;
    taken.add(id);
    matched.push({ id, entry: r });
  }
  return { matched, unknownIds };
}
