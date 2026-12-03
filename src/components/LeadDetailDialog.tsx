import { useState, useEffect, useRef, useMemo } from 'react';
import { AutosaveIndicator, useAutosaveFields } from '@/hooks/useAutosaveFields';
import { isDemoLead } from '@/lib/demoLeads';
import { StickyNote, Save, Check, X, Pencil, Calendar as CalendarIconLucide, PoundSterling, Mail, Copy, Share2, Globe, Phone, MapPin, Loader2, PhoneCall, ChevronDown, MessageCircle, Wrench, ClipboardCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { whatsAppLinkForLead } from '@/lib/salesLinks';
import { LeadQuestionnaireSection } from '@/components/LeadQuestionnaireSection';
import { LeadSiteCheckButton } from '@/components/LeadSiteCheckButton';
import { CrawlCheckButton } from '@/components/CrawlCheckButton';
import { LeadSiteScore } from '@/components/SiteScoreBadge';
import { useLeadCrawl } from '@/hooks/useLeadCrawls';
import { WelcomePackButton } from '@/components/WelcomePackButton';
import { SimpleCallTab, TouchedBeforeTag } from '@/components/SimpleCallTab';
import { useCheckNewWebsite } from '@/hooks/useCheckNewWebsite';
import { CallNumberPopup } from '@/components/CallNumberPopup';
import { CallPanel } from '@/components/CallPanel';
import { LeadSmsSection } from '@/components/LeadSmsPanel';
import { useLiveCallActions } from '@/components/LiveCall';
import { afterLogCall, afterStartCall, arrivalWindows, callArrivalOf } from '@/lib/callArrival';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ProspectFacts } from '@/components/ProspectFacts';
import { LeadDeliveryCockpit } from '@/components/LeadDeliveryCockpit';
import { DraftRegistryProvider, ESCAPE_CANCELS_EDIT, escapeBelongsToField, useDraftGuard, useUnsavedDraft } from '@/components/UnsavedDraftGuard';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { supabase } from '@/integrations/supabase/client';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { format } from 'date-fns';
import { parseAmountPaid, isPaidLead } from '@/lib/leadPayment';
import type { OutreachLead, OutreachActivity, LeadStatus, NextActionType } from '@/types/outreach';
import { CONTACT_METHOD_OPTIONS, REP_CONTACT_METHOD_OPTIONS } from '@/types/outreach';
import { pipelineStatusLabel } from '@/components/PipelineStatusBadge';
import { PipelineStatusSelect } from '@/components/PipelineStatusSelect';
import { headerStateShown, markPaidIsMain } from '@/lib/workspaceHeader';
import { VideoSentTag } from '@/components/VideoSentTag';
import { WhatsAppLeadControls } from '@/components/WhatsAppLeadControls';
import { NextActionPill } from '@/components/NextActionPill';
import { LeadStateStrip } from '@/components/LeadStateStrip';
import { FindEmailButton } from '@/components/FindEmailButton';
import { SocialLinks, SocialProfilesPanel } from '@/components/SocialLinks';
import { cn } from '@/lib/utils';
import { useLeadPermissions } from '@/hooks/useLeadPermissions';
import { markLeadInterested } from '@/lib/leadQuickActions';
import { notifyLeadChanged } from '@/lib/leadSync';
import { useToast } from '@/hooks/use-toast';
import { ChevronLeft, ChevronRight, Star } from 'lucide-react';
import { RecentWhatsApp } from '@/components/RecentWhatsApp';
import { useSubscription } from '@/hooks/useSubscription';
import { SalesStatePill } from '@/components/SalesStatePill';
import { useLeadSalesState } from '@/hooks/useLeadSalesState';
import { pillStatusOf } from '@/lib/leadState';
import { leadSourceFor } from '@/lib/outreachLeadColumns';
import { LeadHistoryPanel, LeadWorkPanel, ProspectProfilePanel } from '@/components/LeadCrmPanel';
import { DialogHero, IconTile, TONE, ToneChip } from '@/components/operator/ui';
import { AlertTriangle, Building2 } from 'lucide-react';
import { phoneCountryMismatch } from '@/lib/phoneCountry';
import { HeaderNextAction, LeadCallFlow, LoggedLine, LostReasonLine, type LoggedResult } from '@/components/LeadCallFlow';
import { isAggregatorUrl } from '@/lib/aggregators';

/** Small coloured section header for visual hierarchy + fast scanning. */
/** The popup's Crawl site button, seeded with THIS lead's stored crawl (the one row every screen
 *  reads) so an existing crawl opens instead of silently re-running. */
function LeadDetailCrawlButton({ lead }: { lead: { id: string; website?: string | null } }) {
  // No onDone refetch: a stored crawl invalidates every ['lead-crawls'] read (this one included).
  const { crawl } = useLeadCrawl(lead.id);
  return <CrawlCheckButton lead={lead} crawl={crawl} from="lead_detail" />;
}

function SectionLabel({ icon: Icon, color, children }: { icon: React.ComponentType<{ className?: string }>; color: string; children: React.ReactNode }) {
  return (
    <div className="mb-2 flex items-center gap-1.5">
      <Icon className={cn('h-3.5 w-3.5', color)} />
      <span className="text-[11px] font-semibold uppercase tracking-wider text-foreground/70">{children}</span>
    </div>
  );
}

const CARD = 'rounded-xl border border-border/60 bg-card/60 p-3.5 shadow-sm';

// Status options come from the shared PIPELINE_STATUS_OPTIONS (same list the
// Outreach row uses) — one source of truth so a lead offers identical options
// everywhere. Outcomes (Won/Lost) remain the footer Mark Paid/Lost actions.

/**
 * The COMPLETE lead row for the dialog, read by id when it opens (2026-09-27, site-wide speed pass).
 *
 * The lead handed in is a LIST row — the columns in src/lib/outreachLeadColumns.ts, not all 111. The
 * dialog reads (and writes back, read-modify-write) columns the list never downloads: payment,
 * project, delivery checklist/ref, remeasure dates, contact name. So it reads `*` for this one lead
 * and lays the list row ON TOP: the list row is the live one (every edit patches it, and updateLead
 * swaps in the full row it returns), so its fields win and the full row supplies everything else.
 * A demo lead has no database row; it is already complete.
 */
export function useFullLeadRow(lead: OutreachLead | null, open: boolean): { row: OutreachLead | null; error: string | null } {
  /* ⛔ A SALESPERSON'S FULL ROW IS THE SAFE VIEW'S ROW (2026-09-27): every column sales_leads has,
     named — no payment, delivery or admin-note column exists there, so none can reach the browser.
     The admin reads the table as before. */
  const { role } = useSubscription();
  const id = lead?.id ?? null;
  const demo = !!id && isDemoLead(id);
  const [fetched, setFetched] = useState<{ id: string; row: OutreachLead } | null>(null);
  const [error, setError] = useState<{ id: string; message: string } | null>(null);
  useEffect(() => {
    if (!open || !id || demo) return;
    let cancelled = false;
    setError(null);
    const src = leadSourceFor(role);
    void (supabase as unknown as SupabaseClient).from(src.table).select(src.detailSelect).eq('id', id).maybeSingle().then(({ data, error: e }) => {
      if (cancelled) return;
      if (e || !data) { setError({ id, message: e?.message ?? 'lead not found' }); return; }
      setFetched({ id, row: data as unknown as OutreachLead });
    });
    return () => { cancelled = true; };
  }, [open, id, demo, role]);
  const row = useMemo<OutreachLead | null>(() => {
    if (!lead) return null;
    if (demo) return lead;
    if (!fetched || fetched.id !== lead.id) return null;
    return { ...fetched.row, ...lead };
  }, [lead, demo, fetched]);
  return { row, error: error && error.id === id ? error.message : null };
}

interface LeadDetailDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  lead: OutreachLead | null;
  onStatusChange: (leadId: string, status: LeadStatus) => Promise<OutreachLead | null> | void;
  onNextActionChange: (leadId: string, action: NextActionType, date?: string) => Promise<OutreachLead | null> | void;
  onUpdateLead: (leadId: string, updates: Partial<OutreachLead>) => Promise<OutreachLead | null> | void;
  onNotesChange?: (leadId: string, notes: string) => Promise<OutreachLead | null> | void;
  onBusinessNameChange?: (leadId: string, name: string) => Promise<OutreachLead | null> | void;
  onImageChange?: (leadId: string, imageUrl: string | null) => Promise<OutreachLead | null> | void;
  fetchActivities?: (leadId: string) => Promise<OutreachActivity[]>;
  userId: string | undefined;
  campaignDefaultSaleType?: string | null;
  customStatuses?: { value: string; label: string }[];
  onAddCustomStatus?: () => void;
  /** Which page mounted the dialog — drives the cockpit's "Go to Inbox conversation" (Outreach
   *  only) and back-link labels. Defaults to 'outreach'. */
  context?: 'outreach' | 'inbox';
  /** Which workspace tab opens first. Default: Call (a paying client opens on Client for the admin). */
  initialTab?: WorkspaceTabInput;
  /** The person came to log a contact (the script sheet's Log this call): the Log window opens on arrival. */
  openLogContact?: boolean;
  /** The person pressed CALL (Outreach, a Call link): the small number window opens over the popup on arrival —
   *  never "What happened?" (src/lib/callArrival.ts). Wins over openLogContact. */
  openNumberPopup?: boolean;
  /** Previous / Next through the list the popup was opened from (Focus Mode's stepping, moved here
   *  2026-10-01). Omitted = no stepping. ← / → step too, except while typing. */
  stepper?: LeadStepper | null;
}

export interface LeadStepper { index: number; total: number; onPrev?: () => void; onNext?: () => void }

/** True when a key press belongs to a field (typing), not to the popup. */
function typingIn(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  if (!el) return false;
  return el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) || !!el.closest('[role="listbox"],[role="menu"],[role="dialog"] [role="dialog"]');
}

function StepperBar({ s }: { s: LeadStepper }) {
  return (
    <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border/60 bg-muted/30 px-3 py-1.5 pr-12 text-xs" data-testid="lead-stepper">
      <button type="button" onClick={s.onPrev} disabled={!s.onPrev} className="inline-flex h-7 items-center gap-1 rounded-md px-2 font-medium text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40" aria-label="Previous lead"><ChevronLeft className="h-4 w-4" />Previous</button>
      <span className="tabular-nums text-muted-foreground">{s.index + 1} of {s.total}</span>
      <button type="button" onClick={s.onNext} disabled={!s.onNext} className="inline-flex h-7 items-center gap-1 rounded-md px-2 font-medium text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40" aria-label="Next lead">Next<ChevronRight className="h-4 w-4" /></button>
    </div>
  );
}

/* ⛔ ONE-PAGE PROSPECT POPUP (Paul, 2026-11-04, docs/prospect-one-page-close.md): TWO TABS — CALL (what we found, the script, the
   questions, what we offer, objections, then CLOSE at the bottom: pick the plan and send the link; the status and the ONE Next Action
   are in the header) and HISTORY. CLIENT is the admin's delivery tab and appears only once the lead has paid. Who they are (phone,
   website, area) is in the header, and what the old Details tab held sits folded at the foot of History. */
export type WorkspaceTab = 'call' | 'history' | 'client';
/** Older callers and links named the tabs Work / Scripts / Prospect (before v2), Details (before the simple popup) or Close (before the
 *  one page): they open the matching tab — Details' content now lives at the foot of History, Close at the foot of Call. */
export type WorkspaceTabInput = WorkspaceTab | 'work' | 'scripts' | 'prospect' | 'details' | 'close';
export function workspaceTabOf(t: WorkspaceTabInput | string | null | undefined): WorkspaceTab | undefined {
  if (t === 'work' || t === 'scripts' || t === 'call' || t === 'close') return 'call';
  if (t === 'prospect' || t === 'details') return 'history';
  if (t === 'history' || t === 'client') return t;
  return undefined;
}

export function LeadDetailDialog({
  open,
  onOpenChange,
  lead,
  onStatusChange,
  onNextActionChange,
  onUpdateLead,
  onNotesChange,
  onBusinessNameChange,
  onImageChange,
  fetchActivities,
  userId,
  campaignDefaultSaleType,
  customStatuses = [],
  onAddCustomStatus,
  context = 'outreach',
  initialTab,
  stepper,
  openLogContact = false,
  openNumberPopup = false,
}: LeadDetailDialogProps) {
  const { row: fullLead, error: fullLeadError } = useFullLeadRow(lead, open);
  /* ⛔ ONE GUARD for every way of leaving this lead the person did not save through — Escape, a click
     outside, the X, Previous / Next (buttons and ← / →). Nothing typed → it happens at once. */
  const drafts = useDraftGuard();
  const requestOpenChange = (o: boolean) => { if (o) onOpenChange(true); else drafts.guard(() => onOpenChange(false)); };
  const guardedStepper: LeadStepper | null | undefined = stepper && {
    ...stepper,
    onPrev: stepper.onPrev && (() => drafts.guard(stepper.onPrev!)),
    onNext: stepper.onNext && (() => drafts.guard(stepper.onNext!)),
  };
  if (!lead) return null;
  /* ⛔ NEVER THE BODY FROM A LIST ROW. The list downloads 41 columns (src/lib/outreachLeadColumns.ts);
     the body's editors seed their state ONCE, on mount, from fields the list does not carry (payment,
     project, delivery checklist, contact name…). Mounted on a list row they would open blank and
     save blanks. So it waits for the complete row. */
  if (!fullLead) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-md">
          <DialogTitle className="sr-only">{lead.business_name}</DialogTitle>
          <DialogDescription className="sr-only">Loading the full lead</DialogDescription>
          <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
            {fullLeadError
              ? `Could not load this lead (${fullLeadError}). Close and open it again.`
              : <><Loader2 className="h-4 w-4 animate-spin" /> Loading the full lead…</>}
          </div>
        </DialogContent>
      </Dialog>
    );
  }
  return (
    <Dialog open={open} onOpenChange={requestOpenChange}>
      <DialogContent className="sm:max-w-3xl h-[100dvh] max-h-[100dvh] sm:h-[88vh] sm:max-h-[88vh] overflow-hidden !flex flex-col !p-0 !gap-0 max-sm:rounded-none max-sm:border-0"
        onEscapeKeyDown={(e) => {
          if (drafts.asking) { e.preventDefault(); drafts.keepEditing(); return; }
          if (escapeBelongsToField(e.target)) e.preventDefault();
        }}
        onInteractOutside={(e) => { if (drafts.asking) e.preventDefault(); }}
        onKeyDown={(e) => {
          if (!guardedStepper || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || typingIn(e.target)) return;
          if (e.key === 'ArrowRight' && guardedStepper.onNext) { e.preventDefault(); guardedStepper.onNext(); }
          else if (e.key === 'ArrowLeft' && guardedStepper.onPrev) { e.preventDefault(); guardedStepper.onPrev(); }
        }}>
        {guardedStepper && guardedStepper.total > 1 && <StepperBar s={guardedStepper} />}
        <DraftRegistryProvider registry={drafts.registry}>
        <LeadDetailBody
          initialTab={initialTab}
          openLogContact={openLogContact}
          openNumberPopup={openNumberPopup}
          key={fullLead.id}
          lead={fullLead}
          onStatusChange={onStatusChange}
          onNextActionChange={onNextActionChange}
          onUpdateLead={onUpdateLead}
          onNotesChange={onNotesChange}
          onBusinessNameChange={onBusinessNameChange}
          onImageChange={onImageChange}
          fetchActivities={fetchActivities}
          userId={userId}
          campaignDefaultSaleType={campaignDefaultSaleType}
          customStatuses={customStatuses}
          onAddCustomStatus={onAddCustomStatus}
          context={context}
          onClose={() => onOpenChange(false)}
        />
        </DraftRegistryProvider>
        {drafts.confirm}
      </DialogContent>
    </Dialog>
  );
}

interface LeadDetailBodyProps extends Omit<LeadDetailDialogProps, 'open' | 'onOpenChange' | 'lead'> {
  lead: OutreachLead;
  onClose: () => void;
}

function LeadDetailBody({
  lead,
  onStatusChange,
  onNextActionChange,
  onUpdateLead,
  onNotesChange,
  onBusinessNameChange,
  onImageChange,
  fetchActivities,
  userId,
  campaignDefaultSaleType,
  customStatuses = [],
  onAddCustomStatus,
  context = 'outreach',
  onClose,
  initialTab,
  openLogContact = false,
  openNumberPopup = false,
}: LeadDetailBodyProps) {
  const permsForTab = useLeadPermissions();
  /* A paying client opens on Client for the admin (delivery is the work then); everyone else on Call. */
  /* The Client tab exists only once they have paid (Paul, 2026-11-03), and only for the admin. */
  const showClientTab = permsForTab.clientDelivery && isPaidLead(lead);
  const [tab, setTab] = useState<WorkspaceTab>(() => {
    const wanted = workspaceTabOf(initialTab);
    return wanted === 'client' && !showClientTab ? 'call' : wanted ?? (showClientTab ? 'client' : 'call');
  });
  const bodyRef = useRef<HTMLDivElement>(null);
  /* A website added to a lead that had none is checked at once, by the app's existing website check. */
  useCheckNewWebsite(isDemoLead(lead.id) ? '' : lead.id, lead.website);
  const [moreTools, setMoreTools] = useState(false);
  /* ⛔ THE LOG WINDOW (2026-10-06): Log (the header, the script's sticky bar, Outreach's Call) opens ONE small
     window — what happened, then only the next step that outcome needs (src/components/LeadCallFlow.tsx).
     The script sheet's Log this call arrives with it already open (openLogContact).
     ⛔ CALL IS NOT LOG (Paul, 2026-10-07): Outreach's Call arrives with the small NUMBER window over the popup
     (openNumberPopup), never with "What happened?". The number window's CALL only closes it; LOG CALL is the only
     way the Log window opens (src/lib/callArrival.ts). */
  const [windows, setWindows] = useState(() => arrivalWindows(callArrivalOf(openNumberPopup, openLogContact), !!(lead.phone ?? '').trim()));
  const logOpen = windows.logOpen;
  const setLogOpen = (o: boolean) => setWindows((w) => ({ ...w, logOpen: o }));
  const showNumber = () => setWindows((w) => ({ ...w, numberOpen: true }));
  const startCall = () => setWindows(afterStartCall);
  const [nextOpen, setNextOpen] = useState(false);
  const [logged, setLogged] = useState<LoggedResult | null>(null);
  const logThisCall = () => setWindows(afterLogCall());
  /* The browser call lives above every route (LiveCall.tsx): this popup only starts it, so nothing here can end it. */
  const { start: startBrowserCall } = useLiveCallActions();
  const goTab = (next: WorkspaceTab) => { setTab(next); if (bodyRef.current) bodyRef.current.scrollTop = 0; };
  /* Close is the foot of the Call tab. The tab has to be drawn before there is anything to scroll to. */
  const goToClose = () => {
    setTab('call');
    window.setTimeout(() => bodyRef.current?.querySelector('[data-testid="close-section"]')?.scrollIntoView({ block: 'start' }), 0);
  };
  useEffect(() => { if (initialTab === 'close') goToClose(); }, []); // eslint-disable-line react-hooks/exhaustive-deps -- once, on arrival

  const [notes, setNotes] = useState(lead.notes || '');
  const [notesDirty, setNotesDirty] = useState(false);
  const [isEditingNotes, setIsEditingNotes] = useState(false);
  const [notesSaved, setNotesSaved] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [editedName, setEditedName] = useState(lead.business_name);
  const [emailCopied, setEmailCopied] = useState(false);
  // Inline edit for the contact fields (phone/email/website/address) — mirrors the
  // name-edit UX (Pencil → input + Check/X). One field editable at a time.
  const [editingField, setEditingField] = useState<null | 'phone' | 'email' | 'website' | 'address'>(null);
  const [editValue, setEditValue] = useState('');
  /* Typed-but-unsaved text on this lead (UnsavedDraftGuard): the private note, the name, a contact field. */
  useUnsavedDraft('private-note', isEditingNotes && notesDirty);

  useUnsavedDraft('business-name', editingName && editedName.trim() !== (lead.business_name ?? '').trim());
  useUnsavedDraft('contact-field', editingField !== null && editValue.trim() !== String(lead[editingField as keyof OutreachLead] ?? '').trim());
  /* ⛔ THE SAME DIALOG FOR BOTH ROLES (2026-09-27). A salesperson gets everything that works or closes
     a lead — status (their allowed stages), the CRM panel, contact details, WhatsApp outreach, the
     call playbook, voice-note script, sign-up link — and not the admin's record editing, client
     delivery, payment or private-note sections, whose data the safe view never sends them anyway. */
  const perms = useLeadPermissions();
  // The sales state at the top — the same reading Focus Mode, Outreach and the Inbox draw.
  const salesState = useLeadSalesState(isDemoLead(lead.id) ? '' : lead.id);
  const notesRef = useRef<HTMLTextAreaElement>(null);
  /* ── PAYMENT. Lives here because the Paid Clients page (its previous and only home) is gone, and
        without an editor there would be no way to correct an amount that arrived wrong. ── */
  const [amountPaid, setAmountPaid] = useState<string>(lead.amount_paid?.toString() ?? '');
  const [paidFor, setPaidFor] = useState(lead.paid_for || '');
  const [paymentDate, setPaymentDate] = useState<Date | undefined>(
    lead.payment_date ? new Date(lead.payment_date) : undefined
  );
  const [paymentDatePopoverOpen, setPaymentDatePopoverOpen] = useState(false);
  const [showPaidPopup, setShowPaidPopup] = useState(false);
  const [activities, setActivities] = useState<OutreachActivity[]>([]);
  const [activitiesLoaded, setActivitiesLoaded] = useState(false);


  // Activity log — loaded once on open.
  useEffect(() => {
    if (!activitiesLoaded && fetchActivities && !isDemoLead(lead.id)) {
      setActivitiesLoaded(true);
      fetchActivities(lead.id).then(setActivities).catch(() => {});
    }
  }, [activitiesLoaded, fetchActivities, lead.id]);

  const cancelName = () => { putBack('name'); setEditedName(openedAs.current.name ?? lead.business_name); };
  const handleSaveName = async () => {
    if (editedName.trim()) { autoDetails.set('name', editedName.trim()); autoDetails.flush('name'); }
    else cancelName();
    setEditingName(false);
  };

  type ContactField = 'phone' | 'email' | 'website' | 'address';
  const startEditField = (field: ContactField, current: string | null) => {
    openEdit(field, current ?? '');
    setEditingField(field);
    setEditValue(current ?? '');
  };
  /* AUTOSAVE (2026-11-03): every field saves as they type. Escape and the cross throw an edit away, which now means putting back what was there when it opened.
     ⛔ A number on a queued or already-messaged lead does NOT save while typing: the next send reads it, and changing it must ask first (saveField). */
  const cancellingEdit = useRef(false);
  const openedAs = useRef<Record<string, string>>({});
  const autoDetails = useAutosaveFields({
    save: async (k, v) => {
      if (isDemoLead(lead.id)) return;
      const res: unknown = k === 'name'
        ? (onBusinessNameChange ? await onBusinessNameChange(lead.id, v.trim()) : await onUpdateLead(lead.id, { business_name: v.trim() }))
        : k === 'notes'
          ? (onNotesChange ? await onNotesChange(lead.id, v) : await onUpdateLead(lead.id, { notes: v }))
          : await onUpdateLead(lead.id, { [k]: v.trim() || null } as Partial<OutreachLead>);
      if (res === null) throw Object.assign(new Error('not_saved'), { status: 400 });
    },
    storageKey: `lead-details:${lead.id}`,
    onRestore: (left) => { if (typeof left.notes === 'string') setNotes(left.notes); },
  });
  const openEdit = (k: string, current: string) => { openedAs.current[k] = current; autoDetails.baseline(k, current); };
  const putBack = (k: string) => { const was = openedAs.current[k]; if (was !== undefined) { autoDetails.set(k, was); autoDetails.flush(k); } };
  const phoneAsksFirst = lead.status === 'queued' || !!lead.whatsapp_sent_at;
  const typeField = (field: ContactField, val: string) => { setEditValue(val); if (field !== 'phone' || !phoneAsksFirst) autoDetails.set(field, val.trim()); };
  const cancelEditField = () => { if (editingField) putBack(editingField); setEditingField(null); };
  const saveField = async (field: ContactField) => {
    // Store raw-trimmed for ALL fields (no normalisation / E.164 / URL reformat) —
    // existing leads store raw-trimmed and the send-time helpers expect that.
    const trimmed = editValue.trim() || null;
    const current = ((lead[field] as string | null) ?? null);
    if (trimmed !== current) {
      // Phone-change guard: only on a queued or already-messaged lead. The next send
      // reads phone from the lead row, and replies from a new number start a new thread.
      if (
        field === 'phone' &&
        (lead.status === 'queued' || !!lead.whatsapp_sent_at) &&
        !window.confirm(
          'Changing the number will message the new number on the next send and future replies start a new conversation thread. Continue?'
        )
      ) {
        return;
      }
      autoDetails.set(field, trimmed ?? '');
    }
    autoDetails.flush(field);
    setEditingField(null);
  };

  const handleSaveNotes = async () => {
    autoDetails.set('notes', notes);
    autoDetails.flush('notes');
    setNotesDirty(false);
    setNotesSaved(true);
    setIsEditingNotes(false);
    setTimeout(() => setNotesSaved(false), 2000);
    window.dispatchEvent(new CustomEvent('demo-checklist-track-note-saved'));
  };

  const handleCancelNotes = () => {
    putBack('notes');
    setNotes(openedAs.current.notes ?? (lead.notes || ''));
    setNotesDirty(false);
    setIsEditingNotes(false);
  };

  const copyEmail = async () => {
    if (!lead.email) return;
    try {
      await navigator.clipboard.writeText(lead.email);
      setEmailCopied(true);
      setTimeout(() => setEmailCopied(false), 1500);
    } catch { /* ignore */ }
  };


  // Mark Paid: Payment Received + leaves Track (clears is_potential_work).
  const handleMarkPaid = async () => {
    await onStatusChange(lead.id, 'payment_received' as LeadStatus);
    await onUpdateLead(lead.id, { is_potential_work: false } as Partial<OutreachLead>);
    const seenKey = 'leadfinder_seen_paid_popup';
    if (!localStorage.getItem(seenKey)) {
      localStorage.setItem(seenKey, '1');
      setShowPaidPopup(true);
    }
    onClose();
  };

  return (
    <>
      {/* ── Header: name + glanceable pills (does not scroll) ── */}
      <div className="shrink-0 border-b border-border/60 bg-card/30 px-4 pt-4 pb-3.5 sm:px-5 sm:pt-5">
        {/* flex-wrap + basis (2026-10-06): on a phone the Call / Log / WhatsApp pills wrap under the name
            instead of squeezing it to two letters. */}
        <div className="flex flex-wrap items-start justify-between gap-3 pr-9">
          <div className="flex min-w-0 flex-1 basis-[13rem] items-center gap-2.5">
          <IconTile icon={Building2} tone="blue" />
          <DialogTitle className="flex items-center gap-2 min-w-0 text-lg font-bold tracking-tight">
            {editingName ? (
              <div className="flex items-center gap-1 flex-1 min-w-0">
                <Input
                  value={editedName}
                  onChange={(e) => { setEditedName(e.target.value); if (e.target.value.trim()) autoDetails.set('name', e.target.value.trim()); }}
                  onBlur={() => { if (!cancellingEdit.current) void handleSaveName(); cancellingEdit.current = false; }}
                  className="h-8 text-base font-semibold px-2 flex-1"
                  autoFocus
                  {...{ [ESCAPE_CANCELS_EDIT]: '' }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSaveName();
                    if (e.key === 'Escape') { cancellingEdit.current = true; cancelName(); setEditingName(false); }
                  }}
                />
                <button onMouseDown={(e) => e.preventDefault()} onClick={handleSaveName} className="h-7 w-7 flex items-center justify-center text-green-500 hover:bg-green-500/10 rounded">
                  <Check className="h-4 w-4" />
                </button>
                <button onMouseDown={(e) => e.preventDefault()} onClick={() => { cancelName(); setEditingName(false); }} className="h-7 w-7 flex items-center justify-center text-muted-foreground hover:bg-muted/40 rounded">
                  <X className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <>
                <span className="line-clamp-2 break-words sm:truncate">{lead.business_name}</span>
                {!isDemoLead(lead.id) && <TouchedBeforeTag leadId={lead.id} />}
                <VideoSentTag at={lead.video_sent_at} />
                {!isDemoLead(lead.id) && <StarToggle leadId={lead.id} on={!!lead.is_potential_work} canWriteRow={perms.editLeadRecord} />}
                {perms.editLeadRecord && <button onClick={() => { openEdit('name', lead.business_name); setEditedName(lead.business_name); setEditingName(true); }} className="h-5 w-5 flex items-center justify-center text-muted-foreground/40 hover:text-foreground rounded transition-colors shrink-0" title="Edit name">
                  <Pencil className="h-3.5 w-3.5" />
                </button>}
              </>
            )}
          </DialogTitle>
          </div>
          {/* Lead → its WhatsApp conversation (the one Inbox deep link). Not shown inside the Inbox,
              where the conversation is already open beside this panel. */}
          {/* QUICK CLOSE (2026-09-29): take the £99 on the call — every context (Outreach, the WhatsApp Inbox). */}
          <div className="flex shrink-0 items-center gap-1.5">
          {/* ⛔ A TAP IS NOT A CALL: Call shows the number to dial on the rep's own phone and writes nothing. What
              happened is recorded with Log call (lead_log_contact) — that is the only record of a call.
              ⛔ NEVER A tel: LINK (Paul, 2026-10-07): on a laptop tel: belongs to WhatsApp Desktop ("Open WhatsApp?"). */}
          {lead.phone && (
            <button type="button" onClick={showNumber} className={cn('inline-flex h-9 min-w-9 shrink-0 items-center justify-center gap-1.5 rounded-full px-3 text-xs font-semibold ring-1 ring-inset transition hover:brightness-110', TONE.green.soft, TONE.green.text, TONE.green.ring)} title={`Call ${lead.phone}`} data-testid="workspace-call">
              <PhoneCall className="h-3.5 w-3.5" /><span className="hidden sm:inline">Call</span>
            </button>
          )}
          {!isDemoLead(lead.id) && (
            <button type="button" onClick={logThisCall} className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-primary px-3 text-xs font-semibold text-primary-foreground shadow-sm transition hover:brightness-110" title="Log what happened on the call" data-testid="workspace-log">
              <ClipboardCheck className="h-3.5 w-3.5" />Log call
            </button>
          )}
          {context !== 'inbox' && lead.phone && (
            <Link to={whatsAppLinkForLead(lead.id)} onClick={() => onClose?.()} className={cn('inline-flex h-9 min-w-9 shrink-0 items-center justify-center gap-1.5 rounded-full px-3 text-xs font-semibold ring-1 ring-inset transition hover:brightness-110', TONE.blue.soft, TONE.blue.text, TONE.blue.ring)} aria-label={`Open ${lead.business_name} on WhatsApp`}>
              <MessageCircle className="h-3.5 w-3.5" /><span className="hidden sm:inline">WhatsApp</span>
            </Link>
          )}
          </div>
        </div>

        <DialogDescription className="sr-only">Lead detail, pipeline status and notes for {lead.business_name}</DialogDescription>

        {/* ── WHERE THIS LEAD STANDS (declutter pass, 2026-10-01; status + next action moved up 2026-10-06) ──
            Each concept drawn ONCE (src/lib/workspaceHeader.ts): STATUS (the one coloured pill, and its menu),
            NEXT ACTION (one compact line; tap = the one editor), then the owner, the chips and the last contact.
            The less frequent tools live under Details → More tools.
            ⛔ REMOVED 2026-09-29: the Playbook pill (the delivery checklist — unused, Paul). ── */}
        {/* Who they are, in one line: phone · website · trade · town (the full card is on Details). */}
        {(() => {
          const trade = (lead.search_keyword || lead.category || '').trim();
          const town = (lead.derived_town || lead.search_location || '').trim();
          const site = lead.website && !isAggregatorUrl(lead.website) ? lead.website : null;
          if (!lead.phone && !site && !trade && !town && isDemoLead(lead.id)) return null;
          return (
            <div className="mt-1 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground" data-testid="workspace-facts">
              {lead.phone && <button type="button" onClick={showNumber} title="Show the number to dial" className="inline-flex items-center gap-1 font-medium text-foreground/85 hover:text-primary"><Phone className="h-3 w-3" />{lead.phone}</button>}
              {site ? <a href={/^https?:\/\//i.test(site) ? site : `https://${site}`} target="_blank" rel="noopener noreferrer" className="inline-flex min-w-0 max-w-[14rem] items-center gap-1 hover:text-primary"><Globe className="h-3 w-3 shrink-0" /><span className="truncate">{site.replace(/^https?:\/\//i, '').replace(/\/$/, '')}</span></a>
                : <span className="inline-flex items-center gap-1 text-muted-foreground/70" data-testid="workspace-no-website"><Globe className="h-3 w-3 shrink-0" />No website</span>}
              {(trade || town) && <span className="inline-flex min-w-0 items-center gap-1"><MapPin className="h-3 w-3 shrink-0" /><span className="truncate">{[trade, town].filter(Boolean).join(' · ')}</span></span>}
            </div>
          );
        })()}
        {/* 2026-10-22 (src/lib/phoneCountry.ts): the number's own code and the lead's country disagree (or the country is
            blank). Shown only then — one amber line; nothing is changed on the lead. */}
        {(() => {
          const mismatch = phoneCountryMismatch(lead.phone, lead.country);
          if (!mismatch) return null;
          return (
            <p className="mt-1 flex items-start gap-1.5 text-[11px] font-medium text-amber-600 dark:text-amber-400" data-testid="workspace-phone-country-mismatch">
              <AlertTriangle className="mt-px h-3 w-3 shrink-0" />{mismatch.words}
            </p>
          );
        })()}

        {/* ⛔ STATUS + NEXT ACTION AT THE TOP (2026-10-06, Paul: "do not require scrolling down to see the lead's
            current state"). STATUS is the ONE coloured status pill — the same control as the Outreach row and the
            Inbox (PipelineStatusSelect → pillStatusOf: a reached lead reads Contacted, an attempt does not), and it
            is where the status is changed (the Call tab's Status card is gone). The sales-state pill joins it only
            when it adds a fact (workspaceHeader.headerStateShown). NEXT is the one stored Next Action, compact;
            tapping it opens the ONE editor in a small window. Owner, chips and last contact follow (LeadStateStrip). */}
        {(() => {
          const shown = pipelineStatusLabel(pillStatusOf(lead.status, salesState.view));
          const statusPill = (
            <PipelineStatusSelect value={lead.status} stage={salesState.view} onValueChange={(v) => onStatusChange(lead.id, v as LeadStatus)}
              triggerProps={{ 'aria-label': 'Status', 'data-testid': 'workspace-status' }} />
          );
          const extraState = salesState.view && headerStateShown(salesState.view, shown, salesState.row)
            ? <SalesStatePill view={salesState.view} /> : null;
          const label = (t: string) => <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{t}</span>;
          if (isDemoLead(lead.id)) return <div className="mt-3 flex flex-wrap items-center gap-2">{label('Status')}{statusPill}{label('Next')}<NextActionPill lead={lead} /></div>;
          return (
            <LeadStateStrip leadId={lead.id}
              status={<span className="inline-flex flex-wrap items-center gap-1.5" data-testid="workspace-status-pill">{label('Status')}{statusPill}{extraState}<LostReasonLine leadId={lead.id} businessName={lead.business_name} /></span>}
              next={<span className="inline-flex min-w-0 max-w-full items-center gap-1.5">{label('Next')}<HeaderNextAction leadId={lead.id} onEdit={() => setNextOpen(true)} /></span>} />
          );
        })()}

        {lead.email && (
          <div className="mt-2.5 flex flex-wrap items-center gap-x-3.5 gap-y-1.5 border-t border-border/40 pt-2 text-xs" data-testid="workspace-tools">
            <span className="inline-flex min-w-0 max-w-full items-center gap-1.5">
              <Mail className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              <a href={`mailto:${lead.email}`} className="truncate text-foreground/80 hover:text-primary hover:underline">{lead.email}</a>
              <button type="button" onClick={copyEmail} className="shrink-0 text-muted-foreground/60 hover:text-foreground" title="Copy email" aria-label="Copy email">
                {emailCopied ? <Check className="h-3 w-3 text-green-500" /> : <Copy className="h-3 w-3" />}
              </button>
            </span>
          </div>
        )}
      </div>

      {/* ══ THE PROSPECT WORKSPACE (2026-09-28, Paul: "open one prospect and do the job"). ONE dialog
          for both roles and both pages (Outreach and the Inbox mount this same component), in tabs so
          the call tools are never buried under client delivery: WORK (log the call, next action, note,
          sign-up link, WhatsApp), SCRIPTS (call script / voice note), PROSPECT (who they are, the AI
          check, contact), HISTORY (everything recorded), CLIENT (admin only: delivery, payment, private
          note). Every write in here is the same server function Outreach uses. Full screen on a phone. ══ */}
      {/* ⛔ NO ONBOARDING BANNER IN THE LEAD POPUP (sales-team-today, 2026-10-06): the checklist no longer blocks
          selling, and a genuinely restricted account is told on the Sales dashboard and Find Leads. */}
      <Tabs value={tab} onValueChange={(v) => goTab(v as WorkspaceTab)} className="flex min-h-0 flex-1 flex-col">
        <TabsList className={cn('mx-3 mt-2.5 grid h-9 shrink-0 sm:mx-5', showClientTab ? 'grid-cols-3' : 'grid-cols-2')}>
          <TabsTrigger value="call" className="text-xs">Call</TabsTrigger>
          <TabsTrigger value="history" className="text-xs">History</TabsTrigger>
          {showClientTab && <TabsTrigger value="client" className="text-xs">Client</TabsTrigger>}
        </TabsList>
        <div ref={bodyRef} className="min-h-0 flex-1 overflow-y-auto thin-scrollbar px-3 py-3 sm:px-5 sm:py-4">
          {/* ── CALL (Paul, 2026-11-04): WHAT WE FOUND → SCRIPT → QUESTIONS → WHAT WE OFFER → OBJECTIONS → CLOSE, then the sticky
                Log this call (src/components/SimpleCallTab.tsx). The call button sits above it (CallPanel).
                ⛔ No CRM cards here: the status and the Next Action are in the header, the outcome is the Log window. ── */}
          <TabsContent value="call" className="mt-0 space-y-4" data-testid="workspace-call">
            {!isDemoLead(lead.id) && <CallPanel leadId={lead.id} businessName={lead.business_name} phone={lead.phone} country={lead.country} onLogCall={logThisCall} />}
            {logged && <LoggedLine logged={logged} onDismiss={() => setLogged(null)} onGoToClose={goToClose} />}
            {!isDemoLead(lead.id) && <SimpleCallTab leadId={lead.id} contactName={lead.contact_name} hasWebsite={!!lead.website && !isAggregatorUrl(lead.website)} onLogCall={logThisCall}
              closeFooter={<>
            {/* ⛔ MARK PAID BY HAND (moved 2026-10-06 from the footer of EVERY tab, Paul: "should not dominate every
                Call screen"). Admin only (clientDelivery — a salesperson never had it and still has not), unpaid
                only, the SAME handler and writes as before: payment_received through onStatusChange (the page's own
                write path and confirm), then the lead leaves Track. Seller attribution is the server's — the
                client stamp and the attribution review are untouched by where this button sits. A small
                secondary action; a little stronger at a payment stage (workspaceHeader.markPaidIsMain). */}
            {perms.clientDelivery && !isPaidLead(lead) && (
              <section className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-border/70 px-3.5 py-2.5" data-testid="mark-paid-admin">
                <span className="min-w-0 text-xs text-muted-foreground"><span className="font-semibold text-foreground/80">Admin · </span>Paid another way (bank transfer, cash)? Record it by hand.</span>
                <Button size="sm" variant="outline" onClick={handleMarkPaid} title="Record that they have paid"
                  className={cn('h-8 gap-1 text-xs', markPaidIsMain(lead.status, salesState.view) ? 'border-emerald-600/60 text-emerald-700 hover:bg-emerald-500/10 dark:text-emerald-300' : 'text-muted-foreground')}>
                  <Check className="h-3.5 w-3.5" /> Mark paid
                </Button>
              </section>
            )}
              </>} />}
          </TabsContent>

          {/* ── HISTORY (everything recorded), then — folded — what the old Details tab held: what was learned on the call,
                never a script; plus the WhatsApp and text panels that used to sit on the Call tab. ── */}
          <TabsContent value="history" className="mt-0 space-y-4" data-testid="workspace-history">
            {/* ONE timeline (2026-09-29): the CRM activity, the sign-up link events and the older
                outreach_activities rows (lead added, status changes) — no second "Activity" card. */}
            {!isDemoLead(lead.id) && <LeadHistoryPanel leadId={lead.id} older={activities} />}
            <details className="group rounded-xl border border-border/60 px-3 py-2" data-testid="more-about-lead">
              <summary className="flex cursor-pointer list-none items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-foreground/70 [&::-webkit-details-marker]:hidden">
                More about this lead<ChevronDown className="ml-auto h-3.5 w-3.5 transition-transform group-open:rotate-180" aria-hidden />
              </summary>
          <div className="mt-3 space-y-4" data-testid="workspace-details">
            {!isDemoLead(lead.id) && context !== 'inbox' && <RecentWhatsApp leadId={lead.id} />}
            {!isDemoLead(lead.id) && lead.phone && <LeadSmsSection leadId={lead.id} />}
            <ProspectFacts lead={lead} />
            {!isDemoLead(lead.id) && <ProspectProfilePanel leadId={lead.id} />}
            {!isDemoLead(lead.id) && <LeadWorkPanel leadId={lead.id} onRemoved={onClose} />}
            {!isDemoLead(lead.id) && <WhatsAppLeadControls lead={lead} onUpdate={onUpdateLead} />}
            {!isDemoLead(lead.id) && <SocialProfilesPanel lead={lead} />}
            {!isDemoLead(lead.id) && (
              <section className={CARD} data-testid="details-tools">
                <button type="button" onClick={() => setMoreTools((v) => !v)} aria-expanded={moreTools} data-testid="more-tools-toggle"
                  className="flex w-full items-center gap-1.5 text-left text-[11px] font-semibold uppercase tracking-wider text-foreground/70">
                  <Wrench className="h-3.5 w-3.5" />More tools<ChevronDown className={cn('ml-auto h-3.5 w-3.5 transition-transform', moreTools && 'rotate-180')} />
                </button>
                {moreTools && (
                  <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs" data-testid="more-tools">
                    {!lead.email && perms.enrichLeads && <FindEmailButton leadId={lead.id} website={lead.website} />}
                    <SocialLinks lead={lead} withFind />
                    {perms.crawlOwnLead && <LeadDetailCrawlButton lead={lead} />}
                    {/* Room to improve the website (siteScore.ts): number, band and, on Full breakdown, every point lost with its page and quote. Team only. */}
                    <LeadSiteScore leadId={lead.id} website={lead.website} />
                    {perms.clientDelivery && <WelcomePackButton leadId={lead.id} businessName={lead.business_name} />}
                    {perms.clientDelivery && <LeadSiteCheckButton lead={lead} />}
                    {/* PREFERRED CHANNEL BY HAND (2026-10-07, Paul): admin picks any; a selling salesperson picks Call or WhatsApp (lead_set_contact_method). */}
                    {perms.setContactMethod && (
                      <Select value={lead.contact_method || ''} onValueChange={(v) => onUpdateLead(lead.id, { contact_method: v } as Partial<OutreachLead>)}>
                        <SelectTrigger className="h-7 w-auto gap-1 border-border/60 px-2 text-xs" aria-label="Preferred channel">
                          <span className="text-muted-foreground">Preferred channel:</span>
                          <span className="font-medium">{CONTACT_METHOD_OPTIONS.find((o) => o.value === lead.contact_method)?.label ?? 'not set'}</span>
                        </SelectTrigger>
                        <SelectContent className="pointer-events-auto">
                          {(perms.editLeadRecord ? CONTACT_METHOD_OPTIONS : REP_CONTACT_METHOD_OPTIONS).map((opt) => (<SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>))}
                        </SelectContent>
                      </Select>
                    )}
                  </div>
                )}
              </section>
            )}
            {(() => {
              /* Social profiles live in ONE place, SocialProfilesPanel above (2026-09-30) — never a second
                 list of the same links here. This card is the admin's editable contact fields only. */
              // Editable contact fields — rendered even when empty so a missing value
              // can be added. `hrefFor` keeps the mailto/open affordance in view mode (the phone is plain text: never a dialler link).
              const editableFields = [
                { field: 'email' as const, Icon: Mail, label: 'Email', value: lead.email, color: 'text-violet-400', external: false, hrefFor: (v: string) => `mailto:${v}` },
                { field: 'website' as const, Icon: Globe, label: 'Website', value: lead.website, color: 'text-emerald-500', external: true, hrefFor: (v: string) => v },
                { field: 'phone' as const, Icon: Phone, label: 'Phone', value: lead.phone, color: 'text-sky-400', external: false, hrefFor: null /* plain text, never tel: (2026-10-07) — Call shows the number window */ },
                { field: 'address' as const, Icon: MapPin, label: 'Address', value: lead.address, color: 'text-amber-500', external: false, hrefFor: null },
              ];
              /* A salesperson cannot edit these, and the facts card above already shows them. */
              if (!perms.editLeadRecord) return null;
              return (
                <section className={CARD}>
                  <SectionLabel icon={Share2} color="text-blue-400">Contact details</SectionLabel>
                  <ul className="space-y-1.5">
                    {(perms.editLeadRecord ? editableFields : []).map(({ field, Icon, label, value, color, external, hrefFor }) => {
                      const isEditing = editingField === field;
                      return (
                        <li key={field} className={cn('flex items-center gap-2 text-xs', isEditing && 'flex-wrap')}>
                          <Icon className={cn('h-3.5 w-3.5 shrink-0', color)} />
                          <span className="w-16 shrink-0 text-muted-foreground/70">{label}</span>
                          {isEditing ? (
                            <>
                              <Input
                                value={editValue}
                                onChange={(e) => typeField(field, e.target.value)}
                                onBlur={() => { if (!cancellingEdit.current) void saveField(field); cancellingEdit.current = false; }}
                                autoFocus
                                className="h-7 flex-1 min-w-0 px-2 text-xs"
                                {...{ [ESCAPE_CANCELS_EDIT]: '' }}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') saveField(field);
                                  if (e.key === 'Escape') { cancellingEdit.current = true; cancelEditField(); }
                                }}
                              />
                              <button onMouseDown={(e) => e.preventDefault()} onClick={() => saveField(field)} className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-green-500 hover:bg-green-500/10" title="Save">
                                <Check className="h-3.5 w-3.5" />
                              </button>
                              <AutosaveIndicator status={autoDetails.status} className="order-last basis-full pl-[5.5rem]" />
                              <button onMouseDown={(e) => e.preventDefault()} onClick={cancelEditField} className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-muted/40" title="Cancel">
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </>
                          ) : (
                            <>
                              {value ? (
                                hrefFor ? (
                                  <a
                                    href={hrefFor(value)}
                                    {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                                    className="min-w-0 flex-1 truncate text-foreground/80 hover:text-primary hover:underline"
                                    title={value}
                                  >
                                    {external ? value.replace(/^https?:\/\//, '').replace(/\/$/, '') : value}
                                  </a>
                                ) : (
                                  <span className="min-w-0 flex-1 truncate text-foreground/80" title={value}>{value}</span>
                                )
                              ) : (
                                <span className="min-w-0 flex-1 truncate italic text-muted-foreground/40">Not set</span>
                              )}
                              {perms.editLeadRecord && <button
                                onClick={() => startEditField(field, value)}
                                className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-muted-foreground/40 transition-colors hover:text-foreground"
                                title={`Edit ${label.toLowerCase()}`}
                              >
                                <Pencil className="h-3 w-3" />
                              </button>}
                            </>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </section>
              );
            })()}
          </div>
            </details>
          </TabsContent>

          {showClientTab && (
          <TabsContent value="client" className="mt-0 space-y-4" data-testid="workspace-client">
        {perms.clientDelivery && !isDemoLead(lead.id) && (
          <LeadDeliveryCockpit lead={lead} onUpdateLead={onUpdateLead} context={context} onClose={onClose} />
        )}
            {perms.clientDelivery && !isDemoLead(lead.id) && (
              <LeadQuestionnaireSection lead={lead} onUpdateLead={onUpdateLead} />
            )}
            {perms.clientDelivery && (
            <section className={CARD}>
              <SectionLabel icon={PoundSterling} color="text-emerald-500">Payment</SectionLabel>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="text-[11px] font-medium text-muted-foreground block mb-1">Amount paid (£)</label>
                  <Input
                    type="number" min="0" step="0.01"
                    value={amountPaid}
                    onChange={(e) => setAmountPaid(e.target.value)}
                    onBlur={async () => {
                      const val = parseAmountPaid(amountPaid);
                      if (val !== (lead.amount_paid ?? null)) {
                        await onUpdateLead(lead.id, { amount_paid: val } as Partial<OutreachLead>);
                      }
                    }}
                    className="h-8 text-xs border-border/50"
                    placeholder="Not paid"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-medium text-muted-foreground block mb-1">Payment date</label>
                  <Popover open={paymentDatePopoverOpen} onOpenChange={setPaymentDatePopoverOpen}>
                    <PopoverTrigger asChild>
                      <Button variant="outline" className="h-8 w-full justify-start px-2 text-xs font-normal border-border/50">
                        <CalendarIconLucide className="mr-1.5 h-3 w-3 shrink-0" />
                        {paymentDate ? format(paymentDate, 'd MMM yyyy') : <span className="text-muted-foreground/50">Pick a date</span>}
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0" align="start">
                      <Calendar
                        mode="single"
                        selected={paymentDate}
                        onSelect={async (d) => {
                          setPaymentDate(d);
                          setPaymentDatePopoverOpen(false);
                          await onUpdateLead(lead.id, { payment_date: d ? format(d, 'yyyy-MM-dd') : null } as Partial<OutreachLead>);
                        }}
                        initialFocus
                        className="p-3 pointer-events-auto"
                      />
                    </PopoverContent>
                  </Popover>
                </div>
              </div>
              <div className="mt-2.5">
                <label className="text-[11px] font-medium text-muted-foreground block mb-1">Paid for</label>
                <Input
                  value={paidFor}
                  onChange={(e) => setPaidFor(e.target.value)}
                  onBlur={async () => {
                    const val = paidFor.trim() || null;
                    if (val !== (lead.paid_for ?? null)) {
                      await onUpdateLead(lead.id, { paid_for: val } as Partial<OutreachLead>);
                    }
                  }}
                  className="h-8 text-xs border-border/50"
                  placeholder="e.g. Findable setup"
                />
              </div>
            </section>
            )}

            {perms.privateNote && (
            <section className={CARD}>
              <SectionLabel icon={StickyNote} color="text-amber-400">Notes</SectionLabel>
              {/* Private note */}
              <div>
                <div className="text-[11px] font-medium text-muted-foreground mb-1 flex items-center gap-1">
                  Private <span className="text-muted-foreground/40 font-normal">· only you</span>
                </div>
                {isEditingNotes ? (
                  <div className="space-y-1.5">
                    <Textarea
                      ref={notesRef}
                      value={notes}
                      onChange={(e) => { setNotes(e.target.value); setNotesDirty(true); autoDetails.set('notes', e.target.value); }}
                      onBlur={() => { if (notesDirty) void handleSaveNotes(); }}
                      rows={2}
                      className="resize-none text-xs border-border/50 min-h-[52px]"
                      placeholder="Add a private note..."
                      autoFocus
                    />
                    <div className="flex items-center justify-end gap-1.5">
                      <AutosaveIndicator status={autoDetails.status} className="mr-auto" />
                      <Button size="sm" variant="ghost" className="h-6 text-[11px] text-muted-foreground" onMouseDown={(e) => e.preventDefault()} onClick={handleCancelNotes}>Cancel</Button>
                      <Button size="sm" className="h-6 text-[11px] gap-1" onMouseDown={(e) => e.preventDefault()} onClick={handleSaveNotes}><Save className="h-2.5 w-2.5" /> Save</Button>
                    </div>
                  </div>
                ) : (
                  <div
                    className="flex items-start gap-2 cursor-pointer rounded-md p-2 border border-border/40 bg-background/40 hover:bg-muted/30 transition-colors min-h-[36px]"
                    onClick={() => { openEdit('notes', notes); setIsEditingNotes(true); }}
                  >
                    <div className="flex-1 min-w-0">
                      {notes ? (
                        <p className="text-xs text-foreground/70 leading-relaxed whitespace-pre-wrap">{notes}</p>
                      ) : (
                        <span className="text-xs text-muted-foreground/30 italic">Click to add a private note...</span>
                      )}
                    </div>
                    {notesSaved && (
                      <span className="text-[10px] text-green-500 shrink-0 flex items-center gap-0.5"><Check className="h-2.5 w-2.5" /> Saved</span>
                    )}
                  </div>
                )}
              </div>
              {/* REMOVED 2026-08-18: Team notes — confirmed waste. Private note stays. */}
            </section>
            )}

          </TabsContent>
          )}
        </div>
      </Tabs>
      {/* The Log window and the Next Action window: mounted once for the whole popup (not inside a tab), so the
          header's Log / Next work from every tab and a typed note survives a tab switch. */}
      {!isDemoLead(lead.id) && (
        <LeadCallFlow leadId={lead.id} businessName={lead.business_name}
          logOpen={logOpen} onLogOpenChange={setLogOpen} nextOpen={nextOpen} onNextOpenChange={setNextOpen}
          onSendOnboarding={goToClose} onLogged={setLogged} />
      )}
      {/* The number window (2026-10-07): over the popup, which stays open underneath. CALL closes only it. */}
      <CallNumberPopup open={windows.numberOpen} onOpenChange={(o) => setWindows((w) => ({ ...w, numberOpen: o }))}
        businessName={lead.business_name} phone={lead.phone} country={lead.country} onStartCall={startCall}
        onBrowserCall={() => { startCall(); setTab('call'); void startBrowserCall(lead.id, lead.business_name); }} />
      {/* ⛔ NO FOOTER (2026-10-06): Mark paid moved to the Close section (admin only, the same handler). */}

      {/* Payment Received popup */}
      <Dialog open={showPaidPopup} onOpenChange={setShowPaidPopup}>
        <DialogContent className="sm:max-w-sm">
          <DialogHero icon={Check} tone="green" title="Marked as Paid" />
          {/* ⚠️ THIS USED TO SEND THE OPERATOR TO A PAGE THAT NO LONGER EXISTS. Paying customers
              stay in Outreach and the Inbox now; the amount is recorded in the Payment section of
              this dialog, and Outreach's "Paid (money in)" filter is how you find them again.
              ⛔ AND THE STATUS ALONE DOES NOT MAKE THEM PAID — `amount_paid > 0` does. Saying so
              here is the difference between the operator recording the money and assuming the
              status did it for them. */}
          <p className="text-sm text-muted-foreground leading-relaxed">
            They stay in <strong>Outreach</strong> and the <strong>Inbox</strong> — nothing moves.
            Enter what they paid in the <strong>Payment</strong> section of this dialog: the
            <strong> Paid (money in)</strong> filter on Outreach matches the amount, not the status,
            so a customer with no amount recorded will not show up there.
          </p>
          <DialogFooter>
            <Button variant="ghost" size="sm" onClick={() => setShowPaidPopup(false)}>
              Got it
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/* THE STAR — the one interest mark, now also in the workspace header (2026-10-01; the Inbox header has the
   same toggle). lead_mark_interested for both roles: History records Starred / Unstarred. Shown on only after
   the server said yes. */
function StarToggle({ leadId, on, canWriteRow }: { leadId: string; on: boolean; canWriteRow: boolean }) {
  const { toast } = useToast();
  const [state, setState] = useState(on);
  const [busy, setBusy] = useState(false);
  useEffect(() => setState(on), [on]);
  return (
    <button type="button" disabled={busy} aria-pressed={state} data-testid="workspace-star"
      aria-label={state ? 'Remove the interested star' : 'Mark as interested'} title={state ? 'Interested — click to remove the star' : 'Mark as interested (star)'}
      onClick={async () => {
        setBusy(true);
        try {
          const r = await markLeadInterested(leadId, canWriteRow, !state);
          if (!r.ok) { toast({ title: state ? 'Could not remove the star' : 'Could not mark interested', description: r.error, variant: 'destructive' }); return; }
          setState(!state);
          notifyLeadChanged(leadId, 'workspace-star', { is_potential_work: !state });
        } finally { setBusy(false); }
      }}
      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md hover:bg-muted disabled:opacity-50">
      <Star className={state ? 'h-4 w-4 fill-amber-400 text-amber-500' : 'h-4 w-4 text-muted-foreground/60'} />
    </button>
  );
}
