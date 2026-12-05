/* ══ IS THIS ADDRESS WORTH SENDING TO? — the pure half of the email send check (2026-12-05) ══════════════════════════
   Paul, 2026-12-05: "never email an address that has hard-bounced before, and skip addresses that fail a basic check
   (no MX record, obvious typos)". Every hard bounce costs sender reputation, and reputation is the whole email channel.

   This file answers the parts that need no database:
     · shape          — one @, a dot in the domain, no spaces.
     · obvious typos  — a known misspelling of a big mailbox domain (gmial.com, hotmial.co.uk) or an ending one keystroke
                        from a common one (.con, .cmo, .co.um). A typo is REFUSED here, never "corrected": we never guess
                        someone's address and send to the guess.
     · the mail record — mxVerdict reads a DNS-over-HTTPS answer. ONLY a definite answer refuses (the domain does not
                        exist, or it has no mail record, or a "null MX" that says it takes no mail). An unreadable or odd
                        answer is "unknown" and the caller sends: a DNS hiccup must never stop a real email.
   The bounce list (email_bounce_list) and the network call live in supabase/functions/_shared/email-sendable.ts.
   Pure; relative imports with .ts only (edge-reachable). */

export const EMAIL_SHAPE_RE = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/;

/** Our own and test domains: never put on the bounce list (the QA sink must keep working). */
export const INTERNAL_EMAIL_DOMAINS: readonly string[] = ['findable.live', 'move37.fun', 'leadfinderos.com', 'resend.dev'];

export function normAddress(raw: string | null | undefined): string {
  return String(raw ?? '').trim().toLowerCase();
}

export function domainOf(address: string): string {
  const a = normAddress(address);
  const at = a.lastIndexOf('@');
  return at > 0 ? a.slice(at + 1) : '';
}

export function isInternalAddress(address: string): boolean {
  const d = domainOf(address);
  return INTERNAL_EMAIL_DOMAINS.some((x) => d === x || d.endsWith(`.${x}`));
}

/** Misspellings of the big mailbox domains, seen in real forms. Each maps to what was meant (for the reason line only). */
export const MISSPELT_DOMAINS: Readonly<Record<string, string>> = {
  'gmial.com': 'gmail.com', 'gmal.com': 'gmail.com', 'gamil.com': 'gmail.com', 'gmaill.com': 'gmail.com', 'gnail.com': 'gmail.com',
  'gmail.co': 'gmail.com', 'gmail.con': 'gmail.com', 'gmail.cm': 'gmail.com', 'gmail.om': 'gmail.com', 'gmail.co.uk': 'gmail.com',
  'gmai.com': 'gmail.com', 'gmali.com': 'gmail.com', 'googlemail.co': 'googlemail.com',
  'hotmial.com': 'hotmail.com', 'hotmal.com': 'hotmail.com', 'hotmai.com': 'hotmail.com', 'hotmail.con': 'hotmail.com', 'hotmail.co': 'hotmail.com',
  'hotmial.co.uk': 'hotmail.co.uk', 'hotmal.co.uk': 'hotmail.co.uk', 'hotmail.co.um': 'hotmail.co.uk', 'hotmail.couk': 'hotmail.co.uk',
  'yaho.com': 'yahoo.com', 'yahooo.com': 'yahoo.com', 'yahoo.con': 'yahoo.com', 'yaho.co.uk': 'yahoo.co.uk', 'yahoo.couk': 'yahoo.co.uk',
  'outlok.com': 'outlook.com', 'outllok.com': 'outlook.com', 'outlook.con': 'outlook.com', 'outlook.co': 'outlook.com',
  'iclod.com': 'icloud.com', 'icloud.co': 'icloud.com', 'icoud.com': 'icloud.com',
  'btinternt.com': 'btinternet.com', 'btinternet.co': 'btinternet.com', 'btinternet.co.uk': 'btinternet.com',
  'live.co': 'live.co.uk', 'sky.co': 'sky.com', 'aol.co': 'aol.com',
};

/** The endings whose near-misses we refuse. ⛔ ONLY these, and only for a typed ending of 3+ letters: every two-letter
 *  ending is one keystroke from dozens of real ones (.eu/.es, .ai/.ae, .cc/.co), so a two-letter ending is never called
 *  a typo, and a real ending that happens to sit one keystroke away is listed in REAL_NEAR_MISSES. */
const TYPO_TARGETS: readonly string[] = ['com', 'net', 'org', 'info'];
const REAL_NEAR_MISSES = new Set(['cam', 'ong', 'new', 'bet', 'one', 'nec', 'moe', 'mom', 'cot', 'cat', 'nrw', 'onl', 'inf0']);

/** One keystroke apart (substitution, insertion, deletion, or one adjacent swap). */
function withinOneEdit(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  if (a.length === b.length) {
    const d: number[] = [];
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) { d.push(i); if (d.length > 2) return false; }
    if (d.length === 1) return true;
    return d.length === 2 && d[1] === d[0] + 1 && a[d[0]] === b[d[1]] && a[d[1]] === b[d[0]];
  }
  const [s, l] = a.length < b.length ? [a, b] : [b, a];
  let i = 0, j = 0, skipped = false;
  while (i < s.length && j < l.length) {
    if (s[i] === l[j]) { i++; j++; continue; }
    if (skipped) return false;
    skipped = true; j++;
  }
  return true;
}

export type AddressVerdict = { ok: true } | { ok: false; reason: 'bad_shape' | 'typo'; detail: string };

/** Shape and obvious typos. Pure. */
export function checkAddress(raw: string | null | undefined): AddressVerdict {
  const a = normAddress(raw);
  if (!EMAIL_SHAPE_RE.test(a)) return { ok: false, reason: 'bad_shape', detail: `"${a || '(empty)'}" is not a complete email address.` };
  const domain = domainOf(a);
  const meant = MISSPELT_DOMAINS[domain];
  if (meant) return { ok: false, reason: 'typo', detail: `${domain} looks like a typo for ${meant}. Check the address with them first.` };
  const labels = domain.split('.').filter(Boolean);
  if (labels.some((l) => l.startsWith('-') || l.endsWith('-'))) return { ok: false, reason: 'bad_shape', detail: `${domain} is not a valid domain.` };
  const tld = labels[labels.length - 1] ?? '';
  if (!/^[a-z]{2,}$/.test(tld)) return { ok: false, reason: 'bad_shape', detail: `${domain} does not end in a real domain ending.` };
  // co.uk's lookalikes: co.um, co.ukk, co.uj.
  if (labels.length >= 3 && labels[labels.length - 2] === 'co' && ['um', 'ukk', 'uj', 'ik', 'yk', 'k'].includes(tld)) {
    return { ok: false, reason: 'typo', detail: `${domain} looks like a typo for .co.uk. Check the address with them first.` };
  }
  if (tld.length >= 3 && !TYPO_TARGETS.includes(tld) && !REAL_NEAR_MISSES.has(tld)) {
    const near = TYPO_TARGETS.find((c) => withinOneEdit(tld, c));
    if (near) return { ok: false, reason: 'typo', detail: `.${tld} looks like a typo for .${near}. Check the address with them first.` };
  }
  return { ok: true };
}

export type MxVerdict = { kind: 'ok' } | { kind: 'no_domain' | 'no_mail'; detail: string } | { kind: 'unknown' };

/** A DNS-over-HTTPS JSON answer (application/dns-json) for type MX → verdict. Only a definite answer refuses. */
export function mxVerdict(domain: string, answer: unknown): MxVerdict {
  if (!answer || typeof answer !== 'object') return { kind: 'unknown' };
  const j = answer as { Status?: unknown; Answer?: unknown };
  if (j.Status === 3) return { kind: 'no_domain', detail: `${domain} does not exist, so no email can reach it.` };
  if (j.Status !== 0) return { kind: 'unknown' };
  const mx = (Array.isArray(j.Answer) ? j.Answer : []).filter((r) => r && typeof r === 'object' && (r as { type?: unknown }).type === 15)
    .map((r) => String((r as { data?: unknown }).data ?? '').trim());
  if (!mx.length) return { kind: 'no_mail', detail: `${domain} has no mail server (no MX record), so email to it would bounce.` };
  // RFC 7505 null MX: "0 ." — the domain says it accepts no email.
  if (mx.every((d) => /^0\s+\.?$/.test(d))) return { kind: 'no_mail', detail: `${domain} says it accepts no email (null MX).` };
  return { kind: 'ok' };
}
