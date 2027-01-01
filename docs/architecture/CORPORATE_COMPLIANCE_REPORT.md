# Corporate compliance report: page-scoped evidence

The existing `corporate_compliance_page(company, after, exceptions)` RPC remains
the authority for report access, company membership and MFA. No grants, schema,
device commands or data collection changed.

The report is a separately maintained component. It opens on demand, binds
display and export to its exact request, aborts obsolete reads, and clears the
cursor and filter on a company switch. A failed or malformed response is
unavailable, not an empty report. The server's 51st result is a next-page
sentinel, not an export row. Previous/first-page controls, selected filter and
visible row counts make the current report scope clear. The CSV action exports
only the displayed 50 or fewer assets using the existing formula-injection-safe
CSV escaping. It does not claim a company-wide export or live device status.

## Local evidence

- Synthetic migrated PostgreSQL-compatible PGlite fixture: two companies,
  5,000 assets each; actual RPC keyset boundary, final/empty page, exceptions,
  omitted employee-code field, foreign company, AAL1, IT admin and anonymous
  denial. All prior inventory cases preserved.
- Node contract test: duplicate/malformed records, page cap, null evidence and
  explicit projection; 163 local tests passed.
- Isolated Chromium using the actual report component and Supabase client:
  current-page CSV contents and formula escaping, next/previous, exceptions,
  refresh, delayed old company response, revision denial, malformed data,
  retry, close/reopen, mobile-width overflow and no external requests.
- No live service, real employee data, handset, deployment or GitHub Actions
  run. Live provider latency and real-device compliance remain unverified.

Run `npm test` and `node tests/corporate-compliance-report-browser.mjs` with
Playwright Chromium installed, or supply `EMI_CHROMIUM_PATH` for a compatible
local Chromium binary.
