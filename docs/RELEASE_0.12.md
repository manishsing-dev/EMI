# EMIGuard 0.12 staging release record

**Production decision — BLOCKED**. This increment uses 0.11 as its baseline. No hosted schema, production account or phone was changed. The web ZIP contains static owner and customer sites for an HTTPS site root. It points to the configured staging project. It excludes migrations, worker code and credentials other than the public Supabase client key.

## Verification

| Area | Change | Result |
| --- | --- | --- |
| Settings | admin-web/src/modules/settings/pages/integrations.tsx and admin-web/src/modules/settings/integrations.css, hosted.ts, model.ts and main.tsx wire an owner form to migration 34 integration_targets. IDs can be cleared. They identify expected accounts for checks only. | SANDBOX VERIFIED for saving through browser and disposable PostgreSQL. Invalid project and cashier writes rejected. No provider private keys in this table. |
| Integration checks | supabase/functions/integration-health validates origin, configured shop and authenticated MFA owner before provider probes. | SANDBOX VERIFIED for mocked HTTP denial, missing credentials and sanitized settings. CREDENTIALS REQUIRED for Google OAuth and Razorpay test read. Neither probe confirms message delivery, a charge or reconciliation. |
| Session control | Settings can revoke the current owner's other refresh tokens through Supabase Auth. | IMPLEMENTED — TESTING PENDING. [Supabase sign-out](https://supabase.com/docs/reference/javascript/auth-signout) leaves issued access tokens valid until expiry. Individual staff session inventory and termination remain open. |
| Dashboard | admin-web/src/shared/lib/realtime.ts falls back to periodic reads on failed connections and stops on subscription or unmount. | SANDBOX VERIFIED for visibility, reconnect and cleanup. Both signal endpoints returned 404 to an anonymous read-only probe. Confirm schema and grants before relying on hosted events. |
| Android | DeviceSyncJobService.kt and EmiCustomerApp.kt add a manual sync request and last successful sync in Profile on managed phones. Partial failures retain the prior success time. | IMPLEMENTED — TESTING PENDING on hardware. Debug APK v0.12, code 12, signature verified. No connected ADB device. Push unconfigured. |
| Hosted authentication | scripts/check-hosted-readiness.mjs reads public Auth settings and checks zero-row signal requests. | Live endpoint returned HTTP 200, email enabled and phone disabled. SMS and email delivery unverified. No live account login performed. |

## Test evidence

- npm run build passed. npm test passed 57 tests including migration replay through 34. npm run test:browser passed with simulated Auth and HTTP, a disposable database and demo layout scenarios at 360, 390, 768, 1024, 1440 and 1920 pixels. Coverage varies by screen.
- Deno test in integration-health passed one isolated test without network permission. The Edge Function needs hosted verification.
- Android offline testDebugUnitTest, assembleDebug and lintDebug passed. 21 JVM tests passed, 67 lint warnings and zero errors.
- APK SHA-256 0C7DA859794662292CEF4CAD014BD874D919D7A75189991DCAC5923D4C29D927
- Portal ZIP SHA-256 0C49D46FB3DE97B5EA0AEC69B1B303E7B255281E9558BFDA23CFE8F5172C42DB

## Staging handoff

1. Verify backups and migration history on a disposable project before applying outstanding migrations in order. Rehearse restoration. Verify authenticated shop isolation, Realtime publication and revocation from two active browser sessions. Run node --env-file=.env.local scripts/check-hosted-readiness.mjs. A failing public probe needs investigation under authenticated access. Do not grant anonymous read access.
2. Deploy integration-health with STAFF_ORIGIN set to the exact portal origin and INTEGRATION_SHOP_ID set to the shop UUID. Use [Edge secrets](https://supabase.com/docs/guides/functions/secrets) and the provider variables in WORKING_CHECKLIST.md. Configure Auth Phone and custom SMTP in Supabase. Sign in with MFA and use Settings → Integrations & account security. Verify delivery using approved test recipients. Deploy the separate push worker and sandbox payment function only on isolated data.
3. Release signing in android-app/build.gradle requires EMIGUARD_KEYSTORE, EMIGUARD_STORE_PASSWORD, EMIGUARD_KEY_ALIAS, EMIGUARD_KEY_PASSWORD and explicit production backend configuration. No release key was supplied. Keep commercial control disabled until official provider approval, eligibility checks and independent review. No simulated lock or release is accepted as hardware evidence.
4. Keep production blocked pending unresolved work in WORKING_CHECKLIST.md including provider settlement and refunds, replacements, full lifecycle and role testing, archive and correction coverage, UI and modal completion, production recovery, monitoring and OEM validation. Revert the web bundle to the previous compatible build if smoke checks fail. Preserve ledger and audit rows and use reviewed forward migrations for database corrections.
