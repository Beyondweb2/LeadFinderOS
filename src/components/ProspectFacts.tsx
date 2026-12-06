import { Building2, Globe, Mail, MapPin, Phone, User, Megaphone, Compass, Landmark } from 'lucide-react';
import { useCampaigns } from '@/hooks/useCampaigns';
import { useTeamDirectory } from '@/hooks/useSalesCrm';
import { leadSourceLabel } from '@/lib/salesPerformance';
import type { OutreachLead } from '@/types/outreach';
import { FindEmailButton } from '@/components/FindEmailButton';
import { useLeadPermissions } from '@/hooks/useLeadPermissions';
import { isDemoLead } from '@/lib/demoLeads';
import { WHATSAPP_CAPABILITY_DETAIL, WHATSAPP_CAPABILITY_LABEL, whatsAppCapabilityOf } from '@/lib/whatsAppCapability';
import { useLeadCompliance } from '@/hooks/useLeadCompliance';
import { BusinessTypeValue } from '@/components/LeadComplianceFacts';
import { CompanyTypeCell } from '@/components/CompanyTypeCell';
import { useLeadCompaniesHouseCheck } from '@/hooks/useCompaniesHouseChecks';

/* WHO IS THIS? — the prospect in one card, for the workspace's Prospect tab (2026-09-28). Only what we
   genuinely hold: a contact name shows only when one was recorded, never a guess from the business
   name. Reads the dialog's complete row (the caller's own source), so a salesperson sees exactly the
   safe view's fields and nothing more. */
export function ProspectFacts({ lead }: { lead: OutreachLead }) {
  const { campaigns } = useCampaigns();
  const team = useTeamDirectory();
  const campaign = lead.campaign_id ? campaigns.find((c) => c.id === lead.campaign_id)?.name ?? 'A campaign' : 'No campaign';
  const town = lead.derived_town || lead.search_location || null;
  const owner = lead.assigned_to_user_id ? team.byId.get(lead.assigned_to_user_id)?.display_name ?? 'A teammate' : 'Unassigned';
  const wa = whatsAppCapabilityOf(lead);
  /* Find email is the admin's (2026-10-02): a salesperson sees the email when there is one, nothing to chase when not. */
  const perms = useLeadPermissions();
  /* Legal form (2026-10-05): evidence only, display only — never a guess (src/lib/businessType.ts).
     Nothing here allows or blocks a call or a message. */
  const demo = isDemoLead(lead.id);
  const compliance = useLeadCompliance({ id: lead.id, place_id: (lead as { place_id?: string | null }).place_id ?? null }, !demo);
  /* Company type (2026-12-06): Ltd / LLP / Not found from the stored Companies House check (one lookup at most, cached per place id). */
  const ch = useLeadCompaniesHouseCheck({ place_id: (lead as { place_id?: string | null }).place_id ?? null, name: lead.business_name, address: lead.address }, !demo);
  /* Google Maps — the same rule as the Inbox header (a stored Maps URL, else the place id). */
  const maps = lead.google_maps_url || ((lead as { place_id?: string | null }).place_id ? `https://www.google.com/maps/place/?q=place_id:${(lead as { place_id?: string | null }).place_id}` : null);
  const site = lead.website ? (/^https?:\/\//i.test(lead.website) ? lead.website : 'https://' + lead.website) : null;
  const rows: { icon: typeof Phone; label: string; value: React.ReactNode }[] = [
    { icon: Building2, label: 'Business', value: [lead.business_name, lead.search_keyword || lead.category].filter(Boolean).join(' · ') },
    { icon: User, label: 'Contact', value: lead.contact_name || <span className="italic text-muted-foreground/60">Not known</span> },
    { icon: Phone, label: 'Phone', value: lead.phone ? <span className="inline-flex flex-wrap items-baseline gap-x-2"><span className="select-all font-semibold" title="The number to dial on your own phone">{lead.phone}</span><span className="text-muted-foreground" title={WHATSAPP_CAPABILITY_DETAIL[wa]}>{WHATSAPP_CAPABILITY_LABEL[wa]}</span></span> : <span className="italic text-muted-foreground/60">None</span> },
    { icon: Globe, label: 'Website', value: site ? <a href={site} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">{lead.website!.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '')}</a> : <span className="italic text-muted-foreground/60">None on file</span> },
    { icon: Mail, label: 'Email', value: lead.email ? <a href={`mailto:${lead.email}`} className="hover:underline">{lead.email}</a> : <span className="inline-flex flex-wrap items-center gap-x-2"><span className="italic text-muted-foreground/60">None on file</span>{!isDemoLead(lead.id) && perms.enrichLeads && <FindEmailButton leadId={lead.id} website={lead.website} />}</span> },
    { icon: MapPin, label: 'Location', value: <span className="inline-flex flex-wrap items-baseline gap-x-2"><span>{[town, lead.address && lead.address !== town ? lead.address : null].filter(Boolean).join(' · ') || <span className="italic text-muted-foreground/60">Unknown</span>}</span>{maps && <a href={maps} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">Google Maps</a>}</span> },
    { icon: Landmark, label: 'Type', value: <BusinessTypeValue leadId={lead.id} compliance={compliance} canRecord={!demo} /> },
    { icon: Landmark, label: 'Company', value: <CompanyTypeCell isTarget={ch.isTarget} row={ch.row} checking={ch.loading} /> },
    { icon: Compass, label: 'Source', value: leadSourceLabel(lead.lead_source) },
    { icon: Megaphone, label: 'Campaign', value: campaign },
    { icon: User, label: 'Owner', value: owner },
  ];
  return (
    <section className="rounded-xl border border-border/60 bg-card/60 p-3.5 shadow-sm" data-testid="prospect-facts">
      <ul className="grid gap-x-4 gap-y-1.5 text-xs sm:grid-cols-2">
        {rows.map((r) => (
          <li key={r.label} className="flex min-w-0 items-start gap-2">
            <r.icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            <span className="w-16 shrink-0 text-muted-foreground/80">{r.label}</span>
            <span className="min-w-0 flex-1 break-words">{r.value}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
