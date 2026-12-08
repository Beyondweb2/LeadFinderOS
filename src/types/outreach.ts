/* The initial openers live in ONE leaf (src/lib/openerVariant.ts): both template names and the Meta
   approval switch (no split, no selected opener — both are ordinary choices since 2026-09-27). Imported here so the
   label states the approval — one constant, no second copy of the rule.
   ⚠️ This file is reached by NO edge function (check-import-graph --reached-by), so the import adds
   nothing to any edge closure. */
import { INITIAL_OPENER_B, INITIAL_OPENER_C, INITIAL_OPENER_D, INITIAL_OPENER_E, INITIAL_OPENER_V2_APPROVED } from '@/lib/openerVariant';
/* ai_site_findings_v2's name lives in one leaf (src/lib/siteFindings.ts, beside the generator for
   the {{6}} that makes it different). */
import { AI_SITE_FINDINGS_V2 } from '@/lib/siteFindings';

export type LeadStatus =
  | 'not_contacted'
  | 'queued'            // in the WhatsApp outreach queue, not yet sent
  | 'initial_contact'   // unified "I've reached out" (replaces contacted/waiting/delivered)
  | 'second_attempt'    // queued for / sent the contact_followup no-reply follow-up (set when queued; persists after send since the lane never touches status). Contacted-not-replied, semantically between initial_contact and replied.
  | 'interested'
  | 'not_interested'
  | 'site_sent'
  | 'report_sent'
  | 'already_visible'   // AI already names them (>=3 of 6 on the first report). Parked: hidden from the
                        // default list, viewable via the status filter, and excluded from all automated pitches.
  | 'price_given'       // quote/price sent (operator-set only — nothing auto-writes it)
  /* ⛔ 'won_pending_onboarding' (multi-user, 2026-09-27) — a SALESPERSON closed it; the admin onboards.
     It is NOT a money status: isPaidLead ignores it, it grants no paid-client access and starts no
     delivery. Set only through lead_set_stage (the rep) or the admin's own status select. */
  | 'won_pending_onboarding'
  | 'in_delivery'       // paid & being delivered (operator-set only)
  | 'opted_out'         // system-written by the suppression paths (drainer/triage) — NOT operator-pickable
  | 'replied'
  /* ⛔ 'awaiting_reply' — "You replied", i.e. the operator has responded and the ball is in the
     prospect's court. Set by send-whatsapp-message when a message goes to a lead currently on the
     Replied list AND it is not a report-deliverer (those keep 'report_sent'). It exists so the
     Replied list only holds leads that still need the operator. A prospect's next inbound flips it
     straight back to 'replied' (it is NOT in whatsapp-inbound's NO_DOWNGRADE), and that reply cannot
     start a second audit — the once-per-lead whatsapp_auto_replies slot still gates it and this
     status never touches that slot. Distinct from 'report_sent' by design (Paul, 2026-09-16). */
  | 'awaiting_reply'
  | 'payment_received'  // "Paid" — Outreach pipeline terminal (also Track Leads marker)
  /* ⛔ REFUNDED — MONEY IN, THEN MONEY BACK OUT. The ONLY status that removes a lead from the
     paying-customer count and every revenue total, via isPaidLead (src/lib/leadPayment.ts).
     `amount_paid` is DELIBERATELY LEFT ON THE ROW: it is the record of what was charged, and
     zeroing it would destroy that history and make the refund indistinguishable from a lead that
     never paid. "Refunded" means we still hold the amount; it just stops counting.
     ⚠️ NOT a pre-payment loss — that is already `not_interested` / `closed` / `opted_out`. And NOT
     "paid, delivery stopped, money kept", which must STAY in revenue and would need its own value
     if it ever happens (Paul's call, 2026-08-29: one value, not two). */
  | 'refunded'
  | 'completed'
  | 'no_whatsapp'        // number isn't on WhatsApp (permanent — reach via SMS/call/email)
  | 'no_whatsapp_needs_sms' // offline line-type gate: not a mobile → never queued, never texted ("No mobile")
  | 'whatsapp_failed'    // WhatsApp send failed after retries (temporary — re-queueable)
  | 'email_sent'         // pushed to an Instantly.ai email campaign
  | 'bounced'            // Instantly reported the email bounced
  | 'closed';            // removed from the Inbox (set via a button, not manually picked)

export type NextActionType = 
  | 'call'
  | 'follow_up'
  | '2nd_follow_up'
  | 'send_draft'
  | 'remove_if_no_reply'
  | 'none'
  | 'send_initial_text'
  | 'send_voice_note'
  | 'send_follow_up'
  | 'check_3_day_removal'
  | 'email'
  | 'send_info'
  | 'send_proposal'
  | 'chase_payment'
  | 'meeting';

export type Country = 'UK' | 'Australia' | 'USA' | 'Canada' | 'Germany' | 'France' | 'Spain' | 'Italy' | 'Netherlands' | 'Belgium' | 'Ireland' | 'NewZealand' | 'SouthAfrica' | 'India' | 'Singapore' | 'UAE' | 'Brazil' | 'Mexico' | 'Japan' | 'Sweden' | 'Thailand' | 'Malaysia';

export type ListType = 'no_website' | 'broken_website';

export const LIST_TYPE_OPTIONS: { value: ListType; label: string }[] = [
  { value: 'no_website', label: 'No Website' },
  { value: 'broken_website', label: 'Broken Website' },
];

export type TemplateType = 'text' | 'voice_script';

export type TemplateCategory = 
  | 'initial'
  | 'follow_up'
  | 'no_website'
  | 'poor_website'
  | 'coming_soon'
  | 'audit'
  | 'close'
  | 'other';

export interface Template {
  id: string;
  user_id: string;
  /** 'team' = the shared Findable library (admin-managed); 'personal' (or absent) = one person's own. See src/lib/teamTemplates.ts. */
  scope?: 'personal' | 'team';
  archived_at?: string | null;
  sort_order?: number;
  template_type: TemplateType;
  category: TemplateCategory;
  title: string;
  content: string;
  is_default: boolean;
  created_at: string;
  updated_at: string;
}

export const TEMPLATE_CATEGORY_OPTIONS: { value: TemplateCategory; label: string }[] = [
  { value: 'initial', label: 'Initial Contact' },
  { value: 'follow_up', label: 'Follow-up' },
  { value: 'no_website', label: 'No Website' },
  { value: 'poor_website', label: 'Poor Website' },
  { value: 'coming_soon', label: 'Coming Soon' },
  { value: 'audit', label: 'Audit' },
  { value: 'close', label: 'Close' },
  { value: 'other', label: 'Other' },
];

/** Phase 3b: an operator-confirmed booking-page service (name + optional price/duration). */
export interface ConfirmedService {
  name: string;
  price?: string;
  durationMins?: number;
}

export interface OutreachLead {
  /** What we are selling them — separate from status. NULL/absent means undecided.
   *  ⚠️ Optional: the column post-dates most rows, and leads are read with select('*'), so it is
   *  simply missing until the ALTER runs. Always read it through `productOf()`. */
  product?: string | null;
  /** Multi-user: who works this lead (team member's user id). NULL = unassigned. */
  assigned_to_user_id?: string | null;
  /** Multi-user: who ADDED this lead (stamped once at the add). NULL = before 2026-09-27, not recorded. */
  added_by_user_id?: string | null;
  id: string;
  user_id: string;
  business_name: string;
  phone: string | null;
  email: string | null;
  google_maps_url: string | null;
  place_id?: string | null;
  address: string | null;
  category: string | null;
  // The keyword + location used when the lead was found (e.g. "accountants" / "Wisbech").
  // Fetched via select('*'). Used as the audit's business_type / location_text source
  // (search_keyword||category, search_location||address) — mirrors the wizard's pickLead.
  search_keyword?: string | null;
  search_location?: string | null;
  /* ── FROM GOOGLE PLACE DETAILS, fetched once at lead creation ──────────────────────────────────
     All four ride along on the phone lookup that already ran, at no extra cost (phone is an
     Enterprise-tier field and so are rating/userRatingCount — see _shared/place-details.ts).
     Optional because the columns are added by SQL applied BY HAND; code must tolerate their absence. */
  rating?: number | null;
  review_count?: number | null;
  /** The town the business IS in, from Google's structured address. NOT search_location, which is the
   *  town that was SEARCHED — lead search has a radius, so the two often differ. First real term in
   *  the audit chain: confirmed_location || derived_town || search_location. */
  derived_town?: string | null;
  /** When a town fetch last COMPLETED. Set even when no town was found, so "never ran" and "ran and
   *  found nothing" stay distinguishable. Null here means the lookup has never run for this lead. */
  town_fetched_at?: string | null;
  /** Why derived_town is null despite town_fetched_at being set. Null = a town WAS found. See
   *  TownFetchNote in supabase/functions/_shared/place-details.ts for the values. */
  town_fetch_note?: string | null;
  status: LeadStatus;
  next_action: NextActionType | null;
  next_action_date: string | null;
  /** What to do, in words (at most 500 characters). Written only through src/lib/nextActionWrite.ts. */
  next_action_note?: string | null;
  /** UK wall-clock time on next_action_date (HH:MM, optional). Written only through src/lib/nextActionWrite.ts. */
  next_action_time?: string | null;
  notes: string | null;
  country: Country | null;
  list_type: ListType;
  campaign_id?: string | null;
  sale_type?: string | null;
  created_at: string;
  updated_at: string;
  is_archived?: boolean;
  is_potential_work?: boolean;
  amount_paid?: number | null;
  paid_for?: string | null;
  payment_date?: string | null;
  project_duration?: string | null;
  next_checkin_date?: string | null;
  checkin_notes?: string | null;
  image_url?: string | null;
  facebook_url?: string | null;
  facebook_confidence?: number | null;
  facebook_method?: string | null;
  facebook_last_checked_at?: string | null;
  // Email enrichment (Phase 1: website scrape)
  email_status?: string | null;   // 'found' | 'none' | 'error' | null
  email_method?: string | null;   // 'website_scrape' | 'manual' | null
  email_last_checked_at?: string | null;
  // Phase 2 enrichment backbone (Apify-backed, stubbed)
  facebook_status?: string | null;          // 'found' | 'none' | 'error' | null
  instagram_url?: string | null;
  instagram_status?: string | null;         // 'confirmed' | 'likely' | 'review' | 'none' (legacy: 'found')
  /** The canonical LinkedIn (business page, else the person) — mirrored by _social_profiles_sync. */
  linkedin_url?: string | null;
  linkedin_status?: string | null;          // 'confirmed' | 'likely' | 'review' | 'none'
  instagram_method?: string | null;         // 'apify' | 'manual' | null
  instagram_last_checked_at?: string | null;
  enrichment_source?: string | null;        // 'website_scrape' | 'apify' | 'manual'
  contact_method?: string | null;
  whatsapp_status?: string | null;
  whatsapp_checked_at?: string | null;
  // Line type from the number's format (offline libphonenumber — no network lookup): 'mobile' | 'landline' | 'voip' |
  // 'unknown' | null. 'mobile' is NOT "on WhatsApp" — read reachability through whatsAppCapability.ts.
  line_type?: string | null;
  line_type_checked_at?: string | null;
  // WhatsApp outreach (queue + processor). whatsapp_template is the chosen approved
  // template; the rest are written server-side by process-whatsapp-queue on send.
  whatsapp_template?: string | null;
  /** Who queued it (2026-10-14): ai_visibility_report_offer is signed with THIS person's message name. */
  queued_by_user_id?: string | null;
  queued_at?: string | null;
  /** The lead's status immediately BEFORE it was queued for WhatsApp, so cancelling
   *  the queue can restore it (instead of wiping to not_contacted). Null when not queued. */
  previous_status?: LeadStatus | null;
  whatsapp_sent_at?: string | null;
  /** Set = queued for the contact_followup (opener follow-up) drain lane; a timestamp so the lane
   *  drains oldest-first. Cleared on send or when de-queued. Separate from queued_at / status. */
  contact_followup_queued_at?: string | null;
  whatsapp_message_id?: string | null;
  /** The how it works video went to this lead (video_how_it_works). Admin list only; not in the sales view. */
  video_sent_at?: string | null;
  whatsapp_delivery_status?: string | null; // 'simulated' | 'sent' | 'no_whatsapp' | 'failed_temporary' | 'failed'
  whatsapp_attempts?: number | null;
  outreach_attempts?: number;
  last_outreach_attempt_at?: string | null;
  /** The SMS queue lane marker and the SMS state (src/lib/smsStatus.ts). */
  sms_queued_at?: string | null;
  sms_delivery_status?: string | null;
  /** The CSV import's batch name ("Ethan batch 14 Oct"), set once on a lead the import created (migration 20261024100000). */
  import_batch?: string | null;
  // New fields
  potential_revenue?: number | null;
  contact_name?: string | null;
  /** Where a person found a self-sourced lead (LinkedIn, referral…). NULL = the app's own search. */
  lead_source?: string | null;
  website?: string | null;
  services_included?: string[] | null;
  /** Towns / areas the business genuinely serves, as recorded by Sales (2026-09-28). Onboarding outranks it. */
  service_areas?: string[] | null;
  /** Who brought the client to payment (stamped once by trigger at payment). Admin rows only. */
  sold_by_user_id?: string | null;
  sold_at?: string | null;
  // Phase 3b: operator-confirmed services (reviewed/edited from a website scan or
  // by hand) that pre-fill a booking-only page. null = fall back to Maps/defaults.
  confirmed_services?: ConfirmedService[] | null;
  project_overview?: string | null;
  project_value?: number | null;
  project_status?: string | null;
  delivery_notes?: string | null;
  /* ── DELIVERY COCKPIT (2026-08-18) — the client-delivery cockpit in LeadDetailDialog. All
     owner-RLS on outreach_leads, written via updateLead like every other field here.
     `remeasure_due_date` is a TYPED column (not JSONB) on purpose: it is the four-week guarantee
     clock and must be queryable for a future "due soon across all clients" view. */
  remeasure_due_date?: string | null;          // YYYY-MM-DD; filled ONCE at baseline finalisation (+28, WHERE NULL); RG's +56 is stored by hand; editable
  /* The two POINTERS, claimed by DB trigger inside the audit's own insert (CLAUDE.md §18/§19).
     baseline_audit_id is THE client's judged baseline; remeasure_audit_id is the day-28 replay.
     ⛔ Anything that needs "the client's baseline" reads the pointer — never "the newest audit
     with a run target", which is how the cockpit pointed RG at his 26 Aug measurement. */
  baseline_audit_id?: string | null;
  remeasure_audit_id?: string | null;
  /** Written ONCE by the four-week results sender (remeasure-results.ts) when the results email
   *  goes. It is the start of the client's 14-day claim window; the close is derived on read
   *  (claimWindowCloseIso), never stored. Null = not sent. */
  remeasure_results_sent_at?: string | null;
  delivery_checklist?: Record<string, boolean> | null;  // the 5 manual milestone ticks
  delivery_ref?: Record<string, string> | null;         // NON-SECRET reference info (login email, host, access notes)
  // Lead-detail journey markers (manual milestones set in the detail popup).
  site_sent_at?: string | null;
  call_booked_at?: string | null;
}

export interface OutreachActivity {
  id: string;
  lead_id: string;
  user_id: string;
  activity_type: string;
  description: string;
  created_at: string;
}

// Status FILTER options for the Outreach page — mirrors the 7-status pipeline so
// the filter and the row/expanded dropdowns are one consistent list.
export const OUTREACH_STATUS_OPTIONS: { value: LeadStatus; label: string }[] = [
  { value: 'not_contacted', label: 'New' },
  { value: 'queued', label: 'Queued' },
  { value: 'initial_contact', label: 'Contacted' },
  { value: 'second_attempt', label: '2nd attempt' },
  { value: 'email_sent', label: 'Email Sent' },
  { value: 'replied', label: 'Replied' },
  /* Unique label → its own filter group, so the operator can list "You replied" (dealt-with,
     waiting on them) separately from "Replied" (needs me). status-constants.test.ts asserts the
     count and that the label is unique. */
  { value: 'awaiting_reply', label: 'You replied' },
  { value: 'site_sent', label: 'Site Sent' },
  { value: 'report_sent', label: 'Report Sent' },
  /* Permanent, always-selectable filter option. This list is STATIC — the dropdown does NOT depend on
     which leads are loaded, so "Already Visible" is offered even when none are on screen. Selecting it
     un-hides these leads (see OutreachTable's default-hide). Unique label → its own filter group. */
  { value: 'already_visible', label: 'Already Visible' },
  { value: 'price_given', label: 'Price Given' },
  { value: 'won_pending_onboarding', label: 'Won · awaiting onboarding' },
  { value: 'interested', label: 'Interested ⭐ (star only)' },
  { value: 'not_interested', label: 'Not Interested' },
  /* ⚠️ THE FILTER LIST IS A THIRD LABEL SOURCE, and it is the one the operator reads BEFORE
     choosing. It must match the pill (PipelineStatusBadge). Since 2026-10-13 the two read differently
     ("No WhatsApp" = a mobile with no WhatsApp, which can still be texted; "No mobile" = a landline / no
     number), so the filter offers them as two options. */
  { value: 'no_whatsapp', label: 'No WhatsApp' },
  { value: 'no_whatsapp_needs_sms', label: 'No mobile' }, // 2026-10-13: a landline / no number — not texted either (Paul)
  /* ⚠️ Two entries, one label. That is right for this list, which is the canonical status -> label
     map and is also what the per-row status SETTER renders — a setter must offer every status
     individually, because setting one is choosing exactly one. The FILTER does not use this list;
     see OUTREACH_STATUS_FILTER_OPTIONS below. */
  { value: 'whatsapp_failed', label: 'WhatsApp Failed' },
  { value: 'bounced', label: 'Bounced' },
  { value: 'payment_received', label: 'Paid' },
  { value: 'in_delivery', label: 'In Delivery' },
  { value: 'completed', label: 'Completed' },
  /* Sits AFTER the money statuses because that is the order it happens in. Its label is UNIQUE, so
     OUTREACH_STATUS_FILTER_OPTIONS (derived from this list) gives it its own filter group for free
     — and status-constants.test.ts asserts no two filter options share a label. */
  { value: 'refunded', label: 'Refunded' },
];

/* ══ THE STATUS FILTER, WHICH IS NOT THE STATUS LIST ═════════════════════════════════════
   ⛔ FILTERING AND SETTING ARE DIFFERENT QUESTIONS AND THIS IS WHY THEY GET DIFFERENT LISTS.
   Setting a status means choosing exactly one, so the setter must offer all seventeen separately.
   Filtering means "show me everyone in this situation" — and when Paul filters by No WhatsApp he
   wants everyone he cannot WhatsApp, not one of two arbitrary halves of them. Two identical entries
   showing 53 rows or 509 depending on which he happened to click is worse than the long labels this
   replaced.

   ⚠️ DERIVED BY GROUPING ON THE LABEL, NOT HAND-MAINTAINED. That is the whole point: a second
   hand-written list is a thing to forget, and forgetting it means a status nobody can filter for.
   Grouping guarantees three properties for free —
     * every status is reachable through exactly one filter option,
     * any two statuses that share a label are automatically ONE option,
     * and the decision about which labels may be shared stays in one place (the labels themselves,
       policed by scripts/status-constants.test.ts's allowlist).
   Give two more statuses a shared label tomorrow and the filter merges them with no edit here.

   ⚠️ value IS THE FIRST STATUS IN THE GROUP, so for the sixteen single-status options it is
   byte-identical to what it always was — persisted table state keeps working untouched. */
/* ══ THE ONE FILTER THAT IS NOT A STATUS AT ALL ═══════════════════════════════════════════════
   ⛔ `paid` MEANS `amount_paid > 0`, EVERYWHERE (CLAUDE.md §6) — NOT `status = 'payment_received'`.
   The two diverge, in both directions, and that is exactly why this cannot be a status option:
     * a customer moved on to `in_delivery` is STILL PAID, and a status filter would hide the very
       people the operator is mid-delivery with;
     * a £0 lead dragged to `payment_received` by hand is NOT paid, and a status filter would count
       it as revenue.
   So "Paid" is a SENTINEL — a value the row filter special-cases against `amount_paid`, the same
   shape the Inbox already uses for its site-milestone filters (__opened__ / __claimed__ /
   __upsell__), which are likewise not lead statuses.

   ⚠️ AND ITS LABEL IS DELIBERATELY NOT THE BARE WORD "Paid". The status `payment_received` already
   carries that label, and two options reading the same word showing different row counts is the
   53-vs-509 "No WhatsApp" failure this file's own comments were written about. The parenthetical is
   what the option actually tests, so the two are told apart by their words rather than by luck.
   scripts/status-constants.test.ts asserts they never collide. */
/* ════════════════════════════════════════════════════════════════════════════════════════════
   PRODUCT — WHAT WE ARE SELLING THEM. A DIFFERENT QUESTION FROM STATUS.

   🔴 Paul, 2026-09-11: "Status and PRODUCT are two different things and I only have one field for
   both." Status is a position in a conversation (queued -> replied -> report_sent); product is
   what the pitch should be. Measured that day: 498 unarchived leads sit at replied/report_sent/
   interested with nothing recording which of the three products they are for — and 421 of those
   are at report_sent, i.e. already sent a report with no decision about what comes next.

   ⛔ NULL MEANS UNDECIDED, AND IT IS NOT STORED AS A WORD. No default and no backfill of 3,203
   rows, and absence stays honestly absent — the same reasoning as every other absent value in
   this codebase. `productOf()` is the only place that reads it, so a row written before the
   column existed reads as undecided rather than as an error.

   ⛔ THIS FIELD MUST NEVER BE READ BY process-whatsapp-queue. Paul's rule, stated when he
   approved it: the moment the sender consults it, a field he sets by hand starts deciding sends.
   It is an operator's note about intent, not a trigger.
   ════════════════════════════════════════════════════════════════════════════════════════════ */
export const PRODUCT_VALUES = ['rebuild', 'ai_only', 'no_website'] as const;
export type ProductValue = typeof PRODUCT_VALUES[number];

/** The sentinel for "not decided yet". Never written to the database — NULL is. */
export const PRODUCT_UNDECIDED = '__undecided__';

export const PRODUCT_OPTIONS: Array<{ value: ProductValue; label: string; hint: string }> = [
  { value: 'rebuild', label: 'Rebuild', hint: 'Their site loses the comparison — send the before-and-after mockup' },
  { value: 'ai_only', label: 'AI only', hint: 'Their site is fine — sell AI visibility on the site they have' },
  { value: 'no_website', label: 'No website', hint: 'Nothing to compare against — a different product again' },
];

/**
 * Read a lead's product.
 *
 * ⚠️ Returns null for undecided AND for anything unrecognised. An unknown value must show up as
 * undecided rather than silently joining one of the three piles — absence is never a decision, and
 * a value this build does not know about is not one either.
 */
export function productOf(lead: { product?: string | null } | null | undefined): ProductValue | null {
  const v = String(lead?.product ?? '').trim().toLowerCase();
  return (PRODUCT_VALUES as readonly string[]).includes(v) ? (v as ProductValue) : null;
}

/* ── SHARES A PHONE WITH ANOTHER LIVE LEAD ──────────────────────────────────────────────────
   🔴 THIS CLASS PUT 25 DUPLICATE OPENERS OUT IN AUGUST, 11 OF THEM TO PHONES THAT HAD ALREADY
   REPLIED. Two genuine Google listings for one operator ("Luna Locksmiths" and "Luna Locksmiths
   key cutting and engraving") are different businesses by name and by place_id and the same
   person by phone, so no name or place_id dedupe can ever catch them.
   ⛔ SURFACED, NOT HIDDEN. Paul's call, 2026-09-11: "I would rather see them than trust a
   send-time catch." The queue's phone-history seatbelt still refuses a cold template to a number
   with history — this does not replace that guard, it makes the overlap visible before he acts.
   ⚠️ Normalised to digits: the same number is stored as "+44 7920 684400" and "07920684400" on
   different rows, and a raw string compare would call those two different people. */
export function normalisePhoneKey(phone: string | null | undefined): string {
  // A leading 00 is the international prefix ("0044 …", "0061 …") — dropped first, as public.phone_key does (2026-10-07).
  const d = String(phone ?? '').replace(/\D/g, '').replace(/^00/, '');
  if (!d) return '';
  // UK: 07… and 447… are the same subscriber. Compare on the national part.
  if (d.startsWith('44')) return d.slice(2).replace(/^0+/, '');
  // Australia (2026-10-07): 04… and 614… are the same subscriber — the rule public.phone_key uses
  // (61 + nine digits starting 2/3/4/7/8; migration 20261014100000).
  if (/^61[23478]\d{8}$/.test(d)) return d.slice(2);
  return d.replace(/^0+/, '');
}

/**
 * The ids of leads whose phone is shared with at least one OTHER lead in the same list.
 *
 * ⚠️ Computed over the list it is given, so it means "shared among the leads on screen" — the
 * caller passes the unarchived set. A lead with no phone is never "shared": absence is not a match.
 */
export function sharedPhoneLeadIds(leads: Array<{ id: string; phone?: string | null }>): Set<string> {
  const byKey = new Map<string, string[]>();
  for (const l of leads) {
    const k = normalisePhoneKey(l.phone);
    if (!k) continue;
    const arr = byKey.get(k);
    if (arr) arr.push(l.id); else byKey.set(k, [l.id]);
  }
  const out = new Set<string>();
  for (const ids of byKey.values()) if (ids.length > 1) for (const id of ids) out.add(id);
  return out;
}

export const PAID_FILTER_VALUE = '__paid__';

/** What the Outreach status filter can hold: a real status, or the Paid sentinel. */
export type StatusFilterValue = LeadStatus | typeof PAID_FILTER_VALUE;

/** True when a filter value is the money sentinel rather than a status. */
export function isPaidFilterValue(value: string | null | undefined): boolean {
  return value === PAID_FILTER_VALUE;
}

export interface StatusFilterOption {
  /** The filter's key. A real LeadStatus (the group's first), or the Paid sentinel. */
  value: StatusFilterValue;
  label: string;
  /**
   * Every status this option matches. One member for all but the no-WhatsApp pair — and EMPTY for
   * the Paid sentinel, which matches on `amount_paid` instead.
   *
   * ⚠️ AN EMPTY LIST IS NOT "MATCHES NOTHING" HERE, AND CALLERS MUST NOT TREAT IT THAT WAY. A
   * filter constant that matches nothing renders as a smaller number rather than an error (see the
   * `'contacted'` incident above `CRAWLABLE_STATUSES_DEFAULT`), so the row filter must test
   * `isPaidFilterValue` FIRST and never reach the status path for this option.
   */
  statuses: LeadStatus[];
}

export const OUTREACH_STATUS_FILTER_OPTIONS: StatusFilterOption[] = (() => {
  const byLabel = new Map<string, LeadStatus[]>();
  for (const o of OUTREACH_STATUS_OPTIONS) {
    if (!byLabel.has(o.label)) byLabel.set(o.label, []);
    byLabel.get(o.label)!.push(o.value);
  }
  /* Map preserves insertion order, so the filter reads in the same order as the status list. */
  const fromStatuses: StatusFilterOption[] =
    [...byLabel.entries()].map(([label, statuses]) => ({ value: statuses[0], label, statuses }));
  /* First in the list, because it is the one filter that answers "who is actually a customer". */
  return [{ value: PAID_FILTER_VALUE, label: 'Paid (money in)', statuses: [] }, ...fromStatuses];
})();

/**
 * Which statuses a chosen filter value matches.
 *
 * ⚠️ TAKES ANY LeadStatus, not just a group's own value, and returns the WHOLE group. That is
 * deliberate: a table state saved before this existed may hold 'no_whatsapp_needs_sms', which is no
 * longer any option's value. Returning its group means such a filter keeps working rather than
 * silently matching nothing — an empty table that reads as "no such leads" is precisely the failure
 * mode a filter constant matching nothing already caused once.
 * An unrecognised value matches only itself, never everything: a filter that cannot be understood
 * must narrow, not widen.
 *
 * ⛔ AND IT IS NOT THE MECHANISM FOR THE PAID SENTINEL. `statusesForFilter(PAID_FILTER_VALUE)`
 * returns `[]` because there is no status that means paid — the caller must branch on
 * `isPaidFilterValue` before it gets here. Returning `[PAID_FILTER_VALUE]` instead would look
 * harmless and quietly show an empty table, which is precisely the failure mode this file's
 * comments already record twice.
 */
export function statusesForFilter(value: StatusFilterValue): LeadStatus[] {
  if (isPaidFilterValue(value)) return [];
  return OUTREACH_STATUS_FILTER_OPTIONS.find((o) => o.statuses.includes(value as LeadStatus))?.statuses
    ?? [value as LeadStatus];
}

/** The option value that owns a status — used to normalise restored filter state onto the list. */
export function canonicalFilterValue(value: StatusFilterValue): StatusFilterValue {
  return OUTREACH_STATUS_FILTER_OPTIONS
    .find((o) => o.value === value || o.statuses.includes(value as LeadStatus))?.value ?? value;
}

/* ⛔ TWO LISTS NOW, AND THE SPLIT IS THE POINT (2026-09-05, Paul: strip the barber-era leftovers).
   WHATSAPP_TEMPLATES is what an operator may CHOOSE TO SEND — Findable only. LEGACY_WHATSAPP_
   TEMPLATES is the old barber-sites product: still sent 71 times historically, so its rows must
   still be LABELLED, but it must never again be offered in a send picker for a product we do not
   sell. Presence in a picker is a decision about the future; presence in the label map is a fact
   about the past, and conflating them is why booking_page_intro was the DEFAULT-SELECTED template
   on two send screens (both already carry a comment about that hazard).
   ⚠️ 70 of those 71 sends are on ARCHIVED leads, so almost nothing surfaces — but "almost" is
   why the label map exists rather than a deletion.
   ⚠️ AND THE SEND PICKERS ARE NOT THE ONLY CONSUMER: CampaignFormDialog VALIDATES a stored
   default_template against this list. Two barber campaigns still store booking_switch_barbers, so
   that dialog now preserves an unrecognised stored value instead of silently resetting it — see
   the note there. Shrinking an allowlist that something validates against is how a value gets
   quietly rewritten to null on the next save.
   ⚠️ AdminSiteManage (the old barber-site admin page) deliberately keeps the FULL list via
   ALL_WHATSAPP_TEMPLATES: it is the one screen whose job IS that product, and taking its templates
   away would break a working page rather than tidy it. */

/** Approved WhatsApp outreach templates (Meta) an operator may send. Findable only.
 *  Keep in sync with the edge function's TEMPLATES allowlist in process-whatsapp-queue. */
export const WHATSAPP_TEMPLATES: { value: string; label: string }[] = [
  { value: 'initial_contact', label: 'Initial contact — original opener' },
  /* initial_opener_v2 — the A/B variant of the opener, submitted to Meta 2026-09-22.
     ⛔ LISTED UNCONDITIONALLY, AND THE LABEL CARRIES THE APPROVAL STATE INSTEAD. A conditional entry
     was tried first and template-picker-parity.test.ts refused it, correctly: while it was hidden,
     nothing in the SPA named the template, so a row already sent with it would print on the
     dashboard as the raw key. Every sendable template must be labelled in exactly one list, and
     'hidden' is not a list.
     ⚠️ SO THE OPERATOR IS WARNED IN THE ONE PLACE THEY CHOOSE. While pending, the label says so —
     which is the same bet every other template here took (competitor_hook, barber_fresha_booksy),
     except that this one says it out loud rather than leaving it to a comment in the source.
     ⛔ NO SPLIT AND NO SELECTED OPENER (2026-09-27): both approved openers are ordinary choices in
     every picker; the operator picks one and that is what is sent (src/lib/openerVariant.ts). */
  {
    value: INITIAL_OPENER_B,
    label: INITIAL_OPENER_V2_APPROVED
      ? 'Initial contact v2 — newer opener (no business name)'
      : 'Initial contact v2 — newer opener ⛔ PENDING META APPROVAL, a send will fail',
  },
  /* initial_contact_short — "Hey, is this {{1}}?" (2026-10-15). Meta's LIVE status gates it server-side: until Meta approves it a send
     or a queue is refused with Meta's own word. */
  { value: INITIAL_OPENER_C, label: 'Initial contact short — "Hey, is this …?" (cleaned name)' },
  /* initial_with_link (Paul, 2026-11-22; src/lib/initialWithLink.ts) — a cold opener carrying leadfinderos.com/go/<tracking code>. In
     review at Meta; Paul: treat as approved. Sent only to leads in a LeadFinderOS-style (web dev / agency) campaign — refused otherwise. */
  { value: INITIAL_OPENER_E, label: 'Initial with link — LeadFinderOS link with a tracking code (web dev / agency campaigns)' },
  /* initial_question (Paul, 2026-11-15) — "Hi mate, do you build websites or do SEO or AI visibility?", no variables. Meta's LIVE
     status gates it server-side, like the short opener. */
  { value: INITIAL_OPENER_D, label: 'Initial question — "Do you build websites or do SEO or AI visibility?"' },
  /* webdev_report (Paul, 2026-11-15) — the app pitch to a web dev / SEO person, with their own report link. A follow-up only
     (never a first message); needs a finished audit (src/lib/webdevReport.ts). */
  { value: 'webdev_report', label: 'Web dev report — "I ran one on …" (app pitch + their report link)' },
  /* webdev_hook (Paul, 2026-11-15) — the same app pitch with no variables. A follow-up only (never a first message). */
  { value: 'webdev_hook', label: 'Web dev hook — app pitch, no link ("Cool, if you’ve got space…")' },
  /* webdev_example (Paul, 2026-11-15) — the same app pitch + the sample report link (/r/example). A follow-up only. */
  { value: 'webdev_example', label: 'Web dev example — app pitch + sample report link' },
  /* polite_hook / polite_hook2 (Paul, 2026-11-16) — short follow-ups with no variables. A follow-up only (never a first message). */
  { value: 'polite_hook', label: 'Polite hook — "Ah nice, this actually might be useful to you then…"' },
  { value: 'polite_hook2', label: 'Polite hook 2 — "Ah nice, I’m actually a web dev myself…"' },
  /* polite_hook3 (Paul, 2026-11-23) — follow-up with a tracked leadfinderos.com link; LeadFinderOS-style campaigns only. */
  { value: 'polite_hook3', label: 'Polite hook 3 — "Ah nice, this might actually be useful to you then.." (tracked link)' },
  /* video_how_it_works (Paul, 2026-12-03, src/lib/videoHowItWorks.ts) — LeadFinderOS campaigns, outside their 24 hours, once per lead. */
  { value: 'video_how_it_works', label: 'How it works video — "Hi, Paul again… 50 second video"' },
  /* gone_cold (Paul, 2026-11-21) — to a lead we messaged who has not replied. Manual, one lead at a time (src/lib/goneCold.ts). */
  { value: 'gone_cold', label: 'Gone cold — "Hey, did you get my last message?"' },
  /* The research templates (Paul, 2026-11-25, src/lib/researchTemplates.ts). Not approved at Meta yet: inside the 24 hours only. */
  { value: 'webdev_which_town', label: 'Web dev: which town? — "Great.. I’m Paul. I built a tool…" (inside 24h only)' },
  { value: 'webdev_town_ready', label: 'Web dev: town ready — "Here it is, your town is ready, free 7 days" (inside 24h only)' },
  { value: 'ai_check_question', label: 'AI check — "I checked who ChatGPT/Gemini suggests…" (inside 24h only)' },
  { value: 'ai_answer_named', label: 'AI answer, with names — "It named … You weren’t in this answer" (inside 24h only)' },
  { value: 'ai_answer_not_named', label: 'AI answer, no names — "You weren’t in ChatGPT/Gemini’s answer" (inside 24h only)' },
  { value: 'audit_reply', label: 'Audit reply (report + competitors)' },
  /* 🔴 THE LABEL SAID "Audit result hook (outreach)" AND THAT IS THE NAME OF THE TEMPLATE THIS ONE
     REPLACED. `audit_result_hook` was retired on 2026-09-12; `video_template` is its successor,
     with different approved words and a VIDEO header. So the picker was offering the video template
     under the dead template's name, and the operator — looking for the video one — read the list and
     concluded it was missing. It was there all along, wearing the wrong label.
     ⚠️ A label is not decoration on this list: it is the ONLY thing distinguishing two templates
     that do the same job, and the one an operator picks from. Name what it IS. */
  { value: 'video_template', label: 'Audit result hook — with video (outreach)' },
  /* competitor_hook — the same job as video_template, naming three real competitors from the lead's
     own audit. APPROVED AT META 2026-09-14, and the bet that it was listed before approval paid off:
     it started working on approval with no code change here, exactly as free_check_result did.
     ⚠️ SELECTABLE IS NOT THE SAME AS SENDABLE FOR A GIVEN LEAD. It is `needsAudit` (its {{6}} IS the
     report link), so the queue holds it until that lead's audit completes; and a lead whose audit
     cannot supply THREE rival names is sent video_template instead — rivalHookDecision, never a pad
     and never an empty parameter. Measured 2026-09-14: 141 of 147 recent audits supply three.
     ⚠️ THE LABEL SAYS WHAT DISTINGUISHES IT FROM ITS SIBLING, because both carry the video header
     and both send the report. "Audit result hook" alone would be the video_template label mistake
     again: two entries doing the same job, and nothing in the list to pick between them. */
  { value: 'competitor_hook', label: 'Competitor hook — names 3 rivals (outreach)' },
  /* audit_followup — SUBMITTED TO META 2026-09-15, listed before approval on the same bet that paid
     off for competitor_hook and free_check_result: it starts working on approval with no code change.
     ⚠️ THE LABEL HAS TO SEPARATE IT FROM competitor_hook, because both name three rivals and both
     send the report — which is the video_template mistake this list already records. What actually
     distinguishes it is the OPENING: it is written as a personal note ("I asked chatgpt for a
     plumber in Wisbech this morning") with NO video header, where the competitor hook leads with
     the business name and a video.
     ⚠️ SELECTABLE IS NOT SENDABLE FOR A GIVEN LEAD. needsAudit (its {{6}} IS the report link); a
     lead short of three rivals is sent video_template instead; and its {{1}} is a SINGULAR trade,
     so the vowel rule holds "a accountant"/"a electrician" — measured 2026-09-15, that is 179 of
     the 1,066 lead-linked audits (16.8%), almost all accountants and electricians. */
  { value: 'audit_followup', label: 'Audit follow-up — "I asked chatgpt" note, no video (outreach)' },
  /* audit_followup_call — SUBMITTED TO META 2026-09-16, listed before approval on the same bet as
     its siblings: it starts working on approval with no code change.
     ⚠️ THE LABEL SEPARATES IT FROM audit_followup BY WHAT IT ASKS FOR, because everything else about
     the two is alike — both are personal notes, both name three rivals, neither carries a video.
     The sibling sends the REPORT and asks "want me to explain?"; this one sends NO LINK and offers
     a CALL. That is the only thing an operator is choosing between, so it is what the label says.
     ⚠️ SELECTABLE IS NOT SENDABLE FOR A GIVEN LEAD. needsAudit (the rivals come from it, not a
     link), and a lead whose audit cannot name three rivals is HELD rather than sent something else
     — it continues a live conversation, so there is no cold template to substitute.
     ✅ IT IS THE FIRST OUTREACH TEMPLATE AN ACCOUNTANT OR AN ELECTRICIAN CAN RECEIVE AS ITSELF: its
     {{1}} carries its own article, so "an electrician" is written rather than refused. Measured
     2026-09-15, the vowel rule holds 179 of 1,066 lead-linked audits (16.8%) on its siblings. */
  { value: 'audit_followup_call', label: 'Audit follow-up + call — "I asked AI" note, no link (outreach)' },
  /* audit_followup_fault — SUBMITTED TO META 2026-09-17. audit_followup_call PLUS a named site fault
     and the report link: {{6}} is ONE sentence from the crawl check (the site's main fault), {{7}}
     is the short report link.
     ⚠️ THE LABEL SEPARATES IT FROM audit_followup_call by what it LEADS WITH — a specific fault on
     their site plus the proof, where the call version names no fault and sends no link.
     ⛔ OFFERED ONLY WHEN THE CRAWL CHECK FOUND A FAULT. {{6}} cannot be empty (Meta rejects it), so
     the picker gates this on hasSiteFault and a clean-site lead gets audit_followup_call instead —
     it never falls back either way. needsAudit (rivals + report link come from the audit). */
  { value: 'audit_followup_fault', label: 'Audit follow-up + fault — names a site fault + report link (outreach)' },
  /* ai_site_findings_v2 — APPROVED BY META 2026-09-25 in its edited form: SIX variables ({{1}} trade,
     {{2}} town, {{3}}-{{5}} rivals, {{6}} what AI is seeing on their site) and NO report link — the
     report stays on the audit for a follow-up once they reply.
     ⛔ LISTED UNCONDITIONALLY, for the reason template-picker-parity.test.ts enforces: a row already
     sent with a template must always have a label. getTemplateSendability is still what decides
     whether THIS lead can be sent it ({{6}} needs a value). */
  { value: AI_SITE_FINDINGS_V2, label: 'AI site findings — rivals + what AI is seeing on their site, no link (outreach)' },
  /* ai_visibility_report_offer — SUBMITTED TO META 2026-10-14, wired in as approved (src/lib/reportOfferTemplate.ts). Language
     schools ("the best English language school in …"), cold, queue-sent. Needs competitors, a score and a report link, and
     the lead must not have been named — checked before queueing; signed with the sender's own message name. */
  { value: 'ai_visibility_report_offer', label: 'AI visibility report offer — language schools: competitors, score + free report (outreach)' },
  /* explain_offer — SUBMITTED TO META 2026-09-15. The full pitch: what we do, both figures, the
     guarantee and the sign-up link, over the same video header.
     ⚠️ THE LABEL SEPARATES IT FROM THE OTHER TWO VIDEO TEMPLATES by what it ASKS FOR. video_template
     and competitor_hook send a REPORT and ask for a reply; this one sends the OFFER and asks for a
     sign-up — the only outreach template whose link is the checkout rather than a report.
     ⚠️ And it is the only one that needs NO audit, so it is selectable for a lead we have never
     measured. The refusals it does carry (already paid, no trade, no town) come from the lead row,
     and each names itself in the Inbox rather than failing at Meta. */
  { value: 'explain_offer', label: 'Explain the offer — BLOCKED: quotes the old £29.99/month (re-register at Meta)' },
  /* explain_offer_v2 — SUBMITTED TO META 2026-09-16. explain_offer with two paragraphs added: what a
     searcher does with the answer ("they call whoever gets named"), and the proof (941 audits; a
     locksmith named once in twelve questions, then three times). Same variables, same video header,
     same refusals — only the words differ.
     ⚠️ BOTH STAY IN THE PICKER, Paul's call: he chooses per lead. So this LABEL has to say what v2
     ADDS rather than repeat "full pitch" — two entries reading the same words is the video_template
     mistake recorded above, with nothing in the list to pick between them. */
  { value: 'explain_offer_v2', label: 'Explain the offer v2 (adds the 941-audit proof) — BLOCKED: quotes the old £29.99/month (re-register at Meta)' },
  { value: 'audit_reply_warm', label: 'Audit reply — warm (after the opener)' },
  { value: 'onboarding_followup', label: 'Onboarding follow-up (sign-up link)' },
  /* The OPENER follow-up: a business that got the initial_contact opener and never replied. Bulk-
     queued from Outreach into its OWN drain lane (contact_followup_queued_at), NOT the status=queued
     path — see handleQueueForWhatsApp. Only eligible leads (contacted 3+ days ago, no reply, once
     per lead) are queued; the server re-verifies. */
  { value: 'contact_followup', label: 'No-reply follow-up (chase the opener)' },
  { value: 'book_call', label: 'Arrange a call' },
  /* Re-engage a lead who went quiet. ⚠️ THE DOC COMMENT ABOVE THIS LIST IS ALREADY WRONG for four
     of the entries — book_call, initial_contact and re_engage_49 carry ONE variable (business name)
     and audit_reply carries four. Left as-is rather than rewritten mid-task, but do not trust it. */
  { value: 're_engage_49', label: 'Re-engage (gone quiet)' },
];

/** The old barber-sites product. NOT sendable — label-only, so historic rows read as words rather
 *  than raw keys and can be marked as what they are. */
export const LEGACY_WHATSAPP_TEMPLATES: { value: string; label: string }[] = [
  { value: 'booking_page_intro', label: 'Booking page intro' },
  { value: 'no_website_barbers', label: 'Free website intro' },
  { value: 'barber_poor_website', label: 'Updated website intro' },
  { value: 'booking_switch_barbers', label: 'Booking switch (no commission)' },
  { value: 'barber_fresha_booksy', label: 'Fresha/Booksy switch' },
  { value: 'free_website_intro', label: 'Free website intro (early)' },
];

/* ⚠️ FINDABLE TEMPLATES THAT ARE SENT BY THE SERVER AND MUST NOT BE HAND-SENDABLE. Each has real
   rows in whatsapp_messages and, before this list existed, printed on the dashboard as its raw key:
   hook_followup (9 sends), payment_recieved (2 — and that misspelling is the LIVE template name at
   Meta, do not "fix" it here), free_check_result (1). They are labels only, deliberately absent
   from WHATSAPP_TEMPLATES: payment_recieved fires from stripe-webhook on payment, free_check_result
   from the free-check flow, hook_followup from its own queue. An operator sending one by hand would
   be claiming something the system has not done. */
const SERVER_ONLY_TEMPLATE_LABELS: Record<string, string> = {
  hook_followup: 'Hook follow-up (chase the hook)',
  payment_recieved: 'Payment received',
  free_check_result: 'Free check result',
  /* ⚠️ ADDED 2026-09-14. It was in the server registry and in NO list here, so templateLabel()
     returned the raw key — which is the exact fault the other three entries exist to prevent, on a
     template that really does send. It is operator-triggered (the lead card's nudge button) rather
     than automatic, but it is still not a CAMPAIGN default: one send per lead, no override, and the
     server refuses it without a contact name. Labelled, deliberately not sendable from here. */
  questionnaire_followup: 'Questionnaire chase (one per lead)',
  /* 2026-10-07: sent from Quick Close / Paid Clients only (one click, Meta's live approval), never from a picker. */
  findable_signup_link: 'Sign-up link (after a close)',
  findable_onboarding: 'Onboarding form link (paid client)',
  welcome_pack_ready: 'Welcome pack link (paid client)',
  /* 2026-10-26: the admin dashboard's six (src/lib/dashboardTemplates.ts) — sent from the dashboard row only, never a picker. */
  questionnaire_domain_help: 'Domain help (dashboard)',
  questionnaire_payment_help: 'Payment help (dashboard)',
  needs_from_you: 'What we need from you (dashboard)',
  security_finding_reengage: 'Security finding re-engage (dashboard)',
  agency_access: 'Agency access (dashboard)',
  agreement_next_steps: 'Agreement and next steps (dashboard)',
  nudge_24h: '24-hour nudge (dashboard)',
  pick_up_conversation: 'Pick up the conversation (dashboard)',
};

/** Every template that can appear anywhere, for pickers that legitimately span both products. */
export const ALL_WHATSAPP_TEMPLATES: { value: string; label: string }[] = [
  ...WHATSAPP_TEMPLATES,
  ...LEGACY_WHATSAPP_TEMPLATES,
];

const LEGACY_TEMPLATE_VALUES = new Set(LEGACY_WHATSAPP_TEMPLATES.map((t) => t.value));

/** True for a template belonging to the old barber-sites product. */
export const isLegacyTemplate = (name: string): boolean => LEGACY_TEMPLATE_VALUES.has(name);

const TEMPLATE_LABELS: Record<string, string> = {
  ...Object.fromEntries(ALL_WHATSAPP_TEMPLATES.map((t) => [t.value, t.label])),
  ...SERVER_ONLY_TEMPLATE_LABELS,
};

/** A readable name for any template ever sent. Falls back to the raw key, which is the honest
 *  answer for a template nobody has registered here yet — never a blank and never "Unknown", both
 *  of which hide that a real message went out. */
export const templateLabel = (name: string): string => TEMPLATE_LABELS[name] ?? name;

// Contact method options (how the business was contacted)
export type ContactMethod = 'call' | 'sms' | 'whatsapp' | 'facebook_msg' | 'email';

export const CONTACT_METHOD_OPTIONS: { value: ContactMethod; label: string }[] = [
  { value: 'call', label: 'Call' },
  { value: 'sms', label: 'SMS' },
  { value: 'whatsapp', label: 'WhatsApp' },
  { value: 'facebook_msg', label: 'Messenger' },
  { value: 'email', label: 'Email' },
];

/** What a SALESPERSON may pick by hand: the two the server accepts for them (lead_set_contact_method). Any other value would be a silent no-op. */
export const REP_CONTACT_METHOD_OPTIONS = CONTACT_METHOD_OPTIONS.filter((o) => o.value === 'call' || o.value === 'whatsapp' || o.value === 'sms');

// Pipeline status options (where the lead is in the pipeline). Simplified to a
// single linear funnel: New → Initial Contact → Replied → Site Sent → Interested
// → Not Interested → Paid. The old Attempted/Contacted/Delivered all collapse to
// "Initial Contact"; "Closed" becomes "Paid" (payment_received).
export type PipelineStatus =
  | 'not_contacted'
  | 'queued'
  | 'initial_contact'
  | 'second_attempt'
  | 'replied'
  | 'site_sent'
  | 'report_sent'
  | 'already_visible'
  | 'interested'
  | 'not_interested'
  | 'no_whatsapp'
  | 'no_whatsapp_needs_sms'
  | 'whatsapp_failed'
  | 'payment_received'
  | 'price_given'
  | 'won_pending_onboarding'
  | 'in_delivery'
  | 'completed'
  | 'refunded'     // money returned — the one status that removes a lead from revenue (isPaidLead)
  | 'opted_out'    // render-only (system-written); not in the pickable options below
  | 'sms_queued'   // render-only: the SMS queue's Queued pill (smsStatus.smsPillOf) — never stored, never pickable
  | 'sms_failed'   // render-only: SMS Failed
  | 'no_sms';      // render-only: No SMS (a number that cannot receive texts)

export const PIPELINE_STATUS_OPTIONS: { value: PipelineStatus; label: string }[] = [
  { value: 'not_contacted', label: 'New' },
  { value: 'queued', label: 'Queued' },
  { value: 'initial_contact', label: 'Contacted' },
  { value: 'second_attempt', label: '2nd attempt' },
  { value: 'replied', label: 'Replied' },
  { value: 'site_sent', label: 'Site Sent' },
  { value: 'report_sent', label: 'Report Sent' },
  { value: 'price_given', label: 'Price Given' },
  { value: 'won_pending_onboarding', label: 'Won · awaiting onboarding' },
  { value: 'interested', label: 'Interested ⭐ (star only)' },
  { value: 'not_interested', label: 'Not Interested' },
  { value: 'payment_received', label: 'Paid' },
  { value: 'in_delivery', label: 'In Delivery' },
  { value: 'completed', label: 'Completed' },
  /* The Inbox's own pickable list. Present in BOTH lists on purpose: a status the operator can set
     on one screen but not the other is exactly the drift that makes two screens disagree. */
  { value: 'refunded', label: 'Refunded' },
];

/** Hover text for the "You replied" (awaiting_reply) status pill: what the operator last sent and
 *  when, read from the lead's whatsapp_template / whatsapp_sent_at (written by send-whatsapp-message
 *  when it sets the status). A free-form reply has no template, so the text is just "You replied ·
 *  <when>". One definition, imported by the table and the mobile card. */
export function awaitingReplyTooltip(template?: string | null, sentAtIso?: string | null): string {
  const parts = ['You replied'];
  const t = (template ?? '').trim();
  if (t) parts.push(t);
  if (sentAtIso) {
    const d = new Date(sentAtIso);
    if (!Number.isNaN(d.getTime())) {
      parts.push(d.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }));
    }
  }
  return parts.join(' · ');
}

// ── Status semantics shared by the dashboard (Outreach status = source of truth) ──
// A lead counts as "contacted / sent" once it has left "New" (any status except
// not_contacted). This deliberately includes Not Interested and Closed — i.e.
// "everyone I've actually contacted".
export function isSentStatus(status?: string | null): boolean {
  return !!status && status !== 'not_contacted';
}

// CUMULATIVE FUNNEL MILESTONES. Pipeline order:
//   New → Contacted → Replied → Site Sent → Interested → Not Interested → Paid.
// Leads progress strictly in order, so a milestone includes its status AND every
// later one. These power FUNNEL metrics (reply rate, journey steps) — NOT the
// discrete Pipeline-card buckets (each lead sits in exactly one bucket).

// Replied-or-beyond: replied through every later stage. Includes not_interested
// (they replied to say no — and were sent a site) and the Paid terminals.
const REPLIED_OR_BEYOND = ['replied', 'awaiting_reply', 'site_sent', 'report_sent', 'price_given', 'interested', 'not_interested', 'payment_received', 'in_delivery', 'completed'];
export function isRepliedStatus(status?: string | null): boolean {
  return !!status && REPLIED_OR_BEYOND.includes(status);
}

// Site-sent-or-beyond: a site was sent once a lead reaches site_sent or any later
// stage (interested / not_interested / paid all happen AFTER they've seen the site).
const SITE_SENT_OR_BEYOND = ['site_sent', 'interested', 'not_interested', 'payment_received', 'completed'];
export function isSiteSentStatus(status?: string | null): boolean {
  return !!status && SITE_SENT_OR_BEYOND.includes(status);
}

/* ⛔ WHICH STATUSES MAY BE CRAWLED, AND WHY THE DEFAULT IS THESE TWO.
   The crawl itself contacts nobody — but it MANUFACTURES THE ABILITY TO CONTACT, and that is what
   makes it worth a filter. Before cross-channel suppression existed, running it over everything
   would have handed an email address to 79 people who had already said no.
     no_whatsapp_needs_sms  WhatsApp could not reach them, so email is the only channel left
     contacted              an opener went out and they never replied — a fair second attempt
   ⚠️ THE SUPPRESSION LIST IS THE REAL GUARD, NOT THIS. _shared/suppression.ts is checked at SEND
   time by every sender, so a suppressed lead cannot be messaged even if it is crawled. This filter
   is a convenience — it stops you paying attention to rows you were never going to mail — and it
   must never be mistaken for the safety net, or someone will widen it and assume they are still
   protected. */
/* ⛔ 'contacted' WAS NOT A STATUS AND MATCHED NOTHING. It was here because Paul described the
   population as "contacted — I sent an opener and they never replied" and I used his words as a
   literal value without checking one existed. The filter silently targeted 289 leads instead of
   ~446: no error, a real count on the button, and 157 leads left out of email entirely.
   The four below are the real values that mean "WhatsApp is not the channel for this lead":
     no_whatsapp_needs_sms  not a mobile — cannot take WhatsApp OR SMS (509)
     no_whatsapp            a real mobile with no WhatsApp account — SMS still works (53)
     initial_contact        opener sent, no reply (166)
     report_sent            report sent, no reply (93)
   ⚠️ Typed as LeadStatus[], not string[] — that plus the suite is what makes a value that does not
   exist fail at build rather than quietly narrowing a campaign. */
export const CRAWLABLE_STATUSES_DEFAULT: LeadStatus[] =
  ['no_whatsapp_needs_sms', 'no_whatsapp', 'initial_contact', 'report_sent'];

/** Statuses that have said no. Offered in the picker only so it is VISIBLE that they are excluded —
 *  selecting one still cannot cause an email, because the send path checks suppression. */
export const CRAWL_STATUS_OPTIONS: LeadStatus[] = [
  'no_whatsapp_needs_sms', 'no_whatsapp', 'initial_contact', 'report_sent',
  'not_contacted', 'queued', 'replied', 'interested',
];

/**
 * The label the rest of the CRM shows for a status.
 *
 * ⛔ ONE MAP, NOT A SECOND COPY. OUTREACH_STATUS_OPTIONS above is what the status filter and the row
 * dropdowns render, so anything that shows a status to a human reads it from there. The email-crawl
 * picker was printing the RAW VALUE instead — so `not_contacted` appeared as "not_contacted" in one
 * control and "New" in every other, and the two read as different statuses. They are not: the value
 * is `not_contacted` and its label has always been "New".
 *
 * ⚠️ THE FALLBACK IS THE RAW VALUE, DELIBERATELY, AND IT IS ALSO A TELL. Every current member of
 * CRAWL_STATUS_OPTIONS is mapped, so it should never fire — if a snake_case label ever appears in
 * that picker again, the status is missing from OUTREACH_STATUS_OPTIONS and belongs there rather than
 * being special-cased here. Returning the value beats returning "Unknown", which would hide which
 * status it was.
 */
export function leadStatusLabel(status: LeadStatus): string {
  return OUTREACH_STATUS_OPTIONS.find((o) => o.value === status)?.label ?? status;
}
