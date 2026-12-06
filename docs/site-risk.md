# Site risk (2026-12-06, feat/site-risk-check)

Team-only pill "Site risk: low / medium / high" beside the website score, plain-English findings (each with its evidence) in the lead's crawl panel, and Outreach filter "Site risk".

- **Rules:** `src/lib/siteRisk.ts` (pure; tests `scripts/site-risk.test.ts`). **Network half:** `supabase/functions/_shared/site-risk-fetch.ts`. Stored on `lead_crawl_checks` (`site_risk`, `site_risk_findings`, `site_risk_at`; migration `20261206110000_site_risk.sql`, additive).
- **Passive only:** judged off the homepage read crawl-check already makes (page, headers, certificate handshake, time taken). Extra requests: one plain-http try when https will not connect; wordpress.org's free public version API (never the site). No login/admin/plugin paths, no scanner, no paid calls.
- **Findings (facts only):** no HTTPS (high); invalid certificate (high; days-to-expiry is NOT available from the edge runtime, so never said); did not answer / 5xx (medium / high, one check); slow 4s+ (medium, 2.5s+ low); 3+ of 5 basic security headers missing; WordPress version (generator tag or core asset `?ver=`) vs wordpress.org current (major gap or 3+ branches = high, 1-2 branches medium, patch low); plugin `?ver=` vs current (major behind medium, else low). A site that blocked OUR check is not judged. No current-version data = nothing said about "out of date".
- **Deep job:** crawl-check passes the risk in the job's `home` json; crawl-job writes it with the row. Failed / preserved rows get a separate column update.
- **Backfill:** edge function `site-risk-backfill` (admin or CRON_SECRET), UK leads with a stored crawl and no risk yet, `limit` ≤ 25 per call, 1.2 s apart, `after` cursor, `dry_run`.
- **Deploy order:** migration first (the lists select the new columns), then edge: `crawl-check`, `crawl-worker` (reaches crawl-job.ts), `site-risk-backfill`; then the SPA.
