import { ShieldAlert } from 'lucide-react';
import { DropdownMenuCheckboxItem, DropdownMenuLabel } from '@/components/ui/dropdown-menu';
import type { YesNoFilter } from '@/lib/secureSites';

/* Secure sites filters (2026-12-07, src/lib/secureSites.ts) — WordPress yes/no, UK mobile (07) yes/no, Ltd / LLP only. Menu items for
   the Outreach Filters dropdown. View filters only: team only, nothing is skipped and no send changes. Yes and No are one pick each
   (pick the same again to clear). */
interface Props {
  sec: YesNoFilter; setSec: (v: YesNoFilter) => void;
  down: YesNoFilter; setDown: (v: YesNoFilter) => void;
  wp: YesNoFilter; setWp: (v: YesNoFilter) => void;
  mobile: YesNoFilter; setMobile: (v: YesNoFilter) => void;
  ltdOnly: boolean; setLtdOnly: (v: boolean) => void;
  onChange?: () => void;
}

export function SecureSitesFilters({ sec, setSec, down, setDown, wp, setWp, mobile, setMobile, ltdOnly, setLtdOnly, onChange }: Props) {
  const groups: { k: string; label: string; cur: YesNoFilter; set: (v: YesNoFilter) => void }[] = [
    { k: 'sec', label: 'Security finding', cur: sec, set: setSec },
    { k: 'down', label: 'Site down', cur: down, set: setDown },
    { k: 'wp', label: 'WordPress site', cur: wp, set: setWp },
    { k: 'mobile', label: 'UK mobile (07)', cur: mobile, set: setMobile },
  ];
  return (
    <>
      <DropdownMenuLabel>Secure sites</DropdownMenuLabel>
      {groups.flatMap((g) => (['yes', 'no'] as const).map((v) => (
        <DropdownMenuCheckboxItem key={`${g.k}-${v}`} checked={g.cur === v} data-testid={`filter-${g.k}-${v}`}
          onCheckedChange={() => { g.set(g.cur === v ? 'all' : v); onChange?.(); }} onSelect={(e) => e.preventDefault()}>
          <ShieldAlert className="h-3.5 w-3.5 mr-2 text-muted-foreground" /> {g.label}: {v === 'yes' ? 'Yes' : 'No'}
        </DropdownMenuCheckboxItem>
      )))}
      <DropdownMenuCheckboxItem checked={ltdOnly} data-testid="filter-ltd-llp" onCheckedChange={(on) => { setLtdOnly(!!on); onChange?.(); }} onSelect={(e) => e.preventDefault()}>
        <ShieldAlert className="h-3.5 w-3.5 mr-2 text-muted-foreground" /> Company type: Ltd / LLP only
      </DropdownMenuCheckboxItem>
    </>
  );
}
