# EMIGuard implementation and validation record

**Release decision — BLOCKED.** Local development changes for Shivam Electronics. The full platform request remains unfinished. No remote database was modified, no provider messages were sent and no APK was installed or published. Review focused on the changed paths, without a complete production database or repository audit.

## Delivered scope

| Feature | Previous state | Status and evidence | Limits |
| --- | --- | --- | --- |
| Device command authentication | Customer sessions could report device status and acknowledge a batch | SANDBOX VERIFIED — device credential required, legacy writer retired, stale deliveries retired, conflicting acknowledgments rejected | Bearer credentials provide no independent hardware attestation. Restriction requests expire at next poll after one hour. |
| Settlement and release | Payment or request could appear as release | SANDBOX VERIFIED — settlement, reversal before delivery, release receipt, token retirement, retry and return guard tested in PostgreSQL | Android removal requires hardware validation. Review in-flight reversals manually. No OEM acknowledgment. |
| Customer links | Setup credentials reused for borrower links | SANDBOX VERIFIED — owner MFA issues a separate, read-only 24-hour link. Replacing or revoking it does not rotate device credentials. | Customers need new links. Anyone with the link can read that statement until expiry or revocation. |
| Device portal | Requested tier and physical state could be confused | IMPLEMENTED — TESTING PENDING — latest 30 command deliveries, failure reasons, retry loading and separate request labels | Live PostgREST history and printed customer acknowledgment need integration testing. |
| Cash operations | Existing daily shop count, no shift ledger | SANDBOX VERIFIED — opening float, automatic EMI cash entries and reversals, cash refunds, expenses, signed adjustments, variance, independent owner approval and reasoned recount | An operator has one open till per shop. The till branch records where staff collect money. Entries outside shifts stay in the shop ledger. No automatic deposit allocation. A refund records cash already disbursed. Latest 50 shifts per branch, printing needs physical layout checks. |
| Archive and restore | No reversible bulk action | SANDBOX VERIFIED — owner MFA, audit reason, 100-record batches, dependency checks and sale guards for unused customers and unsold devices | No general archive for agreements, staff, branches, notifications or configuration. |
| Dashboard and dialogs | Monthly summaries and unguarded dismissals | IMPLEMENTED & VERIFIED — dashboard and sale dialog fit checks in Edge, scroll lock, Escape, sale and account navigation | Added branch and date summaries, CSV, desktop collapse, save guards and reduced motion. Export contents and every dialog were not independently tested. Refresh runs every 60 seconds on a visible hosted dashboard, not realtime subscriptions. |
| Android policy checks | Foreground policy application could clear ownership | IMPLEMENTED & VERIFIED — JVM tests cover explicit release, ownership, settlement, clock rollback and 72-hour boundary | Verification is limited to policy logic. Physical release, OS recovery, scheduler behavior and multi-OEM testing remain open. |
| Signing | No dedicated production signing guard | CREDENTIALS REQUIRED — missing credentials correctly stop preReleaseBuild | No signed production artifact. Current version metadata remains staging. |
| Commercial device management | Disabled | EXTERNAL APPROVAL REQUIRED — enforced disabled in Gradle and command acknowledgment path | Requires provider SDK, independent legal review, consent validation and physical proof. Existing thresholds are provisional. |

## Database and application changes

Migrations are under supabase/migrations. Apply in timestamp order to a disposable clone before considering staging.

- 20261222200000_daily_cash_close.sql preserves the earlier cash_close RPC and shop-wide count revisions.
- 20261222210000_verified_release.sql changes verify_device_caller, device_poll_commands, device_ack_command, derive_compliance_state and record_device_return. It adds release_receipts and lifecycle triggers. The existing control and SLA records remain available for audit.
- 20261222220000_cash_shifts.sql adds cash_shift, tills, till_events and record_till_entry.
- 20261222230000_borrower_links.sql adds manage_borrower_link and read_borrower_link. Only digests are stored for portal credentials.
- 20261222233000_archive_unused.sql adds archive_records, guard_active_record, archived_at fields and snapshot support.

Web files in admin-web include main.tsx, model.ts, hosted.ts, style.css, new-sale-wizard.tsx, device-financing.tsx, command-history.tsx, portfolio-pulse.tsx, cash-close.tsx, shifts.tsx and archive.tsx. Customer statement and release receipt changes are in customer-web/portal.tsx. Data derivation now groups payments, disputes and schedules by agreement before computing balances.

Android changes in android-app/src/main/java/in/emiguard/portal include CustomerActivity.kt, DevicePolicyEngine.kt, DeviceSyncJobService.kt, EmiguardDeviceAdminReceiver.kt, PortalRepository.kt and ui/EmiCustomerApp.kt. The app accepts only its configured backend origin for device synchronization. No new Android permissions. Signing configuration is in android-app/build.gradle with key file exclusions in .gitignore.

## Validation

- npm test passed 53 tests with zero failures. Fresh PGlite fixtures applied 27 migrations. Some legacy suites intentionally exercise earlier migration subsets.
- npm run build passed TypeScript and Vite. Bundler directive warnings remain.
- npm run test:browser used Edge with local demo data and simulated authentication and HTTP backed by PGlite. Scenarios cover MFA, account access, shifts, archive and restore, new sales, link replacement and revocation, collections, disputes and reversal. Dashboard and new-sale dialog widths were 360, 390, 768, 1024, 1440 and 1920 pixels.
- Android offline Gradle testDebugUnitTest, assembleDebug and lintDebug passed. The four JVM suites had 20 tests, zero failures and zero errors. Lint had 59 warnings including API-level and package visibility checks. preReleaseBuild without signing credentials failed as intended.
- Modified tests include acceptance.test.ts, auth.mjs, browser.mjs, compatibility.test.ts, manual-device-control.test.ts, phase4-enrollment.test.ts, phone-auth.test.ts and void-wrong-sale.test.ts under tests, plus Android DevicePolicyEngineTest.kt.
- adb devices returned no hardware or emulator. Existing DEVICE_COMPATIBILITY_MATRIX.md remains the hardware tracking source. No OEM compatibility was established by these runs.

## Deployment risks and work still open

1. Replace any old borrower links and treat previously shared enrollment credentials as exposed. Coordinate credential rotation with device recovery. Old clients and the new RPC rules must be tested together before rollout. The existing setup token lifetime is seven days. A renewable, device-bound production credential and verified provider reconciliation are still needed. Do not rely on token-based acknowledgments for commercial proof.
2. Test the migrations, RLS and authenticated device flows on isolated Supabase staging. Keep a verified backup and rehearse restore before rollout. Separate production infrastructure, domain, monitoring, rollback exercise and backup drill remain open.
3. The release build expects EMIGUARD_KEYSTORE, EMIGUARD_STORE_PASSWORD, EMIGUARD_KEY_ALIAS, EMIGUARD_KEY_PASSWORD, EMIGUARD_BACKEND_URL, EMIGUARD_PRODUCTION_ORIGIN and EMIGUARD_PUBLISHABLE_KEY through protected environment configuration. Never put private signing material in the repository.
4. FCM dispatch, push diagnostics, short-lived offline credential issuance and redemption, gateway orders and webhooks, provider sandbox validation, automated refunds, full return intake and replacements remain unimplemented. The current return guard protects recorded managed devices. It does not complete inventory restocking.
5. Live SMS and SMTP delivery, expanded role matrix, server-enforced branch isolation, session administration, complete Android and web redesign, full device dashboard, privacy request handling and provider configuration screens remain open. A branch filter is not an access boundary.
