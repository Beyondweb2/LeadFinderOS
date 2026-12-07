import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { CompaniesHouseCheckRow } from '@/lib/companiesHouse';

/* The STORED Companies House checks for a set of Google place ids — a read only (companies_house_checks, one row per place id).
   ⛔ Never starts a lookup (the Find Leads hook does that); an Outreach filter must not spend Companies House calls. Off until `enabled`. */
// companies_house_checks is not in the generated types.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const sb = supabase as any;
const COLUMNS = 'place_id, match, company_status, company_type';
const CHUNK = 150;

export function useStoredCompanyTypes(placeIds: string[], enabled: boolean): { rows: ReadonlyMap<string, CompaniesHouseCheckRow>; isLoading: boolean } {
  const key = useMemo(() => [...new Set(placeIds)].sort(), [placeIds]);
  const q = useQuery({
    queryKey: ['stored-company-types', key.length, key[0] ?? '', key[key.length - 1] ?? ''],
    enabled: enabled && key.length > 0, staleTime: 5 * 60_000,
    queryFn: async (): Promise<CompaniesHouseCheckRow[]> => {
      const out: CompaniesHouseCheckRow[] = [];
      for (let i = 0; i < key.length; i += CHUNK) {
        const { data, error } = await sb.from('companies_house_checks').select(COLUMNS).in('place_id', key.slice(i, i + CHUNK));
        if (error) throw error;
        out.push(...((data ?? []) as CompaniesHouseCheckRow[]));
      }
      return out;
    },
  });
  const rows = useMemo(() => new Map((q.data ?? []).map((r) => [r.place_id, r] as const)), [q.data]);
  return { rows, isLoading: q.isLoading };
}
