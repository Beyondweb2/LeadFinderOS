import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

/* Which of these leads have ANY outbound WhatsApp (template or free text, queued, sent from the Inbox) or SMS on record. Read-only.
   Used by the Ready to message / WordPress risk views (src/lib/readyToMessage.ts). Returns null while loading or if a read fails, so
   those views show nothing rather than a lead that may already have been messaged. */
const CHUNK = 60;
export function useMessagedLeadIds(ids: readonly string[]): ReadonlySet<string> | null {
  const key = ids.join(',');
  const q = useQuery({
    queryKey: ['messaged-lead-ids', key],
    enabled: ids.length > 0,
    staleTime: 60_000,
    queryFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- these tables are not in the generated types
      const sb = supabase as any;
      const out = new Set<string>();
      for (let i = 0; i < ids.length; i += CHUNK) {
        const part = ids.slice(i, i + CHUNK);
        for (const table of ['whatsapp_messages', 'sms_messages'] as const) {
          for (let from = 0; ; from += 1000) {
            const { data, error } = await sb.from(table).select('lead_id').eq('direction', 'outbound').in('lead_id', part).range(from, from + 999);
            if (error) throw error;
            for (const r of (data ?? []) as { lead_id: string | null }[]) if (r.lead_id) out.add(r.lead_id);
            if ((data ?? []).length < 1000) break;
          }
        }
      }
      return out as ReadonlySet<string>;
    },
  });
  if (ids.length === 0) return new Set<string>();
  return q.data ?? null;
}
