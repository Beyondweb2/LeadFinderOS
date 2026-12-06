import { hasCheckableWebsite } from './newLeadSiteCheck.ts';

/* ══ CHECK SITE RISK FOR SELECTED LEADS (Outreach bulk action, 2026-12-06, fix/site-check-paths) ═════════════════════════
   Queues ONE standard (quick) crawl-check per selected lead that has a website: at most BULK_CHECK_CONCURRENCY at a time with
   a short gap between starts, so 100 leads is a few minutes of small calls, never 100 at once. crawl-check is a Supabase edge
   function with a compute ceiling (error 546 / WORKER_RESOURCE_LIMIT on very heavy pages): a lead that hits it is tried ONCE more
   after a pause, then counted as "too heavy" and left for later. Nothing is sent to anyone; no paid call is made.
   Pure: the edge call and the clock are injected, so scripts/bulk-site-check.test.ts drives it with fakes. */

export const BULK_CHECK_CONCURRENCY = 2;
export const BULK_CHECK_GAP_MS = 1_500;
export const BULK_CHECK_RETRY_PAUSE_MS = 20_000;
/** Ceiling per press, so one click can never queue thousands. */
export const BULK_CHECK_MAX = 300;

export interface BulkCheckLead { id: string; website?: string | null }

/** Which selected leads are checked: a real website, once each, never a demo lead (the caller drops those). */
export function pickSiteCheckTargets(leads: readonly BulkCheckLead[], max = BULK_CHECK_MAX): { ids: string[]; noWebsite: number; overMax: number } {
  const seen = new Set<string>();
  const ids: string[] = [];
  let noWebsite = 0;
  for (const l of leads) {
    if (!l?.id || seen.has(l.id)) continue;
    seen.add(l.id);
    if (!hasCheckableWebsite(l.website)) { noWebsite++; continue; }
    ids.push(l.id);
  }
  const overMax = Math.max(0, ids.length - max);
  return { ids: ids.slice(0, max), noWebsite, overMax };
}

/** The compute ceiling, or a gateway timeout: worth one more try after a pause. */
export function isComputeLimit(e: unknown): boolean {
  const err = e as { status?: number | null; code?: string; message?: string } | null;
  const s = err?.status ?? null;
  return s === 546 || s === 503 || s === 504 || s === 429 || /WORKER_RESOURCE_LIMIT|resource limit|compute/i.test(`${err?.code ?? ''} ${err?.message ?? ''}`);
}

export interface BulkCheckResult { total: number; done: number; failed: number; tooHeavy: number }

export async function runBulkSiteChecks(
  ids: readonly string[],
  run: (leadId: string) => Promise<unknown>,
  opts: { concurrency?: number; gapMs?: number; retryPauseMs?: number; sleep?: (ms: number) => Promise<void>; onProgress?: (finished: number, total: number) => void; cancelled?: () => boolean } = {},
): Promise<BulkCheckResult> {
  const concurrency = Math.max(1, opts.concurrency ?? BULK_CHECK_CONCURRENCY);
  const gapMs = opts.gapMs ?? BULK_CHECK_GAP_MS;
  const retryPauseMs = opts.retryPauseMs ?? BULK_CHECK_RETRY_PAUSE_MS;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const res: BulkCheckResult = { total: ids.length, done: 0, failed: 0, tooHeavy: 0 };
  let next = 0;
  let finished = 0;
  const worker = async () => {
    while (next < ids.length && !opts.cancelled?.()) {
      const id = ids[next++];
      try {
        try { await run(id); res.done++; }
        catch (e) {
          if (!isComputeLimit(e)) throw e;
          await sleep(retryPauseMs);
          await run(id); res.done++;
        }
      } catch (e) {
        if (isComputeLimit(e)) res.tooHeavy++; else res.failed++;
      }
      finished++;
      opts.onProgress?.(finished, ids.length);
      if (next < ids.length) await sleep(gapMs);
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, Math.max(1, ids.length)) }, worker));
  return res;
}
