# Company type — Ltd / LLP / Not found (branch `feat/company-type`, 2026-12-06, NOT merged)

Paul's brief: Find Leads and the lead panel show the company type from Companies House next to each lead, with a filter "Ltd / LLP only",
using the existing `COMPANIES_HOUSE_API_KEY` and lookup, cached so a lead is never looked up twice.

## What it is
- **Reuses everything that exists:** the `companies-house-check` edge function, the pure match in `src/lib/companiesHouse.ts`, the cache table
  `companies_house_checks` (one row per Google place id; strong 90 days, possible 30, not found 14) and the key. **No migration, no edge change.**
- **New, pure:** `src/lib/companyType.ts` — `isCompanyTypeTarget` (any UK result with a place id, with or without a website),
  `companyTypeOf` (Ltd / LLP / PLC / Other company / Possible match / Not found / Checking… / Not checked / —) and `passesCompanyTypeFilter`.
- **Find Leads (`LeadsTable.tsx`):** a "Company type" column (and a pill under the name on phones); results are looked up as they arrive through the
  existing `useCompaniesHouseChecks` runner (stored answers first, 6 lookups at a time). Filter menu → "Company type" → "Ltd / LLP only"
  (narrows the view only; "Show all" clears it; a result still being checked is not shown while it is on).
- **Lead panel (`ProspectFacts.tsx`):** a "Company" row with the same pill, from `useLeadCompaniesHouseCheck` — the stored fresh check for the lead's
  place id, else ONE lookup through the function (which serves its own cache first). Not the shared runner, so it never disturbs a Find Leads run.
- **Component:** `src/components/CompanyTypeCell.tsx`; a click shows the company, status, number, evidence and a Companies House link.

## Rules (⛔)
- **Machine match, never a fact.** Ltd / LLP / PLC only for a STRONG match on an ACTIVE company. A possible match reads "Possible match" and is NOT kept
  by "Ltd / LLP only". A limited partnership, unlimited company etc. reads "Other company". A dissolved company reads "Not found".
- **"Not found" never means "not registered"** — sole traders and companies trading under another name have no record.
- Display and filtering only: nothing here allows or blocks a call, message or campaign. Nothing writes `outreach_leads`.
- Each uncached lookup still counts against the free `site_scrape` guard (300 per hour per person); the Companies House API is free (≤ 3 requests per
  business, 600 per 5 minutes). A refusal or a busy API stops the run; the rest read "Not checked" with the reason on hover.
- **This reverses part of Paul's 2026-10-09 removal** (Business age column, filter, sort boost). Business age stays gone; only the type is back.
  `scripts/companies-house.test.ts` and `companies-house-runner.test.ts` were updated to say so.

Tests: `scripts/company-type.test.ts`.
