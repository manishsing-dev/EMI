# EMIGuard 0.11 local implementation checklist

Release status **BLOCKED**. This supplements IMPLEMENTATION_VALIDATION.md. Checked items describe local work only. No hosted migrations or external payments have been made.

| Previous gap | Local changes and files | Evidence and remaining work |
| --- | --- | --- |
| Dashboard polling | 28 workspace_signals, operations_summary, admin-web/src/shared/lib/realtime.ts, main.tsx, operations.tsx | SANDBOX VERIFIED for scoped signals, totals and deduplication. Hosted reconnects, multi-tab behavior and branch freshness need integration testing. |
| Poll-only Android synchronization | 29 push_delivery, device_push, push_console, claim_push, finish_push, functions/push-dispatch, push-console.tsx, SyncWakeService.kt, DeviceSyncJobService.kt | CREDENTIALS REQUIRED. Local payload and queue tests only. Confirm token rotation, wake delivery, acknowledgement, preferences and reboot fallback on hardware. |
| Manual payments only | 30 payment_links, payment_link_console, functions/razorpay-sandbox, payments.tsx | SANDBOX VERIFIED for local signature fixtures and duplicate settlement. Merchant sandbox CREDENTIALS REQUIRED. Review ambiguous creation failures with the merchant before retrying. |
| Daily restoration code | 31 offline_restore, restoration_console, report_restoration, restoration.tsx, DevicePolicyEngine.kt | SANDBOX VERIFIED for local HMAC, expiry and replay tests. Test airplane mode, device clock changes and deferred redemption on hardware. Upgrade devices and backend together. |
| Basic returns | 32 returns, return_console, returns.tsx, new-sale-wizard.tsx | SANDBOX VERIFIED for intake, independent approval, recorded payout, repeat prevention and restock. Payout recording does not transfer money. Replacement lifecycle IMPLEMENTED — TESTING PENDING. |
| Shop-wide staff access | 33 branch_staff, branch_admin, my_branches, branch_workspace, branches.tsx, auth.tsx | SANDBOX VERIFIED for scoped collection, retry and suspension. Branch accounts use a limited workspace. Full role parity and session termination remain open. |
| Separate list controls | admin-web/src/shared/components/grid.tsx shared across payments, returns and branch views | IMPLEMENTED — TESTING PENDING for comprehensive accessibility and interaction coverage. |

## Local checks

- [x] npm test passed 56 tests against local fixtures and disposable PostgreSQL including fresh migrations through 33.
- [x] npm run build passed. Bundler directive warnings remain.
- [x] Deno checked both Edge Function entry points.
- [x] Android testDebugUnitTest, assembleDebug and lintDebug passed with 21 JVM tests, 67 lint warnings and zero lint errors. APK signature verified with apksigner. Version code 11, debug only, SHA-256 5ED894FB5C16E523150ED9F8F0FD0262FB8935C3AAD2C3630D2D56AE09854809.

## Isolated integration setup

Apply migrations in order to an isolated Supabase project. Verify RLS with separate shop and branch identities and confirm both signal tables are in the Realtime publication. Use disposable accounts and agreements. Sandbox captures write to that project's ledger.

- [ ] Configure Android build variables EMIGUARD_FIREBASE_APP_ID, EMIGUARD_FIREBASE_API_KEY, EMIGUARD_FIREBASE_PROJECT_ID and EMIGUARD_FIREBASE_SENDER_ID from [Firebase setup](https://firebase.google.com/docs/android/setup). Rebuild. Store FIREBASE_SERVICE_ACCOUNT and PUSH_DISPATCH_SECRET (at least 32 characters) in Edge secrets. Configure Vault emiguard_push_endpoint and emiguard_push_secret for supabase/install-push-worker.sql. Check [FCM authentication](https://firebase.google.com/docs/cloud-messaging/auth-server).
- [ ] Set EMIGUARD_ENV=sandbox, STAFF_ORIGIN, RAZORPAY_SHOP_ID, RAZORPAY_TEST_KEY_ID, RAZORPAY_TEST_KEY_SECRET, RAZORPAY_TEST_ACCOUNT_ID and RAZORPAY_TEST_WEBHOOK_SECRET on the server. Register /functions/v1/razorpay-sandbox/webhook and verify [webhook signatures](https://razorpay.com/docs/webhooks/validate-test/). Keep production data separate.
- [ ] Both functions use application-level authentication for non-JWT callers. Test missing and invalid worker secrets, merchant signatures and owner sessions before enabling traffic. Keep service credentials out of app and portal builds.

## Outstanding work

- [ ] PhonePe, Paytm, provider refunds, return photographs and outstanding EMI adjustments.
- [ ] Full device editing, transfers, release recovery and provider confirmation. EXTERNAL APPROVAL REQUIRED for real restrictions. Keep simulation enabled.
- [ ] Live OTP, SMTP, integration health screens, session administration, granular permission editor, consent and privacy requests.
- [ ] Finish portal and Android redesign, dialog and grid rollout, archive coverage, performance measurements and full lifecycle tests.
- [ ] Separate production infrastructure, monitoring, backup restore drill, rollback rehearsal, release signing and explicit launch approval.
- [ ] Physical enrollment, heartbeat, synchronization, reboot, payment, simulation, restoration and release are unverified on Samsung, Xiaomi, Redmi, POCO, Vivo, iQOO, Oppo, Realme, OnePlus, Motorola, Pixel, Infinix, Tecno and other OEMs.

Browser verification passed via npm run test:browser with simulated authentication and HTTP transport. No emulator or physical device participated.

## 0.12 update

See [0.12 staging release record](RELEASE_0.12.md) for migration 34, provider settings, session revocation, Android sync and hosted checks.

## 0.13 staging update

- [x] Applied migrations 21–34 to configured Supabase project zemqoiraiiuchmfukirf after a rollback test. Supabase labels its main branch Production. This is the project designated as staging in the workspace.
- [x] Both signal tables reject anonymous reads and accept filtered Realtime subscriptions. Signed-in event delivery still needs verification.
- [x] Published the portal and checked the sign-in page at 390 and 1440 pixels. Screenshots are in docs/staging.
- [x] Registered in.emiguard.portal with emiguard-staging and built the Firebase-configured debug APK. The local google-services.json is ignored. Supply it separately for Firebase-enabled rebuilds.
- [x] Deployed integration-health and push-dispatch. The diagnostics preflight returned HTTP 200.
- [ ] Finish server credentials, worker scheduling, push delivery verification and sandbox payment deployment. Hardware and live merchant approval remain pending.

## 0.14 staging update

- [x] Published owner UPI QR on the portal. Configure the saved owner UPI ID under Settings. Both clients encode only the recipient, shop name and INR. Receipts still require manual payment verification. Razorpay ordering and its setup controls are disabled.
- [x] Android code 14 debug APK passed signature verification. 23 JVM tests and 59 Node tests passed. The browser suite passed and the published portal showed the new entry bundle at 390 and 1440 pixels.
- [x] Added scripts/configure-staging-push.ps1 for the dedicated emiguard-push sender and staging project. Its read-only preflight stopped at CLI authentication.
- [ ] Sign in locally with npx.cmd supabase login. Set GOOGLE_APPLICATION_CREDENTIALS to the dedicated sender JSON outside the repository. Run the script without parameters for preflight, then with -Apply for staging. The installer enables pg_net and pg_cron, keeps the random dispatch token in Vault, sends only its digest and the sender credential to Edge secrets, and installs the queue trigger and retry schedule. Do not enable other payment providers.
- [ ] Validate actual token registration, wake delivery and acknowledgement on an enrolled phone. No physical device was connected.
