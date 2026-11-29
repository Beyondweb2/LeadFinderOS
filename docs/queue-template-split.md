# Queue WhatsApp — split across templates (2026-11-29)

Paul: when I select leads and press Queue WhatsApp, let me split them across templates.

## What it does

- The Queue WhatsApp dialog has a **Split across templates** switch (off by default; off = the dialog as before).
- On: pick **2 or 3** approved templates and **50/50 / Even split** or **Set counts** (the counts must add up to
  the number selected — no lead is silently left out).
- **Review split…** draws the plan once: the selected leads are shuffled with `crypto.getRandomValues`
  (Fisher–Yates) and dealt out by count, so list order (rating, town, newest) never decides the template.
- The **confirm step** lists every template with its lead count and share before anything is queued, says the usual
  checks still run, and warns about the short opener's send-time swap (below). Cancel is the default focus.

## How it queues (nothing else changed)

- Each group goes through the ordinary `handleQueueForWhatsApp` with that group's template and only that group's
  leads (`only`, `inSplit`). Every check is the one-template batch's: report-offer pre-check, contact history and
  opt-outs (`contact_check`), already-sent / in-queue / No WhatsApp, the cold guard and UK-mobile rule, the
  salesperson's `sales_queue_opener`. The owner check and the call-campaign question are asked ONCE for the whole
  split before any group is queued; the call-campaign answer resumes the same plan.
- Pacing, daily limits, send hours and the sender (`process-whatsapp-queue`) are untouched. No migration, no edge
  deploy.
- One combined toast and one queue-summary batch (skip lines say which template's group they came from).
- `contact_followup` cannot be in a split (its own lane); blocked / stale-price / manual-only templates refuse it.

## The record the stats read

Each lead's stored `whatsapp_template` is its group (the same write as a normal batch). The queue sends it as
stored and the sent message's `template_name` is what the template reply-rate stats read
(`src/lib/adminIntelligence.ts`). No second copy that could disagree.

⚠️ **Two send-time swaps that already existed:** `initial_contact_short` goes out as `initial_contact` unless the
number is rated GREEN at send time (`queueOpenerToSend`), and a cold template naming three competitors falls back to
`video_template` when the audit can't supply three (`rivalHookDecision`). The stats count what was actually sent.
The confirm step says this for the short opener, and says the comparison is meaningless when the short opener is
split against `initial_contact` on a non-GREEN number.

## Not the old split

The 2026-09-22 lead-id hash and the 2026-09-23 global selected opener stay gone (`scripts/initial-opener-select.test.ts`).
This one runs only when a person turns it on for one batch and sees every count first.

Code: `src/lib/queueTemplateSplit.ts` (pure leaf), `src/components/OutreachTable.tsx`.
Tests: `scripts/queue-template-split.test.ts`.
