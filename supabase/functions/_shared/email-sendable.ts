/* ⛔ MAY WE EMAIL THIS ADDRESS? — the one send-time check for prospect email (2026-12-05).
   Paul, 2026-12-05: never email an address that has hard-bounced before; skip addresses that fail a basic check (no MX
   record, obvious typos). Every hard bounce costs sender reputation, and reputation is the whole email channel.

   checkEmailSendable answers, in order:
     1. shape / obvious typo           — src/lib/emailAddressCheck.ts (pure).
     2. the bounce list                — email_bounce_list: every address that ever hard-bounced, on ANY send (V1 or V2,
                                         any lead or none). Written by resend-webhook. ⛔ FAILS CLOSED: unreadable = refused.
     3. the mail record                — DNS-over-HTTPS (Cloudflare) for the domain's MX. Only a DEFINITE "no such domain"
                                         or "no mail server" refuses; a lookup that fails or times out lets the send go
                                         (a DNS hiccup must never stop a real email). Only the DOMAIN is sent, never the address.
   leadHasChat answers "are they already talking to us on WhatsApp or text?" — then the report goes in that chat, not email.

   Callers (prospect email only): send-more-info, _shared/free-check-result.ts. Client, payment and four-week-results
   emails are NOT routed through this (Paul, 2026-12-05: preserve them as they are). */
import { checkAddress, domainOf, isInternalAddress, mxVerdict, normAddress } from "../../../src/lib/emailAddressCheck.ts";

// deno-lint-ignore no-explicit-any
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Service = any;

export const EMAIL_BOUNCE_LIST_TABLE = "email_bounce_list";

export type SendableVerdict =
  | { ok: true }
  | { ok: false; reason: "bad_shape" | "typo" | "bounced_before" | "no_domain" | "no_mail" | "check_failed"; detail: string };

const DOH_URL = "https://cloudflare-dns.com/dns-query";
const DOH_TIMEOUT_MS = 2500;

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

export async function checkEmailSendable(service: Service, raw: string | null | undefined, opts: { fetchImpl?: Fetch } = {}): Promise<SendableVerdict> {
  const addr = normAddress(raw);
  const shape = checkAddress(addr);
  if (!shape.ok) return shape;

  const { data, error } = await service.from(EMAIL_BOUNCE_LIST_TABLE).select("email, last_bounced_at").eq("email", addr).limit(1);
  if (error) return { ok: false, reason: "check_failed", detail: "Could not check the bounce list, so nothing was emailed. Try again in a moment." };
  if (Array.isArray(data) && data.length) {
    return { ok: false, reason: "bounced_before", detail: `${addr} bounced before (the mailbox does not exist), so we never email it again. Use their WhatsApp or text, or get a new address from them.` };
  }

  if (isInternalAddress(addr)) return { ok: true };
  const domain = domainOf(addr);
  const f = opts.fetchImpl ?? fetch;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), DOH_TIMEOUT_MS);
    const res = await f(`${DOH_URL}?name=${encodeURIComponent(domain)}&type=MX`, { headers: { accept: "application/dns-json" }, signal: ctrl.signal })
      .finally(() => clearTimeout(timer));
    if (!res.ok) return { ok: true };
    const v = mxVerdict(domain, await res.json().catch(() => null));
    if (v.kind === "no_domain" || v.kind === "no_mail") return { ok: false, reason: v.kind, detail: v.detail };
  } catch { /* unknown: the send goes */ }
  return { ok: true };
}

/** Adds a hard-bounced address to the bounce list (idempotent: a repeat bumps the count). Internal addresses are skipped.
 *  Never throws. Returns true when the address is on the list afterwards. */
export async function addToBounceList(service: Service, a: { address: string; resendId?: string | null; from?: string | null; subject?: string | null; detail?: unknown }): Promise<boolean> {
  const addr = normAddress(a.address);
  if (!checkAddress(addr).ok && !addr.includes("@")) return false;
  if (isInternalAddress(addr)) return false;
  try {
    const { error } = await service.rpc("email_bounce_list_record", {
      p_email: addr, p_resend_id: a.resendId ?? null, p_from: a.from ?? null, p_subject: a.subject ?? null, p_detail: a.detail ?? null,
    });
    if (error) { console.error("[email-sendable] bounce list write failed:", error.message); return false; }
    return true;
  } catch (e) {
    console.error("[email-sendable] bounce list write threw:", e instanceof Error ? e.message : String(e));
    return false;
  }
}

/** Are they already talking to us? An inbound WhatsApp or text from this lead. ⛔ Throws when unreadable — callers fail closed. */
export async function leadHasChat(service: Service, leadId: string): Promise<{ whatsapp: boolean; sms: boolean }> {
  const [wa, sms] = await Promise.all([
    service.from("whatsapp_messages").select("id").eq("lead_id", leadId).eq("direction", "inbound").limit(1),
    service.from("sms_messages").select("id").eq("lead_id", leadId).eq("direction", "inbound").limit(1),
  ]);
  if (wa.error) throw new Error(wa.error.message);
  if (sms.error) throw new Error(sms.error.message);
  return { whatsapp: (wa.data ?? []).length > 0, sms: (sms.data ?? []).length > 0 };
}

export function chatRefusal(chat: { whatsapp: boolean; sms: boolean }): string | null {
  if (!chat.whatsapp && !chat.sms) return null;
  const where = chat.whatsapp ? "WhatsApp" : "text";
  return `They are already talking to us on ${where}, so the report goes in that chat as a link, never by email. Send the report link in the ${where} chat.`;
}

/** Paul, 2026-12-05: email only to an address THEY gave us (the free check or the sign-up form). A scraped address is not. */
export const SELF_GIVEN_EMAIL_METHODS: ReadonlySet<string> = new Set(["free_check", "onboarding"]);
export const SCRAPED_EMAIL_REFUSAL = "This email address came from their website, not from them, so we don't email it. Send a text, or ask them for their email and add it as given by them.";
