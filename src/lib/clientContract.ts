/* ════════════════════════════════════════════════════════════════════════════════════════════════
   WHAT A PAID CLIENT BOUGHT (Paul, 2026-09-29) — Findable Build (12 payments) or Findable Optimise (6).
   The admin's one summary: route, payment count, payments made / remaining, next payment date, and
   whether we are building a site or optimising theirs. Derived on every read, never stored.
   ⛔ THE TERM COMES ONLY FROM THE STAMPED CONTRACT (outreach_leads.contract_total_payments, written by
   stripe-webhook from the Stripe page the client paid on). A client who paid before routes existed has
   none, and is shown as NOT RECORDED for Paul to confirm — never given a 12 or a 6 because of what their
   website looks like. What the WORK is (build vs optimise) is a separate fact, from the onboarding row.
   Pure, relative imports with .ts: read by fn paid-client-hub and the SPA.
   ════════════════════════════════════════════════════════════════════════════════════════════════ */
import { PAYMENT_PLAN_NAME, isPaymentPlan, planFullName } from './paymentPlans.ts';
import { SERVICE_ROUTE_NAME, findableSiteKind, serviceRouteForTotal, type ServiceRoute } from './findableOffer.ts';

export interface ContractLedgerRow { kind: string; status: string; amount_gbp: number | string }
export interface ClientContractInput {
  lead: {
    contract_total_payments?: number | null;
    /** 2026-10-29: the payment plan the client paid on (paymentPlans.ts). Every plan is Build. */
    payment_plan?: string | null;
    amount_paid?: number | string | null;
    stripe_subscription_id?: string | null;
    subscription_status?: string | null;
    subscription_renews_at?: string | null;
    /** The sign-up payment day (YYYY-MM-DD): a stored renewal on or before it is not a next charge. */
    payment_date?: string | null;
  };
  onboarding?: { plan_tier?: unknown; website_route?: unknown } | null;
  ledger?: ContractLedgerRow[];
}
export interface ClientContract {
  /** From the stamped contract only; null = not recorded. */
  route: ServiceRoute | null;
  /** "Findable Build" / "Findable Optimise", or null. */
  name: string | null;
  totalPayments: number | null;
  paymentsMade: number;
  paymentsRemaining: number | null;
  /** The next charge Stripe will make (ISO), when a live subscription has one still to come. */
  nextPaymentAt: string | null;
  /** The work: we build a site / we optimise theirs / not known. */
  work: 'building' | 'optimising' | 'unknown';
  /** Plain words for Paul when something needs his decision (a historical client, no schedule). */
  note: string | null;
}

const LIVE = new Set(['trialing', 'active', 'past_due']);

/**
 * The stored renewal date, only when it can be a real future charge: a date on or before the sign-up day is not one.
 * 🔴 2026-12-02, the first real Findable Essential sale (London Domestic Maintenance): Stripe's £0 trial-start invoice
 * fired invoice.paid, whose period_end is the moment the subscription was created, so the lead read "active · next
 * 2 Dec" (the day they paid) while the monthlies wait for the baseline. stripe-webhook now ignores £0 invoices; this
 * keeps a row already written that way from showing a charge that will not happen. No payment day = unchanged.
 */
export function upcomingChargeAt(renewsAt: string | null | undefined, paymentDate: string | null | undefined): string | null {
  const at = String(renewsAt ?? '').trim();
  if (!at) return null;
  const paid = String(paymentDate ?? '').slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(paid) && at.slice(0, 10) <= paid) return null;
  return at;
}

export function clientContract(i: ClientContractInput): ClientContract {
  const route = serviceRouteForTotal(i.lead.contract_total_payments, i.lead.payment_plan);
  const totalPayments = route ? Number(i.lead.contract_total_payments) : null;
  const ledgerPayments = (i.ledger ?? []).filter((r) => (r.kind === 'initial' || r.kind === 'recurring') && r.status === 'succeeded' && Number(r.amount_gbp) > 0).length;
  // A client who paid before the ledger existed still paid their sign-up (the lead records the amount).
  const paymentsMade = Math.max(ledgerPayments, Number(i.lead.amount_paid ?? 0) > 0 ? 1 : 0);
  const paymentsRemaining = totalPayments === null ? null : Math.max(0, totalPayments - paymentsMade);
  const live = !!(i.lead.stripe_subscription_id ?? '').trim() && LIVE.has(String(i.lead.subscription_status ?? ''));
  const upcoming = upcomingChargeAt(i.lead.subscription_renews_at, i.lead.payment_date);
  const nextPaymentAt = live && (paymentsRemaining === null || paymentsRemaining > 0) && upcoming ? upcoming : null;
  const kind = findableSiteKind(i.onboarding ?? null);
  const work = kind === 'findable_built' ? 'building' : kind === 'client_owned' ? 'optimising' : 'unknown';
  const plan = isPaymentPlan(i.lead.payment_plan) ? i.lead.payment_plan : null;
  let note: string | null = null;
  if (!route) note = 'Payment term not recorded (paid before Build / Optimise existed) — Paul to confirm what was agreed.';
  else if (!live && paymentsRemaining !== null && paymentsRemaining > 0) note = 'No live monthly schedule in Stripe — check it was created.';
  else if (!nextPaymentAt && paymentsRemaining !== null && paymentsRemaining > 0 && ledgerPayments <= 1) {
    note = plan && plan !== 'legacy_twelve'
      ? 'First monthly payment not scheduled yet — it starts the day after the refund window closes (normally 36 days after the baseline audit). Nothing is charged before the baseline.'
      : 'First monthly payment date not set yet.';
  }
  /* ⛔ THE PLAN THEY SIGNED IS THE NAME (2026-12-02). A v7.1 plan is "Findable Essential, 12 months" or "Findable Complete" —
     the signed agreement never says "Findable Build", which is only the old v5 plan's name (and a blank plan). */
  const name = !route ? null
    : plan && plan !== 'legacy_twelve' ? planFullName(plan)
    : SERVICE_ROUTE_NAME[route] + (plan ? ` · ${PAYMENT_PLAN_NAME[plan]}` : '');
  return { route, name, totalPayments, paymentsMade, paymentsRemaining, nextPaymentAt, work, note };
}

export const WORK_LABEL: Record<ClientContract['work'], string> = {
  building: 'Findable is building their website',
  optimising: 'Optimising their existing website',
  unknown: 'Website work not recorded',
};
