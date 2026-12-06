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
- **Google warning:** Web Risk Lookup (`uris:search`) on the domain, in `_shared/site-risk-fetch.ts`. ⛔ OFF until the edge secret `GOOGLE_WEB_RISK_API_KEY` exists (no key = "not run", nothing said). Key sent in the `X-Goog-Api-Key` header. Free to 100,000 calls/month, then $0.50 per 1,000 (cloud.google.com/web-risk/pricing); one call per site check, cached 12 h per host, capped 120 per minute. The stored findings record `checks.webRisk` = clear / flagged / not_run.
- **Hidden spam (fixed 2026-12-06 after Paul's spot-check, `scripts/site-risk-spam-fixtures.ts`):** Japanese text counts from VISIBLE text only (no head, CSS, style attributes, scripts); "slot" alone is not gambling (a real term, a slot phrase or a gambling domain is needed); hidden links must go to ANOTHER domain. Of the 8 flagged, 6 were false and are clear, Crosskeys and Drive Hart still flag. Original rule: an inline-hidden block (display:none, off-screen, font-size 0…) whose own text/links carry casino / pharmacy / payday-loan / adult / counterfeit words; kana (20+ characters) on a page not declared Japanese. A hidden menu, a visible casino page, a few Japanese menu words are NOT flagged.
- **Redirect scripts:** unconditional redirect to another site, redirect to an encoded address (atob / fromCharCode / unescape), a script writing an encoded script, an instant meta refresh to another site. A redirect inside an if / function / same site is not.
- A page that blocked our check is not scanned.

## Website check page (2026-12-06, feat/site-risk-report)

One personalised screen per lead, sent as a link. `src/lib/siteCheckReport.ts` (pure; test `scripts/site-check-report.test.ts`).
- **Not a second link system:** the lead's own audit link plus `-check`: `findable.live/r/<code>-check` (or `/report/<audit id>-check`). The findable.live proxies pass the whole segment to `render-audit-report`, which strips the suffix, resolves the audit as always, counts the open the same way (same open count / view log as the report), and renders the check page instead. No findable-site change. No audit = no link.
- **Facts only:** the lines come from the lead's stored site risk (`lead_crawl_checks`), high/medium only, max 3, high first, plugins folded into one line. WordPress is said ONLY when its major number is below the current one AND it was released 3+ years ago (release-date table; 5.x yes, 6.7 beside 7.0 no); the words "no longer getting security fixes" are never used (no verified end-of-support dates). The AI line shows only when the audit's Gemini AND Google AI Overview named the business 0 times and the answers named other firms (up to 3). Nothing stored = nothing shown; with no lines and no AI line the link answers "no website check to show".
- **Look (Paul, 2026-12-06):** white printed-report page, Findable wordmark top left, "Website check · date" top right, full-width risk bar (red "High risk" / amber "Needs attention", none for low; never "urgent"), then name, What we found (High/Medium tags, AI line), 2 stats, How we fix it (4 ticks), dark call box. Business names tidied (`tidyBusinessName`: shouting names title-cased, Ltd dropped).
- **AI line trade:** `audit.business_type` is the SEARCH the lead was found with (J.L. Renovation was found under "Plumbers"), so the line shows only when the business's own name or domain carries a word of that trade (`tradeCorroborated`); otherwise it is left out.
- **Refused:** LeadFinderOS-style campaigns, paying clients, prospect-only countries, a lead with no audit.
- **Words:** never "hacked", "unhackable", "guarantee(d)", "zero downtime" (test scans the page; the file is also in `client-copy-claims.test.ts`).
- **Lead panel:** "Copy website check link" in the Site risk section, only when site risk is high or medium, Findable-style campaigns only. Uses the lead's newest non-weekly/baseline audit.
- **Deploy:** edge `render-audit-report` (reaches `siteCheckReport.ts`, `findableOffer.ts`), then the SPA. No migration.

## New leads are checked automatically (2026-12-06)

Bug: Kingsley Pike (solicitors, Chippenham) showed "Not checked". The check only ran when a lead was audited, from the call screen, by hand, or (Add Lead) when the site blocked us. Now every add that has a website queues ONE quick `crawl-check` (`src/lib/newLeadSiteCheck.ts`): Find Leads / Coverage adds (`addToOutreach`, owner and sales paths) and Add Lead. Paced 2 at a time; best effort; no message, no paid call. Not covered: CSV import and `lead-from-website` (backfill covers old leads).

## Trades added (2026-12-06)

`trades.ts`: Solicitors (aliases solicitor, law firm) and Private clinics (dental clinic, dentist, physio, aesthetics clinic and plurals; bare "clinic" is not an alias). Code list only, no migration.
