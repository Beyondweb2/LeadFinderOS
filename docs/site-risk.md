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

## Secure sites: website check link without an AI audit (2026-12-07, feat/secure-sites-pipeline)

- **No-audit link.** `lead_crawl_checks.check_code` (8 chars, same alphabet as audit short codes, which are 6, so they never clash). Minted by `lead_check_code(_lead_id)` (migration `20270103090000`, applied 2026-12-07): security definer, admin or `can_work_lead`, only for high / medium site risk, code from `gen_random_uuid()` bytes (not `random()`), EXECUTE revoked from anon (live check: anon gets "permission denied"). `render-audit-report` resolves `/r/<code>-check` before any audit lookup: same refusals (LeadFinderOS host or style, paid, prospect-only), findings from stored site risk only, no AI block, **no open counted** (an open needs an audit id). Audit-based `-check` links unchanged.
- **Copy website check link** (`SiteRiskBadge.tsx`) uses the audit code when there is one, else mints the lead code on first copy.
- **Plain English:** `plainFindings()` (`src/lib/secureSites.ts`) in the lead panel and the Outreach pill hover. High / medium lines, plugins folded, low ones only counted.
- **Outreach filters** (`SecureSitesFilters.tsx`): WordPress yes/no (unchecked site = neither), UK mobile (07) yes/no (`isPlausibleUkMobile`), Ltd / LLP only (STORED Companies House rows via `useStoredCompanyTypes`, never a lookup). Bulk Move to campaign already existed.
- Live-verified 2026-12-07: Mendip Accountancy (no audit) `/r/hzwe2b64-check?preview=1` showed its real finding; Waterlooville Driving School audit link `/r/yvca4t-check` unchanged; an unknown 8-char code gives "no longer valid" (404). Test: `scripts/secure-sites.test.ts`.

## Security finding filter + server-side scan (2026-12-07, branch feat/security-finding-filter — NOT merged / deployed until Paul OKs)
- **Security finding Yes/No** (`securityFindingState` in `src/lib/secureSites.ts`): Yes only for outdated WordPress core (medium/high), `no-https`, certificate error, hidden spam / redirect script, site down, Google Web Risk flag. NOT counted: slow, missing headers, outdated plugins, http-without-redirect, WordPress one patch behind. Unchecked lead = in neither Yes nor No. Outreach Filters → Secure sites; lead panel shows Yes/No plus a Security / SEO split. Test: `scripts/security-finding.test.ts`. Screenshots: `docs/reports/security-finding-2026-12-07/`.
- **Server-side scan** (`site-risk-backfill`, body `{scan:true}`): phases `stored` (leads with a check but no risk) → `mobile` (UK 07 leads with no check; a quick `crawl-check` each) → `rest`. 6 leads/batch (max 8), 2 at a time, the batch fires the next one itself (`EdgeRuntime.waitUntil`), `max_batches` default 2000 (cap 2500), `dry_run` supported. Passive and free; sends nothing. Live counts 2026-12-07: UK 14,174; with a website 11,371; checked 1,900; crawled-but-no-risk 309; no check row at all 9,162; unchecked with a 07 mobile 3,339.
- **Cost:** no paid call. Homepage read + wordpress.org public API are free; Google Web Risk only runs if `GOOGLE_WEB_RISK_API_KEY` exists (free to 100,000 calls/month; ~12,000 leads is far below). Supabase edge invocations are inside the plan. Estimate: £0.
- **To stop a running scan:** it ends when `max_batches` runs out, when a hand-off fails, or when the function is redeployed without `scan` support.
