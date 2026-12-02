// LOAD A PERSON'S EARNINGS (Sales Experience, 2026-09-28). The one server path from the payment ledger
// to commission: fn sales-earnings (the Earnings page, payouts) and fn sales-performance (the dashboard's
// milestone and commission target) both call it, so the two can never disagree.
// ⛔ Service role, and SCOPED HERE: personId null = everyone (the caller must be the admin — the callers
// decide that before calling); a person = the clients THEY sold (ledger snapshot, else the lead's stamp).
// 🔴 WHO EARNS (2026-10-02): a salesperson, OR a former one — a team member whose engagement ENDED
// (team_members.status 'disabled'; disabling removes the sales role). Keying this on the sales role alone
// would zero every penny an ended salesperson had already earned. WHEN they were engaged comes from the
// append-only, server-timed engagement log (team_engagement_events; engagementTimelines below), and each
// payment is judged at its own time (src/lib/commission.ts engagedAt) — a re-enable never reaches back.
// A first payment after an end still earns when the seller closed the sale while engaged: a payment link
// they generated (quick_close_events link_generated / link_reused). The admin never earns.
import {
  commissionForecast, commissionLines, commissionOn, earningsTotals, engagementEndedNow, isSaleClosingEvent, COMMISSION_RECURRING_RATE, ENGAGEMENT_END_UNKNOWN,
  type CommissionForecast, type EngagementEvent, type SaleClosing, type CommissionLine, type ClientEarnings, type EarningsTotals, type LedgerRow, type PayoutRow, type ProjectionInput,
} from "../../../src/lib/commission.ts";
import { FINDABLE_MONTHLY_GBP, SERVICE_ROUTE_NAME, isServiceRoute, serviceRouteForTotal } from "../../../src/lib/findableOffer.ts";
import { approvalDay } from "../../../src/lib/clientTimeline.ts";
import { upcomingChargeAt } from "../../../src/lib/clientContract.ts";
import { PAYMENT_PLAN_SPEC, isPaymentPlan } from "../../../src/lib/paymentPlans.ts";
import { buildOwed, type LinePaymentRow, type OwedView } from "../../../src/lib/commissionOwed.ts";
import { monthlyDiffers } from "../../../src/lib/salePlan.ts";

// deno-lint-ignore no-explicit-any
type Service = any;

export interface Engagement { status: "active" | "ended"; endedAt: string | null }

export interface Earnings {
  lines: CommissionLine[];
  clients: (ClientEarnings & { remainingPotential: number; subscriptionStatus: string | null; package: string | null })[];
  totals: EarningsTotals;
  /** Whether this person earns commission at all (a salesperson, current or former). False for the admin's own sales. */
  commissionable: boolean;
  bySeller: { sellerId: string; earned: number; due: number; offset: number; paidOut: number }[];
  /** The next six London months (2026-10-02): earned so far + expected from clients already sold. */
  forecast: CommissionForecast;
  /** The viewed person's engagement (null for "everyone"): ended = no new trailing commission from endedAt. */
  engagement: Engagement | null;
  /** What Paul has marked as paid, line by line (scoped like lines). */
  linePayments: LinePaymentRow[];
  /** The older month-by-month payouts (scoped like lines). */
  monthlyPayouts: { user_id: string; amount_gbp: number }[];
  /** Per sale: Stripe's plan and any mismatch (scoped like lines). */
  sales: { leadId: string; plan: string | null; flag: string | null; business: string }[];
}

const LIVE_SUBSCRIPTION = new Set(["active", "trialing", "past_due"]);
/** The forecast expects a payment only from a subscription in good standing: past due is a payment that
 *  has already failed, so it expects nothing until Stripe collects it (and the ledger then shows it). */
const FORECAST_LIVE = new Set(["active", "trialing"]);
const round2 = (n: number) => Math.round(n * 100) / 100;

export type TeamRow = { user_id: string; status: string | null; disabled_at: string | null; is_book_owner: boolean | null };

export type EngagementRow = { user_id: string; kind: string; at: string };

/** Each member's engagement history, oldest first, from the log. ⛔ A member who is DISABLED now but whose
 *  history does not end in an 'ended' (a disable from before the log, or a failed log write) gets one at
 *  disabled_at — or ENGAGEMENT_END_UNKNOWN (not engaged at any time) — never "still engaged". The book owner
 *  has no history (and never earns). */
export function engagementTimelines(team: TeamRow[], log: EngagementRow[]): Map<string, EngagementEvent[]> {
  const out = new Map<string, EngagementEvent[]>();
  for (const r of [...log].sort((a, b) => a.at.localeCompare(b.at))) {
    if (r.kind !== "ended" && r.kind !== "resumed") continue;
    const a = out.get(r.user_id) ?? []; a.push({ kind: r.kind, at: r.at }); out.set(r.user_id, a);
  }
  for (const t of team) {
    if (t.is_book_owner) { out.delete(t.user_id); continue; }
    if (t.status !== "disabled") continue;
    const a = out.get(t.user_id) ?? [];
    if (!a.length || a[a.length - 1].kind !== "ended") {
      const last = a.length ? a[a.length - 1].at : null;
      const at = t.disabled_at && (!last || t.disabled_at > last) ? t.disabled_at : (last ?? ENGAGEMENT_END_UNKNOWN);
      a.push({ kind: "ended", at });
    }
    out.set(t.user_id, a);
  }
  return out;
}

/** Every sale-attribution review (lead → status, resolved_at), for commission.ts's `attributionOf`. Optionally
 *  for one lead. ⛔ Throws on any read error except a missing view (42P01: the migration is not applied, so no
 *  review can exist). Shared by loadEarnings and the payment-ledger money notice. */
export async function loadAttributionHolds(service: Service, leadId?: string): Promise<Map<string, { status: string; resolvedAt: string | null }>> {
  const out = new Map<string, { status: string; resolvedAt: string | null }>();
  let q = service.from("sale_attribution_holds").select("lead_id, review_status, resolved_at");
  if (leadId) q = q.eq("lead_id", leadId);
  const { data, error } = await q.limit(10000);
  if (error) {
    const code = (error as { code?: string }).code;
    if (code === "42P01" || code === "PGRST205") return out;
    throw new Error(`attribution holds unreadable: ${error.message}`);
  }
  for (const r of (data ?? []) as { lead_id: string; review_status: string; resolved_at: string | null }[]) out.set(r.lead_id, { status: r.review_status, resolvedAt: r.resolved_at });
  return out;
}

/** "ended" while the newest event is an end (endedAt = its time), else "active". */
export function engagementOf(events: EngagementEvent[] | undefined): Engagement {
  return engagementEndedNow(events) ? { status: "ended", endedAt: events![events!.length - 1].at } : { status: "active", endedAt: null };
}

export async function loadEarnings(service: Service, personId: string | null, todayIso: string): Promise<Earnings> {
  const [ledgerRes, rolesRes, payoutsRes, teamRes, logRes, linePayRes] = await Promise.all([
    service.from("payment_ledger").select("id, lead_id, kind, status, amount_gbp, occurred_at, stripe_object_id, stripe_payment_intent_id, stripe_charge_id, stripe_invoice_id, sold_by_user_id, commission_rule, commission_month_start, commission_month_seq, commission_rate, payout_rule, sale_plan, sale_plan_flag, commission_payable_on, commission_claim_at").order("occurred_at").limit(10000),
    service.from("user_roles").select("user_id, role"),
    service.from("commission_payouts").select("user_id, period_month, amount_gbp, paid_at"),
    service.from("team_members").select("user_id, status, disabled_at, is_book_owner"),
    service.from("team_engagement_events").select("user_id, kind, at").order("at").limit(10000),
    service.from("commission_line_payments").select("id, batch_id, line_key, part, user_id, lead_id, amount_gbp, business_name, plan, label, rate, client_amount_gbp, collected_at, payable_on, paid_at, paid_by").is("undone_at", null).order("paid_at").limit(10000),
  ]);
  /* ⛔ Fails closed like every read here: an unreadable payment record must never show a paid line as owed. Only a MISSING table
     (the migration not applied yet, so nothing has been marked) reads as none. */
  const linePayMissing = !!linePayRes.error && ["42P01", "PGRST205"].includes(String((linePayRes.error as { code?: string }).code));
  for (const r of [ledgerRes, rolesRes, payoutsRes, teamRes, logRes, ...(linePayMissing ? [] : [linePayRes])]) if (r.error) throw new Error(r.error.message);
  const linePaymentsAll = ((linePayMissing ? [] : linePayRes.data ?? []) as LinePaymentRow[]).map((p) => ({ ...p, amount_gbp: Number(p.amount_gbp) }));
  const paidByLine = new Map<string, number>();
  for (const p of linePaymentsAll) paidByLine.set(p.line_key, Math.round(((paidByLine.get(p.line_key) ?? 0) + p.amount_gbp) * 100) / 100);
  const ledger = ((ledgerRes.data ?? []) as LedgerRow[]).map((r) => ({ ...r, amount_gbp: Number(r.amount_gbp) }));
  const roles = (rolesRes.data ?? []) as { user_id: string; role: string }[];
  const admins = new Set(roles.filter((r) => r.role === "admin").map((r) => r.user_id));
  const team = (teamRes.data ?? []) as TeamRow[];
  const timelines = engagementTimelines(team, (logRes.data ?? []) as EngagementRow[]);
  for (const a of admins) timelines.delete(a);
  /* A salesperson now, or a member whose engagement is ended (Disable removed the role; what they earned
     stays theirs). */
  const disabledNow = team.filter((t) => t.status === "disabled" && !t.is_book_owner).map((t) => t.user_id);
  const sales = new Set([...roles.filter((r) => r.role === "sales").map((r) => r.user_id), ...disabledNow]);
  for (const a of admins) sales.delete(a);
  const leadIds = [...new Set(ledger.map((r) => r.lead_id).filter((x): x is string => !!x))];
  type LeadBits = { business_name: string | null; sold_by_user_id: string | null; subscription_status: string | null; contract_total_payments: number | null; payment_plan?: string | null; subscription_renews_at: string | null; payment_date?: string | null; service_terminated_at: string | null; status: string | null; remeasure_results_sent_at: string | null };
  const leads = new Map<string, LeadBits>();
  for (let i = 0; i < leadIds.length; i += 150) {
    const { data, error } = await service.from("outreach_leads").select("id, business_name, sold_by_user_id, subscription_status, contract_total_payments, payment_plan, subscription_renews_at, payment_date, service_terminated_at, status, remeasure_results_sent_at").in("id", leadIds.slice(i, i + 150));
    if (error) throw new Error(error.message);
    for (const l of (data ?? []) as (LeadBits & { id: string })[]) leads.set(l.id, l);
  }
  /* The proof a sale was closed: the payment links generated for each lead (server-written, server-timed). */
  const closings = new Map<string, SaleClosing[]>();
  for (let i = 0; i < leadIds.length; i += 150) {
    /* 'link_shared' joins them for a FULL SETUP send only (commission.isSaleClosingEvent) — the seller's own timed act. */
    const { data, error } = await service.from("quick_close_events").select("lead_id, actor_user_id, created_at, kind, data")
      .in("kind", ["link_generated", "link_reused", "link_shared"]).in("lead_id", leadIds.slice(i, i + 150)).limit(10000);
    if (error) throw new Error(error.message);
    for (const e of ((data ?? []) as { lead_id: string; actor_user_id: string | null; created_at: string; kind: string; data: { variant?: unknown } | null }[]).filter((x) => isSaleClosingEvent(x))) {
      const a = closings.get(e.lead_id) ?? []; a.push({ actorUserId: e.actor_user_id, at: e.created_at }); closings.set(e.lead_id, a);
    }
  }
  /* 🔴 v3 COMMERCIAL TERMS (2026-10-05): which clients are on them, and each one's Approval Date — the day
     its initial commission stops being Pending (commission.ts). Derived from the stored facts by the SAME
     function the client timeline uses (clientTimeline.approvalDay), never stored.
     ⚠️ Only a MISSING table (the migration not applied yet) reads as "no v3 clients" — v3 sales cannot
     exist without it. Any other read error throws, as every read here does. */
  const termsOf = new Map<string, { terms: string | null; approvalDay: string | null }>();
  for (let i = 0; i < leadIds.length; i += 150) {
    const { data, error } = await service.from("client_service_terms")
      .select("lead_id, commercial_terms, service_route, initial_paid_at, access_date, guarantee_ceased_at").in("lead_id", leadIds.slice(i, i + 150));
    if (error) { if ((error as { code?: string }).code === "42P01") break; throw new Error(error.message); }
    for (const r of (data ?? []) as { lead_id: string; commercial_terms: string; service_route: string | null; initial_paid_at: string | null; access_date: string | null; guarantee_ceased_at: string | null }[]) {
      const l = leads.get(r.lead_id);
      termsOf.set(r.lead_id, {
        terms: r.commercial_terms,
        approvalDay: approvalDay({
          terms: r.commercial_terms, route: isServiceRoute(r.service_route) ? r.service_route : serviceRouteForTotal(l?.contract_total_payments ?? null, l?.payment_plan),
          initialPaidAt: r.initial_paid_at, accessDate: r.access_date, resultsSentAt: l?.remeasure_results_sent_at ?? null, guaranteeCeasedAt: r.guarantee_ceased_at,
        }),
      });
    }
  }
  const sellerOfLead = new Map([...leads].map(([id, l]) => [id, l.sold_by_user_id]));
  /* v3 (Paul, 2026-10-05): WHEN each sale was excluded / disqualified — the lead itself, or its seller as
     a test account (metric_exclusions, created_at). commission.ts applies it to v3 sales only and only
     before their Approval Date; pre-v3 sales keep the database's stamp. */
  const exclusionsOf = new Map<string, string>();
  {
    const { data: exRows, error: exErr } = await service.from("metric_exclusions").select("kind, value, created_at").in("kind", ["lead", "user"]).limit(10000);
    if (exErr) throw new Error(exErr.message);
    const byUser = new Map<string, string>();
    for (const e of (exRows ?? []) as { kind: string; value: string; created_at: string }[]) {
      if (e.kind === "lead") { const cur = exclusionsOf.get(e.value); if (!cur || e.created_at < cur) exclusionsOf.set(e.value, e.created_at); }
      else { const cur = byUser.get(e.value); if (!cur || e.created_at < cur) byUser.set(e.value, e.created_at); }
    }
    for (const r of ledger) {
      if (r.kind !== "initial" || !r.lead_id) continue;
      const seller = r.sold_by_user_id ?? sellerOfLead.get(r.lead_id) ?? null;
      const at = seller ? byUser.get(seller) : undefined;
      if (at) { const cur = exclusionsOf.get(r.lead_id); if (!cur || at < cur) exclusionsOf.set(r.lead_id, at); }
    }
  }
  /* ⛔ THE SALE-ATTRIBUTION HOLD (F + H integration, 2026-10-05): every lead with an attribution review and its
     state (view sale_attribution_holds, service role). commission.ts pays nothing on a held sale and lets a
     confirmed one join the ladder only from its confirmation. Fails CLOSED: any read error throws (no earnings
     page rather than a held sale shown as earned); only a MISSING view (the migration not applied — no review
     can exist without it) reads as "no reviews". */
  const attributionOf = await loadAttributionHolds(service);
  const all = commissionLines({
    ledger, payouts: ((payoutsRes.data ?? []) as PayoutRow[]).map((p) => ({ ...p, amount_gbp: Number(p.amount_gbp) })),
    isCommissionable: (u) => !!u && sales.has(u),
    sellerOfLead, businessName: new Map([...leads].map(([id, l]) => [id, l.business_name ?? "Client"])),
    contractTotalOf: new Map([...leads].map(([id, l]) => [id, l.contract_total_payments ?? null])),
    engagement: timelines, closings,
    /* pre-sales fix 03: the CLIENT's end — no commission on money taken after it, nothing projected. */
    clientStateOf: new Map([...leads].map(([id, l]) => [id, { endedAt: l.service_terminated_at ?? null, refunded: l.status === "refunded" }])),
    paidByLine, termsOf, exclusionsOf, attributionOf, nowIso: todayIso.length > 10 ? todayIso : new Date().toISOString(),
  });
  const mine = (seller: string | null) => personId === null || seller === personId;
  const lines = all.lines.filter((l) => mine(l.sellerId));
  const monthlyPayouts = ((payoutsRes.data ?? []) as PayoutRow[]).map((p) => ({ ...p, amount_gbp: Number(p.amount_gbp) })).filter((p) => personId === null || p.user_id === personId);
  const linePayments = linePaymentsAll.filter((p) => personId === null || p.user_id === personId);
  /* Paid so far counts both ways of recording it. */
  const payouts: PayoutRow[] = [...monthlyPayouts, ...linePayments.map((p) => ({ user_id: p.user_id, period_month: p.paid_at.slice(0, 7) + "-01", amount_gbp: p.amount_gbp, paid_at: p.paid_at }))];
  const lastRecurring = new Map<string, number>();
  for (const r of ledger) if (r.lead_id && r.kind === "recurring" && r.status === "succeeded") lastRecurring.set(r.lead_id, r.amount_gbp);
  const clients = all.clients.filter((c) => mine(c.sellerId)).map((c) => {
    const status = leads.get(c.leadId)?.subscription_status ?? null;
    /* What this client's plan actually charges (£49.99 on the 12-month plan), never a flat £99. */
    const salePlan = ledger.find((r) => r.lead_id === c.leadId && r.kind === "initial")?.sale_plan ?? leads.get(c.leadId)?.payment_plan ?? null;
    const planMonthly = isPaymentPlan(salePlan) && PAYMENT_PLAN_SPEC[salePlan].monthlyGbp > 0 ? PAYMENT_PLAN_SPEC[salePlan].monthlyGbp : FINDABLE_MONTHLY_GBP;
    const monthly = lastRecurring.get(c.leadId) ?? planMonthly;
    const active = !!status && LIVE_SUBSCRIPTION.has(status);
    const route = serviceRouteForTotal(leads.get(c.leadId)?.contract_total_payments ?? null, leads.get(c.leadId)?.payment_plan);
    return { ...c, subscriptionStatus: status, package: route ? SERVICE_ROUTE_NAME[route] : null, remainingPotential: active ? round2(c.commissionablePaymentsLeft * (c.fixedPerPayment ?? commissionOn(monthly, COMMISSION_RECURRING_RATE))) : 0, _proj: { leadId: c.leadId, paymentsLeft: c.commissionablePaymentsLeft, monthlyGbp: monthly, active, fixedPerPayment: c.fixedPerPayment } as ProjectionInput };
  });
  const totals = earningsTotals(lines, payouts, clients.map((c) => c._proj), todayIso);
  const sellers = [...new Set(lines.map((l) => l.sellerId).filter((s): s is string => !!s && sales.has(s)))];
  const bySeller = sellers.map((s) => {
    const t = earningsTotals(lines.filter((l) => l.sellerId === s), payouts.filter((p) => p.user_id === s), [], todayIso);
    return { sellerId: s, earned: t.earned, due: t.due, offset: t.offset, paidOut: t.paidOut };
  });
  /* Expected only from a salesperson's own commissionable clients — commissionablePaymentsLeft is 0 for
     anything else (the admin's own sales, an ended seller's clients), so those forecast nothing. */
  const forecast = commissionForecast(lines, clients.map((c) => {
    const l = leads.get(c.leadId);
    return {
      leadId: c.leadId, business: l?.business_name ?? "Client", nextPaymentAt: upcomingChargeAt(l?.subscription_renews_at, l?.payment_date),
      paymentsLeft: c.commissionablePaymentsLeft, monthlyGbp: c._proj.monthlyGbp, fixedPerPayment: c.fixedPerPayment, live: !!l?.subscription_status && FORECAST_LIVE.has(l.subscription_status),
    };
  }), todayIso);
  const recurringOf = new Map<string, number[]>();
  for (const r of ledger) if (r.lead_id && r.kind === "recurring" && r.status === "succeeded" && r.amount_gbp > 0) (recurringOf.get(r.lead_id) ?? recurringOf.set(r.lead_id, []).get(r.lead_id)!).push(r.amount_gbp);
  const saleFacts = ledger.filter((r) => r.lead_id && r.kind === "initial" && mine(r.sold_by_user_id ?? sellerOfLead.get(r.lead_id) ?? null)).map((r) => {
    const plan = r.sale_plan ?? leads.get(r.lead_id!)?.payment_plan ?? null;
    return { leadId: r.lead_id!, plan, flag: r.sale_plan_flag ?? (monthlyDiffers(plan, recurringOf.get(r.lead_id!) ?? []) ? "monthly_differs" : null), business: leads.get(r.lead_id!)?.business_name ?? "Client" };
  });
  return {
    lines, totals, bySeller, forecast, linePayments, monthlyPayouts, sales: saleFacts,
    clients: clients.map(({ _proj: _p, ...c }) => c),
    commissionable: personId === null ? true : sales.has(personId),
    engagement: personId === null ? null : engagementOf(timelines.get(personId)),
  };
}

/** THE ONE VIEW OF WHAT IS OWED (src/lib/commissionOwed.ts), from the same load as the earnings page. personId as loadEarnings. */
export function owedFrom(e: Earnings, today: string): OwedView {
  const bySale = new Map(e.sales.map((s) => [s.leadId, s]));
  return buildOwed({
    lines: e.lines, payments: e.linePayments, monthlyPayouts: e.monthlyPayouts,
    businessOf: (id) => bySale.get(id)?.business ?? e.clients.find((c) => c.leadId === id)?.business ?? "Client",
    planOf: (id) => bySale.get(id)?.plan ?? null, flagOf: (id) => bySale.get(id)?.flag ?? null, today,
  });
}
