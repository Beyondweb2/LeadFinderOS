/* REQUESTS MADE ON findable.live THAT ARE NOT A V1 SIGN-UP (2026-12-16, Paul).
   Three forms on the new site save a row on onboarding_responses, name themselves in `source`, and need a person:
     · website_check    "Free website check": they want a plain-English list of what's wrong with their website. Done by hand.
     · signup_secure    "Choose Secure": send them their private V2 sign-up link for Findable Secure.
     · signup_standard  the same for Findable Standard.
   ⛔ None of them was ever shown a payment screen, so none may be described as "not paid" or "stopped at payment".
   ⛔ None starts an audit, makes a V1 lead or sends the visitor anything. (free_check does; it is a different form.)
   Imported by two edge functions (findable-onboarding, notify-onboarding-submit): keep it free of imports. */

export const SITE_REQUEST_SOURCES = ['website_check', 'signup_secure', 'signup_standard'] as const;
export type SiteRequestSource = (typeof SITE_REQUEST_SOURCES)[number];
export const isSiteRequest = (source: unknown): source is SiteRequestSource =>
  typeof source === 'string' && (SITE_REQUEST_SOURCES as readonly string[]).includes(source);

export interface SiteRequestRow {
  business_name: string | null;
  contact_name?: string | null;
  contact_email: string | null;
  confirmed_phone?: string | null;
  business_website?: string | null;
}

const WORDS: Record<SiteRequestSource, { subject: string; heading: string; opening: string; next: string }> = {
  website_check: {
    subject: 'FREE WEBSITE CHECK',
    heading: 'Free website check requested',
    opening: 'asked for a free website check on findable.live.',
    next: 'Check their website from the outside and email them the plain-English list: what needs fixing, what to watch, and what is fine. Nothing has been sent to them automatically.',
  },
  signup_secure: {
    subject: 'NEW SIGN-UP: Findable Secure',
    heading: 'New sign-up: Findable Secure',
    opening: 'chose Findable Secure on findable.live and is waiting for their sign-up link.',
    next: 'Add them as a lead in V2 and send their Findable Secure sign-up link. They read, sign and pay there. Nothing has been sent to them automatically and nothing has been charged.',
  },
  signup_standard: {
    subject: 'NEW SIGN-UP: Findable Standard',
    heading: 'New sign-up: Findable Standard',
    opening: 'chose Findable Standard on findable.live and is waiting for their sign-up link.',
    next: 'Add them as a lead in V2 and send their Findable Standard sign-up link. They read, sign and pay there. Nothing has been sent to them automatically and nothing has been charged.',
  },
};

const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The alert to Paul. Says only what is known: who, what they asked for, what to do next. */
export function siteRequestEmail(source: SiteRequestSource, row: SiteRequestRow): { subject: string; text: string; html: string } {
  const w = WORDS[source];
  const name = (row.business_name ?? '').trim() || 'Someone';
  const facts = ([
    ['Name', row.contact_name], ['Website', row.business_website], ['Email', row.contact_email], ['Mobile', row.confirmed_phone],
  ] as const).map(([k, v]) => [k, (v ?? '').trim()] as const).filter(([, v]) => v);
  return {
    subject: `${w.subject}: ${name}`.replace(/[\r\n]+/g, ' '),
    text: `${name} ${w.opening}\n\n${facts.map(([k, v]) => `  ${k}: ${v}`).join('\n')}\n\n  NEXT STEP: ${w.next}\n`,
    html:
      `<div style="font-family:system-ui,-apple-system,sans-serif;font-size:14px;line-height:1.6;color:#1e293b">` +
      `<h2 style="margin:0 0 12px">${esc(w.heading)}</h2>` +
      `<p style="margin:0 0 10px"><strong>${esc(name)}</strong> ${esc(w.opening)}</p>` +
      facts.map(([k, v]) => `<p style="margin:0 0 2px"><strong>${k}:</strong> ${esc(v)}</p>`).join('') +
      `<p style="margin:12px 0 0;padding:10px 12px;border-radius:8px;background:#eff6ff;color:#1e3a8a"><strong>Next step:</strong> ${esc(w.next)}</p></div>`,
  };
}
