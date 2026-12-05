/* WHAT SENT THIS EMAIL? — a plain label from a Resend event's From and Subject (2026-12-05).
   V1 (Findable) and V2 (LeadFinderOS) share one Resend account, so resend-webhook sees bounces from both. Before this a
   bounce said only who it went to, and "no matching send on file" could not be traced (contact@bizllionaire.com, 4 Dec).
   Pure; relative imports only (edge-reachable). */

export function emailSenderLabel(from: string | null | undefined, subject: string | null | undefined): string {
  const f = String(from ?? '').toLowerCase();
  const s = String(subject ?? '').toLowerCase();
  const addr = (f.match(/[^\s<>"]+@[^\s<>"]+/) ?? [''])[0];
  const domain = addr.split('@')[1] ?? '';
  if (!addr) return 'unknown (the event carried no From)';
  if (/(^|\.)(mail|send)\.leadfinderos\.com$/.test(domain)) {
    return f.includes('waitlist') ? 'LeadFinderOS waitlist' : 'V2 (LeadFinderOS agency app: sign-up, welcome or reminder email)';
  }
  if (domain.endsWith('leadfinderos.com')) return 'LeadFinderOS (V2 or waitlist)';
  if (domain === 'lead-finder-app.com') return 'V1 old barber product email (stripe-webhook)';
  if (domain === 'findable.live') {
    if (addr.startsWith('hello@')) return 'V1 Send more info (salesperson email)';
    if (addr.startsWith('reports@')) return s.includes('ai visibility check') ? 'V1 free check result' : 'V1 client report / results email';
    if (addr.startsWith('alerts@')) return 'V1 client, payment or operator email (alerts@)';
    return `V1 (${addr})`;
  }
  return `other sender (${domain || addr})`;
}
