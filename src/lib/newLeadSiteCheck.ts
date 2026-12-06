/* ════════════════════════════════════════════════════════════════════════════════════════════════
   A NEW LEAD GETS ITS WEBSITE CHECK (and so its Site risk) AUTOMATICALLY (2026-12-06, feat/site-risk-report).

   Found by Kingsley Pike (solicitors, Chippenham): added, and Site risk read "Not checked" for ever. The check is made by crawl-check,
   and until now it ran only when a lead was audited, from the call screen, or by hand — a lead added from Find Leads / Coverage, or
   by Add Lead with a site that answered, was never checked until someone audited it. Now every add that carries a website queues
   ONE standard (quick) crawl-check for it.

   ⛔ PACED: at most 2 at a time, so "Add 111 leads" is 111 quick checks over a few minutes, never 111 at once. Best effort — a failure
   changes nothing (the lead is added either way, and the check still runs when the lead is audited). No message is sent, no paid
   call is made (a homepage read, one plain-http try, wordpress.org's public version API).
   ════════════════════════════════════════════════════════════════════════════════════════════════ */

export const NEW_LEAD_CHECK_CONCURRENCY = 2;

type Job = () => Promise<unknown>;

/** A tiny queue: runs queued jobs, at most `limit` at once, never throws. */
export function makeCheckQueue(limit = NEW_LEAD_CHECK_CONCURRENCY) {
  const waiting: Job[] = [];
  let running = 0;
  const pump = () => {
    while (running < limit && waiting.length) {
      const job = waiting.shift() as Job;
      running++;
      void job().catch(() => { /* best effort */ }).finally(() => { running--; pump(); });
    }
  };
  return { push: (job: Job) => { waiting.push(job); pump(); }, size: () => waiting.length + running };
}

const queue = makeCheckQueue();
const queued = new Set<string>();

/** True when a lead's stored website is something worth checking. */
export function hasCheckableWebsite(website: string | null | undefined): boolean {
  return /\./.test(String(website ?? '').trim());
}

/** Queue one quick website check for a just-added lead. `run` is the edge call (injected so this stays pure and testable). */
export function queueNewLeadSiteCheck(leadId: string | null | undefined, website: string | null | undefined, run: (leadId: string) => Promise<unknown>): boolean {
  if (!leadId || !hasCheckableWebsite(website) || queued.has(leadId)) return false;
  queued.add(leadId);
  queue.push(() => run(leadId));
  return true;
}
