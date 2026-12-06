import { ExternalLink, Loader2 } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import { companyProfileUrl, statusWords, type CompaniesHouseCheckRow } from '@/lib/companiesHouse';
import { companyTypeOf, type CompanyTypeView } from '@/lib/companyType';

/* COMPANY TYPE — one small pill (Find Leads, lead panel). "Ltd", "LLP", "PLC", "Other company", "Possible match", "Not found",
   "Checking…", "Not checked" or "—". A click says why in plain words. ⛔ A machine match from Companies House, never a fact;
   "Not found" does not mean unregistered (sole traders have no record). */

export function CompanyTypeCell({ isTarget, row, checking, unavailableWhy, compact = false }: {
  isTarget: boolean; row: CompaniesHouseCheckRow | null; checking: boolean; unavailableWhy?: string | null; compact?: boolean;
}) {
  const text = compact ? 'text-[11px]' : 'text-xs';
  const view: CompanyTypeView = companyTypeOf(isTarget, row, checking);
  if (view.kind === 'skipped') return <span className={cn(text, 'text-muted-foreground')} data-testid="company-type" data-kind="skipped" title="Not a UK listing, so not checked">—</span>;
  if (view.kind === 'checking') return <span className={cn(text, 'inline-flex items-center gap-1 text-muted-foreground')} data-testid="company-type" data-kind="checking"><Loader2 className="h-3 w-3 animate-spin" />Checking…</span>;
  if (view.kind === 'unavailable' || !row) return <span className={cn(text, 'text-muted-foreground')} data-testid="company-type" data-kind="unavailable" title={unavailableWhy ?? 'Not checked yet'}>Not checked</span>;
  const tone = view.isLtdOrLlp
    ? 'border-emerald-600/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 font-semibold'
    : view.kind === 'other' ? 'border-border bg-background text-foreground'
    : 'border-dashed border-border bg-transparent text-muted-foreground';
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" data-testid="company-type" data-kind={view.kind} onClick={(e) => e.stopPropagation()}
          className={cn('inline-flex max-w-full items-center whitespace-nowrap rounded-full border px-2 py-0.5', text, tone)}
          aria-label={`Company type: ${view.label}. Show why.`}>
          <span className="truncate">{view.label}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-72 space-y-2 p-3 text-xs" align="start">
        <p className="text-sm font-semibold">{view.kind === 'not_found' ? 'Not found on Companies House' : view.kind === 'possible' ? 'Possible match' : `${view.label} on Companies House`}</p>
        {row.company_name && row.match !== 'none' && (
          <div className="grid grid-cols-[auto,1fr] gap-x-2 gap-y-0.5">
            <span className="text-muted-foreground">Company</span><span className="font-medium">{row.company_name}</span>
            <span className="text-muted-foreground">Status</span><span className="capitalize">{statusWords(row.company_status)}</span>
            {row.company_number && <><span className="text-muted-foreground">Number</span><span>{row.company_number}</span></>}
          </div>
        )}
        <ul className="list-disc space-y-0.5 pl-4 text-muted-foreground">{(row.evidence ?? []).map((e, i) => <li key={i}>{e}</li>)}</ul>
        {row.company_number && row.match !== 'none' && (
          <a href={companyProfileUrl(row.company_number)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary underline-offset-2 hover:underline">
            Open on Companies House <ExternalLink className="h-3 w-3" />
          </a>
        )}
        <p className="text-[11px] text-muted-foreground">Checked {new Date(row.checked_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}. A machine match, not confirmed.{view.kind === 'not_found' ? ' Not found does not mean unregistered: sole traders have no record.' : ''}</p>
      </PopoverContent>
    </Popover>
  );
}
