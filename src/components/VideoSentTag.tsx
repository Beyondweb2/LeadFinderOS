import { Video } from 'lucide-react';

/** "Video sent" on a lead (video_how_it_works, src/lib/videoHowItWorks.ts). Draws nothing when it has not gone. */
export function VideoSentTag({ at }: { at: string | null | undefined }) {
  if (!at) return null;
  const day = new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Europe/London' });
  return (
    <span data-testid="video-sent" title={`The how it works video was sent on WhatsApp on ${day}. It never goes twice.`}
      className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-violet-500/10 px-1.5 py-0.5 text-[10px] font-medium text-violet-700 dark:text-violet-300">
      <Video className="h-3 w-3" aria-hidden />Video sent
    </span>
  );
}
