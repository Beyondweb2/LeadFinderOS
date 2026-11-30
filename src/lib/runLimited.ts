/* ════════════════════════════════════════════════════════════════════════════════════════════════
   A FEW WRITES AT A TIME (2026-11-30, Paul: "Error updating lead · TypeError: Failed to fetch", repeated red toasts when queueing).
   Queue for WhatsApp fired one PATCH per lead ALL AT ONCE: at 07:35 London on 30 Nov ~1,400 UK landlines in one selection were
   marked "needs SMS" in the same minute. The browser cannot hold that many requests open, so hundreds fail before they leave
   ("Failed to fetch") and each failure is its own toast. The database answered every one that arrived in under 100 ms.
   runLimited runs the same writes, in order, at most `limit` at a time. Pure: no DOM, no Supabase.
   ════════════════════════════════════════════════════════════════════════════════════════════════ */

/** How many lead writes the browser runs at once (browsers open about 6 connections per host). */
export const LEAD_WRITE_CONCURRENCY = 6;

/** Run every task, at most `limit` at a time, and settle like Promise.allSettled (results in task order). */
export async function runLimited<T>(tasks: ReadonlyArray<() => Promise<T> | T>, limit: number = LEAD_WRITE_CONCURRENCY): Promise<PromiseSettledResult<T>[]> {
  const out: PromiseSettledResult<T>[] = new Array(tasks.length);
  let next = 0;
  const n = Math.max(1, Math.floor(limit) || 1);
  const worker = async () => {
    while (next < tasks.length) {
      const i = next++;
      try { out[i] = { status: 'fulfilled', value: await tasks[i]() }; }
      catch (reason) { out[i] = { status: 'rejected', reason }; }
    }
  };
  await Promise.all(Array.from({ length: Math.min(n, tasks.length) }, worker));
  return out;
}
