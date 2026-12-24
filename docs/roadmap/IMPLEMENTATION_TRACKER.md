# Safety Guard implementation tracker

Branch `feat/safety-guard-multi-tenant-saas`. Isolated hosted target `xyynsnfibnyesekavpdt`. EmiLock production and the legacy branch are outside the implementation scope.

| Work | State | Evidence / next dependency |
|---|---|---|
| Retain company identity and establish RLS boundary | Applied to staging | Migration 20261224003000 and 56 existing prerequisite migrations. |
| Hosted SQL isolation | Verified | `tests/corporate-tenant-staging.sql` and catalog check confirmed fixture rollback. |
| Authenticated HTTP, Storage and signed URLs | Verified | `tests/corporate-tenant-http.mjs` used two fictional companies, real MFA sessions and a real uploaded object. Cross-tenant REST and RPC access, unauthorized write attempts, private media signing, URL expiry and revoked membership were exercised. |
| Corporate device credentials and tenant-scoped browser workspace | Staging verified, hardware pending | Asset-bound credential HTTP tests cover cross-company ID rejection and revocation. Chrome with a staging MFA session verified tenant switching and sign-out. The Android companion reads a provider-configured identity and clears assignment state on configuration changes and refresh. |
| Platform, applications and company approval | In staging | Verification details, recorded company ownership declaration, MFA review, atomic approval, real platform totals, company suspension and reactivation are in place. Hosted email delivery, approved legal agreements, recurring billing and a separate short-lived support delegation role remain open. |
| Licensing, onboarding, inventory, employees and assignments | In staging | Expiring allocations, capacity-guarded reservations, saved onboarding steps, email-bound invitations, membership revocation, organization units, employee edits/offboarding, assignment/return and CSV inventory export. Department-scoped grants, bulk offboarding and richer asset search remain open. |
| Consent, policy, companion and managed applications | Provider validation required | Managed-config Android companion reads the scoped snapshot and acknowledges the current disclosure. Desired policies and managed app requests are recorded separately from trusted provider receipts. Real provider authorization, policy delivery, Managed Play fulfillment, provider delivery of rotated credentials and physical release remain open. |
| Reports, notifications, design system, performance and CI | In staging, partial | Scoped workspace reports, license expiry notices, private branding, support conversation workflow, recent audit activity and staging-only build definitions are in place. CI execution, hosted web publishing and broader analytics remain open. |

## Resuming in staging

- Run `tests/corporate-journey-staging.sql` against the explicit staging ref with the Supabase CLI. Its synthetic records are rolled back.
- For the HTTP suite, set `SAFETY_GUARD_HTTP_SQL_FILE` to a writable temporary path. The suite pins the staging ref, uses its publishable key, creates and removes fictional accounts and media, and temporarily limits media writes to one exact generated test path and principal. Set `SAFETY_GUARD_HTTP_BROWSER=1` for the Chrome tenant switch and sign-out test. Delete the temporary SQL file after the test.
- Use the corporate build with `?company=apply`, `?company=review`, and `?company=workspace` for registration, review and tenant workspace respectively. The review RPC requires a separate AAL2 user already authorized in the platform admin registry. Configure staged Auth site and redirect URLs and a test mail provider before testing confirmation emails in a deployed browser.
- The staging workflow builds an artifact from the feature branch with `SAFETY_GUARD_STAGING_PUBLISHABLE_KEY` configured as a staging environment variable. An artifact build does not publish the site or replace an APK.
- Treat the debug APK as a compile and test artifact. The isolated staging debug build uses a separate package and staging publishable key. Private distribution still needs authorized signing. Verify device owner setup, recovery, emergency dialing, release and certificate continuity on authorized test hardware.
- For the authenticated browser journey, also set `SAFETY_GUARD_BROWSER_JOURNEY=1`. It uses real staged MFA sessions, temporarily provisions a fictional platform reviewer and removes all created application, membership and company fixtures. For Android Enterprise handoff, see [managed companion setup](../architecture/SAFETY_GUARD_MANAGED_COMPANION.md).

## Staging migrations through 20261224005200

79 migrations present. Imported up to 100 tab-separated employee rows per request with atomic duplicate rejection. Added private device credential rotation with stale issuance rejection. Added monthly and annual fixed terms alongside custom allocations, utilization and expiry. No automatic billing. SQL tests cover viewer denials, import rollback, rotation and release. Authenticated Chrome checked import, annual seat allocation and the last available seat becoming reserved. HTTP and cache tests passed. Cleanup confirmed zero staging users, companies and objects.

## Staging migration 20261224005300

Case diagnostics now restrict access to a requesting MFA platform reviewer with explicit company support approval for 15 minutes. Access covers counts only. SQL passed for pre-approval denial, reviewer self-approval denial, viewer denial, approved counts, revocation, expiry and case closure. Each action writes an activity entry. Broader delegated access remains unavailable. Employee page CSV and searchable assignment choices are wired into the corporate workspace.

The isolated Android package uses a standalone manifest, scoped transport and companion-only sources. Staging debug build, lint, the named JVM companion test and APK inspection passed. One Gradle version warning remains. Debug APK SHA-256 1ADA66D34A5201DD017C36292673E840769043BF6CFFED4580975B2FE445B7A8. No Play publishing, device enrollment or physical verification performed.
Final Chrome run passed employee import/export, filtered assignment, annual allocation and utilization, support request, approval, counts and revocation, responsive layout at eight widths, tenant switching and sign-out. Authenticated HTTP checks passed. Staging had 80 migrations and zero companies, users, media objects and support cases after cleanup.

## Staging migrations 05400 through 05800

- Directory profiles and read grants allow one branch or department per active viewer. Changes of role or revocation clear the grant. Direct SaaS table reads are restricted. The scoped directory masks email and phone. Bulk offboarding validates and locks the whole selection before returning assignments.
- Manual license extensions and seat changes require a reviewer, an expected revision and a reason. Active bound and reserved seats establish a minimum capacity. This is entitlement administration without payment processing.
- Compliance pages include latest policy evidence and current disclosure acceptance. Inventory search covers names, branches, employee IDs and asset tags, with state filters and a 25-row cursor. History exposes at most 50 recent assignments under both employee and asset permissions.
- Managed app evidence requires a private integration with verified device and provider reference. The snapshot includes the current matched provider receipt, company accent and server check timestamp. Live provider delivery remains external.
- Staging SQL passed directory scopes, hidden contacts, role denials, batch rollback, stale allocation rejection, renewal, inventory, synthetic policy/application evidence and report checks. The first authenticated Chrome run passed profiles and batch offboarding. Additional browser coverage is in progress.

## Staging migrations 05900 through 10100

Daily/weekly fleet archives, operational workspace alerts, current registration agreement receipts, and independently reviewed additional seat requests are wired to staging. SQL passed report generation and cancellation, stale document rejection, duplicate seat request rejection and approved allocation. The hosted cron job is enabled. Embedded regression testing exercises the same report generation without requiring the hosted extension. The corporate web route uses design tokens, compact navigation, theme selection and responsive layouts. The Node suite passed all 126 tests and the isolated staging web build passed.

Final staging verification passed the complete browser journey for two fictional companies with separate MFA principals. It included versioned acceptance, approval, license renewal, employee import and batch offboarding, return and reassignment, reservations, compliance export, scheduled report generation, additional seats and support grant revocation. Authenticated HTTP isolation, private storage, signed URL expiration, seat concurrency and cache checks passed. Staging confirmed zero users, companies, storage objects, saved reports and seat requests after cleanup. The cron job was enabled at verification time. The scheduling path generated snapshots immediately, and the first timer-driven execution had yet to be observed.
