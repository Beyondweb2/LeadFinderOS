import { invokeCreateAudit } from '@/lib/createAuditCall';
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ComponentProps } from 'react';
import { InboxChannelSwitch, useInboxChannel } from '@/components/InboxChannelSwitch';
import { smsTemplateAvailability, type InboxChannel } from '@/lib/inboxChannel';
import { markSmsRead, smsKeys, useSmsUnread } from '@/hooks/useSms';
import { isTextableMobile, smsPillOf } from '@/lib/smsStatus';
import { useCountrySettings } from '@/hooks/useCountrySettings';
import { marketsOn } from '@/lib/outreachMarkets';
import { isColdSmsTemplate } from '@/lib/smsMessages';
import { checkSmsQueue, runSmsQueue, type SmsQueueRpc } from '@/lib/smsQueueBatch';
import { CHANNEL_COST_GBP, costWords } from '@/lib/channelCosts';
import { InboxSettings } from '@/components/InboxSettings';
import { hookAuditRequestBody } from '@/lib/hookAuditRequest';
import { auditButtonCopy, auditStartedDescription, pitchMayFollowAudit } from '@/lib/auditPitchRule';
import { getDraft, setDraft, type DraftMap } from '@/lib/inboxDrafts';
import { planBulkSend, groupSkips, applyBulkChecks, bulkSummaryText, type BulkCandidate, type BulkCheck } from '@/lib/inboxBulkSend';
import { bulkFreePaidLine, FREE_SEND_LABEL, PAID_SEND_LABEL, PAID_TEMPLATE_COST_WORDS } from '@/lib/freeWindowLabels';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useInbox, windowFor, normalizeWaNumber, type WaConversation, type LeadLite, type WaMessage } from '@/hooks/useInbox';
import { videoSentAtInThread, videoThreadRefusal } from '@/lib/videoHowItWorks';
import { useVideoTemplateStatus } from '@/hooks/useVideoTemplateStatus';
import { VideoSentTag } from '@/components/VideoSentTag';
import { getTemplateSendability, WA_TEMPLATE_REQS, canonicalTemplate, templateGroupLabel } from '@/lib/whatsappTemplates';
import { GONE_COLD_APPROVED, GONE_COLD_STOP_STATUSES, GONE_COLD_TEMPLATE, goneColdRefusal } from '@/lib/goneCold';
import { useToast } from '@/hooks/use-toast';
import { unresolvedTokens } from '@/lib/leadUtils';
import { useSubscription } from '@/hooks/useSubscription';
import { usePersistedState } from '@/hooks/usePersistedState';
import { supabase } from '@/integrations/supabase/client';
import { invokeFailure, plainRefusal } from '@/lib/functionError';
import { REPORT_PUBLIC_ORIGIN } from '@/lib/findableOffer';
import { isAggregatorUrl } from '@/lib/aggregators';
import { shortReportUrl } from '@/lib/reportSlug';
import { reportLinkFor, useCampaignReportStyle } from '@/hooks/useReportStyle';
import { useCampaigns } from '@/hooks/useCampaigns';
import { OPT_OUT_GOODBYE, savedRepliesFor } from '@/lib/researchTemplates';
import { assessOnboardingLink } from '@/components/OnboardingLinkCard';
import { LeadDetailFromInbox } from '@/components/LeadDetailFromInbox';
import { CrawlCheckButton } from '@/components/CrawlCheckButton';
import { SiteScorePill, LeadSiteScore } from '@/components/SiteScoreBadge';
import type { StoredSiteScore } from '@/lib/siteScore';
import { onboardingUrl, onboardingUrlLabel } from '@/config/findableSite';
import type { SupabaseClient } from '@supabase/supabase-js';
import { firstNameFrom, hookFollowupBody, contactFollowupBody } from '@/lib/questionnaireFollowup';
import { readableTemplateBody } from '@/lib/templateBodies';
import { parseTemplateSnapshot, type WhatsAppTemplateSnapshot } from '@/lib/whatsappTemplateSnapshot';
import { dashboardTemplatePreview, dashboardTranscriptView } from '@/lib/dashboardTemplates';
import { DashboardTemplateBubble } from '@/components/DashboardTemplateBubble';
import { WhatsAppTemplateMessage } from '@/components/WhatsAppTemplateMessage';
import { Button } from '@/components/ui/button';
import { InboxComposer } from '@/components/InboxComposer';
import { VoiceNoteRecorder } from '@/components/VoiceNoteRecorder';
import { AttachmentPicker, type AttachmentPickerHandle } from '@/components/AttachmentPicker';
import { MessageMedia, isPlayableVoice, showsAttachment } from '@/components/WhatsAppMedia';
import { VoiceNoteScriptButton } from '@/components/VoiceNoteScriptButton';
import { voiceSendErrorMessage } from '@/lib/voiceNote';
import type { VoiceClip } from '@/lib/voiceRecorderState';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { DialogHero, EmptyState, ErrorState, IconTile, LoadState, SubSection } from '@/components/operator/ui';
import { Card } from '@/components/ui/card';
import { CampaignPicker } from '@/components/CampaignPicker';
import { useSharedCampaign } from '@/hooks/useSharedCampaign';
import { PipelineStatusSelect } from '@/components/PipelineStatusSelect';
import { updateLeadStatus } from '@/lib/leadStatus';
import { PIPELINE_STATUS_OPTIONS, WHATSAPP_TEMPLATES, type PipelineStatus } from '@/types/outreach';
import { TemplateEye } from '@/components/TemplateWordingPreview';
import { templatePreviewText } from '@/lib/templatePreview';
import { TRACKING_CODE_SHOWN } from '@/lib/initialWithLink';
import { smsPreview } from '@/lib/smsPreview';
import { INBOX_DASHBOARD_GROUP_LABEL, INBOX_DASHBOARD_TEMPLATES, inboxDashboardSendability, isDashboardTemplate, needsTypedItem } from '@/lib/inboxDashboardTemplates';
import { cleanNeededItem, DASHBOARD_TEMPLATES, dashboardGreeting, NEEDED_ITEM_MAX } from '@/lib/dashboardTemplates';
import { prospectOnlyLead, prospectOnlyNumber } from '@/lib/prospectOnly';
import { useLeadSalesState } from '@/hooks/useLeadSalesState';
import { useLeadSiteRisk } from '@/hooks/useLeadCrawls';
import { securityFindingSentence } from '@/lib/secureSites';
import { salesStateOf, pillStatusOf } from '@/lib/leadState';
import { statusPillFor, type StatusPillKey, type StatusPillTone } from '@/lib/inboxStatusPill';
import { pipelineStatusLabel } from '@/components/PipelineStatusBadge';
import { useAllLoggedContacts } from '@/hooks/useLastLoggedContacts';
import { shownStatusMatches } from '@/lib/statusFilter';
import { NextActionEditor } from '@/components/NextActionEditor';
import { SocialLinks } from '@/components/SocialLinks';
import { RequestTemplateButton } from '@/components/RequestTemplateButton';
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { CLIENT_PAYMENT_PLANS, planFullName, planShortLine, type PaymentPlan } from '@/lib/paymentPlans';
import { cn } from '@/lib/utils';
import { WarmReplyAssistant } from '@/components/WarmReplyAssistant';
import { ClientInfoNeededHelper } from '@/components/ClientInfoNeededHelper';
import { NEED_PARAM, parseNeedParam } from '@/lib/clientMissingInfo';
import { warmStage } from '@/lib/warmStage';
import { LeadOwnerControl } from '@/components/LeadOwnerControl';
import { useSalesActions, useTeamDirectory } from '@/hooks/useSalesCrm';
import { COUNTRY_ALL, INBOX_COUNTRY_OPTIONS, VIEW_ME, VIEW_UNASSIGNED, countryInView, inboxIsReadOnly, ownerInView, type InboxCountryFilter } from '@/lib/inboxView';
import { useLeadPermissions } from '@/hooks/useLeadPermissions';
import { maySetStatus } from '@/lib/access';
import { leadRpc, salesPatchLead } from '@/lib/leadRpc';
import { refusalText } from '@/lib/salesCrm';
import { HookVisibilityCard } from '@/components/HookVisibilityCard';
import { hookVisibilityQueryKey, useHookVisibility } from '@/hooks/useHookVisibility';
import { OUTREACH_HOOK_QUESTIONS } from '@/lib/auditQuestionCounts';
import { auditListQueryKey } from '@/types/auditBook';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getQueueStatus, QUEUE_STATUS_KEY, QUEUE_PAUSED_LINE } from '@/lib/queueStatus';
import { useQueueState } from '@/hooks/useQueueState';
import { useMarkWhatsAppRead, useWhatsAppReads } from '@/hooks/useWhatsAppUnread';
import { conversationState, messageErrorParts, INBOX_QUICK_FILTERS, londonToday, passesQuickFilter, formatWaiting, type ConversationState, type InboxQuickFilter } from '@/lib/conversationState';
import { SendErrorNote } from '@/components/SendErrorNote';
import { AiDraftBubble, AiDraftButton, AiDraftPanel } from '@/components/AiDraftPanel';
import { StatusPill, ScoreLine, VisibleTag } from '@/components/InboxAttention';
import { attentionFor, attentionsFor, INBOUND_LABEL_TITLES, type AttentionKind } from '@/lib/inboxAttention';
import type { LeadAuditScore } from '@/lib/auditScore';
import type { ScheduledSendRow } from '@/lib/inboxSendWindow';
import { useAiReplyDrafts } from '@/hooks/useAiReplyDrafts';
import { needsApproving, needsYou, rowSendable, type AiReplyRow } from '@/lib/aiReplyDraft';
import { isHookDraft, signHook } from '@/lib/hookSignature';
import { useMyMessageName, useMyMessageNameStatus } from '@/hooks/useMyMessageName';
import { OPEN_MESSAGE_NAME_EVENT } from '@/components/MessageNameDialog';
import { useInboxScheduled, INBOX_SCHEDULED_KEY } from '@/hooks/useInboxScheduled';
import { ReplyHoursDialog, ReplyWindowChip, ScheduledSendBubble } from '@/components/InboxSendWindow';
import { hhmm, queuedLabel, replyWindowFor, sendVerb, windowStatusLine } from '@/lib/inboxSendWindow';
import { auLeadTz } from '@/lib/auLeadZone';
import { inboundLabel } from '@/lib/replyMove';
import { SENT_BY_AI_LABEL, TYPING_MARK_EVERY_MS } from '@/lib/aiAutoSend';
import { sameRowProps } from '@/lib/inboxRowMemo';
import { invokeEdge, edgeErrorMessage, EdgeFunctionError } from '@/lib/edgeInvoke';
import { BULK_UNDO_MS, batchWorkCount, draftOutcomeSummary, planBatch, runBatch, type BatchRow, type DraftCandidate } from '@/lib/bulkDraftSend';
import { DraftBatchPanel } from '@/components/InboxDraftBatch';
import { DEFAULT_INBOX_SORT, compareLastProspectMessage, type InboxSort } from '@/lib/inboxSort';
import { NEXT_ACTION_KIND_OPTIONS, NEXT_ACTION_WHEN_OPTIONS, nextActionSortKey, passesNextActionFilter, type NextActionKind, type NextActionWhen } from '@/lib/nextActionView';
import { Eye, Loader2, Send, MessageSquareText, MessageSquare, MessageSquarePlus, Clock, AlertTriangle, Plus, ShieldAlert, MapPin, Globe, Mail, MessageCircle, Trash2, ListChecks, Sparkles, FileText, Copy, Check, Link2, Star, MoreHorizontal, ArrowLeft, PauseCircle, XCircle, Timer } from 'lucide-react';
import { isPaidLead } from '@/lib/leadPayment';
import { REPORT_LINK_TEMPLATES } from '@/lib/templateAttribution';
import { notifyLeadChanged } from '@/lib/leadSync';
import { markLeadInterested, setLeadPipelineStatus } from '@/lib/leadQuickActions';
import { recordOnboardingLinkEvent } from '@/hooks/useOnboardingLink';
import { ONBOARDING_LINK_RE, previewUrl } from '@/lib/onboardingLinkStatus';
import { isRealSend } from '@/lib/realSend';
import {
  DEFAULT_FIRST_REPLY_MODE,
  DEFAULT_FIRST_REPLY_TEMPLATE,
  FIRST_REPLY_MODES,
  FIRST_REPLY_MODE_HINTS,
  FIRST_REPLY_MODE_LABELS,
  FIRST_REPLY_MODE_QUESTION,
  type FirstReplyMode,
} from '@/lib/firstReplyMode';
import { effectiveFirstReplyMode } from '@/lib/firstReplyAutomation';

// Shared style for the compact thread-header quick-action icon buttons/links.
const HEADER_ICON_BTN = 'inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-40';

/* hook_followup eligibility: a lead who got the audit_reply REPORT and went quiet for this long.
   Paul's rule 2026-08-22 — it follows the REPORT (audit_reply), never the "is this the right
   number" opener (initial_contact). The window is measured from the report's send time, and any
   inbound AFTER the report means they did not go quiet. Paul tunes the days here. */
const HOOK_FOLLOWUP_MIN_DAYS = 3;
const HOOK_FOLLOWUP_MIN_MS = HOOK_FOLLOWUP_MIN_DAYS * 24 * 60 * 60 * 1000;
const HOOK_DUE_FILTER = '__hook_due__';
/* contact_followup — the EARLIER-stage nudge: got initial_contact, NEVER replied, NO report yet.
   Distinct from hook (post-report) by the presence of a report — the two can never overlap. */
const CONTACT_FOLLOWUP_MIN_DAYS = 2;
const CONTACT_FOLLOWUP_MIN_MS = CONTACT_FOLLOWUP_MIN_DAYS * 24 * 60 * 60 * 1000;
const CONTACT_DUE_FILTER = '__contact_due__';
/* Rough effective daily throughput of the shared WhatsApp queue at the 120/day cap (measured ~84;
   rounded DOWN because the hook lane shares the budget with openers + replies). Used only to
   estimate "about N days to clear" at queue time — never a gate. */
const HOOK_SENDS_PER_DAY_EST = 80;
const estHookDays = (n: number): number => Math.max(1, Math.ceil(n / HOOK_SENDS_PER_DAY_EST));
// Same conversation key the hook uses everywhere: `${user_id ?? 'unassigned'}::${phone}`.
const convKeyFor = (userId: string | null, phone: string) => `${userId ?? 'unassigned'}::${phone}`;

function relTime(iso: string): string {
  const s = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return 'now';
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 604800) return `${Math.floor(s / 86400)}d`;
  return new Date(iso).toLocaleDateString();
}

// Fallback label for legacy template rows sent before the body was stored (body null).
/* ⚠️ READS TEMPLATE_DISPLAY (defined below), NOT the sendable list. It used to look the name up in
   the SENDABLE list (WHATSAPP_TEMPLATES; then a second copy of it, since deleted) — so when the
   five retired barber
   templates left that list on 2026-09-09, every historic barber message in a thread would have
   rendered its raw slug. Naming what a PAST message was and choosing what to send NEXT are
   different questions, and TEMPLATE_DISPLAY is already the answer to the first one for every
   template this product has ever had. */
function templateLabel(name: string | null): string {
  if (!name) return '';
  return `📄 ${friendlyTemplate(name)}`;
}

/** The composer was filled from this saved template inside the 24-hour window: its send goes as free text recorded as the template. */
/** withVideo: a video template's in-window version — the words go as the caption under the same video (a normal video message). */
interface FreeTextMarker { key: string; template: string; templateVars?: Record<string, string>; withVideo?: boolean }

/** The picker's own name for a template (sendable list, then the dashboard group). */
function pickerLabel(name: string): string {
  return WHATSAPP_TEMPLATES.find((t) => t.value === name)?.label ?? INBOX_DASHBOARD_TEMPLATES.find((t) => t.value === name)?.label ?? name;
}

/* ⛔ TWO TEMPLATES PUT A REPORT IN FRONT OF A PROSPECT NOW. `audit_reply` was the only one for
   months, so three places compared against that single string; `free_check_result` (the free-check
   lane) carries the same report link and matched none of them, so the Inbox believed no report had
   ever been sent to a free-check prospect - it drives the "report sent" badge and the
   report-vs-reply ordering. A Set, because the next template carrying a report must join one list
   rather than three string comparisons. */
/* The report-link set is shared with useCampaignStats and the engagement pills — one source in
   templateAttribution.ts (imported as REPORT_TEMPLATES to keep this file's call sites unchanged). */
const REPORT_TEMPLATES = REPORT_LINK_TEMPLATES;

/* At-a-glance pills beside the status pill in the thread header:
   · AUDIT (they opened their report link) and SITE (they clicked through to findable.live) — each
     shows ONLY when it happened; the hover gives the date. Same source the campaign card attributes
     by (ai_audits.first_opened_at gated to after the send; lead_page_hits).
   · The old "GEMINI X/Y" pill is gone (2026-10-22): it counted every run of any audit by the stored verdict and disagreed
     with the card. The ONE score line beside it (ScoreLine, src/lib/auditScore.ts) shows Gemini with the card's numbers. */
function EngagementPills({ reportOpenedAt, siteVisitedAt }: { reportOpenedAt: string | null; siteVisitedAt: string | null }) {
  if (!reportOpenedAt && !siteVisitedAt) return null;
  const when = (iso: string) => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  };
  const pill = 'inline-flex items-center rounded px-1 py-0 text-[9px] font-semibold uppercase tracking-wide leading-tight';
  return (
    <>
      {reportOpenedAt && (
        <span className={pill + ' bg-sky-500/20 text-sky-400'} title={'Opened their report · ' + when(reportOpenedAt)}>Audit</span>
      )}
      {siteVisitedAt && (
        <span className={pill + ' bg-emerald-500/20 text-emerald-400'} title={'Visited findable.live · ' + when(siteVisitedAt)}>Site</span>
      )}
    </>
  );
}

/* The engine chips are now the ONE score line (src/components/InboxAttention.tsx ScoreLine; src/lib/auditScore.ts), which also
   carries the Visible tag (src/lib/visibleFlag.ts: no pitch, no Needs you, follow-ups cancelled; a flag, not a stage). */

// Clean display names for templates (incl. the legacy pre-rename name). Unknown → "Template".
const TEMPLATE_DISPLAY: Record<string, string> = {
  booking_page_intro: 'Booking page intro',
  no_website_barbers: 'Free website intro',
  free_website_intro: 'Free website intro', // legacy name (pre-rename)
  barber_poor_website: 'Updated website intro',
  booking_switch_barbers: 'Booking switch (no commission)',
  barber_fresha_booksy: 'Fresha/Booksy switch',
  audit_reply: 'Audit reply (report)', // was falling through to a bare "Template" in the thread
  free_check_result: 'Free check result (report)', // same reason: it showed as a bare "Template"
  video_template: 'Audit result hook (outreach)',
  competitor_hook: 'Competitor hook (names 3 rivals)',
  audit_reply_warm: 'Audit reply — warm (after the opener)',
  /* ⚠️ TWO SENDABLE TEMPLATES HAD NO ROW HERE AND RENDERED AS THE BARE WORD "Template" IN A THREAD
     — audit_followup and explain_offer, both sendable since 2026-09-15. Found 2026-09-16 while adding
     explain_offer_v2. Naming a PAST message is this map's job, so every sendable template needs a
     row; the picker's label (WHATSAPP_TEMPLATES) answers the other question and is not read here. */
  audit_followup: 'Audit follow-up ("I asked chatgpt" note)',
  /* ⚠️ DELIBERATELY ABSENT FROM REPORT_TEMPLATES ABOVE, unlike every other audit-class template:
     audit_followup_call carries NO report link, so counting it as a report sent would put the
     "report sent" badge on a thread that has never been sent one. */
  audit_followup_call: 'Audit follow-up + call ("I asked AI" note, no link)',
  /* audit_followup_fault — IS in REPORT_TEMPLATES (it carries the report link in {{7}}), unlike the
     call version above. Names a specific site fault plus the report. */
  audit_followup_fault: 'Audit follow-up + fault (names a site fault + report)',
  /* ai_site_findings_v2 — rivals + what AI is seeing on their site in {{6}}; NO report link, so it is
     NOT in REPORT_TEMPLATES (like audit_followup_call). UNCONDITIONAL, like every entry here. */
  ai_site_findings_v2: 'AI site findings (rivals + what AI sees, no link)',
  ai_visibility_report_offer: 'AI visibility report offer (competitors, score + report)',
  explain_offer: 'Explain the offer (full pitch + sign-up link)',
  explain_offer_v2: 'Explain the offer v2 (adds the 941-audit proof)',
  /* ⚠️ UNCONDITIONAL, unlike its entry in the picker. This map names a message that has ALREADY been
     sent, so it must carry every template that could ever appear in a thread — gating it on the
     approval switch would make a real past message render as the bare word "Template" the moment
     the switch was turned back off. Picker = the future; this = the past. */
  initial_opener_v2: 'Initial contact v2 (newer opener)',
  initial_contact_short: 'Initial contact short ("Hey, is this …?")',
  initial_with_link: 'Initial with link (leadfinderos.com tracking link)',
  initial_question: 'Initial question ("Do you build websites…?")',
  webdev_report: 'Web dev report ("I ran one on …")',
  webdev_hook: 'Web dev hook (app pitch, no link)',
  webdev_example: 'Web dev example (app pitch + sample report)',
  polite_hook: 'Polite hook ("Ah nice, … built it myself")',
  polite_hook2: 'Polite hook 2 ("Ah nice, I’m actually a web dev myself")',
  polite_hook3: 'Polite hook 3 ("Ah nice, this might actually be useful to you then..", tracked link)',
  gone_cold: 'Gone cold ("Hey, did you get my last message?")',
  video_how_it_works: 'How it works video (50 seconds)',
  webdev_which_town: 'Web dev: which town? ("Great.. I’m Paul…")',
  webdev_town_ready: 'Web dev: town ready ("free 7 days")',
  ai_check_question: 'AI check ("I checked who ChatGPT/Gemini suggests…")',
  ai_answer_named: 'AI answer, with names',
  ai_answer_not_named: 'AI answer, no names',
  onboarding_followup: 'Onboarding follow-up',
  book_call: 'Arrange a call',
  re_engage_49: 'Re-engage (gone quiet)',
};
function friendlyTemplate(name: string | null | undefined): string {
  /* Canonicalised so a pre-rename row still gets its real label instead of the word 'Template'. */
  return (name && TEMPLATE_DISPLAY[canonicalTemplate(name)]) || 'Template';
}

/** Conversation-list preview only: never surface a raw template name. A row whose stored body is
 *  a bracketed slug ("[initial_contact]") or bare snake_case — the campaign/opener rows written by
 *  the whatsapp_sends DB trigger — is rendered as its approved readable copy, filled with the
 *  conversation's business name. Only if there is no readable copy do we fall back to a label. */
function listPreview(m: { body: string | null; template_name: string | null; created_at?: string | null }, businessName?: string | null): string {
  /* ⛔ created_at IS NOT OPTIONAL DECORATION. The greeting name is shortened at send time, so a row
     sent BEFORE that rule existed must still render with the full name the prospect actually read.
     Omitting it here would keep every preview long; passing the wrong one would falsify a
     transcript. See src/lib/displayName.ts. */
  const readable = readableTemplateBody(m.body, m.template_name, { businessName, sentAt: m.created_at });
  if (readable) return readable;
  return `📄 ${friendlyTemplate(m.template_name ?? ((m.body ?? '').trim() || null))}`;
}

/** Message text with any Findable sign-up link made clickable AS A PREVIEW (preview=1), so the
 *  operator opening it from a thread is never counted as the prospect's open. Other text is untouched. */
function PreviewLinkedText({ text }: { text: string }) {
  const parts: (string | { url: string })[] = [];
  let last = 0;
  for (const m of text.matchAll(ONBOARDING_LINK_RE)) {
    const url = m[0].replace(/[).,!?]+$/, '');
    parts.push(text.slice(last, m.index));
    parts.push({ url });
    last = (m.index ?? 0) + url.length;
  }
  if (parts.length === 0) return <>{text}</>;
  parts.push(text.slice(last));
  return <>{parts.map((p, i) => typeof p === 'string' ? p : <a key={i} href={previewUrl(p.url)} target="_blank" rel="noopener noreferrer" className="underline" title="Opens as a preview. Your visit is not counted as their open.">{p.url}</a>)}</>;
}

/** The list orders: the menu shows `label`, the trigger shows `short` so it fits the filter row. */
const LIST_SORT_OPTIONS = [
  { value: 'recent_reply', label: 'Last prospect message', short: 'Last prospect message' },
  { value: 'recent', label: 'Newest message', short: 'Newest message' },
  { value: 'next_action', label: 'Next action: most overdue first', short: 'Most overdue' },
] as const;

/* ⚡ ONE CONVERSATION ROW, DRAWN ONLY WHEN ITS OWN DATA CHANGES (2026-10-16, measured). Every row used to be inline JSX in the
   list, so ANY Inbox render — opening a conversation, marking it read, a query landing — redrew all 150 rows, each with a
   status dropdown and its chips: 0.5–1.8 s of browser work per click with the live book (6,245 messages, 2,700 threads),
   before any network. The row is the same markup; memo + sameRowProps skip it unless one of its own inputs changed.
   ⛔ Every input is a prop. Callbacks arrive stable (openConversation / setStatusFromRow read the latest handler through a
   ref); `st` is compared by content (src/lib/inboxRowMemo.ts), because stateByKey rebuilds every row's object whenever
   one read time moves; clockTick is passed so "5m ago" and the AI chip still move once a minute exactly as before. */
interface ConversationRowProps {
  c: WaConversation;
  channel: InboxChannel;
  isActive: boolean;
  outsideFilters: boolean;
  st: ConversationState | undefined;
  /* The ONE attention pill (src/lib/inboxAttention.ts), passed as words so the row memo compares by value. */
  statusKey: StatusPillKey;
  statusLabel: string;
  statusTone: StatusPillTone;
  statusTitle: string;
  /* The stored stage as the pill reads it: a plain stage takes its solid colour from it. */
  statusStage: string | null;
  /* "Only confirmed" / "Auto-reply", now the preview's hover (the separate chip is gone, 2026-10-22). */
  inboundTitle: string | null;
  auditScore: LeadAuditScore | null;
  /* The team-only site score pill (siteScore.ts) — the stored columns, same object identity until the crawl list re-reads. */
  siteScore: StoredSiteScore | null;
  siteWebsite: string | null;
  hookDueMode: boolean;
  hookChecked: boolean;
  bulkMode: boolean;
  bulkChecked: boolean;
  saving: boolean;
  listStageOf: (leadId: string | null) => ComponentProps<typeof PipelineStatusSelect>['stage'];
  onOpen: (key: string) => void;
  toggleHookSelect: (leadId: string) => void;
  toggleBulkSelect: (key: string) => void;
  handleSetStatus: (c: WaConversation, status: PipelineStatus) => Promise<boolean>;
  clockTick: number;
}

/* ⛔ THE LIST ROW (2026-10-22, Paul): (1) the name and the time, (2) the message preview, (3) ONE attention pill beside the
   lead's solid STATUS PILL (the same editable pill as Outreach — Paul: "the status pill must remain"), (4) one compact score line.
   The AI chip, the state chip, "Only confirmed" / "Auto-reply", the Needs you reason line, the engagement pills
   and the next-action pill are off the row (the pill's hover carries what still matters; the header keeps the rest). */
const ConversationRow = memo(function ConversationRow({
  c, isActive, outsideFilters, st, statusKey, statusLabel, statusTone, statusTitle, statusStage, inboundTitle, auditScore, siteScore, siteWebsite,
  hookDueMode, hookChecked, bulkMode, bulkChecked, saving, listStageOf, onOpen, toggleHookSelect, toggleBulkSelect, handleSetStatus,
}: ConversationRowProps) {
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onOpen(c.key)}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(c.key); } }}
      data-unread={st?.unread ? 'true' : undefined}
      className={cn('relative flex w-full cursor-pointer flex-col gap-0.5 rounded-md px-2.5 py-2.5 text-left transition-colors md:py-2',
        isActive ? 'bg-muted' : 'hover:bg-muted/50',
        st?.unread && !isActive && 'bg-blue-500/[0.06]')}>
      {st?.unread && <span className="absolute left-0.5 top-3.5 h-2 w-2 rounded-full bg-blue-500" aria-label="Unread" />}
      {outsideFilters && <span className="text-[10px] font-medium text-primary">Opened · outside your current filters</span>}
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 truncate text-sm font-medium">
          {hookDueMode && c.leadId && (
            <Checkbox
              checked={hookChecked}
              onCheckedChange={() => toggleHookSelect(c.leadId!)}
              onClick={(e) => e.stopPropagation()}
              aria-label={`Select ${c.label} for hook follow-up`}
              className="mr-0.5 shrink-0"
            />
          )}
          {bulkMode && !hookDueMode && (
            <Checkbox
              checked={bulkChecked}
              onCheckedChange={() => toggleBulkSelect(c.key)}
              onClick={(e) => e.stopPropagation()}
              aria-label={`Select ${c.label} for a bulk send`}
              className="mr-0.5 shrink-0"
            />
          )}
          {c.unassigned && <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-amber-500" />}
          <span className={cn('truncate', st?.unread && 'font-bold')}>{c.unassigned ? `Unassigned · +${c.phone}` : c.label}</span>
          {!c.unassigned && c.isPotentialWork && <Star className="h-3.5 w-3.5 shrink-0 fill-amber-400 text-amber-500"><title>Interested</title></Star>}
        </span>
        {c.lastMessage && <span className={cn('shrink-0 text-[10px]', st?.unread ? 'font-semibold text-blue-600 dark:text-blue-400' : 'text-muted-foreground')}>{relTime(c.lastMessageAt)}</span>}
      </div>
      {c.lastMessage && (
        <span className="truncate text-xs text-muted-foreground" title={inboundTitle ?? undefined} data-inbound-label={inboundTitle ? 'true' : undefined}>
          {c.lastMessage.direction === 'outbound' ? 'You: ' : ''}
          {listPreview(c.lastMessage, c.label)}
        </span>
      )}
      {(statusKey !== 'stage' || c.leadId) && (
        <div className="mt-0.5 flex min-w-0 items-center gap-1.5">
          {/* ⛔ ONE STATUS PILL (2026-10-31, src/lib/inboxStatusPill.ts): the words are derived, the control is still the stage menu. */}
          {c.leadId ? (saving
            ? <Loader2 className="h-3 w-3 shrink-0 animate-spin text-muted-foreground" />
            : <PipelineStatusSelect value={c.leadStatus} stage={listStageOf(c.leadId)} onValueChange={(status) => handleSetStatus(c, status)}
                display={<StatusPill pillKey={statusKey} label={statusLabel} tone={statusTone} title={statusTitle} stage={statusStage} compact />} />)
            : <StatusPill pillKey={statusKey} label={statusLabel} tone={statusTone} title={statusTitle} stage={statusStage} compact />}
          {/* "Room to improve the website" at the right of the status line (Paul, 2026-10-31: the list card keeps it HERE, once). */}
          {c.leadId && (
            <span className="ml-auto shrink-0" data-testid="site-score-status-line">
              <SiteScorePill score={siteScore} website={siteWebsite} leadId={c.leadId} />
            </span>
          )}
        </div>
      )}
      {/* The AI Visibility line, on its own row. */}
      {c.leadId && (
        <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5" data-testid="ai-visibility-line">
          <ScoreLine score={auditScore} visible={c.visible} />
        </div>
      )}
    </div>
  );
}, sameRowProps);

/* ══ THE ONE INBOX (2026-10-09, Paul: the SMS inbox must be the SAME inbox as WhatsApp) ═══════════════════════════════════════
   ConversationInbox renders BOTH channels. `channel` picks the message source and the send path (useInbox(channel)) and nothing else;
   every control, filter, chip, panel and handler below is shared, so whatever is added to the WhatsApp Inbox appears on the SMS tab by
   construction. The only places the two differ are the `sms` conditionals, and every one of them is listed — with its reason — in
   SMS_ONLY_DIFFERENCES (src/lib/inboxChannel.ts); scripts/inbox-channel-parity.test.ts fails on an unlisted one. */
const ConversationInbox = ({ channel }: { channel: InboxChannel }) => {
  const sms = channel === 'sms';
  /* AI handles replies (2026-10-11) is WhatsApp only: the SMS tab reads no drafts and shows no switch (ai-replies difference). */
  const aiOn = !sms;
  const ai = useAiReplyDrafts(aiOn);
  /* ⛔ THE INBOX SEND WINDOW (2026-10-21, src/lib/inboxSendWindow.ts): messages queued outside the lead's send hours, the one reply-hours
     setting, and Needs you for a held one ("they replied since" / "24h window expired"). The SERVER decides every queue and send. */
  const sched = useInboxScheduled(channel);
  const { settings: replyCountrySettings } = useCountrySettings();
  const needsYouFor = (phone: string) => needsYou(ai.forPhone(phone)) || sched.heldForPhone(phone);
  /* Remembered per channel (storage-keys difference): a text filter, search or half-typed draft must never appear on a WhatsApp thread. */
  const pk = (k: string) => (sms ? `sms-${k}` : k);
  const { user, conversations, messages, messagesForKey, leads, auditByLeadId, auditRunningLeadIds, hasSiteFaultLeadIds, hasSiteFindingsLeadIds, crawlByLeadId, isLoading, isError, send, sendVoice, sendMedia, preview, refetch, loadLead, patchLeadStatus, patchLeadPotentialWork } = useInbox(channel);
  const { toast } = useToast();
  // Only for invalidating the AiAudit page's audit-book cache when startAudit fires one from
  // here — Inbox itself is not on React Query (see useInbox.ts).
  const queryClient = useQueryClient();
  const { isAdmin } = useSubscription();
  /* ⛔ ONE INBOX, BOTH ROLES (2026-09-27). A salesperson's conversations are their own leads'
     (useInbox reads the safe sales_leads view; messages and media are scoped by RLS/storage policy),
     and every send is re-checked by the send functions. `perms` withholds only queue/automation
     settings, campaign admin, client delivery and the crawl check. A status change goes through the
     ownership-checked lead functions (salesPatchLead) — a direct write would silently change nothing. */
  const perms = useLeadPermissions();
  const navigate = useNavigate();
  // Which lead's full-detail overlay is open (null = none). The rich dialog is the SAME component
  // Outreach uses — see LeadDetailFromInbox. Inbox-only tools (auto-reply toggle, send-window,
  // template state) are untouched and sit alongside it.
  const [detailLeadId, setDetailLeadId] = useState<string | null>(null);

  /* The text queue's own state: how many are waiting, and whether it is paused (the WhatsApp queue has useQueueState below). */
  const smsQueueRows = useQuery({ queryKey: ['sms-queue', 'rows'], enabled: sms, refetchInterval: 30_000,
    queryFn: async () => { const { data, error } = await (supabase as unknown as { rpc: (n: string) => Promise<{ data: unknown; error: unknown }> }).rpc('my_sms_queue'); if (error) throw error; return (data ?? []) as Array<{ id: string }>; } });
  const smsQueueInfo = useQuery({ queryKey: ['sms-queue', 'info'], enabled: sms, refetchInterval: 30_000,
    queryFn: async () => { const { data, error } = await (supabase as unknown as { rpc: (n: string) => Promise<{ data: unknown; error: unknown }> }).rpc('sms_queue_info'); if (error) throw error; return (data ?? null) as { paused: boolean } | null; } });

  /* ══ THE CONVERSATION LIVES IN THE URL ═════════════════════════════════════════════════
     ⛔ IT WAS useState, AND THAT IS WHY THE INBOX LOST YOUR PLACE. React Router unmounts a route
     component on navigation, so the thread you were reading died the moment you left — while the
     campaign and status filters right below survived, because they use usePersistedState. Two halves
     of "where I was" with two different lifetimes: the same fault as the search results restoring
     without the search that produced them.
     ⚠️ THE URL, NOT sessionStorage, and for the reason Index.tsx already gives for the market view:
     one mechanism covers the back button, a refresh, a pasted link and returning to the page. A
     conversation is WHAT I AM LOOKING AT, not how the page is configured — that is the line for
     deciding what goes in the URL and what stays in usePersistedState.
     ⚠️ PUSHED, not replaced, so Back steps out of a thread the way it does in any mail client. */
  const [searchParams, setSearchParams] = useSearchParams();
  const activeKey = searchParams.get('c');
  const setActiveKey = useCallback((key: string | null) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (key) next.set('c', key); else next.delete('c');
      /* ?lead=<id> is a one-shot deep link (notifications, the dashboard, a lead's WhatsApp button):
         once a conversation is chosen it has done its job. */
      next.delete('lead');
      return next;
    });
  }, [setSearchParams]);
  const [synthetic, setSynthetic] = useState<WaConversation | null>(null);
  // Campaign filter (null = all). Unassigned conversations are ALWAYS shown, even
  // when a specific campaign is selected — that's where mis-routed / unknown-sender
  // replies land and must never be hidden.
  // Persisted per-user (sessionStorage) so the filter survives navigating away and back.
  const [campaignFilter, setCampaignFilter] = useSharedCampaign(); // one campaign for every page
  // Status filter (null = all statuses). Composes with the campaign filter (AND).
  // Unassigned stays visible regardless (never hidden by a filter).
  const [statusFilter, setStatusFilter] = usePersistedState<string | null>(pk('inbox-status-filter'), null, { tier: 'session', scope: user?.id });
  /* ⛔ WHOSE INBOX (2026-10-22, src/lib/inboxView.ts): opens on MY leads; the last choice is remembered on this device (tier 'local').
     A salesperson's database read holds only their own leads, so their choice is always "Me". Another person's inbox is read-only for a
     non-admin (the banner says so); an admin can send from any inbox. */
  const [ownerChoice, setOwnerChoice] = usePersistedState<string>(pk('inbox-owner-view'), VIEW_ME, { tier: 'local', scope: user?.id });
  const [countryFilter, setCountryFilter] = usePersistedState<InboxCountryFilter>(pk('inbox-country-filter'), COUNTRY_ALL, { tier: 'local', scope: user?.id });
  const team = useTeamDirectory();
  const salesActions = useSalesActions();
  const teamViewable = useMemo(() => (team.data ?? []).filter((m) => m.status === 'active' && m.role && m.user_id !== user?.id), [team.data, user?.id]);
  /* A remembered person who has since left the team (or a non-admin) falls back to Me — never to an empty screen. */
  const ownerView = !isAdmin ? VIEW_ME
    : ownerChoice === VIEW_ME || ownerChoice === VIEW_UNASSIGNED || !team.isSuccess || teamViewable.some((m) => m.user_id === ownerChoice) ? ownerChoice : VIEW_ME;
  const viewedName = ownerView === VIEW_UNASSIGNED ? 'the unassigned' : `${team.byId.get(ownerView)?.display_name ?? 'someone else'}'s`;
  const readOnlyView = inboxIsReadOnly(ownerView, isAdmin);
  const [assigningToMe, setAssigningToMe] = useState(false);
  // Not-interested conversations are hidden by default (dead prospects); a toggle
  // reveals them. A new inbound reply flips the lead back to 'replied' server-side
  // (whatsapp-inbound), so re-engaging conversations reappear on their own.
  const [showHidden, setShowHidden] = useState(false);
  // Free-text search over the conversation list, purely client-side (every conversation is
  // already loaded — useInbox uses fetchAllRows, nothing paginated/virtualised). Narrows WITHIN
  // the campaign/status/hidden filters, never replaces them. Persisted per-user like those
  // filters sit right beside it, and the box shows the term, so it is not a hidden filter.
  const [search, setSearch] = usePersistedState<string>(pk('inbox-search'), '', { tier: 'session', scope: user?.id });
  /* All / Unread / Waiting on us (both roles, 2026-09-28). A view control over the loaded list. */
  const [quickFilter, setQuickFilter] = usePersistedState<InboxQuickFilter>(pk('inbox-quick-filter'), 'all', { tier: 'session', scope: user?.id });
  /* Next Action filters + sort (2026-09-30, both roles; the one rule is src/lib/nextActionView.ts). */
  const [naWhen, setNaWhen] = usePersistedState<NextActionWhen>(pk('inbox-na-when'), 'all', { tier: 'session', scope: user?.id });
  const [naKind, setNaKind] = usePersistedState<NextActionKind>(pk('inbox-na-kind'), 'all', { tier: 'session', scope: user?.id });
  const [listSort, setListSort] = usePersistedState<InboxSort>(pk('inbox-sort-v2'), DEFAULT_INBOX_SORT, { tier: 'session', scope: user?.id });
  /* ?filter=<quick filter> (2026-09-30): a dashboard count ("N replies waiting in the Inbox") opens the
     Inbox on that view. Applied once, then dropped from the URL — the choice is then the person's own. */
  const filterParam = searchParams.get('filter');
  useEffect(() => {
    if (!filterParam) return;
    if (INBOX_QUICK_FILTERS.some((f) => f.value === filterParam)) setQuickFilter(filterParam as InboxQuickFilter);
    setSearchParams((prev) => { const next = new URLSearchParams(prev); next.delete('filter'); return next; }, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterParam]);
  const { reads, loaded: readsLoaded } = useWhatsAppReads();
  const markRead = useMarkWhatsAppRead();
  const smsUnread = useSmsUnread();
  const smsUnreadByPhone = useMemo(() => new Map((smsUnread.data ?? []).map((u) => [u.phone, u.unread_messages])), [smsUnread.data]);
  /* The waiting timers tick once a minute; nothing is re-read. */
  const [clockTick, setClockTick] = useState(0);
  useEffect(() => { const id = window.setInterval(() => setClockTick((n) => n + 1), 60_000); return () => window.clearInterval(id); }, []);
  const queueState = useQueueState();
  const [savingStatusKey, setSavingStatusKey] = useState<string | null>(null);
  // Remove-from-inbox (status → 'closed'): in-flight spinner + optimistic hide keys.
  const [removingKey, setRemovingKey] = useState<string | null>(null);
  const [removedKeys, setRemovedKeys] = useState<Set<string>>(new Set());
  /* ══ THE HALF-TYPED REPLY ════════════════════════════════════════════════════════════
     ⛔ KEYED BY CONVERSATION, NOT BY PAGE. One shared draft string would be worse than losing it:
     open another thread and your half-written message would follow you into it, ready to send to the
     wrong person. The draft belongs to the thread, so it is stored against the thread.
     ⚠️ 'local', NOT 'session' — the one place in this app where that is right. Paul: losing a
     message partway through writing is worse than losing your place, and worth a slightly ugly fix.
     A closed tab must not take it.
     ⚠️ AN EMPTY DRAFT IS DELETED, not stored as "". That is what makes a successful send clear it
     (the send path already calls setText('')), and it is what stops the map growing a key per
     thread ever opened. The cap below is a backstop for a map that somehow still grows. */
  const [drafts, setDrafts] = usePersistedState<DraftMap>(
    pk('inbox-drafts'), {}, { tier: 'local', scope: user?.id },
  );
  /* The rules live in src/lib/inboxDrafts.ts so they can be tested — scripts/inbox-drafts.test.ts
     drives the cross-thread leak, the post-send clear, whitespace, the cap and a corrupt store.
     None of that is reachable from a component. */
  const text = getDraft(drafts, activeKey);
  const setText = useCallback((v: string) => {
    setDrafts((prev) => setDraft(prev, activeKey, v));
  }, [activeKey, setDrafts]);
  /* ⛔ TAKES THE KEY EXPLICITLY, unlike setText which closes over the CURRENT activeKey. The
     composer flushes its draft as it UNMOUNTS — by which point activeKey has already moved to the
     thread being opened — so a closure-based writer would file the outgoing thread's half-typed
     message under the incoming thread. Same class of bug as the setText('') that used to clear the
     wrong thread's draft on switch (removed 2026-08-09); the fix is the same: name the key.
     Stable identity (setDrafts is stable), so it never re-renders the memoised composer. */
  const persistDraft = useCallback((key: string, v: string) => {
    setDrafts((prev) => setDraft(prev, key, v));
  }, [setDrafts]);
  /* LEVEL 2 (aiAutoSend.ts): a person typing in a conversation keeps the AI out of it for 10 minutes, and stops an automatic
     reply already waiting there (inbox_mark_typing). At most one mark per conversation every TYPING_MARK_EVERY_MS. */
  const typingMarkedAt = useRef(new Map<string, number>());
  const markTyping = useCallback((phone: string) => {
    const now = Date.now();
    if (!phone || now - (typingMarkedAt.current.get(phone) ?? 0) < TYPING_MARK_EVERY_MS) return;
    typingMarkedAt.current.set(phone, now);
    void (supabase.rpc as unknown as (fn: string, a: unknown) => Promise<unknown>)('inbox_mark_typing', { _phone: phone }).catch(() => undefined);
  }, []);
  /* Starts UNSELECTED, deliberately. This used to default to the sendable list's [0], which was
     booking_page_intro — the barber booking pitch — so every thread opened with a barber template
     armed regardless of trade. On an accountant thread only the "no site link yet" guard stood
     between that default and a real send. Same defaulting was removed from WhatsAppLeadControls and
     AdminSiteManage earlier; this was the last one. '' means "not set" and the send button stays
     disabled until the operator picks. */
  const [template, setTemplate] = useState('');
  /* needs_from_you {{2}}: the one thing the client still has to send, typed before Send (never guessed). */
  const [neededItem, setNeededItem] = useState('');
  const [sendingKeys, setSendingKeys] = useState<Set<string>>(new Set());
  const sendingKeysRef = useRef(new Set<string>());
  const sending = !!activeKey && sendingKeys.has(activeKey);
  const [newOpen, setNewOpen] = useState(false);
  const threadRef = useRef<HTMLDivElement>(null);

  /* ══ hook_followup ELIGIBILITY — ONE COMPUTATION, USED BY BOTH THE FILTER AND THE BUTTON ═══════
     A conversation is "report follow-up due" when: it received an audit_reply (the report, outbound,
     not failed); NO inbound arrived AFTER that report's send time (they went quiet — a reply after it
     means they did not); it has been ≥ HOOK_FOLLOWUP_MIN_DAYS since the report; and no hook_followup
     has already gone (the server also enforces one-per-lead via pitchEverSent — this just keeps the UI
     honest). Derived from the already-loaded message log, so the filter and the button can never
     disagree about who is eligible. */
  const hookState = useMemo(() => {
    /* ⛔ A PAYING CUSTOMER IS NEVER "hook follow-up due". They paid the report link without
       necessarily replying on WhatsApp, so they can have no inbound since the report — but this
       template says "the businesses AI is naming instead of you are picking up work", which is
       exactly the wrong thing to send someone who has already bought. isPaid is amount_paid > 0
       (CLAUDE.md §6), the same money-not-status rule the Inbox status filter uses. */
    const paidKeys = new Set(conversations.filter((c) => c.isPaid).map((c) => c.key));
    /* Leads already marked for the hook lane leave the "due" view — they have been actioned and are
       pacing out. Keyed via conversation → leadId → the lead's hook_followup_queued_at marker. */
    const queuedLeadIds = new Set(leads.filter((l) => l.hook_followup_queued_at).map((l) => l.id));
    const leadIdByKey = new Map(conversations.map((c) => [c.key, c.leadId]));
    const latestReportAt = new Map<string, number>();   // key → newest audit_reply send time (ms)
    const latestInboundAt = new Map<string, number>();  // key → newest inbound time (ms)
    const hookSent = new Set<string>();                  // key → a hook_followup already went out
    for (const m of messages) {
      const key = convKeyFor(m.user_id, m.phone);
      const t = new Date(m.created_at).getTime();
      if (m.direction === 'inbound') {
        latestInboundAt.set(key, Math.max(latestInboundAt.get(key) ?? 0, t));
      } else if (isRealSend(m.status)) {
        if (m.template_name && REPORT_TEMPLATES.has(canonicalTemplate(m.template_name))) latestReportAt.set(key, Math.max(latestReportAt.get(key) ?? 0, t));
        else if (m.template_name === 'hook_followup') hookSent.add(key);
      }
    }
    const now = Date.now();
    const eligible = new Set<string>();
    for (const [key, reportAt] of latestReportAt) {
      if (paidKeys.has(key)) continue;                       // never re-pitch a paying customer
      if (hookSent.has(key)) continue;                       // already nudged — never twice
      const lid = leadIdByKey.get(key);
      if (lid && queuedLeadIds.has(lid)) continue;           // already queued for the lane — pacing out
      if ((latestInboundAt.get(key) ?? 0) > reportAt) continue; // replied after the report → not quiet
      if (now - reportAt < HOOK_FOLLOWUP_MIN_MS) continue;   // not long enough yet
      eligible.add(key);
    }
    return { eligible, hookSent };
  }, [messages, conversations, leads]);

  /* ══ contact_followup ELIGIBILITY — EARLIER STAGE, REPORT-READY GATE (Option A) ═══════════════
     "Contact follow-up due" when: got initial_contact (outbound, not failed); NEVER replied at all
     (no inbound ever); the report has NOT been SENT (no audit_reply message) — this is the
     discriminator that keeps it mutually exclusive with hook, which REQUIRES a sent report; a report
     IS READY for them (a completed audit exists — auditByLeadId), so if they reply the report can go
     out instantly and we only nudge leads we're ready to convert (Paul's Option A); ≥
     CONTACT_FOLLOWUP_MIN_DAYS since the opener; not paid; no contact_followup already sent (the server
     also enforces one per lead). */
  const contactState = useMemo(() => {
    const paidKeys = new Set(conversations.filter((c) => c.isPaid).map((c) => c.key));
    const reportReadyLeadIds = new Set(Object.keys(auditByLeadId)); // leads with a completed audit
    const leadIdByKey = new Map(conversations.map((c) => [c.key, c.leadId]));
    const latestOpenerAt = new Map<string, number>();  // key → newest initial_contact send time (ms)
    const everInbound = new Set<string>();             // key → any inbound ever (→ they replied)
    const reportSent = new Set<string>();              // key → an audit_reply went out (→ hook's domain, not this)
    const contactSent = new Set<string>();             // key → a contact_followup already went out
    for (const m of messages) {
      const key = convKeyFor(m.user_id, m.phone);
      const t = new Date(m.created_at).getTime();
      if (m.direction === 'inbound') {
        everInbound.add(key);
      } else if (isRealSend(m.status)) {
        if (m.template_name === 'initial_contact') latestOpenerAt.set(key, Math.max(latestOpenerAt.get(key) ?? 0, t));
        else if (m.template_name && REPORT_TEMPLATES.has(m.template_name)) reportSent.add(key);
        else if (m.template_name === 'contact_followup') contactSent.add(key);
      }
    }
    const now = Date.now();
    const eligible = new Set<string>();
    for (const [key, openerAt] of latestOpenerAt) {
      if (paidKeys.has(key)) continue;                     // never nudge a paying customer
      if (reportSent.has(key)) continue;                   // ⛔ report already SENT → hook's domain, not this (no overlap)
      if (everInbound.has(key)) continue;                  // replied at all → not a cold no-reply opener
      if (contactSent.has(key)) continue;                  // already nudged — never twice
      const lid = leadIdByKey.get(key);
      if (!lid || !reportReadyLeadIds.has(lid)) continue;  // ⛔ Option A: only nudge when a report is READY to send
      if (now - openerAt < CONTACT_FOLLOWUP_MIN_MS) continue; // not long enough yet
      eligible.add(key);
    }
    return { eligible, contactSent };
  }, [messages, conversations, auditByLeadId]);

  const leadByIdForState = useMemo(() => new Map(leads.map((l) => [l.id, l])), [leads]);
  /* The row's stage for its ONE status pill AND for the status filter (2026-10-02) — the same reading as the
     header and as Outreach: salesStateOf over the row the Inbox holds plus EVERY logged contact the caller may
     see (useAllLoggedContacts, Outreach's read). The filter needs them for all rows, not only the shown ones —
     a phone-only contact read just for the visible list could never put a lead under "Contacted". */
  const allLogged = useAllLoggedContacts();
  const listStageOf = useCallback((leadId: string | null) => {
    const l = leadId ? leadByIdForState.get(leadId) : undefined;
    if (!l) return null;
    const lc = allLogged.data?.get(l.id);
    return salesStateOf({ ...l, lastLogged: lc ? { outcome: lc.outcomeValue ?? '', at: lc.at, reached: lc.everReached } : null });
  }, [leadByIdForState, allLogged.data]);
  const inScope = useCallback((c: WaConversation) => {
    const lead = c.leadId ? leadByIdForState.get(c.leadId) : undefined;
    return !!lead && ownerInView(ownerView, lead.assigned_to_user_id, user?.id) && countryInView(countryFilter, lead.country, c.phone);
  }, [leadByIdForState, ownerView, user?.id, countryFilter]);
  // The list shows fetched conversations; a just-started (synthetic) one is merged in
  // until its first message lands (after which the real row shares its key).
  const list = useMemo(() => {
    /* Whose inbox + which country (src/lib/inboxView.ts), before every other filter. The Unread count, the Show counts and the
       sidebar badge all come from this same list. A thread whose lead is not in the read has no owner to match and drops out. */
    const scoped = conversations.filter(inScope);
    const base = synthetic && !scoped.some((c) => c.key === synthetic.key)
      ? [synthetic, ...scoped]
      : scoped;
    // Campaign + status filters both keep Unassigned ALWAYS visible (never hide the
    // mis-routed/unknown-sender bucket), and compose as AND for assigned convos.
    const byCampaign = !campaignFilter
      ? base
      : base.filter((c) => c.campaignId === campaignFilter || c.unassigned);
    // Site-milestone sentinels filter on generated_sites data (already loaded in
    // sitesByLeadId), NOT lead status. Presence-based/cumulative: a claimed lead also
    // matches Opened, etc. Unassigned stays visible, matching the status-filter convention.
    const byStatus = !statusFilter
      ? byCampaign
      /* The report-follow-up work queue. Deliberately NO unassigned/paid exemption (unlike the
         status filters below): this is a targeted "who is due a hook follow-up" view, and an
         unassigned convo has no lead to send a template to anyway. */
      : statusFilter === HOOK_DUE_FILTER
        ? byCampaign.filter((c) => hookState.eligible.has(c.key))
      /* The earlier-stage nudge queue — same targeted shape as HOOK_DUE_FILTER, no unassigned/paid exemption. */
      : statusFilter === CONTACT_DUE_FILTER
        ? byCampaign.filter((c) => contactState.eligible.has(c.key))
      /* ⛔ AND A PAYING CUSTOMER IS NEVER FILTERED OUT. `isPaid` comes from `amount_paid > 0`
         (CLAUDE.md §6), not from the status — which is the whole point: the moment a customer
         moves to `in_delivery` their status stops matching every other filter, and the person
         paying is precisely the one who must not vanish while Paul is filtering the list.
         Same convention as `unassigned` directly beside it: a bucket that must always be
         visible is exempted, not relied on to happen to match. */
      /* ⛔ "Interested" IS THE STAR (lead state audit, 2026-09-30): the filter matched status 'interested'
         only — a value nothing has written since the star replaced it — so it missed every starred lead.
         It now reads Interested the way leadState.salesStateOf does: the star, or an interested / quoted
         status. ⛔ 2026-10-01 (Paul): the star ONLY — "Price given" without a star is not Interested; the
         same rule as Outreach (leadState.isStarred). */
      /* ⛔ THE ONE MATCH, shared with Outreach (src/lib/statusFilter.ts, 2026-10-02): the status the row's pill
         SHOWS, not the stored one — reached by phone → under Contacted; "Interested" stays the star only. */
      : byCampaign.filter((c) => shownStatusMatches(statusFilter, { status: c.leadStatus, is_potential_work: c.isPotentialWork }, listStageOf(c.leadId)) || c.unassigned || c.isPaid);
    // Hide dead-state convos (not_interested / closed) unless "Show hidden" is on OR
    // the user has explicitly filtered TO that status. `removedKeys` gives an instant
    // optimistic drop right after "Remove from inbox" (before the refetch lands).
    const revealHidden = showHidden || statusFilter === 'not_interested' || statusFilter === 'closed';
    const visible = revealHidden
      ? byStatus
      : byStatus.filter((c) => c.leadStatus !== 'not_interested' && c.leadStatus !== 'closed');
    return visible.filter((c) => !removedKeys.has(c.key));
  }, [conversations, synthetic, inScope, campaignFilter, statusFilter, showHidden, removedKeys, hookState, contactState, listStageOf]);

  /* Search narrows the already-filtered list. Case-insensitive partial match on the business name
     (c.label — for a lead that IS the business name; for an unassigned convo it is "+<phone>"),
     plus the raw phone so typing digits finds a number too. Empty term → the full filtered list
     back, unchanged. Separate memo so the campaign/status/hidden logic above is untouched. */
  /* ⛔ ONE STATE RULE (src/lib/conversationState.ts) for every row, the thread header and the dashboard.
     Unread is withheld until this person's read times have loaded, so a slow read never flashes the
     whole day's replies as unread. */
  const stateByKey = useMemo(() => {
    const out = new Map<string, ConversationState>();
    const nowMs = Date.now();
    for (const c of list) {
      const lead = c.leadId ? leadByIdForState.get(c.leadId) : undefined;
      const st = conversationState({
        messages: messagesForKey(c.key), lastReadAt: sms ? null : reads?.get(c.phone), leadStatus: c.leadStatus,
        isPotentialWork: c.isPotentialWork, nextAction: lead?.next_action, nextActionDate: lead?.next_action_date, nowMs,
      });
      // SMS: unread is the person's own SMS read marks (my_sms_unread_counts), not the WhatsApp read times.
      out.set(c.key, sms ? { ...st, unread: (smsUnreadByPhone.get(c.phone) ?? 0) > 0 } : readsLoaded ? st : { ...st, unread: false });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list, messagesForKey, reads, readsLoaded, leadByIdForState, clockTick, sms, smsUnreadByPhone]);
  const quickCounts = useMemo(() => {
    let unread = 0; let waiting = 0; let approving = 0; let mine = 0; let visible = 0;
    for (const st of stateByKey.values()) { if (st.unread) unread++; if (st.waitingSinceMs !== null) waiting++; }
    for (const c of list) { const r = ai.forPhone(c.phone); if (needsApproving(r)) approving++; if (needsYouFor(c.phone)) mine++; if (c.visible) visible++; }
    return { unread, waiting, approving, needsYou: mine, visible };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stateByKey, list, ai.rows, sched.rows]);
  /* The number beside each view in the Show dropdown (same counts the tab strip carried). */
  const quickViewCount = (v: string): number => v === 'unread' ? quickCounts.unread : v === 'waiting' ? quickCounts.waiting : v === 'needs_approving' ? quickCounts.approving : v === 'needs_you' ? quickCounts.needsYou : v === 'visible' ? quickCounts.visible : 0;

  const searchTerm = search.trim().toLowerCase();
  const filteredList = useMemo(() => {
    const searched = !searchTerm ? list : list.filter((c) => c.label.toLowerCase().includes(searchTerm) || c.phone.includes(searchTerm));
    /* Next Action: the lead's own stored action and day. A conversation with no lead has no next action. */
    const today = londonToday();
    const byNa = naWhen === 'all' && naKind === 'all' ? searched
      : searched.filter((c) => passesNextActionFilter(c.leadId ? leadByIdForState.get(c.leadId) : null, naWhen, naKind, today));
    const kept = quickFilter === 'all' ? [...byNa] : byNa.filter((c) => { const st = stateByKey.get(c.key); return !!st && passesQuickFilter(quickFilter, { ...st, needsApproving: needsApproving(ai.forPhone(c.phone)), needsYou: needsYouFor(c.phone), visible: c.visible }); });
    if (listSort === 'next_action') {
      kept.sort((a, b) => nextActionSortKey(a.leadId ? leadByIdForState.get(a.leadId) : null).localeCompare(nextActionSortKey(b.leadId ? leadByIdForState.get(b.leadId) : null)));
    } else if (quickFilter === 'waiting') {
      /* Waiting on us: the longest wait first — the reply that has waited most is the next one to answer. */
      kept.sort((a, b) => (stateByKey.get(a.key)?.waitingSinceMs ?? 0) - (stateByKey.get(b.key)?.waitingSinceMs ?? 0));
    } else if (listSort === 'recent_reply') {
      /* Default: the prospect's newest message, so SENDING never reorders the list (Paul, 2026-10-20). */
      kept.sort(compareLastProspectMessage);
    }
    /* ⛔ NEEDS YOU SORTS TO THE TOP (Paul, 2026-10-20), whatever the sort: a stable partition, the chosen order kept inside each part. */
    { const top = kept.filter((c) => needsYouFor(c.phone)); if (top.length) { const rest = kept.filter((c) => !needsYouFor(c.phone)); return [...top, ...rest]; } }
    return kept;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list, searchTerm, quickFilter, stateByKey, naWhen, naKind, listSort, leadByIdForState, ai.rows, sched.rows]);
  const naFiltered = naWhen !== 'all' || naKind !== 'all' || listSort !== DEFAULT_INBOX_SORT;

  /* ⚡ THE LIST DRAWS 150 ROWS AT A TIME (2026-09-28, measured). Every row carries a status dropdown, so
     with the whole book (2,201 conversations) ANY change to one lead — a status, a star, a next
     action — re-drew all of them in one 6.4 s block and froze the page. Search and the filters still
     cover every conversation; "Show more" draws the next 150; the open conversation is always drawn. */
  const LIST_PAGE = 150;
  const [listLimit, setListLimit] = useState(LIST_PAGE);
  useEffect(() => { setListLimit(LIST_PAGE); }, [searchTerm, campaignFilter, quickFilter, naWhen, naKind, listSort, ownerView, countryFilter]);
  /* ⛔ THE OPEN CONVERSATION IS ALWAYS IN THE LIST (2026-09-30, Paul: "do not hide an explicitly
     deep-linked conversation merely because the current filters exclude it"). It is drawn at the top,
     marked as outside the filters, from the unfiltered list — the filters are left as they were. */
  const shownList = useMemo(() => {
    const head = filteredList.slice(0, listLimit);
    if (!activeKey || head.some((c) => c.key === activeKey)) return head;
    const act = filteredList.find((c) => c.key === activeKey)
      ?? conversations.find((c) => c.key === activeKey) ?? (synthetic?.key === activeKey ? synthetic : undefined);
    return act ? [act, ...head] : head;
  }, [filteredList, listLimit, activeKey, conversations, synthetic]);
  const activeOutsideFilters = !!activeKey && !filteredList.some((c) => c.key === activeKey) && shownList.some((c) => c.key === activeKey);

  // How many not_interested conversations the current view is hiding (for the toggle).
  const hiddenCount = useMemo(() => {
    const scoped = conversations.filter(inScope);
    const base = campaignFilter ? scoped.filter((c) => c.campaignId === campaignFilter || c.unassigned) : scoped;
    return base.filter((c) => c.leadStatus === 'not_interested' || c.leadStatus === 'closed').length;
  }, [conversations, inScope, campaignFilter]);

  // Set a conversation's lead status from the Inbox (two-way sync with Outreach).
  // Manual override — no forward-only guard — EXCEPT a confirm when moving a paying
  // customer AWAY from payment_received (mis-click protection).
  /* The star toggle in the thread header — the same one path as the status pill's "Interested". */
  const [starSaving, setStarSaving] = useState(false);
  const toggleStar = async (c: WaConversation) => {
    if (!c.leadId) return;
    const on = !c.isPotentialWork;
    setStarSaving(true);
    try {
      const r = await markLeadInterested(c.leadId, perms.editLeadRecord, on);
      if (!r.ok) { toast({ title: on ? 'Could not mark interested' : 'Could not remove the star', description: r.error, variant: 'destructive' }); return; }
      patchLeadPotentialWork(c.leadId, on);
      setSynthetic((s) => (s && s.leadId === c.leadId ? { ...s, isPotentialWork: on } : s));
    } finally { setStarSaving(false); }
  };
  /* Returns false when nothing was written, so the pill does not then ask why they said no. */
  const handleSetStatus = async (c: WaConversation, status: PipelineStatus): Promise<boolean> => {
    if (!c.leadId || (status === c.leadStatus && (status !== 'interested' || c.isPotentialWork))) return false;
    // “Interested” is an operator marker, not a pipeline stage. Preserve the current status and
    // persist the separate tracked/starred flag instead.
    if (!maySetStatus(perms, status)) { toast({ title: 'Admin only', description: refusalText('stage_not_allowed'), variant: 'destructive' }); return false; }
    if (status === 'interested') {
      /* ONE path for both roles (src/lib/leadQuickActions.ts, shared with Focus Mode); it notifies too. */
      const r = await markLeadInterested(c.leadId, perms.editLeadRecord);
      if (!r.ok) { toast({ title: 'Could not mark interested', description: r.error, variant: 'destructive' }); return false; }
      patchLeadPotentialWork(c.leadId, true);
      setSynthetic((s) => (s && s.leadId === c.leadId ? { ...s, isPotentialWork: true } : s));
      toast({ title: 'Marked interested', description: 'The pipeline status was left unchanged.' });
      return true;
    }
    if (c.leadStatus === 'payment_received' && status !== 'payment_received') {
      if (!window.confirm(`${c.label} is marked Paid. Change it to "${status.replace(/_/g, ' ')}"? This removes it from the paid state.`)) return false;
    }
    setSavingStatusKey(c.key);
    try {
      /* ONE path for both roles (src/lib/leadQuickActions.ts): the admin's direct write, a salesperson's
         ownership-checked one + the queue stop on "not interested"; it notifies every screen. */
      const r = await setLeadPipelineStatus(c.leadId, status, perms.editLeadRecord);
      if (!r.ok) { toast({ title: 'Could not update status', description: r.error, variant: 'destructive' }); return false; }
      patchLeadStatus(c.leadId, status); // optimistic local update — no full re-query/spinner
      /* ⛔ AND THE SYNTHETIC COPY, or the header/list pill would show the OLD status until the next
         refetch. `conversations` is derived from `leads`, so patchLeadStatus covers every real
         conversation — but a synthetic one (startFromLead, a lead with no thread yet) is a useState
         SNAPSHOT outside that derivation. Patching it here keeps the one-source-of-truth promise for
         the only object that holds a second copy. Same handler, no second update path. */
      setSynthetic((s) => (s && s.leadId === c.leadId ? { ...s, leadStatus: status } : s));
      if (status === 'not_interested') toast({ title: 'Marked not interested', description: 'Hidden from the list — reappears if they reply.' });
      return true;
    } finally {
      setSavingStatusKey(null);
    }
  };

  // Remove a conversation from the Inbox: set its lead to 'closed' (a real status
  // change, so confirm first), optimistically drop it now, then hand ownership to the
  // default hide filter once the refetch lands. It stays in Outreach and reappears
  // here if the prospect replies (whatsapp-inbound flips it back to 'replied').
  /* The list rows are memoised (ConversationRow): they get these two STABLE functions, which always call the newest handler. */
  const rowHandlersRef = useRef({ setActiveKey, handleSetStatus });
  rowHandlersRef.current = { setActiveKey, handleSetStatus };
  const openConversation = useCallback((key: string) => rowHandlersRef.current.setActiveKey(key), []);
  const setStatusFromRow = useCallback((c: WaConversation, status: PipelineStatus) => rowHandlersRef.current.handleSetStatus(c, status), []);

  const handleRemoveFromInbox = async (c: WaConversation) => {
    if (!c.leadId) return;
    if (!window.confirm(`Remove ${c.label} from the inbox? This marks the lead Closed. It stays in Outreach and reappears here if they reply.`)) return;
    setRemovingKey(c.key);
    try {
      const { error } = await updateLeadStatus(c.leadId, 'closed');
      if (error) { toast({ title: 'Could not remove', description: error, variant: 'destructive' }); return; }
      notifyLeadChanged(c.leadId); // Outreach, the lead popup and other tabs re-read the Closed row
      setRemovedKeys((prev) => new Set(prev).add(c.key)); // optimistic hide
      if (activeKey === c.key) setActiveKey(null);
      toast({ title: 'Removed from inbox', description: 'Marked Closed — reappears if they reply.' });
      await refetch();
      // Refetch now reports leadStatus='closed', so the hide filter owns it (still
      // visible under "Show hidden"); release the manual key so it isn't double-hidden.
      setRemovedKeys((prev) => { const n = new Set(prev); n.delete(c.key); return n; });
    } finally {
      setRemovingKey(null);
    }
  };

  /* A just-started thread becomes the REAL one as soon as its first message lands. For a salesperson
     the real thread's key carries the book owner's id (message rows), never theirs, so waiting for the
     keys to match would leave the placeholder — "No messages yet", window closed — on screen after a
     successful send. Same number (and lead) = same conversation. */
  useEffect(() => {
    if (!synthetic || activeKey !== synthetic.key) return;
    if (conversations.some((c) => c.key === synthetic.key)) return;
    const real = conversations.find((c) => c.phone === synthetic.phone && c.leadId === synthetic.leadId)
      ?? conversations.find((c) => c.phone === synthetic.phone);
    if (real) { setActiveKey(real.key); setSynthetic(null); }
  }, [conversations, synthetic, activeKey]);

  const active: WaConversation | null =
    (activeKey && conversations.find((c) => c.key === activeKey)) ||
    (activeKey && synthetic?.key === activeKey ? synthetic : null) || null;

  /* ⛔ MEMOISED. messagesForKey is a plain filter over every whatsapp_messages row (3,432 of
     them, measured 2026-09-09), and this used to re-run on EVERY render — including one per
     keystroke while the composer's text lived up here. The composer now holds its own text, and
     this makes the remaining renders cheap too. */
  const thread = useMemo(
    () => (active ? messagesForKey(active.key) : []),
    [active, messagesForKey],
  );
  /* A text has no 24-hour window: it is always "open" for free text (the SMS sender's own conversation gate still decides who may be texted). */
  const win = sms ? { open: true, hoursLeft: 0 } : active ? windowFor(active.lastInboundAt) : { open: false, hoursLeft: 0 };
  /* The lead's OWN send hours (src/lib/inboxSendWindow.ts) — separate from WhatsApp's 24 hours above. Outside them every send button
     says Queue and the server queues instead of sending. Re-read each minute (clockTick re-renders). */
  const activeDigits = active ? active.phone.replace(/\D/g, '') : '';
  /* Australia (2026-10-22): the hours are read in the LEAD's zone, from its state (src/lib/auLeadZone.ts). No state = "Needs state". */
  const activeLeadTz = auLeadTz(active?.leadId ? leadByIdForState.get(active.leadId) : null);
  const replyWin = active ? replyWindowFor(channel, activeDigits, { replyHours: sched.replyHours, countrySettings: replyCountrySettings, leadTz: activeLeadTz }) : null;
  const outreachWin = active ? replyWindowFor(channel, activeDigits, { countrySettings: replyCountrySettings, leadTz: activeLeadTz }) : null;
  const replyStatus = replyWin ? windowStatusLine(replyWin) : null;
  const replyOpen = replyStatus?.open ?? true;
  const queueHint = replyWin && !replyOpen ? `sends at ${hhmm(replyWin.startMin)} their time` : null;
  const activeScheduled = active ? sched.forPhone(active.phone) : [];
  const [replyHoursOpen, setReplyHoursOpen] = useState(false);
  const queuedToast = (sc: { send_at: string; tz: string }, what = 'Message') =>
    toast({ title: `${what} queued`, description: `Outside their send hours. ${queuedLabel(sc.send_at, sc.tz)}. You can edit or cancel it until then.` });
  const activeState = active ? stateByKey.get(active.key) : undefined;
  /* ⛔ OPENING A THREAD READS IT — and a reply that lands while it is open and on screen is read too.
     A just-started (synthetic) thread has nothing to read. A hidden tab marks nothing. */
  useEffect(() => {
    if (!active || active === synthetic || !active.lastInboundAt) return;
    const mark = () => {
      if (document.visibilityState !== 'visible') return;
      if (sms) void markSmsRead(active.phone).then(() => queryClient.invalidateQueries({ queryKey: smsKeys.unread }));
      else void markRead(active.phone);
    };
    mark();
    document.addEventListener('visibilitychange', mark);
    return () => document.removeEventListener('visibilitychange', mark);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.key, active?.lastInboundAt]);

  const activeLead = active?.leadId ? leads.find((l) => l.id === active.leadId) : undefined;
  /* security_finding_reengage {{2}} (2026-12-08): the lead's stored security finding in plain words, offered as an EDITABLE suggestion
     (only read when that template is picked). The server cleans whatever the sender sends (cleanNeededItem). */
  const { risk: activeSiteRisk } = useLeadSiteRisk(active?.leadId, template === 'security_finding_reengage');
  const securitySuggestion = securityFindingSentence(activeSiteRisk);
  const securityPrefilledFor = useRef('');
  useEffect(() => {
    if (template !== 'security_finding_reengage' || !active?.leadId || !securitySuggestion) return;
    const k = active.leadId + '|' + securitySuggestion;
    if (securityPrefilledFor.current === k) return;
    securityPrefilledFor.current = k;
    setNeededItem(securitySuggestion);
    setPreviewResult(null);
  }, [template, active?.leadId, securitySuggestion]);
  /* "Assign to me" on the open conversation's lead: the admin's assign_lead_with_brief to themself, or a salesperson's atomic claim_lead (an unowned lead only). The server decides; a refusal is shown, not hidden. */
  const assignActiveToMe = async () => {
    const leadId = active?.leadId;
    if (!leadId || !user?.id) return;
    setAssigningToMe(true);
    try {
      const r = (isAdmin ? await salesActions.assign.mutateAsync({ leadId, to: user.id }) : await salesActions.claim.mutateAsync({ leadId })) as { ok: boolean; error?: string; unchanged?: boolean };
      if (!r.ok) { toast({ title: 'Not assigned', description: r.error ?? 'The server refused.', variant: 'destructive' }); return; }
      notifyLeadChanged(leadId);
      void refetch();
      toast({ title: r.unchanged ? 'Already yours' : 'Assigned to you', description: 'It is in your inbox now.' });
    } catch (e) {
      toast({ title: "Couldn't assign", description: (e as Error)?.message ?? 'Failed', variant: 'destructive' });
    } finally { setAssigningToMe(false); }
  };
  // The canonical sales state for the open thread's lead (the same reading Focus Mode and the popup draw).
  const activeSales = useLeadSalesState(active?.leadId ?? '');
  const activeBusinessName = activeLead?.business_name;
  /* ⛔ INSERTING A QUICK REPLY WRITES THE DRAFT AND REMOUNTS THE COMPOSER. The composer holds its
     own text (see InboxComposer — that is what fixed the typing lag), so the parent can no longer
     push a value into it by setting state. Bumping the seed changes the composer's React key, so it
     remounts and re-seeds from the draft we just wrote. Deliberately not an imperative ref handle:
     a remount cannot get out of step with the stored draft, and a handle can. */
  const [composerSeed, setComposerSeed] = useState(0);
  /* ⛔ IN-WINDOW FREE TEXT (2026-10-31, src/lib/inWindowFreeText.ts). A saved WhatsApp template picked while their 24 hours are open
     goes INTO THE COMPOSER as its free-text wording (the sender's own dry run renders it, every value filled), and the send carries
     which template it was, so the server records it AS that template (pitch guards, report_sent, the snapshot). Keyed by
     conversation; cleared on a successful send or by the person (Remove). */
  const [freeTextOf, setFreeTextOf] = useState<FreeTextMarker | null>(null);
  /* WARM REPLY DRAFTS go in the same way a quick reply does: write the draft, remount the composer.
     ⛔ NEVER A SEND — Paul reviews, edits and presses the composer's own Send. The key is explicit so
     a draft that lands after Paul has moved thread is filed under the thread it was written for.
     draftsRef is read, not `drafts`: the composer flushes on blur, and the click that asks for a
     draft is handled before a render could hand this closure the flushed value. */
  const draftsRef = useRef(drafts);
  draftsRef.current = drafts;
  /* ⚠️ The outgoing composer's unmount flush saves ITS old text under the same key AFTER the write
     below, so the stored draft silently reverted while the box showed the new one (measured in the
     UI harness, 2026-09-25). A passive effect keyed on the remount runs after every unmount cleanup
     of the same commit, so writing the draft again there makes it stick. */
  const pendingWarmDraft = useRef<{ key: string; draft: string } | null>(null);
  const insertWarmDraft = useCallback((key: string, draft: string) => {
    pendingWarmDraft.current = { key, draft };
    setDrafts((prev) => setDraft(prev, key, draft));
    setComposerSeed((n) => n + 1);
  }, [setDrafts]);
  useEffect(() => {
    const p = pendingWarmDraft.current;
    if (!p) return;
    pendingWarmDraft.current = null;
    setDrafts((prev) => setDraft(prev, p.key, p.draft));
  }, [composerSeed, setDrafts]);

  /* ══ AI HANDLES REPLIES (2026-10-11; the draft is a bubble in the thread since 2026-10-22) ═══════════════════════════════
     The open AI row for this thread (src/lib/aiReplyDraft.ts). A pending draft is drawn as a BUBBLE in the thread
     (AiDraftBubble) — no longer pre-filled in the reply box. "Edit in reply box" puts this version in the box once, never
     over text a person typed; from then on Approve & send sends the box's words. "Approve & send" = claim (one winner,
     server-side) → the Inbox's own send (useInbox.send → send-whatsapp-message, unchanged) → complete (records who,
     when and the text actually sent). Reject (= discard) and Dismiss send nothing. */
  const rawActiveAi = active ? ai.forPhone(active.phone) : null;
  /* THE HOOK IS SIGNED (src/lib/hookSignature.ts): a hook draft shows, and sends, with the viewer's own chosen name on its last
     line — the person approving is the sender. No name chosen: Approve opens the name box instead of sending. */
  const myMessageName = useMyMessageName().data ?? null;
  const myNameWaiting = useMyMessageNameStatus().data?.waiting ?? null;
  const activeAiIsHook = isHookDraft(rawActiveAi?.why ?? null);
  const activeAi = useMemo(() => (rawActiveAi && activeAiIsHook && myMessageName && rawActiveAi.draft_text
    ? { ...rawActiveAi, draft_text: signHook(rawActiveAi.draft_text, myMessageName) } : rawActiveAi), [rawActiveAi, activeAiIsHook, myMessageName]);
  const [aiBusy, setAiBusy] = useState<'approve' | 'regenerate' | 'discard' | 'optout' | 'stopauto' | null>(null);
  const [aiDrafting, setAiDrafting] = useState(false);
  const aiInsertedRef = useRef<Map<string, string>>(new Map());
  const activeAiDraft = activeAi && rowSendable(activeAi) && win.open ? (activeAi.draft_text ?? '') : '';
  const activeAiVersion = activeAi ? activeAi.id + ':' + (activeAi.regenerations ?? 0) : '';
  /* "Edit in reply box": THIS version is in the box (put there by the button) and the box still holds words. */
  const aiEditedInBox = !!active && !!activeAiDraft && aiInsertedRef.current.get(active.key) === activeAiVersion && !!getDraft(drafts, active.key).trim();
  const editAiDraftInBox = () => {
    if (!active || !activeAiDraft) return;
    const box = getDraft(draftsRef.current, active.key).trim();
    /* Never over a person's own typing: fill only an empty box, or one still holding an earlier AI version. */
    const earlier = aiInsertedRef.current.get(active.key + '#text') ?? '';
    if (box && box !== earlier.trim()) {
      toast({ title: 'The reply box has your own text', description: 'Clear it first, then press Edit in reply box again.' });
      return;
    }
    aiInsertedRef.current.set(active.key, activeAiVersion);
    aiInsertedRef.current.set(active.key + '#text', activeAiDraft);
    insertWarmDraft(active.key, activeAiDraft);
  };

  const approveAiDraft = async () => {
    if (!active || !activeAi || aiBusy) return;
    const sendKey = active.key;
    if (sendingKeysRef.current.has(sendKey)) return;
    if (activeAiIsHook && !myMessageName && myNameWaiting) {
      toast({ title: 'Your name is waiting for approval', description: `Paul approves "${myNameWaiting}" before it goes on your messages. Until then, send this one yourself or ask Paul.` });
      return;
    }
    if (activeAiIsHook && !myMessageName) {
      toast({ title: 'Add your name first', description: 'The first message to a business ends with your name.' });
      window.dispatchEvent(new Event(OPEN_MESSAGE_NAME_EVENT));
      return;
    }
    /* The bubble's words — or, after "Edit in reply box", the box's (the person's edit). */
    const boxText = getDraft(draftsRef.current, sendKey).trim();
    const fromBox = aiInsertedRef.current.get(sendKey) === activeAiVersion && !!boxText;
    const body = fromBox ? boxText : (activeAi.draft_text ?? '').trim();
    if (!body) { toast({ title: 'Nothing to send', description: 'The draft is empty.', variant: 'destructive' }); return; }
    const left = unresolvedTokens(body);
    if (left.length) { toast({ title: 'Fill in the blanks first', description: 'This message still contains ' + left.join(', ') + '.', variant: 'destructive' }); return; }
    setAiBusy('approve');
    try {
      /* 1. The once-only claim. A second click, tab or person is refused here and nothing is sent. */
      try {
        await invokeEdge('ai-reply-drafts', { action: 'claim', draft_id: activeAi.id, final_text: body });
      } catch (e) {
        toast({ title: 'Not sent', description: edgeErrorMessage(e, 'This draft could not be approved.'), variant: 'destructive' });
        return;
      }
      /* 2. The existing send path, unchanged. */
      sendingKeysRef.current.add(sendKey);
      setSendingKeys((prev) => new Set(prev).add(sendKey));
      const res = await send({ phone: active.phone, leadId: active.leadId, body });
      sendingKeysRef.current.delete(sendKey);
      setSendingKeys((prev) => { const next = new Set(prev); next.delete(sendKey); return next; });
      /* 3. Record the outcome (the server checks the message row itself). A refusal hands the draft back. */
      /* Queued for their send hours: the draft is closed here (complete → discard) and the queued row carries the words, so the
         same draft can never be approved and sent a second time. The drafter itself is unchanged. */
      if (res.ok && res.scheduled) {
        await invokeEdge('ai-reply-drafts', { action: 'complete', draft_id: activeAi.id, message_id: null, error: 'queued_for_send_hours' }).catch(() => undefined);
        await invokeEdge('ai-reply-drafts', { action: 'discard', draft_id: activeAi.id }).catch(() => undefined);
        if (fromBox) { setDrafts((prev) => setDraft(prev, sendKey, '')); setComposerSeed((n) => n + 1); }
        aiInsertedRef.current.delete(sendKey);
        queuedToast(res.scheduled, 'Approved reply');
        return;
      }
      await invokeEdge('ai-reply-drafts', { action: 'complete', draft_id: activeAi.id, message_id: res.ok ? (res.messageId ?? null) : null, error: res.ok ? null : (res.reason ?? res.error ?? 'send_failed') }).catch(() => undefined);
      if (!res.ok) {
        toast({ title: 'Not sent', description: res.reason ?? (res.error === 'window_closed' ? 'The 24h reply window is closed — send an approved template instead.' : res.error) ?? 'Send failed.', variant: 'destructive' });
        return;
      }
      if (fromBox) { setDrafts((prev) => setDraft(prev, sendKey, '')); setComposerSeed((n) => n + 1); }
      aiInsertedRef.current.delete(sendKey);
      toast({ title: res.simulated ? 'Sent (simulated — test mode)' : 'Approved and sent ✓' });
      setTimeout(() => threadRef.current?.scrollTo({ top: threadRef.current.scrollHeight }), 50);
    } finally {
      setAiBusy(null);
      void ai.refetch();
    }
  };
  const regenerateAiDraft = async () => {
    if (!active || !activeAi || aiBusy) return;
    setAiBusy('regenerate');
    try {
      const res = await invokeEdge<{ ok: boolean; detail?: string; error?: string }>('ai-reply-drafts', { action: 'regenerate', draft_id: activeAi.id });
      // A refusal (the audit is still running, the rewrite limit…) says why instead of doing nothing.
      if (res && res.ok === false) toast({ title: "Couldn't write another version", description: res.detail ?? res.error ?? 'Try again.', variant: 'destructive' });
    } catch (e) {
      toast({ title: "Couldn't write another version", description: edgeErrorMessage(e), variant: 'destructive' });
    } finally {
      setAiBusy(null);
      void ai.refetch();
    }
  };
  /* "Draft reply": always a draft, except a stop (then the panel offers Mark opted out). Never sends. */
  const draftAiReply = async () => {
    if (!active?.leadId || aiDrafting) return;
    setAiDrafting(true);
    try {
      const res = await invokeEdge<{ ok: boolean; stop?: boolean; detail?: string; error?: string }>('ai-reply-drafts', { action: 'draft', lead_id: active.leadId, phone: active.phone });
      if (res && res.ok === false) toast({ title: "Couldn't draft a reply", description: res.detail ?? res.error ?? 'Try again.', variant: 'destructive' });
      else if (res?.stop) toast({ title: 'No draft: they asked to stop', description: 'Use Mark opted out if it is not already done.' });
      aiInsertedRef.current.delete(active.key);
    } catch (e) {
      toast({ title: "Couldn't draft a reply", description: edgeErrorMessage(e), variant: 'destructive' });
    } finally {
      setAiDrafting(false);
      void ai.refetch();
    }
  };
  const markAiOptedOut = async () => {
    if (!active?.leadId || !activeAi || aiBusy) return;
    setAiBusy('optout');
    try {
      await invokeEdge('ai-reply-drafts', { action: 'mark_opted_out', lead_id: active.leadId, phone: active.phone, draft_id: activeAi.id });
      toast({ title: 'Marked opted out', description: 'Queued follow-ups were cancelled. Nothing was sent.' });
    } catch (e) {
      toast({ title: "Couldn't mark opted out", description: edgeErrorMessage(e), variant: 'destructive' });
    } finally {
      setAiBusy(null);
      void ai.refetch();
    }
  };
  /* Level 2: stop the automatic send; the draft stays for approval. */
  const stopAiAutoSend = async () => {
    if (!activeAi || aiBusy) return;
    setAiBusy('stopauto');
    try {
      await invokeEdge('ai-reply-drafts', { action: 'stop_auto_send', draft_id: activeAi.id });
      toast({ title: 'Automatic send stopped', description: 'The draft stays here for you to approve, edit or discard.' });
    } catch (e) {
      toast({ title: "Couldn't stop the automatic send", description: edgeErrorMessage(e), variant: 'destructive' });
    } finally {
      setAiBusy(null);
      void ai.refetch();
    }
  };
  const discardAiDraft = async () => {
    if (!active || !activeAi || aiBusy) return;
    setAiBusy('discard');
    try {
      await invokeEdge('ai-reply-drafts', { action: 'discard', draft_id: activeAi.id });
      if (rowSendable(activeAi)) toast({ title: 'Draft rejected', description: 'Nothing was sent. It is logged in Draft outcomes.' });
      /* Take the AI's words out of the box only if they are still exactly the AI's (never a person's edit). */
      if (activeAi.draft_text && getDraft(draftsRef.current, active.key).trim() === activeAi.draft_text.trim()) {
        setDrafts((prev) => setDraft(prev, active.key, ''));
        setComposerSeed((n) => n + 1);
      }
      aiInsertedRef.current.delete(active.key);
    } catch (e) {
      toast({ title: "Couldn't discard", description: edgeErrorMessage(e), variant: 'destructive' });
    } finally {
      setAiBusy(null);
      void ai.refetch();
    }
  };

  // Thread-header quick-action data — each button/link renders only when present.
  // Public audit report for THIS lead — the lead's own COMPLETED audit, served live at /a/<auditId>
  // (strictly the lead's own audit id, never another's). Drives the report-ready pill + Copy/Open,
  // and the audit_reply guard's report identifier.
  const activeReport = active?.leadId ? auditByLeadId[active.leadId] : undefined;
  /* ⛔ NOT PUBLIC_SITE_ORIGIN. That constant is the BARBER product's origin (yoursites.uk) and
     reusing it here coupled the AI-visibility report to a domain that has nothing to do with it. The
     report's prospect-facing home is findable.live; the operator's copy-link button must hand over
     exactly what a prospect would receive.
     ⛔ NEVER the pretty name-plus-8-hex business_reports slug: it only resolves when a PUBLISHED
     report row exists (14 of 74 audits have none), so it 404s for about a fifth of leads.
     THE SHORT CODE IS SAFE and is what a prospect now gets everywhere (templates, emails):
     findable.live/r/<code>, resolving on ai_audits.short_code — present on every audit (backfill +
     insert trigger), unguessable, resolves directly. Falls back to the UUID /report/ form only if a
     code is somehow absent, which also always resolves. */
  /* Report style (2026-11-15): a LeadFinderOS-style campaign's lead gets the app.leadfinderos.com link (useReportStyle.ts). */
  const activeReportStyle = useCampaignReportStyle(activeLead?.campaign_id);
  /* The research templates (src/lib/researchTemplates.ts): the lead's campaign decides the audience and which web-dev question. */
  const { allCampaigns: inboxCampaigns } = useCampaigns();
  const activeCampaign = activeLead?.campaign_id
    ? ((inboxCampaigns.find((c) => c.id === activeLead.campaign_id) as { report_style?: string | null; webdev_question?: string | null } | undefined) ?? null)
    : null;
  const reportUrl = activeReport?.auditId
    ? (activeReport.shortCode ? reportLinkFor(activeReport.shortCode, activeReportStyle) : `${REPORT_PUBLIC_ORIGIN}/report/${activeReport.auditId}`)
    : null;

  /* Readable body for a thread bubble. Campaign/opener rows are stored as a bare slug
   * ("[initial_contact]") by the whatsapp_sends DB trigger; this fills the approved copy from the
   * template name + what THIS thread knows (business name, and — where the template uses them — the
   * report/onboarding link, trade and owner first name). A row already holding real text is returned
   * unchanged. Competitors aren't available in the inbox, so audit_reply degrades to "other firms". */
  const bubbleReadable = (m: { body: string | null; template_name: string | null; created_at?: string | null }): string => {
    const businessName = activeBusinessName ?? active?.label ?? '';
    const url = m.template_name && REPORT_TEMPLATES.has(m.template_name)
      ? (reportUrl ?? '')
      : (activeLead ? onboardingUrl(activeLead.id, activeLead.business_name) : '');
    const trade = activeLead?.search_keyword ?? activeLead?.category ?? undefined;
    const firstName = firstNameFrom(activeLead?.contact_name);
    /* ⛔ sentAt: the transcript must show the name that WENT OUT, not the rule as it stands today. */
    return readableTemplateBody(m.body, m.template_name, { businessName, url, trade, firstName, sentAt: m.created_at });
  };

  /* Our own template messages as the prospect SAW them, for the warm-reply drafter's context (the
     server only has the stored slug for older rows). Read at click time, never on every render. */
  const readableOutbound = (msgs: WaMessage[]): Record<string, string> => {
    const out: Record<string, string> = {};
    for (const m of msgs.slice(-40)) {
      if (m.direction !== 'outbound' || m.message_type !== 'template') continue;
      const t = bubbleReadable(m);
      if (t) out[m.id] = t.slice(0, 2000);
    }
    return out;
  };

  /* ══ SEND THE hook_followup — manual, per-lead, mirrors the questionnaire nudge ═══════════════
     Fires the approved hook_followup template via send-whatsapp-message, which resolves {{1}} from
     the lead's contact_name server-side and enforces one-per-lead (pitchEverSent, no allow_resend).
     If the lead has no name, prompt for it and save it FIRST — the server reads the lead row, so the
     send and the record cannot disagree (same convention as the questionnaire nudge). */
  const [hookOpen, setHookOpen] = useState(false);
  const [hookName, setHookName] = useState('');
  const [hookSending, setHookSending] = useState(false);
  // ── Bulk hook-follow-up queueing (the "Hook follow-up due" view) ──
  const [hookSelected, setHookSelected] = useState<Set<string>>(new Set()); // lead ids

  /* ══ BULK TEMPLATE SEND ═══════════════════════════════════════════════════════════════════════
     Paul, 2026-09-09: send one approved template to many conversations instead of opening each
     thread. Keyed by CONVERSATION KEY (the hook queue above is keyed by lead id — deliberately not
     merged: that one QUEUES and this one SENDS, and one checkbox doing either depending on the
     filter is how you send fifty messages meaning to schedule them).
     ⛔ NEVER PERSISTED. Every other bit of page state here survives navigation on purpose, and this
     one must not: a remembered set of businesses to message, restored a day later against a list
     that has since changed, is the one piece of state whose staleness sends real messages. */
  const [bulkMode, setBulkMode] = useState(false);
  const [bulkSelected, setBulkSelected] = useState<Set<string>>(new Set());
  const [bulkTemplate, setBulkTemplate] = useState('');
  const [bulkConfirm, setBulkConfirm] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkProgress, setBulkProgress] = useState({ done: 0, total: 0 });
  const [bulkReport, setBulkReport] = useState<null | { sent: number; queued: number; failed: { key: string; label: string; reason: string }[] }>(null);
  /* The server's dry-run answer per conversation key, for the CURRENT template (inboxBulkSend.ts
     applyBulkChecks). Cleared whenever the template or the selection changes. Never persisted. */
  const [bulkChecks, setBulkChecks] = useState<Record<string, BulkCheck>>({});
  const [bulkChecking, setBulkChecking] = useState(false);
  const [hookQueueConfirm, setHookQueueConfirm] = useState(false);
  const [hookQueuing, setHookQueuing] = useState(false);
  const hookExistingFirst = firstNameFrom(activeLead?.contact_name);
  const hookEffectiveFirst = hookExistingFirst || firstNameFrom(hookName);
  /* The two manual follow-ups send a NAMED template through the open channel's own sender (WhatsApp: Meta; SMS: the text sender). */
  const sendNamed = async (templateName: string): Promise<{ data: { ok?: boolean; error?: string; reason?: string; scheduled?: { send_at: string; tz: string } } | null; error: { message: string } | null }> => {
    if (!active?.leadId) return { data: { ok: false, error: 'no lead' }, error: null };
    if (!sms) return supabase.functions.invoke('send-whatsapp-message', { body: { lead_id: active.leadId, phone: active.phone, country: activeLead?.country ?? undefined, template_name: templateName, via: 'inbox' } })
      .then(async (r) => {
        /* ⛔ Never the SDK's "non-2xx" wrapper: the server's token to branch on, its plain reason to show. */
        if (r.error) { const f = await invokeFailure(r.error); return { data: { ok: false, error: f.error, reason: f.reason }, error: null }; }
        if (r.data?.scheduled) void queryClient.invalidateQueries({ queryKey: INBOX_SCHEDULED_KEY });
        return r;
      });
    const res = await send({ phone: active.phone, leadId: active.leadId, templateName });
    return { data: { ok: res.ok, error: res.reason ?? res.error, scheduled: res.scheduled }, error: null };
  };
  const sendHookFollowup = async () => {
    /* First name is OPTIONAL for hook_followup — a blank sends "Hi there, …" (the server allows it
       via TEMPLATES_ALLOWING_NO_FIRST_NAME). Do NOT block the send on an empty name. */
    if (!active?.leadId || !activeLead || hookSending) return;
    setHookSending(true);
    try {
      if (!hookExistingFirst && hookName.trim()) {
        if (perms.editLeadRecord) {
          await (supabase as unknown as SupabaseClient)
            .from('outreach_leads').update({ contact_name: hookName.trim() }).eq('id', active.leadId);
        } else {
          await leadRpc('lead_set_details', { _lead_id: active.leadId, _contact_name: hookName.trim(), _search_keyword: null, _search_location: null });
        }
      }
      const { data, error } = await sendNamed('hook_followup');
      if (error || !data?.ok) {
        const code = error?.message ?? data?.error ?? 'send failed';
        toast({
          title: 'Not sent',
          description: code === 'pitch_already_sent' ? 'A hook follow-up has already gone to this lead — one per lead, no repeats.'
            : code === 'no_contact_name' ? 'The lead has no contact name saved — add their first name and try again.'
            : code === 'unknown_template' ? 'The send path is not deployed yet (waiting on the deploy).'
            : String(code),
          variant: 'destructive',
        });
        return;
      }
      setHookOpen(false);
      if (data.scheduled) queuedToast(data.scheduled, 'Hook follow-up');
      else toast({ title: 'Hook follow-up sent', description: `hook_followup to ${activeLead.business_name}.` });
      await refetch(); // picks up the outbound row → the button flips to "sent"
    } finally {
      setHookSending(false);
    }
  };

  /* ══ contact_followup — the earlier-stage manual nudge (no first name; {{1}} = business name) ══ */
  const [contactOpen, setContactOpen] = useState(false);
  const [contactSending, setContactSending] = useState(false);
  const sendContactFollowup = async () => {
    if (!active?.leadId || !activeLead || contactSending) return;
    setContactSending(true);
    try {
      const { data, error } = await sendNamed('contact_followup');
      if (error || !data?.ok) {
        const code = error?.message ?? data?.error ?? 'send failed';
        toast({
          title: 'Not sent',
          description: code === 'pitch_already_sent' ? 'A contact follow-up has already gone to this lead — one per lead, no repeats.'
            : code === 'unknown_template' ? 'The send path is not deployed yet (waiting on the deploy).'
            : String(code),
          variant: 'destructive',
        });
        return;
      }
      setContactOpen(false);
      if (data.scheduled) queuedToast(data.scheduled, 'Contact follow-up');
      else toast({ title: 'Contact follow-up sent', description: `contact_followup to ${activeLead.business_name}.` });
      await refetch(); // picks up the outbound row → the button flips to "sent"
    } finally {
      setContactSending(false);
    }
  };

  /* ══ BULK: QUEUE MANY hook_followup SENDS (never a blast) ═══════════════════════════════════
     Only in the "Hook follow-up due" view. Selection is by lead id. "Queue" writes the marker
     column hook_followup_queued_at — it does NOT send: process-whatsapp-queue's hook lane drains
     them ONE per tick, within the same 120/day cap and 07:00–21:30 UK window as every other send,
     and re-verifies each lead's eligibility at send time. A confirm step shows the count first. */
  const hookDueMode = statusFilter === HOOK_DUE_FILTER;
  const hookEligibleLeadIds = useMemo(
    () => (hookDueMode ? filteredList.filter((c) => c.leadId && hookState.eligible.has(c.key)).map((c) => c.leadId as string) : []),
    [hookDueMode, filteredList, hookState],
  );
  const toggleHookSelect = useCallback((leadId: string) => setHookSelected((s) => {
    const n = new Set(s);
    if (n.has(leadId)) n.delete(leadId); else n.add(leadId);
    return n;
  }), []);
  const selectAllHookEligible = () => setHookSelected(new Set(hookEligibleLeadIds));
  const clearHookSelection = () => setHookSelected(new Set());

  /* ══ BULK SEND — the plan, then the sending ═══════════════════════════════════════════════════ */
  const toggleBulkSelect = useCallback((key: string) => setBulkSelected((s) => {
    const n = new Set(s);
    if (n.has(key)) n.delete(key); else n.add(key);
    return n;
  }), []);
  const exitBulkMode = () => { setBulkMode(false); setBulkSelected(new Set()); setBulkReport(null); };

  /* The plan is recomputed from the CURRENT list every render, so a conversation that leaves the
     filter (a status change, a reply landing) leaves the batch with it. Selecting by key and
     resolving late is what keeps the confirm honest about who is actually about to be messaged. */
  const bulkCandidates: BulkCandidate[] = useMemo(
    () => filteredList
      .filter((c) => bulkSelected.has(c.key))
      .map((c) => ({ key: c.key, leadId: c.leadId, label: c.label, phone: c.phone })),
    [filteredList, bulkSelected],
  );
  const bulkPlan = useMemo(
    () => planBulkSend(bulkCandidates, bulkTemplate, { auditByLeadId }),
    [bulkCandidates, bulkTemplate, auditByLeadId],
  );
  // A check answers for one template and one lead; a new template or selection starts again.
  useEffect(() => { setBulkChecks({}); }, [bulkTemplate, bulkSelected]);
  const bulkChecked = useMemo(() => applyBulkChecks(bulkPlan.send, bulkChecks), [bulkPlan.send, bulkChecks]);

  /**
   * ASK THE SERVER BEFORE SENDING (2026-09-27). Each planned lead goes through send-whatsapp-message
   * in dry-run mode — the same guards and the same hook pick as the real send, nothing sent, nothing
   * written — so a refusal such as hook_engine_mismatch is listed in the confirm, not discovered
   * after "Send". Sequential, like the send. A failed call is a refusal, never a pass.
   */
  const runBulkChecks = async () => {
    if (bulkChecking || !bulkTemplate) return;
    setBulkChecking(true);
    const template = bulkTemplate;
    for (const target of bulkPlan.send) {
      let r: BulkCheck;
      try {
        const res = await preview({ phone: target.phone, leadId: target.leadId, templateName: template });
        /* free: the sender's own dry run says it goes as a normal message (their 24 hours are open) — src/lib/freeWindowLabels.ts. */
        r = { ok: res.ok === true, error: res.error, reason: res.reason, free: res.ok === true && res.sentAs === 'text' };
      } catch (e) {
        r = { ok: false, error: 'check_failed', reason: e instanceof Error ? e.message : 'The check could not be run.' };
      }
      setBulkChecks((c) => ({ ...c, [target.key]: r }));
    }
    setBulkChecking(false);
  };
  const openBulkConfirm = () => { setBulkConfirm(true); void runBulkChecks(); };

  /**
   * Send the planned template to each conversation, one at a time.
   *
   * ⛔ SEQUENTIAL, NOT Promise.all. Fifty parallel sends would hit Meta's Graph API in one burst
   * from one number, which is the shape rate limiting exists to punish — and a partial failure in
   * a parallel batch is far harder to report honestly. Sequential also means the progress count is
   * true rather than decorative.
   * ⛔ NO allowResend. The server refuses a template this lead has already had; in a batch that
   * refusal is exactly right, and overriding it wholesale is how somebody gets the same message
   * twice. A deliberate repeat is a single send, from the thread, where it is confirmed by name.
   * ⚠️ Failures are COLLECTED, never thrown — one refusal must not abandon the rest of the batch,
   * and the operator needs the list at the end more than they need a toast per lead.
   */
  /* A conversation we have just answered (sent, or queued for their send hours) is no longer untouched: clear its
     blue Unread dot the way opening the thread does. Bulk sends never open the thread, so they call this. */
  const clearUnreadAfterSend = (phone: string) => {
    if (sms) void markSmsRead(phone).then(() => queryClient.invalidateQueries({ queryKey: smsKeys.unread }));
    else void markRead(phone);
  };
  /* onlyFree (2026-11-16): "Send only the free ones" — only the leads the dry run said go free, each sent free_only, so a window
     that shut in the meantime is refused (would_be_paid) and listed, never sent as the paid template. */
  const runBulkSend = async (onlyFree = false) => {
    // ⛔ ONLY LEADS THAT PASSED THE SERVER'S DRY RUN, and never while a check is still running.
    if (bulkBusy || bulkChecking || bulkChecked.pending.length || !bulkChecked.ready.length) return;
    const freeOnly = onlyFree && !sms;
    const targets = freeOnly ? bulkChecked.free : bulkChecked.ready;
    if (!targets.length) return;
    setBulkBusy(true);
    setBulkReport(null);
    setBulkProgress({ done: 0, total: targets.length });
    if (sms && isColdSmsTemplate(bulkTemplate)) {
      /* bulk-queue difference: a cold text opener is QUEUED (queue_sms_openers → the paced text drip), never sent in a burst. The SAME helper
         as Outreach's Queue for text (smsQueueBatch): the server checks every lead (WhatsApp queue / messages / conversation, already texted,
         spoken to, opted out, UK mobile), at most SMS_QUEUE_MAX_PER_ACTION are queued, and every lead not queued is named with its reason. */
      try {
        const rpc: SmsQueueRpc = (args) => (supabase as unknown as { rpc: (n: string, a: Parameters<SmsQueueRpc>[0]) => ReturnType<SmsQueueRpc> }).rpc('queue_sms_openers', args);
        const plan = await checkSmsQueue(rpc, targets.map((t) => t.leadId).filter(Boolean) as string[], bulkTemplate);
        const r = await runSmsQueue(rpc, plan, bulkTemplate);
        setBulkReport({ sent: 0, queued: r.queued, failed: r.skipped.map((l) => ({ key: l.key, label: `${l.n} lead${l.n === 1 ? '' : 's'}`, reason: l.label })) });
        toast({ title: `Queued ${r.queued} text${r.queued === 1 ? '' : 's'}`, description: 'They go out one at a time inside the text sending hours. Nothing was sent now.' });
        void queryClient.invalidateQueries({ queryKey: ['sms-queue'] });
      } catch (e) {
        setBulkReport({ sent: 0, queued: 0, failed: [{ key: 'queue', label: 'Text queue', reason: e instanceof Error ? e.message : 'could not queue' }] });
      } finally {
        setBulkBusy(false);
        setBulkConfirm(false);
        setBulkSelected(new Set());
      }
      await refetch();
      return;
    }
    const failed: { key: string; label: string; reason: string }[] = [];
    let sent = 0;
    let queued = 0;
    for (const target of targets) {
      try {
        const res = await send({
          phone: target.phone,
          leadId: target.leadId,
          templateName: bulkTemplate,
          ...(freeOnly ? { freeOnly: true } : {}),
        });
        /* Queued for their send hours is NOT sent (src/lib/inboxSendWindow.ts) — counted on its own. */
        if (res.ok) clearUnreadAfterSend(target.phone);
        if (res.ok && res.scheduled) queued++;
        else if (res.ok) sent++;
        else failed.push({ key: target.key, label: target.label, reason: res.reason ?? res.error ?? 'send failed' });
      } catch (e) {
        failed.push({ key: target.key, label: target.label, reason: e instanceof Error ? e.message : 'send failed' });
      }
      setBulkProgress((p) => ({ ...p, done: p.done + 1 }));
    }
    setBulkBusy(false);
    setBulkConfirm(false);
    setBulkReport({ sent, queued, failed });
    setBulkSelected(new Set());
    toast({
      title: bulkSummaryText({ sent, queued, failed: failed.length }),
      description: [queued ? 'Queued ones go when each business’s send hours open; you can edit or cancel them in the thread.' : '', failed.length ? 'The ones that did not go are listed above the conversation list.' : ''].filter(Boolean).join(' ') || undefined,
      variant: failed.length ? 'destructive' : undefined,
    });
    await refetch();
  };

  /* ══ SEND DRAFTS — draft (if needed) and send each selected lead its OWN reply (src/lib/bulkDraftSend.ts, 2026-10-27) ══
     WhatsApp only (AI drafts are). Same selection as the template send; the plan is recomputed from the current list and
     the current drafts every render. NO approval step (Paul, later the same day): pressing starts at once; a conversation
     with no waiting draft gets one from the normal drafter; src/lib/bulkDraftRule.ts skips what must not go unread. Each
     send is the single Approve & send: claim (bulk) → send → complete. An Undo bar holds every send for BULK_UNDO_MS;
     then Stop, per-row Cancel and Cancel all queued. */
  const [draftBusy, setDraftBusy] = useState(false);
  const draftRunningRef = useRef(false);
  const draftStopRef = useRef(false);
  const draftUndoRef = useRef<((go: boolean) => void) | null>(null);
  const [draftUndoLeft, setDraftUndoLeft] = useState(0);
  const [draftRows, setDraftRows] = useState<BatchRow[] | null>(null);
  const [draftCancelled, setDraftCancelled] = useState<Set<string>>(new Set());
  const draftCandidates: DraftCandidate[] = useMemo(() => (aiOn ? filteredList.filter((c) => bulkSelected.has(c.key)).map((c) => {
    const msgs = messagesForKey(c.key);
    const lastIn = [...msgs].reverse().find((m) => m.direction === 'inbound');
    const newest = msgs[msgs.length - 1];
    return {
      key: c.key, leadId: c.leadId, label: c.label, phone: c.phone, leadStatus: c.leadStatus, lastInboundAt: c.lastInboundAt,
      lastInboundText: lastIn?.body ?? null, lastInboundType: lastIn?.message_type ?? null,
      answered: !!newest && newest.direction === 'outbound' && !!lastIn && Date.parse(newest.created_at) > Date.parse(lastIn.created_at),
      prospectOnly: prospectOnlyNumber(c.phone), row: ai.forPhone(c.phone),
    };
  }) : []), [aiOn, filteredList, bulkSelected, messagesForKey, ai]);
  const draftPlan = useMemo(() => planBatch(draftCandidates, { senderName: myMessageName }), [draftCandidates, myMessageName]);
  const draftWork = batchWorkCount(draftPlan);
  const showSendDrafts = aiOn && draftCandidates.length > 0;
  const runDraftSend = async () => {
    // ⛔ One run at a time: a ref, not state, so a double click inside one render cannot start two.
    if (draftRunningRef.current) return;
    if (draftPlan.needsName) {
      toast({ title: 'Add your name first', description: 'The first message to a business ends with your name. Nothing was drafted or sent.' });
      window.dispatchEvent(new Event(OPEN_MESSAGE_NAME_EVENT));
      return;
    }
    if (!draftWork) { setDraftRows(draftPlan.items.map((i) => i.row)); return; }
    draftRunningRef.current = true;
    draftStopRef.current = false;
    const plan = draftPlan;
    setDraftBusy(true);
    setDraftCancelled(new Set());
    setDraftRows(plan.items.map((i) => i.row));
    /* The Undo window: true after BULK_UNDO_MS, false on Undo. No claim or send starts before it resolves. */
    const startedAt = Date.now();
    setDraftUndoLeft(BULK_UNDO_MS);
    const tick = window.setInterval(() => setDraftUndoLeft(Math.max(0, BULK_UNDO_MS - (Date.now() - startedAt))), 250);
    const goAhead = new Promise<boolean>((resolve) => {
      const t = window.setTimeout(() => resolve(true), BULK_UNDO_MS);
      draftUndoRef.current = (go) => { window.clearTimeout(t); resolve(go); };
    }).finally(() => { window.clearInterval(tick); setDraftUndoLeft(0); draftUndoRef.current = null; });
    try {
      const outcomes = await runBatch(plan, {
        goAhead,
        stopped: () => draftStopRef.current,
        senderName: myMessageName,
        onRow: (r) => setDraftRows((prev) => (prev ?? []).map((x) => (x.key === r.key ? r : x))),
        /* The normal drafter ("Draft reply", fn ai-reply-drafts `draft`): same rules, same hook shapes. It never sends. */
        generate: async (c) => {
          try {
            const res = await invokeEdge<{ ok: boolean; draft?: AiReplyRow; stop?: boolean; no_draft?: boolean; detail?: string; error?: string }>('ai-reply-drafts', { action: 'draft', lead_id: c.leadId, phone: c.phone });
            if (!res || res.ok === false || !res.draft) return { ok: false, refused: true, reason: res?.detail ?? res?.error ?? 'no draft was written' };
            if (res.stop) return { ok: false, refused: true, reason: 'they asked to stop (opt-out)' };
            if (res.no_draft) return { ok: false, refused: true, reason: 'nothing to answer: read it in the thread' };
            return { ok: true, row: res.draft };
          } catch (e) {
            return { ok: false, refused: e instanceof EdgeFunctionError && !!e.code && (e.status == null || e.status < 500), reason: edgeErrorMessage(e, 'The draft could not be written.') };
          }
        },
        claim: async (draftId, body) => {
          try { await invokeEdge('ai-reply-drafts', { action: 'claim', draft_id: draftId, final_text: body, bulk: true }); return { ok: true }; }
          catch (e) { return { ok: false, refused: e instanceof EdgeFunctionError && !!e.code && (e.status == null || e.status < 500), reason: edgeErrorMessage(e, 'This draft could not be approved.') }; }
        },
        send: async (it) => {
          sendingKeysRef.current.add(it.key);
          setSendingKeys((prev) => new Set(prev).add(it.key));
          try {
            const res = await send({ phone: it.phone, leadId: it.leadId, body: it.body });
            if (res.ok) clearUnreadAfterSend(it.phone);
            return res;
          } finally {
            sendingKeysRef.current.delete(it.key);
            setSendingKeys((prev) => { const next = new Set(prev); next.delete(it.key); return next; });
          }
        },
        complete: async (draftId, messageId, error) => { await invokeEdge('ai-reply-drafts', { action: 'complete', draft_id: draftId, message_id: messageId, error }); },
        discard: async (draftId) => { await invokeEdge('ai-reply-drafts', { action: 'discard', draft_id: draftId }); },
      });
      setDraftRows(outcomes);
      setBulkSelected(new Set());
      toast({ title: draftOutcomeSummary(outcomes), description: 'Each one is listed above the conversation list.', variant: outcomes.some((o) => o.state === 'failed') ? 'destructive' : undefined });
    } finally {
      draftUndoRef.current?.(false);
      draftRunningRef.current = false;
      setDraftBusy(false);
      void ai.refetch();
      void refetch();
    }
  };
  const undoDraftSend = () => { draftStopRef.current = true; draftUndoRef.current?.(false); };
  const stopDraftSend = () => { draftStopRef.current = true; };
  const cancelDraftQueued = async (scheduledId: string) => {
    const r = await sched.cancel(scheduledId);
    if (r.ok) setDraftCancelled((s) => new Set(s).add(scheduledId));
    else toast({ title: "Couldn't cancel", description: r.error ?? 'Try again from the thread.', variant: 'destructive' });
  };
  const cancelAllDraftQueued = async () => {
    const ids = (draftRows ?? []).filter((r) => r.state === 'queued' && r.scheduledId && !draftCancelled.has(r.scheduledId)).map((r) => r.scheduledId as string);
    for (const id of ids) await cancelDraftQueued(id);
  };

  const queueHookFollowups = async () => {
    const ids = [...hookSelected];
    if (!ids.length) return;
    setHookQueuing(true);
    try {
      /* Untyped client for the write: the generated Supabase types won't carry hook_followup_queued_at
         until they're regenerated post-migration. Same cast the audit-prompt write uses. */
      const { error } = await (supabase as unknown as SupabaseClient)
        .from('outreach_leads')
        .update({ hook_followup_queued_at: new Date().toISOString() })
        .in('id', ids);
      if (error) {
        toast({ title: "Couldn't queue", description: error.message, variant: 'destructive' });
        return;
      }
      const days = estHookDays(ids.length);
      toast({
        title: `Queued ${ids.length} for hook follow-up`,
        description: `They’ll pace out through the WhatsApp queue within the daily cap and the 07:00–21:30 UK window — about ${days} day${days === 1 ? '' : 's'} to clear. Nothing was sent now.`,
      });
      setHookSelected(new Set());
      setHookQueueConfirm(false);
      await refetch(); // queued leads now carry the marker → they leave the "due" view
    } finally {
      setHookQueuing(false);
    }
  };

  // Per-lead template validity (SHARED source of truth with SingleWhatsAppDialog). Resolved
  // strictly from THIS lead's own record: claim templates need its share_token; audit_reply needs
  // the lead's own completed audit (reportSlug = its auditId → /a/<auditId>). Nothing is auto-hidden
  // — invalid templates render disabled with a clear reason.
  /* ⛔ THE PREVIEW PANEL'S STATE. Held here rather than in the picker because it must be CLEARED
     when the chosen template or the open thread changes — a preview of a different message left on
     screen is worse than no preview, and it is the shape a person acts on. */
  const [previewOf, setPreviewOf] = useState<{ template: string; key: string } | null>(null);
  const [previewResult, setPreviewResult] = useState<
    { ok: boolean; body?: string; snapshot?: WhatsAppTemplateSnapshot; template?: string; fellBack?: string; error?: string; reason?: string; sentAs?: 'text' | 'template'; noFreeText?: string } | null
  >(null);

  /* hasSiteFault gates audit_followup_fault: it names a specific site fault in {{6}} and Meta rejects
     an empty parameter, so it is only offered when this lead's crawl check found one. */
  /* The dashboard templates' own gate (admin; WhatsApp only — greyed on texts with the reason; Australia prospect-only). */
  const dashboardPickable = (name: Parameters<typeof inboxDashboardSendability>[0]) =>
    inboxDashboardSendability(name, { isAdmin: isAdmin === true, sms, prospectOnly: prospectOnlyLead(activeLead) });
  useVideoTemplateStatus(); // video_how_it_works: Meta's live answer feeds getTemplateSendability (this picker and the bulk one)
  const templateSendability = (name: string): { ok: boolean; reason?: string } => {
    /* The dashboard's templates (Questionnaire / follow-up group): admin, WhatsApp, not prospect-only where it matters;
       needs_from_you also needs its item typed. Every other rule is the sender's. */
    if (isDashboardTemplate(name)) {
      const d = dashboardPickable(name);
      if (!d.ok || !needsTypedItem(name)) return d;
      const c = cleanNeededItem(neededItem);
      return c.ok ? d : { ok: false, reason: 'reason' in c && c.reason === 'needed_item_too_long' ? `Keep it under ${NEEDED_ITEM_MAX} characters.` : name === 'security_finding_reengage' ? 'Type the website problem in plain words first.' : 'Type what you need from them first.' };
    }
    /* gone_cold (src/lib/goneCold.ts): only this one-lead screen can judge the thread, so only it supplies the verdict (a text greys it: smsTemplateAvailability).
       The server re-checks everything (Meta's live status, opt-outs, Do Not Contact, the thread) before it sends. */
    const goneCold = name === GONE_COLD_TEMPLATE && active?.leadId ? (() => {
      const st = String((activeLead as { status?: string | null } | undefined)?.status ?? '');
      const r = goneColdRefusal({ approved: GONE_COLD_APPROVED, optedOut: st === 'opted_out', doNotContact: GONE_COLD_STOP_STATUSES.has(st), thread: thread as unknown as { direction: 'inbound' | 'outbound'; created_at: string; status?: string | null; template_name?: string | null }[], now: Date.now() });
      return r ? { ok: false, reason: r.reason } : { ok: true };
    })() : undefined;
    const base = getTemplateSendability(name, { shareToken: null }, { reportSlug: activeReport?.auditId ?? null, hasSiteFault: active?.leadId ? hasSiteFaultLeadIds.has(active.leadId) : false, hasSiteFindings: active?.leadId ? hasSiteFindingsLeadIds.has(active.leadId) : false, goneCold,
      oneLead: !!active?.leadId, campaign: active?.leadId ? activeCampaign : undefined,
      videoRefusal: videoThreadRefusal(thread as unknown as Parameters<typeof videoThreadRefusal>[0], Date.now()) });
    if (!base.ok || !sms) return base;
    return smsTemplateAvailability(name); // template-availability difference: video / retired barber / Quick Close link templates are greyed with a reason
  };
  /* getTemplateSendability('') returns ok:true, because an unknown name is not its business to
     block — so "nothing selected" has to be refused here or the button would be live with no
     template chosen. */
  const selectedSendability = template ? templateSendability(template) : { ok: false as const, reason: 'Choose a template first.' };

  /* ⛔ AUTOMATIC "WOULD THIS SEND?" CHECK (2026-11-03, Paul; replaces the big Preview button). Choosing a template asks the server's
     read-only dry run ONCE (preview, mode "dry_run": every guard, nothing sent) and, if it would be refused, shows a small amber
     warning beside the eye with the reason. One answer is kept per lead, template and typed item, so choosing it again asks nothing;
     hovering a row asks nothing (only the chosen template is checked). It never disables a button: it only warns. A check that could
     not run (an old deploy without the dry run, a network drop) says nothing rather than guess. */
  const sendCheckCache = useRef(new Map<string, string | null>());
  /* The same dry run's words, per check id. Used only by the eye when the app's own copy cannot know a value (initial_with_link's
     tracking code, which the server makes): then the eye shows the sender's real words with the real link. */
  const sendCheckBody = useRef(new Map<string, string>());
  const [sendCheck, setSendCheck] = useState<{ id: string; warning: string | null } | null>(null);
  const sendCheckId = active?.leadId && template ? `${active.key}|${template}|${needsTypedItem(template) ? neededItem.trim() : ''}` : null;
  useEffect(() => {
    if (!sendCheckId || !active?.leadId || !template) { setSendCheck(null); return; }
    if (!selectedSendability.ok) return; // the app's own guard already says why, right under the picker
    if (needsTypedItem(template) && !neededItem.trim()) { setSendCheck(null); return; }
    const cached = sendCheckCache.current.get(sendCheckId);
    if (cached !== undefined) { setSendCheck({ id: sendCheckId, warning: cached }); return; }
    setSendCheck(null);
    let stale = false;
    const lead = active, tpl = template;
    const timer = setTimeout(async () => {
      const r = await preview({ phone: lead.phone, leadId: lead.leadId, country: activeLead?.country ?? null, templateName: tpl, allowResend: thread.some((m) => m.direction === 'outbound' && m.template_name === tpl), ...(needsTypedItem(tpl) ? { templateVars: { needed_item: neededItem } } : {}) });
      if (r.error === 'preview_unsupported') return;
      const warning = r.ok ? null : (r.reason || r.error || 'the server would refuse it');
      if (r.ok && r.body) sendCheckBody.current.set(sendCheckId, r.body);
      sendCheckCache.current.set(sendCheckId, warning);
      if (!stale) setSendCheck({ id: sendCheckId, warning });
    }, 400);
    return () => { stale = true; clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sendCheckId, selectedSendability.ok]);
  const sendCheckWarning = sendCheck && sendCheck.id === sendCheckId ? sendCheck.warning : null;

  /* ⛔ IN-WINDOW FREE TEXT (2026-10-31). WhatsApp with their 24 hours open: the picker FILLS THE COMPOSER instead of sending a template.
     The words come from the sender's own dry run (the same render, every value filled, every guard asked), so what the box shows is
     exactly what would go. A template with no plain-text version (a video) comes back as a template: then — and only then — the
     template button is offered, with the reason. Texts have no 24-hour window and keep their own template sender. */
  const inWindowWa = !sms && win.open;
  const [filling, setFilling] = useState(false);
  const templateGoesAsTemplate = !!(previewResult?.ok && previewResult.sentAs === 'template' && previewOf?.template === template && previewOf.key === active?.key);
  const fillComposerFromTemplate = async () => {
    if (!active?.leadId || !template) return;
    if (!selectedSendability.ok) { toast({ title: 'Template not available for this lead', description: selectedSendability.reason, variant: 'destructive' }); return; }
    const target = { key: active.key, template };
    const templateVars = needsTypedItem(template) ? { needed_item: neededItem } : undefined;
    setFilling(true);
    setPreviewOf(target);
    const r = await preview({ phone: active.phone, leadId: active.leadId, country: activeLead?.country ?? null, templateName: template, allowResend: thread.some((m) => m.direction === 'outbound' && m.template_name === template), ...(templateVars ? { templateVars } : {}) });
    setFilling(false);
    if (!r.ok) { setPreviewResult({ ok: false, error: r.error ?? 'preview_failed', reason: r.reason }); return; }
    if (r.sentAs !== 'text') {
      setPreviewResult({ ok: true, body: r.body ?? '', snapshot: r.snapshot, template: r.template ?? template, fellBack: r.fellBack, sentAs: 'template', noFreeText: r.noFreeText });
      return;
    }
    const words = r.body ?? '';
    const left = unresolvedTokens(words);
    if (left.length) { setPreviewResult({ ok: false, error: 'blank_left', reason: `The wording still has ${left.join(', ')} to fill, so it was not put in the box.` }); return; }
    insertWarmDraft(target.key, words);
    setFreeTextOf({ key: target.key, template: target.template, ...(templateVars ? { templateVars } : {}), ...(r.withVideo ? { withVideo: true } : {}) });
    setPreviewResult(null);
    setTemplatesOpen(false);
    toast({ title: 'In the message box', description: r.withVideo ? 'Edit it if you like, then Send. It goes as a normal message with the video, not a template.' : 'Edit it if you like, then Send. It goes as a normal message, not a template.' });
  };

  /* The eye's words (TemplateEye): the app's own copy of the template with this lead's details. A reading aid; the sender builds what
     actually goes. A text shows its SMS wording; a template with no SMS version shows the app's copy. */
  const pickerWording = (name: string): string | null => {
    if (isDashboardTemplate(name)) return dashboardTemplatePreview(name, { business: activeLead?.business_name ?? '', greeting: dashboardGreeting(activeLead?.contact_name, activeLead?.business_name ?? ''), neededItem: neededItem.trim() || '(type it above)' });
    const lead = activeLead as { contact_name?: string | null; derived_town?: string | null; search_location?: string | null; search_keyword?: string | null } | undefined;
    if (sms) { try { return smsPreview(name as Parameters<typeof smsPreview>[0], { business_name: activeLead?.business_name, derived_town: lead?.derived_town ?? null }); } catch { /* no SMS version: the app's copy below */ } }
    const own = templatePreviewText(name, { businessName: activeLead?.business_name, firstName: lead?.contact_name, town: lead?.derived_town ?? lead?.search_location, trade: lead?.search_keyword });
    /* initial_with_link: the app does not know this lead's tracking code, so the chosen template's eye shows the dry run's words
       (the real link) once the automatic check has run. Until then it shows the copy with <tracking code>. */
    if ((own?.includes(TRACKING_CODE_SHOWN) || name === 'polite_hook3') && name === template && sendCheckId) return sendCheckBody.current.get(sendCheckId) ?? own;
    return own;
  };

  // Approved WhatsApp-template picker. Shown in
  // both window states (below). Each option is enabled/disabled by the SHARED getTemplateSendability
  // guard (audit_reply needs a completed audit; claim templates need a share_token). Send goes via
  // doSend(true) → send-whatsapp-message, which resolves vars per-lead server-side (safe).
  const templatePicker = (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Select value={template} onValueChange={setTemplate}>
          <SelectTrigger className="min-w-0 flex-1 basis-48"><SelectValue placeholder="Not set — choose a template" /></SelectTrigger>
          <SelectContent>
            {WHATSAPP_TEMPLATES.map((t) => {
              const s = templateSendability(t.value);
              const groupLabel = templateGroupLabel(t.value);
              return (
                <SelectItem key={t.value} value={t.value} disabled={!s.ok} trailing={<TemplateEye label={t.label} getText={() => pickerWording(t.value)} />}>
                  <span className="flex flex-col">
                    <span>{t.label} <span className="text-[10px] text-muted-foreground">· {groupLabel}</span></span>
                    {!s.ok && <span className="text-[10px] text-amber-600">{s.reason}</span>}
                  </span>
                </SelectItem>
              );
            })}
            {/* The dashboard's Meta templates, their own group (admin only; greyed on texts — src/lib/inboxDashboardTemplates.ts). */}
            {isAdmin && (
              <SelectGroup data-testid="picker-dashboard-group">
                <SelectLabel className="mt-1 border-t border-border pt-2 text-[11px] uppercase tracking-wide text-muted-foreground">{INBOX_DASHBOARD_GROUP_LABEL}</SelectLabel>
                {INBOX_DASHBOARD_TEMPLATES.map((t) => {
                  const s = dashboardPickable(t.value);
                  return (
                    <SelectItem key={t.value} value={t.value} disabled={!s.ok} trailing={<TemplateEye label={t.label} getText={() => pickerWording(t.value)} />}>
                      <span className="flex flex-col">
                        <span>{t.label}</span>
                        {!s.ok && <span className="text-[10px] text-amber-600">{s.reason}</span>}
                      </span>
                    </SelectItem>
                  );
                })}
              </SelectGroup>
            )}
          </SelectContent>
        </Select>
        {/* The chosen template's full wording, on hover, tap or keyboard focus. The big Preview button (the dry run) went on 2026-11-03,
            Paul: every send still runs the server's guards, and "Put in message box" still runs the dry run. */}
        {!!template && <TemplateEye selected label={pickerLabel(template)} getText={() => pickerWording(template)} />}
        {!!sendCheckWarning && (
          <span className="inline-flex min-w-0 max-w-[16rem] items-center gap-1 text-[11px] text-amber-600" title={sendCheckWarning} data-testid="picker-send-check-warning">
            <AlertTriangle className="h-3 w-3 shrink-0" />
            <span className="truncate">May not send: {sendCheckWarning}</span>
          </span>
        )}
        {/* Window open (WhatsApp): the wording goes into the message box. The template button appears only for a template the
            sender says has no plain-text version. Window closed (or a text): exactly as before. */}
        {inWindowWa && (
          <Button onClick={() => void fillComposerFromTemplate()} disabled={filling || sending || !active?.leadId || !template || !selectedSendability.ok} className="shrink-0" data-testid="picker-fill-composer">
            {filling ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <MessageSquarePlus className="mr-1.5 h-4 w-4" />}
            Put in message box
          </Button>
        )}
        {(!inWindowWa || templateGoesAsTemplate) && (
          <Button onClick={() => doSend(true)} disabled={sending || !active?.leadId || !template || !selectedSendability.ok} className="shrink-0">
            {sending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : replyOpen ? <Send className="mr-1.5 h-4 w-4" /> : <Clock className="mr-1.5 h-4 w-4" />}
            {sendVerb(replyOpen)} template
          </Button>
        )}
      </div>
      {inWindowWa && !templateGoesAsTemplate && (
        <p className="mt-1 text-[11px] text-muted-foreground" data-testid="picker-free-text-note">
          <span className="font-medium text-emerald-700 dark:text-emerald-400">{FREE_SEND_LABEL}.</span> Their 24 hours are open, so a template goes as a normal message: it fills the message box with its wording for you to check, edit and send.
        </p>
      )}
      {/* The same free/paid label as the bulk confirm (src/lib/freeWindowLabels.ts). */}
      {!sms && (!inWindowWa || templateGoesAsTemplate) && (
        <p className="mt-1 text-[11px] font-medium text-amber-700 dark:text-amber-400" data-testid="picker-paid-note">
          {inWindowWa ? `Paid template (no free version, ${PAID_TEMPLATE_COST_WORDS})` : PAID_SEND_LABEL}
        </p>
      )}
      {/* A dashboard template: Meta's approved wording (as Paul pasted it, DASHBOARD_TEMPLATE_WORDING) filled with this lead's
          values. needs_from_you asks for its item first. */}
      {isDashboardTemplate(template) && (
        <div className="mt-1.5 space-y-1.5 rounded-md border border-border/60 bg-muted/30 p-2 text-[11px]" data-testid="picker-dashboard-values">
          {needsTypedItem(template) && (
            <Input value={neededItem} maxLength={NEEDED_ITEM_MAX} onChange={(e) => { setNeededItem(e.target.value); setPreviewResult(null); }}
              placeholder={template === 'security_finding_reengage' ? 'The website problem in plain words, e.g. your website shows visitors a "Not secure" warning' : 'What do you need from them? e.g. your logo and two photos of your work'} className="h-8 text-xs" data-testid="picker-needed-item" />
          )}
          {template === 'security_finding_reengage' && (
            <p className="text-muted-foreground" data-testid="picker-security-note">
              {securitySuggestion ? 'Pre-filled from this lead’s stored website check — edit it if you want it said differently.' : 'No security finding is stored for this lead — type the website problem in plain words.'}
            </p>
          )}
          {(() => {
            const words = dashboardTemplatePreview(template, { business: activeLead?.business_name ?? '', greeting: dashboardGreeting(activeLead?.contact_name, activeLead?.business_name ?? ''),
              neededItem: neededItem.trim() || '(type it above)' });
            return words ? <p className="whitespace-pre-wrap text-foreground" data-testid="picker-dashboard-words">{words}</p> : null;
          })()}
          <p className="text-muted-foreground">
            Meta's approved “{template}” template, with:{' '}
            {(DASHBOARD_TEMPLATES[template].vars as readonly string[]).includes('greeting_name')
              ? <span className="text-foreground">Name: {dashboardGreeting(activeLead?.contact_name, activeLead?.business_name ?? '') || '—'}</span>
              : <span className="text-foreground">Business name: {activeLead?.business_name || '—'}</span>}
            {needsTypedItem(template) && <span className="text-foreground"> · {template === 'security_finding_reengage' ? 'Website problem' : 'Item needed'}: {neededItem.trim() || '(type it above)'}</span>}
          </p>
        </div>
      )}
      <RequestTemplateButton source="inbox" />
      {/* ⛔ SHOWN ONLY FOR THE TEMPLATE AND THREAD IT WAS RUN FOR. A stale preview under a different
          template reads as a guarantee about a message nobody previewed. */}
      {previewResult && previewOf && previewOf.template === template && previewOf.key === active?.key && (
        previewResult.ok ? (
          <div className="mt-2 rounded-md border border-emerald-600/30 bg-emerald-50/60 p-2 dark:bg-emerald-950/20">
            <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
              This would send — nothing has been sent.
              {previewResult.template !== template && ` It would fall back to "${previewResult.template}".`}
            </p>
            {previewResult.fellBack && <p className="text-[10px] text-muted-foreground">{previewResult.fellBack}</p>}
            {previewResult.sentAs === 'text' && <p className="text-[10px] text-muted-foreground">It goes as a normal message (their 24 hours are open), recorded as this template.</p>}
            {previewResult.noFreeText && <p className="text-[10px] text-amber-700 dark:text-amber-400" data-testid="picker-no-free-text">No plain-text version — {previewResult.noFreeText}</p>}
            <div className="mt-2 rounded-xl bg-primary/90 p-3 text-[11px] text-primary-foreground">{previewResult.snapshot ? <WhatsAppTemplateMessage snapshot={previewResult.snapshot} /> : <pre className="whitespace-pre-wrap break-words leading-snug">{previewResult.body}</pre>}</div>
          </div>
        ) : (
          <div className="mt-2 rounded-md border border-amber-600/30 bg-amber-50/60 p-2 dark:bg-amber-950/20">
            <p className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
              This would NOT send — {previewResult.reason || plainRefusal(previewResult.error)}
            </p>
          </div>
        )
      )}
      {active?.leadId && !!template && !selectedSendability.ok && (
        <p className="mt-1 flex items-center gap-1.5 text-[11px] text-amber-600">
          <AlertTriangle className="h-3 w-3 shrink-0" />
          {selectedSendability.reason}
        </p>
      )}
    </>
  );
  // ── Inbox audit button: fire the chain's auto-audit path directly (no navigation) ──
  // Inputs sourced like the wizard's pickLead / the reply chain: type = category||search_keyword,
  // location = search_location||address. Missing → the button becomes a wizard fallback link.
  const auditInputs = activeLead
    ? { type: (activeLead.category || activeLead.search_keyword || '').trim(), loc: (activeLead.search_location || activeLead.address || '').trim() }
    : null;
  const auditInputsMissing = !!activeLead && (!auditInputs?.type || !auditInputs?.loc);
  const [firedAudits, setFiredAudits] = useState<Set<string>>(new Set());
  /* SIGN-UP LINK, compact. The full card lives on in the lead-detail dialog, which has room; here it
     is one toolbar icon, because the Inbox is for reading conversations. Same assessment function as
     the card, so the no-trade warning cannot differ between them. */
  const signupLink = activeLead ? assessOnboardingLink(activeLead) : null;
  const [signupCopied, setSignupCopied] = useState(false);
  const copySignupLink = async (plan?: PaymentPlan) => {
    if (!activeLead) return;
    try {
      await navigator.clipboard.writeText(onboardingUrl(activeLead.id, activeLead.business_name, plan));
      setSignupCopied(true);
      setTimeout(() => setSignupCopied(false), 1500);
      void recordOnboardingLinkEvent(activeLead.id, 'generated', null);
    } catch {
      /* Clipboard refused (insecure context / denied). Show the link so there is still a way to get
         it, rather than the click appearing to do nothing. */
      window.prompt('Copy the sign-up link:', onboardingUrl(activeLead.id, activeLead.business_name, plan));
    }
  };

  const auditInFlight = !!active?.leadId && (auditRunningLeadIds.has(active.leadId) || firedAudits.has(active.leadId));
  /* ⛔ THE ONE ATTENTION PILL for a conversation (src/lib/inboxAttention.ts) — the list row and the thread header both call this,
     so the two can never show different states. Returned as words so the row memo compares by value. */
  const rowAttention = (c: WaConversation): { statusKey: StatusPillKey; statusLabel: string; statusTone: StatusPillTone; statusTitle: string; statusStage: string | null; inboundTitle: string | null } => {
    const last = c.lastMessage;
    const label = last?.direction === 'inbound' ? inboundLabel(last.body, last.message_type) : null;
    const attInput = {
      ai: aiOn ? ai.forPhone(c.phone) : null,
      state: stateByKey.get(c.key),
      auditing: !!c.leadId && (auditRunningLeadIds.has(c.leadId) || firedAudits.has(c.leadId)),
      scheduled: sched.forPhone(c.phone) as readonly ScheduledSendRow[],
      inboundLabel: label,
      channel,
    };
    const at = attentionFor(attInput);
    /* A message of ours is waiting to go, and none is held for a person (a held one is Reply needed, not Queued). */
    const queuedSend = attentionsFor(attInput).some((a) => a.kind === 'queued') && !attInput.scheduled.some((r) => r.status === 'held');
    /* ⛔ ONE STATUS PILL: the stored stage (as the pill already reads it) + whose turn it is + the attention state, one set of words. */
    const stage = listStageOf(c.leadId);
    const stageStatus = pillStatusOf(c.leadStatus, stage);
    const sp = statusPillFor({
      stage: stageStatus,
      stageLabel: pipelineStatusLabel(stageStatus),
      attentionKind: at?.kind ?? null,
      attentionTitle: at?.title ?? null,
      waitingOnUs: (stateByKey.get(c.key)?.waitingSinceMs ?? null) !== null,
      waitingOnThem: !!stateByKey.get(c.key)?.waitingOnThem,
      failed: !!stateByKey.get(c.key)?.failed,
      followUpDue: !!stateByKey.get(c.key)?.followUpDue,
      meetingBooked: stage?.state === 'meeting_booked',
      queuedSend,
      notOnWhatsapp: channel === 'whatsapp' && c.leadStatus === 'no_whatsapp',
    });
    return { statusKey: sp.key, statusLabel: sp.label, statusTone: sp.tone, statusTitle: sp.title, statusStage: (stageStatus as string | null) ?? null, inboundTitle: label ? INBOUND_LABEL_TITLES[label] : null };
  };
  // Inline missing-inputs prompt — the inbox is NEVER left to run an audit. Prefilled from
  // whatever partial lead data exists; values are written back to the lead before running.
  const [auditPromptOpen, setAuditPromptOpen] = useState(false);
  const [promptType, setPromptType] = useState('');
  const [promptLoc, setPromptLoc] = useState('');
  const hasCompletedAudit = !!activeReport; // auditByLeadId — completed/capped run exists
  /* The button's words come from the CURRENT "When a prospect replies" rule (src/lib/auditPitchRule.ts) — tooltip, confirm and toast all say what will really happen. */
  const auditCopy = auditButtonCopy({ channel, rule: queueState?.replyRule, inFlight: auditInFlight, inputsMissing: auditInputsMissing, hasCompleted: hasCompletedAudit, business: activeLead?.business_name });

  // Shared runner: fire create-ai-audit (server defaults: 3 auto-generated questions, no approval
  // step) with queue_pitch_on_complete, keep the spinner state, and toast the outcome. 23505 on
  // the pitch row (once-ever slot already used, e.g. a re-run after the pitch went out) is
  // surfaced honestly, never treated as a failure.
  const startAudit = async (bizType: string, loc: string) => {
    if (!active?.leadId || !activeLead) return;
    setFiredAudits((prev) => new Set(prev).add(active.leadId!));
    const { data, error } = await invokeCreateAudit({
      body: {
        lead_id: active.leadId,
        business_name: activeLead.business_name,
        business_type: bizType,
        location_text: loc,
        country: activeLead.country ?? null,
        /* A DIRECTORY OR SOCIAL URL IS NOT A WEBSITE (2026-09-21) — this call used to send the raw
           lead.website straight through, so a lead whose only "website" is a Facebook/Fresha page
           had that page crawled as if it were their own site, producing a meaningless or misleading
           "what's stopping AI reading your site" finding on the hook report this button feeds.
           Same isAggregatorUrl rule create-ai-audit's own first-reply path already applies. */
        website: (activeLead.website && !isAggregatorUrl(activeLead.website)) ? activeLead.website : undefined,
        has_website: !!(activeLead.website && !isAggregatorUrl(activeLead.website)),
        /* ⛔ A PITCH FOLLOWS THE AUDIT ONLY UNDER "AUDIT AND REPLY" ON WHATSAPP (2026-10-09). We only ASK for one then; the server (create-ai-audit)
           re-reads the setting and is the rule — Do nothing / Audit only never park a pitch, and a text channel never sends one. */
        queue_pitch_on_complete: pitchMayFollowAudit(queueState?.replyRule, channel),
        // Stated, not inherited. This used to send nothing and rely on create-ai-audit's shared
        // default happening to be 3; one edit to that default would have silently multiplied the
        // cost of the highest-volume path in the system.
        question_count: OUTREACH_HOOK_QUESTIONS,
        // The EXPLICIT hook marker (2026-09-20): since 2026-09-25 three questions × ChatGPT + Google AI,
        // six results, never stopping early (src/lib/hookScore.ts), and the Quick AI Visibility Check report. fresh_audit is a separate fact — a re-run is a NEW hook that starts at Q1,
        // never run 2 on the old audit. Neither is inferred from the question count.
        hook_audit: true,
        fresh_audit: true,
      },
    });
    if (error || !data?.ok) {
      setFiredAudits((prev) => { const n = new Set(prev); n.delete(active.leadId!); return n; });
      toast({ title: "Couldn't start the audit", description: error?.message ?? data?.error ?? 'Try again', variant: 'destructive' });
      return;
    }
    // The AiAudit page's list is its own React Query cache (staleTime 5 min, nothing else
    // invalidates it) — without this, an audit fired from here sits invisible on that page
    // until an unrelated refetch happens to land. Same key AiAudit.tsx's own creation paths use.
    void queryClient.invalidateQueries({ queryKey: auditListQueryKey(user?.id) });
    // The AI visibility card reads the newest audit, so it picks up the one just started and shows its progress.
    void queryClient.invalidateQueries({ queryKey: ['hook-visibility', active.leadId] });
    toast({
      title: hasCompletedAudit ? 'Audit re-running' : 'Audit started',
      description: auditStartedDescription(data, channel), // from what the server actually did, never from what we hoped
    });
    refetch(); // pick up the pending run → spinner state survives reloads
  };

  /* ══ RUN NEW 3 × 2 AUDIT — from the AI visibility card, for an older or incomplete check ═══════
     ⛔ NEVER QUEUES A PITCH. Unlike startAudit (the header's Audit button, which passes
     queue_pitch_on_complete), this is an operator asking "what does this business look like now",
     so it sends no queue_pitch_on_complete and nothing is parked in whatsapp_auto_replies.
     ⛔ A NEW AUDIT, NEVER A MUTATION. hook_audit + fresh_audit make create-ai-audit insert a fresh
     ai_audits row (3 questions × ChatGPT + Google AI). The old audit and its results are untouched,
     and the card shows the new one because the newest outreach audit always wins.
     The business, trade and town come from the audit being re-run (what was measured last time),
     falling back to the lead's own inputs. */
  const hookData = useHookVisibility(active?.leadId ?? null).data;
  const [hookRerunBusy, setHookRerunBusy] = useState(false);
  const startHookRerun = async () => {
    if (!active?.leadId || !activeLead || hookRerunBusy) return;
    const leadId = active.leadId;
    const old = hookData?.audit ?? null;
    const bizType = (old?.business_type || auditInputs?.type || '').trim();
    const loc = (old?.location_text || auditInputs?.loc || '').trim();
    if (!bizType || !loc) {
      toast({ title: 'Need a trade and a town', description: 'Add them with the Audit button first.', variant: 'destructive' });
      return;
    }
    if (!window.confirm(`Run a new ${OUTREACH_HOOK_QUESTIONS} questions × ChatGPT + Gemini audit for ${activeLead.business_name}?\n\nThe old result is kept. Nothing is sent to the lead.`)) return;
    setHookRerunBusy(true);
    try {
      const { data, error } = await invokeCreateAudit({
        body: hookAuditRequestBody(activeLead, bizType, loc, old?.business_name),
      });
      if (error || !data?.ok) {
        toast({ title: "Couldn't start the audit", description: error?.message ?? data?.error ?? 'Try again', variant: 'destructive' });
        return;
      }
      void queryClient.invalidateQueries({ queryKey: auditListQueryKey(user?.id) });
      await queryClient.invalidateQueries({ queryKey: hookVisibilityQueryKey(leadId) });
      toast({ title: 'New audit started', description: `${OUTREACH_HOOK_QUESTIONS} questions × ChatGPT + Gemini. The old result is kept, and nothing will be sent.` });
    } finally {
      setHookRerunBusy(false);
    }
  };
  /* When the card sees this lead's report become ready, bring the Inbox's own audit cache up to date
     once, so the thread list and the report-link templates agree with the card without waiting for a
     window focus (the realtime events that should do this are never published). Once per audit id. */
  const syncedReportRef = useRef(new Set<string>());
  const readyAuditId = hookData?.report.kind === 'ready' ? hookData.report.link.auditId : null;
  useEffect(() => {
    if (!active?.leadId || !readyAuditId) return;
    if (auditByLeadId[active.leadId]?.auditId === readyAuditId || syncedReportRef.current.has(readyAuditId)) return;
    syncedReportRef.current.add(readyAuditId);
    void refetch();
  }, [active?.leadId, readyAuditId, auditByLeadId, refetch]);

  const fireAuditFromInbox = async () => {
    if (!active?.leadId || !activeLead || auditInFlight) return;
    if (auditInputsMissing) {
      // NO navigation — open the inline prompt, prefilled from any partial lead data.
      setPromptType(auditInputs?.type ?? '');
      setPromptLoc(auditInputs?.loc ?? '');
      setAuditPromptOpen(true);
      return;
    }
    if (!window.confirm(auditCopy.confirm)) return;
    await startAudit(auditInputs!.type, auditInputs!.loc);
  };

  // Inline-prompt submit: persist the typed inputs to the lead (same write-back convention as
  // the wizard — search_keyword/search_location), then run. The dialog's Run button IS the
  // explicit confirmation, so no extra window.confirm here.
  const runAuditFromPrompt = async () => {
    const bizType = promptType.trim();
    const loc = promptLoc.trim();
    if (!active?.leadId || !bizType || !loc) {
      toast({ title: 'Both fields needed', description: 'Enter the business type and the town/location.', variant: 'destructive' });
      return;
    }
    setAuditPromptOpen(false);
    try {
      if (perms.editLeadRecord) {
        await (supabase as unknown as SupabaseClient)
          .from('outreach_leads')
          .update({ search_keyword: bizType, search_location: loc })
          .eq('id', active.leadId);
      } else {
        await leadRpc('lead_set_details', { _lead_id: active.leadId, _contact_name: null, _search_keyword: bizType, _search_location: loc });
      }
    } catch { /* non-fatal — the audit still runs with the typed values */ }
    await startAudit(bizType, loc);
  };

  const mapsUrl = activeLead?.google_maps_url
    || (activeLead?.place_id ? `https://www.google.com/maps/place/?q=place_id:${activeLead.place_id}` : null);
  const websiteUrl = activeLead?.website
    ? (/^https?:\/\//i.test(activeLead.website) ? activeLead.website : `https://${activeLead.website}`)
    : null;

  /* sms: a number that can never receive a text (a landline, a foreign number, or one already marked No SMS) is not offered. */
  const { settings: countrySettings } = useCountrySettings();
  const newPickerLeads = useMemo(() => (sms ? leads.filter((l) => isTextableMobile(l.phone, l.country, marketsOn(countrySettings, 'sms')) && smsPillOf(l) !== 'no_sms') : leads), [leads, sms, countrySettings]);

  const startFromLead = (lead: LeadLite) => {
    const norm = normalizeWaNumber(lead.phone, lead.country);
    if (!norm || !user) { toast({ title: 'No usable number', variant: 'destructive' }); return; }
    const key = `${user.id}::${norm}`;
    /* ⛔ FIND THE REAL THREAD BY THE NUMBER, NOT BY WHO IS LOOKING (2026-09-28). Conversations are keyed
       by the message rows' user_id — the BOOK OWNER, whoever pressed send — so `${user.id}::` only ever
       matched for the admin. A salesperson opening WhatsApp from a lead got an empty placeholder that
       said "Window closed · template only" beside a live conversation. The viewer's own key first
       (the admin's old behaviour, unchanged), then this lead's thread, then any thread on the number. */
    const existing = conversations.find((c) => c.key === key)
      ?? conversations.find((c) => c.phone === norm && c.leadId === lead.id)
      ?? conversations.find((c) => c.phone === norm);
    if (existing) { setActiveKey(existing.key); setSynthetic(null); }
    else {
      const synth: WaConversation = {
        key, phone: norm, userId: user.id, leadId: lead.id,
        campaignId: lead.campaign_id ?? null,
        leadStatus: lead.status ?? null,
        /* ⛔ THE SAME PREDICATE the fetched conversations use (useInbox's paidLeadIds), not a
           second copy of the rule. A hand-rolled `amount_paid > 0` here would have kept calling a
           REFUNDED lead paid, so opening their thread from a lead row would have contradicted the
           very same thread in the list beside it. LeadLite carries amount_paid AND status. */
        isPaid: isPaidLead(lead),
        label: lead.business_name || `+${norm}`, unassigned: false,
        lastMessage: undefined as never, lastMessageAt: new Date(0).toISOString(), lastInboundAt: null,
        /* A freshly-opened thread has no messages, so no report link was sent and no engagement is
           attributable yet; a lead with real engagement has real messages and a real conversation. */
        reportOpenedAt: null, siteVisitedAt: null,
        auditScore: null, visible: false, isPotentialWork: !!lead.is_potential_work,
      };
      setSynthetic(synth);
      setActiveKey(key);
    }
    setNewOpen(false);
    /* ⛔ NO setText('') HERE ANY MORE, AND REMOVING IT IS THE POINT. It used to clear the single
       shared composer so a new thread opened empty. Drafts are now keyed by conversation, so this
       would clear the draft of the thread we just LEFT — setText closes over the current activeKey,
       which at this moment is still the old one. The new thread already opens empty by construction,
       or with its own saved draft if one was left there, which is what you would want. */
  };

  // Launch from the Outreach WhatsApp button / dashboard jump: open that lead's thread.
  const location = useLocation();
  const launchConsumed = useRef(false);
  /* ⛔ THE EXACT-CONVERSATION DEEP LINK: /inbox?lead=<leadId> (whatsAppLinkForLead). Notifications,
     the dashboard's next actions and the lead's WhatsApp button all use it; it opens that lead's real
     thread (by number, whoever sent the messages) or starts one. */
  const leadParam = searchParams.get('lead');
  /* Paid Client → Contact client carries what Paul needs from them (keys only, an allowlist). Shown as an
     INTERNAL note on THAT lead's thread only; never sent (ClientInfoNeededHelper). */
  /* ?lead= is one-shot (setActiveKey drops it once the thread opens), so the note remembers WHICH lead it
     belongs to; it shows only on that lead's thread. */
  const needRaw = searchParams.get(NEED_PARAM);
  const [needFor, setNeedFor] = useState<{ leadId: string; keys: string[] } | null>(null);
  useEffect(() => {
    const keys = parseNeedParam(needRaw);
    if (leadParam && keys.length) setNeedFor({ leadId: leadParam, keys });
  }, [leadParam, needRaw]);
  const dismissNeed = () => {
    setNeedFor(null);
    setSearchParams((prev) => { const next = new URLSearchParams(prev); next.delete(NEED_PARAM); return next; }, { replace: true });
  };
  const leadParamDone = useRef<string | null>(null);
  const leadParamLoading = useRef<string | null>(null);
  useEffect(() => {
    if (!leadParam || isLoading || leadParamDone.current === leadParam) return;
    const lead = leads.find((l) => l.id === leadParam);
    if (lead) { leadParamDone.current = leadParam; startFromLead(lead); return; }
    /* ⛔ NOT IN THE LIST YET IS NOT "NOT FOUND" (2026-09-30). The link most often comes from the "assigned
       to you" notification, which lands before this person's list knows the lead. Load that one lead
       and its thread through their own access (useInbox loadLead); the effect runs again when it
       arrives. Only a lead they genuinely cannot read — or one with no usable phone — says so. */
    if (leadParamLoading.current === leadParam) return;
    leadParamLoading.current = leadParam;
    void loadLead(leadParam).then((fresh) => {
      if (fresh && fresh.phone?.trim() && !fresh.is_archived) return; // the list now holds it → reruns
      leadParamDone.current = leadParam;
      toast({ title: 'Conversation not found', description: fresh ? 'That lead is archived or has no phone to message.' : 'That lead is not in your list — it may have been reassigned or removed.', variant: 'destructive' });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leadParam, leads, isLoading]);
  useEffect(() => {
    const launch = (location.state as { launch?: { leadId?: string } } | null)?.launch;
    if (!launch?.leadId || launchConsumed.current || isLoading) return;
    launchConsumed.current = true;
    window.history.replaceState({}, document.title); // consume once (refresh/back won't relaunch)
    const lead = leads.find((l) => l.id === launch.leadId);
    if (lead) startFromLead(lead);
    else toast({ title: 'No WhatsApp number', description: 'That lead has no phone to message.', variant: 'destructive' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state, leads, isLoading]);

  /* The recorder holds the row while it is recording / previewing / sending. */
  const [voiceActive, setVoiceActive] = useState(false);
  /* The attachment picker holds the row while a file is staged (the same rule). */
  const [attachActive, setAttachActive] = useState(false);
  /* Ctrl+V of an image in the reply box stages it in the paperclip, as if picked (src/lib/pastedAttachment.ts). */
  const attachRef = useRef<AttachmentPickerHandle>(null);
  const pasteFile = useCallback((file: File) => attachRef.current?.stage(file) ?? false, []);
  /* The approved-template sender is secondary INSIDE the window (free text works); it opens on demand
     there and is always shown outside it, where it is the only way to send. Closed on thread switch. */
  const [templatesOpen, setTemplatesOpen] = useState(false);
  useEffect(() => { setTemplatesOpen(false); }, [activeKey]);
  /* Same capture rule as the voice note: the picker is keyed by conversation, the target is read once. */
  const sendAttachment = async (file: File, caption: string, sendId: string) => {
    if (!active?.leadId) return { ok: false, error: 'lead_required', retryable: false };
    const target = { key: active.key, phone: active.phone, leadId: active.leadId };
    const res = await sendMedia({ phone: target.phone, leadId: target.leadId, file, caption, sendId });
    if (!res.ok) return res;
    toast({ title: res.simulated ? 'File sent (simulated — test mode)' : 'File sent ✓' });
    if (activeKey === target.key) setTimeout(() => threadRef.current?.scrollTo({ top: threadRef.current.scrollHeight }), 50);
    return { ok: true };
  };
  /* ⛔ THE TARGET IS CAPTURED WHEN SEND IS PRESSED. The recorder that calls this is keyed by
     conversation, so it can only ever be the open thread's; the phone and lead are read once, here,
     and a thread switch mid-upload cannot redirect it. */
  const sendVoiceNote = async (clip: VoiceClip): Promise<{ ok: boolean; error?: string; retryable?: boolean }> => {
    if (!active?.leadId) return { ok: false, error: voiceSendErrorMessage('lead_required'), retryable: false };
    const target = { key: active.key, phone: active.phone, leadId: active.leadId };
    const res = await sendVoice({ phone: target.phone, leadId: target.leadId, audio: clip.blob, mime: clip.mime, sendId: clip.sendId });
    if (!res.ok) return { ok: false, error: voiceSendErrorMessage(res.error, res.reason), retryable: res.retryable };
    if (res.scheduled) { queuedToast(res.scheduled, 'Voice note'); return { ok: true }; }
    toast({ title: res.simulated ? 'Voice note sent (simulated — test mode)' : 'Voice note sent ✓' });
    if (activeKey === target.key) setTimeout(() => threadRef.current?.scrollTo({ top: threadRef.current.scrollHeight }), 50);
    return { ok: true };
  };

  /* `freeText` is the COMPOSER'S OWN current value. It must be passed in rather than read from
     the draft map: the composer persists on a debounce now, so the stored draft can be up to
     DRAFT_DEBOUNCE_MS behind what is on screen, and sending the stale copy would send the message
     minus its last few characters. Template sends ignore it entirely.
     Returns whether the message actually went, so the composer only clears itself on success. */
  /* `opts.marker`: the composer was filled from a saved template (in-window free text) — the words go as text, recorded as it.
     `opts.keepDraft`: a quick reply's one-click send leaves whatever the person was typing in the composer alone. */
  const doSend = async (asTemplate?: boolean, freeText?: string, opts: { marker?: FreeTextMarker | null; keepDraft?: boolean } = {}): Promise<boolean> => {
    if (!active) return false;
    // IN-FLIGHT GUARD. The buttons are disabled while `sending`, but that only covers the buttons:
    // the composer's Enter key and the template picker can both reach here, and two taps inside the
    // same tick would both pass a disabled check that has not re-rendered yet. A template send is
    // not repeatable-for-free, so the guard lives at the top of the action itself.
    const sendKey = active.key;
    if (sendingKeysRef.current.has(sendKey)) return false;
    // Explicit template send (asTemplate=true, from the WhatsApp-template picker) works in ANY
    // window state; otherwise fall back to the window default (out-of-window → template, in → text).
    const useTemplate = asTemplate ?? !win.open;
    if (useTemplate && !active.leadId) {
      toast({ title: 'Template needs a lead', description: 'This conversation has no linked lead, so a claim template can’t be sent.', variant: 'destructive' });
      return false;
    }
    // Per-lead validity guard — never send a template whose required data this lead lacks.
    if (useTemplate) {
      /* Nothing chosen. The button is already disabled for this, but the out-of-window path can reach
         doSend with asTemplate undefined, and templateSendability('') reports ok — so refuse here
         too rather than relying on the UI being the only way in. */
      if (!template) { toast({ title: 'No template chosen', description: 'Pick a template before sending.', variant: 'destructive' }); return false; }
      const s = templateSendability(template);
      if (!s.ok) { toast({ title: 'Template not available for this lead', description: s.reason, variant: 'destructive' }); return false; }
    }
    const body = (freeText ?? text).trim();
    if (!useTemplate && !body) return false;
    /* A free-text message that still has a marker (a Team template's {{competitors}}, a trade the rules would not guess) is never sent. */
    if (!useTemplate) {
      const left = unresolvedTokens(body);
      if (left.length) { toast({ title: 'Fill in the blanks first', description: `This message still contains ${left.join(', ')}. Replace it with the real wording, then send.`, variant: 'destructive' }); return false; }
    }
    // Template sends are deliberate button actions; do not add a second confirmation step.
    // Repeats still pass the explicit server override automatically so removing the browser prompt
    // does not turn a valid repeat into a confusing duplicate refusal.
    /* The marker counts only on WhatsApp, for the conversation it was set in, with a lead to record it against. */
    const marker = !useTemplate && !sms && active.leadId && opts.marker?.key === sendKey ? opts.marker : null;
    const recordedAs = useTemplate ? template : marker?.template;
    const alreadySent = !!recordedAs && thread.some((m) => m.direction === 'outbound' && m.template_name === recordedAs);
    sendingKeysRef.current.add(sendKey);
    setSendingKeys((prev) => new Set(prev).add(sendKey));
    const res = await send({
      phone: active.phone,
      leadId: active.leadId,
      body: useTemplate ? undefined : body,
      templateName: recordedAs,
      allowResend: alreadySent,
      ...(useTemplate && needsTypedItem(template) ? { templateVars: { needed_item: neededItem } } : {}),
      ...(marker ? { asFreeText: true, ...(marker.templateVars ? { templateVars: marker.templateVars } : {}) } : {}),
    });
    sendingKeysRef.current.delete(sendKey);
    setSendingKeys((prev) => { const next = new Set(prev); next.delete(sendKey); return next; });
    if (!res.ok) {
      const map: Record<string, string> = {
        window_closed: 'The 24h reply window is closed — send an approved template instead.',
        service_window_closes_first: '24h window expired, use a template: WhatsApp’s 24 hours run out before their send hours open.',
        no_claim_link: 'That lead has no generated site yet, so there’s no claim link to send.',
        forbidden: 'You can only message your own conversations.',
        template_needs_lead: 'A template needs a linked lead.',
        audit_reply_unavailable: 'Audit report not ready for this lead — run an audit first.',
        // Reachable only if the override did not accompany a confirmed repeat — i.e. not the
        // operator's normal path, which now asks and then sends. So it reads as the unexpected
        // state it is, rather than as a policy the operator has already been asked about.
        pitch_already_sent: 'Already sent to this lead, and the repeat was not confirmed. Try again — you will be asked to confirm.',
        no_free_text_version: 'This template can’t go as a normal message. Send it as the template instead.',
      };
      toast({ title: 'Not sent', description: res.reason ?? map[res.error ?? ''] ?? res.error ?? 'Send failed.', variant: 'destructive' });
      return false;
    }
    if (marker) setFreeTextOf((cur) => (cur?.key === sendKey ? null : cur));
    /* The composer clears ITSELF on a true return (and clears its own draft). This still runs for
       the template path, which has no composer text to clear but may hold a draft. */
    if (!opts.keepDraft) setDrafts((prev) => setDraft(prev, sendKey, ''));
    /* How it went, said plainly: a template that went as a normal message (their 24 hours were open), or one that had to go as
       the template even though they were open (no plain-text version — the server's reason). */
    const how = res.noFreeText ?? (useTemplate && res.sentAs === 'text' ? 'Their 24 hours are open, so it went as a normal message (same wording).' : marker ? `Recorded as “${pickerLabel(marker.template)}”.` : undefined);
    if (res.scheduled) {
      if (recordedAs && res.sentAs === 'text') toast({ title: 'Queued', description: `Outside their send hours. ${queuedLabel(res.scheduled.send_at, res.scheduled.tz)}. It goes as a normal message if their 24 hours are still open then, otherwise as the approved template.` });
      else queuedToast(res.scheduled, useTemplate ? 'Template' : 'Reply');
      return true;
    }
    if (activeKey === sendKey) setSynthetic(null); // the real conversation now exists under the same key
    toast({ title: res.simulated ? 'Sent (simulated — test mode)' : 'Sent ✓', ...(how ? { description: how } : {}) });
    if (activeKey === sendKey) setTimeout(() => threadRef.current?.scrollTo({ top: threadRef.current.scrollHeight }), 50);
    return true;
  };

  /* ══ THE INBOX FILLS THE SCREEN (2026-09-27) ═════════════════════════════════════════════════════
     Both panels used to be a fixed 60vh, so on a tall desktop the thread stopped two-thirds of the way
     down and left the rest of the window empty. From md up the page is exactly the viewport minus the
     shell's own vertical padding (AppLayout: py-6 at sm, py-8 at lg — hence 3rem / 4rem), the grid
     takes whatever the title row and the optional lead picker leave, and each panel scrolls INSIDE
     itself, so the composer stays pinned at the bottom and the page never scrolls. A floor keeps it
     usable on a short laptop (below it the page scrolls rather than crushing the thread). Phones keep
     the old stacked sizes. */
  return (
    <div className="space-y-4 md:flex md:h-[calc(100dvh-6.5rem)] md:min-h-[560px] md:flex-col md:space-y-2 lg:h-[calc(100dvh-7.5rem)]">
      {/* ══ THE TOP BAR (2026-10-01) ═══════════════════════════════════════════════════════════════
          Two rows, each one job. Row 1: what the page is, and its action (New). It stays on the
          title's line at every width. (Send now was removed, Paul, 2026-11-03; the queue keeps its own pace.) The admin's
          first-reply rule joins row 1 on a wide screen and takes its own row under the title below that
          (see AutoReplyToggle). Row 2: the five list filters as one group: two columns on a phone, a
          balanced 3 + 2 grid at tablet and laptop widths, one line from xl. Every control is h-9 and
          text-sm, and an active filter is drawn in the primary colour, the same way on all five. */}
      <div className={cn('space-y-3 md:shrink-0', active && 'hidden md:block')}>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            {/* ⛔ It SAYS WhatsApp (Paul, 2026-09-28). One conversation system, one page, both roles. */}
            <h1 className="flex shrink-0 items-center gap-2.5 text-xl font-extrabold leading-tight tracking-tight sm:text-2xl"><IconTile icon={sms ? MessageSquareText : MessageCircle} tone="blue" />Inbox</h1>
            <InboxChannelSwitch current={channel} />
            <p className="hidden truncate text-sm text-muted-foreground min-[1760px]:block">{sms ? 'Every text conversation with your leads.' : 'Every WhatsApp conversation with your leads.'}</p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {sms && (smsQueueRows.data?.length ?? 0) > 0 && <span className="rounded-full bg-sky-500/15 px-2.5 py-1 text-xs font-semibold text-sky-700 dark:text-sky-300" data-testid="sms-queued-count">{smsQueueRows.data?.length} queued</span>}
            {/* Everything else that lived on this row (the reply rule, AI handles replies, Draft outcomes, reply hours) is in Settings. */}
            {perms.queueControls && <InboxSettings channel={channel} aiOn={aiOn} isAdmin={isAdmin} replyHours={sched.replyHours} onSaveReplyHours={sched.saveReplyHours} />}
            <Button size="sm" onClick={() => setNewOpen((v) => !v)}><Plus className="mr-1.5 h-4 w-4" /> New</Button>
          </div>
        </div>
        {/* WHOSE INBOX + WHICH COUNTRY (src/lib/inboxView.ts). Opens on Me. Only an admin can read other people's leads, so a salesperson sees Me and the country only. */}
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Whose inbox and which country">
          {isAdmin && (
            <Select value={ownerView} onValueChange={setOwnerChoice}>
              <SelectTrigger className={cn('h-9 w-[210px]', ownerView !== VIEW_ME && 'border-primary/50 text-primary')} aria-label="Viewing" data-testid="inbox-viewing-select">
                <span className="truncate"><span className="mr-1.5 text-muted-foreground">Viewing:</span>{ownerView === VIEW_ME ? 'Me' : ownerView === VIEW_UNASSIGNED ? 'Unassigned' : team.byId.get(ownerView)?.display_name ?? 'Someone'}</span>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={VIEW_ME}>Me</SelectItem>
                {teamViewable.map((m) => <SelectItem key={m.user_id} value={m.user_id}>{m.display_name}</SelectItem>)}
                <SelectItem value={VIEW_UNASSIGNED}>Unassigned</SelectItem>
              </SelectContent>
            </Select>
          )}
          <Select value={countryFilter} onValueChange={(v) => setCountryFilter(v as InboxCountryFilter)}>
            <SelectTrigger className={cn('h-9 w-[190px]', countryFilter !== COUNTRY_ALL && 'border-primary/50 text-primary')} aria-label="Country" data-testid="inbox-country-select">
              <span className="truncate"><span className="mr-1.5 text-muted-foreground">Country:</span>{INBOX_COUNTRY_OPTIONS.find((o) => o.value === countryFilter)?.label.replace('All countries', 'All')}</span>
            </SelectTrigger>
            <SelectContent>{INBOX_COUNTRY_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-6 xl:flex xl:flex-nowrap xl:items-center" role="group" aria-label="Filter conversations">
          {/* The views that were the tab strip (Unread, Waiting on us/them, Needs approving, Needs you) — one dropdown, counts beside each. */}
          <Select value={quickFilter} onValueChange={(v) => setQuickFilter(v as InboxQuickFilter)}>
            <SelectTrigger className={cn('h-9 xl:w-[190px]', perms.campaigns ? 'md:col-span-2' : 'md:col-span-3', quickFilter !== 'all' && 'border-primary/50 text-primary')} aria-label="Show conversations" data-testid="inbox-views-select">
              <span className="truncate"><span className="mr-1.5 text-muted-foreground">Show:</span>{INBOX_QUICK_FILTERS.find((f) => f.value === quickFilter)?.label}{quickViewCount(quickFilter) > 0 ? ` (${quickViewCount(quickFilter)})` : ''}</span>
            </SelectTrigger>
            <SelectContent>
              {INBOX_QUICK_FILTERS.filter((f) => (f.value !== 'needs_approving' && f.value !== 'needs_you') || aiOn).map((f) => (
                <SelectItem key={f.value} value={f.value}>{f.label}{quickViewCount(f.value) > 0 ? ` (${quickViewCount(f.value)})` : ''}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          {/* Filter conversations by campaign + status. Both keep Unassigned visible. */}
          {perms.campaigns && <CampaignPicker mode="filter" hideCreate value={campaignFilter} onChange={setCampaignFilter} className={cn('h-9 w-full md:col-span-2 xl:w-[170px]', campaignFilter && 'border-primary/50 text-primary')} />}
          <Select value={statusFilter ?? '__all__'} onValueChange={(v) => setStatusFilter(v === '__all__' ? null : v)}>
            <SelectTrigger className={cn('h-9 xl:w-[170px]', perms.campaigns ? 'md:col-span-2' : 'md:col-span-3', statusFilter && 'border-primary/50 text-primary')} aria-label="Lead status"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="__all__">All statuses</SelectItem>
              {PIPELINE_STATUS_OPTIONS.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
              ))}
              {/* Opener sent (initial_contact), NEVER replied, no report yet, 3+ days — contact_followup. */}
              {perms.queueControls && <SelectItem value={CONTACT_DUE_FILTER}>Contact follow-up due</SelectItem>}
              {/* Report sent (audit_reply), no reply since, 3+ days — the hook_followup work queue
                  (it stamps the lead rows directly: queue configuration, admin only). */}
              {perms.queueControls && !sms && <SelectItem value={HOOK_DUE_FILTER}>Hook follow-up due</SelectItem>}
            </SelectContent>
          </Select>
          {/* Next Action: when, what, and the order (both roles) — beside the other filters. */}
          <Select value={naWhen} onValueChange={(v) => setNaWhen(v as NextActionWhen)}>
            <SelectTrigger className={cn('h-9 xl:w-[160px]', perms.campaigns ? 'md:col-span-2' : 'md:col-span-3', naWhen !== 'all' && 'border-primary/50 text-primary')} aria-label="Next action due"><SelectValue /></SelectTrigger>
            <SelectContent>{NEXT_ACTION_WHEN_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
          </Select>
          <Select value={naKind} onValueChange={(v) => setNaKind(v as NextActionKind)}>
            <SelectTrigger className={cn('h-9 md:col-span-3 xl:w-[160px]', naKind !== 'all' && 'border-primary/50 text-primary')} aria-label="Next action type"><SelectValue /></SelectTrigger>
            <SelectContent>{NEXT_ACTION_KIND_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
          </Select>
          {/* The trigger shows a short name for the order; the menu keeps the full wording. */}
          <Select value={listSort} onValueChange={(v) => setListSort(v as typeof listSort)}>
            <SelectTrigger className={cn('h-9 md:col-span-3 xl:w-[200px]', perms.campaigns && 'col-span-2', listSort !== DEFAULT_INBOX_SORT && 'border-primary/50 text-primary')} aria-label="Sort conversations"><span className="truncate"><span className="mr-1.5 text-muted-foreground">Sort:</span>{LIST_SORT_OPTIONS.find((o) => o.value === listSort)?.short}</span></SelectTrigger>
            <SelectContent>{LIST_SORT_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      </div>

      {/* ⛔ BOTH ROLES SEE A PAUSED QUEUE (2026-09-28). Replies typed here still send; only the drip waits. */}
      {(sms ? smsQueueInfo.data?.paused : queueState?.paused) && (
        <div className={cn('flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs font-medium text-amber-700 dark:text-amber-300 md:shrink-0', active && 'hidden md:flex')} role="status">
          <PauseCircle className="h-4 w-4 shrink-0" />{sms ? 'The text queue is paused.' : QUEUE_PAUSED_LINE} Replies you send by hand still go out.
        </div>
      )}

      {/* Outside the filter block on purpose: on a phone that block hides while a thread is open, and this must still show. */}
      {ownerView !== VIEW_ME && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border md:shrink-0 border-sky-500/40 bg-sky-500/10 px-3 py-2 text-xs font-medium text-sky-800 dark:text-sky-200" role="status" data-testid="inbox-viewing-banner">
          <Eye className="h-4 w-4 shrink-0" />
          <span>You're viewing {viewedName} inbox.{readOnlyView ? ' Read-only: you can look, not reply.' : ' You can reply from here.'}</span>
          {active?.leadId && (
            <Button size="sm" variant="outline" className="ml-auto h-7 text-xs" disabled={assigningToMe} onClick={() => void assignActiveToMe()}>
              {assigningToMe ? 'Assigning…' : 'Assign to me'}
            </Button>
          )}
        </div>
      )}

      {/* New-conversation lead picker */}
      {newOpen && (
        <Card className="p-3 md:shrink-0">
          <p className="mb-2 text-xs font-medium text-muted-foreground">{sms ? 'Start a text conversation with one of your leads (UK mobile numbers only):' : 'Start a conversation with one of your leads (must have a phone):'}</p>
          <div className="max-h-56 space-y-1 overflow-y-auto">
            {newPickerLeads.length === 0 ? (
              <p className="text-xs text-muted-foreground/60">{sms ? 'No leads with a UK mobile number.' : 'No leads with a phone number.'}</p>
            ) : newPickerLeads.map((l) => (
              <button key={l.id} onClick={() => startFromLead(l)}
                className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted/50">
                <span className="truncate">{l.business_name || '(no name)'}</span>
                <span className="ml-2 shrink-0 text-xs text-muted-foreground">{l.phone}</span>
              </button>
            ))}
          </div>
        </Card>
      )}

      <div className="grid gap-3 md:min-h-0 md:flex-1 md:grid-cols-[300px_1fr] md:grid-rows-[minmax(0,1fr)]">
        {/* Conversation list */}
        <Card className={cn('overflow-y-auto p-1.5 md:h-full md:max-h-none', active ? 'hidden md:block' : 'min-h-[50vh]')}>
          {/* Show-hidden toggle — only when there are hidden (not_interested) convos. */}
          {(hiddenCount > 0 || showHidden) && (
            <button
              onClick={() => setShowHidden((v) => !v)}
              className="mb-1 w-full rounded-md px-2.5 py-1.5 text-left text-[11px] text-muted-foreground hover:bg-muted/50"
            >
              {showHidden ? '← Hide closed / not-interested' : `Show hidden (${hiddenCount})`}
            </button>
          )}
          {/* Search the conversation list — narrows within the campaign/status/hidden filters.
              Part of the list column, not the top toolbar. Clearing it restores the full list. */}
          <div className="relative mb-1.5 px-0.5">
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by business name…"
              className="h-8 pr-7 text-xs md:text-xs"
              aria-label="Search conversations by business name"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Clear search"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
              >
                ✕
              </button>
            )}
          </div>
          {/* Next Action filters + sort live in the top bar (Paul, 2026-10-01); Reset stays by the list, with its count. */}
          {naFiltered && (
            <div className="mb-1.5 px-0.5">
              <button type="button" onClick={() => { setNaWhen('all'); setNaKind('all'); setListSort(DEFAULT_INBOX_SORT); }} className="text-left text-[11px] font-medium text-primary hover:underline">
                Reset next action filters · {filteredList.length} shown
              </button>
            </div>
          )}
          {/* ══ BULK TEMPLATE SEND ═══════════════════════════════════════════════════════════════
              Hidden behind a "Select" toggle rather than always-on: checkboxes on every row change
              what a click on a conversation MEANS, and the common action here is opening a thread,
              not choosing one. Not shown in hook-due mode — that view has its own selection, and two
              sets of checkboxes on one row is how you queue when you meant to send. */}
          {!hookDueMode && filteredList.length > 0 && (
            bulkMode ? (
              <div className="mb-1.5 space-y-1.5 rounded-md border border-border/60 bg-muted/40 px-2 py-1.5 text-[11px]">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="text-muted-foreground">{bulkSelected.size} selected</span>
                  <button type="button" className="font-medium text-primary hover:underline"
                    onClick={() => setBulkSelected(new Set(filteredList.map((c) => c.key)))}>
                    Select all shown ({filteredList.length})
                  </button>
                  {bulkSelected.size > 0 && (
                    <button type="button" className="text-muted-foreground hover:underline"
                      onClick={() => setBulkSelected(new Set())}>Clear</button>
                  )}
                  <span className="flex-1" />
                  <button type="button" className="text-muted-foreground hover:underline" onClick={exitBulkMode}>Done</button>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Select value={bulkTemplate} onValueChange={setBulkTemplate}>
                    <SelectTrigger className="h-7 flex-1 min-w-[190px] text-[11px]">
                      <SelectValue placeholder="Choose a template…" />
                    </SelectTrigger>
                    <SelectContent>
                      {WHATSAPP_TEMPLATES.map((t) => (
                        <SelectItem key={t.value} value={t.value} className="text-xs">{t.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button size="sm" className="h-7 px-2 text-[11px]"
                    disabled={bulkBusy || !bulkTemplate || bulkPlan.send.length === 0}
                    onClick={openBulkConfirm}>
                    {bulkBusy
                      ? <><Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />Sending {bulkProgress.done}/{bulkProgress.total}</>
                      : `Send to ${bulkPlan.send.length}`}
                  </Button>
                </div>
                {/* SEND DRAFTS (2026-10-27): drafts what has no draft, then sends each lead its OWN reply. No confirm: it starts
                    at once behind the BULK_UNDO_MS Undo bar. Skips (with the reason) show in the panel below. */}
                {showSendDrafts && (
                  <div className="flex flex-wrap items-center gap-2 border-t border-border/50 pt-1.5" data-testid="send-drafts-bar">
                    <span className="min-w-0 flex-1 text-muted-foreground">
                      <Sparkles className="mr-1 inline h-3 w-3 text-violet-600" />
                      Draft if needed, then send each its own reply{draftPlan.items.length - draftWork ? ` · ${draftPlan.items.length - draftWork} will be skipped` : ''}
                    </span>
                    <Button size="sm" className="h-7 px-2 text-[11px]" disabled={draftBusy} onClick={() => void runDraftSend()} data-testid="send-drafts">
                      {draftBusy ? <><Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />Working…</> : `Send drafts (${draftWork})`}
                    </Button>
                  </div>
                )}
                {/* The refusal and the skips are stated BEFORE the confirm, not inside it — a
                    disabled button with no explanation is the thing that makes an operator press
                    it repeatedly. */}
                {bulkTemplate && bulkPlan.refusal && (
                  <p className="text-[11px] text-destructive">{bulkPlan.refusal}</p>
                )}
                {bulkTemplate && !bulkPlan.refusal && bulkPlan.skipped.length > 0 && (
                  <p className="text-[11px] text-amber-600 dark:text-amber-500">
                    {bulkPlan.skipped.length} of {bulkSelected.size} will be skipped —{' '}
                    {groupSkips(bulkPlan.skipped).map((g) => `${g.count} ${g.reason}`).join(', ')}.
                  </p>
                )}
              </div>
            ) : (
              <div className="mb-1.5 flex justify-end">
                <button type="button" onClick={() => setBulkMode(true)}
                  className="text-[11px] font-medium text-primary hover:underline">
                  Select several…
                </button>
              </div>
            )
          )}
          {draftRows && (
            <DraftBatchPanel rows={draftRows} running={draftBusy} undoLeftMs={draftUndoLeft} cancelled={draftCancelled}
              onUndo={undoDraftSend} onStop={stopDraftSend} onCancelQueued={(id) => void cancelDraftQueued(id)}
              onCancelAllQueued={() => void cancelAllDraftQueued()} onOpen={openConversation} onDismiss={() => setDraftRows(null)} />
          )}
          {/* What the last batch did. Sticks around until dismissed: a toast disappears, and the
              list of who did NOT get the message is the part worth acting on. */}
          {bulkReport && (
            <div className="mb-1.5 rounded-md border border-border/60 bg-background px-2 py-1.5 text-[11px]">
              <div className="flex items-center gap-2">
                <span className="font-medium" data-testid="bulk-summary">{bulkSummaryText({ sent: bulkReport.sent, queued: bulkReport.queued, failed: bulkReport.failed.length })}</span>
                <span className="flex-1" />
                {bulkReport.failed.length > 0 && (
                  <button type="button" className="font-medium text-primary hover:underline" data-testid="bulk-reselect-failed"
                    onClick={() => { setBulkMode(true); setBulkSelected(new Set(bulkReport.failed.map((x) => x.key))); }}>
                    Select these {bulkReport.failed.length} again
                  </button>
                )}
                <button type="button" className="text-muted-foreground hover:underline" onClick={() => setBulkReport(null)}>Dismiss</button>
              </div>
              {bulkReport.failed.length > 0 && (
                <ul className="mt-1 space-y-0.5 text-muted-foreground">
                  {bulkReport.failed.slice(0, 8).map((x, i) => (<li key={i} className="truncate">· {x.label} — {x.reason}</li>))}
                  {bulkReport.failed.length > 8 && <li>· and {bulkReport.failed.length - 8} more</li>}
                </ul>
              )}
            </div>
          )}
          {/* Bulk hook-follow-up control bar — only in the "Hook follow-up due" view. Queue, don't send. */}
          {hookDueMode && filteredList.length > 0 && (
            <div className="mb-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-md border border-border/60 bg-muted/40 px-2 py-1.5 text-[11px]">
              <span className="text-muted-foreground">{hookSelected.size} selected</span>
              <button type="button" onClick={selectAllHookEligible} className="font-medium text-primary hover:underline">
                Select all eligible ({hookEligibleLeadIds.length})
              </button>
              {hookSelected.size > 0 && (
                <button type="button" onClick={clearHookSelection} className="text-muted-foreground hover:underline">Clear</button>
              )}
              <span className="flex-1" />
              <Button
                size="sm" className="h-6 px-2 text-[11px]"
                disabled={hookSelected.size === 0}
                onClick={() => setHookQueueConfirm(true)}
              >
                Queue {hookSelected.size} for follow-up
              </Button>
            </div>
          )}
          {isLoading ? (
            <LoadState className="h-full" label="Loading conversations…" />
          ) : isError ? (
            <div className="flex h-full items-center justify-center p-3">
              <ErrorState className="w-full" title="Couldn’t load conversations." onRetry={() => void refetch()} retryLabel="Retry" />
            </div>
          ) : shownList.length === 0 ? (
            /* ⛔ shownList, not filteredList (2026-10-02): when nothing matches the filters, the OPEN conversation is
               still drawn (pinned, "outside your current filters"). Testing for filteredList hid it whenever the
               filters matched nothing, which happened to a salesperson with few conversations, never to the admin. */
            <div className="flex h-full items-center justify-center p-3">
              {searchTerm ? (
                <EmptyState icon={MessageSquare} className="w-full" title={<>No conversations match “{search.trim()}”.</>}>
                  Clear the search to see the full list.
                </EmptyState>
              ) : (
                <EmptyState icon={MessageSquare} className="w-full" title="No conversations yet.">
                  Start one with “New”, or inbound replies will appear here as they arrive.
                </EmptyState>
              )}
            </div>
          ) : shownList.map((c) => (
            <ConversationRow
              key={c.key}
              c={c}
              channel={channel}
              isActive={activeKey === c.key}
              outsideFilters={activeOutsideFilters && activeKey === c.key}
              st={stateByKey.get(c.key)}
              {...rowAttention(c)}
              auditScore={c.auditScore}
              siteScore={c.leadId ? crawlByLeadId.get(c.leadId)?.siteScore ?? null : null}
              siteWebsite={c.leadId ? leadByIdForState.get(c.leadId)?.website ?? null : null}
              hookDueMode={hookDueMode}
              hookChecked={!!c.leadId && hookSelected.has(c.leadId)}
              bulkMode={bulkMode}
              bulkChecked={bulkSelected.has(c.key)}
              saving={savingStatusKey === c.key}
              listStageOf={listStageOf}
              onOpen={openConversation}
              toggleHookSelect={toggleHookSelect}
              toggleBulkSelect={toggleBulkSelect}
              handleSetStatus={setStatusFromRow}
              clockTick={clockTick}
            />
          ))}
          {filteredList.length > listLimit && (
            <button type="button" onClick={() => setListLimit((n) => n + LIST_PAGE)} className="mx-2 my-2 rounded-md border border-border/60 py-2 text-xs font-medium text-muted-foreground hover:bg-muted/50">
              Show {Math.min(LIST_PAGE, filteredList.length - listLimit)} more ({listLimit} of {filteredList.length} shown)
            </button>
          )}
        </Card>

        {/* Thread + reply */}
        <Card className={cn('min-w-0 flex-col overflow-hidden md:flex md:h-full', active ? 'flex h-[calc(100dvh-10.5rem)]' : 'hidden')}>
          {!active ? (
            <div className="flex flex-1 flex-col items-center justify-center text-muted-foreground">
              <MessageSquare className="mb-2 h-7 w-7 opacity-30" />
              {/* A linked (?c=) conversation that is not here once the Inbox has loaded: reassigned away,
                  archived or removed. Said plainly, never a blank pane. */}
              {activeKey && !isLoading ? (
                <>
                  <p className="text-sm font-medium text-foreground">This conversation is no longer in your Inbox</p>
                  <p className="mt-1 max-w-xs text-center text-xs">It may have been reassigned to someone else, archived or removed.</p>
                  <Button size="sm" variant="outline" className="mt-3" onClick={() => setActiveKey(null)}>Back to the list</Button>
                </>
              ) : <p className="text-sm">Select a conversation</p>}
            </div>
          ) : (
            <>
              {/* Thread header */}
              {/* ⛔ TWO LINES, NAME FIRST (2026-09-27): the business name and the window state own the
                  top line and never give way; the status pills and the tools share the second, the
                  tools wrapping under the pills on a narrow screen rather than squeezing the name. */}
              <div className="space-y-0.5 border-b border-border px-3 py-1.5">
                <div className="flex min-w-0 items-center gap-2">
                  <button type="button" onClick={() => setActiveKey(null)} className="-ml-1 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md hover:bg-muted md:hidden" aria-label="Back to all conversations">
                    <ArrowLeft className="h-5 w-5" />
                  </button>
                  <p className="flex min-w-0 items-center gap-1 text-sm font-semibold">
                    <span className="truncate">{active.unassigned ? `Unassigned · +${active.phone}` : active.label}</span>
                  </p>
                  {/* ⛔ THE STAR IS THE ONE INTEREST MARK (2026-09-30, Paul: keep the star, drop the green badge
                      that repeated it). It is also the toggle, for both roles, through lead_mark_interested
                      (History records Starred / Unstarred). The Interested filter, metrics and stored state
                      are unchanged. */}
                  {!active.unassigned && active.leadId && (
                    <button type="button" disabled={starSaving}
                      onClick={() => void toggleStar(active)}
                      title={active.isPotentialWork ? 'Interested — click to remove the star' : 'Mark as interested (star)'}
                      aria-label={active.isPotentialWork ? 'Remove interested star' : 'Mark as interested'} aria-pressed={!!active.isPotentialWork}
                      className="-ml-1 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md hover:bg-muted disabled:opacity-50">
                      <Star className={cn('h-4 w-4', active.isPotentialWork ? 'fill-amber-400 text-amber-500' : 'text-muted-foreground/60')} />
                    </button>
                  )}
                  <span className="ml-auto flex shrink-0 items-center gap-1">
                  {/* The lead's own send hours (both channels): "Their time 21:40 · opens 07:00". Admin: click to set the reply hours. */}
                  {replyStatus && <ReplyWindowChip className="hidden sm:flex" open={replyStatus.open} text={replyStatus.text} onClick={isAdmin ? () => setReplyHoursOpen(true) : undefined} />}
                  {/* window difference: a text has no 24-hour window, so no chip at all. */}
                  {!sms && (win.open ? (
                    <span className="flex shrink-0 items-center gap-1 rounded-full bg-green-500/15 px-2 py-0.5 text-[11px] font-semibold text-green-600 dark:text-green-400">
                      <Clock className="h-3 w-3" /> Window open · ~{win.hoursLeft}h left
                    </span>
                  ) : (
                    <span className="flex shrink-0 items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                      <AlertTriangle className="h-3 w-3" /> Window closed · template only
                    </span>
                  ))}
                  </span>
                  {isAdmin && outreachWin && replyHoursOpen && (
                    <ReplyHoursDialog open={replyHoursOpen} onOpenChange={setReplyHoursOpen} current={sched.replyHours} outreach={outreachWin} onSave={sched.saveReplyHours} />
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  {/* On a phone the name keeps the top line; their time moves down here. */}
                  {replyStatus && <ReplyWindowChip className="sm:hidden" open={replyStatus.open} text={replyStatus.text} onClick={isAdmin ? () => setReplyHoursOpen(true) : undefined} />}
                  {/* ⛔ SAME PILL, SAME STATE, SAME HANDLER as the list pill below — deliberately NOT a
                      second copy. `active` IS the list's own conversation object (conversations.find
                      by activeKey), and handleSetStatus → patchLeadStatus patches `leads` by leadId in
                      useInbox, which `conversations` is derived from. So a change in either place
                      re-renders BOTH from one source of truth; two different statuses for one business
                      is structurally impossible. The spinner keys off the same savingStatusKey. */}
                  <div className="flex min-w-0 items-center gap-1.5">
                    {active.leadId && (
                      savingStatusKey === active.key
                        ? <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />
                        : <PipelineStatusSelect value={active.leadStatus} stage={activeSales.view} onValueChange={(status) => handleSetStatus(active, status)}
                            display={(() => { const sp = rowAttention(active); return <StatusPill pillKey={sp.statusKey} label={sp.statusLabel} tone={sp.statusTone} title={sp.statusTitle} stage={sp.statusStage} />; })()} />
                    )}
                    {/* ⛔ ONE STATUS PILL (2026-10-01, Paul: "its still showing 2 of the same status pills"): the status
                        control above is the one solid pipeline pill; interested is the star — the separate
                        sales-state pill that repeated it ("Replied" beside "Replied") is gone. */}
                    {/* The ONE next action (src/lib/nextActionView.ts), set by a person — shown AND set here (2026-10-02,
                        in place of "Find email": email outreach is not used). "+ Set next action", or the saved
                        action ("Call · Tomorrow"); the shared editor and the one write (lead_set_follow_up). */}
                    {!active.leadId && (() => { const sp = rowAttention(active); return sp.statusKey !== 'stage' ? <StatusPill pillKey={sp.statusKey} label={sp.statusLabel} tone={sp.statusTone} title={sp.statusTitle} stage={sp.statusStage} /> : null; })()}
                    {activeLead && <NextActionEditor lead={activeLead} variant="pill" />}
                    {/* ⛔ THE ONE ATTENTION PILL (2026-10-22): the same pill, same rule, as the list row (src/lib/inboxAttention.ts). */}
                    <EngagementPills reportOpenedAt={active.reportOpenedAt} siteVisitedAt={active.siteVisitedAt} />
                    {/* Interested / Not interested in one tap (Paul, 2026-10-23), in place of the engine score chips: the score is
                        already in the AI VISIBILITY strip below and the list row. Same two writes as the status pill and the star. */}
                    {active.leadId && active.visible && <VisibleTag />}
                    <VideoSentTag at={videoSentAtInThread(thread as unknown as Parameters<typeof videoSentAtInThread>[0])} />
                    {active.leadId && (
                      <span className="inline-flex items-center gap-1" data-testid="interest-buttons">
                        <Button type="button" size="sm" variant="outline" disabled={starSaving} aria-pressed={!!active.isPotentialWork} onClick={() => void toggleStar(active)}
                          className={cn('h-7 gap-1 px-2 text-xs', active.isPotentialWork && 'border-amber-500/60 bg-amber-500/10 text-amber-700 dark:text-amber-300')} data-testid="interested-button">
                          <Star className={cn('h-3.5 w-3.5', active.isPotentialWork && 'fill-amber-400 text-amber-500')} />Interested
                        </Button>
                        <Button type="button" size="sm" variant="outline" disabled={savingStatusKey === active.key || active.leadStatus === 'not_interested'} aria-pressed={active.leadStatus === 'not_interested'}
                          onClick={() => void handleSetStatus(active, 'not_interested')}
                          className={cn('h-7 gap-1 px-2 text-xs', active.leadStatus === 'not_interested' && 'border-border bg-muted text-muted-foreground')} data-testid="not-interested-button">
                          <XCircle className="h-3.5 w-3.5" />Not interested
                        </Button>
                      </span>
                    )}
                    {/* The status pill already says Queued; this adds only what it cannot — the queue is paused. */}
                    {active.leadStatus === 'queued' && queueState?.paused && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                        <Timer className="h-3 w-3" />Queue paused
                      </span>
                    )}
                    {/* The one Socials line (2026-09-30): the canonical profiles, confirmed vs likely. */}
                    {activeLead && <SocialLinks lead={activeLead} size="xs" />}
                  </div>
                <div className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-1">
                  {/* FULL LEAD DETAILS — opens the SAME rich dialog Outreach uses, as an overlay
                      over Inbox (audit, questionnaire, business info, mark-paid). No navigation:
                      the whole point is to see everything without leaving the thread. */}
                  {active.leadId && (
                    <button type="button" onClick={() => setDetailLeadId(active.leadId)} title="Open the prospect: log a call, scripts, next action, notes, sign-up link" aria-label="Open prospect workspace" className="inline-flex h-7 items-center gap-1 rounded-md border border-primary/40 bg-primary/10 px-2 text-xs font-semibold text-primary hover:bg-primary/20">
                      <ListChecks className="h-3.5 w-3.5" />Prospect
                    </button>
                  )}
                  {/* Run the AI audit WITHOUT leaving the Inbox: confirm → fire the chain's auto-audit
                      path (create-ai-audit + awaiting_audit pitch row → auto-send on completion).
                      Missing type/location → dimmed; click falls back to the wizard. In-flight → spinner. */}
                  {active.leadId && (
                    <button
                      type="button"
                      onClick={fireAuditFromInbox}
                      disabled={auditInFlight}
                      title={auditCopy.title}
                      aria-label="Run AI audit"
                      className={cn(HEADER_ICON_BTN, auditInputsMissing && !auditInFlight && 'opacity-50')}
                    >
                      {auditInFlight ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                    </button>
                  )}
                  {/* Crawl site — free crawlability check + site info, stored on lead_crawl_checks.
                      Not run → runs it; already run → opens the popup; the dot flags an AI-visibility
                      fault (the same signal that gates audit_followup_fault). Same button as the
                      Outreach row. */}
                  {perms.crawlSite && active.leadId && activeLead && (
                    <CrawlCheckButton
                      lead={{ id: activeLead.id, website: activeLead.website }}
                      crawl={crawlByLeadId.get(active.leadId) ?? null}
                      /* No onDone refetch: the button invalidates ['lead-crawls'] itself (the Inbox's
                         website-check read), and a refetch here would start the full Inbox load again. */
                      className="self-center"
                      iconOnly
                      from="inbox"
                    />
                  )}
                  {/* ⛔ REMOVED 2026-09-29 (UI cleanup): the Cold Call Playbook icon — the same script is the
                      Prospect workspace's Scripts tab, one tap from the Prospect button. */}
                  {/* No "CRM" link here: the Prospect button opens the same workspace (2026-09-28 polish). */}
                  {active.leadId && <LeadOwnerControl leadId={active.leadId} />}
                  {/* Sign-up link. Hidden entirely for a lead who has actually paid - same rule as the
                      card: sending an existing client back to checkout wastes their time, and
                      findable-checkout refuses it as already_client anyway.
                      The dot is NOT decoration. It is the only always-visible sign that this lead has
                      no trade stored, which means no baseline can run after they pay and the four-week
                      guarantee cannot be measured. Orange for that; amber for the cosmetic warnings. */}
                  {activeLead && signupLink && !signupLink.paid && (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      aria-label={signupLink.blocking
                        ? `Copy sign-up link. Warning: ${signupLink.warnings.join('; ')}`
                        : 'Copy sign-up link'}
                      title={[
                        signupCopied ? 'Copied' : 'Copy sign-up link',
                        onboardingUrlLabel(activeLead.id, activeLead.business_name),
                        ...(signupLink.warnings.length ? signupLink.warnings.map((w) => `! ${w}`) : []),
                      ].join('\n')}
                      className={cn(HEADER_ICON_BTN, 'relative', signupLink.blocking && 'text-orange-400 hover:text-orange-300')}
                    >
                      {signupCopied ? <Check className="h-4 w-4 text-green-500" /> : <Link2 className="h-4 w-4" />}
                      {signupLink.warnings.length > 0 && (
                        <span
                          aria-hidden="true"
                          className={cn(
                            'absolute right-0.5 top-0.5 h-2 w-2 rounded-full ring-1 ring-background',
                            signupLink.blocking ? 'bg-orange-500' : 'bg-amber-400',
                          )}
                        />
                      )}
                    </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-72">
                      {CLIENT_PAYMENT_PLANS.map((p) => (
                        <DropdownMenuItem key={p} onSelect={() => void copySignupLink(p)} data-testid={'signup-plan-' + p} className="flex flex-col items-start gap-0">
                          <span className="font-semibold">{p === 'complete' ? `${planFullName(p)} (recommended)` : planFullName(p)}</span>
                          <span className="text-xs text-muted-foreground">{planShortLine(p)}</span>
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuContent>
                  </DropdownMenu>
                  )}
                  {/* CLIENT WELCOME PACK — the SAME component the Outreach lead modal renders, so
                      there is exactly one pack code path: it resolves this lead's own audit and calls
                      downloadWelcomePack itself. Only the styling differs (this row is 7x7 icon
                      squares sharing HEADER_ICON_BTN), which is why the class is passed in rather
                      than a second button being written. Label carried by title/aria-label, as every
                      sibling in this row does. */}
                  {/* ⛔ REMOVED 2026-09-29 (UI cleanup): the Welcome pack icon — the same button is in the
                      Prospect workspace's header (admin), where the rest of the client's delivery lives. */}
                  {/* ⛔ THE LESS-USED LINKS LIVE IN ONE "MORE" MENU (2026-09-27, "more conversation, less
                      chrome"): Google Maps (stored URL, else built from place_id), the website, email,
                      the chat in the WhatsApp app (wa.me), and Remove from inbox (sets the lead to
                      Closed — hidden here, stays in Outreach). Same targets and handlers as the icons
                      they replace; the evidence and send tools stay on the row. */}
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button type="button" title="More: Maps, website, email, WhatsApp app, remove" aria-label="More actions" className={HEADER_ICON_BTN}>
                        {removingKey === active.key ? <Loader2 className="h-4 w-4 animate-spin" /> : <MoreHorizontal className="h-4 w-4" />}
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-56">
                      {mapsUrl && (
                        <DropdownMenuItem asChild>
                          <a href={mapsUrl} target="_blank" rel="noreferrer" aria-label="Open in Google Maps"><MapPin className="mr-2 h-4 w-4" />Open in Google Maps</a>
                        </DropdownMenuItem>
                      )}
                      {websiteUrl && (
                        <DropdownMenuItem asChild>
                          <a href={websiteUrl} target="_blank" rel="noreferrer" aria-label="Open website"><Globe className="mr-2 h-4 w-4" />Open the website</a>
                        </DropdownMenuItem>
                      )}
                      {activeLead?.email && (
                        <DropdownMenuItem asChild>
                          <a href={`mailto:${activeLead.email}`} aria-label="Email the business"><Mail className="mr-2 h-4 w-4" /><span className="truncate">Email {activeLead.email}</span></a>
                        </DropdownMenuItem>
                      )}
                      {/* The number moved here from the header line (2026-09-30: the header was crowded). */}
                      <DropdownMenuItem onClick={() => { void navigator.clipboard?.writeText(`+${active.phone}`); toast({ title: 'Number copied', description: `+${active.phone}` }); }} aria-label="Copy the number">
                        <Copy className="mr-2 h-4 w-4" /><span className="tabular-nums">+{active.phone}</span><span className="ml-auto text-[10px] text-muted-foreground">Copy</span>
                      </DropdownMenuItem>
                      {!sms && (
                        <DropdownMenuItem asChild>
                          <a href={`https://wa.me/${active.phone}`} target="_blank" rel="noreferrer" aria-label="Open in WhatsApp app"><MessageCircle className="mr-2 h-4 w-4" />Open in the WhatsApp app</a>
                        </DropdownMenuItem>
                      )}
                      {active.leadId && maySetStatus(perms, 'closed') && (
                        <>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem onClick={() => handleRemoveFromInbox(active)} disabled={removingKey === active.key} aria-label="Remove from inbox" className="text-destructive focus:text-destructive">
                            <Trash2 className="mr-2 h-4 w-4" />Remove from inbox (mark Closed)
                          </DropdownMenuItem>
                        </>
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
                </div>
              </div>

              {/* ⛔ THE REPORT STATE MOVED INTO THE AI VISIBILITY CARD BELOW (2026-09-26). This bar
                  read useInbox's audit cache, which the realtime events it listens for never
                  patch (ai_audits / ai_audit_runs are not in the realtime publication), so it said
                  "No public report yet — run an audit" beside a visible result. The card computes
                  running / preparing / ready / failed from its own poll (hookReportState). The bar
                  keeps only the follow-up actions and renders only when one applies. */}
              {active.leadId && (hookState.hookSent.has(active.key) || hookState.eligible.has(active.key) || contactState.contactSent.has(active.key) || contactState.eligible.has(active.key)) && (
                <div className="flex items-center gap-2 border-b border-border px-3 py-1.5 text-[11px]">
                  {/* hook_followup — report sent, went quiet 3+ days. Right-aligned so it reads as a
                      follow-up action on the report, not part of the copy/open controls. */}
                  {hookState.hookSent.has(active.key) ? (
                    <span className="ml-auto italic text-muted-foreground">Hook follow-up sent</span>
                  ) : hookState.eligible.has(active.key) ? (
                    <button
                      type="button"
                      onClick={() => { setHookName(''); setHookOpen(true); }}
                      className="ml-auto inline-flex items-center gap-1 rounded-md border border-border px-2 py-0.5 font-medium text-foreground transition-colors hover:bg-muted"
                    >
                      <MessageCircle className="h-3 w-3" /> Send hook follow-up
                    </button>
                  ) : null}
                  {/* contact_followup — opener got no reply, no report yet. Mutually exclusive with the
                      hook button above (hook needs a report; this needs none), so only one shows. */}
                  {contactState.contactSent.has(active.key) ? (
                    <span className="ml-auto italic text-muted-foreground">Contact follow-up sent</span>
                  ) : contactState.eligible.has(active.key) ? (
                    <button
                      type="button"
                      onClick={() => setContactOpen(true)}
                      className="ml-auto inline-flex items-center gap-1 rounded-md border border-border px-2 py-0.5 font-medium text-foreground transition-colors hover:bg-muted"
                    >
                      <MessageCircle className="h-3 w-3" /> Send contact follow-up
                    </button>
                  ) : null}
                </div>
              )}

              {/* AI visibility: the lead's hook audit (3 questions × ChatGPT + Google AI) and its report
                  state. Compact by default; "Run new 3 × 2 audit" never queues a pitch. */}
              {active.leadId && <HookVisibilityCard leadId={active.leadId} onRunNew={startHookRerun} runNewBusy={hookRerunBusy}
                afterEngines={<LeadSiteScore leadId={active.leadId} website={activeLead?.website ?? null} />} />}

              {/* NEED FROM THIS CLIENT (from Paid Client → Contact client): internal, never sent. */}
              {active.leadId && needFor && active.leadId === needFor.leadId && (
                <ClientInfoNeededHelper keys={needFor.keys} contactName={activeLead?.contact_name ?? null} windowOpen={win.open}
                  onDraft={(text) => insertWarmDraft(active.key, text)} onDismiss={dismissNeed} />
              )}

              {/* Messages */}
              <div ref={threadRef} className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
                {thread.length === 0 ? (
                  <p className="py-8 text-center text-xs text-muted-foreground/60">No messages yet — send the first below.</p>
                ) : thread.map((m) => {
                  const templateSnapshot = m.message_type === 'template' ? parseTemplateSnapshot(m.template_snapshot) : null;
                  /* A dashboard template: Meta's words when known, else a "template sent" card (dashboardTranscriptView). */
                  const dashView = m.direction === 'outbound' ? dashboardTranscriptView(m.template_name, templateSnapshot?.body ?? m.body) : null;
                  return (
                  <div key={m.id} className={cn('flex', m.direction === 'outbound' ? 'justify-end' : 'justify-start')}>
                    <div className={cn('max-w-[78%] rounded-2xl px-3 py-2 text-sm',
                      m.direction === 'outbound' ? 'bg-primary/90 text-primary-foreground' : 'bg-muted')}>
                      {dashView ? <DashboardTemplateBubble view={dashView} />
                        : m.direction === 'outbound' && templateSnapshot
                        ? <WhatsAppTemplateMessage snapshot={templateSnapshot} />
                        : isPlayableVoice(m) ? null
                        : <p className="whitespace-pre-wrap break-words"><PreviewLinkedText text={bubbleReadable(m) || templateLabel(m.template_name)} /></p>}
                      {showsAttachment(m) && <MessageMedia message={m} />}
                      <div className={cn('mt-0.5 flex items-center gap-1 text-[10px]',
                        m.direction === 'outbound' ? 'text-primary-foreground/70' : 'text-muted-foreground')}>
                        <span>{relTime(m.created_at)}</span>
                        {m.message_type === 'template' && <span>· template</span>}
                        {m.direction === 'outbound' && m.sent_by_ai === true && (
                          <span className="inline-flex items-center gap-0.5 font-semibold" data-testid="sent-by-ai"
                            title="The AI sent this reply by itself (AI handles replies, automatic sending)."><Sparkles className="h-2.5 w-2.5" />{SENT_BY_AI_LABEL}</span>
                        )}
                        {m.direction === 'outbound' && (
                          <span>· {m.status === 'simulated' ? 'simulated' : m.status === 'failed' ? '⚠ failed' : m.status}</span>
                        )}
                      </div>
                      {m.direction === 'outbound' && m.status === 'failed' && (
                        <SendErrorNote channel={channel} parts={messageErrorParts(m)} className="mt-0.5 block font-medium text-primary-foreground/90" />
                      )}
                    </div>
                  </div>
                ); })}
                {/* Queued for their send hours — after the sent messages, oldest first (they go in this order). */}
                {activeScheduled.map((r) => (
                  <ScheduledSendBubble key={r.id} row={r}
                    label={r.kind === 'voice' ? (r.body || 'Voice note') : r.body || templateLabel(r.template_name)}
                    onEdit={sched.edit} onCancel={sched.cancel} onRelease={sched.release} />
                ))}
                {/* The AI draft waiting for approval — a bubble where the reply would go (2026-10-22, Paul). Not in a read-only view. */}
                {activeAi && win.open && !readOnlyView && (
                  <AiDraftBubble row={activeAi} busy={aiBusy} editedInBox={aiEditedInBox}
                    onApprove={() => void approveAiDraft()} onReject={() => void discardAiDraft()} onRegenerate={() => void regenerateAiDraft()}
                    onEditInBox={editAiDraftInBox} onStopAutoSend={() => void stopAiAutoSend()} />
                )}
              </div>

              {/* Reply box */}
              {readOnlyView ? (
                <div className="border-t border-border p-3 text-xs text-muted-foreground" data-testid="inbox-read-only-note">
                  Read-only — this is {viewedName} inbox. Use <span className="font-medium text-foreground">Assign to me</span> above to take this lead and reply.
                </div>
              ) : (
              <div className="border-t border-border p-2.5">
                {/* AI HANDLES REPLIES: the hand-over note (Needs you with no draft, a stop, a template) for this conversation. A written
                    draft is the bubble in the thread above. Never sends by itself. */}
                {activeAi && !rowSendable(activeAi) && (
                  <div className="mb-2">
                    <AiDraftPanel row={activeAi} busy={aiBusy} onDiscard={() => void discardAiDraft()} onMarkOptedOut={() => void markAiOptedOut()}
                      onGoodbye={win.open ? () => insertWarmDraft(active.key, OPT_OUT_GOODBYE) : undefined} />
                  </div>
                )}
                {win.open ? (
                  <div className="space-y-2">
                    {/* ⛔ ONE TOOLS ROW (2026-09-27): the reply helpers used to stack three rows high
                        above the composer. They now share one wrapping row — the draft helper, quick
                        reply, the voice-note script and the template toggle — each still one click. */}
                    <div className="flex flex-wrap items-center gap-1.5">
                    {/* Research & draft reply — only once they have replied and a lead is linked. It
                        writes a DRAFT into the composer below; it never sends (WarmReplyAssistant). */}
                    {/* WhatsApp: "Draft reply" is fn ai-reply-drafts (the fact sheet + the move picker, 2026-10-20). The SMS tab keeps
                        the older helper (ai-replies difference). */}
                    {aiOn && active.leadId && active.lastInboundAt && (
                      <AiDraftButton busy={aiDrafting} hasDraft={!!activeAi?.draft_text} onDraft={() => void draftAiReply()} />
                    )}
                    {!aiOn && active.leadId && active.lastInboundAt && (
                      <div className="min-w-0">
                      <WarmReplyAssistant
                        key={active.key}
                        leadId={active.leadId}
                        phone={active.phone}
                        windowOpen
                        stage={warmStage(thread).stage}
                        getReadable={() => readableOutbound(thread)}
                        getComposerText={() => getDraft(draftsRef.current, active.key)}
                        onDraft={(draft) => insertWarmDraft(active.key, draft)}
                      />
                      </div>
                    )}
                    {/* ⛔ KEYED BY CONVERSATION (+ the insert seed), so switching thread REMOUNTS it:
                        the outgoing instance flushes its draft under its own key on unmount and the
                        incoming one seeds from the new thread's draft. That is what stops a
                        half-typed message following you into someone else's conversation. */}
                    {/* ⛔ VOICE NOTES LIVE ONLY IN THIS OPEN-WINDOW BRANCH, and only on a thread linked to a
                        lead (the server resolves the recipient from the lead). Keyed by conversation
                        like the composer, so switching thread discards a recording in progress. The
                        text composer is HIDDEN while the recorder has the row — still mounted, so a
                        half-typed reply is exactly where it was when the voice note is sent or deleted. */}
                    {/* Voice-note script — prominent in the OPEN window, beside the recorder: text for Paul to
                        read out when he records. Never sends. Closed-window threads do not get one. */}
                    {!sms && active.leadId && <VoiceNoteScriptButton key={active.key} leadId={active.leadId} prominent />}
                    {/* Saved replies (2026-11-25, src/lib/researchTemplates.ts): put fixed words in the box. Never sends; a reply with
                        {{blanks}} left is refused by doSend. The opt-out goodbye does not record the opt-out: Mark opted out does. */}
                    {savedRepliesFor(activeReportStyle).map((r) => (
                      <Button key={r.id} type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs text-muted-foreground"
                        data-testid={`saved-reply-${r.id}`} title={r.text} onClick={() => insertWarmDraft(active.key, r.text)}>
                        {r.label}
                      </Button>
                    ))}
                    <span className="flex-1" />
                    {/* Approved WhatsApp templates. In the
                        window they are optional, so they open on demand; outside it they always show. */}
                    <Button type="button" variant="ghost" size="sm" className="h-7 gap-1 px-2 text-xs text-muted-foreground"
                      onClick={() => setTemplatesOpen((v) => !v)} aria-expanded={templatesOpen}>
                      <FileText className="h-3.5 w-3.5" /> {templatesOpen ? 'Hide templates' : inWindowWa ? 'Use a template' : 'Send a template'}
                    </Button>
                    </div>
                    {/* ⛔ THE ROW BELONGS TO ONE THING AT A TIME: text, a voice note, or a staged file.
                        The recorder and the paperclip each HIDE the others while they hold it (still
                        mounted, so a half-typed reply survives). Both are keyed by conversation: a
                        thread switch drops a recording or a staged file, so neither can be sent into
                        the wrong conversation. */}
                    {inWindowWa && freeTextOf?.key === active.key && (
                      <div className="flex items-center gap-2 rounded-md border border-emerald-600/30 bg-emerald-50/60 px-2 py-1 text-[11px] dark:bg-emerald-950/20" data-testid="composer-free-text-marker">
                        <MessageSquareText className="h-3.5 w-3.5 shrink-0 text-emerald-700 dark:text-emerald-400" />
                        <span className="min-w-0 flex-1">From the “{pickerLabel(freeTextOf.template)}” template. It goes as a normal message{freeTextOf.withVideo ? ' with the video (these words as its caption)' : ''} and counts as that template.</span>
                        <button type="button" className="shrink-0 text-muted-foreground underline-offset-2 hover:underline" onClick={() => setFreeTextOf(null)}>Remove</button>
                      </div>
                    )}
                    <div className="flex min-w-0 items-end gap-2">
                      <div className={cn('min-w-0 flex-1', (voiceActive || attachActive) && active.leadId && 'hidden')}>
                        <InboxComposer
                          key={`${active.key}:${composerSeed}`}
                          convKey={active.key}
                          initialText={text}
                          sending={sending}
                          onPersist={persistDraft}
                          onSend={(bodyText) => doSend(false, bodyText, { marker: freeTextOf })}
                          queueHint={queueHint}
                          typingPhone={active.phone}
                          onTyping={markTyping}
                          onPasteFile={!sms && active.leadId && replyOpen ? pasteFile : undefined}
                        />
                      </div>
                      {/* Files are never queued: outside their send hours the paperclip is not offered (the server refuses it too). */}
                      {!sms && active.leadId && replyOpen && (
                        <div className={cn('contents', voiceActive && '[&>*]:hidden')}>
                          <AttachmentPicker key={active.key} ref={attachRef} disabled={sending} onActiveChange={setAttachActive} onSend={sendAttachment} />
                        </div>
                      )}
                      {!sms && active.leadId && (
                        <div className={cn('contents', attachActive && '[&>*]:hidden')}>
                          <VoiceNoteRecorder
                            key={active.key}
                            disabled={sending}
                            onActiveChange={setVoiceActive}
                            onSend={sendVoiceNote}
                            sendVerb={sendVerb(replyOpen)}
                          />
                        </div>
                      )}
                    </div>
                    {sms && <p className="text-[11px] text-muted-foreground" data-testid="sms-cost-note">About {costWords(CHANNEL_COST_GBP.sms)} a text segment. No 24-hour window. Links go only through templates.</p>}
                    {templatesOpen && (
                      <div className="border-t border-border/60 pt-2">
                        <p className="mb-1 text-[11px] text-muted-foreground">{sms ? 'Or send a template (the same wording as WhatsApp):' : 'Or use an approved WhatsApp template’s wording:'}</p>
                        {templatePicker}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-2">
                    {active.leadId && active.lastInboundAt && (
                      <WarmReplyAssistant
                        key={active.key}
                        leadId={active.leadId}
                        phone={active.phone}
                        windowOpen={false}
                        stage={warmStage(thread).stage}
                        getReadable={() => ({})}
                        getComposerText={() => ''}
                        onDraft={() => undefined}
                      />
                    )}
                    <p className="text-[11px] text-muted-foreground">
                      Outside the 24h window — free text, files and voice notes aren’t allowed. Send an approved template{active.leadId ? '' : ' (needs a linked lead)'}:
                    </p>
                    {templatePicker}
                  </div>
                )}
              </div>
              )}
            </>
          )}
        </Card>
      </div>

      {/* Inline missing-inputs prompt for the header audit button — the inbox is NEVER left.
          Prefilled from partial lead data; Run writes the values back to the lead
          (search_keyword/search_location, the wizard's write-back convention) then fires the
          audit with the auto-pitch queued. The wizard link stays as a small secondary option. */}
      <Dialog open={auditPromptOpen} onOpenChange={setAuditPromptOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHero
            icon={Sparkles}
            tone="purple"
            title={<>Run audit for {activeLead?.business_name}</>}
            subtitle={<>
              This lead is missing its audit inputs. Fill them in — they're saved to the lead — and
              the audit runs right here (3 auto-generated questions{pitchMayFollowAudit(queueState?.replyRule, channel) ? '; the report pitch auto-sends on completion' : '; nothing is sent to the lead'}).
            </>}
          />
          <div className="space-y-2">
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Business type</label>
              <Input value={promptType} onChange={(e) => setPromptType(e.target.value)} placeholder="e.g. plumber, accountant" />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Town / location</label>
              <Input value={promptLoc} onChange={(e) => setPromptLoc(e.target.value)} placeholder="e.g. Wisbech" />
            </div>
          </div>
          <DialogFooter className="flex-col sm:flex-row sm:justify-between gap-2">
            <Button variant="ghost" size="sm" className="text-xs text-muted-foreground" onClick={() => { setAuditPromptOpen(false); navigate(`/ai-audit?leadId=${active?.leadId}`); }}>
              Open full audit page instead
            </Button>
            <Button size="sm" onClick={runAuditFromPrompt} disabled={!promptType.trim() || !promptLoc.trim()}>
              <Sparkles className="mr-1.5 h-4 w-4" /> Run audit
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Hook follow-up confirm — preview the exact message, prompt for a first name if the lead
          has none (saved to the lead before sending), then fire hook_followup. One per lead, both
          here (the button hides once sent) and on the server (pitchEverSent). */}
      <Dialog open={hookOpen} onOpenChange={setHookOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHero
            icon={Send}
            tone="blue"
            title={<>Send hook follow-up to {activeLead?.business_name}</>}
            subtitle={<>For a lead who got the report and went quiet ({HOOK_FOLLOWUP_MIN_DAYS}+ days, no reply). One per lead — it can’t be sent twice.</>}
          />
          <div className="space-y-2">
            {!hookExistingFirst && (
              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground">Their first name — optional (leave blank to send “Hi there”; if you enter one it’s saved to the lead)</label>
                <Input value={hookName} onChange={(e) => setHookName(e.target.value)} placeholder="e.g. Ronnie" />
              </div>
            )}
            <div className="whitespace-pre-wrap rounded-xl bg-muted/40 px-3 py-2 text-[11px] ring-1 ring-inset ring-border/50">
              {hookFollowupBody(hookEffectiveFirst, activeLead?.business_name ?? '')}
            </div>
          </div>
          <DialogFooter className="gap-2 sm:justify-end">
            <Button variant="ghost" size="sm" onClick={() => setHookOpen(false)}>Cancel</Button>
            <Button size="sm" disabled={hookSending} onClick={() => void sendHookFollowup()}>
              {hookSending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Send className="mr-1.5 h-4 w-4" />} Send it
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Contact follow-up confirm — the earlier-stage nudge (opener got no reply, no report yet).
          One variable ({{1}} = business name), no first-name prompt. One per lead (server + button). */}
      <Dialog open={contactOpen} onOpenChange={setContactOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHero
            icon={Send}
            tone="blue"
            title={<>Send contact follow-up to {activeLead?.business_name}</>}
            subtitle={<>For a lead who got the opener and never replied ({CONTACT_FOLLOWUP_MIN_DAYS}+ days), with a report already generated and ready to send the moment they reply. One per lead — it can’t be sent twice.</>}
          />
          <div className="whitespace-pre-wrap rounded-xl bg-muted/40 px-3 py-2 text-[11px] ring-1 ring-inset ring-border/50">
            {contactFollowupBody(activeLead?.business_name ?? '')}
          </div>
          <DialogFooter className="gap-2 sm:justify-end">
            <Button variant="ghost" size="sm" onClick={() => setContactOpen(false)}>Cancel</Button>
            <Button size="sm" disabled={contactSending} onClick={() => void sendContactFollowup()}>
              {contactSending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Send className="mr-1.5 h-4 w-4" />} Send it
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Bulk hook-follow-up QUEUE confirm — shows the count BEFORE anything is written, so a wave of
          hundreds is never one accidental click. Queues (marker column); the queue paces the sends. */}
      {/* ══ BULK SEND CONFIRM ═══════════════════════════════════════════════════════════════════════
          These messages go to real businesses the instant this is pressed and cannot be recalled,
          so the dialog states the three facts that decide it: WHICH template, HOW MANY, and WHO IS
          BEING SKIPPED and why. The skipped list is spelled out rather than counted — "12 skipped"
          is how you send to the wrong twelve and never find out. */}
      <Dialog open={bulkConfirm} onOpenChange={(o) => { if (!bulkBusy) setBulkConfirm(o); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHero
            icon={Send}
            tone="amber"
            title={<>
              Send “{WHATSAPP_TEMPLATES.find((t) => t.value === bulkTemplate)?.label ?? bulkTemplate}” to {bulkChecking ? bulkPlan.send.length : bulkChecked.ready.length} business{(bulkChecking ? bulkPlan.send.length : bulkChecked.ready.length) === 1 ? '' : 'es'}?
            </>}
            subtitle={<>
              {sms && isColdSmsTemplate(bulkTemplate)
                ? <>They are added to the <strong>text queue</strong> and go out one at a time, paced — nothing is sent now.</>
                : <>They go out <strong>now</strong>, one after another — not through the daily queue.
              Everyone here has already replied to you, so this is a continuation, not cold outreach.</>}
              A business that has already had this template will be refused by the server and listed
              afterwards, not sent it twice.
            </>}
          />
          <div className="max-h-56 space-y-3 overflow-y-auto text-xs">
            {/* Checked by the server in dry-run mode before anything is sent (runBulkChecks). */}
            {bulkChecked.pending.length > 0 && (
              <p className="flex items-center gap-1.5 text-muted-foreground" data-testid="bulk-checking">
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> Checking each one with the server first (nothing is sent)… {bulkPlan.send.length - bulkChecked.pending.length}/{bulkPlan.send.length}
              </p>
            )}
            {/* Free or paid (2026-11-16): from each lead's own dry run — window open = a normal message, closed = the paid template. */}
            {!sms && bulkChecked.pending.length === 0 && bulkChecked.ready.length > 0 && (
              <p className="rounded-md border border-border/60 bg-muted/40 px-2 py-1.5 font-medium text-foreground" data-testid="bulk-free-paid">
                {bulkFreePaidLine(bulkChecked.free.length, bulkChecked.paid.length)}
              </p>
            )}
            <SubSection tone="blue" title={<>Checked, will be sent ({bulkChecked.ready.length})</>}>
              <ul className="space-y-0.5 text-muted-foreground">
                {bulkChecked.ready.slice(0, 12).map((t) => <li key={t.key} className="truncate">· {t.label}{!sms && <span className="text-[10px]"> — {bulkChecked.free.includes(t) ? 'free' : 'paid'}</span>}</li>)}
                {bulkChecked.ready.length > 12 && <li>· and {bulkChecked.ready.length - 12} more</li>}
              </ul>
            </SubSection>
            {bulkChecked.refused.length > 0 && (
              <SubSection testId="bulk-refused" tone="red" title={<span className="text-red-700 dark:text-red-300">Would be refused, not sent ({bulkChecked.refused.length})</span>}>
                <ul className="space-y-0.5 text-muted-foreground">
                  {groupSkips(bulkChecked.refused).map((g) => (
                    <li key={g.reason}>· {g.count} — {g.reason} ({g.labels.slice(0, 3).join(', ')}{g.labels.length > 3 ? '…' : ''})</li>
                  ))}
                </ul>
              </SubSection>
            )}
            {bulkPlan.skipped.length > 0 && (
              <SubSection tone="amber" title={<span className="text-amber-700 dark:text-amber-300">Skipped ({bulkPlan.skipped.length})</span>}>
                <ul className="space-y-0.5 text-muted-foreground">
                  {groupSkips(bulkPlan.skipped).map((g) => (
                    <li key={g.reason} className="truncate">· {g.count} — {g.reason} ({g.labels.slice(0, 3).join(', ')}{g.labels.length > 3 ? '…' : ''})</li>
                  ))}
                </ul>
              </SubSection>
            )}
          </div>
          <DialogFooter>
            <Button variant="ghost" size="sm" disabled={bulkBusy} onClick={() => setBulkConfirm(false)}>Cancel</Button>
            {/* Some free, some paid: send only the free ones (nothing paid), or all. */}
            {!sms && !bulkBusy && bulkChecked.pending.length === 0 && bulkChecked.free.length > 0 && bulkChecked.paid.length > 0 && (
              <Button variant="outline" size="sm" disabled={bulkChecking} onClick={() => void runBulkSend(true)} data-testid="bulk-send-free-only">
                Send only the {bulkChecked.free.length} free
              </Button>
            )}
            <Button size="sm" disabled={bulkBusy || bulkChecking || bulkChecked.pending.length > 0 || bulkChecked.ready.length === 0} onClick={() => void runBulkSend()}>
              {bulkBusy
                ? <><Loader2 className="mr-1.5 h-4 w-4 animate-spin" />Sending {bulkProgress.done}/{bulkProgress.total}</>
                : bulkChecked.pending.length > 0 ? 'Checking…' : sms && isColdSmsTemplate(bulkTemplate) ? `Queue ${bulkChecked.ready.length}` : !sms && bulkChecked.free.length > 0 && bulkChecked.paid.length > 0 ? `Send all ${bulkChecked.ready.length}` : `Send ${bulkChecked.ready.length} now`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={hookQueueConfirm} onOpenChange={(o) => { if (!hookQueuing) setHookQueueConfirm(o); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHero
            icon={Clock}
            tone="blue"
            title={<>Queue {hookSelected.size} lead{hookSelected.size === 1 ? '' : 's'} for hook follow-up?</>}
            subtitle={<>
              These are added to the WhatsApp send queue — <strong>nothing sends now</strong>. They pace out one at a
              time within the 120/day cap and the 07:00–21:30 UK window — about {estHookDays(hookSelected.size)} day
              {estHookDays(hookSelected.size) === 1 ? '' : 's'} to clear (shared with your other sends). Each lead is
              re-checked at send time: one per lead, paid customers skipped, only genuine no-reply report leads;
              a blank name sends “Hi there”.
            </>}
          />
          <DialogFooter className="gap-2 sm:justify-end">
            <Button variant="ghost" size="sm" onClick={() => setHookQueueConfirm(false)} disabled={hookQueuing}>Cancel</Button>
            <Button size="sm" onClick={() => void queueHookFollowups()} disabled={hookQueuing || hookSelected.size === 0}>
              {hookQueuing ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : null} Queue {hookSelected.size}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* THE RICH LEAD DIALOG, over Inbox. Same LeadDetailDialog as Outreach (one component, no
          fork); the wrapper mounts useOutreach only while open and reflects a status change back
          onto Inbox's own pill via patchLeadStatus, so the two pages never disagree. */}
      <LeadDetailFromInbox
        leadId={detailLeadId}
        open={!!detailLeadId}
        onOpenChange={(o) => { if (!o) setDetailLeadId(null); }}
        onStatusPatched={patchLeadStatus}
      />
    </div>
  );
};

/* ONE INBOX, TWO CHANNELS (2026-10-09): /inbox is WhatsApp; /inbox?channel=sms is the same component on the SMS channel. */
const Inbox = () => { const channel = useInboxChannel(); return <ConversationInbox key={channel} channel={channel} />; };

export default Inbox;
