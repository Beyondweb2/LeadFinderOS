/* video_how_it_works — Paul, 2026-12-03. WhatsApp template, English, Marketing, NO VARIABLES, VIDEO header, quick reply
   "Not for me" + URL button "Try it free" (https://leadfinderos.com/?ref=wa). Meta asset 1186312673578697, business
   1693100295675184 (the Move37 account V1 sends from). The buttons are fixed at Meta: nothing is sent for them.

   ⛔ META'S LIVE STATUS DECIDES, NEVER A SWITCH IN THE CODE. Only APPROVED sends; pending, rejected, paused, not found AND
      unreadable all refuse (fails closed). whatsapp-number-health re-reads it every 15 minutes, so an approval (or a pause) is
      picked up by itself; the screens read the same stored answer (RPC video_template_status).
   ⛔ ONLY OUTSIDE THEIR 24 HOURS, never as a first message (NEEDS_PRIOR_WHATSAPP), only to a LeadFinderOS-style campaign lead
      (it sells the app to web designers; a Findable prospect must never get it).
   ⛔ NEVER TWICE: outreach_leads.video_sent_at is claimed by ONE conditional write right before the send, and the number's own
      history is checked too (a duplicate lead row is the same person). No override.
   ⛔ PACED LIKE A COLD SEND from every door (PACED_FOLLOWUPS): the queue, the Inbox, a bulk Inbox send.
   ⛔ "Not for me" (the button, or those exact words) → Not interested + opted out. Done in the DATABASE (migration
      20261231090000), because the live webhook is held and must not be deployed. */

import { OPERATOR_APP_URL } from '../config/operatorApp.ts';

export const VIDEO_HOW_IT_WORKS = 'video_how_it_works';

/** The header video Meta fetches at send time. Served from this app's own public/media — if it 404s every send fails. */
export const VIDEO_HOW_IT_WORKS_URL = OPERATOR_APP_URL + '/media/leadfinderos-how-it-works.mp4';

export const NOT_FOR_ME_BUTTON = 'Not for me';

/** The registered body, byte for byte as submitted to Meta (2026-12-03). No variables. */
export function videoHowItWorksBody(): string {
  return `Hi, Paul again ✌️

Here's a 50 second video showing how it finds local businesses with weak websites and poor AI visibility.

Try it on any town, free for 7 days: leadfinderos.com/?ref=wa`;
}

/** Follow-ups that still take the one cold slot (gap, caps, stop) from every door. */
export const PACED_FOLLOWUPS: ReadonlySet<string> = new Set([VIDEO_HOW_IT_WORKS]);

/** Never an automatic reply: those go inside the 24 hours, and this one never does. */
export const NEVER_AUTO_TEMPLATES: ReadonlySet<string> = new Set([VIDEO_HOW_IT_WORKS]);
export const NEVER_AUTO_REASON = 'The video only goes to leads outside their 24 hours, so it is never an automatic reply.';

/* ── Meta's status, in words ─────────────────────────────────────────────────────────────────────────────────────────── */
export interface VideoStatusNote { approved: boolean; label: string; reason: string | null }

export function videoStatusNote(status: string | null | undefined): VideoStatusNote {
  const s = String(status ?? '').trim().toUpperCase();
  if (s === 'APPROVED') return { approved: true, label: 'Approved by Meta', reason: null };
  const why: Record<string, string> = {
    PENDING: 'Waiting for Meta approval', IN_APPEAL: 'Under appeal at Meta', REJECTED: 'Rejected by Meta', PAUSED: 'Paused by Meta',
    DISABLED: 'Disabled by Meta', LIMIT_EXCEEDED: 'Over Meta’s limit', NOT_FOUND: 'Not found in our WhatsApp account',
  };
  const label = why[s] ?? 'Could not read Meta’s approval yet';
  return { approved: false, label, reason: `${label} — it can’t be sent.` };
}

/* ── The screens' copy of Meta's status. Unknown until read, and unknown refuses. ───────────────────────────────────── */
let current: string | null = null;
const listeners = new Set<() => void>();
export const videoStatusNow = (): string | null => current;
export function setVideoStatus(status: string | null): void {
  if (status === current) return;
  current = status;
  listeners.forEach((l) => l());
}
export function onVideoStatus(l: () => void): () => void { listeners.add(l); return () => { listeners.delete(l); }; }

/* ── May it go to this lead? ─────────────────────────────────────────────────────────────────────────────────────────── */
export const VIDEO_WINDOW_MS = 24 * 60 * 60 * 1000;
const STOPPED: ReadonlySet<string> = new Set(['not_interested', 'wrong_number', 'opted_out', 'do_not_contact']);

export interface VideoFacts {
  /** Meta's live status. Anything but APPROVED refuses. */
  status: string | null;
  /** The lead; null = none or unreadable (refuses). */
  lead: { status: string | null; isClient: boolean; videoSentAt: string | null; reportStyle: string | null } | null;
  /** Any opt-out / Do Not Contact row (an unreadable list counts as one). */
  suppressed: boolean;
  /** Newest inbound on the number, ms; null = none; undefined = unreadable (refuses). */
  lastInboundMs: number | null | undefined;
  /** A video already went to this NUMBER, on any lead row; undefined = unreadable (refuses). */
  sentToNumber: boolean | undefined;
  now: number;
}
export interface VideoRefusal { code: string; reason: string; /** Could not check: try again later, nothing is wrong with the lead. */ retry?: true }

export function videoRefusal(f: VideoFacts): VideoRefusal | null {
  const note = videoStatusNote(f.status);
  if (!note.approved) {
    const s = String(f.status ?? '').trim().toUpperCase();
    const unread = !s || s === 'UNKNOWN';
    return { code: unread ? 'template_status_unread' : `template_${s.toLowerCase()}`, reason: `${note.label}. Nothing was sent.`, ...(unread ? { retry: true as const } : {}) };
  }
  if (!f.lead) return { code: 'template_needs_lead', reason: 'The video only goes to a saved lead. Nothing was sent.' };
  if (f.lead.videoSentAt || f.sentToNumber === true) return { code: 'template_already_sent', reason: 'They have already been sent the video. It never goes twice.' };
  if (f.suppressed || STOPPED.has(String(f.lead.status ?? ''))) return { code: 'do_not_contact', reason: 'This lead is on Do Not Contact or said no. Nothing was sent.' };
  if (f.lead.isClient) return { code: 'video_client', reason: 'This is a client, so the video does not go to them.' };
  if (f.lead.reportStyle !== 'leadfinderos') return { code: 'video_wrong_audience', reason: 'The video is only for leads in a LeadFinderOS campaign (web designers and agencies). Nothing was sent.' };
  if (f.lastInboundMs === undefined || f.sentToNumber === undefined) return { code: 'contact_guard_unreadable', reason: 'Could not read this number’s WhatsApp history. Nothing was sent.', retry: true };
  if (f.lastInboundMs !== null && f.now - f.lastInboundMs < VIDEO_WINDOW_MS) return { code: 'video_window_open', reason: 'They wrote in the last 24 hours, so reply normally. The video only goes after that.' };
  return null;
}

/* ── One open conversation (the Inbox, the lead's WhatsApp panel). The server checks everything again. ── */
export interface VideoThreadRow { direction: string; created_at: string; status?: string | null; template_name?: string | null }
export function videoSentAtInThread(rows: readonly VideoThreadRow[] | null | undefined): string | null {
  return (rows ?? []).find((m) => m.direction === 'outbound' && m.template_name === VIDEO_HOW_IT_WORKS && ['sent', 'delivered', 'read'].includes(String(m.status ?? '')))?.created_at ?? null;
}
export function videoThreadRefusal(rows: readonly VideoThreadRow[] | null | undefined, now: number): string | null {
  if (videoSentAtInThread(rows)) return 'Already sent. It never goes twice.';
  const open = (rows ?? []).some((m) => m.direction === 'inbound' && now - Date.parse(m.created_at) < VIDEO_WINDOW_MS);
  return open ? 'They wrote in the last 24 hours, so reply normally.' : null;
}

/** Why the queue let a lead go without sending the video (whatsapp_delivery_status), or null for any other token. */
export function videoDropWords(token: string | null | undefined): string | null {
  switch (String(token ?? '')) {
    case 'video_window_open': return 'Video not sent: they wrote in the last 24 hours, so reply normally.';
    case 'video_wrong_audience': return 'Video not sent: it is only for leads in a LeadFinderOS campaign.';
    case 'video_client': return 'Video not sent: this is a client.';
    default: return null;
  }
}
