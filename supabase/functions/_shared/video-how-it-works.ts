// video-how-it-works — the database half of the video template's rule (src/lib/videoHowItWorks.ts). Both senders ask videoCheck
// before they build anything, and take videoClaim right before the send. ⛔ Every unreadable answer refuses.
import { checkSuppressed } from "./suppression.ts";
import { isClientLead } from "./access.ts";
import { templateAvailability } from "./template-status.ts";
import { VIDEO_HOW_IT_WORKS, videoRefusal, type VideoRefusal } from "../../../src/lib/videoHowItWorks.ts";
import type { SendErrorParts } from "../../../src/lib/sendErrorMeaning.ts";

// deno-lint-ignore no-explicit-any
type Service = any;

/** May the video go to this lead on this number now? A refusal, or the language Meta registered it in. */
export async function videoCheck(service: Service, who: { leadId: string | null; to: string; email?: string | null }): Promise<{ refusal: VideoRefusal | null; language: string | null }> {
  const avail = await templateAvailability(service, VIDEO_HOW_IT_WORKS);
  let lead: Parameters<typeof videoRefusal>[0]["lead"] = null;
  if (who.leadId) {
    const { data, error } = await service.from("outreach_leads").select("status, amount_paid, campaign_id, video_sent_at").eq("id", who.leadId).maybeSingle();
    if (error) return { refusal: { code: "contact_guard_unreadable", reason: "Could not read the lead. Nothing was sent.", retry: true }, language: null };
    const l = data as { status: string | null; amount_paid: unknown; campaign_id: string | null; video_sent_at: string | null } | null;
    if (l) {
      let style: string | null = null;
      if (l.campaign_id) {
        const { data: c, error: cErr } = await service.from("campaigns").select("report_style").eq("id", l.campaign_id).maybeSingle();
        if (cErr) return { refusal: { code: "contact_guard_unreadable", reason: "Could not read the lead's campaign. Nothing was sent.", retry: true }, language: null };
        style = (c as { report_style?: string | null } | null)?.report_style ?? null;
      }
      lead = { status: l.status, isClient: isClientLead(l), videoSentAt: l.video_sent_at, reportStyle: style };
    }
  }
  const [supp, inb, sent] = await Promise.all([
    checkSuppressed(service, { phone: `+${who.to}`, email: who.email ?? null, leadId: who.leadId }),
    service.from("whatsapp_messages").select("created_at").eq("phone", who.to).eq("direction", "inbound").order("created_at", { ascending: false }).limit(1),
    service.from("whatsapp_messages").select("id").eq("phone", who.to).eq("direction", "outbound").eq("template_name", VIDEO_HOW_IT_WORKS)
      .eq("test_mode", false).or("status.is.null,status.not.in.(failed,failed_temporary,simulated)").limit(1),
  ]);
  const at = inb.error || !Array.isArray(inb.data) ? undefined : inb.data.length ? Date.parse(String(inb.data[0].created_at)) : null;
  const refusal = videoRefusal({
    status: avail.status, lead, suppressed: supp.suppressed,
    lastInboundMs: typeof at === "number" && !Number.isFinite(at) ? undefined : at,
    sentToNumber: sent.error || !Array.isArray(sent.data) ? undefined : sent.data.length > 0,
    now: Date.now(),
  });
  return { refusal, language: refusal ? null : avail.language };
}

/** Take the lead's one video. True = this caller won and may send. One conditional write, so two presses or two doors never both go. */
export async function videoClaim(service: Service, leadId: string): Promise<boolean> {
  const { data, error } = await service.from("outreach_leads").update({ video_sent_at: new Date().toISOString() })
    .eq("id", leadId).is("video_sent_at", null).select("id");
  return !error && Array.isArray(data) && data.length === 1;
}

/** Meta refused it, so it did not go: give the claim back. ⛔ A network error is NOT a refusal (Meta may have taken it), so the
 *  claim stays and it is never sent again. */
export async function videoRelease(service: Service, leadId: string, parts: SendErrorParts | null): Promise<void> {
  if (!parts || parts.title === "Could not reach Meta (network error)") return;
  const { error } = await service.from("outreach_leads").update({ video_sent_at: null }).eq("id", leadId);
  if (error) console.error(`[video] could not release the claim on ${leadId}: ${error.message}`);
}
