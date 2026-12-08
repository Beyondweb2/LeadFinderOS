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
import { couldntCheck, findingLabel, plainFindings, riskBadgeView, securityFindingState, securityLabels, siteDownState, splitFindings } from '@/lib/secureSites';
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
  const pf = plainFindings(risk);
  /* Red only for a real Security finding, worded as what a visitor sees; everything else grey. A check that couldn't finish keeps the old pill. */
  const badge = riskBadgeView(risk);
  const cls = badge ? (badge.tone === 'red' ? PILL.high : badge.tone === 'amber' ? PILL.medium : 'border-border bg-muted/50 text-muted-foreground') : PILL[view.level];
  const label = badge ? badge.label : view.label;
  return (
    <TooltipProvider delayDuration={150}>
      <Tooltip>
        <TooltipTrigger asChild>
          <span className={cn('inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-1.5 py-px text-[10px] font-semibold', cls)}
            data-testid="site-risk-pill" data-level={view.level} data-tone={badge?.tone ?? 'old'} aria-label={`${label}. ${view.summary}`}>
            <ShieldAlert className="h-3 w-3" aria-hidden />{label}
          </span>
        </TooltipTrigger>
        <TooltipContent className="max-w-xs text-xs" data-testid="site-risk-hover">
          {badge?.reason ? <span data-testid="wp-risk-reason">{badge.reason}</span> : pf.lines.length ? (
            <ul className="space-y-1">{pf.lines.map((l, i) => <li key={i} className="flex gap-1.5"><span className={cn('mt-1 h-1.5 w-1.5 shrink-0 rounded-full', DOT[l.level])} aria-hidden />{l.text}</li>)}</ul>
          ) : view.summary}
          {pf.minor > 0 && pf.lines.length > 0 && <span className="mt-1 block text-muted-foreground">+ {pf.minor} minor note{pf.minor === 1 ? '' : 's'} in the lead panel</span>}
        </TooltipContent>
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

/* NO AUDIT NEEDED (2026-12-07): with no audit the lead gets its own code (rpc lead_check_code, migration 20270103090000), minted on the first copy. */
async function mintLeadCheckCode(leadId: string): Promise<string | null> {
  const { data, error } = await (supabase as unknown as { rpc: (n: string, a: object) => Promise<{ data: { ok?: boolean; code?: string } | null; error: unknown }> }).rpc('lead_check_code', { _lead_id: leadId });
  return !error && data?.ok && data.code ? data.code : null;
}

function CopyCheckLink({ leadId, level, risk }: { leadId: string; level: string | null; risk: StoredSiteRisk | null | undefined }) {
  /* High / medium AND something the page would actually say (a WordPress version only a branch or two behind is not said). */
  const allowed = siteCheckLinkAllowed(level) && siteCheckLines(risk?.site_risk_findings, risk?.site_risk_at ?? new Date().toISOString()).length > 0;
  const code = useLeadCheckCode(leadId, allowed);
  const style = useLeadReportStyle(allowed ? leadId : null);
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  if (!allowed || style !== 'findable') return null;
  const copy = async () => {
    try {
      const c = code ?? await mintLeadCheckCode(leadId);
      if (!c) { setFailed(true); return; }
      setFailed(false);
      await navigator.clipboard.writeText(siteCheckUrl(c)); setCopied(true); setTimeout(() => setCopied(false), 2000);
    } catch { /* clipboard refused */ }
  };
  return (
    <Button type="button" size="sm" variant="outline" className="h-7 gap-1 rounded-full px-2.5 text-xs" onClick={() => void copy()} data-testid="copy-site-check-link"
      title={code ? "Link to the lead's personal website check page (with the AI block). Open it yourself first with ?preview=1 so it is not counted as their open." : "Link to the lead's personal website check page. No AI audit needed: the page shows the security findings only."}>
      {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}{copied ? 'Copied' : 'Copy website check link'}
      {failed && <span className="ml-1 text-destructive" data-testid="site-check-link-failed">Could not make the link</span>}
    </Button>
  );
}

function FindingRow({ f }: { f: SiteRiskFinding }) {
  return (
    <li className="flex gap-2 text-sm" data-testid="site-risk-finding" data-level={f.level}>
      <span className={cn('mt-1.5 h-2 w-2 shrink-0 rounded-full', DOT[f.level])} aria-hidden />
      <span className="min-w-0">
        <span className="mr-1.5 rounded border border-border/70 px-1 py-px text-[10px] font-semibold uppercase tracking-wide text-muted-foreground" data-testid="site-risk-finding-label">{findingLabel(f)}</span>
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
  const plain = plainFindings(risk);
  const split = splitFindings(risk);
  const hasSecurity = securityFindingState(risk) === 'yes';
  return (
    <div className="space-y-1.5 border-t border-border/60 pt-2" data-testid="site-risk-section" data-level={view.level}>
      <div className="flex flex-wrap items-center gap-2">
        <h4 className="text-xs font-bold uppercase tracking-wider text-foreground/80">Site risk</h4>
        <SiteRiskPill risk={risk} />
        <span className="text-[11px] text-muted-foreground">{SITE_RISK_LEVEL_LABELS[view.level]} · team only</span>
      </div>
      {couldntCheck(risk) && <p className="text-sm font-semibold text-amber-600 dark:text-amber-400" data-testid="site-risk-couldnt-check">Couldn't check this site (its page crashes our checker), so the findings below are not trusted. It will be re-checked.</p>}
      <p className={cn('text-sm font-semibold', hasSecurity ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400')} data-testid="security-finding-state" data-state={hasSecurity ? 'yes' : 'no'}>
        Security finding: {couldntCheck(risk) ? "Couldn't check" : hasSecurity ? 'Yes' : 'No'}{hasSecurity && <span className="ml-1.5 font-normal text-foreground/80">({securityLabels(risk).join(', ')})</span>}
      </p>
      <p className="text-sm text-muted-foreground" data-testid="site-down-state" data-state={siteDownState(risk)}>Site down: {siteDownState(risk) === 'unknown' ? "Couldn't check" : siteDownState(risk) === 'yes' ? 'Yes (did not answer, or showed an error page, when we checked)' : 'No'}</p>
      {plain.lines.length > 0 && (
        <div className="rounded-md border border-border/60 bg-muted/30 p-2" data-testid="site-risk-plain">
          <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">In plain English</p>
          <ul className="space-y-1">{plain.lines.map((l, i) => (
            <li key={i} className="flex gap-2 text-sm" data-testid="site-risk-plain-line" data-level={l.level}>
              <span className={cn('mt-1.5 h-2 w-2 shrink-0 rounded-full', DOT[l.level])} aria-hidden /><span><span className="font-semibold">{l.label}.</span> {l.text}</span>
            </li>
          ))}</ul>
        </div>
      )}
      {findings.length ? (
        <div className="space-y-2">
          {split.security.length > 0 && (
            <div data-testid="site-risk-security">
              <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-red-600 dark:text-red-400">Security</p>
              <ul className="space-y-1.5">{split.security.map((f) => <FindingRow key={f.id} f={f} />)}</ul>
            </div>
          )}
          {split.other.length > 0 && (
            <div data-testid="site-risk-other">
              <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">SEO, speed and content (not security)</p>
              <ul className="space-y-1.5">{split.other.map((f) => <FindingRow key={f.id} f={f} />)}</ul>
            </div>
          )}
        </div>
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
