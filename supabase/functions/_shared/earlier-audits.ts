// _shared/earlier-audits.ts — the AI audits a client arrives with, READ (2026-12-03, src/lib/earlierAudits.ts has the rules).
// Reads public.lead_audit_history only. Nothing here asks an AI engine, writes a row or touches the paid measurement.
import { earlierAudits, paidAtOf, type AuditHistoryRow, type EarlierAudit } from "../../../src/lib/earlierAudits.ts";

// deno-lint-ignore no-explicit-any
type Service = any;

export async function loadAuditHistory(service: Service, leadId: string): Promise<AuditHistoryRow[]> {
  const { data, error } = await service.rpc("lead_audit_history", { p_lead_id: leadId });
  if (error) throw error;
  return (data ?? []) as AuditHistoryRow[];
}

export async function loadEarlierAudits(service: Service, lead: { id: string; sold_at?: string | null; payment_date?: string | null; baseline_audit_id?: string | null }): Promise<EarlierAudit[]> {
  return earlierAudits(await loadAuditHistory(service, lead.id), { paidAt: paidAtOf(lead), baselineAuditId: lead.baseline_audit_id ?? null });
}
