import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';
import { invokePaidBaseline } from '@/lib/paidBaseline';
import { shortReportUrl } from '@/lib/reportSlug';
import type { PresaleView } from '@/lib/earlierAudits';

/* ══ THE BASELINE MEASURED BEFORE THEY PAID (2026-12-03, src/lib/earlierAudits.ts) ═══════════════════════════
   Says what is on file, whether it is their baseline, and why not when it is not. Two actions, both on fn paid-baseline:
   use the answers as they are (nothing asked again), or keep the 20 and ask them again at the Access Date. */
const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/London' });
const MIN_REASON = 10;

export function PresaleBaselinePanel({ leadId, view, onChanged }: { leadId: string; view: PresaleView; onChanged: () => Promise<void> | void }) {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState('');
  const act = async (action: 'use_presale' | 'measure_fresh', done: string) => {
    if (busy) return;
    setBusy(true);
    try {
      await invokePaidBaseline(action, leadId, action === 'use_presale' ? { reason: reason.trim() } : {});
      toast({ title: done });
      await onChanged();
    } catch (e) {
      toast({ title: 'Baseline not changed', description: e instanceof Error ? e.message : 'Try again', variant: 'destructive' });
    } finally { setBusy(false); }
  };
  const inUse = view.state === 'in_use';
  const flagged = view.concerns.length;
  return (
    <section className="min-w-0 rounded-2xl border border-emerald-300 bg-emerald-50 p-3 text-sm dark:border-emerald-800 dark:bg-emerald-950/30" data-testid="presale-baseline">
      <p className="font-semibold">{inUse ? 'Their baseline was measured before they paid' : 'A full baseline from before they paid is on file'}</p>
      <p className="mt-0.5">{view.questions.length} questions × 3 runs on ChatGPT and Gemini, asked {day(view.measured_at)}. Named in {view.named} of {view.answers} answers.
        {view.short_code && <> <a className="text-primary hover:underline" href={`${shortReportUrl(view.short_code)}?preview=1`} target="_blank" rel="noreferrer">Open report</a></>}</p>
      {inUse && <p className="mt-1 text-xs text-muted-foreground">Nothing is asked again. It becomes day 0 when you confirm the Access Date, so the four weeks and the first monthly payment count from then.</p>}
      {!inUse && flagged > 0 && <div className="mt-2 rounded border border-amber-400/50 bg-amber-500/10 p-2 text-xs">
        <p className="font-medium">Not used yet: {flagged} of the {view.questions.length} {flagged === 1 ? 'is' : 'are'} about something they told us to leave out.</p>
        <ul className="mt-1 list-disc pl-4">{view.concerns.map((c) => <li key={c.question}>“{c.question}”: {c.reason}</li>)}</ul>
        <Input className="mt-2 h-8" aria-label="Why keep these questions" placeholder="To use it anyway, write why" value={reason} onChange={(e) => setReason(e.target.value)} />
      </div>}
      {!inUse && view.state === 'declined' && <p className="mt-1 text-xs text-muted-foreground">You chose to measure again instead.</p>}
      <div className="mt-2 flex flex-wrap gap-2">
        {inUse
          ? <Button size="sm" variant="outline" disabled={busy} onClick={() => void act('measure_fresh', 'The same 20 will be asked again at the Access Date')}>{busy && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Ask the same 20 again instead</Button>
          : view.state === 'offered' && <Button size="sm" disabled={busy || (flagged > 0 && reason.trim().length < MIN_REASON)} onClick={() => void act('use_presale', 'This is now their baseline')}>{busy && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Use it as their baseline, no re-run</Button>}
      </div>
    </section>
  );
}
