import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Check, Copy, ShieldAlert } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { useLeadReportStyle } from '@/hooks/useReportStyle';
import { siteCheckLinkAllowed, siteCheckLines, siteCheckUrl } from '@/lib/siteCheckReport';
import { cn } from '@/lib/utils';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { useLeadSiteRisk } from '@/hooks/useLeadCrawls';
import { siteRiskPillView, SITE_RISK_LEVEL_LABELS, type SiteRiskFinding, type SiteRiskLevel, type StoredSiteRisk } from '@/lib/siteRisk';

/* ════════════════════════════════════════════════════════════════════════════════════════════════
   SITE RISK (2026-12-06, src/lib/siteRisk.ts) — one pill beside the website score: is this site at risk of being hacked or
   going down? Reads the stored columns only; it never judges a site itself. ⛔ TEAM ONLY: nothing here is sent or shown to a
   prospect. ⛔ Facts with their evidence, never guesses. An unchecked lead shows nothing (the Outreach filter has "not checked").
   ════════════════════════════════════════════════════════════════════════════════════════════════ */

const PILL: Record<SiteRiskLevel, string> = {
  high: 'border-red-500/60 bg-red-500/10 text-red-600 dark:text-red-400',
  medium: 'border-amber-500/60 bg-amber-500/10 text-amber-600 dark:text-amber-400',
  low: 'border-emerald-500/60 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
};
const DOT: Record<SiteRiskLevel, string> = { high: 'bg-red-500', medium: 'bg-amber-500', low: 'bg-emerald-500' };

export function SiteRiskPill({ risk }: { risk: StoredSiteRisk | null | undefined }) {
  const view = siteRiskPillView(risk);
  if (!view) return null;
  return (
    <TooltipProvider delayDuration={150}>
      <Tooltip>
        <TooltipTrigger asChild>
          <span className={cn('inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-1.5 py-px text-[10px] font-semibold', PILL[view.level])}
            data-testid="site-risk-pill" data-level={view.level} aria-label={`${view.label}. ${view.summary}`}>
            <ShieldAlert className="h-3 w-3" aria-hidden />{view.label}
          </span>
        </TooltipTrigger>
        <TooltipContent className="max-w-xs text-xs">{view.summary}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

/* THE WEBSITE CHECK LINK (src/lib/siteCheckReport.ts): the lead's own audit link plus "-check". Needs an audit (that is what ties a link to a
   lead) and a Findable-style campaign; shown only when site risk is high or medium. */
const NOT_FOR_CHECK = ['weekly_check', 'named_recheck', 'baseline', 'remeasure'];
function useLeadCheckCode(leadId: string, enabled: boolean): string | null {
  const q = useQuery({
    queryKey: ['lead-check-code', leadId], enabled, staleTime: 60_000,
    queryFn: async (): Promise<string | null> => {
      const { data } = await (supabase as unknown as { from: (t: string) => any }).from('ai_audits')
        .select('short_code, audit_purpose, is_market, created_at').eq('lead_id', leadId).not('short_code', 'is', null).order('created_at', { ascending: false }).limit(10);
      const row = ((data ?? []) as Array<{ short_code: string | null; audit_purpose: string | null; is_market: boolean | null }>)
        .find((a) => a.short_code && a.is_market !== true && !NOT_FOR_CHECK.includes(String(a.audit_purpose ?? '')));
      return row?.short_code ?? null;
    },
  });
  return q.data ?? null;
}

function CopyCheckLink({ leadId, level, risk }: { leadId: string; level: string | null; risk: StoredSiteRisk | null | undefined }) {
  /* High / medium AND something the page would actually say (a WordPress version only a branch or two behind is not said). */
  const allowed = siteCheckLinkAllowed(level) && siteCheckLines(risk?.site_risk_findings, risk?.site_risk_at ?? new Date().toISOString()).length > 0;
  const code = useLeadCheckCode(leadId, allowed);
  const style = useLeadReportStyle(allowed ? leadId : null);
  const [copied, setCopied] = useState(false);
  if (!allowed || style !== 'findable') return null;
  if (!code) return <p className="text-[11px] text-muted-foreground" data-testid="site-check-needs-audit">Run an audit for this lead to get a website check link.</p>;
  const copy = async () => {
    try { await navigator.clipboard.writeText(siteCheckUrl(code)); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* clipboard refused */ }
  };
  return (
    <Button type="button" size="sm" variant="outline" className="h-7 gap-1 rounded-full px-2.5 text-xs" onClick={() => void copy()} data-testid="copy-site-check-link"
      title="Link to the lead's personal website check page. Open it yourself first with ?preview=1 so it is not counted as their open.">
      {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}{copied ? 'Copied' : 'Copy website check link'}
    </Button>
  );
}

function FindingRow({ f }: { f: SiteRiskFinding }) {
  return (
    <li className="flex gap-2 text-sm" data-testid="site-risk-finding" data-level={f.level}>
      <span className={cn('mt-1.5 h-2 w-2 shrink-0 rounded-full', DOT[f.level])} aria-hidden />
      <span className="min-w-0">
        <span className="text-foreground">{f.text}</span>
        <details className="text-[12px] text-muted-foreground">
          <summary className="cursor-pointer select-none">Evidence</summary>
          <span className="block break-words">{f.evidence}</span>
        </details>
      </span>
    </li>
  );
}

/** The plain-English findings, for the lead's crawl panel. */
export function SiteRiskSection({ leadId }: { leadId: string }) {
  const { risk, isLoading } = useLeadSiteRisk(leadId);
  const view = siteRiskPillView(risk);
  if (isLoading || !view) return null;
  const findings = risk?.site_risk_findings?.findings ?? [];
  return (
    <div className="space-y-1.5 border-t border-border/60 pt-2" data-testid="site-risk-section" data-level={view.level}>
      <div className="flex flex-wrap items-center gap-2">
        <h4 className="text-xs font-bold uppercase tracking-wider text-foreground/80">Site risk</h4>
        <SiteRiskPill risk={risk} />
        <span className="text-[11px] text-muted-foreground">{SITE_RISK_LEVEL_LABELS[view.level]} · team only</span>
      </div>
      {findings.length ? (
        <ul className="space-y-1.5">{findings.map((f) => <FindingRow key={f.id} f={f} />)}</ul>
      ) : (
        <p className="text-sm text-muted-foreground" data-testid="site-risk-clean">Nothing risky found on the homepage check.</p>
      )}
      <CopyCheckLink leadId={leadId} level={view.level} risk={risk} />
      {risk?.site_risk_findings?.checks?.webRisk === 'clear' && (
        <p className="text-[11px] text-muted-foreground" data-testid="site-risk-google-clear">Google shows no warning on this domain.</p>
      )}
    </div>
  );
}
