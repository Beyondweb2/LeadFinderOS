# Site risk (2026-12-06, feat/site-risk-check)

Team-only pill "Site risk: low / medium / high" beside the website score, plain-English findings (each with its evidence) in the lead's crawl panel, and Outreach filter "Site risk".

- **Rules:** `src/lib/siteRisk.ts` (pure; tests `scripts/site-risk.test.ts`). **Network half:** `supabase/functions/_shared/site-risk-fetch.ts`. Stored on `lead_crawl_checks` (`site_risk`, `site_risk_findings`, `site_risk_at`; migration `20261206110000_site_risk.sql`, additive).
- **Passive only:** judged off the homepage read crawl-check already makes (page, headers, certificate handshake, time taken). Extra requests: one plain-http try when https will not connect; wordpress.org's free public version API (never the site). No login/admin/plugin paths, no scanner, no paid calls.
- **Findings (facts only):** no HTTPS (high); invalid certificate (high; days-to-expiry is NOT available from the edge runtime, so never said); did not answer / 5xx (medium / high, one check); slow 4s+ (medium, 2.5s+ low); 3+ of 5 basic security headers missing; WordPress version (generator tag or core asset `?ver=`) vs wordpress.org current (major gap or 3+ branches = high, 1-2 branches medium, patch low); plugin `?ver=` vs current (major behind medium, else low). A site that blocked OUR check is not judged. No current-version data = nothing said about "out of date".
- **Deep job:** crawl-check passes the risk in the job's `home` json; crawl-job writes it with the row. Failed / preserved rows get a separate column update.
- **Backfill:** edge function `site-risk-backfill` (admin or CRON_SECRET), UK leads with a stored crawl and no risk yet, `limit` ≤ 25 per call, 1.2 s apart, `after` cursor, `dry_run`.
- **Deploy order:** migration first (the lists select the new columns), then edge: `crawl-check`, `crawl-worker` (reaches crawl-job.ts), `site-risk-backfill`; then the SPA.

## Signs of a compromise (2026-12-06, feat/site-compromise-signals)

Part of the same check, always HIGH, factual wording (never "hacked"), evidence quoted: `src/lib/siteCompromise.ts`, tests `scripts/site-compromise.test.ts`.
- **Google warning:** Web Risk Lookup (`uris:search`) on the domain, in `_shared/site-risk-fetch.ts`. ⛔ OFF until the edge secret `GOOGLE_WEB_RISK_API_KEY` exists (no key = "not run", nothing said). Key sent in the `X-Goog-Api-Key` header. Free to 100,000 calls/month, then $0.50 per 1,000 (cloud.google.com/web-risk/pricing); one call per site check, cached 12 h per host, capped 60 per function run. The stored findings record `checks.webRisk` = clear / flagged / not_run.
- **Hidden spam:** an inline-hidden block (display:none, off-screen, font-size 0…) whose own text/links carry casino / pharmacy / payday-loan / adult / counterfeit words; kana (20+ characters) on a page not declared Japanese. A hidden menu, a visible casino page, a few Japanese menu words are NOT flagged.
- **Redirect scripts:** unconditional redirect to another site, redirect to an encoded address (atob / fromCharCode / unescape), a script writing an encoded script, an instant meta refresh to another site. A redirect inside an if / function / same site is not.
- A page that blocked our check is not scanned.
