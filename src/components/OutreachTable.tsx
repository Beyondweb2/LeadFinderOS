import { useState, useMemo, useEffect, useRef, useCallback, memo } from 'react';
import { isTextableMobile, smsPillOf } from '@/lib/smsStatus';
import { fetchAllRowsParallel } from '@/lib/fetchAllRows';
import type { PhoneFetchStatus } from '@/hooks/useOutreach';
import { isAggregatorUrl } from '@/lib/aggregators';
/* MEASURED audit costs, shared with the market panel and the audit page so no screen quotes a
   different figure. See CLAUDE.md section 8 — these came from actor_cost_usd, not a constant. */
import { AUDIT_EST_USD_PER_QUESTION } from '@/lib/marketView';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { DialogHero } from '@/components/operator/ui';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { 
  Phone, 
  ExternalLink, 
  Search,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  ClipboardCheck,
  Download,
  Trash2,
  RotateCcw,
  Copy,
  CheckCheck,
  Star,
  StickyNote,
  Mail,
  Instagram,
  Facebook,
  Smartphone,
  Globe,
  RefreshCw,
  DatabaseZap,
  Loader2,
  SearchCheck,
  MessageSquare,
  MessageSquareText,
  Upload,
  Eye,
  PhoneOff,
  ThumbsDown,
  PhoneCall,
  X,
  Wand2,
  Settings2,
  Scissors,
  Flower2,
  Wrench,
  CalendarClock,
  SlidersHorizontal,
  Sparkles,
  MapPin,
  Tag,
  Users,
  ScrollText,
  UserMinus,
  Archive,
  UserCheck,
  ShieldAlert,
} from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuCheckboxItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';
import { formatPhoneForWhatsApp } from '@/lib/leadUtils';
import { fetchSuppressedLeadIds } from '@/lib/leadSuppression';
import { classifyLineType } from '@/lib/lineType';
import { templateDestinationRefusal } from '@/lib/whatsAppDestination';
import { toWhatsAppDigits } from '@/lib/waNumber';
import { phoneLabelOf } from '@/lib/findLeadsBulkAdd';
import { pickSiteCheckTargets, runBulkSiteChecks } from '@/lib/bulkSiteCheck';
import { invokeEdge } from '@/lib/edgeInvoke';
import { coldWhatsAppVerdict, statusWhenWhatsAppUnavailable, COLD_NOT_ELIGIBLE_LABEL, marksNoMobile, type ColdNotEligibleReason } from '@/lib/coldWhatsAppEligibility';
import { useCountrySettings } from '@/hooks/useCountrySettings';
import { callableVerdict, inCallQueue, sortByCallable, type CallableVerdict } from '@/lib/callRules';
import { CantCallLine } from '@/components/CantCallLine';
import { marketsOn } from '@/lib/outreachMarkets';
import { useOutreachAttempt } from '@/hooks/useOutreachAttempt';
import { useContactAction } from '@/hooks/useContactAction';
import { useDebouncedCallback } from 'use-debounce';
import { useToast } from '@/hooks/use-toast';
import { useCopiedPhones } from '@/hooks/useCopiedPhones';
import { useIsMobile } from '@/hooks/use-mobile';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import type { SupabaseClient } from '@supabase/supabase-js';
import { OutreachStatusBadge } from './OutreachStatusBadge';
import { WhatsAppStatusBadge } from './WhatsAppStatusBadge';
import { ContactMethodBadge } from './ContactMethodBadge';
import { OneStatusPill } from './PipelineStatusSelect';
import { PipelineStatusSelect } from './PipelineStatusSelect';
import { NextActionEditor } from './NextActionEditor';
import { CSVImportDialog, type CsvImportResult } from './CSVImportDialog';
import { townGated } from '@/lib/townVerdict';
import { auditReadiness, leadReadiness, onlyFeature, summariseReadiness } from '@/lib/leadReadiness';
import { ReadinessSummaryBlock } from '@/components/LeadReadiness';
import { Badge } from '@/components/ui/badge';
import { fetchQueueState, queuedLeadLine } from '@/lib/queueStatus';
import { OutreachMobileCard } from './OutreachMobileCard';
import { LeadEnrichButtons } from './LeadEnrichButtons';
import { SocialLinks, findSocialsForLeads, SOCIAL_BULK_MAX } from './SocialLinks';
import { CrawlCheckButton } from './CrawlCheckButton';
import { SiteScorePill, type SiteIssueLine } from './SiteScoreBadge';
import { SiteRiskPill } from './SiteRiskBadge';
import { wordPressRisk, isLtdOrLlpLead, isYesNoFilter, ukMobileMatches, securityFindingMatches, siteDownMatches, wordPressMatches, type YesNoFilter } from '@/lib/secureSites';
import { SecureSitesFilters } from './SecureSitesFilters';
import { useStoredCompanyTypes } from '@/hooks/useStoredCompanyTypes';
import { siteRiskMatches, SITE_RISK_FILTER_LABELS, type SiteRiskFilter } from '@/lib/siteRisk';
import { websiteCheckFor } from '@/lib/websiteCheck';
import { OpportunityCell, OPPORTUNITY_TITLE } from './OpportunityCell';
import { OPP_GROUPS, OPP_GROUP_LABELS, oppGroupOf, oppSortKey, type OppGroup, type OppResult } from '@/lib/opportunityScore';
import { opportunityForLead } from '@/lib/opportunityForLead';
import { useOpportunityAuditScores, useSuppressedLeadIds } from '@/hooks/useOpportunityInputs';
import { SITE_SCORE_GROUP_LABELS, siteScoreGroupOf, siteScoreSortKey, siteScoreViewFor, type SiteScoreGroup } from '@/lib/siteScore';
import { refreshLeadCrawlsSoon, useLeadCrawls } from '@/hooks/useLeadCrawls';
import { useQueryClient } from '@tanstack/react-query';
import { READY_CAMPAIGN_NAME, READY_TEMPLATE, isReadyCampaign, isReadyToMessage, isWordPressRiskReady, neverMessaged, readySecurityText, scanProgress } from '@/lib/readyToMessage';
import { useMessagedLeadIds } from '@/hooks/useMessagedLeadIds';
import { useConfirmDialog } from '@/hooks/useConfirmDialog';
import { LeadDetailDialog, type LeadStepper, type WorkspaceTabInput } from './LeadDetailDialog';
import { isWhatsAppWorthTrying, whatsAppCapabilityOf } from '@/lib/whatsAppCapability';
import { isDemoLead } from '@/lib/demoLeads';
import { bulkWriteLanded } from '@/lib/bulkWriteResult';
import { isLiveLeadWithoutTrade, OUTREACH_PRESETS, type OutreachPreset } from '@/lib/leadTrade';
import { archiveViewFor, datasetComplete, leadCountLabel, partialResultsSuffix, rowsForArchiveView, visibleWhileLoading, LEAD_LOAD_COMPLETE, type LeadLoadState } from '@/lib/outreachLoad';
import { useQuery } from '@tanstack/react-query';
import { auditMapHasRunning, auditRowState, fetchOutreachAuditMap, outreachAuditMapKey, OUTREACH_AUDIT_MAP_POLL_MS, OUTREACH_AUDIT_MAP_STALE_MS, type LeadAuditState } from '@/lib/outreachAuditMap';
import { nextReadyLead, readyCount, rowCheckState, type RowBatchItem, type RowCheckState } from '@/lib/outreachRowCheck';
import { useOutreachRowScores } from '@/hooks/useOutreachRowScores';
import { AiCheckSummary, OutreachCheckBar } from '@/components/OutreachAiCheck';
import type { SalesCheckView } from '@/hooks/useSalesChecks';
import { HookAuditDialog } from './HookAuditDialog';
/** Module-level so an empty map keeps one identity across renders. */
const EMPTY_AUDIT_MAP: Record<string, LeadAuditState> = {};
import { cn } from '@/lib/utils';
import type { OutreachLead, LeadStatus, NextActionType, Country, ContactMethod, PipelineStatus } from '@/types/outreach';
import { leadStatusLabel, awaitingReplyTooltip } from '@/types/outreach';
import { defaultQueueOpener, isInitialOpener, INITIAL_OPENER_A, INITIAL_OPENER_C } from '@/lib/openerVariant';
import { assignSplit, cryptoRng, evenCounts, NOT_SPLITTABLE, splitProblem, SPLIT_MAX_TEMPLATES, type SplitGroup, type SplitMode } from '@/lib/queueTemplateSplit';
import { REPORT_OFFER_TEMPLATE } from '@/lib/reportOfferTemplate';
import { STALE_OFFER_TEMPLATES } from '@/lib/findableOffer';
import { checkReportOffer, summariseReportOffer, type ReportOfferSummary } from '@/lib/reportOfferCheck';
import { ReportOfferPreviewBox } from '@/components/ReportOfferPreviewBox';
/** What a salesperson can bulk-queue: the approved openers, and the report offer (2026-10-14). */
import { getTemplateSendability } from '@/lib/whatsappTemplates';
import { VIDEO_HOW_IT_WORKS } from '@/lib/videoHowItWorks';
import { useVideoTemplateStatus } from '@/hooks/useVideoTemplateStatus';
import { VideoSentTag } from '@/components/VideoSentTag';
import { GONE_COLD_APPROVED, MANUAL_ONLY_TEMPLATES } from '@/lib/goneCold';
import { useLeadPermissions } from '@/hooks/useLeadPermissions';
import { logDataAccess } from '@/lib/dataAccessLog';
import { maySetStatus } from '@/lib/access';
import { leadRpc, salesQueueOpener } from '@/lib/leadRpc';
import { CALL_CAMPAIGN_EXPLAINER, callCampaignLeads, callCampaignQuestion } from '@/lib/callCampaignGuard';
import { notifyLeadChanged } from '@/lib/leadSync';
import { announceQueueChanged, recordQueueBatch, type QueueSkip } from '@/lib/whatsappQueueView';
import { QUEUE_SKIP_LABEL, REMOVE_FROM_MY_LEADS_EXPLAINER, REMOVE_FROM_MY_LEADS_LABEL, refusalText } from '@/lib/salesCrm';
import { useTeamDirectory } from '@/hooks/useSalesCrm';
import { OwnerFilterSelect } from '@/components/OwnerFilterSelect';
import { CLAIM_BATCH_MAX, contactScopeCheck, crossOwnerHeadline, DEFAULT_OWNER_SCOPE, ownerGroupsLine, ownerScopeExplainer, ownerScopeLabel, OWNER_SCOPE_MINE, OWNER_SCOPE_UNASSIGNED, type OwnerScope } from '@/lib/outreachOwnerScope';
import { NEXT_ACTION_KIND_OPTIONS, NEXT_ACTION_WHEN_OPTIONS, nextActionSortKey, passesNextActionFilter, type NextActionKind, type NextActionWhen } from '@/lib/nextActionView';
import { londonToday } from '@/lib/conversationState';
import { BulkAssignSelect } from '@/components/BulkAssignSelect';
import { OwnerAvatar } from './OwnerBadge';
import { NEXT_ACTION_OPTIONS as CRM_NEXT_ACTION_OPTIONS } from '@/lib/salesCrm';
import { OUTREACH_STATUS_OPTIONS, OUTREACH_STATUS_FILTER_OPTIONS, canonicalFilterValue, isPaidFilterValue, CONTACT_METHOD_OPTIONS, REP_CONTACT_METHOD_OPTIONS, PIPELINE_STATUS_OPTIONS, WHATSAPP_TEMPLATES, PRODUCT_OPTIONS, PRODUCT_UNDECIDED, productOf, sharedPhoneLeadIds, type ProductValue, type StatusFilterValue } from '@/types/outreach';
import { isPaidLead } from '@/lib/leadPayment';
import { useApifyUsage, apifyWarningText } from '@/hooks/useApifyUsage';
import {
  splitAlreadyAudited, oldestFirst, estimateBatchCost, budgetVerdict,
  resolveTake,
} from '@/lib/auditBatchPlan';
import { AUDIT_BULK_JOB_MAX_LEADS, auditLimitsSentence, prospectingRemainingUsd } from '@/lib/auditLimits';
import { APIFY_RESERVE_PCT, POOL_DAILY_CAP_USD } from '@/lib/auditBudget';

/* ⛔ THE LIMITS ARE READ FROM THE CODE THAT ENFORCES THEM (src/lib/auditLimits.ts, auditBudget.ts) —
   never retyped here. bulk-jobs REFUSES a job above AUDIT_BULK_JOB_MAX_LEADS rather than slicing, and the
   rolling-24h prospecting pool is what a big batch meets first. */
const AUDIT_JOB_CAP = AUDIT_BULK_JOB_MAX_LEADS;
const AUDIT_DAILY_CAP_USD = POOL_DAILY_CAP_USD.prospecting;
import { SingleWhatsAppDialog } from '@/components/SingleWhatsAppDialog';
import { SingleSmsDialog } from '@/components/SingleSmsDialog';
import { LeadWhatsAppDialog } from '@/components/LeadWhatsAppDialog';
import { QueueSmsDialog } from '@/components/QueueSmsDialog';
import { TemplatePreviewButton, TemplateSnippet } from '@/components/TemplateWordingPreview';
import { RequestTemplateButton } from '@/components/RequestTemplateButton';
import { CampaignPicker } from '@/components/CampaignPicker';
import { TRADES, tradeSearchWord } from '@/lib/trades';
import { ColdCallPlaybookSheet, COLD_CALL_PLAYBOOK_LABEL } from '@/components/ColdCallPlaybook';
import { useSubscription } from '@/hooks/useSubscription';
import { useOutreachFindEmails, CRAWLABLE_STATUSES_DEFAULT, CRAWL_STATUS_OPTIONS } from '@/hooks/useOutreachFindEmails';
import { crawlButtonLabel } from '@/lib/crawlBatch';
import { isColdOutreachTemplate } from '@/lib/coldOutreach';
import { useAllLoggedContacts } from '@/hooks/useLastLoggedContacts';
import { shownStatusMatches } from '@/lib/statusFilter';
import { contactAgo, isStarred, salesStateOf, type SalesStateView } from '@/lib/leadState';
import { SelectionModeBar } from './SelectionModeBar';
import { runLimited } from '@/lib/runLimited';
import { leadMatchesLocation } from '@/lib/locationFilter';

/** What one group of a split batch reports back (handleQueueForWhatsApp / handleSalesQueue with inSplit). */
interface SplitQueueResult { queued: number; skipped: QueueSkip[]; offerWarn: string }

interface OutreachTableProps {
  leads: OutreachLead[];
  onLeadClick: (lead: OutreachLead) => void;
  onStatusChange: (leadId: string, status: LeadStatus) => void;
  onContactMethodChange?: (leadId: string, method: ContactMethod) => void;
  onPipelineStatusChange?: (leadId: string, status: PipelineStatus) => void | Promise<unknown>;
  onNextActionChange: (leadId: string, action: NextActionType, date?: string) => void;
  onRemoveAll: () => void;
  onArchive?: (leadId: string) => void;
  onArchiveSelected?: (leadIds: string[]) => void;
  onDelete?: (leadId: string) => void;
  onDeleteSelected?: (leadIds: string[]) => void;
  /** Reset = fully wipe (outreach_leads + outreach_history) so the lead is re-addable.
   *  Distinct from onDeleteSelected, which keeps the added-history ledger. */
  onResetSelected?: (leadIds: string[]) => Promise<unknown> | void;
  /** Reset to fresh = server-side delete the lead's generated site + null its enrichment
   *  fields + clear its enrichment_cache. KEEPS the lead, its identity, notes, status,
   *  tracking and history. Ownership-guarded server-side. */
  onResetToFreshSelected?: (leadIds: string[]) => Promise<unknown> | void;
  onBulkStatusChange?: (leadIds: string[], status: LeadStatus) => void;
  onMarkAsInterested?: (leadIds: string[]) => void;
  onRefreshLeads?: () => void;
  /** After a CSV import (the dialog runs import_leads itself): the ids it created / filled in. */
  onImportLeads?: (result: CsvImportResult) => Promise<void> | void;
  onBulkLookupPhones?: (leadIds: string[], onProgress: (current: number, total: number) => void) => Promise<{ updated: number; skipped: number; failed: number; total: number }>;
  showArchiveButton?: boolean;
  isArchiveView?: boolean;
  /** How complete the lead list is (Outreach progressive loading). Absent = complete. */
  leadLoad?: LeadLoadState;
  /** When true, hides status and next action editing (for simplified Outreach CRM view) */
  readOnly?: boolean;
  phoneFetchStatus?: Record<string, PhoneFetchStatus>;
  onRetryPhoneFetch?: (leadId: string) => void;
  /** Called before a contact action. Return true to allow, false to block (show paywall). */
  onContactGated?: (channel: 'call' | 'whatsapp', leadId?: string) => boolean;
  /** Persist enrichment results found via the per-row enrich buttons. */
  onUpdateLead?: (leadId: string, data: Partial<OutreachLead>) => Promise<any>;
  /** Lead-detail modal callbacks (opened on row click) — fold-in of Track Leads. */
  onNotesChange?: (leadId: string, notes: string) => Promise<any> | void;
  onBusinessNameChange?: (leadId: string, name: string) => Promise<any> | void;
  onImageChange?: (leadId: string, imageUrl: string | null) => Promise<any> | void;
  fetchActivities?: (leadId: string) => Promise<any[]>;
  campaignDefaultSaleTypeByLead?: Record<string, string | null>;
  /** Per-lead campaign NAME (built once by the parent). Rendered as a muted sub-line
   *  under the business name — only when showCampaignName is true. */
  campaignNameByLead?: Record<string, string | null>;
  /** Show the campaign sub-line (true only in the "All campaigns" view). */
  showCampaignName?: boolean;
  /** Launch-pad intent (e.g. from the Manage page): open a specific lead's composer
   *  fresh with a chosen template + that barber's /s/ link. */
  launchIntent?: {
    leadId: string;
    /** 'open' just opens the lead's detail modal (for non-messaging next actions, or
     *  email/messenger leads that have no per-lead composer). */
    channel: 'whatsapp' | 'call' | 'open';
    templateContent?: string | null;
    shareLink?: string | null;
    /** 'open' only: the workspace tab to land on ("Run AI audit" opens the call screen). */
    tab?: WorkspaceTabInput;
  } | null;
  /** Called once a launchIntent has been acted on, so the parent can clear it. */
  onLaunchConsumed?: () => void;
  /** The lead's workspace closed (or a launched lead was not found) — the parent drops ?lead=. */
  onDetailClosed?: () => void;
  /** A list opened by a link (Outreach ?show=), shown as a removable pill. */
  preset?: OutreachPreset | null;
  onClearPreset?: () => void;
  /** Create a server-side bulk job (enrich / site_gen / audit) for the given lead ids.
   *  Runs in the bulk-jobs edge function — survives leaving the page. */
  onBulkJob?: (type: 'enrich' | 'audit', leadIds: string[], params?: Record<string, unknown>) => Promise<{ ok: boolean; error?: string }>;
  /** True while a bulk job is queued/running (or being created) — disables new ones. */
  bulkJobActive?: boolean;
  /** Sales: "Run AI audit" over the selection (fn sales-prospect-check judges every lead). */
  onSalesCheck?: (leadIds: string[]) => void;
  /** Why the button is off right now (a batch still starting), or null. */
  salesCheckBlocked?: string | null;
  /** Sales: the rep's newest "Run AI audit" batch (useSalesChecks view) — each row reads its own
   *  item (Waiting / Checking… / failed), the check bar reads the counts and the allowance. */
  salesCheckView?: SalesCheckView | null;
  /** Sales: Stop the open batch (leads not started yet are skipped). */
  onStopSalesCheck?: (batchId: string) => void;
  salesCheckError?: string | null;
  /** Bulk-move the selected leads to a campaign (null = "No campaign"). Single
   *  batched write, owner-RLS scoped. Demo leads are filtered by the caller. */
  onAssignCampaign?: (leadIds: string[], campaignId: string | null) => Promise<boolean> | void;
  /** Sales only: "Remove from my leads" over the selection (sales_remove_leads decides per lead). */
  onRemoveFromMyLeads?: (leadIds: string[]) => Promise<boolean> | void;
  /** Whose leads `leads` already is (src/lib/outreachOwnerScope.ts — the page scoped them before passing them in). */
  ownerScope?: OwnerScope;
  /** Admin only: change the scope. Absent = no owner control (a salesperson). */
  onOwnerScopeChange?: (scope: OwnerScope) => void;
}

const ITEMS_PER_PAGE_DESKTOP = 15;
const ITEMS_PER_PAGE_MOBILE = 10;


/* Don't chase an opener sooner than this. ⛔ MUST match CONTACT_FOLLOWUP_MIN_DAYS in
   supabase/functions/_shared/contact-followup-eligibility.ts — the server re-verifies with the same
   window, so a mismatch would let the UI queue leads the drainer then silently de-queues. */
const CONTACT_FOLLOWUP_MIN_DAYS = 3;

type SortField = 'business_name' | 'status' | 'next_action_date' | 'created_at' | 'tracked' | 'last_contact' | 'site_score' | 'opportunity';
type SortDirection = 'asc' | 'desc';

// Cheap LISTING-level channel signals — derived for free from the stored `website`
// field (no API call, no enrich). "FB/IG (listing)" = the Maps listing's website is
// a Facebook/Instagram link; "has own website" = a real site (not social/booking).
// Honest: these are listing signals, NOT verified socials (those need deep enrich).
const SIGNAL_NON_OWN_DOMAINS = [
  'facebook.com', 'fb.com', 'instagram.com',
  'fresha.com', 'booksy.com', 'treatwell.com', 'vagaro.com', 'styleseat.com',
  'setmore.com', 'gettimely.com', 'squareup.com', 'acuityscheduling.com',
  'linktr.ee', 'linktree.com',
];
function siteDomain(url?: string | null): string {
  if (!url) return '';
  try {
    return new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}
const isFacebookListing = (url?: string | null) => /(?:^|\.)(?:facebook|fb)\.com$/.test(siteDomain(url));
const isInstagramListing = (url?: string | null) => /(?:^|\.)instagram\.com$/.test(siteDomain(url));
const isOwnWebsite = (url?: string | null) => {
  const d = siteDomain(url);
  return !!d && !SIGNAL_NON_OWN_DOMAINS.some((x) => d === x || d.endsWith(`.${x}`));
};

export function OutreachTable({ 
  leads, 
  onLeadClick, 
  onStatusChange,
  onContactMethodChange,
  onPipelineStatusChange,
  onNextActionChange, 
  onRemoveAll,
  onArchive,
  onArchiveSelected,
  onDelete,
  onDeleteSelected,
  onResetSelected,
  onResetToFreshSelected,
  onBulkStatusChange,
  onMarkAsInterested,
  onRefreshLeads,
  onImportLeads,
  onBulkLookupPhones,
  showArchiveButton = true,
  isArchiveView = false,
  leadLoad,
  readOnly = false,
  phoneFetchStatus = {},
  onRetryPhoneFetch,
  onContactGated,
  onUpdateLead,
  onNotesChange,
  onBusinessNameChange,
  onImageChange,
  fetchActivities,
  campaignDefaultSaleTypeByLead,
  campaignNameByLead,
  showCampaignName,
  launchIntent,
  onLaunchConsumed,
  onDetailClosed,
  preset = null,
  onClearPreset,
  onBulkJob,
  bulkJobActive = false,
  onSalesCheck,
  salesCheckBlocked = null,
  salesCheckView = null,
  onStopSalesCheck,
  salesCheckError = null,
  onAssignCampaign,
  onRemoveFromMyLeads,
  ownerScope = DEFAULT_OWNER_SCOPE,
  onOwnerScopeChange,
}: OutreachTableProps) {
  const { toast } = useToast();
  const { settings: countrySettings } = useCountrySettings();
  const waMarkets = marketsOn(countrySettings, 'whatsapp');
  const smsMarkets = marketsOn(countrySettings, 'sms');
  /* ⛔ THE ONE GATE (src/lib/outreachLoad.ts). Select all, every bulk action, CSV, the Paid filter and
     the shared-phone count need the WHOLE list; until it has finished loading they are off — the
     toolbar sits in a disabled fieldset and each handler refuses on its own as well. */
  const loadState = leadLoad ?? LEAD_LOAD_COMPLETE(leads.length);
  const listComplete = datasetComplete(loadState);
  const needsFullList = (): boolean => {
    if (listComplete) return false;
    toast({ title: 'Still loading the rest of the leads', description: 'This works on the whole list, so it unlocks when every lead has loaded.' });
    return true;
  };
  /* ⛔ ONE TABLE, BOTH ROLES (2026-09-27). `perms` (src/lib/access.ts) hides only the admin, system,
     enrichment and delivery controls from a salesperson; everything that works or closes a lead
     stays. Presentation only — a salesperson's rows come from the sales_leads view and every change
     they make goes through the ownership-checked lead functions (useOutreach → src/lib/leadRpc.ts). */
  const perms = useLeadPermissions();
  const team = useTeamDirectory();
  /* An initial opener is refused only while Meta has not approved it — there is no selected opener. */
  const openerBlocked = (t: string) => (isInitialOpener(t) || t === VIDEO_HOW_IT_WORKS) && !getTemplateSendability(t, { shareToken: null }, {}).ok;
  /* video_how_it_works: Meta's live answer, shown beside it in the picker (it blocks above until APPROVED). */
  const videoStatus = useVideoTemplateStatus();
  /* gone_cold (src/lib/goneCold.ts): manual, one lead at a time — never queued. Shown greyed with why. */
  const manualOnly = (t: string) => MANUAL_ONLY_TEMPLATES.has(t);
  const { isPhoneCopied, markMultipleAsCopied } = useCopiedPhones();
  const isMobile = useIsMobile();
  const ITEMS_PER_PAGE = isMobile ? ITEMS_PER_PAGE_MOBILE : ITEMS_PER_PAGE_DESKTOP;
  const { user } = useAuth();
  const { isAdmin, role } = useSubscription();
  /* ⛔ The "Needs info" row tag and its fix popup are GONE (Paul, 2026-10-17). leadReadiness is still read by the
     bulk audit's "will be skipped" list below — nothing else on this table. */
  // Newest crawl check per lead → the per-row Crawl-site button (same rows the Inbox reads).
  const { crawlByLeadId } = useLeadCrawls();
  const queryClient = useQueryClient();
  /* Opportunity score inputs (useOpportunityInputs.ts): stored audit scores + the opt-out list. Computed once per lead. */
  const { auditByLead: oppAudits } = useOpportunityAuditScores();
  const oppLeadIds = useMemo(() => leads.map((l) => l.id), [leads]);
  const oppSuppressed = useSuppressedLeadIds(oppLeadIds, listComplete);
  const oppByLeadId = useMemo(() => {
    const m = new Map<string, OppResult>();
    for (const l of leads) {
      m.set(l.id, opportunityForLead({
        website: l.website, phone: l.phone, country: l.country, status: l.status, suppressed: oppSuppressed?.has(l.id) ?? false,
        hasGoogleListing: !!(l.place_id || l.google_maps_url), reviewCount: l.review_count ?? null, rating: l.rating ?? null,
      }, crawlByLeadId.get(l.id), oppAudits?.get(l.id) ?? null));
    }
    return m;
  }, [leads, crawlByLeadId, oppAudits, oppSuppressed]);
  /* The Website hover's issue list (2026-11-17): every issue the lead's ONE website check found, critical (the check's own "high"
     grade) first, ONLY the checks a client may read (audience 'client' leaves out CLIENT_HIDDEN_KINDS). null = no list to show. */
  const siteIssuesByLeadId = useMemo(() => {
    const m = new Map<string, SiteIssueLine[]>();
    for (const l of leads) {
      const crawl = crawlByLeadId.get(l.id);
      if (!crawl) continue;
      const v = websiteCheckFor(crawl, { website: l.website, audience: 'client' });
      if (!v.summary || v.state === 'unreadable') continue;
      m.set(l.id, [...v.serious, ...v.minor].map((i) => ({ title: i.title, critical: i.severity === 'high' })));
    }
    return m;
  }, [leads, crawlByLeadId]);
  const [playbookLeadId, setPlaybookLeadId] = useState<string | null>(null);
  // Bulk AI-audit question-count + cost-confirm dialog. Count range mirrors the server's
  // HARD 3..5 clamp (default 3) — unified across wizard/bulk/auto-chain.
  const [auditDialogOpen, setAuditDialogOpen] = useState(false);
  const [auditQuestionCount, setAuditQuestionCount] = useState<number>(3);
  /* How many to audit THIS run. Empty string = "all eligible" — a blank box must not read as 0 and
     silently disable the button. Held as a string so the input can be cleared while typing. */
  const [auditTakeInput, setAuditTakeInput] = useState<string>('');
  /* OFF by default: a business with no website is a different product with a different opening, and
     auditing one buys an answer we already know — Gemini cannot name a business it has nothing of to
     read (measured: MK Plumbing, 0/10 on Gemini). Overridable, because the ChatGPT-via-directories
     number is occasionally worth having. NEVER silent: the count and the saving are both stated. */
  // Per-lead LATEST audit state (mirrors sitesByLead) — drives the upcoming "Run audit" /
  // "Manage" row control. Keyed by lead_id, newest audit first; each entry carries that
  // audit's latest run + its status (pending|running|complete|capped|failed).
  /* The SAME cached read the Outreach page starts on open (src/lib/outreachAuditMap.ts) — it used to
     be an effect here, which only began once every lead had arrived. */
  const { data: auditsByLead = EMPTY_AUDIT_MAP } = useQuery({
    queryKey: outreachAuditMapKey(user?.id),
    queryFn: fetchOutreachAuditMap,
    staleTime: OUTREACH_AUDIT_MAP_STALE_MS,
    enabled: !!user?.id,
    // Only while a row is mid-audit: "Audit running" becomes "Audit complete" without a reload.
    refetchInterval: (q) => (auditMapHasRunning(q.state.data) ? OUTREACH_AUDIT_MAP_POLL_MS : false),
  });
  /* The row's audit popup (HookAuditDialog) — the same Hook Audit panel as the workspace, both roles. */
  const [auditLead, setAuditLead] = useState<OutreachLead | null>(null);
  /* ── THE ROW'S AI CHECK (2026-10-05, src/lib/outreachRowCheck.ts) ── one state per row: the rep's own
     batch item first (Waiting / Checking… / failed), then the audit map (ready / checking). */
  const checkItemByLead = useMemo(() => {
    const m = new Map<string, RowBatchItem>();
    for (const it of salesCheckView?.items ?? []) m.set(it.lead_id, it);
    return m;
  }, [salesCheckView?.items]);
  const rowCheck = useCallback((l: { id: string }): RowCheckState => rowCheckState(auditsByLead[l.id], checkItemByLead.get(l.id)), [auditsByLead, checkItemByLead]);
  /* "Open next ready": the leads opened from the bar this session, per person (a convenience — it decides
     nothing; Start over clears it). */
  const nextOpenedKey = `outreach-next-ready-opened:${user?.id ?? ''}`;
  const [nextOpened, setNextOpened] = useState<Set<string>>(() => new Set());
  useEffect(() => {
    try { const v = JSON.parse(window.sessionStorage.getItem(nextOpenedKey) ?? '[]'); setNextOpened(new Set(Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [])); }
    catch { setNextOpened(new Set()); }
  }, [nextOpenedKey]);
  const saveNextOpened = useCallback((s: Set<string>) => {
    setNextOpened(s);
    try { window.sessionStorage.setItem(nextOpenedKey, JSON.stringify([...s])); } catch { /* storage unavailable — works this visit */ }
  }, [nextOpenedKey]);



  const [searchQuery, setSearchQuery] = useState('');
  const [locationFilter, setLocationFilter] = useState('');
  /* StatusFilterValue, not LeadStatus: the list also carries the Paid sentinel, which is not a
     status (see OUTREACH_STATUS_FILTER_OPTIONS — paid means amount_paid > 0, not payment_received). */
  const [statusFilter, setStatusFilter] = useState<StatusFilterValue | 'all'>('all');
  /* Product is HOW THE PAGE IS CONFIGURED, so it persists like the other filters rather than
     living in the URL (the app-wide rule: the URL is for what you are looking at). */
  /* ⛔ THE PRODUCT AND COUNTRY FILTERS ARE GONE (Paul, 2026-09-30: "I do not need these in the Outreach
     workflow"). They were filters, not sorts. The stored values stay on every lead (product: the bulk
     "Set product" and the pitch; country: WhatsApp number format and the mobile check), and a value an
     old saved state still holds is ignored on restore, so it can never keep hiding leads unseen. Their
     space holds the Next Action filters (the one rule, src/lib/nextActionView.ts) and, for the admin,
     the owner filter. */
  const [naWhen, setNaWhen] = useState<NextActionWhen>('all');
  const [naKind, setNaKind] = useState<NextActionKind>('all');
  /* ⛔ NO OWNER FILTER IN HERE ANY MORE (2026-10-05). Whose leads are shown is the PAGE's owner scope
     (src/lib/outreachOwnerScope.ts): `leads` arrives already cut to it, so nothing below can reach a lead outside
     it, and the old remembered every-owner value can never come back from a saved table state. */
  const [productBusy, setProductBusy] = useState(false);
  /* Off by default: it is a warning about a minority, not a lens Paul works through. */
  const [sharedPhoneOnly, setSharedPhoneOnly] = useState(false);
  const [trackedOnly, setTrackedOnly] = useState(false);
  // Contactability filters (AND-combined, stack with the others). Each matches the
  // SAME stored fields that drive the row icons, so the count is consistent.
  const [hasEmail, setHasEmail] = useState(false);
  const [hasInstagram, setHasInstagram] = useState(false);
  const [hasFacebook, setHasFacebook] = useState(false);
  const [hasWhatsApp, setHasWhatsApp] = useState(false);
  // Hide leads confirmed NOT on WhatsApp (status='no_whatsapp'). A durable hygiene
  // preference, so it's persisted with the rest of the table state (below).
  const [hideNoWhatsApp, setHideNoWhatsApp] = useState(false);
  // Hide leads marked NOT INTERESTED (status='not_interested') — same durable hygiene
  // preference, persisted alongside hideNoWhatsApp so dead leads stay out of the list.
  const [hideNotInterested, setHideNotInterested] = useState(false);
  /* ⛔ LEADS WE CAN'T CALL (2026-11-16, src/lib/callRules.ts callableVerdict): hidden by default behind one grey line (never
     deleted); Show lists them greyed with the reason. Freephone-only leads stay, sorted after mobile / landline leads. */
  const [showCantCall, setShowCantCall] = useState(false);
  const callVerdicts = useMemo(() => new Map<string, CallableVerdict>(), [countrySettings]); // eslint-disable-line react-hooks/exhaustive-deps
  const callOfLead = useCallback((l: OutreachLead): CallableVerdict => {
    const key = `${l.id}|${l.phone ?? ''}|${l.country ?? ''}`;
    let v = callVerdicts.get(key);
    if (!v) { v = callableVerdict(l.phone, l.country, countrySettings); callVerdicts.set(key, v); }
    return v;
  }, [callVerdicts, countrySettings]);
  const cantCallHiddenRef = useRef(0);
  const cantCallHidden = () => cantCallHiddenRef.current;
  /* The Archived view (Filters → Archived). Off = the active working list. Both roles (Paul, 2026-09-28). */
  const [showArchived, setShowArchived] = useState(false);
  /* ⛔ BOTH ROLES WORK AN ACTIVE LIST (Paul, 2026-09-28 — extends the closeout pass's Sales-only rule to
     the admin): archived leads are hidden by default and shown under Filters → Archived, with owner,
     history and contact status intact. Rule: src/lib/outreachLoad.ts rowsForArchiveView. */
  const archiveView = archiveViewFor(!isArchiveView, showArchived);
  // Listing-level signal filters — free (derived from stored website), not verified.
  const [sigWebsite, setSigWebsite] = useState(false);
  /* ⛔ THE INVERSE OF sigWebsite, AND IT IS NOT REDUNDANT. "Has own website" off is not the same
     as "has none" — off means the filter is not applied at all. Without this there is no way to
     SELECT the no-website leads, which is exactly the pile Paul needs to bulk-set to
     product=no_website (68 of them replied before the auto-verdict existed, so nothing will ever
     reach them automatically). */
  const [sigNoWebsite, setSigNoWebsite] = useState(false);
  const [sigFacebook, setSigFacebook] = useState(false);
  const [sigInstagram, setSigInstagram] = useState(false);
  /* Room to improve the website (2026-10-30, siteScore.ts): show only one band or state. A view filter only: it skips nothing
     automatically and changes no send. */
  const [siteGroup, setSiteGroup] = useState<SiteScoreGroup | 'all'>('all');
  /* Site risk (siteRisk.ts): show only high / medium / low / not-checked leads. A view filter only. */
  const [riskFilter, setRiskFilter] = useState<SiteRiskFilter>('all');
  /* Secure sites (2026-12-07, src/lib/secureSites.ts): WordPress yes/no, UK mobile (07) yes/no, Ltd / LLP only. View filters only: nothing is skipped and no send changes. */
  const [secFilter, setSecFilter] = useState<YesNoFilter>('all');
  const [downFilter, setDownFilter] = useState<YesNoFilter>('all');
  const [wpFilter, setWpFilter] = useState<YesNoFilter>('all');
  const [mobileFilter, setMobileFilter] = useState<YesNoFilter>('all');
  const [ltdOnly, setLtdOnly] = useState(false);
  /* READY TO MESSAGE (2026-12-08, src/lib/readyToMessage.ts): campaign "Secure sites – Dec" + UK mobile + Security finding Yes + never messaged. A view only: it queues nothing by itself. */
  const [readyView, setReadyView] = useState(false);
  const { confirm, dialog: confirmDialog } = useConfirmDialog();
  /* WORDPRESS RISK view (2026-12-08): same list, amber tier: WordPress + out-of-date plugin / core a major behind, NOT a Security finding. Exclusive with readyView. */
  const [wpRiskView, setWpRiskView] = useState(false);
  /* "Never messaged" also checks the message tables (2026-12-08): any outbound WhatsApp or SMS counts, not just the lead's own columns. Null until read = nothing shows as ready. */
  const readyCandidateIds = useMemo(() => leads.filter((l) => isReadyCampaign(campaignNameByLead?.[l.id]) && neverMessaged(l)).map((l) => l.id).sort(), [leads, campaignNameByLead]);
  const messagedIds = useMessagedLeadIds(readyCandidateIds);
  const wpRiskCount = useMemo(() => leads.filter((l) => isWordPressRiskReady(l, campaignNameByLead?.[l.id], crawlByLeadId.get(l.id)?.siteRisk, messagedIds)).length, [leads, campaignNameByLead, crawlByLeadId, messagedIds]);
  const secureReadyCount = useMemo(() => leads.filter((l) => isReadyToMessage(l, campaignNameByLead?.[l.id], crawlByLeadId.get(l.id)?.siteRisk, messagedIds)).length, [leads, campaignNameByLead, crawlByLeadId, messagedIds]);
  const storedCompanyTypes = useStoredCompanyTypes(useMemo(() => leads.map((l) => (l as { place_id?: string | null }).place_id ?? '').filter(Boolean), [leads]), ltdOnly);
  /* Opportunity score (2026-11-16, opportunityScore.ts, docs/OPPORTUNITY_SCORE.md): one band at a time, and "Has critical
     website issues". View filters only: team only, nothing is skipped and no send changes. */
  const [oppGroup, setOppGroup] = useState<OppGroup | 'all'>('all');
  const [oppCriticalOnly, setOppCriticalOnly] = useState(false);
  // Lead-detail modal (Track Leads fold-in) — opened on row click.
  const [detailLead, setDetailLead] = useState<OutreachLead | null>(null);
  /** Which workspace tab the popup opens on (the call icon opens Work, where the call is logged). */
  const [detailTab, setDetailTab] = useState<WorkspaceTabInput | undefined>(undefined);
  /* Opened by the Call button: the workspace shows Log a contact expanded (it is collapsed otherwise). */
  const [detailLogContact, setDetailLogContact] = useState(false);
  /* Outreach CALL (2026-10-07): the lead popup arrives with the small number window over it (src/lib/callArrival.ts). */
  const [detailNumberPopup, setDetailNumberPopup] = useState(false);
  /* ⛔ KEEP THE OPEN DETAIL DIALOG POINTED AT THE LIVE LEAD ROW, NOT A FROZEN SNAPSHOT (fixed
     2026-08-18). `detailLead` was set once on row click and never tracked `leads`, so an edit made
     inside the dialog — a delivery-checklist tick especially — neither showed nor ACCUMULATED:
     each toggle spread the stale open-time copy, so every tick silently overwrote the last (RG's
     row ended up with only {remeasure:true}). updateLead replaces the row object in `leads`, so
     re-selecting it by id here picks up every change and the cockpit re-renders fresh. (The Inbox
     mount never had this — it derives the lead from a live leads.find.) */
  useEffect(() => {
    setDetailLead((prev) => (prev ? (leads.find((l) => l.id === prev.id) ?? prev) : prev));
  }, [leads]);
  const [sortField, setSortField] = useState<SortField>('created_at');
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc');
  const [currentPage, setCurrentPage] = useState(1);
  const [rawSelectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  /* ⛔ A TICK CAN NEVER OUTLIVE THE OWNER SCOPE (2026-10-05). `selectedIds` — what every bulk action reads — is the
     ticks INTERSECTED with the leads this table holds, so a lead that left the scope (the admin changed owner,
     the lead was reassigned while ticked) is no longer selected, whatever was ticked before. Changing the scope
     also clears the ticks outright. */
  const scopeLeadIds = useMemo(() => new Set(leads.map((l) => l.id)), [leads]);
  const selectedIds = useMemo(() => {
    for (const id of rawSelectedIds) if (!scopeLeadIds.has(id)) return new Set([...rawSelectedIds].filter((x) => scopeLeadIds.has(x)));
    return rawSelectedIds;
  }, [rawSelectedIds, scopeLeadIds]);
  useEffect(() => { setSelectedIds(new Set()); }, [ownerScope]);
  /** Whose leads the ticked rows are — drives the queue dialog's cross-owner warning. */
  const selectionOwners = useMemo(
    () => contactScopeCheck(leads.filter((l) => selectedIds.has(l.id)), role, user?.id),
    [leads, selectedIds, role, user?.id],
  );
  const memberName = (id: string) => team.byId.get(id)?.display_name ?? null;
  /* "Claim for me" (Unassigned view): only leads still unowned in THIS list, at most CLAIM_BATCH_MAX, after a
     confirmation naming the count. assign_lead is admin-only in the database; it re-checks nothing about contact
     history on purpose — an unowned lead Paul claims is his, whatever happened to it before. */
  const [claimBusy, setClaimBusy] = useState(false);
  const handleClaimSelected = async () => {
    if (needsFullList() || claimBusy || !user?.id) return;
    const ids = leads.filter((l) => selectedIds.has(l.id) && !l.assigned_to_user_id && !isDemoLead(l.id)).map((l) => l.id).slice(0, CLAIM_BATCH_MAX);
    if (!ids.length) { toast({ title: 'Nothing to claim', description: 'Tick unassigned leads first.' }); return; }
    const over = selectedIds.size > CLAIM_BATCH_MAX ? ` (the first ${CLAIM_BATCH_MAX} of the ${selectedIds.size} ticked — press again for more)` : '';
    if (!(await confirm({ title: `Claim ${ids.length} unassigned lead${ids.length === 1 ? '' : 's'} as yours${over}?`, description: 'They move to My leads. Nobody is messaged.', confirmLabel: 'Claim', testId: 'claim-confirm' }))) return;
    setClaimBusy(true);
    let claimed = 0; const refused: string[] = [];
    for (const id of ids) {
      const r = await leadRpc('assign_lead', { _lead_id: id, _to_user_id: user.id });
      if (r.ok) { claimed++; notifyLeadChanged(id); } else refused.push(refusalText(r.error));
    }
    setClaimBusy(false);
    setSelectedIds(new Set());
    toast({ title: claimed ? `Claimed ${claimed} — they are in My leads now` : 'Nothing claimed',
      description: refused.length ? `${refused.length} not claimed: ${[...new Set(refused)].join('; ')}` : undefined,
      variant: refused.length && !claimed ? 'destructive' : undefined });
    onRefreshLeads?.();
  };
  /* Bumped whenever filter STATE is written from outside the inputs (the restore-on-mount effect,
     and Clear all). The search/location inputs are UNCONTROLLED (defaultValue + debounce, for typing
     performance), so a restored or cleared value would otherwise apply to the table while the box
     kept showing its old text — an invisible filter, which reads as "my leads vanished". Keying the
     inputs on this stamp remounts them with the current value. */
  const [filterInputStamp, setFilterInputStamp] = useState(0);
  const [isRecoveringPhones, setIsRecoveringPhones] = useState(false);
  const [recoveryProgress, setRecoveryProgress] = useState<{ current: number; total: number } | null>(null);
  const { logAttempt } = useOutreachAttempt();
  const [showImportDialog, setShowImportDialog] = useState(false);
  // "Reset to fresh" confirm (destructive — deletes the site + wipes enrichment).
  const [resetFreshOpen, setResetFreshOpen] = useState(false);
  const [removeMineOpen, setRemoveMineOpen] = useState(false);
  const [removeMineBusy, setRemoveMineBusy] = useState(false);
  // Bulk WhatsApp-queue template picker (chosen at queue-time).
  const [queueDialogOpen, setQueueDialogOpen] = useState(false);
  /* Unselected by default. This pre-selected WHATSAPP_TEMPLATES[0] = booking_page_intro, the barber
     booking pitch, and line ~2428 applies the choice to EVERY selected lead — so bulk-queueing a
     batch of accountants without touching the dropdown stamped a barber template on all of them.
     Same class of bug as the Inbox picker; '' means not set and the Queue button stays disabled. */
  const [queueTemplate, setQueueTemplate] = useState<string>('');
  /* 2026-11-24 (Paul): opening the dialog pre-picks the short opener for Findable campaigns, or the campaign's own chosen
     opener (src/lib/openerVariant.ts defaultQueueOpener). It is a generic opener with no trade in it, so the barber problem
     above cannot come back. Unreadable campaigns or any LeadFinderOS-style campaign: nothing pre-picked, as before. */
  const openQueueDialog = async () => {
    setQueueDialogOpen(true);
    if (queueTemplate) return;
    const campaignIds = [...new Set([...selectedIds].map((id) => leads.find((l) => l.id === id)?.campaign_id ?? null))];
    const real = campaignIds.filter((c): c is string => !!c);
    let rows: Array<{ id: string; report_style: string | null; default_template: string | null }> = [];
    if (real.length) {
      const { data, error } = await supabase.from('campaigns').select('id, report_style, default_template').in('id', real);
      if (error) return;
      rows = (data ?? []) as unknown as typeof rows;
      if (rows.length < real.length) return;
    }
    const pick = defaultQueueOpener(campaignIds.map((c) => (c ? rows.find((r) => r.id === c) ?? null : null)));
    if (pick) setQueueTemplate((cur) => cur || pick);
  };
  /* The report offer's pre-check for the open dialog's selection (null = not asked / not that template). */
  const [reportOfferPreview, setReportOfferPreview] = useState<ReportOfferSummary | 'checking' | 'failed' | null>(null);
  /* The admin's "Queue across team" confirmation — opened only when the ticked leads span more than one owner. */
  const [crossOwnerConfirmOpen, setCrossOwnerConfirmOpen] = useState(false);
  /* 2026-10-15: leads in a Call campaign get WhatsApp only after this question (src/lib/callCampaignGuard.ts). */
  const [callCampaignConfirm, setCallCampaignConfirm] = useState<{ template: string; count: number; crossOwnerConfirmed: boolean; split?: SplitGroup[] } | null>(null);
  /* 2026-11-29 (Paul): "Split across templates" — 2 or 3 templates, even or set counts, leads dealt out at random
     (src/lib/queueTemplateSplit.ts). The plan is drawn when the confirm step opens and that exact plan is what is queued. */
  const [splitOn, setSplitOn] = useState(false);
  const [splitTemplates, setSplitTemplates] = useState<string[]>(['', '']);
  const [splitMode, setSplitMode] = useState<SplitMode>('even');
  const [splitCounts, setSplitCounts] = useState<number[]>([]);
  const [splitPlan, setSplitPlan] = useState<SplitGroup[] | null>(null);
  const [splitBusy, setSplitBusy] = useState(false);
  const [lastContactedLeadId, setLastContactedLeadId] = useState<string | null>(null);
  // Dialog state for the WhatsApp template page
  const [whatsappDialogLead, setWhatsappDialogLead] = useState<OutreachLead | null>(null);
  /* Text (SMS) — the twin of the WhatsApp button and of Queue WhatsApp (2026-10-09). Opening either writes nothing. */
  const [smsDialogLead, setSmsDialogLead] = useState<OutreachLead | null>(null);
  /* WhatsApp — the same kind of dialog as Text (2026-10-11): the thread, the template picker with a preview, free text. */
  const [waDialogLead, setWaDialogLead] = useState<OutreachLead | null>(null);
  const [queueSmsOpen, setQueueSmsOpen] = useState(false);
  // Launch-pad: template + /s/ link injected into the composer for THIS launch only
  // (cleared on dialog close so a later manual open behaves normally).
  const [launchTemplate, setLaunchTemplate] = useState<string | null>(null);
  const [launchLink, setLaunchLink] = useState<string | null>(null);
  // Optimistic UI state: leadId -> partial overrides
  const [optimisticUpdates, setOptimisticUpdates] = useState<Map<string, Record<string, any>>>(new Map());
  // Track leads contacted during walkthrough (so highlight moves to next business)
  const [walkthroughContactedIds, setWalkthroughContactedIds] = useState<Set<string>>(new Set());

  // Reset walkthroughContactedIds when walkthrough is restarted (replay)
  useEffect(() => {
    const onReset = () => setWalkthroughContactedIds(new Set());
    window.addEventListener('start-walkthrough', onReset);
    return () => window.removeEventListener('start-walkthrough', onReset);
  }, []);

  // Contact action hook: immediate persist, no undo
  const { executeContact } = useContactAction({
    onUpdate: useCallback((leadId: string, updates: Record<string, any>) => {
      setOptimisticUpdates(prev => {
        const next = new Map(prev);
        next.set(leadId, { ...(prev.get(leadId) || {}), ...updates });
        return next;
      });
    }, []),
    onPersisted: useCallback((leadId: string, _channel: 'whatsapp' | 'call') => {
      // Keep optimistic updates (including status) until the leads prop syncs.
      // The useEffect below will clear them when leads catch up.
      // We no longer strip `status` here because leads aren't re-fetched after
      // logAttempt, which caused the status to revert to 'not_contacted'.
    }, []),
  });

  // Clear optimistic updates when the leads prop catches up with the persisted values
  useEffect(() => {
    if (optimisticUpdates.size === 0) return;
    setOptimisticUpdates(prev => {
      const next = new Map(prev);
      let changed = false;
      for (const [leadId, updates] of prev) {
        const lead = leads.find(l => l.id === leadId);
        // If lead now has the status we optimistically set, clear the override
        if (lead && updates.status && lead.status === updates.status) {
          next.delete(leadId);
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [leads, optimisticUpdates]);

  // Keep a ref to current leads for use in callbacks
  const leadsRef = useRef(leads);
  useEffect(() => { leadsRef.current = leads; }, [leads]);

  // Debounced search handlers (200ms)
  const debouncedSearch = useDebouncedCallback((value: string) => {
    setSearchQuery(value);
    setCurrentPage(1);
  }, 200);

  const debouncedLocation = useDebouncedCallback((value: string) => {
    setLocationFilter(value);
    setCurrentPage(1);
  }, 200);

  // When a new lead arrives, always bring the user back to page 1 so it's visible immediately.
  const prevNewestLeadIdRef = useRef<string | null>(null);

  const tableStateKey = user?.id
    ? `leadfinder_outreach_table_state:${user.id}`
    : 'leadfinder_outreach_table_state';
  
  const lastContactedKey = user?.id
    ? `leadfinder_last_contacted:${user.id}`
    : 'leadfinder_last_contacted';

  const highlightLead = (leadId: string) => {
    setLastContactedLeadId(leadId);
    try {
      sessionStorage.setItem(lastContactedKey, leadId);
      localStorage.setItem(lastContactedKey, leadId);
    } catch {
      // ignore
    }
  };

  const forcePage1Key = user?.id
    ? `leadfinder_outreach_force_page1:${user.id}`
    : 'leadfinder_outreach_force_page1';

  // Helper to read from sessionStorage with localStorage fallback
  const readStoredState = () => {
    try {
      // Try sessionStorage first
      let raw = sessionStorage.getItem(tableStateKey);
      // If sessionStorage is empty, try localStorage as fallback
      if (!raw) {
        raw = localStorage.getItem(tableStateKey);
      }
      if (!raw) return null;
      return JSON.parse(raw);
    } catch {
      return null;
    }
  };

  // Helper to write to both storages for redundancy
  const writeStoredState = (state: object) => {
    try {
      const json = JSON.stringify(state);
      sessionStorage.setItem(tableStateKey, json);
      localStorage.setItem(tableStateKey, json);
    } catch {
      // ignore quota errors
    }
  };

  // Restore table state after any reload (e.g. returning from WhatsApp)
  useEffect(() => {
    const parsed = readStoredState();
    if (!parsed) return;

    // If a lead was just added (from Find Leads), always reset to page 1 so it shows immediately.
    let shouldForcePage1 = false;
    try {
      shouldForcePage1 = !!(sessionStorage.getItem(forcePage1Key) || localStorage.getItem(forcePage1Key));
      if (shouldForcePage1) {
        sessionStorage.removeItem(forcePage1Key);
        localStorage.removeItem(forcePage1Key);
      }
    } catch {
      // ignore
    }

    if (typeof parsed.searchQuery === 'string') setSearchQuery(parsed.searchQuery);
    if (typeof parsed.locationFilter === 'string') setLocationFilter(parsed.locationFilter);
    /* Normalised onto the filter list: a state saved before the no-WhatsApp options merged may hold
       'no_whatsapp_needs_sms', which is no longer an option's own value. Without this the Select
       would render blank while still filtering — the control disagreeing with the table. */
    if (typeof parsed.naWhen === 'string' && NEXT_ACTION_WHEN_OPTIONS.some((o) => o.value === parsed.naWhen)) setNaWhen(parsed.naWhen as NextActionWhen);
    if (typeof parsed.naKind === 'string' && NEXT_ACTION_KIND_OPTIONS.some((o) => o.value === parsed.naKind)) setNaKind(parsed.naKind as NextActionKind);
    if (parsed.statusFilter) {
      setStatusFilter(parsed.statusFilter === 'all' ? 'all' : canonicalFilterValue(parsed.statusFilter as StatusFilterValue));
    }
    if (typeof parsed.trackedOnly === 'boolean') setTrackedOnly(parsed.trackedOnly);
    if (typeof parsed.hideNoWhatsApp === 'boolean') setHideNoWhatsApp(parsed.hideNoWhatsApp);
    if (typeof parsed.hideNotInterested === 'boolean') setHideNotInterested(parsed.hideNotInterested);
    // Contactability + listing-signal filter toggles (persisted alongside the rest so
    // they don't reset on navigation while the neighbouring filters survive).
    if (typeof parsed.hasEmail === 'boolean') setHasEmail(parsed.hasEmail);
    if (typeof parsed.hasInstagram === 'boolean') setHasInstagram(parsed.hasInstagram);
    if (typeof parsed.hasFacebook === 'boolean') setHasFacebook(parsed.hasFacebook);
    if (typeof parsed.hasWhatsApp === 'boolean') setHasWhatsApp(parsed.hasWhatsApp);
    if (typeof parsed.sigWebsite === 'boolean') setSigWebsite(parsed.sigWebsite);
    if (typeof parsed.sigNoWebsite === 'boolean') setSigNoWebsite(parsed.sigNoWebsite);
    if (typeof parsed.sigFacebook === 'boolean') setSigFacebook(parsed.sigFacebook);
    if (typeof parsed.sigInstagram === 'boolean') setSigInstagram(parsed.sigInstagram);
    if (isYesNoFilter(parsed.secFilter)) setSecFilter(parsed.secFilter);
    if (isYesNoFilter(parsed.downFilter)) setDownFilter(parsed.downFilter);
    if (isYesNoFilter(parsed.wpFilter)) setWpFilter(parsed.wpFilter);
    if (isYesNoFilter(parsed.mobileFilter)) setMobileFilter(parsed.mobileFilter);
    if (typeof parsed.ltdOnly === 'boolean') setLtdOnly(parsed.ltdOnly);
    if (typeof parsed.riskFilter === 'string' && (parsed.riskFilter === 'all' || parsed.riskFilter in SITE_RISK_FILTER_LABELS)) setRiskFilter(parsed.riskFilter as SiteRiskFilter);
    if (typeof parsed.siteGroup === 'string' && (parsed.siteGroup === 'all' || parsed.siteGroup in SITE_SCORE_GROUP_LABELS)) setSiteGroup(parsed.siteGroup as SiteScoreGroup | 'all');
    if (typeof parsed.oppGroup === 'string' && (parsed.oppGroup === 'all' || parsed.oppGroup in OPP_GROUP_LABELS)) setOppGroup(parsed.oppGroup as OppGroup | 'all');
    if (typeof parsed.oppCriticalOnly === 'boolean') setOppCriticalOnly(parsed.oppCriticalOnly);
    if (parsed.sortField) setSortField(parsed.sortField);
    if (parsed.sortDirection) setSortDirection(parsed.sortDirection);
    if (shouldForcePage1) {
      setCurrentPage(1);
    } else if (typeof parsed.currentPage === 'number' && parsed.currentPage > 0) {
      setCurrentPage(parsed.currentPage);
    }
    // Remount the uncontrolled search/location inputs so they DISPLAY the restored values.
    setFilterInputStamp((v) => v + 1);
    // Restore last contacted lead highlight
    try {
      const last = sessionStorage.getItem(lastContactedKey) || localStorage.getItem(lastContactedKey);
      if (last) setLastContactedLeadId(last);
    } catch {
      // ignore
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tableStateKey]);

  

  // Persist table state to both storages
  useEffect(() => {
    writeStoredState({
      searchQuery,
      locationFilter,
      statusFilter,
      naWhen,
      naKind,
      trackedOnly,
      hideNoWhatsApp,
      hideNotInterested,
      hasEmail,
      hasInstagram,
      hasFacebook,
      hasWhatsApp,
      sigWebsite,
      sigNoWebsite,
      sigFacebook,
      sigInstagram,
      siteGroup,
      riskFilter,
      secFilter,
      downFilter,
      wpFilter,
      mobileFilter,
      ltdOnly,
      oppGroup,
      oppCriticalOnly,
      sortField,
      sortDirection,
      currentPage,
    });
  }, [tableStateKey, searchQuery, locationFilter, statusFilter, naWhen, naKind, trackedOnly, hideNoWhatsApp, hideNotInterested, hasEmail, hasInstagram, hasFacebook, hasWhatsApp, sigWebsite, sigNoWebsite, sigFacebook, sigInstagram, siteGroup, riskFilter, secFilter, downFilter, wpFilter, mobileFilter, ltdOnly, oppGroup, oppCriticalOnly, sortField, sortDirection, currentPage]);

  // Apply optimistic updates to leads for rendering
  const leadsWithOptimistic = useMemo(() => {
    if (optimisticUpdates.size === 0) return leads;
    return leads.map(lead => {
      const updates = optimisticUpdates.get(lead.id);
      if (!updates) return lead;
      return { ...lead, ...updates };
    });
  }, [leads, optimisticUpdates]);

  // Handle WhatsApp button click - open template dialog + count walkthrough contact
  const handleWhatsAppClick = useCallback((lead: OutreachLead) => {
    if (lead.whatsapp_status === 'no') {
      toast({
        description: `${lead.business_name} not on WhatsApp. Try a call.`,
        duration: 3000,
      });
      return;
    }
    if (onContactGated && !onContactGated('whatsapp', lead.id)) return;
    // Auto-fill contact method
    if (onContactMethodChange) onContactMethodChange(lead.id, 'whatsapp' as ContactMethod);
    // Treat opening contact panel as selecting this lead for next walkthrough step
    highlightLead(lead.id);
    // Always emit walkthrough contact event on click (replay-safe)
    window.dispatchEvent(new CustomEvent('demo-checklist-contact'));
    setWalkthroughContactedIds(prev => {
      if (prev.has(lead.id)) return prev;
      const next = new Set(prev);
      next.add(lead.id);
      return next;
    });
    /* ⛔ THE WHATSAPP DIALOG (2026-10-11): it used to jump to the Inbox; it now opens this lead's WhatsApp in a dialog (the
       twin of the Text button). Everything above is unchanged, and the dialog sends through the Inbox's own request
       (sendWhatsAppRequest → send-whatsapp-message). The full conversation is one tap away inside it. */
    setWaDialogLead(lead);
  }, [toast, onContactGated, onContactMethodChange]);

  // Single-row "Generate site": enqueue a DURABLE, server-side site-gen job — the same

  const handleCallClick = useCallback((lead: OutreachLead) => {
    if (onContactGated && !onContactGated('call', lead.id)) return;
    /* ⛔ SALES WORKSPACE V2 (2026-10-05): the tap writes NOTHING. It used to stamp contact_method = 'call' (admin),
       which made Find Leads call an untouched business "Already contacted". Opening the dialler proves nobody
       answered; the logged outcome (lead_log_contact) is the only record of a call. */
    // Always emit walkthrough contact event on click (replay-safe)
    window.dispatchEvent(new CustomEvent('demo-checklist-contact'));
    setWalkthroughContactedIds(prev => {
      if (prev.has(lead.id)) return prev;
      const next = new Set(prev);
      next.add(lead.id);
      return next;
    });
    // Call has no dialog panel, so mark panel as closed immediately
    window.dispatchEvent(new CustomEvent('demo-checklist-contact-panel-closed'));
    highlightLead(lead.id);
    /* ⛔ A TAP ON CALL IS NOT A CALL (Paul, 2026-10-01: "clicking the normal phone number does NOT falsely log a
       call"). It used to run executeContact → an attempt with no outcome AND status initial_contact, so a
       number nobody spoke to read "Contacted".
       ⛔ CALL OPENS NOTHING EXTERNAL (Paul, 2026-10-07). Reps ring from their own phone. Call was a tel: link, and on
       a laptop with WhatsApp Desktop installed tel: belongs to WhatsApp — the browser asked "Open WhatsApp?". Now
       Call opens the lead popup on the Call tab (the script, the AI result, Quick Close) with the small NUMBER
       window over it: copy or read the number, press CALL, dial on the phone. "What happened?" opens from Log call
       only, never on arrival — the logged outcome (lead_log_contact) stays the only record of a call.
       ⛔ CONTACT METHOD FOLLOWS THE ROUTE (Paul, 2026-10-07): opening Call sets the lead's Contact Method pill to
       Call — the SAME contact_method column the pill shows and the WhatsApp queue writes (never a second field),
       so the latest route chosen wins. It is the pill only: no attempt, no status, no history row — a call is
       still recorded solely by the logged outcome. Skipped when it already says Call. */
    if (lead.contact_method !== 'call') onContactMethodChange?.(lead.id, 'call' as ContactMethod);
    setDetailTab('call');
    setDetailLogContact(false);
    setDetailNumberPopup(true);
    setDetailLead(lead);
  }, [onContactGated, onContactMethodChange]);

  // Launch-pad: when the parent passes a launchIntent (e.g. from Manage), open the
  // matching lead's composer FRESH with the chosen template + that barber's link.
  // Waits until the target lead is present in the list, then consumes the intent.
  useEffect(() => {
    if (!launchIntent) return;
    const lead = leads.find((l) => l.id === launchIntent.leadId);
    if (!lead) {
      /* ⛔ A STALE LINK SAYS SO (2026-09-30): once every lead has loaded and it is still not here, it was
         removed, archived out of reach or reassigned away from this person — the list is read through
         their own permissions, so nothing is exposed; the link just stops pretending. */
      if (listComplete) {
        toast({ title: 'That lead is not in your list', description: 'It may have been reassigned, removed or merged.' });
        onLaunchConsumed?.();
        onDetailClosed?.();
      }
      return; // not loaded yet — rerun when leads change
    }
    setLaunchTemplate(launchIntent.templateContent ?? null);
    setLaunchLink(launchIntent.shareLink ?? null);
    if (launchIntent.channel === 'whatsapp') setWhatsappDialogLead(lead);
    else if (launchIntent.channel === 'call') handleCallClick(lead);
    else if (launchIntent.channel === 'open') { setDetailTab(launchIntent.tab); setDetailLogContact(false); setDetailNumberPopup(false); setDetailLead(lead); }
    onLaunchConsumed?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [launchIntent, leads, listComplete]);

  // Called when user clicks "Open App" in the WhatsApp dialog
  const handleDialogSent = useCallback((leadId: string, channel: 'whatsapp') => {
    const lead = leadsRef.current.find(l => l.id === leadId);
    if (!lead) return;
    highlightLead(lead.id);
    executeContact(lead, channel);
  }, [executeContact]);

  // Count leads missing phone numbers
  const leadsWithMissingPhones = useMemo(() => {
    return leads.filter(l => !l.phone);
  }, [leads]);

  // Recover missing phone numbers via edge function
  const handleRecoverPhones = async () => {
    if (needsFullList()) return;
    if (leadsWithMissingPhones.length === 0) {
      toast({
        title: 'All phones available',
        description: 'All leads already have phone numbers.',
      });
      return;
    }

    if (!onBulkLookupPhones) {
      toast({
        title: 'Not available',
        description: 'Bulk phone lookup is not available.',
        variant: 'destructive',
      });
      return;
    }

    setIsRecoveringPhones(true);
    setRecoveryProgress({ current: 0, total: leadsWithMissingPhones.length });

    try {
      const leadIds = leadsWithMissingPhones.map(l => l.id);
      const result = await onBulkLookupPhones(leadIds, (current, total) => {
        setRecoveryProgress({ current, total });
      });

      if (result.updated > 0 || result.failed > 0) {
        toast({
          title: 'Phone recovery complete',
          description: `${result.updated} found, ${result.skipped} skipped, ${result.failed} failed`,
        });
      }
    } catch (err) {
      console.error('Phone recovery error:', err);
      toast({
        title: 'Recovery failed',
        description: 'An error occurred while recovering phone numbers.',
        variant: 'destructive',
      });
    } finally {
      setIsRecoveringPhones(false);
      setRecoveryProgress(null);
    }
  };

  // Selection handlers
  const handleSelectAll = () => {
    if (needsFullList()) return;
    if (selectedIds.size === filteredAndSortedLeads.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredAndSortedLeads.map(l => l.id)));
    }
  };

  const handleSelectOne = useCallback((leadId: string, checked: boolean) => {
    setSelectedIds(prev => {
      const newSet = new Set(prev);
      if (checked) {
        newSet.add(leadId);
      } else {
        newSet.delete(leadId);
      }
      return newSet;
    });
  }, []);

  // Copy selected phones in bulk format: "447477932564, 447477932565"
  const copySelectedPhones = async () => {
    if (needsFullList()) return;
    const leadsWithPhones = filteredAndSortedLeads
      .filter(l => selectedIds.has(l.id) && l.phone);
    
    const phones = leadsWithPhones
      .map(l => l.phone!.replace(/\D/g, '').replace(/^\+/, ''))
      .filter(p => p.length > 0);
    
    if (phones.length === 0) {
      toast({
        title: 'No phone numbers',
        description: 'No phone numbers found in selected leads.',
        variant: 'destructive',
      });
      return;
    }
    
    /* ⛔ ASK THE SERVER FIRST (2026-09-29, docs/abuse-cost-protection.md): Copy Numbers is logged, and for
       a salesperson checked against their own leads and the per-copy / per-hour / per-day limits. A
       refusal copies nothing. */
    const leadIds = leadsWithPhones.map(l => l.id);
    const logged = await logDataAccess(supabase, 'copy_numbers', leadIds.length, leadIds, { view: 'outreach', status: statusFilter, search: searchQuery ? 'yes' : 'no' });
    if (!logged.ok) {
      toast({ title: 'Nothing was copied', description: logged.message, variant: 'destructive' });
      return;
    }
    navigator.clipboard.writeText(phones.join(', '));
    
    // Mark all as copied in backend
    await markMultipleAsCopied(leadIds);
    
    // Copied — no toast
  };

  // ── Server-side bulk jobs (enrich / site-gen): confirm-before-spend, hand the
  // ids to the bulk-jobs edge function, clear the selection. The job runs
  // server-side (leave-safe); progress renders in the page-level banner.
  /* Free bulk Find socials (admin, 2026-09-30): the selected leads, at most SOCIAL_BULK_MAX, a few at a
     time; it always ends with one toast saying what it found. */
  const [socialBulk, setSocialBulk] = useState<string | null>(null);
  /* Bulk "Check site risk" (2026-12-06): one quick website check per selected lead that has a website, 2 at a time with a gap, a heavy
     page retried once after a pause (src/lib/bulkSiteCheck.ts). Reads and stores only; nothing is sent to anyone. */
  const [siteBulk, setSiteBulk] = useState<string | null>(null);
  const handleBulkSiteRisk = async () => {
    if (needsFullList()) return;
    if (siteBulk) return;
    const picked = pickSiteCheckTargets(leads.filter((l) => selectedIds.has(l.id) && !isDemoLead(l.id)).map((l) => ({ id: l.id, website: l.website })));
    if (!picked.ids.length) {
      toast({ title: 'Nothing to check', description: picked.noWebsite ? `None of the ${picked.noWebsite} selected leads has a website.` : 'Select leads with a website first.' });
      return;
    }
    setSiteBulk(`0 of ${picked.ids.length} done`);
    /* 2026-12-08: the server runs them, 6 at a time (site-risk-backfill {selected:true}); this tab only watches the count, so closing it changes nothing.
       If the hand-off itself fails, the old in-browser loop below runs as before. */
    const startedAt = new Date(Date.now() - 5_000).toISOString();
    let handed = false;
    try { await invokeEdge('site-risk-backfill', { selected: true, lead_ids: picked.ids }); handed = true; } catch { handed = false; }
    if (handed) {
      try {
        const total = picked.ids.length;
        let best = 0, lastMove = Date.now();
        const began = Date.now();
        while (best < total && Date.now() - began < 20 * 60_000 && Date.now() - lastMove < 4 * 60_000) {
          await new Promise((r) => setTimeout(r, 4_000));
          const { data } = await (supabase as unknown as { from: (t: string) => { select: (c: string) => { in: (c: string, v: string[]) => Promise<{ data: unknown[] | null }> } } }).from('lead_crawl_checks').select('lead_id, site_risk_at').in('lead_id', picked.ids);
          const p = scanProgress(picked.ids, (data ?? []) as { lead_id: string; site_risk_at: string | null }[], startedAt);
          if (p.done > best) { best = p.done; lastMove = Date.now(); }
          setSiteBulk(`${best} of ${total} done`);
        }
        onRefreshLeads?.(); refreshLeadCrawlsSoon(queryClient);
        const notes = [
          picked.noWebsite ? `${picked.noWebsite} had no website` : '',
          best < total ? `${total - best} not finished yet (heavy pages) — they keep going on the server, or try again later` : '',
          picked.overMax ? `only the first ${picked.ids.length} were queued — press again for the other ${picked.overMax}` : '',
        ].filter(Boolean).join('. ');
        toast({ title: `Site risk checked for ${best} lead${best === 1 ? '' : 's'}`, description: notes || 'Each lead now shows its Site risk.', variant: best === 0 ? 'destructive' : undefined });
      } finally { setSiteBulk(null); }
      return;
    }
    setSiteBulk(`0/${picked.ids.length}`);
    try {
      const r = await runBulkSiteChecks(picked.ids, (id) => invokeEdge('crawl-check', { lead_id: id, requested_from: 'outreach' }), { onProgress: (d, t) => setSiteBulk(`${d}/${t}`) });
      onRefreshLeads?.();
      const notes = [
        picked.noWebsite ? `${picked.noWebsite} had no website` : '',
        r.tooHeavy ? `${r.tooHeavy} pages were too heavy to read — try those again later` : '',
        r.failed ? `${r.failed} could not be checked` : '',
        picked.overMax ? `only the first ${picked.ids.length} were queued — press again for the other ${picked.overMax}` : '',
      ].filter(Boolean).join('. ');
      toast({ title: `Site risk checked for ${r.done} lead${r.done === 1 ? '' : 's'}`, description: notes || 'Each lead now shows its Site risk.', variant: r.done === 0 ? 'destructive' : undefined });
    } finally { setSiteBulk(null); }
  };
  /* READY TO MESSAGE → "Queue all for WhatsApp" (2026-12-08): the SAME bulk queue as the Queue WhatsApp button, with the short opener
     pre-chosen. Every guard in handleQueueForWhatsApp (owner scope, call campaigns, cold guard, opt-outs) still applies. */
  const handleQueueReady = async () => {
    if (needsFullList()) return;
    const ids = filteredAndSortedLeads.map((l) => l.id);
    if (!ids.length) return;
    if (!(await confirm({ title: `Queue ${ids.length} lead${ids.length === 1 ? '' : 's'} for WhatsApp with the short opener (initial_contact_short)?`, description: 'They go out through the normal queue and its checks.', confirmLabel: 'Queue', testId: 'queue-ready-confirm' }))) return;
    await handleQueueForWhatsApp(READY_TEMPLATE, { only: ids });
  };
  const handleBulkFindSocials = async () => {
    if (needsFullList()) return;
    if (socialBulk) return;
    const ids = Array.from(selectedIds).filter((id) => !isDemoLead(id));
    if (!ids.length) return;
    const capped = ids.length > SOCIAL_BULK_MAX;
    setSocialBulk(`0/${Math.min(ids.length, SOCIAL_BULK_MAX)}`);
    try {
      const r = await findSocialsForLeads(ids, (d, t) => setSocialBulk(`${d}/${t}`));
      toast({
        title: `Socials checked for ${r.checked} lead${r.checked === 1 ? '' : 's'}`,
        description: `${r.withProfile} now have at least one confirmed or likely profile.${r.failed ? ` ${r.failed} could not be checked — try those again.` : ''}${capped ? ` Only the first ${SOCIAL_BULK_MAX} were checked — run it again for the rest.` : ''}`,
        variant: r.failed && !r.withProfile ? 'destructive' : undefined,
      });
    } finally { setSocialBulk(null); }
  };

  const handleBulkEnrichJob = async () => {
    if (needsFullList()) return;
    if (!onBulkJob || bulkJobActive) return;
    const ids = Array.from(selectedIds).filter((id) => !isDemoLead(id));
    if (!ids.length) return;
    const est = (ids.length * 0.035).toFixed(2);
    if (!(await confirm({
      title: `Enrich ${ids.length} selected lead${ids.length === 1 ? '' : 's'} — finds email, Facebook, Instagram & WhatsApp signal?`,
      description: `~$0.035 each · up to ~$${est}. Our own records and each lead's website are checked first (free) — a lead that already has a confirmed Facebook, Instagram and an email is not bought again, and cached leads are free. Respects the $2/day enrichment cap — remaining leads are skipped if it's reached.\n\n` +
        `Runs server-side: you can leave this page or close the browser. Progress shows in the banner; results save to your leads.`,
      confirmLabel: 'Enrich', testId: 'enrich-confirm',
    }))) return;
    const res = await onBulkJob('enrich', ids);
    if (res.ok) {
      toast({ title: `Bulk enrich started (${ids.length} leads)`, description: 'Running server-side — safe to leave this page.' });
      setSelectedIds(new Set());
    } else {
      toast({ title: 'Could not start bulk enrich', description: res.error, variant: 'destructive' });
    }
  };


  // Leads eligible for a bulk AI audit: selected, real (non-demo), NOT already audited
  // (auditsByLead — avoids double-spend), and carrying a usable business type + location
  // (search_keyword||category / search_location||address — the audit's inputs, sourced the
  // same way the wizard's pickLead does). Mirrors siteGenEligibleIds.
  /* ⛔ 2026-10-15: WHO WOULD BE REFUSED IS DECIDED BEFORE THE PRESS (src/lib/leadReadiness.ts auditReadiness — the same
     rules bulk-jobs and create-ai-audit apply: a business name, a trade, a usable / confirmed town, not on the
     do-not-contact list). Those leads are never sent, so nothing is spent on them, and the dialog lists them grouped
     by reason. The trade rule is the one this filter always had: !!(l.search_keyword || l.category). */
  const auditCandidates = useMemo(
    () => leads.filter((l) => selectedIds.has(l.id) && !isDemoLead(l.id) && !auditsByLead[l.id]),
    [leads, selectedIds, auditsByLead],
  );
  /* Do-not-contact, read when the dialog opens through the role-checked leads_suppressed (src/lib/leadSuppression.ts;
     until 2026-10-20 this read contact_suppressions directly, which has no browser policies, so it never found one).
     Best-effort like the follow-up check below: unknown (a failed check) leaves the lead in, and bulk-jobs still
     skips it before any call. */
  const [auditSuppressedIds, setAuditSuppressedIds] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (!auditDialogOpen || auditCandidates.length === 0) return;
    let live = true;
    void (async () => {
      const hit = await fetchSuppressedLeadIds(auditCandidates.map((l) => l.id));
      if (live && hit) setAuditSuppressedIds(hit);
    })().catch(() => undefined);
    return () => { live = false; };
  }, [auditDialogOpen, auditCandidates]);
  const auditReadinessRows = useMemo(
    () => auditCandidates.map((l) => ({ lead: l, items: auditReadiness(l, { suppressed: auditSuppressedIds.has(l.id) }) })),
    [auditCandidates, auditSuppressedIds],
  );
  const auditSelectedLeads = useMemo(() => auditReadinessRows.filter((r) => r.items.length === 0).map((r) => r.lead), [auditReadinessRows]);
  /** The leads that would be refused, grouped by reason with their names. */
  const auditSkipSummary = useMemo(
    () => summariseReadiness(auditCandidates.map((l) => ({
      name: l.business_name || 'Unnamed lead',
      readiness: onlyFeature(leadReadiness(l, { suppressed: auditSuppressedIds.has(l.id) }), 'audit'),
    }))),
    [auditCandidates, auditSuppressedIds],
  );
  /* NO WEBSITE = no own site AI can read. isAggregatorUrl is the same classifier search-leads and
     the audit report use, so a Facebook-only listing counts as no website here too — which it is. */
  const auditNoWebsiteLeads = useMemo(
    () => auditSelectedLeads.filter((l) => {
      const w = (l.website ?? '').trim();
      return !w || isAggregatorUrl(w);
    }),
    [auditSelectedLeads],
  );
  /* ⛔ NO-WEBSITE LEADS ARE AUDITED BY DEFAULT (Paul, 2026-10-14): they are the best targets — AI not naming them is
     the whole pitch. They are counted as eligible; bulk-jobs sends has_website: false with no URL, so the queue
     runs the AI questions on the stored business type + location and skips the website scan (it has nothing to
     scan). The old hold-back checkbox is gone; the dialog says how many have no site, as information only. */
  const auditEligibleLeads = auditSelectedLeads;
  const auditEligibleIds = useMemo(() => auditEligibleLeads.map((l) => l.id), [auditEligibleLeads]);
  /* MEASURED CONSTANTS, not invented ones. This read $0.05 a question and $0.02 an SEO scan; the
     measured figures are $0.0125 (ai_audit_runs.actor_cost_usd over 81 runs) and $0.12 (the Apify
     on-page scan). Wrong in BOTH directions — 4x high on questions, 6x low on the scan — which for a
     no-website batch overstated the bill 4x and for a website-heavy one understated the biggest line.
     Imported rather than re-typed so they move with the rest of the app.
     The SEO count uses the SAME own-website test as the eligibility above, because a Facebook page no
     longer triggers a scan (see the has_website fix in bulk-jobs). */
  /* ⚠️ auditCostUsd WAS DELETED HERE (2026-08-30), not left beside its replacement. It priced the
     WHOLE eligible list; the dialog now prices the SLICE that will actually run (auditBatchCost via
     estimateBatchCost). Two cost rules in one component is one autocomplete away from a screen that
     quotes one figure and a press that spends another — the fault the re-audit dialog already had.
     The measured rates it used are unchanged and still imported below. */
  /* ══ THE BATCH PREVIEW ═══════════════════════════════════════════════════════════════════════
     Everything below is DERIVED from data already on screen — no new query, no new endpoint.
     ⛔ THE ELIGIBILITY RULE IS UNTOUCHED. auditEligibleLeads still excludes every lead that holds
     ANY audit, exactly as before; the split is shown so the operator can SEE which of the excluded
     are genuinely done and which merely failed, without changing who gets audited. */
  // Read when the bulk-audit dialog opens (the only place it is shown), not on every visit.
  const { usage: apifyUsage, loaded: apifyUsageLoaded } = useApifyUsage({ enabled: auditDialogOpen });
  const auditAlreadySplit = useMemo(
    () => splitAlreadyAudited(selectedIds, auditsByLead),
    [selectedIds, auditsByLead],
  );
  /* ⛔ OLDEST-ADDED FIRST, on outreach_leads.created_at. A lead that has sat in the CRM for months
     is audited before one added this morning — otherwise a capped run always serves the newest and
     the backlog never moves. */
  const auditOrdered = useMemo(() => oldestFirst(auditEligibleLeads), [auditEligibleLeads]);
  const auditTake = useMemo(
    () => resolveTake(
      auditTakeInput.trim() === '' ? auditOrdered.length : Number(auditTakeInput),
      auditOrdered.length,
      AUDIT_JOB_CAP,
    ),
    [auditTakeInput, auditOrdered.length],
  );
  /** The leads this press will actually audit — the slice that is priced and sent. */
  const auditBatch = useMemo(() => auditOrdered.slice(0, auditTake.take), [auditOrdered, auditTake.take]);
  const auditBatchCost = useMemo(
    () => estimateBatchCost(
      auditBatch,
      Math.max(3, Math.min(5, auditQuestionCount)),
      { usdPerQuestion: AUDIT_EST_USD_PER_QUESTION },
    ),
    [auditBatch, auditQuestionCount],
  );
  /* Two budgets, and the DAILY one is what a big batch meets first — it is the rolling-24h Apify
     ceiling in process-ai-audit-queue. Stated as a constant here, not imported: the SPA cannot
     import an edge module, and a wrong-but-visible figure is worse than none, so it is named. */
  const auditDailyVerdict = useMemo(
    () => budgetVerdict(auditBatchCost.totalUsd, AUDIT_DAILY_CAP_USD),
    [auditBatchCost.totalUsd],
  );
  const auditMonthlyVerdict = useMemo(
    () => budgetVerdict(auditBatchCost.totalUsd, prospectingRemainingUsd(apifyUsage)),
    [auditBatchCost.totalUsd, apifyUsage],
  );


  /* ══ THE TWO REPAIRS FOR LEADS ADDED WITHOUT A TRADE OR A TOWN ══════════════════════════════
     168 rows were written with neither, by the sessionStorage fault fixed in LeadSearchContext.
     They are invisible to every audit path, because create-ai-audit needs a business type AND a
     location. The two halves are repaired differently ON PURPOSE:
       TOWN  Google's structured address genuinely knows it. One Essentials call, $0.005.
       TRADE Nothing in a Place Details response reliably says what a UK business SELLS at a tier
             anyone here has verified against a bill, so it is set BY HAND on a selection. The leads
             arrived in homogeneous batches, so this is a handful of presses, not 90.
     ⚠️ Guessing the trade would be worse than leaving it: a wrong business_type produces an audit
     that measures the wrong market and reads as valid. An absent one refuses to run, loudly. */
  const [townFixOpen, setTownFixOpen] = useState(false);
  const [townFixPreview, setTownFixPreview] = useState<{ candidates: number; estimated_usd: number; names: string[] } | null>(null);
  const [townFixBusy, setTownFixBusy] = useState(false);

  /** Leads in the selection that an audit cannot use, so the buttons can say how many they help. */
  /* ⚠️ MUST MATCH backfill-lead-towns' OWN RULE, and it did not: this also excluded any lead with a
     search_location, so the button offered 89 when the real backlog was 112. search_location is the
     town that was SEARCHED, not where the business is — see the eligibility comment in that
     function. The server re-filters regardless, so a mismatch here understates rather than
     overspends, but an understated count is still the button lying about its own job. */
  const missingTownIds = useMemo(
    () => leads.filter((l) => selectedIds.has(l.id) && !isDemoLead(l.id)
      && !(l.address || l.derived_town) && !!l.place_id).map((l) => l.id),
    [leads, selectedIds],
  );
  const missingTradeIds = useMemo(
    () => leads.filter((l) => selectedIds.has(l.id) && !isDemoLead(l.id)
      && !(l.search_keyword || l.category)).map((l) => l.id),
    [leads, selectedIds],
  );

  /* ⛔ "non 2xx error" IS NOT AN ERROR MESSAGE. supabase.functions.invoke throws a
     FunctionsHttpError whose .message is that generic string and whose .context is the actual
     Response — body and all. Reading only .message threw away the server's own explanation, which
     turned a one-line diagnosis into a hunt: the real body said the candidate lookup had failed.
     Same rule as src/lib/auditErrors.ts — when a UI explains a failure, the explanation must be
     derived from the failure. */
  const edgeErrorText = async (error: unknown, data: unknown): Promise<string> => {
    const ctx = (error as { context?: Response } | null)?.context;
    if (ctx && typeof ctx.text === "function") {
      try {
        const raw = await ctx.text();
        try {
          const j = JSON.parse(raw);
          if (typeof j?.error === "string" && j.error) return `${j.error} (HTTP ${ctx.status})`;
        } catch { /* not JSON — fall through to the raw text, which is still better than nothing */ }
        if (raw.trim()) return `${raw.trim().slice(0, 300)} (HTTP ${ctx.status})`;
      } catch { /* body already consumed or unreadable */ }
    }
    const d = (data as { error?: string } | null)?.error;
    if (typeof d === "string" && d) return d;
    return (error as Error)?.message || "unknown error";
  };

  /** Ask what it would do and what it would cost. Spends nothing. */
  const openTownFix = async () => {
    if (needsFullList()) return;
    setTownFixOpen(true);
    setTownFixPreview(null);
    const { data, error } = await supabase.functions.invoke('backfill-lead-towns', {
      body: { lead_ids: Array.from(selectedIds), dry_run: true },
    });
    if (error || !data?.ok) {
      toast({ title: 'Could not check', description: await edgeErrorText(error, data), variant: 'destructive' });
      setTownFixOpen(false);
      return;
    }
    setTownFixPreview({ candidates: data.candidates ?? 0, estimated_usd: data.estimated_usd ?? 0, names: data.names ?? [] });
  };

  const confirmTownFix = async () => {
    if (needsFullList()) return;
    setTownFixBusy(true);
    try {
      const { data, error } = await supabase.functions.invoke('backfill-lead-towns', {
        body: { lead_ids: Array.from(selectedIds) },
      });
      if (error || !data?.ok) throw new Error(await edgeErrorText(error, data));
      /* ⛔ EVERY OUTCOME NAMED, AND THE CAP NAMED LOUDEST. This used to print "89 failed" and a
         spend figure, both wrong: the daily enrichment cost cap had refused every lead before any
         Google call, so nothing failed and nothing was spent. A count with no cause is what sent
         Paul hunting a Google problem that did not exist — and the reasons were in the response all
         along, in data.unresolved, thrown away by this toast. */
      if (data.cap_blocked) {
        toast({
          title: 'Stopped — the daily enrichment budget is used up',
          description: `Nothing was spent and nothing is wrong with these leads. The $2/day cap covers `
            + `all enrichment (audits and SEO scans too), and today's is gone. None of the `
            + `${data.candidates} were looked up — try again tomorrow.`,
          variant: 'destructive',
        });
        return;
      }
      const bits = [`${data.filled} got a town`];
      if (data.no_town) bits.push(`${data.no_town} have no town in their Google address`);
      if (data.failed) bits.push(`${data.failed} failed`);
      /* The server's own reasons, not a recount. First distinct one is enough for a toast. */
      const firstReason = (data.unresolved ?? [])[0]?.reason;
      if (data.failed && firstReason) bits.push(`first reason: ${firstReason}`);
      toast({
        title: `Town backfill: ${data.filled} of ${data.candidates} filled`,
        description: `${bits.join(' · ')} · spent ~$${Number(data.spent_usd ?? 0).toFixed(2)} across `
          + `${data.attempted ?? 0} lookup${(data.attempted ?? 0) === 1 ? '' : 's'} that reached Google`,
        variant: data.filled === 0 ? 'destructive' : undefined,
      });
      setTownFixOpen(false);
      onRefreshLeads?.();
    } catch (e) {
      toast({ title: 'Town backfill failed', description: (e as Error).message, variant: 'destructive' });
    } finally {
      setTownFixBusy(false);
    }
  };

  const [tradeDialogOpen, setTradeDialogOpen] = useState(false);
  const [tradeChoice, setTradeChoice] = useState('');
  const [tradeBusy, setTradeBusy] = useState(false);

  /* ── SET THE PRODUCT ON A SELECTION ────────────────────────────────────────────────────────
     🔴 BULK IS THE POINT, NOT A CONVENIENCE. The pile is 421 leads at report_sent with no
     decision recorded; deciding them one row at a time is the thing that has not happened for
     months. Selecting a screenful and setting one product is what makes the pile workable.
     ⛔ IT WRITES A COLUMN AND SENDS NOTHING. `product` is an operator's note about intent — no
     send path reads it, and Paul's rule when he approved it was that none ever may. */
  const setProductOn = async (ids: string[], value: ProductValue | null) => {
    if (needsFullList()) return;
    if (!onUpdateLead || !ids.length) return;
    setProductBusy(true);
    try {
      /* ⚠️ null, not the string "undecided" — clearing a decision must restore ABSENCE, the same
         rule as clearing amount_paid writing null rather than 0. */
      const results = await runLimited(ids.map((id) => () => onUpdateLead(id, { product: value } as Partial<OutreachLead>)));
      const okCount = results.filter((r, i) => bulkWriteLanded(r, isDemoLead(ids[i]))).length;
      const label = value ? (PRODUCT_OPTIONS.find((o) => o.value === value)?.label ?? value) : 'Undecided';
      toast({
        title: `${label} set on ${okCount} of ${ids.length} lead${ids.length === 1 ? '' : 's'}`,
        description: okCount < ids.length ? `${ids.length - okCount} failed — try again`
          : 'Nothing was sent. This only records which pitch they are for.',
        variant: okCount === 0 ? 'destructive' : undefined,
      });
      setSelectedIds(new Set());
      // No full reload (2026-09-27): updateLead already swapped each written row in from the
      // database's reply, and a failed write left its row untouched — the reload re-downloaded every
      // lead to show the same thing.
    } finally {
      setProductBusy(false);
    }
  };

  /* Writes search_keyword, which is what create-ai-audit reads first (search_keyword || category).
     The canonical LABEL is stored rather than the slug, because the stored string is what the audit
     questions and the report print — and trades.ts maps labels back onto the fixed list at read
     time, so grouping still collapses the spellings. */
  const confirmSetTrade = async () => {
    if (needsFullList()) return;
    if (!tradeChoice || !onUpdateLead) return;
    setTradeBusy(true);
    try {
      const ids = missingTradeIds.length ? missingTradeIds : Array.from(selectedIds);
      /* A label that is not a business type ("Web designers / digital agencies") stores its search words instead. */
      const stored = tradeSearchWord(tradeChoice);
      const results = await Promise.allSettled(ids.map((id) => onUpdateLead(id, { search_keyword: stored })));
      const okCount = results.filter((r, i) => bulkWriteLanded(r, isDemoLead(ids[i]))).length;
      toast({
        title: `Set trade on ${okCount} of ${ids.length} lead${ids.length === 1 ? '' : 's'}`,
        description: okCount < ids.length ? `${ids.length - okCount} failed — try again` : `They can be audited as “${stored}” now.`,
        variant: okCount === 0 ? 'destructive' : undefined,
      });
      setTradeDialogOpen(false);
      setSelectedIds(new Set());
      // No full reload — see setProductOn.
    } finally {
      setTradeBusy(false);
    }
  };

  // Open the question-count + cost-confirm dialog (validates there's something eligible first).
  const handleBulkRunAudit = () => {
    if (needsFullList()) return;
    if (!onBulkJob || bulkJobActive) return;
    if (!auditEligibleIds.length) {
      toast({ title: 'Nothing to audit', description: 'Selected leads are already audited or missing a business type / location.' });
      return;
    }
    setAuditDialogOpen(true);
  };

  // Fire the bulk audit: one queued audit per eligible lead, drained by the existing
  // process-ai-audit-queue cron (no direct Apify). Clears the selection on success.
  const confirmBulkAudit = async () => {
    if (needsFullList()) return;
    if (!onBulkJob || bulkJobActive) return;
    /* ⛔ THE ORDERED SLICE, not auditEligibleIds. auditBatch is oldest-added first and already cut
       to the typed number and the job cap, so the ids sent are exactly the ones the dialog priced.
       Sending the full eligible list would spend more than the screen said. */
    const ids = auditBatch.map((l) => l.id);
    if (!ids.length) { setAuditDialogOpen(false); return; }
    const q = Math.max(3, Math.min(5, auditQuestionCount));
    const res = await onBulkJob('audit', ids, { question_count: q });
    if (res.ok) {
      toast({ title: `Bulk audit started (${ids.length} lead${ids.length === 1 ? '' : 's'} × ${q}q)`, description: 'Enqueuing server-side — audits drain through the queue. Safe to leave this page.' });
      setSelectedIds(new Set());
      setAuditDialogOpen(false);
    } else {
      toast({ title: 'Could not start bulk audit', description: res.error, variant: 'destructive' });
    }
  };

  // Mark selected leads as contacted (Initial Contact)
  const handleMarkAsContacted = () => {
    if (needsFullList()) return;
    if (selectedIds.size === 0) return;
    const ids = Array.from(selectedIds);
    // Update each lead's status to 'initial_contact'
    ids.forEach(id => onStatusChange(id, 'initial_contact'));
    setSelectedIds(new Set());
    // Status updated — no toast
  };

  // Add selected leads to the WhatsApp outreach queue (status='queued' + queued_at
  // for FIFO order). The template is chosen at queue-time and applied to every
  // selected lead (overrides any per-lead template).
  /* Bulk-queue the OPENER follow-up (contact_followup) for Contacted businesses that never replied.
     Its own lane — sets contact_followup_queued_at, leaves the status pill alone. Only leads
     contacted 3+ days ago are queued; everything held back is reported with a count, nothing is
     silently dropped. The server (contactFollowupEligible) re-verifies each at send time. */
  const handleQueueContactFollowup = async () => {
    if (needsFullList()) return;
    if (selectedIds.size === 0 || !onUpdateLead) return;
    const now = new Date().toISOString();
    const cutoff = Date.now() - CONTACT_FOLLOWUP_MIN_DAYS * 24 * 60 * 60 * 1000;
    const ids = Array.from(selectedIds);
    const leadOf = (id: string) => leads.find((l) => l.id === id);

    /* Cross-channel suppression (one-no-forever): best-effort; the drainer is authoritative. Read through the
       role-checked leads_suppressed (lead ids in, suppressed lead ids out) — the table itself has no browser policies,
       so the direct read this replaced (2026-10-20) always came back empty. */
    const suppressed = (await fetchSuppressedLeadIds(ids)) ?? new Set<string>();

    // Bucket every selected lead so the toast can account for all of them.
    let notContacted = 0;   // never got the opener / progressed past it (not an un-replied Contacted lead)
    let noDate = 0;         // Contacted but no recorded send time — can't judge the 3-day rule (Paul: skip)
    let tooRecent = 0;      // opener sent < 3 days ago
    let alreadyQueued = 0;  // already sitting in this lane
    let suppressedN = 0;    // said no
    let noPhone = 0;
    const queueable: string[] = [];
    for (const id of ids) {
      const l = leadOf(id);
      if (!l) continue;
      if (!l.phone) { noPhone++; continue; }
      if (suppressed.has(l.id)) { suppressedN++; continue; }
      // "Never replied to the opener" proxy: still sitting at initial_contact. A lead that replied
      // has moved on (replied/interested/…), a fresh lead is not_contacted — both excluded. The
      // server's no-inbound-since check is authoritative; this keeps the batch honest up front.
      if (l.status !== 'initial_contact') { notContacted++; continue; }
      if (l.contact_followup_queued_at) { alreadyQueued++; continue; }
      const sentAt = l.whatsapp_sent_at ? new Date(l.whatsapp_sent_at).getTime() : NaN;
      if (!Number.isFinite(sentAt)) { noDate++; continue; }
      if (sentAt > cutoff) { tooRecent++; continue; }
      queueable.push(id);
    }

    /* Queue: stamp the lane marker AND move the Status pill to "2nd attempt". previous_status is
       captured so removing it from the queue can restore the lead to Contacted (mirrors the opener
       queue's cancel). The status change is display only — the drain lane keys on the marker and on
       message history, never on status, so "2nd attempt" doesn't affect eligibility. It persists
       after the send (the lane never touches status), which is why it reads for sent as well as
       queued leads. */
    const followupWrites = queueable.map((id) => () => {
      const l = leadOf(id);
      return Promise.resolve(onUpdateLead(id, {
        contact_followup_queued_at: now,
        status: 'second_attempt',
        previous_status: (l?.status ?? 'initial_contact') as LeadStatus,
      }));
    });
    /* The one queue (both roles) re-reads once the writes have landed. */
    void runLimited(followupWrites).then(() => announceQueueChanged());
    setSelectedIds(new Set());
    setQueueDialogOpen(false);

    const skips = [
      tooRecent ? `${tooRecent} too recent (<${CONTACT_FOLLOWUP_MIN_DAYS} days)` : '',
      notContacted ? `${notContacted} not an un-replied Contacted lead` : '',
      alreadyQueued ? `${alreadyQueued} already queued` : '',
      noDate ? `${noDate} no recorded contact date` : '',
      suppressedN ? `${suppressedN} opted out` : '',
      noPhone ? `${noPhone} no phone` : '',
    ].filter(Boolean).join(' · ');
    toast({
      title: queueable.length ? `Queued ${queueable.length} for no-reply follow-up` : 'Nothing queued',
      description: `${skips ? `Skipped: ${skips}. ` : ''}Follow-ups drain after openers, within the 7am–9:30pm UK window and daily cap. The server re-checks each one (no reply since, once per business) before it sends.`,
      variant: queueable.length ? undefined : 'destructive',
    });
  };

  /* inSplit: one group of a "Split across templates" batch — same checks and same queue, but the result is handed back so
     the split shows ONE summary (and the selection/dialog are left to the split). */
  const handleSalesQueue = async (template: string, confirmCallCampaign = false, only?: string[], inSplit = false): Promise<SplitQueueResult | null> => {
    if (needsFullList()) return null;
    /* 2026-11-16 (Paul): a salesperson queues every approved template, as the admin does. sales_queue_opener decides per lead —
       an opener only to a never-contacted lead, a follow-up only to a lead already in a conversation and never twice. */
    let ids = (only ?? Array.from(selectedIds)).filter((id) => !isDemoLead(id));
    /* ⛔ THE REPORT OFFER IS CHECKED BEFORE IT IS QUEUED (competitors, score, report link, not named) — the refused
       leads are listed with their reason; nothing is left to fail at send time. Fails closed. */
    let offerSkips: Array<{ n: number; label: string; names: string[] }> = [];
    let offerWarn = '';
    if (template === REPORT_OFFER_TEMPLATE) {
      const chk = await checkReportOffer(ids);
      if (!chk.ok) { toast({ title: 'Nothing queued', description: 'Could not check the leads for the report offer, so nothing was queued. Try again.', variant: 'destructive' }); return null; }
      const s = summariseReportOffer(chk, ids, (id) => leads.find((l) => l.id === id)?.business_name || 'Unnamed lead');
      ids = s.okIds;
      offerSkips = s.refused.map((x) => ({ n: x.names.length, label: x.label, names: x.names }));
      offerWarn = s.warnings.map((w) => `${w.names.length} ${w.label}`).join('; ');
    }
    const r = ids.length ? await salesQueueOpener(ids, template, confirmCallCampaign) : { ok: true as const, queued: 0, skipped: {} };
    if (!r.ok) { toast({ title: 'Nothing queued', description: refusalText(r.error), variant: 'destructive' }); return null; }
    const skipList = [...offerSkips, ...Object.entries((r.skipped ?? {}) as Record<string, number>).map(([k, n]) => ({ n, label: QUEUE_SKIP_LABEL[k] ?? k }))];
    if (inSplit) return { queued: Number(r.queued ?? 0), skipped: skipList, offerWarn };
    const skipped = skipList.map((s) => `${s.n} ${s.label}`).join(' · ');
    /* The batch is kept for this tab and shown on the queue summary and page — so "Queued 0" says why. */
    recordQueueBatch(Number(r.queued ?? 0), skipList);
    const tmplLabel = WHATSAPP_TEMPLATES.find((t) => t.value === template)?.label ?? template;
    toast({
      title: `Queued ${r.queued ?? 0} for WhatsApp`,
      description: `${tmplLabel}. ${skipped ? `Skipped: ${skipped}. ` : ''}${offerWarn ? `Check: ${offerWarn}. ` : ''}${queuedLeadLine(await fetchQueueState().catch(() => null)).text} The queue re-checks each one before it sends.`,
      variant: r.queued ? undefined : 'destructive',
    });
    setSelectedIds(new Set());
    setQueueDialogOpen(false);
    onRefreshLeads?.();
    announceQueueChanged();
    return null;
  };

  /* opts.only + opts.inSplit: one group of a split batch (handleQueueSplit). Every check below runs on that group exactly
     as it runs on a one-template batch; only the summary, the selection and the dialog are left to the split. */
  const handleQueueForWhatsApp = async (template: string, opts: { crossOwnerConfirmed?: boolean; callCampaignConfirmed?: boolean; only?: string[]; inSplit?: boolean } = {}): Promise<SplitQueueResult | null> => {
    if (needsFullList()) return null;
    const batchIds = opts.only ?? Array.from(selectedIds);
    const batchSet = new Set(batchIds);
    if (batchIds.length === 0 || !onUpdateLead) return null;
    /* ⛔ WHOSE LEADS THIS WOULD MESSAGE (2026-10-05, src/lib/outreachOwnerScope.ts). A salesperson's batch holding
       anything not theirs is refused outright (the server refuses it again: sales_queue_opener → not_yours). The
       admin's batch spanning more than one owner goes only after "Queue across team" — checked HERE as well as
       in the dialog, so no other caller of this handler can skip it. */
    const ownerCheck = contactScopeCheck(leads.filter((l) => batchSet.has(l.id)), role, user?.id);
    if (ownerCheck.refuse) { toast({ title: 'Nothing queued', description: 'Only your own leads can be queued.', variant: 'destructive' }); return null; }
    if (ownerCheck.needsConfirm && !opts.crossOwnerConfirmed) { setCrossOwnerConfirmOpen(true); return null; }
    /* Refuse an unset template here as well as disabling the button. Stamping '' on a batch of leads
       would queue them with no template, and the drainer would then flag every one of them. */
    if (!template) { toast({ title: 'No template chosen', description: 'Pick a template before queueing.', variant: 'destructive' }); return null; }
    if (STALE_OFFER_TEMPLATES.has(template)) { toast({ title: 'Template not queued', description: 'That template quotes the old price, so it is blocked. Pick another.', variant: 'destructive' }); return null; }
    /* ⛔ A CALL CAMPAIGN'S LEADS GET WHATSAPP ONLY WHEN THE PERSON SAYS SO (2026-10-15). Fails closed. */
    if (!opts.callCampaignConfirmed) {
      const cc = await callCampaignLeads(supabase, leads.filter((l) => batchSet.has(l.id)));
      if (!cc.ok) { toast({ title: 'Nothing queued', description: 'Could not check which campaigns these leads are in, so nothing was queued. Try again.', variant: 'destructive' }); return null; }
      if (cc.leads.length > 0) { setCallCampaignConfirm({ template, count: cc.leads.length, crossOwnerConfirmed: !!opts.crossOwnerConfirmed }); return null; }
    }
    /* The OPENER follow-up drains in its OWN lane (contact_followup_queued_at), NOT the status=queued
       opener path: that path's already_sent guard refuses any lead with prior WhatsApp — which every
       Contacted business has — and forces status→initial_contact on send. Route it separately. */
    if (template === 'contact_followup' && perms.queueControls) {
      /* Its own lane — never one side of a split (NOT_SPLITTABLE; the split refuses it before getting here). */
      if (opts.inSplit) return null;
      await handleQueueContactFollowup(); return null;
    }
    /* ⛔ THE TEMPLATE CHOSEN FOR THIS BATCH IS THE TEMPLATE QUEUED — either approved opener, exactly
       as picked (no selected opener, no hidden split, no substitute). A "Split across templates" batch is the person's own
       choice: each group arrives here with the one template that group was dealt. Only a Meta-pending opener is refused. */
    if (openerBlocked(template)) { toast({ title: 'Template not queued', description: template === VIDEO_HOW_IT_WORKS ? videoStatus.reason : 'This opener is waiting on Meta approval — a send would fail.', variant: 'destructive' }); return null; }
    /* A salesperson cannot write the lead rows: sales_queue_opener stores this template on each of
       their never-contacted leads and queues it, with the same contact-history, UK-mobile, opt-out
       and ownership checks — and reports every skip. */
    /* The video goes this way for the admin too: its rules (approved, LeadFinderOS lead, outside 24 hours, never twice) live there. */
    if (!perms.queueControls || template === VIDEO_HOW_IT_WORKS) return handleSalesQueue(template, !!opts.callCampaignConfirmed, opts.only, !!opts.inSplit);
    const now = new Date().toISOString();
    const ids = batchIds;
    const leadOf = (id: string) => leads.find((l) => l.id === id);
    /* ⛔ THE REPORT OFFER IS CHECKED BEFORE IT IS QUEUED (2026-10-14) — same rule as the sales path above. */
    let idsToQueue = ids;
    let offerSkips: Array<{ n: number; label: string; names: string[] }> = [];
    let offerWarn = '';
    if (template === REPORT_OFFER_TEMPLATE) {
      const chk = await checkReportOffer(ids);
      if (!chk.ok) { toast({ title: 'Nothing queued', description: 'Could not check the leads for the report offer, so nothing was queued. Try again.', variant: 'destructive' }); return null; }
      const s = summariseReportOffer(chk, ids, (id) => leadOf(id)?.business_name || 'Unnamed lead');
      idsToQueue = s.okIds;
      offerSkips = s.refused.map((x) => ({ n: x.names.length, label: x.label, names: x.names }));
      offerWarn = s.warnings.map((w) => `${w.names.length} ${w.label}`).join('; ');
    }
    // Canonical E.164 ("+…") for a lead, matching the drainer's suppression key (and the SMS lane's, before it went).
    const e164 = (l?: OutreachLead) => { const d = l?.phone ? formatPhoneForWhatsApp(l.phone, l.country) : ''; return d ? `+${d}` : ''; };

    /* ⛔ PRIOR CONTACT AND SUPPRESSION BOTH COME FROM THE SERVER NOW, AND THAT IS A BUG FIX, NOT
       A REFACTOR. This block used to read contact_suppressions directly - a table with RLS enabled
       and NO POLICIES, which returns HTTP 200 and an empty array to the anon key (CLAUDE.md §8), so
       `suppressed` was structurally always empty and this filter has never excluded a single
       suppressed number since it was written. It read like a guard and did nothing.

       🔴 AND IT COULD NOT SEE THE REAL PROBLEM ANYWAY. On 2026-09-02, 12 of 16 audit_result_hook
       sends went to numbers already in conversation - 11 on a SECOND lead row for the same phone.
       Every test here was per-lead-row (`l.status`, `l.whatsapp_delivery_status`), and a fresh
       duplicate row has a null delivery status, so it sailed through. 104 numbers currently have more
       than one unarchived lead row. 'Has this NUMBER been messaged' cannot be answered from the row
       in front of you, and the SPA's own RLS scope cannot answer it either.

       ⛔ IT FAILS CLOSED. If the check cannot be made, NOTHING is queued and the operator is told.
       Every other client-side guard here is a best-effort UX filter deferring to the drip - right for
       cosmetics, wrong for this: the drip is the backstop for a number it can SEE, and queueing blind
       is what put the messages out. */
    const wantsColdGuard = isColdOutreachTemplate(template);
    const phones = [...new Set(ids.map((id) => e164(leadOf(id))).filter(Boolean))];
    let suppressed = new Set<string>();
    let contacted = new Set<string>();
    /* ⛔ THE REAL-CONTACT GUARD (2026-10-05): for a COLD template the same check also answers, per lead, "has this
       prospect had a genuine logged conversation with us?" — the ONE shared rule (SQL opener_contact_block), the
       same answer a campaign launch gets. The drip refuses it again at send time; this says so before queueing. */
    let conversation: Record<string, string> = {};
    if (phones.length || wantsColdGuard) {
      const { data: chk, error: chkErr } = await supabase.functions.invoke('process-whatsapp-queue', {
        body: { mode: 'contact_check', phones, ...(wantsColdGuard ? { lead_ids: ids } : {}) },
      });
      const res = chk as { ok?: boolean; contacted?: string[]; suppressed?: string[]; conversation?: Record<string, string> } | null;
      if (chkErr || !res?.ok) {
        toast({
          title: 'Could not check contact history',
          description: 'Nothing was queued. This check is what stops a business being messaged twice, so the queue will not run without it.',
          variant: 'destructive',
        });
        return null;
      }
      /* Compared on bare digits - the endpoint normalises both conventions, so nothing here needs to
         know that whatsapp_messages stores '447…' and contact_suppressions stores '+447…'. */
      const bare = (v: string) => v.replace(/\D/g, '');
      suppressed = new Set((res.suppressed ?? []).map(bare));
      contacted = new Set((res.contacted ?? []).map(bare));
      conversation = res.conversation ?? {};
    }
    // A SUCCESSFUL prior WhatsApp = already contacted → never re-queue (Decision 1: only a real
    // success blocks; 'simulated'/failed don't).
    const SENT_OK = new Set(['sent', 'delivered', 'read']);
    /* ⛔ EVERY SKIP NAMES ITS OWN REASON (2026-10-08). Five different facts used to be counted as one line,
       "already contacted, queued or suppressed" — which an operator reads as "these were all messaged". Measured on
       a real batch: some were already in the queue, some marked No WhatsApp earlier, some opted out. Each reason
       now has its own bucket, with up to a handful of business names so it can be traced. Contact Method is read
       by NONE of them: pressing Call sets that pill and nothing else. */
    type SkipKey = 'no_whatsapp' | 'in_queue' | 'already_sent' | 'opted_out' | 'number_in_conversation' | 'logged_conversation';
    const skipNames: Record<SkipKey, string[]> = { no_whatsapp: [], in_queue: [], already_sent: [], opted_out: [], number_in_conversation: [], logged_conversation: [] };
    const nameOf = (l: OutreachLead) => l.business_name || 'Unnamed lead';
    const queueable = idsToQueue.filter((id) => {
      const l = leadOf(id);
      if (!l) return false;
      if (l.status === 'no_whatsapp') { skipNames.no_whatsapp.push(nameOf(l)); return false; }
      if (l.status === 'queued') { skipNames.in_queue.push(nameOf(l)); return false; }
      if (SENT_OK.has((l.whatsapp_delivery_status ?? '') as string)) { skipNames.already_sent.push(nameOf(l)); return false; }
      const digits = e164(l).replace(/\D/g, '');
      if (digits && suppressed.has(digits)) { skipNames.opted_out.push(nameOf(l)); return false; }
      /* ⚠️ ONLY for cold templates. re_engage and the follow-ups EXIST to reach a number with
         history, so blocking them here would make them unqueueable for their only audience - the
         same reasoning as the drip's guard, reading the same leaf. */
      if (wantsColdGuard && digits && contacted.has(digits)) { skipNames.number_in_conversation.push(nameOf(l)); return false; }
      /* A genuine logged conversation: no cold opener. The lead keeps its status, campaign and Next Action. */
      if (wantsColdGuard && conversation[id]) { skipNames.logged_conversation.push(nameOf(l)); return false; }
      return true;
    });
    // A number WhatsApp cannot reach never enters the queue. Cold openers: ONLY a UK mobile (src/lib/
    // coldWhatsAppEligibility.ts - the drip's rule, so the two cannot disagree; no number, a landline, India and
    // Australia are all refused). Other templates keep the landline gate. The lead is flagged No WhatsApp
    // (status no_whatsapp_needs_sms - the existing marker, the status name is historical) unless it has already
    // moved past the start, so it does not stay "New" after the system has just learned it cannot be WhatsApped.
    const notReachable: Record<string, string[]> = {};
    /* ⛔ 2026-11-30 (src/lib/runLimited.ts): the writes are collected and run a few at a time, never all at once. ~1,400 at once
       (a big selection of UK landlines) failed in the browser as "Failed to fetch", one red toast each. */
    const writeTasks: Array<() => Promise<unknown>> = [];
    let queuedCount = 0;
    queueable.forEach((id) => {
      const lead = leads.find((l) => l.id === id);
      let reason: ColdNotEligibleReason | null = null;
      let lineType = classifyLineType(lead?.phone, lead?.country).lineType;
      if (wantsColdGuard) {
        const v = coldWhatsAppVerdict(lead?.phone, lead?.country, waMarkets);
        if (v.eligible === false) reason = v.reason;
      } else if (!String(lead?.phone ?? '').trim()) {
        reason = 'no_phone';
      } else if (!classifyLineType(lead?.phone, lead?.country).whatsappEligible
        /* 2026-10-19: the digit rule every template shares (src/lib/whatsAppDestination.ts). */
        || templateDestinationRefusal(toWhatsAppDigits(lead?.phone, lead?.country)) !== null) {
        reason = 'landline';
      }
      if (reason) {
        if (reason === 'landline') lineType = 'landline';
        (notReachable[reason] ??= []).push(lead ? nameOf(lead) : 'Unnamed lead');
        // A Malaysia / Singapore mobile while that country is switched off: skipped, never flagged No mobile.
        if (!marksNoMobile(reason)) return;
        const markStatus = statusWhenWhatsAppUnavailable(lead?.status) as LeadStatus;
        /* Already marked the same way (a second press on the same selection): nothing to write. */
        if (lead && lead.status === markStatus && lead.line_type === lineType) return;
        writeTasks.push(() => Promise.resolve(onUpdateLead(id, {
          status: markStatus,
          line_type: lineType,
          line_type_checked_at: now,
        })));
        return;
      }
      queuedCount++;
      // Reset whatsapp_attempts so a re-queued (whatsapp_failed) lead gets fresh retries.
      // Capture the pre-queue status so cancelling restores it (not a wipe to not_contacted).
      /* ⛔ THE TEMPLATE IS STORED EXACTLY AS CHOSEN (2026-09-23 — the 50/50 opener split that used to
         substitute here is gone). This write IS the assignment: the queue sends whatsapp_template as
         stored, so a retry, a delay or a later change of the selected opener cannot switch it. */
      const patch: Partial<OutreachLead> = {
        status: 'queued', queued_at: now, whatsapp_attempts: 0,
        whatsapp_template: template,
        queued_by_user_id: user?.id ?? null,
        previous_status: lead?.status ?? null,
        line_type: lineType, // cache the offline result
        contact_method: 'whatsapp', // attribute to WhatsApp immediately (cleared on cancel / permanent fail)
      };
      writeTasks.push(() => Promise.resolve(onUpdateLead(id, patch)));
    });
    const skipLine = (key: SkipKey, label: string) => ({ n: skipNames[key].length, label, names: skipNames[key] });
    const skippedLines = [
      ...offerSkips,
      skipLine('logged_conversation', QUEUE_SKIP_LABEL.contacted_by_phone),
      skipLine('number_in_conversation', 'number already in a conversation (probably a duplicate lead row)'),
      skipLine('already_sent', 'already messaged on WhatsApp'),
      skipLine('in_queue', 'already in the queue'),
      skipLine('no_whatsapp', 'already marked No WhatsApp'),
      skipLine('opted_out', 'asked not to be contacted'),
      ...(Object.keys(notReachable) as ColdNotEligibleReason[]).map((r) => ({ n: notReachable[r].length, label: COLD_NOT_ELIGIBLE_LABEL[r], names: notReachable[r] })),
    ];
    if (opts.inSplit) {
      /* The split waits for this group's writes before it reports, so its one summary is true when it is shown. */
      await runLimited(writeTasks);
      announceQueueChanged();
      return { queued: queuedCount, skipped: skippedLines, offerWarn };
    }
    recordQueueBatch(queuedCount, skippedLines);
    /* The one queue (both roles) re-reads once the writes have landed. */
    void runLimited(writeTasks).then(() => announceQueueChanged());
    setSelectedIds(new Set());
    setQueueDialogOpen(false);
    const tmplLabel = WHATSAPP_TEMPLATES.find((t) => t.value === template)?.label ?? template;
    /* ⚠️ THE NUMBER-LEVEL BLOCK GETS ITS OWN LINE. Folded into one "skipped" it would read as
       "already contacted", which an operator takes to mean THIS lead - hiding the fact that the
       block came from a DIFFERENT lead row carrying the same phone. That distinction is the whole
       finding of 2026-09-02, and it is what tells you a duplicate row exists. */
    const notes = skippedLines.filter((s) => s.n > 0).map((s) => `${s.n} not queued — ${s.label}`).join('. ');
    const skippedTotal = ids.length - queuedCount;
    toast({
      title: `Queued ${queuedCount} for WhatsApp`,
      description: `Template: ${tmplLabel}. ${skippedTotal > 0 ? `${skippedTotal} skipped${notes ? ': ' + notes + '.' : '.'} ` : ''}${offerWarn ? `Check: ${offerWarn}. ` : ''}Sends within the daily 7am–9:30pm UK window, at the queue's daily cap (shown live on the queue panel).`,
    });
    return null;
  };

  /* ── Split across templates (Paul, 2026-11-29; src/lib/queueTemplateSplit.ts) ──────────────────────────────────────
     The plan (which lead gets which template) is drawn ONCE, at random, when the confirm step opens; that exact plan is
     queued. Each group then goes through handleQueueForWhatsApp with its own template, so nothing about the queue,
     its checks or its limits differs from a one-template batch. */
  const splitTemplateLabel = (t: string) => WHATSAPP_TEMPLATES.find((x) => x.value === t)?.label ?? t;
  const splitCountsNow = splitMode === 'even' ? evenCounts(selectedIds.size, splitTemplates.length) : splitCounts;
  const splitTemplateRefusal = (t: string): string | null => {
    if (!t) return null;
    if (NOT_SPLITTABLE.has(t)) return `${splitTemplateLabel(t)} has its own follow-up lane and can't be split.`;
    if (STALE_OFFER_TEMPLATES.has(t)) return `${splitTemplateLabel(t)} quotes the old price, so it is blocked.`;
    if (openerBlocked(t)) return t === VIDEO_HOW_IT_WORKS ? videoStatus.reason : `${splitTemplateLabel(t)} is waiting on Meta approval.`;
    if (manualOnly(t)) return `${splitTemplateLabel(t)} is sent by hand only, never queued.`;
    return null;
  };
  const splitIssue = splitOn
    ? (splitTemplates.map(splitTemplateRefusal).find(Boolean) ?? splitProblem(splitTemplates, splitCountsNow, selectedIds.size))
    : null;
  const openSplitConfirm = () => {
    if (needsFullList() || splitIssue) return;
    setSplitPlan(assignSplit(Array.from(selectedIds), splitTemplates, splitCountsNow, cryptoRng()));
  };
  const handleQueueSplit = async (plan: SplitGroup[], opts: { crossOwnerConfirmed?: boolean; callCampaignConfirmed?: boolean } = {}) => {
    if (needsFullList()) return;
    const all = plan.flatMap((g) => g.ids);
    const allSet = new Set(all);
    const refusal = plan.map((g) => splitTemplateRefusal(g.template) ?? (g.template ? null : 'A group has no template.')).find(Boolean);
    if (refusal) { toast({ title: 'Nothing queued', description: refusal, variant: 'destructive' }); return; }
    /* The same two questions a one-template batch asks, asked ONCE for the whole split, before any group is queued. */
    const ownerCheck = contactScopeCheck(leads.filter((l) => allSet.has(l.id)), role, user?.id);
    if (ownerCheck.refuse) { toast({ title: 'Nothing queued', description: 'Only your own leads can be queued.', variant: 'destructive' }); return; }
    if (ownerCheck.needsConfirm && !opts.crossOwnerConfirmed) { toast({ title: 'Nothing queued', description: 'These include leads other people own. Confirm "Queue split across team" first.', variant: 'destructive' }); return; }
    if (!opts.callCampaignConfirmed) {
      const cc = await callCampaignLeads(supabase, leads.filter((l) => allSet.has(l.id)));
      if (!cc.ok) { toast({ title: 'Nothing queued', description: 'Could not check which campaigns these leads are in, so nothing was queued. Try again.', variant: 'destructive' }); return; }
      if (cc.leads.length > 0) { setSplitPlan(null); setCallCampaignConfirm({ template: '', count: cc.leads.length, crossOwnerConfirmed: !!opts.crossOwnerConfirmed, split: plan }); return; }
    }
    setSplitBusy(true);
    const done: Array<{ template: string; queued: number; skipped: QueueSkip[]; offerWarn: string; failed: boolean }> = [];
    try {
      for (const g of plan) {
        const r = await handleQueueForWhatsApp(g.template, { crossOwnerConfirmed: true, callCampaignConfirmed: true, only: g.ids, inSplit: true });
        done.push({ template: g.template, queued: r?.queued ?? 0, skipped: r?.skipped ?? [], offerWarn: r?.offerWarn ?? '', failed: !r });
      }
    } finally {
      setSplitBusy(false);
    }
    const total = done.reduce((s, d) => s + d.queued, 0);
    /* One batch record for the queue summary; each skip line says which template's group it came from. */
    recordQueueBatch(total, done.flatMap((d) => d.skipped.filter((s) => s.n > 0).map((s) => ({ ...s, label: `${s.label} (${splitTemplateLabel(d.template)})` }))));
    setSplitPlan(null);
    setSelectedIds(new Set());
    setQueueDialogOpen(false);
    onRefreshLeads?.();
    announceQueueChanged();
    const perTemplate = done.map((d, i) => `${splitTemplateLabel(d.template)}: ${d.failed ? 'not queued' : `${d.queued} of ${plan[i].ids.length}`}`).join(' · ');
    const skippedN = all.length - total;
    const warn = done.map((d) => d.offerWarn).filter(Boolean).join('; ');
    toast({
      title: `Queued ${total} for WhatsApp, split across ${plan.length} templates`,
      description: `${perTemplate}. ${skippedN > 0 ? `${skippedN} skipped by the usual checks (see the queue summary). ` : ''}${warn ? `Check: ${warn}. ` : ''}Sends within the daily 7am–9:30pm UK window, at the queue's daily cap.`,
      variant: total ? undefined : 'destructive',
    });
  };

  // Archive selected leads
  const handleArchiveSelected = () => {
    if (needsFullList()) return;
    if (selectedIds.size === 0) return;
    if (onArchiveSelected) {
      onArchiveSelected(Array.from(selectedIds));
      setSelectedIds(new Set());
    }
  };

  // Delete selected leads
  const handleDeleteSelected = () => {
    if (needsFullList()) return;
    if (selectedIds.size === 0) return;
    if (onDeleteSelected) {
      onDeleteSelected(Array.from(selectedIds));
      setSelectedIds(new Set());
    }
  };

  // Reset selected leads: fully wipe (outreach_leads + added-history) so they're
  // re-addable. Deliberate, confirmed — different from Remove which keeps the ledger.
  const handleResetSelected = async () => {
    if (needsFullList()) return;
    if (selectedIds.size === 0 || !onResetSelected) return;
    const n = selectedIds.size;
    const ok = await confirm({
      title: `Reset ${n} lead${n === 1 ? '' : 's'}?`,
      description: `This fully removes ${n === 1 ? 'it' : 'them'} and clears the added-history, so they can be added again. Use this for test leads or to start over.`,
      confirmLabel: 'Reset', testId: 'reset-confirm',
    });
    if (!ok) return;
    onResetSelected(Array.from(selectedIds));
    setSelectedIds(new Set());
  };

  // Reset selected leads "to fresh" (confirmed via AlertDialog): server-side deletes
  // the site + nulls enrichment + clears cache; keeps the lead/identity/notes/status/
  // history. Runs only after the dialog's action is clicked.
  const handleResetToFreshSelected = () => {
    if (needsFullList()) return;
    if (selectedIds.size === 0 || !onResetToFreshSelected) return;
    onResetToFreshSelected(Array.from(selectedIds));
    setSelectedIds(new Set());
    setResetFreshOpen(false);
  };

  const exportToCsv = async (mode: 'crm' | 'import' = 'crm') => {
    if (needsFullList()) return;
    // ⛔ Admin only (perms.exportData) — the button is not rendered for Sales and the server refuses one.
    if (!perms.exportData) return;
    const leadsToExport = selectedIds.size > 0 
      ? filteredAndSortedLeads.filter(l => selectedIds.has(l.id))
      : filteredAndSortedLeads;
      
    if (leadsToExport.length === 0) {
      toast({
        title: 'No leads to export',
        description: selectedIds.size > 0 
          ? 'No leads selected for export.'
          : 'There are no leads matching your current filters.',
        variant: 'destructive',
      });
      return;
    }

    // Standard CSV escape: only quote if cell contains comma, quote, CR, or LF
    const csvEscape = (value: string): string => {
      if (/[",\r\n]/.test(value)) {
        return `"${value.replace(/"/g, '""')}"`;
      }
      return value;
    };

    const normalizeDate = (dateStr: string | null): string => {
      if (!dateStr) return '';
      return dateStr.split('T')[0];
    };

    const buildCsv = (headers: string[], rows: Array<Array<string | number | null | undefined>>) => {
      return [headers, ...rows]
        .map((row) => row.map((cell) => csvEscape(String(cell ?? ''))).join(','))
        .join('\r\n');
    };

    const crmHeaders = [
      'businessName',
      'contactPerson',
      'phone',
      'email',
      'googleMapsUrl',
      'notes',
      'status',
      'nextAction',
      'nextActionDate',
      'country',
      'address',
      'category',
    ];

    const crmRows = leadsToExport.map((lead) => [
      lead.business_name,
      '', // contactPerson - not stored in this app
      lead.phone || '',
      lead.email || '',
      lead.google_maps_url || '',
      lead.notes || '',
      lead.status,
      lead.next_action || '',
      normalizeDate(lead.next_action_date),
      lead.country || '',
      lead.address || '',
      lead.category || '',
    ]);

    // Other app importer (per its UI): requires businessName, optionally accepts only these columns
    const importHeaders = ['businessName', 'contactPerson', 'phone', 'email', 'googleMapsUrl', 'notes'];
    const importRows = leadsToExport.map((lead) => [
      lead.business_name,
      '',
      lead.phone || '',
      lead.email || '',
      lead.google_maps_url || '',
      lead.notes || '',
    ]);

    const csvContent = mode === 'import' ? buildCsv(importHeaders, importRows) : buildCsv(crmHeaders, crmRows);

    /* Every export is recorded (who, when, rows, filter) before the file is made; a failed record downloads nothing. */
    const logged = await logDataAccess(supabase, 'export_csv', leadsToExport.length, null, { view: 'outreach', mode, selected: selectedIds.size, status: statusFilter });
    if (!logged.ok) {
      toast({ title: 'Export not downloaded', description: logged.message, variant: 'destructive' });
      return;
    }

    try {
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download =
        mode === 'import'
          ? `import-businesses-${new Date().toISOString().split('T')[0]}.csv`
          : `outreach-leads-${new Date().toISOString().split('T')[0]}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      // Export complete — no toast
    } catch (err) {
      console.error('CSV export failed:', err);
      toast({
        title: 'Export failed',
        description: 'Failed to export leads to CSV. Please try again.',
        variant: 'destructive',
      });
    }
  };

  /* Over every loaded lead, so a pair is still a pair when one half is filtered out. */
  const sharedPhoneIds = useMemo(() => sharedPhoneLeadIds(leadsWithOptimistic), [leadsWithOptimistic]);

  /* ⛔ ONE ROW STATUS FOR THE PILL AND THE FILTER (2026-10-01). Both read rowSalesState → pillStatusOf over the
     SAME facts, loaded for EVERY lead (useAllLoggedContacts), so a lead reached by phone is "Contacted" in its
     pill and under the Contacted filter alike, on whichever page it sits. (It used to filter on the stored
     WhatsApp status while the pill read the logged contacts of the visible page only.) */
  const lastLogged = useAllLoggedContacts();
  const rowSalesState = useCallback((lead: OutreachLead): SalesStateView => {
    const lc = lastLogged.data?.get(lead.id);
    return salesStateOf({ ...lead, lastLogged: lc ? { outcome: lc.outcomeValue ?? '', at: lc.at, reached: lc.everReached } : null });
  }, [lastLogged.data]);

  const filteredAndSortedLeads = useMemo(() => {
    // While the active leads are still loading, archived rows stay out, so every visible count is
    // active-loaded against active-total (src/lib/outreachLoad.ts). Complete → unchanged.
    // (loadState only matters through listComplete, which is in the deps; the fallback object is new each render.)
    let result = visibleWhileLoading(loadState, [...leadsWithOptimistic], isArchiveView);
    result = rowsForArchiveView(result, archiveView);
    // A list a link opened (?show=, e.g. the dashboard's "no trade stored" count) — the same rule as the count.
    if (preset === 'no_trade') result = result.filter((lead) => isLiveLeadWithoutTrade(lead));

    // Filter by search
    if (searchQuery) {
      const query = searchQuery.toLowerCase();
      // Normalize query for phone search (remove spaces and non-digits)
      const normalizedQuery = query.replace(/\s+/g, '');
      const isPhoneSearch = /^\d+$/.test(normalizedQuery);
      
      result = result.filter((lead) => {
        // Check business name and address normally
        if (lead.business_name.toLowerCase().includes(query)) return true;
        if (lead.address?.toLowerCase().includes(query)) return true;
        // The CSV import's batch name ("Ethan batch 14 Oct") — searching it lists the batch (2026-10-14).
        if (lead.import_batch?.toLowerCase().includes(query)) return true;

        // For phone, normalize by removing spaces for comparison
        if (lead.phone) {
          const normalizedPhone = lead.phone.replace(/\s+/g, '').toLowerCase();
          // If user typed only digits, compare normalized versions
          if (isPhoneSearch) {
            return normalizedPhone.includes(normalizedQuery);
          }
          // Otherwise do normal search
          return normalizedPhone.includes(query.replace(/\s+/g, ''));
        }
        
        return false;
      });
    }

    // Filter by location
    /* 2026-11-30 (src/lib/locationFilter.ts): address, country, search, town; an Australian state or city matches Australian leads. */
    if (locationFilter.trim()) {
      result = result.filter((lead) => leadMatchesLocation(lead as never, locationFilter));
    }

    // Filter by status
    if (statusFilter !== 'all') {
      /* ⛔ THE PAID SENTINEL IS TESTED FIRST, AND IT READS THE MONEY, NOT THE STATUS. `paid` means
         `amount_paid > 0` everywhere (CLAUDE.md §6): a customer moved on to `in_delivery` is still
         paid, so filtering on `payment_received` would hide exactly the people Paul is mid-delivery
         with, and a £0 lead dragged to `payment_received` would be counted as one of them.
         It must come BEFORE statusesForFilter, which returns [] for this value on purpose — falling
         through would show an empty table and read as "no paying customers". */
      if (isPaidFilterValue(statusFilter)) {
        /* ⛔ NOT ON A PARTIAL LIST. A paying client outside the newest 1,000 would simply be missing
           from "Paid (money in)" — the one place customers are listed. Until every lead has loaded the
           filter is not applied (and cannot be chosen); the filters row says so. */
        if (listComplete) result = result.filter((lead) => isPaidLead(lead));
      } else {
        /* ⛔ THE ONE MATCH, shared with the Inbox (src/lib/statusFilter.ts): the status the row's pill SHOWS
           (pillStatusOf over rowSalesState) is in the option's group — "No WhatsApp" covers the mobile with no
           account and the landline; an unknown value narrows, never widens — and "Interested ⭐" is the gold
           star whatever the status (isStarred). */
        result = result.filter((lead) => shownStatusMatches(statusFilter, lead, rowSalesState(lead)));
      }
    }

    /* ── SHARES A PHONE WITH ANOTHER LIVE LEAD ────────────────────────────────────────────
       ⛔ THE SET IS BUILT FROM EVERY LOADED LEAD, NOT FROM THE FILTERED VIEW. A duplicate whose
       twin is hidden by the current filter is still a duplicate — computing it after filtering
       would quietly under-report exactly the pairs that matter, which is how the August incident
       stayed invisible. */
    // Same rule: a twin that has not loaded yet would hide the pair, so this waits for the whole list.
    if (sharedPhoneOnly && listComplete) {
      result = result.filter((lead) => sharedPhoneIds.has(lead.id));
    }

    /* ── PRODUCT: WHICH PITCH, NOT WHERE IN THE CONVERSATION ──────────────────────────────
       ⛔ UNDECIDED IS ITS OWN CHOICE AND IS TESTED SEPARATELY. It is the pile that matters most
       — 421 leads sat at report_sent with no decision recorded — so it needs to be selectable,
       and it cannot be expressed as "one of the three products" because it is the absence of
       one. `productOf` returns null for undecided AND for an unrecognised value, so a value this
       build does not know about surfaces here instead of joining a pile silently. */
    /* Next Action (both roles): the lead's own stored action and London day. */
    if (naWhen !== 'all' || naKind !== 'all') {
      const today = londonToday();
      result = result.filter((lead) => passesNextActionFilter(lead, naWhen, naKind, today));
    }
    /* Owner: already applied — `leads` is the page's owner scope (src/lib/outreachOwnerScope.ts). */

    /* ⛔ "Already Visible" is HIDDEN FROM THE DEFAULT LIST — a lead AI already names (>=3 of 6),
       parked so it is not chased. It stays fully reachable: the status filter offers it permanently
       (a static option — see OUTREACH_STATUS_OPTIONS), and selecting it runs the wanted-status path
       ABOVE, which shows exactly these rows. So the hide fires ONLY when no specific status is chosen.
       All active leads are already loaded client-side (useOutreach fetches every non-archived lead),
       so this is a reveal, not a fetch. */
    if (statusFilter === 'all') {
      result = result.filter((lead) => lead.status !== 'already_visible');
    }

    // Filter: the ⭐ Interested toggle — the star only (isStarred, the same rule as the status filter's
    // "Interested ⭐"). Kept as well as that option: it combines with a status ("Contacted" + ⭐).
    if (trackedOnly) {
      result = result.filter((lead) => isStarred(lead));
    }

    // Contactability filters (AND) — only REAL stored values, matching the row icons.
    if (hasEmail) result = result.filter((lead) => !!lead.email);
    if (hasInstagram) result = result.filter((lead) => !!lead.instagram_url);
    if (hasFacebook) result = result.filter((lead) => !!lead.facebook_url);
    // Worth trying on WhatsApp (whatsAppCapability.ts): verified, or a mobile not yet tried — never a number Meta rejected.
    if (hasWhatsApp) result = result.filter((lead) => isWhatsAppWorthTrying(whatsAppCapabilityOf(lead)));

    // Hide leads confirmed not on WhatsApp (permanent 131026 → status='no_whatsapp').
    if (hideNoWhatsApp) result = result.filter((lead) => lead.status !== 'no_whatsapp');

    // Hide leads marked not interested (status='not_interested').
    if (hideNotInterested) result = result.filter((lead) => lead.status !== 'not_interested');

    cantCallHiddenRef.current = showCantCall ? 0 : result.filter((lead) => callOfLead(lead).status === 'cannot').length;
    if (!showCantCall) result = result.filter((lead) => callOfLead(lead).status !== 'cannot');

    // Listing-level signal filters (free, derived from stored website; AND).
    if (sigWebsite) result = result.filter((lead) => isOwnWebsite(lead.website));
    /* Their own site is absent OR it is a Facebook/directory listing — the same test the mockup
       trigger refuses on, so the filter and the auto-verdict agree on who counts. */
    if (sigNoWebsite) result = result.filter((lead) => !isOwnWebsite(lead.website));
    if (sigFacebook) result = result.filter((lead) => isFacebookListing(lead.website));
    if (sigInstagram) result = result.filter((lead) => isInstagramListing(lead.website));

    /* Room to improve the website: the SAME view the row's pill draws (siteScoreViewFor), so the filter, the sort and the
       pill can never disagree. */
    const siteView = (lead: OutreachLead) => siteScoreViewFor(lead.website, crawlByLeadId.get(lead.id)?.siteScore);
    if (siteGroup !== 'all') result = result.filter((lead) => siteScoreGroupOf(siteView(lead)) === siteGroup);
    if (riskFilter !== 'all') result = result.filter((lead) => siteRiskMatches(crawlByLeadId.get(lead.id)?.siteRisk, riskFilter));
    if (secFilter !== 'all') result = result.filter((lead) => securityFindingMatches(crawlByLeadId.get(lead.id)?.siteRisk, secFilter));
    if (downFilter !== 'all') result = result.filter((lead) => siteDownMatches(crawlByLeadId.get(lead.id)?.siteRisk, downFilter));
    if (wpFilter !== 'all') result = result.filter((lead) => wordPressMatches(crawlByLeadId.get(lead.id)?.siteRisk, wpFilter));
    if (mobileFilter !== 'all') result = result.filter((lead) => ukMobileMatches(lead.phone, mobileFilter));
    if (ltdOnly) result = result.filter((lead) => isLtdOrLlpLead(lead as { id: string; address?: string | null; place_id?: string | null }, storedCompanyTypes.rows));
    if (readyView) result = result.filter((lead) => isReadyToMessage(lead, campaignNameByLead?.[lead.id], crawlByLeadId.get(lead.id)?.siteRisk, messagedIds));
    if (wpRiskView) result = result.filter((lead) => isWordPressRiskReady(lead, campaignNameByLead?.[lead.id], crawlByLeadId.get(lead.id)?.siteRisk, messagedIds));
    /* Opportunity: the SAME result the row's cell draws (oppByLeadId), so the filter, the sort and the cell agree. */
    const oppOf = (lead: OutreachLead) => oppByLeadId.get(lead.id) ?? null;
    if (oppGroup !== 'all') result = result.filter((lead) => { const o = oppOf(lead); return !!o && oppGroupOf(o) === oppGroup; });
    if (oppCriticalOnly) result = result.filter((lead) => oppOf(lead)?.critical === true);

    // Sort
    result.sort((a, b) => {
      let comparison = 0;

      switch (sortField) {
        case 'business_name':
          comparison = a.business_name.localeCompare(b.business_name);
          break;
        case 'status':
          comparison = a.status.localeCompare(b.status);
          break;
        case 'next_action_date':
          /* Most overdue first, then soonest, then set-with-no-date, then none — and a cleared action
             ('none') never sorts as due by a stale date (nextActionSortKey). */
          comparison = nextActionSortKey(a).localeCompare(nextActionSortKey(b));
          break;
        case 'last_contact': {
          /* When we last reached out: the last WhatsApp sent, or (admin rows) the last logged attempt. */
          const lc = (l: OutreachLead) => Math.max(l.whatsapp_sent_at ? Date.parse(l.whatsapp_sent_at) : 0, l.last_outreach_attempt_at ? Date.parse(l.last_outreach_attempt_at) : 0);
          comparison = lc(a) - lc(b);
          break;
        }
        case 'created_at':
          comparison = new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
          break;
        case 'opportunity': {
          /* Best opportunity first (highest score), then incomplete (critical first), then excluded (oppSortKey). */
          const ka = oppOf(a); const kb = oppOf(b);
          comparison = (ka ? oppSortKey(ka) : 400) - (kb ? oppSortKey(kb) : 400);
          break;
        }
        case 'site_score':
          /* Most room to improve first (lowest number), the states after (siteScoreSortKey). */
          comparison = siteScoreSortKey(siteView(a)) - siteScoreSortKey(siteView(b));
          break;
        case 'tracked':
          // Tracked (is_potential_work) leads first.
          comparison = (b.is_potential_work ? 1 : 0) - (a.is_potential_work ? 1 : 0);
          break;
      }

      return sortDirection === 'asc' ? comparison : -comparison;
    });

    /* Mobile / landline leads first, then freephone-only, then no number, then (shown) can't-call — the chosen sort kept within each. */
    return sortByCallable(result, callOfLead);
  }, [leadsWithOptimistic, listComplete, isArchiveView, archiveView, preset, searchQuery, locationFilter, statusFilter, naWhen, naKind, sharedPhoneOnly, sharedPhoneIds, trackedOnly, hasEmail, hasInstagram, hasFacebook, hasWhatsApp, hideNoWhatsApp, hideNotInterested, sigWebsite, sigNoWebsite, sigFacebook, sigInstagram, siteGroup, riskFilter, secFilter, downFilter, wpFilter, mobileFilter, ltdOnly, readyView, wpRiskView, messagedIds, campaignNameByLead, storedCompanyTypes.rows, crawlByLeadId, oppGroup, oppCriticalOnly, oppByLeadId, sortField, sortDirection, rowSalesState, showCantCall, callOfLead]);
  /* How many leads the "we can't call" line hides: counted on the list with every OTHER filter applied. */
  const cantCallCount = useMemo(() => showCantCall ? filteredAndSortedLeads.filter((l) => callOfLead(l).status === 'cannot').length : cantCallHidden(), [showCantCall, filteredAndSortedLeads, callOfLead]); // eslint-disable-line react-hooks/exhaustive-deps

  // Bulk "Find emails" — free website crawl (extract-email) over the filtered leads
  // with a website and no email yet, persisting to outreach_leads.email via updateLead.
  /* Which statuses the email crawl targets. Defaults to the two that make sense — WhatsApp could
     not reach them, or an opener went unanswered. Held here rather than in the hook so the count on
     the button and the set actually crawled can never disagree. */
  const [crawlStatuses, setCrawlStatuses] = useState<LeadStatus[]>([...CRAWLABLE_STATUSES_DEFAULT]);

  /* ⛔ THE SAME TEST THE PUSH TRIAGE USES. bulk-jobs' triageForPush refuses a lead on
     `!String(l.email ?? "").trim()`, so this selection must trim too — otherwise a whitespace-only
     address would be TICKED here and then refused there as "no email address", which is exactly the
     row-says-yes/push-says-no mismatch this pair of changes closes. One rule, both ends.
     ⚠️ Scoped to filteredAndSortedLeads: it selects what is IN VIEW, never the whole book.
     ⚠️ DECLARED HERE, BELOW filteredAndSortedLeads — it cannot sit with the other selection
     handlers further up, because that is above the list it reads (TS2448). */
  const leadsWithEmail = useMemo(
    () => filteredAndSortedLeads.filter((l) => !!(l.email ?? '').trim()),
    [filteredAndSortedLeads],
  );
  /* Replaces the selection rather than adding to it: "select all with email" is a statement about
     what should be ticked, not an increment. Pressing it twice is idempotent. */
  const handleSelectAllWithEmail = () => {
    if (needsFullList()) return;
    setSelectedIds(new Set(leadsWithEmail.map((l) => l.id)));
  };

  const {
    findEmails,
    cancel: cancelFindEmails,
    finding: findingEmails,
    progress: emailProgress,
    withWebsiteCount,
    crawlPlan,
    usingSelection: crawlUsingSelection,
    /* ⛔ `leads`, NOT `filteredAndSortedLeads`, WHEN RESOLVING A SELECTION. Rows are ticked from the
       visible list, but the filter can change afterwards — resolving against the filtered view would
       silently drop the ticked leads that are no longer on screen, crawl fewer than the button said,
       and look like the crawl having failed on exactly the leads the operator cared about. The hook
       intersects with selectedIds itself, so passing the full list cannot widen the set. */
  } = useOutreachFindEmails(
    selectedIds.size > 0 ? leads : filteredAndSortedLeads,
    onUpdateLead ?? (async () => null),
    crawlStatuses,
    selectedIds,
  );

  const newestLeadId = useMemo(() => {
    if (leads.length === 0) return null;
    let newest = leads[0];
    for (let i = 1; i < leads.length; i++) {
      const candidate = leads[i];
      if (new Date(candidate.created_at).getTime() > new Date(newest.created_at).getTime()) {
        newest = candidate;
      }
    }
    return newest.id;
  }, [leads]);

  useEffect(() => {
    if (!newestLeadId) return;
    const prev = prevNewestLeadIdRef.current;

    // Only jump when the newest lead actually changed (i.e. a new lead was inserted).
    if (prev && prev !== newestLeadId) {
      setCurrentPage(1);
    }

    prevNewestLeadIdRef.current = newestLeadId;
  }, [newestLeadId]);

  const totalPages = Math.ceil(filteredAndSortedLeads.length / ITEMS_PER_PAGE);

  // If restoring state lands on a page that no longer exists (after filters/search), clamp it.
  useEffect(() => {
    const safeTotal = totalPages || 1;
    if (currentPage > safeTotal) setCurrentPage(safeTotal);
  }, [currentPage, totalPages]);

  /* ══ PREVIOUS / NEXT IN THE POPUP (Focus Mode's stepping, moved here 2026-10-01) ══
     Through the whole filtered, sorted list (every page), in the order shown. A lead that drops out of the
     list while open (marked Not interested, say) keeps its place: Next opens whatever took that place. */
  const stepPlace = useRef(0);
  const detailIdx = detailLead ? filteredAndSortedLeads.findIndex((l) => l.id === detailLead.id) : -1;
  if (detailIdx >= 0) stepPlace.current = detailIdx;
  const openStep = (l: OutreachLead | undefined) => { if (!l) return; setDetailTab(undefined); setDetailLogContact(false); setDetailNumberPopup(false); setDetailLead(l); };
  const detailStepper: LeadStepper | null = !detailLead || filteredAndSortedLeads.length === 0 ? null : detailIdx >= 0
    ? { index: detailIdx, total: filteredAndSortedLeads.length,
        onPrev: detailIdx > 0 ? () => openStep(filteredAndSortedLeads[detailIdx - 1]) : undefined,
        onNext: detailIdx < filteredAndSortedLeads.length - 1 ? () => openStep(filteredAndSortedLeads[detailIdx + 1]) : undefined }
    : { index: Math.min(stepPlace.current, filteredAndSortedLeads.length - 1), total: filteredAndSortedLeads.length,
        onPrev: stepPlace.current > 0 ? () => openStep(filteredAndSortedLeads[stepPlace.current - 1]) : undefined,
        onNext: stepPlace.current < filteredAndSortedLeads.length ? () => openStep(filteredAndSortedLeads[stepPlace.current]) : undefined };

  const paginatedLeads = filteredAndSortedLeads.slice(
    (currentPage - 1) * ITEMS_PER_PAGE,
    currentPage * ITEMS_PER_PAGE
  );
  /* "Select this page" vs "Select all" (2026-10-14): the ids each button ticks. Bulk actions still read selectedIds. */
  const pageLeadIds = paginatedLeads.map((l) => l.id);
  const allLeadIds = useMemo(() => filteredAndSortedLeads.map((l) => l.id), [filteredAndSortedLeads]);
  /* The row scores — read for THIS PAGE's ready rows only (useOutreachRowScores), never the whole book. */
  const scoreLeads = paginatedLeads.filter((l) => !isDemoLead(l.id) && rowCheck(l).kind === 'ready')
    .map((l) => ({ id: l.id, business_name: l.business_name, website: l.website ?? null }));
  const rowScores = useOutreachRowScores(scoreLeads, scoreLeads.map((l) => auditsByLead[l.id]?.runId ?? '').join(','));
  /** The call screen: the lead's workspace on its Call tab (the same door the old results panel used). */
  const openCallScreen = (l: OutreachLead) => { setDetailTab('call'); setDetailLogContact(false); setDetailNumberPopup(false); setDetailLead(l); };
  /** Retry a failed check: a rep starts it straight away, exactly like the toolbar press (the server judges
   *  allowance and reuse); the admin gets the single AI check popup. */
  const retryCheck = (l: OutreachLead) => {
    if (isDemoLead(l.id)) return;
    if (onSalesCheck && perms.salesChecks) onSalesCheck([l.id]); else setAuditLead(l);
  };
  const aiCheckFor = (l: OutreachLead, className?: string) => {
    const st = rowCheck(l);
    return (
      <AiCheckSummary state={st} className={className}
        score={st.kind === 'ready' ? rowScores.data?.[l.id] : undefined}
        scoreLoading={rowScores.isFetching}
        onCallScreen={isDemoLead(l.id) ? undefined : () => openCallScreen(l)}
        onRetry={readOnly ? undefined : () => retryCheck(l)} />
    );
  };
  /* "Open next ready" walks the list AS SHOWN — owner scope, filters and sort already applied. */
  /* …and never offers a lead we can't call, even while "Show N we can't call" is on. */
  const callQueueLeads = useMemo(() => filteredAndSortedLeads.filter((l) => inCallQueue(callOfLead(l))), [filteredAndSortedLeads, callOfLead]);
  const nextReady = nextReadyLead<OutreachLead>(callQueueLeads, rowCheck, nextOpened);
  const readyLeft = readyCount<OutreachLead>(callQueueLeads, rowCheck, nextOpened);
  const openNextReady = () => {
    if (!nextReady) return;
    const s = new Set(nextOpened); s.add(nextReady.id); saveNextOpened(s);
    openCallScreen(nextReady);
  };
  const showCheckBar = !readOnly && !isArchiveView && (perms.salesChecks || readyLeft > 0 || nextOpened.size > 0);
  /* The newest logged contact for the rows on this page only (lead state audit, 2026-09-30) — the
     "Call · Left voicemail · 2h ago" line under the pipeline pill. Read per page, never the whole book. */
  /* The logged contacts behind the row's tooltip and Next Action hint are the same all-leads map as above. */
  /* THE ROW'S SALES STATE (Paul, 2026-09-30: "actions visibly change the lead wherever the rep is
     working") — the same reading as Focus Mode and the popup (leadState.salesStateOf), from the row, its
     last logged contact and the Wrong number mark. ⛔ ONE PILL (2026-10-01): it is handed to the status
     control, which draws the ONE solid pipeline pill and uses the stage only for its tooltip. */
  // rowSalesState is defined once above the filter (the pill and the filter share it).

  // Always point walkthrough Step 5 to a visible, actionable track button
  const walkthroughTrackLeadId = (
    paginatedLeads.find(l => l.id === lastContactedLeadId && !l.is_potential_work)?.id
    || paginatedLeads.find(l => !l.is_potential_work)?.id
    || null
  );

  // Sorting is consolidated into the single "Sort by" dropdown in the toolbar — the
  // per-column header sort buttons were removed (one place to sort).

  /* Overdue next actions — the shared rule (a cleared action is never due; London days). The count is a
     button: it opens exactly that list. */
  const overdueToday = londonToday();
  const overdueCount = leads.filter((l) => !l.is_archived && passesNextActionFilter(l, 'overdue', 'all', overdueToday)).length;

  return (
    <Card className="bg-card/50 border-border/50">
      <CardHeader className="border-b border-border/50 px-4 sm:px-6">
        <div className="flex flex-col gap-3 sm:gap-4">
          {/* Title row */}
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <ClipboardList className="h-4 w-4 sm:h-5 sm:w-5 text-primary" />
            <CardTitle className="text-base sm:text-lg">
              {isArchiveView || archiveView === 'archived' ? 'Archived' : 'Outreach'}
              <span className="ml-1.5 sm:ml-2 text-xs sm:text-sm font-normal text-muted-foreground">
                ({archiveView === 'all' ? leadCountLabel(loadState, leads.length) : archiveView === 'active' ? leadCountLabel(loadState, rowsForArchiveView(leads, 'active').length) : rowsForArchiveView(leads, 'archived').length.toLocaleString()})
              </span>
              {/* Whose leads these are, said beside the count whenever it is wider than the admin's own. */}
              {onOwnerScopeChange && ownerScope !== OWNER_SCOPE_MINE && (
                <span data-testid="owner-scope-badge" className="ml-1.5 sm:ml-2 rounded-full border border-amber-500/60 bg-amber-500/10 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                  {ownerScopeLabel(ownerScope, memberName)}
                </span>
              )}
              {selectedIds.size > 0 && (
                <span className="ml-1.5 sm:ml-2 text-xs sm:text-sm font-normal text-primary">
                  {selectedIds.size} sel
                </span>
              )}
              {!isArchiveView && overdueCount > 0 && (
                <button type="button" onClick={() => { setNaWhen('overdue'); setNaKind('all'); setSortField('next_action_date'); setSortDirection('asc'); setCurrentPage(1); }}
                  className="ml-1.5 sm:ml-2 text-xs sm:text-sm font-normal text-destructive hover:underline" title="Show the leads whose next action is overdue">
                  {overdueCount} overdue
                </button>
              )}
            </CardTitle>
          </div>
          {/* What this view holds, in one sentence (admin) — the ownership model said on the screen, not inferred. */}
          {onOwnerScopeChange && (
            <p data-testid="owner-scope-explainer" className="-mt-1 text-xs text-muted-foreground">{ownerScopeExplainer(ownerScope, memberName)}</p>
          )}
          {/* ⛔ ONE LINE, NOT A RESULTS PANEL (2026-10-05): the rep's batch in counts, checks left today, Stop,
              and "Open next ready". Every result is on its own row. */}
          {showCheckBar && (
            <OutreachCheckBar
              batch={salesCheckView?.batch ?? null}
              allowance={salesCheckView?.allowance ?? null}
              onStop={salesCheckView?.batch && onStopSalesCheck ? () => onStopSalesCheck(salesCheckView.batch!.id) : undefined}
              ready={readyLeft}
              hasNext={!!nextReady}
              onOpenNext={openNextReady}
              openedCount={nextOpened.size}
              onStartOver={() => saveNextOpened(new Set())}
              disabled={!listComplete}
              error={salesCheckError}
            />
          )}
          
          {/* Actions rows — all buttons equal-weight outline; two tidy rows.
              ⛔ Inside a fieldset that is DISABLED until the whole list has loaded: every button,
              select and input in both rows (bulk WhatsApp, audits, product, trade, status, Sales'
              opener, Copy Numbers, CSV export/import, Select-with-email, crawl-in-view) is off at once,
              including any added here later. */}
          <fieldset disabled={!listComplete} data-testid="outreach-bulk-toolbar" className="m-0 min-w-0 border-0 p-0" title={listComplete ? undefined : 'Unlocks when every lead has loaded'}>
          <div className="flex flex-col gap-2">
            {/* Row 1 — primary actions (selection-only) */}
            {selectedIds.size > 0 && (
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={copySelectedPhones}
                  className="bg-background text-xs h-8"
                >
                  <Copy className="h-3.5 w-3.5 mr-1.5" />
                  Copy Numbers ({selectedIds.size})
                </Button>
                {!readOnly && onUpdateLead && (
                  <Button variant="outline" size="sm" className="bg-background text-xs h-8" onClick={() => { void openQueueDialog(); }}>
                    <MessageSquare className="h-3.5 w-3.5 mr-1.5 text-green-500" />
                    Queue WhatsApp ({selectedIds.size})
                  </Button>
                )}
                {!readOnly && (
                  <Button variant="outline" size="sm" className="bg-background text-xs h-8" onClick={() => setQueueSmsOpen(true)} data-testid="queue-sms-button">
                    <MessageSquareText className="h-3.5 w-3.5 mr-1.5 text-blue-500" />
                    Queue text ({selectedIds.size})
                  </Button>
                )}
                {!readOnly && onBulkJob && perms.enrichLeads && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="bg-background text-xs h-8"
                    disabled={bulkJobActive}
                    title={bulkJobActive ? 'A bulk job is already running' : 'Find email / Facebook / Instagram / WhatsApp signal for the selected leads — runs server-side, safe to leave the page'}
                    onClick={handleBulkEnrichJob}
                  >
                    <Sparkles className="h-3.5 w-3.5 mr-1.5 text-violet-500" />
                    Enrich selected ({selectedIds.size})
                  </Button>
                )}
                {!readOnly && perms.enrichLeads && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="bg-background text-xs h-8"
                    disabled={socialBulk !== null}
                    title={`Free: look for Facebook / Instagram / LinkedIn in our records, then on each lead's own website (at most ${SOCIAL_BULK_MAX} per run)`}
                    onClick={handleBulkFindSocials}
                    data-testid="bulk-find-socials"
                  >
                    {socialBulk ? <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : <SearchCheck className="h-3.5 w-3.5 mr-1.5 text-sky-500" />}
                    {socialBulk ? `Finding socials ${socialBulk}` : `Find socials (${Math.min(selectedIds.size, SOCIAL_BULK_MAX)})`}
                  </Button>
                )}
                {!readOnly && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="bg-background text-xs h-8"
                    disabled={siteBulk !== null}
                    title="Read each selected lead's website and work out its Site risk — a few at a time, nothing is sent to anyone"
                    onClick={handleBulkSiteRisk}
                    data-testid="bulk-check-site-risk"
                  >
                    {siteBulk ? <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : <ShieldAlert className="h-3.5 w-3.5 mr-1.5 text-amber-500" />}
                    {siteBulk ? `Checking site risk ${siteBulk}` : `Check site risk (${selectedIds.size})`}
                  </Button>
                )}
                {/* ── RUN AI AUDIT (sales, fix/07) ── research only: never sends, never writes the lead.
                    Every selected id goes to the server, which says per lead why one cannot be checked.
                    ONE CLICK (2026-10-06): the press starts the batch — no confirm dialog. */}
                {!readOnly && onSalesCheck && perms.salesChecks && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="bg-background text-xs h-8"
                    disabled={!!salesCheckBlocked}
                    title={salesCheckBlocked ?? 'Run the AI audit and a website check on the selected leads. Then pick a route: WhatsApp first, or Audit, then call. Recent results are reused. Nothing is sent.'}
                    onClick={() => onSalesCheck(Array.from(selectedIds))}
                    data-testid="sales-check-button"
                  >
                    <SearchCheck className="h-3.5 w-3.5 mr-1.5 text-sky-500" />
                    Run AI audit ({selectedIds.size})
                  </Button>
                )}
                {!readOnly && onBulkJob && perms.bulkAudits && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="bg-background text-xs h-8"
                    disabled={bulkJobActive}
                    title={bulkJobActive ? 'A bulk job is already running' : 'Run an AI-visibility audit for each selected lead (with a business type + location) — enqueues server-side and drains through the audit queue'}
                    onClick={handleBulkRunAudit}
                  >
                    <ClipboardList className="h-3.5 w-3.5 mr-1.5 text-sky-500" />
                    Run audits ({auditEligibleIds.length})
                  </Button>
                )}
                {/* ── SET PRODUCT ON THE SELECTION ──────────────────────────────────────────
                    ⛔ WRITES A COLUMN, SENDS NOTHING. Deciding what to pitch is not pitching. */}
                {!readOnly && onUpdateLead && perms.product && (
                  <Select
                    value=""
                    onValueChange={(v) => {
                      const ids = Array.from(selectedIds);
                      void setProductOn(ids, v === PRODUCT_UNDECIDED ? null : (v as ProductValue));
                    }}
                  >
                    <SelectTrigger className="h-8 w-[150px] bg-background text-xs" disabled={productBusy}>
                      <SelectValue placeholder={productBusy ? 'Setting…' : `Set product (${selectedIds.size})`} />
                    </SelectTrigger>
                    <SelectContent>
                      {PRODUCT_OPTIONS.map((opt) => (
                        <SelectItem key={opt.value} value={opt.value}>
                          <span className="font-medium">{opt.label}</span>
                          <span className="ml-1 text-muted-foreground">— {opt.hint}</span>
                        </SelectItem>
                      ))}
                      {/* Clearing writes NULL, restoring absence rather than storing a word. */}
                      <SelectItem value={PRODUCT_UNDECIDED}>Back to undecided</SelectItem>
                    </SelectContent>
                  </Select>
                )}
                {/* Shown only when the selection actually contains repairable rows, so they do not
                    clutter the bar for the 846 leads that are fine. */}
                {!readOnly && perms.enrichLeads && missingTownIds.length > 0 && (
                  <Button
                    variant="outline" size="sm" className="bg-background text-xs h-8"
                    title="Ask Google for the real town of the selected leads that have none. One address-only Place Details call each ($0.005) — the cheapest tier there is."
                    onClick={openTownFix}
                  >
                    <MapPin className="h-3.5 w-3.5 mr-1.5 text-emerald-500" />
                    Fix missing town ({missingTownIds.length})
                  </Button>
                )}
                {!readOnly && onUpdateLead && perms.enrichLeads && missingTradeIds.length > 0 && (
                  <Button
                    variant="outline" size="sm" className="bg-background text-xs h-8"
                    title="Set the trade on the selected leads that have none — they cannot be audited without one"
                    onClick={() => { setTradeChoice(''); setTradeDialogOpen(true); }}
                  >
                    <Tag className="h-3.5 w-3.5 mr-1.5 text-amber-500" />
                    Set trade ({missingTradeIds.length})
                  </Button>
                )}
              </div>
            )}
            {/* Row 2 — edit | destructive | data (Export/Import always visible) */}
            <div className="flex flex-wrap gap-2">
              {selectedIds.size > 0 && (
                <>
                  {!readOnly && (
                    <>
                      {/* Bulk Status Dropdown */}
                      <Select
                        onValueChange={(v) => {
                          const ids = Array.from(selectedIds);
                          // "Interested" sets the star inside onStatusChange (one write per lead, History).
                          ids.forEach(id => onStatusChange(id, v as LeadStatus));
                          setSelectedIds(new Set());
                          // Status updated — no toast
                        }}
                      >
                        <SelectTrigger className="w-[130px] h-8 text-xs bg-background">
                          <SelectValue placeholder="Set Status..." />
                        </SelectTrigger>
                        <SelectContent>
                          {OUTREACH_STATUS_OPTIONS.map((opt) => (
                            <SelectItem key={opt.value} value={opt.value} disabled={!maySetStatus(perms, opt.value)}>
                              {opt.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>

                      {/* Bulk Next Action Dropdown */}
                      <Select
                        onValueChange={(v) => {
                          const ids = Array.from(selectedIds);
                          ids.forEach(id => onNextActionChange(id, v as NextActionType));
                          setSelectedIds(new Set());
                          // Next action updated — no toast
                        }}
                      >
                        <SelectTrigger className="w-[140px] h-8 text-xs bg-background">
                          <SelectValue placeholder="Set Action..." />
                        </SelectTrigger>
                        <SelectContent>
                          {/* The popup's four choices + clear — the one Next Action list (src/lib/salesCrm.ts). */}
                          {CRM_NEXT_ACTION_OPTIONS.map((opt) => (
                            <SelectItem key={opt.value} value={opt.value}>
                              {opt.value === 'none' ? 'Clear (nothing planned)' : opt.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>

                      {/* Bulk "Move to campaign" — reuses CampaignPicker (assign mode,
                          which adds a "No campaign" option). Each pick fires one batched
                          write over the selection, skipping demo leads, then clears it.
                          Both roles (2026-09-28): a salesperson's move goes through
                          leads_set_campaign (own leads only) and can only PICK an existing
                          campaign — New / Manage stay the admin's (hideCreate). */}
                      {onAssignCampaign && perms.moveToCampaign && (
                        <CampaignPicker
                          mode="assign"
                          hideCreate={!perms.campaigns}
                          value={null}
                          triggerLabel={`Move to campaign (${selectedIds.size})`}
                          className="w-[180px] h-8 text-xs bg-background"
                          onChange={(campaignId) => {
                            const ids = Array.from(selectedIds).filter((id) => !isDemoLead(id));
                            if (ids.length === 0) return;
                            onAssignCampaign(ids, campaignId);
                            setSelectedIds(new Set());
                          }}
                        />
                      )}

                      {/* ASSIGN TO A TEAMMATE — admin only (Paul, 2026-09-29): hand cold or unworked leads to a
                          salesperson; they are notified (src/components/BulkAssignSelect.tsx). */}
                      {/* CLAIM — the Unassigned view only (Paul, 2026-10-05): take the ticked unowned leads as your own, through
                          the same assign_lead the lead popup uses (History records it; assigning to yourself notifies nobody).
                          At most CLAIM_BATCH_MAX per press — a deliberate act, never the whole pool. */}
                      {perms.assignOwner && ownerScope === OWNER_SCOPE_UNASSIGNED && (
                        <Button variant="outline" size="sm" className="bg-background text-xs h-8" data-testid="claim-unassigned" disabled={claimBusy}
                          onClick={() => void handleClaimSelected()}>
                          {claimBusy ? <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : <UserCheck className="h-3.5 w-3.5 mr-1.5 text-primary" />}
                          Claim for me ({Math.min(selectedIds.size, CLAIM_BATCH_MAX)})
                        </Button>
                      )}
                      {perms.assignOwner && (
                        <BulkAssignSelect ids={Array.from(selectedIds).filter((id) => !isDemoLead(id))} onDone={() => { setSelectedIds(new Set()); onRefreshLeads?.(); }} />
                      )}

                      {/* "Remove from my leads" — a salesperson only. Never a delete: the server
                          releases (unassigns) a never-contacted lead and archives a
                          contacted one (still theirs). The dialog says exactly that first. */}
                      {onRemoveFromMyLeads && perms.removeFromMyLeads && (
                        <AlertDialog open={removeMineOpen} onOpenChange={(o) => { if (!removeMineBusy) setRemoveMineOpen(o); }}>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setRemoveMineOpen(true)}
                            className="bg-background text-xs h-8"
                            data-testid="bulk-remove-from-my-leads"
                            title="Take these leads out of your pipeline. Nothing is deleted."
                          >
                            <UserMinus className="h-3.5 w-3.5 mr-1.5" />
                            {REMOVE_FROM_MY_LEADS_LABEL} ({selectedIds.size})
                          </Button>
                          <AlertDialogContent>
                            <AlertDialogHeader>
                              <AlertDialogTitle>Remove {selectedIds.size} lead{selectedIds.size === 1 ? '' : 's'} from your leads?</AlertDialogTitle>
                              <AlertDialogDescription asChild>
                                <ul className="list-disc space-y-1.5 pl-4 text-sm text-muted-foreground">
                                  {REMOVE_FROM_MY_LEADS_EXPLAINER.map((line) => <li key={line}>{line}</li>)}
                                </ul>
                              </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel disabled={removeMineBusy}>Cancel</AlertDialogCancel>
                              <AlertDialogAction
                                disabled={removeMineBusy}
                                onClick={async (e) => {
                                  e.preventDefault();
                                  const ids = Array.from(selectedIds).filter((id) => !isDemoLead(id));
                                  if (ids.length === 0) { setRemoveMineOpen(false); return; }
                                  setRemoveMineBusy(true);
                                  try { await onRemoveFromMyLeads(ids); } finally { setRemoveMineBusy(false); }
                                  setRemoveMineOpen(false);
                                  setSelectedIds(new Set());
                                }}
                              >
                                {removeMineBusy ? 'Removing…' : REMOVE_FROM_MY_LEADS_LABEL}
                              </AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                      )}
                    </>
                  )}
                  {/* Visual divider before the destructive cluster */}
                  {!readOnly && perms.removeLeads && (onDeleteSelected || onResetSelected || onResetToFreshSelected) && (
                    <div className="w-px h-6 bg-border mx-1 self-center" />
                  )}
                  {onDeleteSelected && !readOnly && perms.removeLeads && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleDeleteSelected}
                      className="bg-background text-xs h-8 text-destructive hover:text-destructive"
                      title="Archives these leads: nothing is deleted, History is kept, Find Leads still counts them as added and they are never contacted. Restore them from the Archived view. (Use Reset to fully clear and allow re-adding.)"
                    >
                      <Trash2 className="h-3.5 w-3.5 mr-1.5" />
                      Remove
                    </Button>
                  )}
                  {/* Reset (re-addable) is ADMIN ONLY (Paul, 2026-11-15): it deletes the lead and its added-history. */}
                  {onResetSelected && !readOnly && perms.removeLeads && isAdmin && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleResetSelected}
                      className="bg-background text-xs h-8 text-amber-600 hover:text-amber-600"
                      title="Fully clears the lead — removes it AND its added-history — so it can be added again on Find Leads. For test leads or starting over. (Unlike Remove, which keeps the history so you don't re-contact.)"
                    >
                      <RotateCcw className="h-3.5 w-3.5 mr-1.5" />
                      Reset (re-addable)
                    </Button>
                  )}
                  {onResetToFreshSelected && !readOnly && perms.removeLeads && (
                    <AlertDialog open={resetFreshOpen} onOpenChange={setResetFreshOpen}>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setResetFreshOpen(true)}
                        className="bg-background text-xs h-8 text-sky-700 hover:text-sky-700"
                        title="Deletes the generated website and its live/claim link, and wipes all enriched data (Facebook, Instagram, email, line-type) so the enrichment icons return to default. Keeps the lead, its name, phone, notes, status, tracking and history."
                      >
                        <DatabaseZap className="h-3.5 w-3.5 mr-1.5" />
                        Reset to fresh
                      </Button>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>Reset {selectedIds.size} lead{selectedIds.size === 1 ? '' : 's'} to fresh?</AlertDialogTitle>
                          <AlertDialogDescription>
                            This permanently deletes their generated website and its live/claim link, and wipes all enriched data — Facebook, Instagram, email, and phone line-type — so the enrichment icons return to default. The lead stays in your list; its name, phone, notes, status, tracking and history are kept. This can't be undone.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancel</AlertDialogCancel>
                          <AlertDialogAction
                            onClick={handleResetToFreshSelected}
                            className={buttonVariants({ variant: 'destructive' })}
                          >
                            Reset to fresh
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  )}
                </>
              )}
              {/* ⛔ OUTSIDE the selectedIds.size > 0 gate, deliberately: its whole job is to CREATE a
                  selection, so a control that only appears once you already have one is useless.
                  Sits with Export/Import, the other always-visible row-2 items. */}
              {!readOnly && perms.enrichLeads && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleSelectAllWithEmail}
                  disabled={!leadsWithEmail.length}
                  className="bg-background text-xs h-8"
                  title={leadsWithEmail.length
                    ? `Tick the ${leadsWithEmail.length} lead${leadsWithEmail.length === 1 ? '' : 's'} in this view that have an email address. Replaces the current selection.`
                    : 'No leads in this view have an email address yet — run the email crawl first.'}
                >
                  <Mail className="h-3.5 w-3.5 mr-1.5 text-blue-500" />
                  Select {leadsWithEmail.length} with email
                </Button>
              )}
              {perms.exportData && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void exportToCsv('crm')}
                  className="bg-background text-xs h-8"
                >
                  <Download className="h-3.5 w-3.5 mr-1.5" />
                  <span className="hidden sm:inline">Export </span>CSV
                </Button>
              )}
              {/* Find emails — free website crawl (extract-email) over filtered leads
                  with a website and no email yet; writes to outreach_leads.email. */}
              {!readOnly && onUpdateLead && perms.enrichLeads && (
                findingEmails ? (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={cancelFindEmails}
                    className="bg-background text-xs h-8"
                    title="Cancel the email scan"
                  >
                    <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                    Finding… ({emailProgress ? `${emailProgress.done}/${emailProgress.total}` : '…'})
                    <X className="h-3.5 w-3.5 ml-1.5" />
                  </Button>
                ) : (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={findEmails}
                    disabled={!crawlPlan.batch}
                    className="bg-background text-xs h-8"
                    /* ⛔ THE LABEL NAMES THE SET *AND* THE BATCH. "Crawl 187 leads" was true and
                       useless: it never said WHICH 187, so a ticked row outside the status
                       allow-list looked like a crawl that had failed rather than one that never
                       included it. It was then WRONG as well as vague — it printed the uncapped
                       candidate count while a press crawls at most CRAWL_MAX_PER_RUN, so "Crawl
                       1968 in view" did 200 and reported success. crawlButtonLabel prints both
                       numbers when the cap bites, and the title says how many presses are left. */
                    title={crawlPlan.candidates
                      ? (crawlUsingSelection
                          ? `Crawl ${crawlPlan.batch} of the ${crawlPlan.candidates} ticked lead${crawlPlan.candidates === 1 ? '' : 's'} that ha${crawlPlan.candidates === 1 ? 's' : 've'} a website and no email — free. A selection overrides the status filter and re-crawls even if checked recently. Archived leads are never crawled.${crawlPlan.remaining ? ` ${crawlPlan.remaining} would be left over — press again to carry on.` : ''}`
                          : `Crawl ${crawlPlan.batch} lead${crawlPlan.batch === 1 ? '' : 's'} in the current view for a contact email — free. Targeting: ${crawlStatuses.join(', ')}. Skips anything checked in the last 30 days. Archived and suppressed leads are never crawled. Tick rows to crawl exactly those instead.${crawlPlan.remaining ? ` ${crawlPlan.remaining.toLocaleString()} more qualify than one press can do — press again to carry on.` : ''}`)
                      : (crawlUsingSelection
                          ? 'None of the ticked leads need crawling — they have no website, already have an email, or are archived.'
                          : `Nothing left to crawl in: ${crawlStatuses.join(', ')} — everything with a website either has an email or was checked in the last 30 days.`)}
                  >
                    <Mail className="h-3.5 w-3.5 mr-1.5" />
                    {crawlButtonLabel(crawlPlan, crawlUsingSelection)}
                  </Button>
                )
              )}
              {/* ⛔ THE STATUS PICKER, BESIDE THE COUNT. The count above is computed from exactly
                    this selection, so "crawling 187 leads" is always the set that will be crawled —
                    the two cannot disagree, which is the point of holding the selection here rather
                    than inside the hook.
                    ⚠️ It is a CONVENIENCE, not the safety net. Every sender checks
                    _shared/suppression.ts at send time. Widening this can waste a crawl; it cannot
                    cause a message. */}
              {!readOnly && onUpdateLead && perms.enrichLeads && !findingEmails && (
                <details className="relative inline-block align-middle">
                    <summary className="cursor-pointer select-none text-[11px] text-muted-foreground hover:text-foreground">
                      targeting: {crawlStatuses.length} status{crawlStatuses.length === 1 ? '' : 'es'}
                    </summary>
                    <div className="absolute z-20 mt-1 w-64 rounded-md border border-border bg-popover p-2 shadow-md">
                      <p className="mb-1.5 text-[11px] leading-snug text-muted-foreground">
                        Archived and suppressed leads are never crawled, whatever is ticked.
                      </p>
                      {CRAWL_STATUS_OPTIONS.map((st) => (
                        <label key={st} className="flex items-center gap-2 py-0.5 text-xs">
                          <input
                            type="checkbox"
                            checked={crawlStatuses.includes(st)}
                            onChange={(e) => setCrawlStatuses((prev) =>
                              e.target.checked ? [...prev, st] : prev.filter((x) => x !== st))}
                          />
                          {/* ⛔ THE SAME LABEL THE REST OF THE CRM SHOWS. This printed the raw value,
                              so `not_contacted` read as "not_contacted" here and "New" in the status
                              filter and every row dropdown — which reads as two different statuses
                              and cost a round trip working out that New leads were crawlable all
                              along. leadStatusLabel reads OUTREACH_STATUS_OPTIONS, the one map, so
                              this control cannot drift from the others again. Value and behaviour
                              unchanged: `st` is still what is ticked and still what is filtered on. */}
                          <span className={CRAWLABLE_STATUSES_DEFAULT.includes(st) ? 'font-medium' : ''}>{leadStatusLabel(st)}</span>
                        </label>
                      ))}
                      <button
                        type="button"
                        className="mt-1.5 text-[11px] text-muted-foreground underline"
                        onClick={() => setCrawlStatuses(CRAWLABLE_STATUSES_DEFAULT)}
                      >
                        reset to default
                      </button>
                  </div>
                </details>
              )}
              {/* Import button */}
              {!readOnly && onImportLeads && perms.importLeads && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setShowImportDialog(true)}
                  className="bg-background text-xs h-8"
                  aria-label="Import leads"
                  title="Import leads from a CSV"
                >
                  <Upload className="h-3.5 w-3.5 mr-1.5" />
                  <span className="hidden sm:inline">Import</span>
                </Button>
              )}
            </div>
          </div>
          </fieldset>
          
          {!listComplete && (isPaidFilterValue(statusFilter) || sharedPhoneOnly) && (
            <p className="text-xs text-amber-600 dark:text-amber-500" data-testid="whole-list-filter-waiting">
              {isPaidFilterValue(statusFilter) ? 'Paid (money in)' : 'Shares a phone'} applies once every lead has loaded — until then the table shows results so far from the newest {loadState.loaded.toLocaleString('en-GB')} leads.
            </p>
          )}
          {/* Filters row */}
          <div className="flex flex-wrap gap-2">
            {preset && (
              <button type="button" onClick={() => onClearPreset?.()} title="Opened from a link — click to show your usual list"
                className="inline-flex h-8 items-center gap-1 rounded-full border border-primary/50 bg-primary/10 px-2.5 text-xs font-semibold text-primary hover:bg-primary/20">
                <X className="h-3 w-3" />Showing: {OUTREACH_PRESETS[preset]}
              </button>
            )}
            {/* ⛔ THE FILTERED PILL — filters PERSIST across navigation (the tableState restore
                above), which is the feature; the risk it creates is a remembered filter reading as
                "my leads vanished" days later. So whenever ANY filter is non-default, say so
                visibly, with a one-click reset of ALL of them (the dropdown's own Clear only covers
                its nine toggles). Clearing also bumps filterInputStamp so the uncontrolled inputs
                visibly empty rather than keeping stale text over an unfiltered table. */}
            {(searchQuery !== '' || locationFilter !== '' || statusFilter !== 'all' || naWhen !== 'all' || naKind !== 'all' || (!!onOwnerScopeChange && ownerScope !== OWNER_SCOPE_MINE)
              || trackedOnly || hasEmail || hasInstagram || hasFacebook || hasWhatsApp
              || hideNoWhatsApp || hideNotInterested || sigWebsite || sigNoWebsite || sigFacebook || sigInstagram) && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery(''); setLocationFilter('');
                  setStatusFilter('all'); setNaWhen('all'); setNaKind('all'); onOwnerScopeChange?.(OWNER_SCOPE_MINE);
                  setTrackedOnly(false);
                  setHasEmail(false); setHasInstagram(false); setHasFacebook(false); setHasWhatsApp(false);
                  setHideNoWhatsApp(false); setHideNotInterested(false);
                  setSigWebsite(false); setSigNoWebsite(false); setSigFacebook(false); setSigInstagram(false);
                  setCurrentPage(1);
                  setFilterInputStamp((v) => v + 1);
                }}
                className="inline-flex h-8 items-center gap-1 rounded-full border border-amber-500/50 bg-amber-500/10 px-2.5 text-xs font-semibold text-amber-700 hover:bg-amber-500/20 dark:text-amber-400"
                title="Filters are active (they persist between visits) — click to clear them all and show every lead"
              >
                <X className="h-3 w-3" />
                Filtered
              </button>
            )}
            <div className="relative flex-1 min-w-[120px] max-w-[180px]">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                key={`sq-${filterInputStamp}`}
                placeholder="Search..."
                defaultValue={searchQuery}
                onChange={(e) => {
                  debouncedSearch(e.target.value);
                }}
                className="pl-8 h-8 text-xs bg-background"
              />
            </div>
            <div className="relative flex-1 min-w-[120px] max-w-[200px]">
              <Input
                key={`lq-${filterInputStamp}`}
                placeholder="City, postcode, area..."
                defaultValue={locationFilter}
                onChange={(e) => {
                  debouncedLocation(e.target.value);
                }}
                className="h-8 text-xs bg-background pr-7"
              />
              {locationFilter && (
                <button
                  onClick={() => { setLocationFilter(''); setCurrentPage(1); }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <Select
              value={statusFilter}
              onValueChange={(v) => {
                setStatusFilter(v as StatusFilterValue | 'all');
                setCurrentPage(1);
              }}
            >
              <SelectTrigger className="w-[120px] sm:w-[140px] bg-background h-8 text-xs">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Statuses</SelectItem>
                {/* The FILTER list, not the status list — statuses sharing a label are one option.
                    It leads with "Paid (money in)", which is NOT a status: it matches amount_paid > 0,
                    so an in_delivery customer is included and a £0 payment_received lead is not. */}
                {OUTREACH_STATUS_FILTER_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value} disabled={!listComplete && isPaidFilterValue(opt.value)}>
                    {opt.label}{!listComplete && isPaidFilterValue(opt.value) ? ' (when all leads have loaded)' : ''}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {/* Next Action: when it is due, and what it is (both roles). */}
            <Select value={naWhen} onValueChange={(v) => { setNaWhen(v as NextActionWhen); setCurrentPage(1); }}>
              <SelectTrigger className={cn('w-[132px] sm:w-[150px] bg-background h-8 text-xs', naWhen !== 'all' && 'border-primary/50 text-primary')} aria-label="Next action due"><SelectValue /></SelectTrigger>
              <SelectContent>{NEXT_ACTION_WHEN_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
            </Select>
            <Select value={naKind} onValueChange={(v) => { setNaKind(v as NextActionKind); setCurrentPage(1); }}>
              <SelectTrigger className={cn('w-[128px] sm:w-[150px] bg-background h-8 text-xs', naKind !== 'all' && 'border-primary/50 text-primary')} aria-label="Next action type"><SelectValue /></SelectTrigger>
              <SelectContent>{NEXT_ACTION_KIND_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
            </Select>
            {perms.assignOwner && onOwnerScopeChange && <OwnerFilterSelect value={ownerScope} onChange={(v) => { onOwnerScopeChange(v); setCurrentPage(1); }} selfId={user?.id} />}
            {/* READY TO MESSAGE (2026-12-08): Secure sites – Dec + UK mobile + Security finding Yes + never messaged. A view; sends nothing. */}
            {!readOnly && (
              <Button
                variant={readyView ? 'default' : 'outline'}
                size="sm"
                onClick={() => { setReadyView((v) => !v); setWpRiskView(false); setCurrentPage(1); }}
                className={cn('h-8 text-xs', !readyView && 'bg-background')}
                title={`Only: campaign "${READY_CAMPAIGN_NAME}", UK mobile (07), Security finding Yes, never messaged`}
                data-testid="ready-to-message-toggle"
              >
                <ShieldAlert className="h-3.5 w-3.5 mr-1.5" />
                Ready to message ({secureReadyCount})
              </Button>
            )}
            {!readOnly && (
              <Button
                variant={wpRiskView ? 'default' : 'outline'}
                size="sm"
                onClick={() => { setWpRiskView((v) => !v); setReadyView(false); setCurrentPage(1); }}
                className={cn('h-8 text-xs', !wpRiskView && 'bg-background')}
                title={`Only: campaign "${READY_CAMPAIGN_NAME}", UK mobile (07), WordPress with an out-of-date plugin or core a major version behind (not a Security finding), never messaged`}
                data-testid="wordpress-risk-toggle"
              >
                <ShieldAlert className="h-3.5 w-3.5 mr-1.5" />
                WordPress risk ({wpRiskCount})
              </Button>
            )}
            {/* ⭐ Interested toggle — starred leads only (isStarred), combinable with any status */}
            <Button
              variant={trackedOnly ? 'default' : 'outline'}
              size="sm"
              onClick={() => { setTrackedOnly((v) => !v); setCurrentPage(1); }}
              className={cn('h-8 text-xs', !trackedOnly && 'bg-background')}
              title="Show only interested leads"
            >
              <Star className={cn('h-3.5 w-3.5 mr-1.5', trackedOnly && 'fill-current')} />
              Interested
            </Button>
            {/* Contact / signal filters — collapsed into one dropdown. All AND-combined
                (unchanged); the trigger shows the active count. */}
            {(() => {
              const activeFilterCount =
                [hasEmail, hasInstagram, hasFacebook, hasWhatsApp, hideNoWhatsApp, hideNotInterested, sigWebsite, sigNoWebsite, sigFacebook, sigInstagram, archiveView === 'archived', siteGroup !== 'all', riskFilter !== 'all', secFilter !== 'all', downFilter !== 'all', wpFilter !== 'all', mobileFilter !== 'all', ltdOnly, oppGroup !== 'all', oppCriticalOnly].filter(Boolean).length;
              const toggle = (setter: (updater: (prev: boolean) => boolean) => void) => () => {
                setter((v) => !v);
                setCurrentPage(1);
              };
              const clearAll = () => {
                setHasEmail(false); setHasInstagram(false); setHasFacebook(false); setHasWhatsApp(false);
                setHideNoWhatsApp(false); setHideNotInterested(false);
                setSigWebsite(false); setSigNoWebsite(false); setSigFacebook(false); setSigInstagram(false);
                setShowArchived(false); setSiteGroup('all'); setRiskFilter('all'); setSecFilter('all'); setDownFilter('all'); setWpFilter('all'); setMobileFilter('all'); setLtdOnly(false); setOppGroup('all'); setOppCriticalOnly(false);
                setCurrentPage(1);
              };
              return (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant={activeFilterCount > 0 ? 'default' : 'outline'}
                      size="sm"
                      className={cn('h-8 text-xs', activeFilterCount === 0 && 'bg-background')}
                      title="Filter by contact details and listing signals"
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5 mr-1.5" />
                      Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
                    </Button>
                  </DropdownMenuTrigger>
                  {/* Fits the screen (2026-12-06): never taller than the room Radix measures, and scrolls inside, so Site risk is always reachable. */}
                  <DropdownMenuContent align="start" collisionPadding={8} className="w-56 max-h-[var(--radix-dropdown-menu-content-available-height)] overflow-y-auto">
                    <DropdownMenuLabel>Has contact detail</DropdownMenuLabel>
                    <DropdownMenuCheckboxItem checked={hasEmail} onCheckedChange={toggle(setHasEmail)} onSelect={(e) => e.preventDefault()}>
                      <Mail className="h-3.5 w-3.5 mr-2" /> Email
                    </DropdownMenuCheckboxItem>
                    <DropdownMenuCheckboxItem checked={hasInstagram} onCheckedChange={toggle(setHasInstagram)} onSelect={(e) => e.preventDefault()}>
                      <Instagram className="h-3.5 w-3.5 mr-2" /> Instagram
                    </DropdownMenuCheckboxItem>
                    <DropdownMenuCheckboxItem checked={hasFacebook} onCheckedChange={toggle(setHasFacebook)} onSelect={(e) => e.preventDefault()}>
                      <Facebook className="h-3.5 w-3.5 mr-2" /> Facebook
                    </DropdownMenuCheckboxItem>
                    <DropdownMenuCheckboxItem checked={hasWhatsApp} onCheckedChange={toggle(setHasWhatsApp)} onSelect={(e) => e.preventDefault()}>
                      <Smartphone className="h-3.5 w-3.5 mr-2" /> WhatsApp-capable
                    </DropdownMenuCheckboxItem>
                    <DropdownMenuSeparator />
                    {/* ⛔ A WARNING, NOT A HIDE — it is under "Show only" for that reason. Paul:
                        "I would rather see them than trust a send-time catch." The count is on the
                        label so the size of the problem is visible without switching it on. */}
                    <DropdownMenuCheckboxItem checked={sharedPhoneOnly} disabled={!listComplete} onCheckedChange={toggle(setSharedPhoneOnly)} onSelect={(e) => e.preventDefault()}>
                      <Users className="h-3.5 w-3.5 mr-2 text-amber-600" /> Shares a phone ({listComplete ? sharedPhoneIds.size : 'when all leads have loaded'})
                    </DropdownMenuCheckboxItem>
                    {archiveView !== 'all' && (
                      <>
                        <DropdownMenuSeparator />
                        <DropdownMenuLabel>View</DropdownMenuLabel>
                        <DropdownMenuCheckboxItem checked={showArchived} data-testid="filter-archived" onCheckedChange={() => { setShowArchived((v) => !v); setCurrentPage(1); }} onSelect={(e) => e.preventDefault()}>
                          <Archive className="h-3.5 w-3.5 mr-2" /> Archived (removed or not interested)
                        </DropdownMenuCheckboxItem>
                      </>
                    )}
                    <DropdownMenuSeparator />
                    <DropdownMenuLabel>Hide</DropdownMenuLabel>
                    <DropdownMenuCheckboxItem checked={hideNoWhatsApp} onCheckedChange={toggle(setHideNoWhatsApp)} onSelect={(e) => e.preventDefault()}>
                      <PhoneOff className="h-3.5 w-3.5 mr-2" /> Hide no-WhatsApp
                    </DropdownMenuCheckboxItem>
                    <DropdownMenuCheckboxItem checked={hideNotInterested} onCheckedChange={toggle(setHideNotInterested)} onSelect={(e) => e.preventDefault()}>
                      <ThumbsDown className="h-3.5 w-3.5 mr-2" /> Hide not interested
                    </DropdownMenuCheckboxItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuLabel>Listing signal (not verified)</DropdownMenuLabel>
                    <DropdownMenuCheckboxItem checked={sigWebsite} onCheckedChange={toggle(setSigWebsite)} onSelect={(e) => e.preventDefault()}>
                      <Globe className="h-3.5 w-3.5 mr-2" /> Has own website
                    </DropdownMenuCheckboxItem>
                    {/* The inverse, because "has own website" switched OFF means "not filtered",
                        not "has none" — and the no-website pile is one Paul has to select. */}
                    <DropdownMenuCheckboxItem checked={sigNoWebsite} onCheckedChange={toggle(setSigNoWebsite)} onSelect={(e) => e.preventDefault()}>
                      <Globe className="h-3.5 w-3.5 mr-2 text-muted-foreground" /> No own website
                    </DropdownMenuCheckboxItem>
                    <DropdownMenuCheckboxItem checked={sigFacebook} onCheckedChange={toggle(setSigFacebook)} onSelect={(e) => e.preventDefault()}>
                      <Facebook className="h-3.5 w-3.5 mr-2" /> FB (listing)
                    </DropdownMenuCheckboxItem>
                    <DropdownMenuCheckboxItem checked={sigInstagram} onCheckedChange={toggle(setSigInstagram)} onSelect={(e) => e.preventDefault()}>
                      <Instagram className="h-3.5 w-3.5 mr-2" /> IG (listing)
                    </DropdownMenuCheckboxItem>
                    <DropdownMenuSeparator />
                    {/* Opportunity score (opportunityScore.ts) — one band at a time + critical website issues; team only, sends nothing. */}
                    <DropdownMenuLabel>Opportunity score</DropdownMenuLabel>
                    <DropdownMenuCheckboxItem checked={oppCriticalOnly} data-testid="filter-opp-critical"
                      onCheckedChange={(on) => { setOppCriticalOnly(!!on); setCurrentPage(1); }} onSelect={(e) => e.preventDefault()}>
                      <Globe className="h-3.5 w-3.5 mr-2 text-red-500" /> Has critical website issues
                    </DropdownMenuCheckboxItem>
                    {OPP_GROUPS.map((g) => (
                      <DropdownMenuCheckboxItem key={g} checked={oppGroup === g} data-testid={`filter-opp-${g}`}
                        onCheckedChange={() => { setOppGroup((cur) => (cur === g ? 'all' : g)); setCurrentPage(1); }} onSelect={(e) => e.preventDefault()}>
                        <Globe className="h-3.5 w-3.5 mr-2 text-muted-foreground" /> {OPP_GROUP_LABELS[g]}
                      </DropdownMenuCheckboxItem>
                    ))}
                    <DropdownMenuSeparator />
                    {/* Room to improve the website (siteScore.ts) — one band or state at a time; team only, sends nothing. */}
                    <DropdownMenuLabel>Room to improve the website</DropdownMenuLabel>
                    {(['big', 'some', 'little', 'no_website', 'profile_only', 'js_only', 'robots_blocked', 'unreachable', 'partial', 'not_checked'] as SiteScoreGroup[]).map((g) => (
                      <DropdownMenuCheckboxItem key={g} checked={siteGroup === g} data-testid={`filter-site-${g}`}
                        onCheckedChange={() => { setSiteGroup((cur) => (cur === g ? 'all' : g)); setCurrentPage(1); }} onSelect={(e) => e.preventDefault()}>
                        <Globe className="h-3.5 w-3.5 mr-2 text-muted-foreground" /> {SITE_SCORE_GROUP_LABELS[g]}
                      </DropdownMenuCheckboxItem>
                    ))}
                    <DropdownMenuSeparator />
                    {/* Site risk (siteRisk.ts) — hacked / going-down risk read passively off the homepage; team only, sends nothing. */}
                    <DropdownMenuLabel>Site risk</DropdownMenuLabel>
                    {(['high', 'medium', 'low', 'not_checked'] as const).map((g) => (
                      <DropdownMenuCheckboxItem key={g} checked={riskFilter === g} data-testid={`filter-risk-${g}`}
                        onCheckedChange={() => { setRiskFilter((cur) => (cur === g ? 'all' : g)); setCurrentPage(1); }} onSelect={(e) => e.preventDefault()}>
                        <ShieldAlert className="h-3.5 w-3.5 mr-2 text-muted-foreground" /> {SITE_RISK_FILTER_LABELS[g]}
                      </DropdownMenuCheckboxItem>
                    ))}
                    <DropdownMenuSeparator />
                    <SecureSitesFilters sec={secFilter} setSec={setSecFilter} down={downFilter} setDown={setDownFilter} wp={wpFilter} setWp={setWpFilter} mobile={mobileFilter} setMobile={setMobileFilter} ltdOnly={ltdOnly} setLtdOnly={setLtdOnly} onChange={() => setCurrentPage(1)} />
                    {activeFilterCount > 0 && (
                      <>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem onSelect={clearAll} className="justify-center text-xs text-muted-foreground">
                          Clear filters
                        </DropdownMenuItem>
                      </>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              );
            })()}
            {(hasEmail || hasInstagram || hasFacebook || hasWhatsApp || hideNoWhatsApp || hideNotInterested || sigWebsite || sigNoWebsite || sigFacebook || sigInstagram || siteGroup !== 'all' || riskFilter !== 'all' || secFilter !== 'all' || downFilter !== 'all' || wpFilter !== 'all' || mobileFilter !== 'all' || ltdOnly || oppGroup !== 'all' || oppCriticalOnly) && (
              <span className="self-center text-xs text-muted-foreground whitespace-nowrap" title="Leads matching all active filters">
                {filteredAndSortedLeads.length} match
              </span>
            )}
            {/* Sort — status / date added / due date / tracked-first */}
            <Select
              value={`${sortField}:${sortDirection}`}
              onValueChange={(v) => {
                const [field, dir] = v.split(':') as [SortField, SortDirection];
                setSortField(field);
                setSortDirection(dir);
                setCurrentPage(1);
              }}
            >
              <SelectTrigger className="w-[130px] sm:w-[150px] bg-background h-8 text-xs">
                <ArrowUpDown className="h-3.5 w-3.5 mr-1.5 shrink-0" />
                <SelectValue placeholder="Sort" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="tracked:asc">Tracked first</SelectItem>
                <SelectItem value="created_at:desc">Newest added</SelectItem>
                <SelectItem value="created_at:asc">Oldest added</SelectItem>
                <SelectItem value="next_action_date:asc">Next action: most overdue first</SelectItem>
                <SelectItem value="last_contact:desc">Most recent contact</SelectItem>
                <SelectItem value="status:asc">Status</SelectItem>
                <SelectItem value="business_name:asc">A → Z</SelectItem>
                <SelectItem value="opportunity:asc">Opportunity: best first</SelectItem>
                <SelectItem value="site_score:asc">Website: most room to improve</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </CardHeader>
      <CardContent className="p-0">
        <CantCallLine count={cantCallCount} shown={showCantCall} onToggle={() => setShowCantCall((v) => !v)} className="px-3 py-1.5 border-b border-border/40" />
        <SelectionModeBar className="px-3 py-2 border-b border-border/40" pageIds={pageLeadIds} allIds={allLeadIds} selected={selectedIds}
          onChange={setSelectedIds} allDisabled={!listComplete} allDisabledTitle="Unlocks when every lead has loaded" />
        {/* READY TO MESSAGE view (2026-12-08): one plain row per lead — name, type, the security finding in words, phone. No other badges here. */}
        {readyView || wpRiskView ? (
          <div data-testid={wpRiskView ? 'wordpress-risk-view' : 'ready-to-message-view'}>
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-border/40">
              <p className="text-xs text-muted-foreground">{wpRiskView ? `${filteredAndSortedLeads.length} WordPress risk: campaign "${READY_CAMPAIGN_NAME}", UK mobile, WordPress out of date (not a Security finding), never messaged.` : `${filteredAndSortedLeads.length} ready: campaign "${READY_CAMPAIGN_NAME}", UK mobile, security finding, never messaged.`}</p>
              {!readOnly && onUpdateLead && (
                <Button size="sm" className="h-8 text-xs" disabled={!listComplete || filteredAndSortedLeads.length === 0} onClick={() => { void handleQueueReady(); }} data-testid="ready-queue-all">
                  <MessageSquare className="h-3.5 w-3.5 mr-1.5" />
                  Queue all for WhatsApp ({filteredAndSortedLeads.length})
                </Button>
              )}
            </div>
            {filteredAndSortedLeads.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground text-sm">{wpRiskView ? 'Nobody here yet. A lead shows once its WordPress site check finds an out-of-date plugin or WordPress version.' : 'Nobody is ready yet. A lead shows here once its site check finds a security problem.'}</div>
            ) : (
              <ul className="divide-y divide-border/40">
                {filteredAndSortedLeads.map((lead) => (
                  <li key={lead.id} className="grid grid-cols-1 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,0.8fr)_minmax(0,2fr)_130px] gap-x-4 gap-y-0.5 px-3 py-2 text-sm cursor-pointer hover:bg-muted/30"
                    onClick={() => { onLeadClick(lead); setDetailLead(lead); }} data-testid="ready-row">
                    <span className="font-medium truncate">{lead.business_name}</span>
                    <span className="text-muted-foreground truncate">{lead.search_keyword || lead.category || ''}</span>
                    <span className="text-amber-700 dark:text-amber-400">{wpRiskView ? (wordPressRisk(crawlByLeadId.get(lead.id)?.siteRisk)?.reason ?? '') : readySecurityText(crawlByLeadId.get(lead.id)?.siteRisk)}</span>
                    <span className="tabular-nums text-muted-foreground">{lead.phone}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : isMobile ? (
          <div>
            {paginatedLeads.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground text-sm">
                {leads.length === 0
                  ? isArchiveView 
                    ? 'No archived leads yet.'
                    : 'No leads yet. Add from search.'
                  : 'No leads match filters.'}
              </div>
            ) : (
              paginatedLeads.map((lead) => (
                <OutreachMobileCard
                  key={lead.id}
                  lead={lead}
                  cantCallReason={callOfLead(lead).status === 'cannot' ? callOfLead(lead).reason : null}
                  salesState={rowSalesState(lead)}
                  campaignName={showCampaignName && lead.campaign_id ? (campaignNameByLead?.[lead.id] ?? null) : null}
                  isSelected={selectedIds.has(lead.id)}
                  onSelect={(checked) => handleSelectOne(lead.id, checked as boolean)}
                  onLeadClick={() => { onLeadClick(lead); setDetailLead(lead); }}
                  onStatusChange={(status) => onStatusChange(lead.id, status)}
                  onNextActionChange={(action, date) => onNextActionChange(lead.id, action, date)}
                  onContactMethodChange={onContactMethodChange ? (method) => onContactMethodChange(lead.id, method) : undefined}
                onPipelineStatusChange={onPipelineStatusChange ? (status) => {
                    // Clear optimistic override so manual change isn't blocked
                    setOptimisticUpdates(prev => { const next = new Map(prev); next.delete(lead.id); return next; });
                    onPipelineStatusChange(lead.id, status);
                  } : undefined}
                  onWhatsAppClick={() => handleWhatsAppClick(lead)}
                  onSmsClick={() => setSmsDialogLead(lead)}
                  onCallClick={() => handleCallClick(lead)}
                  onTrack={onMarkAsInterested ? () => onMarkAsInterested([lead.id]) : undefined}
                  readOnly={readOnly}
                  showTrackButton={!!onMarkAsInterested}
                  isHighlighted={lastContactedLeadId === lead.id}
                  isLastContacted={lastContactedLeadId === lead.id || walkthroughTrackLeadId === lead.id}
                  onCompleteAction={() => onNextActionChange(lead.id, 'none' as NextActionType)}
                  phoneFetchStatus={phoneFetchStatus[lead.id]}
                  onRetryPhoneFetch={() => onRetryPhoneFetch?.(lead.id)}
                  isWalkthroughContacted={walkthroughContactedIds.has(lead.id)}
                  onUpdateLead={onUpdateLead && !isDemoLead(lead.id) ? onUpdateLead : undefined}
                  auditState={auditRowState(auditsByLead[lead.id])}
                  onOpenAudit={isDemoLead(lead.id) ? undefined : () => setAuditLead(lead)}
                  oppCell={isDemoLead(lead.id) || !oppByLeadId.get(lead.id) ? undefined : <OpportunityCell result={oppByLeadId.get(lead.id)!} aiSlot={aiCheckFor(lead, 'font-normal')} />}
                  siteCell={isDemoLead(lead.id) ? undefined : <><SiteScorePill score={crawlByLeadId.get(lead.id)?.siteScore} website={lead.website} leadId={lead.id} issues={siteIssuesByLeadId.get(lead.id)} /><SiteRiskPill risk={crawlByLeadId.get(lead.id)?.siteRisk} /></>}

                />
              ))
            )}
          </div>
        ) : (
          /* Desktop Table View */
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="border-border/50 hover:bg-transparent">
                  <TableHead className="w-[40px] sm:w-[50px]">
                    <Checkbox
                      checked={selectedIds.size === filteredAndSortedLeads.length && filteredAndSortedLeads.length > 0}
                      onCheckedChange={handleSelectAll}
                      disabled={!listComplete}
                      aria-label="Select all on every page"
                      title="Select all on every page"
                    />
                  </TableHead>
                  <TableHead className="min-w-[150px] sm:w-[250px]">Business</TableHead>
                  <TableHead className="min-w-[120px] sm:w-[150px]">Phone</TableHead>
                  {!readOnly && (
                    <>
                      <TableHead className="min-w-[100px] sm:w-[120px]">Contact</TableHead>
                      <TableHead className="min-w-[100px] sm:w-[140px]">Status</TableHead>
                      <TableHead className="min-w-[140px] sm:w-[180px]">Next Action</TableHead>
                    </>
                  )}
                  <TableHead className="w-[230px]" title={OPPORTUNITY_TITLE}>Opportunity</TableHead>
                  <TableHead className="w-[120px]" title="Room to improve the website (team only)">Website</TableHead>
                  <TableHead className="w-[160px] text-center">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paginatedLeads.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={readOnly ? 5 : 8} className="text-center py-6 sm:py-8 text-muted-foreground text-sm">
                      {leads.length === 0
                        ? isArchiveView 
                          ? 'No archived leads yet.'
                          : 'No leads yet. Add from search.'
                        : 'No leads match filters.'}
                    </TableCell>
                  </TableRow>
                ) : (
                  paginatedLeads.map((lead) => (
                    <TableRow
                      key={lead.id}
                      className={`border-border/50 cursor-pointer hover:bg-muted/30 ${
                        isStarred(lead) ? 'bg-primary/5' : ''
                      } ${lastContactedLeadId === lead.id ? 'ring-1 ring-primary/30 ring-inset bg-primary/5' : ''} ${callOfLead(lead).status === 'cannot' ? 'opacity-50 grayscale' : ''}`}
                      title={callOfLead(lead).status === 'cannot' ? `We can't call this lead: ${callOfLead(lead).reason ?? ''}` : undefined}
                      data-cant-call={callOfLead(lead).status === 'cannot' ? 'true' : undefined}
                      onClick={() => { onLeadClick(lead); setDetailLead(lead); }}
                    >
                      <TableCell onClick={(e) => e.stopPropagation()}>
                        <Checkbox
                          checked={selectedIds.has(lead.id)}
                          onCheckedChange={(checked) => handleSelectOne(lead.id, checked as boolean)}
                          aria-label={`Select ${lead.business_name}`}
                        />
                      </TableCell>
                      <TableCell className="font-medium">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
                          {lead.country === 'Australia' && (
                            <span className="text-xs" title="Australia">🇦🇺</span>
                          )}
                          {/* Wrap a long name within a bounded width so the row grows
                              but the columns to its right stay aligned (matches LeadsTable). */}
                          <span className="min-w-0 break-words max-w-[200px]">{lead.business_name}</span>
                          {/* ⛔ THE TOWN GATE'S VISIBLE HALF — same predicate every server gate
                              reads (townVerdict.ts), so the badge and the gates cannot disagree.
                              A gated lead is EXCLUDED from outreach and audits automatically; this
                              is how the operator sees why a queued lead never sends. */}
                          {townGated(lead) && (
                            <Badge
                              variant="outline"
                              className="flex-shrink-0 border-destructive/40 text-[10px] font-normal text-destructive"
                              title="Google was asked where this business is and could not confirm a town — the town on the lead is what was typed or searched, not a Google-confirmed one. Excluded from outreach and audits until it is confirmed (edit the lead, or re-run town verification)."
                            >
                              Google couldn&rsquo;t confirm the town
                            </Badge>
                          )}
                          {lead.is_potential_work && (
                            <Star className="h-3.5 w-3.5 text-yellow-500 fill-yellow-500 flex-shrink-0"><title>Interested</title></Star>
                          )}
                          {lead.assigned_to_user_id && lead.assigned_to_user_id !== user?.id && (() => {
                            const owner = team.byId.get(lead.assigned_to_user_id);
                            return (
                              <span className="inline-flex flex-shrink-0" title={`Owner: ${owner?.display_name ?? 'another team member'}`}>
                                <OwnerAvatar name={owner?.display_name ?? '?'} avatarUrl={owner?.avatar_url} />
                              </span>
                            );
                          })()}
                          {!!lead.notes && lead.notes.trim().length > 0 && (
                            <span title="Has a note" className="inline-flex flex-shrink-0">
                              <StickyNote className="h-3.5 w-3.5 text-muted-foreground/60" />
                            </span>
                          )}
                          <WhatsAppStatusBadge status={lead.whatsapp_status} />
                          <VideoSentTag at={lead.video_sent_at} />
                          {/* The no-reply follow-up state now shows in the STATUS pill ("2nd attempt"),
                              not a separate tag here — see the second_attempt status set when queueing. */}
                        </div>
                        {/* Muted campaign sub-line — only in the All-campaigns view when
                            the lead belongs to a campaign (parent gates via showCampaignName). */}
                        {showCampaignName && lead.campaign_id && campaignNameByLead?.[lead.id] && (
                          <div className="text-[11px] text-muted-foreground truncate max-w-[200px]">
                            {campaignNameByLead[lead.id]}
                          </div>
                        )}
                        {/* Multi-user (2026-10-27): who ADDED the lead, on every row where it was recorded. */}
                        {lead.added_by_user_id && team.byId.get(lead.added_by_user_id)?.display_name && (
                          <div className="text-[11px] text-muted-foreground truncate max-w-[200px]" data-testid="outreach-added-by">
                            Added by {team.byId.get(lead.added_by_user_id)!.display_name}
                          </div>
                        )}
                        {/* The AI check chips (ChatGPT / Gemini / Google AI, Call screen) now live in the Opportunity hover. */}
                      </TableCell>
                      <TableCell>
                        {lead.phone ? (
                          <div className="flex items-center gap-1.5">
                            {/* The number opens the same Call flow as the row's phone icon — never a tel: link. */}
                            <button
                              type="button"
                              className="text-primary hover:underline flex items-center gap-1.5 text-sm"
                              onClick={(e) => { e.stopPropagation(); handleCallClick(lead); }}
                              title={`Call ${lead.business_name}`}
                            >
                              <Phone className="h-3.5 w-3.5 flex-shrink-0" />
                              <span className="font-mono whitespace-nowrap">{lead.phone}</span>
                            </button>
                            {/* A quiet grey label for a number WhatsApp cannot reach (2026-10-19) — it is still callable. */}
                            {phoneLabelOf(lead.phone, lead.country) && (
                              <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground" data-testid="phone-kind-label"
                                title="Callable. Not sendable on WhatsApp.">{phoneLabelOf(lead.phone, lead.country)}</span>
                            )}
                            {isPhoneCopied(lead.id) && (
                              <span title="Copied">
                                <CheckCheck className="h-3.5 w-3.5 text-primary" />
                              </span>
                            )}
                          </div>
                        ) : phoneFetchStatus[lead.id] === 'failed' ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2 text-xs text-destructive hover:text-destructive"
                            onClick={(e) => { e.stopPropagation(); onRetryPhoneFetch?.(lead.id); }}
                          >
                            <RefreshCw className="h-3 w-3 mr-1" />
                            Retry
                          </Button>
                        ) : phoneFetchStatus[lead.id] === 'no_phone' ? (
                          <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground" data-testid="phone-kind-label" title="No phone number on this lead.">No phone</span>
                        ) : phoneFetchStatus[lead.id] === 'pending' ? (
                          <div className="flex items-center gap-1.5 text-muted-foreground text-sm">
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            <span>Fetching…</span>
                          </div>
                        ) : (
                          <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground" data-testid="phone-kind-label" title="No phone number on this lead.">No phone</span>
                        )}
                      </TableCell>
                      {!readOnly && (
                        <>
                          {/* Contact Method column */}
                          <TableCell onClick={(e) => e.stopPropagation()}>
                            {onContactMethodChange ? (
                              <Select
                                value={lead.contact_method || ''}
                                onValueChange={(v) => {
                                  onContactMethodChange(lead.id, v as ContactMethod);
                                }}
                              >
                                <SelectTrigger className="w-auto h-auto p-0 border-0 bg-transparent focus:ring-0" {...(lastContactedLeadId === lead.id ? { 'data-walkthrough-step': 'contact-method', 'data-walkthrough': 'contact-method' } : {})}>
                                  <ContactMethodBadge method={lead.contact_method as ContactMethod} />
                                </SelectTrigger>
                                <SelectContent>
                                  {(perms.editLeadRecord ? CONTACT_METHOD_OPTIONS : REP_CONTACT_METHOD_OPTIONS).map((opt) => (
                                    <SelectItem key={opt.value} value={opt.value}>
                                      {opt.label}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            ) : (
                              <ContactMethodBadge method={lead.contact_method as ContactMethod} />
                            )}
                          </TableCell>
                          {/* Pipeline Status column. The title shows what the operator last sent
                              and when for a 'You replied' lead — the one status whose meaning is
                              "I've responded, waiting on them" (awaitingReplyTooltip). */}
                          <TableCell
                            onClick={(e) => e.stopPropagation()}
                            title={[
                              lead.status === 'awaiting_reply' ? awaitingReplyTooltip(lead.whatsapp_template, lead.whatsapp_sent_at) : null,
                              (() => { const lc = lastLogged.data?.get(lead.id); return lc ? `Last contact: ${lc.method} · ${lc.outcome} · ${contactAgo(lc.at)}` : null; })(),
                            ].filter(Boolean).join('\n') || undefined}
                          >
                            {onPipelineStatusChange ? (
                              <PipelineStatusSelect
                                value={lead.status}
                                stage={rowSalesState(lead)}
                                triggerProps={lastContactedLeadId === lead.id ? { 'data-walkthrough-step': 'pipeline-status', 'data-walkthrough': 'pipeline-status' } : undefined}
                                onValueChange={(status) => {
                                  // Clear optimistic override so manual change isn't blocked
                                  setOptimisticUpdates(prev => { const next = new Map(prev); next.delete(lead.id); return next; });
                                  // "Interested" sets the star inside onPipelineStatusChange (one write, History).
                                  return onPipelineStatusChange(lead.id, status);
                                }}
                              />
                            ) : (
                              <OneStatusPill status={lead.status} stage={rowSalesState(lead)} />
                            )}
                            {/* ⛔ STATUS MEANS STATUS (Paul, 2026-10-01). The last-contact line ("Call · Call back · 3 days
                                ago") read as a next action under the pill while the Next Action column said "+ Set". It is
                                history: it now lives in this cell's tooltip (and the popup / Focus). What happens NEXT is in
                                the Next Action column. */}
                          </TableCell>
                          <TableCell onClick={(e) => e.stopPropagation()}>
                            {/* ⛔ ONE NEXT ACTION (2026-10-02, Paul): "+ Set", or the saved Next Action and its ✓ — nothing
                                else. A booked meeting and a logged call-back ARE Next Actions now (lead_set_follow_up), so
                                no derived line is drawn underneath. The one form and write, as the lead workspace. */}
                            <NextActionEditor lead={lead} />
                          </TableCell>
                        </>
                      )}
                      <TableCell onClick={(e) => e.stopPropagation()}>
                        {!isDemoLead(lead.id) && oppByLeadId.get(lead.id) && <OpportunityCell result={oppByLeadId.get(lead.id)!} aiSlot={aiCheckFor(lead, 'font-normal')} />}
                      </TableCell>
                      <TableCell onClick={(e) => e.stopPropagation()}>
                        {/* Room to improve the website — its own column: the score pill only (2026-11-17); the hover lists the issues
                            found (2 columns, critical first, client-visible checks only). Team only, both roles (siteScore.ts). */}
                        {!isDemoLead(lead.id) && (
                          <div className="flex flex-col items-start gap-1">
                            <SiteScorePill score={crawlByLeadId.get(lead.id)?.siteScore} website={lead.website} leadId={lead.id} issues={siteIssuesByLeadId.get(lead.id)} />
                            <SiteRiskPill risk={crawlByLeadId.get(lead.id)?.siteRisk} />
                          </div>
                        )}
                      </TableCell>
                      <TableCell onClick={(e) => e.stopPropagation()}>
                        {/* Action icons in a fixed 5-per-row grid (kept on 2 rows, Paul 2026-11-17: 11 icons do not fit one line): every icon is its own item (the enrich group and
                            the SMS/WhatsApp pair are flattened); the table scrolls sideways on a narrow window. */}
                        <div className="mx-auto grid w-fit [grid-template-columns:repeat(5,auto)] place-items-center gap-1">
                          {(lead.google_maps_url || ((lead as any).place_id ? `https://www.google.com/maps/place/?q=place_id:${(lead as any).place_id}` : null)) && (
                            <a
                              href={lead.google_maps_url || `https://www.google.com/maps/place/?q=place_id:${(lead as any).place_id}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="p-1.5 rounded-md hover:bg-blue-500/10 text-blue-500 hover:text-blue-400 transition-colors"
                              title="View on Google Maps"
                            >
                              <ExternalLink className="h-4 w-4" />
                            </a>
                          )}
                          {/* The one Socials line (2026-09-30) — both roles; the admin's paid Enrich no longer draws them twice. */}
                          {!isDemoLead(lead.id) && <SocialLinks lead={lead} size="xs" />}
                          {onUpdateLead && perms.enrichLeads && !isDemoLead(lead.id) && (
                            <LeadEnrichButtons lead={lead} onUpdate={onUpdateLead} className="contents" socials={false} />
                          )}
                          {perms.crawlSite && !isDemoLead(lead.id) && (
                            <CrawlCheckButton lead={{ id: lead.id, website: lead.website }} crawl={crawlByLeadId.get(lead.id) ?? null} iconOnly from="outreach" />
                          )}
                          {lead.phone ? (
                            <>
                              {/* ONE tap to call (UI cleanup 2026-09-29). This was a two-item menu: Normal Call, and
                                  "WhatsApp thread" — an exact duplicate of the green WhatsApp button beside it. */}
                              <button type="button" onClick={() => handleCallClick(lead)} title={`Call ${lead.phone}`} aria-label={`Call ${lead.phone}`} data-testid="outreach-call"
                                className="p-1.5 rounded-md hover:bg-amber-500/10 text-amber-500 hover:text-amber-400 transition-colors">
                                <Phone className="h-4 w-4" />
                              </button>
                              <button
                                onClick={() => { window.dispatchEvent(new CustomEvent('outreach-first-contact-click', { detail: { method: 'whatsapp' } })); handleWhatsAppClick(lead); }}
                                className="p-1.5 rounded-md hover:bg-green-500/10 text-green-500 hover:text-green-400 transition-colors"
                                title="Send WhatsApp message"
                              >
                                <MessageSquare className="h-4 w-4" />
                              </button>
                              {/* No SMS option for a number that can never be a UK mobile (a landline, a foreign number) or one already marked No SMS. */}
                              {isTextableMobile(lead.phone, lead.country, smsMarkets) && smsPillOf(lead) !== 'no_sms' && (
                                <button type="button" onClick={() => setSmsDialogLead(lead)} className="p-1.5 rounded-md hover:bg-blue-500/10 text-blue-500 hover:text-blue-400 transition-colors" title="Send a text message (SMS)" aria-label="Send a text message" data-testid="outreach-sms">
                                  <MessageSquareText className="h-4 w-4" />
                                </button>
                              )}
                              {/* Cold Call Playbook — beside the contact icons (Paul, 2026-09-23). Opens
                                  the ONE shared panel, rendered once at the foot of the table. */}
                              {!isDemoLead(lead.id) && (
                                <button
                                  type="button"
                                  onClick={(e) => { e.stopPropagation(); setPlaybookLeadId(lead.id); }}
                                  className="p-1.5 rounded-md hover:bg-sky-500/10 text-sky-500 hover:text-sky-400 transition-colors"
                                  title={COLD_CALL_PLAYBOOK_LABEL}
                                  aria-label={COLD_CALL_PLAYBOOK_LABEL}
                                >
                                  <ScrollText className="h-4 w-4" />
                                </button>
                              )}
                            </>
                          ) : phoneFetchStatus[lead.id] === 'pending' ? (
                            <span className="text-muted-foreground text-xs flex items-center gap-1">
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            </span>
                          ) : phoneFetchStatus[lead.id] === 'failed' ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-7 px-2 text-xs text-destructive hover:text-destructive"
                              onClick={(e) => { e.stopPropagation(); onRetryPhoneFetch?.(lead.id); }}
                            >
                              <RefreshCw className="h-3 w-3 mr-1" />
                              Retry
                            </Button>
                          ) : null}
                          {/* AI audit control — both roles open the SAME popup (HookAuditDialog): no audit →
                              propose 3 editable questions and run; running → its progress; done → the result.
                              State from auditRowState (one reading, incl. `processing`). */}
                          {(() => {
                            const st = auditRowState(auditsByLead[lead.id]);
                            const open = (e: React.MouseEvent) => { e.preventDefault(); e.stopPropagation(); if (!isDemoLead(lead.id)) setAuditLead(lead); };
                            if (st === 'done') {
                              return (
                                <button className="p-1.5 rounded-md text-emerald-400 hover:bg-emerald-500/10 hover:text-emerald-300 transition-colors"
                                  title="Audit complete — open the result" aria-label="Audit complete" onClick={open}>
                                  <ClipboardCheck className="h-4 w-4" />
                                </button>
                              );
                            }
                            if (st === 'running') {
                              return (
                                <button className="p-1.5 rounded-md text-sky-400 hover:bg-sky-500/10 transition-colors"
                                  title="Audit running — open to see progress" aria-label="Audit running" onClick={open}>
                                  <Loader2 className="h-4 w-4 animate-spin" />
                                </button>
                              );
                            }
                            return (
                              <button className="p-1.5 rounded-md text-sky-400 hover:bg-sky-500/10 hover:text-sky-300 transition-colors"
                                title="Run the AI visibility check (3 questions, ChatGPT + Gemini)" aria-label="Run audit" onClick={open}>
                                <ClipboardList className="h-4 w-4" />
                              </button>
                            );
                          })()}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between px-4 py-3 border-t border-border/50 flex-wrap gap-2">
            <p className="text-sm text-muted-foreground">
              Showing {(currentPage - 1) * ITEMS_PER_PAGE + 1} to{' '}
              {Math.min(currentPage * ITEMS_PER_PAGE, filteredAndSortedLeads.length)} of{' '}
              {filteredAndSortedLeads.length}{partialResultsSuffix(loadState)}
            </p>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setCurrentPage((p) => p - 1)}
                disabled={currentPage === 1}
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              
              {/* Page selector dropdown */}
              <Select
                value={String(currentPage)}
                onValueChange={(v) => setCurrentPage(Number(v))}
              >
                <SelectTrigger className="w-[80px] h-8 text-xs bg-background">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="max-h-[200px] bg-background">
                  {Array.from({ length: totalPages }, (_, i) => i + 1).map((page) => (
                    <SelectItem key={page} value={String(page)}>
                      Page {page}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <span className="text-xs text-muted-foreground">of {totalPages}</span>
              
              <Button
                variant="outline"
                size="sm"
                onClick={() => setCurrentPage((p) => p + 1)}
                disabled={currentPage === totalPages}
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        )}
      </CardContent>


      {/* CSV Import Dialog */}
      {onImportLeads && (
        <CSVImportDialog
          open={showImportDialog}
          onOpenChange={setShowImportDialog}
          onImported={onImportLeads}
          isAdmin={isAdmin}
        />
      )}


      {/* Bulk AI-audit — question count (1–5) + explicit cost-confirm guard before firing, so a
          large accidental selection can't quietly run a costly batch. Enqueues one audit per
          eligible lead; the existing queue drains them (no direct Apify). */}
      <Dialog open={auditDialogOpen} onOpenChange={setAuditDialogOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHero
            icon={ClipboardList}
            tone="purple"
            title="Run AI audits"
            subtitle={<>
              One AI-visibility audit per selected lead — enqueued server-side and drained through the
              audit queue (no direct Apify). Uses each lead’s stored business type + location.
              {auditAlreadySplit.total > 0 && ` · ${auditAlreadySplit.total} already audited`}.
              {auditLimitsSentence()} Safe to leave this page.
            </>}
          />
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-muted-foreground">Questions per business (the most asked)</label>
            <Select value={String(auditQuestionCount)} onValueChange={(v) => setAuditQuestionCount(Number(v))}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {[3, 4, 5].map((n) => (
                  <SelectItem key={n} value={String(n)}>{n} question{n === 1 ? '' : 's'}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* ── WILL BE SKIPPED, AND WHY (2026-10-15) — nothing is spent on these; fix and re-run. ── */}
          {auditSkipSummary.needs > 0 && (
            <div className="rounded-md border border-amber-500/40 bg-amber-500/5 px-3 py-2" data-testid="audit-skip-groups">
              <p className="mb-1 text-xs font-semibold">{auditSkipSummary.needs} will be skipped (not sent, nothing spent):</p>
              <ReadinessSummaryBlock summary={auditSkipSummary} hideHeadline testId="audit-skip-summary" />
            </div>
          )}
          {/* ── NO WEBSITE: INCLUDED, SAID AS INFORMATION (2026-10-14) ───────────────────────────
              Counted in "Eligible to audit" below. No audit here runs a site scan (estimateBatchCost
              prices questions only). */}
          {auditNoWebsiteLeads.length > 0 && (
            <p className="rounded-md border border-border/60 bg-muted/30 px-3 py-2 text-xs leading-snug" data-testid="audit-no-website-info">
              <span className="font-semibold">
                {auditNoWebsiteLeads.length} of these {auditNoWebsiteLeads.length === 1 ? 'has' : 'have'} no website
              </span>
              {' '}— included. The AI questions run on their business type and town; there is no site scan
              for anyone in this run. Their report shows the &ldquo;we&rsquo;ll build you one&rdquo; section instead.
            </p>
          )}
          {/* ══ THE PREVIEW — what is selected, what is already done, and what this press spends,
              before it is pressed. Every number is derived from data already on screen. */}
          <div className="rounded-md border border-border/60 bg-muted/40 px-3 py-2 text-xs">
            <div className="flex justify-between"><span>Selected</span><span className="font-semibold tabular-nums">{selectedIds.size}</span></div>
            {auditAlreadySplit.total > 0 && (
              <>
                <div className="flex justify-between text-muted-foreground">
                  <span>· already audited</span><span className="tabular-nums">{auditAlreadySplit.total}</span>
                </div>
                {/* Split so "already audited" is not one lump: a FAILED audit is not a finished one,
                    and the two were previously indistinguishable. Both stay EXCLUDED — the
                    eligibility rule is unchanged — but which is which is now visible. */}
                <div className="pl-3 text-[11px] text-muted-foreground">
                  {auditAlreadySplit.completed} completed
                  {auditAlreadySplit.failed > 0 && <> · <span className="text-amber-600">{auditAlreadySplit.failed} failed</span></>}
                  {auditAlreadySplit.inProgress > 0 && <> · {auditAlreadySplit.inProgress} in progress</>}
                </div>
              </>
            )}
            <div className="mt-1 flex justify-between border-t border-border/60 pt-1">
              <span className="font-medium">Eligible to audit</span>
              <span className="font-semibold tabular-nums">{auditOrdered.length}</span>
            </div>
          </div>

          {/* HOW MANY THIS RUN. Blank = all eligible; an empty box must not read as 0 and disable
              the button. The cost below updates live from this number. */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-muted-foreground">
              How many this run — oldest-added first
            </label>
            <Input
              type="number" min={1} max={AUDIT_JOB_CAP} inputMode="numeric"
              placeholder={`All ${Math.min(auditOrdered.length, AUDIT_JOB_CAP)} (max ${AUDIT_JOB_CAP})`}
              value={auditTakeInput}
              onChange={(e) => setAuditTakeInput(e.target.value)}
              className="h-8 text-xs"
            />
            {auditTake.overCap && (
              <p className="rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-[11px]">
                <span className="font-semibold">Over the {AUDIT_JOB_CAP}-lead cap</span> — this run takes {AUDIT_JOB_CAP}.
                Run it again afterwards for the rest.
              </p>
            )}
            {!auditTake.overCap && auditTake.overEligible && (
              <p className="text-[11px] text-muted-foreground">
                Only {auditOrdered.length} eligible — auditing all of them.
              </p>
            )}
          </div>

          {/* ⛔ THE DAILY CAP IS THE PROMINENT ONE: it is the rolling-24h Apify ceiling and what a
              large batch meets first. Tripping it mid-run leaves half-finished audits — and a lead
              whose audit FAILED is excluded from this button's eligible set, so the damage hides
              itself. That is why this warns rather than merely informing. */}
          {auditDailyVerdict.exceeds && (
            <p className="rounded-md border border-red-500/50 bg-red-500/10 px-3 py-2 text-xs">
              <span className="font-semibold">Over the ${AUDIT_DAILY_CAP_USD.toFixed(2)} daily prospecting budget.</span>{' '}
              This run is up to ~${auditBatchCost.totalUsd.toFixed(2)}. Questions will start being refused part-way
              through and leave half-finished audits. Lower the number above, or run the rest tomorrow.
            </p>
          )}
          {auditMonthlyVerdict.exceeds && (
            <p className="rounded-md border border-red-500/50 bg-red-500/10 px-3 py-2 text-xs">
              <span className="font-semibold">Over what prospecting can still use this month</span> — about
              {' '}${(auditMonthlyVerdict.remainingUsd ?? 0).toFixed(2)} left before prospecting pauses at {APIFY_RESERVE_PCT.prospecting}% of
              the Apify cap, this run is up to ~${auditBatchCost.totalUsd.toFixed(2)}. Past that, new audits are refused so the rest of the
              month is kept for client work; at the account cap itself every audit AND every SEO scan stops.
            </p>
          )}
          {/* ⚠️ AN UNREADABLE BUDGET SAYS SO. Rendering nothing would imply headroom nobody checked —
              the absent-value fault on a spend guard. Nothing is blocked by it. */}
          {/* 80 / 90 / 95% warning (Paul, 2026-09-28) — never a block; the Apify cap is. */}
          {apifyUsage && apifyWarningText(apifyUsage.usagePct) && (
            <p className="rounded-md border border-amber-500/50 bg-amber-500/10 px-3 py-2 text-xs">{apifyWarningText(apifyUsage.usagePct)}</p>
          )}
          {auditMonthlyVerdict.unknown && !apifyUsageLoaded && (
            <p className="text-[11px] text-muted-foreground">Checking the Apify monthly budget…</p>
          )}
          {auditMonthlyVerdict.unknown && apifyUsageLoaded && (
            <p className="text-[11px] text-muted-foreground">
              Couldn&rsquo;t read the Apify monthly usage, so the monthly budget isn&rsquo;t checked here.
              The daily cap check above still applies.
            </p>
          )}

          <p className="rounded-md bg-muted/50 px-3 py-2 text-xs">
            Audit <span className="font-semibold">{auditBatchCost.leads}</span> business{auditBatchCost.leads === 1 ? '' : 'es'}
            {' '}× up to <span className="font-semibold">{auditQuestionCount}</span> question{auditQuestionCount === 1 ? '' : 's'}
            {' '}(up to ~<span className="font-semibold">${auditBatchCost.totalUsd.toFixed(2)}</span>, no site scan). Proceed?
          </p>
          {/* The score comes from the answers the audit already collects (docs/bulk-audit-score.md) — no extra AI call,
              so the price above is unchanged. Said so nobody wonders whether it costs more. */}
          <p className="text-[11px] text-muted-foreground" data-testid="audit-score-info">
            Questions are asked one at a time on ChatGPT and Gemini. The next one is asked only if the business was named
            in the last answer, so a lead is asked fewer than the number above whenever it is missed early; that number is
            the most. Each finished audit gives the lead an AI visibility score (for example 67%), worked out from the
            answers asked, the same way as the quick AI check. No extra cost. If any answer fails, that lead gets no score.
          </p>
          <DialogFooter>
            <Button variant="ghost" size="sm" onClick={() => setAuditDialogOpen(false)}>Cancel</Button>
            <Button size="sm" onClick={confirmBulkAudit} disabled={bulkJobActive || !auditBatchCost.leads}>
              <ClipboardList className="h-3.5 w-3.5 mr-1.5" />
              Audit {auditBatchCost.leads}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Fix missing town — preview first, so the spend is on screen before it happens. */}
      <Dialog open={townFixOpen} onOpenChange={setTownFixOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHero
            icon={MapPin}
            tone="blue"
            title="Fix missing town"
            subtitle={<>
              Asks Google for the real town of each selected lead that has none, using its stored
              place id. Address-only call — the cheapest tier Google sells.
            </>}
          />
          {!townFixPreview ? (
            <div className="flex items-center gap-2 py-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Checking which leads need one…
            </div>
          ) : townFixPreview.candidates === 0 ? (
            <p className="text-sm text-muted-foreground">
              None of the selected leads need a town — or they have no Google place id, which means
              there is nothing to ask.
            </p>
          ) : (
            <div className="space-y-2">
              <p className="rounded-md bg-muted/50 px-3 py-2 text-xs">
                Look up <span className="font-semibold">{townFixPreview.candidates}</span> town
                {townFixPreview.candidates === 1 ? '' : 's'} (~
                <span className="font-semibold">${townFixPreview.estimated_usd.toFixed(2)}</span>). Proceed?
              </p>
              {townFixPreview.names.length > 0 && (
                <ul className="max-h-32 space-y-0.5 overflow-y-auto text-xs text-muted-foreground">
                  {townFixPreview.names.map((n, i) => <li key={i}>{n}</li>)}
                </ul>
              )}
              {/* Stated up front rather than discovered in the result. */}
              <p className="text-xs text-muted-foreground">
                Some will come back with no town — Google's address genuinely has none for a few
                places. Those are billed too, and named afterwards.
              </p>
            </div>
          )}
          <DialogFooter>
            <Button variant="ghost" size="sm" onClick={() => setTownFixOpen(false)} disabled={townFixBusy}>Cancel</Button>
            <Button size="sm" onClick={confirmTownFix} disabled={townFixBusy || !townFixPreview?.candidates}>
              {townFixBusy ? <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : <MapPin className="h-3.5 w-3.5 mr-1.5" />}
              Look up {townFixPreview?.candidates ?? 0}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Set trade on a selection — the hand half of the repair. */}
      <Dialog open={tradeDialogOpen} onOpenChange={setTradeDialogOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHero
            icon={Tag}
            tone="blue"
            title={<>Set trade on {missingTradeIds.length} lead{missingTradeIds.length === 1 ? '' : 's'}</>}
            subtitle={<>
              These have no business type stored, so they cannot be audited. Only the leads that are
              missing one are changed — anything already set is left alone.
            </>}
          />
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-muted-foreground">Trade</label>
            <Select value={tradeChoice} onValueChange={setTradeChoice}>
              <SelectTrigger><SelectValue placeholder="Pick a trade" /></SelectTrigger>
              <SelectContent>
                {TRADES.map((t) => (
                  <SelectItem key={t.slug} value={t.label}>{t.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            {/* The fixed list is deliberately short (trades.ts): a free-text box here is how the
                same trade ends up stored under six spellings again. */}
            <p className="text-xs text-muted-foreground">
              From the fixed list. Add a trade in <span className="font-mono">src/lib/trades.ts</span> if
              one is missing.
            </p>
          </div>
          <DialogFooter>
            <Button variant="ghost" size="sm" onClick={() => setTradeDialogOpen(false)} disabled={tradeBusy}>Cancel</Button>
            <Button size="sm" onClick={confirmSetTrade} disabled={!tradeChoice || tradeBusy}>
              {tradeBusy ? <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : <Tag className="h-3.5 w-3.5 mr-1.5" />}
              Set on {missingTradeIds.length}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Bulk "Queue WhatsApp" template picker — choose the template at queue-time. */}
      <Dialog open={queueDialogOpen} onOpenChange={setQueueDialogOpen}>
        <DialogContent className={splitOn ? 'sm:max-w-md' : 'sm:max-w-sm'}>
          <DialogHero
            icon={MessageSquare}
            tone="blue"
            title={<>Queue {selectedIds.size} for WhatsApp</>}
            subtitle={splitOn
                ? 'Each lead gets one of these templates, picked at random, and that exact template is sent. The usual checks run on every lead.'
                : perms.queueControls
                ? 'Choose the approved template to send. It’s applied to all selected leads, and that exact template is sent.'
                : 'Choose the approved template to send. An opener goes only to your never-contacted leads, a follow-up only to leads already in a conversation (never twice), and that exact template is sent.'}
          />
          {!splitOn && (
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-muted-foreground">Template</label>
            <Select value={queueTemplate} onValueChange={setQueueTemplate}>
              <SelectTrigger><SelectValue placeholder="Not set — choose a template" /></SelectTrigger>
              <SelectContent>
                {WHATSAPP_TEMPLATES.map((t) => {
                  const blocked = openerBlocked(t.value);
                  const stale = STALE_OFFER_TEMPLATES.has(t.value);
                  const manual = manualOnly(t.value);
                  return (
                    <SelectItem key={t.value} value={t.value} disabled={blocked || stale || manual}>
                      <span className="flex flex-col"><span>{t.label}</span>{t.value === VIDEO_HOW_IT_WORKS ? <span className={`text-[10px] ${blocked ? 'text-amber-600' : 'text-muted-foreground'}`} data-testid="video-template-status">{videoStatus.label}</span> : blocked && <span className="text-[10px] text-amber-600">Waiting on Meta approval</span>}{manual && <span className="text-[10px] text-amber-600">{GONE_COLD_APPROVED ? 'Send by hand from the Inbox — never queued' : 'Waiting for Meta approval'}</span>}</span>
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
            {/* The chosen template: one line of it, and its full wording on Preview (no hover preview —
                Paul, 2026-09-29; src/components/TemplateWordingPreview.tsx). */}
            <TemplateSnippet selected={queueTemplate} />
            <TemplatePreviewButton selected={queueTemplate} />
            <RequestTemplateButton source="queue" />
          </div>
          )}
          {/* ── Split across templates (2026-11-29, src/lib/queueTemplateSplit.ts). Off by default; off = the dialog above, unchanged. */}
          <div className="space-y-2 rounded-md border border-border/60 px-3 py-2" data-testid="queue-split">
            <label className="flex items-center justify-between gap-2 text-sm font-medium">
              <span>Split across templates</span>
              <Switch
                checked={splitOn}
                disabled={selectedIds.size < 2}
                onCheckedChange={(on) => {
                  setSplitOn(on);
                  if (on) { setSplitTemplates([queueTemplate && !NOT_SPLITTABLE.has(queueTemplate) ? queueTemplate : '', '']); setSplitMode('even'); setSplitCounts(evenCounts(selectedIds.size, 2)); }
                }}
                aria-label="Split across templates"
              />
            </label>
            {!splitOn && <p className="text-[11px] text-muted-foreground">Compare 2 or 3 templates on this batch. Leads are shared out at random, not by list order.</p>}
            {splitOn && (
              <div className="space-y-2">
                {splitTemplates.map((tv, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <div className="min-w-0 flex-1">
                      <Select value={tv} onValueChange={(v) => setSplitTemplates((cur) => cur.map((x, j) => (j === i ? v : x)))}>
                        <SelectTrigger className="h-8 text-xs" aria-label={`Template ${i + 1}`}><SelectValue placeholder={`Template ${i + 1}`} /></SelectTrigger>
                        <SelectContent>
                          {WHATSAPP_TEMPLATES.map((t) => {
                            const taken = splitTemplates.some((x, j) => j !== i && x === t.value);
                            const no = !!splitTemplateRefusal(t.value);
                            return (
                              <SelectItem key={t.value} value={t.value} disabled={taken || no}>
                                <span className="flex flex-col"><span>{t.label}</span>{taken && <span className="text-[10px] text-muted-foreground">Already in this split</span>}{!taken && no && <span className="text-[10px] text-amber-600">Can’t be queued in a split</span>}</span>
                              </SelectItem>
                            );
                          })}
                        </SelectContent>
                      </Select>
                    </div>
                    {splitMode === 'even' ? (
                      <span className="w-14 shrink-0 text-right text-xs tabular-nums text-muted-foreground" data-testid={`queue-split-count-${i}`}>{splitCountsNow[i] ?? 0} leads</span>
                    ) : (
                      <Input
                        type="number" min={1} max={selectedIds.size} inputMode="numeric"
                        className="h-8 w-16 shrink-0 text-xs tabular-nums"
                        aria-label={`Leads for template ${i + 1}`}
                        value={Number.isFinite(splitCounts[i]) ? String(splitCounts[i]) : ''}
                        onChange={(e) => { const n = e.target.value === '' ? NaN : Math.floor(Number(e.target.value)); setSplitCounts((cur) => cur.map((x, j) => (j === i ? n : x))); }}
                      />
                    )}
                    {splitTemplates.length > 2 && (
                      <Button variant="ghost" size="sm" className="h-8 px-2 text-xs" aria-label={`Remove template ${i + 1}`}
                        onClick={() => { setSplitTemplates((cur) => cur.filter((_, j) => j !== i)); setSplitCounts((cur) => cur.filter((_, j) => j !== i)); }}>
                        ✕
                      </Button>
                    )}
                  </div>
                ))}
                <div className="flex flex-wrap items-center gap-2">
                  {splitTemplates.length < SPLIT_MAX_TEMPLATES && (
                    <Button variant="outline" size="sm" className="h-7 text-xs"
                      onClick={() => { setSplitTemplates((cur) => [...cur, '']); setSplitCounts(evenCounts(selectedIds.size, splitTemplates.length + 1)); }}>
                      + Add a third template
                    </Button>
                  )}
                  <div className="ml-auto flex overflow-hidden rounded-md border text-xs" role="radiogroup" aria-label="How to split">
                    {(['even', 'counts'] as const).map((m) => (
                      <button key={m} type="button" role="radio" aria-checked={splitMode === m}
                        className={`px-2 py-1 ${splitMode === m ? 'bg-primary text-primary-foreground' : 'bg-background text-muted-foreground hover:bg-muted'}`}
                        onClick={() => { setSplitMode(m); if (m === 'counts') setSplitCounts(evenCounts(selectedIds.size, splitTemplates.length)); }}>
                        {m === 'even' ? (splitTemplates.length === 3 ? 'Even split' : '50/50') : 'Set counts'}
                      </button>
                    ))}
                  </div>
                </div>
                {splitIssue && <p className="text-[11px] text-amber-700 dark:text-amber-300" data-testid="queue-split-issue">{splitIssue}</p>}
              </div>
            )}
          </div>
          {/* The report offer: who can get it, who cannot (and why), and the warnings — BEFORE the press. */}
          {!splitOn && queueTemplate === REPORT_OFFER_TEMPLATE && (
            <ReportOfferPreviewBox ids={[...selectedIds]} value={reportOfferPreview} setValue={setReportOfferPreview} nameOf={(id) => leads.find((l) => l.id === id)?.business_name || 'Unnamed lead'} />
          )}
          {/* ⛔ CROSS-OWNER: said BEFORE the press, and the press then asks again (src/lib/outreachOwnerScope.ts). */}
          {selectionOwners.needsConfirm && (
            <div role="alert" data-testid="queue-cross-owner" className="rounded-md border border-amber-500/60 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
              <p className="font-semibold">{crossOwnerHeadline('queue WhatsApp', selectedIds.size, selectionOwners.owners)}</p>
              <p className="mt-0.5 break-words">{ownerGroupsLine(selectionOwners.groups, memberName)}</p>
            </div>
          )}
          <DialogFooter>
            <Button variant="ghost" size="sm" onClick={() => setQueueDialogOpen(false)}>Cancel</Button>
            {splitOn ? (
              <Button size="sm" disabled={!listComplete || !!splitIssue || selectionOwners.refuse} onClick={openSplitConfirm} data-testid="queue-split-review">
                <MessageSquare className="h-3.5 w-3.5 mr-1.5" />
                Review split…
              </Button>
            ) : (
            <Button size="sm" disabled={!listComplete || !queueTemplate || openerBlocked(queueTemplate) || manualOnly(queueTemplate) || selectionOwners.refuse}
              variant={selectionOwners.needsConfirm ? 'outline' : 'default'}
              className={selectionOwners.needsConfirm ? 'border-amber-500/70 text-amber-800 dark:text-amber-300' : undefined}
              onClick={() => handleQueueForWhatsApp(queueTemplate)}>
              <MessageSquare className="h-3.5 w-3.5 mr-1.5" />
              {selectionOwners.needsConfirm ? `Queue ${selectedIds.size} across team…` : `Queue ${selectedIds.size}`}
            </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {confirmDialog}

      {/* The split's confirm step: every template's group and count, BEFORE anything is queued. Cancel is the default focus. */}
      <AlertDialog open={!!splitPlan} onOpenChange={(o) => { if (!o && !splitBusy) setSplitPlan(null); }}>
        <AlertDialogContent data-testid="queue-split-confirm">
          <AlertDialogHeader>
            <AlertDialogTitle>Queue {splitPlan?.reduce((s, g) => s + g.ids.length, 0) ?? 0} split across {splitPlan?.length ?? 0} templates?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3 text-sm">
                <table className="w-full text-sm">
                  <thead><tr className="text-left text-xs text-muted-foreground"><th className="py-1 font-medium">Template</th><th className="py-1 text-right font-medium">Leads</th><th className="py-1 text-right font-medium">Share</th></tr></thead>
                  <tbody>
                    {(splitPlan ?? []).map((g) => {
                      const total = splitPlan!.reduce((s, x) => s + x.ids.length, 0) || 1;
                      return (
                        <tr key={g.template} className="border-t border-border/60 text-foreground" data-testid="queue-split-row">
                          <td className="py-1.5 pr-2">{splitTemplateLabel(g.template)}</td>
                          <td className="py-1.5 text-right tabular-nums">{g.ids.length}</td>
                          <td className="py-1.5 text-right tabular-nums text-muted-foreground">{Math.round((g.ids.length / total) * 100)}%</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                <p>Leads were shared out at random, not by list order. Each lead keeps its template, and the template reply-rate stats count each one under the template it was sent.</p>
                <p className="text-muted-foreground">The usual checks still run on every lead (opt-outs, already messaged, duplicates, contact history), so a few may be skipped. Pacing, daily limits and send hours are unchanged.</p>
                {splitPlan?.some((g) => g.template === INITIAL_OPENER_C) && (
                  <p className="rounded-md border border-amber-500/60 bg-amber-500/10 px-2 py-1.5 text-xs text-amber-800 dark:text-amber-300" data-testid="queue-split-short-note">
                    {splitPlan.some((g) => g.template === INITIAL_OPENER_A)
                      ? `${splitTemplateLabel(INITIAL_OPENER_C)} goes out as ${splitTemplateLabel(INITIAL_OPENER_A)} unless the number is rated GREEN when it sends — then both groups get the same message and the comparison tells you nothing.`
                      : `${splitTemplateLabel(INITIAL_OPENER_C)} goes out as ${splitTemplateLabel(INITIAL_OPENER_A)} unless the number is rated GREEN when it sends. The stats count the template that actually went.`}
                  </p>
                )}
                {selectionOwners.needsConfirm && (
                  <p className="rounded-md border border-amber-500/60 bg-amber-500/10 px-2 py-1.5 text-xs text-amber-800 dark:text-amber-300 break-words">
                    {crossOwnerHeadline('queue WhatsApp', selectedIds.size, selectionOwners.owners)} {ownerGroupsLine(selectionOwners.groups, memberName)}
                  </p>
                )}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel autoFocus disabled={splitBusy}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={splitBusy}
              className={selectionOwners.needsConfirm ? 'bg-amber-600 text-white hover:bg-amber-700' : undefined}
              onClick={(e) => { e.preventDefault(); if (splitPlan) void handleQueueSplit(splitPlan, { crossOwnerConfirmed: selectionOwners.needsConfirm }); }}>
              {splitBusy ? <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : null}
              {selectionOwners.needsConfirm ? 'Queue split across team' : 'Queue split'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* The second, deliberate step for a batch that spans owners. Cancel is the default focus. */}
      <AlertDialog open={!!callCampaignConfirm} onOpenChange={(o) => { if (!o) setCallCampaignConfirm(null); }}>
        <AlertDialogContent data-testid="queue-call-campaign-confirm">
          <AlertDialogHeader>
            <AlertDialogTitle>{callCampaignQuestion(callCampaignConfirm?.count ?? 0)}</AlertDialogTitle>
            <AlertDialogDescription>{CALL_CAMPAIGN_EXPLAINER}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel autoFocus>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-amber-600 text-white hover:bg-amber-700"
              onClick={() => {
                const c = callCampaignConfirm;
                setCallCampaignConfirm(null);
                if (c?.split) void handleQueueSplit(c.split, { crossOwnerConfirmed: c.crossOwnerConfirmed, callCampaignConfirmed: true });
                else if (c) void handleQueueForWhatsApp(c.template, { crossOwnerConfirmed: c.crossOwnerConfirmed, callCampaignConfirmed: true });
              }}>
              Queue WhatsApp anyway
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={crossOwnerConfirmOpen} onOpenChange={setCrossOwnerConfirmOpen}>
        <AlertDialogContent data-testid="queue-cross-owner-confirm">
          <AlertDialogHeader>
            <AlertDialogTitle>{crossOwnerHeadline('queue WhatsApp', selectedIds.size, selectionOwners.owners)}</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-sm">
                <p className="break-words">{ownerGroupsLine(selectionOwners.groups, memberName)}</p>
                <p>These include leads other people own. Each one gets the opener exactly as if you had queued it from that person's own list.</p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel autoFocus>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-amber-600 text-white hover:bg-amber-700"
              onClick={() => { setCrossOwnerConfirmOpen(false); void handleQueueForWhatsApp(queueTemplate, { crossOwnerConfirmed: true }); }}>
              Queue across team
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Text (SMS): one lead's conversation, and the bulk queue. */}
      <SingleSmsDialog open={!!smsDialogLead} onOpenChange={(o) => { if (!o) setSmsDialogLead(null); }} lead={smsDialogLead} />
      <LeadWhatsAppDialog open={!!waDialogLead} onOpenChange={(o) => { if (!o) { setWaDialogLead(null); window.dispatchEvent(new CustomEvent('demo-checklist-contact-panel-closed')); } }} lead={waDialogLead} />
      <QueueSmsDialog open={queueSmsOpen} onOpenChange={setQueueSmsOpen} leadIds={Array.from(selectedIds)} sample={leads.find((l) => selectedIds.has(l.id)) ?? null} onDone={() => setSelectedIds(new Set())} />

      {/* WhatsApp Template Dialog */}
      <SingleWhatsAppDialog
        open={!!whatsappDialogLead}
        onOpenChange={(open) => {
          if (!open) {
            setWhatsappDialogLead(null);
            setLaunchTemplate(null);
            setLaunchLink(null);
            window.dispatchEvent(new CustomEvent('demo-checklist-contact-panel-closed'));
          }
        }}
        lead={whatsappDialogLead}
        initialTemplate={launchTemplate}
        shareLink={launchLink}
        onSent={handleDialogSent}
      />

      <HookAuditDialog lead={auditLead} onOpenChange={(open) => { if (!open) setAuditLead(null); }} />

      {/* Lead detail modal (Track Leads fold-in) — opened on row click */}
      <LeadDetailDialog
        open={!!detailLead}
        onOpenChange={(open) => { if (!open) { setDetailLead(null); setDetailTab(undefined); setDetailLogContact(false); setDetailNumberPopup(false); onDetailClosed?.(); } }}
        lead={detailLead}
        initialTab={detailTab}
        openLogContact={detailLogContact}
        openNumberPopup={detailNumberPopup}
        onStatusChange={onStatusChange}
        onNextActionChange={onNextActionChange}
        onUpdateLead={onUpdateLead ?? (() => Promise.resolve(null))}
        onNotesChange={onNotesChange}
        onBusinessNameChange={onBusinessNameChange}
        onImageChange={onImageChange}
        fetchActivities={fetchActivities}
        userId={user?.id}
        campaignDefaultSaleType={detailLead && campaignDefaultSaleTypeByLead ? campaignDefaultSaleTypeByLead[detailLead.id] ?? null : null}
        stepper={detailStepper}
      />

      <ColdCallPlaybookSheet
        leadId={playbookLeadId}
        open={!!playbookLeadId}
        onOpenChange={(open) => { if (!open) setPlaybookLeadId(null); }}
        /* The row's script → the lead's workspace on Work with Log a contact open (the same as the Call button). */
        onLogCall={() => {
          const l = leads.find((x) => x.id === playbookLeadId);
          setPlaybookLeadId(null);
          if (!l) return;
          setDetailTab('call'); setDetailLogContact(true); setDetailNumberPopup(false); setDetailLead(l);
        }}
      />
    </Card>
  );
}
