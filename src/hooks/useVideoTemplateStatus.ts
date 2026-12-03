import { useSyncExternalStore } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { onVideoStatus, setVideoStatus, videoStatusNote, videoStatusNow, type VideoStatusNote } from '@/lib/videoHowItWorks';

/** Meta's stored approval status for video_how_it_works (whatsapp-number-health re-reads it every 15 minutes). Every screen with a
 *  template picker calls this: it feeds getTemplateSendability, and redraws the picker when the status changes. A failed read
 *  leaves the last answer; with none at all the template stays blocked. The senders ask Meta themselves. */
export function useVideoTemplateStatus(): VideoStatusNote {
  useQuery({
    queryKey: ['video-template-status'],
    staleTime: 60_000,
    refetchInterval: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('video_template_status' as never);
      if (error) throw error;
      const status = (data as unknown as { status?: string | null } | null)?.status ?? null;
      setVideoStatus(status);
      return status;
    },
  });
  return videoStatusNote(useSyncExternalStore(onVideoStatus, videoStatusNow));
}
