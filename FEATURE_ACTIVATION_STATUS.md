# EMIGuard — Feature Activation Status

Generated from actual repository inspection, code updates, web builds, and executed automated tests. No production restriction flag was flipped to `true`, no security guard was weakened, and no unexecuted Android build, Deno test, live backend probe, or physical-device check is reported as passed.

## Allowed Statuses
- `WORKING_VERIFIED` — Implemented, connected, and verified by executed automated test or build in this environment.
- `ENABLED_NOT_VERIFIED` — Flag or code enabled, but requires missing tool, credential, hosted service, or physical handset to verify end-to-end.
- `IMPLEMENTATION_INCOMPLETE` — Partial implementation exists; client or backend wiring is incomplete.
- `EXTERNAL_AUTHORIZATION_REQUIRED` — Intentionally gated pending signed Google DLC (Globetek/Trustonic) or OEM financing approval.
- `CONFIGURATION_MISSING` — Ready in code, but required environment variables, signing keys, or Firebase/Supabase configs are absent.
- `DISABLED_BY_DESIGN` — Deliberately blocked for policy, safety, or privacy compliance.

---

## Environment & Tooling Verification Summary

| Check / Tool | Actual Result |
| --- | --- |
| Node.js (`v22.24.0`) | Available |
| Java / `ANDROID_HOME` / `~/.gradle` | Not installed / unset — Android APK builds & Gradle tests blocked |
| Deno | Not installed — `deno test` for Edge Functions blocked |
| `.git` directory | Absent — cannot commit verified changes to `production` branch |
| `.env.local` / `android-app/google-services.json` / `EMIGUARD_KEYSTORE` | Absent / unset — hosted Supabase, Firebase FCM & release signing blocked |
| `node scripts/generate-restriction-flags.mjs --check` | **Passed** (`OK: generated restriction flags match config/device-restriction-config.json`) |
| `node scripts/check-secrets.mjs` | **Passed** (238 files scanned, 0 violations) |
| `node scripts/check-design-tokens.mjs` | **Passed** (72 files scanned, 0 violations) |
| `node scripts/staging-functions.mjs` | **Passed** (bundles `integration-health`, `razorpay-sandbox`, `push-dispatch`, `sign-restore-code`) |
| `npm run build:demo` | **Passed** (`dist-demo/` built in 1.11s) |
| `EMIGUARD_ALLOW_UNCONFIGURED_BUILD=true npm run build` | **Passed** (`dist/` compiled in 712ms; env vars absent so runtime backend connection is unverified) |
| Automated Node tests (`tests/*.test.ts`, executed per-file) | **28/31 files passed** (`acceptance`, `access`, `capability-guards`, `compatibility`, `core`, `device-financing`, `enrollment-lifecycle`, `feature-flag-docs`, `gateway`, `guarantors`, `manual-device-control`, `money-input`, `new-sale`, `p0-hardening`, `phase2-compliance`, `phase4-enrollment`, `phone-auth`, `push`, `qa-device-matrix`, `realtime`, `redesign-lifecycle`, `sale-timeline`, `sale-utils`, `secret-scanner`, `security-hardening`, `session-safety`, `void-inventory-data`, `void-wrong-sale`); **3/31 files failed** (`family-guard.test.ts` 1 pass / 1 fail, `family-guard-phase2.test.ts` 0/1, `family-guard-phase3.test.ts` 0/1 — missing Family Guard SQL migrations) |

## Code Changes Applied in This Run

1. **`android-app/src/main/java/in/emiguard/portal/DevicePolicyEngine.kt:146`** — Changed `buildEnforcementPlan` default parameter `realRestrictionsEnabled: Boolean = true` → `false` so all policy entry points fail closed by default (matching `evaluateCommandPlan` and the doc comment). Callers intending active staging enforcement must pass `true` explicitly.
2. **`scripts/staging-functions.mjs:3`** — Added `"sign-restore-code"` so all 4 Supabase Edge Functions (`integration-health`, `razorpay-sandbox`, `push-dispatch`, `sign-restore-code`) are validated and bundled cleanly by the staging bundler.
3. **`FEATURE_FLAG_COMMAND_REFERENCE.md:26,1064-1065`** — Synced documentation to reflect both changes above.

---

## Feature-by-Feature Activation Matrix

### 1. Core Financing, Registration & Dashboards

- **FEATURE NAME:** Customer Registration
  - **SOURCE FILE:** `admin-web/`, `supabase/migrations/`
  - **PREVIOUS FLAG VALUE:** Always enabled (no toggle)
  - **CURRENT FLAG VALUE:** Always enabled
  - **IMPLEMENTATION STATUS:** `WORKING_VERIFIED`
  - **BACKEND STATUS:** Tested on PGlite migrations; hosted Supabase unverified
  - **BUILD STATUS:** Web demo & unconfigured prod web built; Android APK blocked (no Java/SDK)
  - **TEST RESULT:** Passed (`tests/acceptance.test.ts`, `tests/new-sale.test.ts`, `tests/guarantors.test.ts`)
  - **PHYSICAL VERIFICATION:** Not executed
  - **EXTERNAL DEPENDENCIES:** `.env.local` (`VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`) for live deployment
  - **REMAINING BLOCKER:** Live Supabase credentials not present in container

- **FEATURE NAME:** Smartphone Registration & Inventory Integration
  - **SOURCE FILE:** `admin-web/`, `supabase/migrations/`
  - **PREVIOUS FLAG VALUE:** Always enabled
  - **CURRENT FLAG VALUE:** Always enabled
  - **IMPLEMENTATION STATUS:** `WORKING_VERIFIED`
  - **BACKEND STATUS:** Tested on PGlite migrations (`void-inventory-data`, `void-wrong-sale`)
  - **BUILD STATUS:** Web builds passed
  - **TEST RESULT:** Passed (`tests/void-inventory-data.test.ts`, `tests/void-wrong-sale.test.ts`, `tests/new-sale.test.ts`)
  - **PHYSICAL VERIFICATION:** Not executed
  - **EXTERNAL DEPENDENCIES:** Hosted Supabase environment
  - **REMAINING BLOCKER:** Live Supabase credentials absent

- **FEATURE NAME:** Financing Agreements & Server-Side EMI Calculations
  - **SOURCE FILE:** `supabase/migrations/`, `admin-web/`
  - **PREVIOUS FLAG VALUE:** Always enabled (server-authoritative integer paise)
  - **CURRENT FLAG VALUE:** Always enabled
  - **IMPLEMENTATION STATUS:** `WORKING_VERIFIED`
  - **BACKEND STATUS:** Tested on PGlite migrations
  - **BUILD STATUS:** Web builds passed
  - **TEST RESULT:** Passed (`tests/core.test.ts`, `tests/money-input.test.ts`, `tests/sale-utils.test.ts`, `tests/sale-timeline.test.ts`, `tests/acceptance.test.ts`)
  - **PHYSICAL VERIFICATION:** Not executed
  - **EXTERNAL DEPENDENCIES:** None for calculation logic; Supabase for live storage
  - **REMAINING BLOCKER:** None for code/tests

- **FEATURE NAME:** Payment Recording & Synchronization
  - **SOURCE FILE:** `admin-web/`, `supabase/migrations/`, `customer-web/`
  - **PREVIOUS FLAG VALUE:** Always enabled
  - **CURRENT FLAG VALUE:** Always enabled
  - **IMPLEMENTATION STATUS:** `WORKING_VERIFIED`
  - **BACKEND STATUS:** Tested on PGlite migrations
  - **BUILD STATUS:** Web builds passed
  - **TEST RESULT:** Passed (`tests/acceptance.test.ts`, `tests/realtime.test.ts`, `tests/redesign-lifecycle.test.ts`)
  - **PHYSICAL VERIFICATION:** Not executed
  - **EXTERNAL DEPENDENCIES:** Hosted Supabase Realtime for cross-device live sync
  - **REMAINING BLOCKER:** Live Supabase credentials absent

- **FEATURE NAME:** Admin Dashboard & Customer Dashboard (Web)
  - **SOURCE FILE:** `admin-web/`, `customer-web/`, `index.html`, `customer-web/index.html`
  - **PREVIOUS FLAG VALUE:** Always enabled (`demo` vs connected mode)
  - **CURRENT FLAG VALUE:** Always enabled
  - **IMPLEMENTATION STATUS:** `WORKING_VERIFIED`
  - **BACKEND STATUS:** Demo PGlite embedded; connected build requires Supabase env vars
  - **BUILD STATUS:** Both `npm run build:demo` and `EMIGUARD_ALLOW_UNCONFIGURED_BUILD=true npm run build` passed
  - **TEST RESULT:** Passed (`tests/session-safety.test.ts`, `tests/redesign-lifecycle.test.ts`)
  - **PHYSICAL VERIFICATION:** Not executed in browser this turn
  - **EXTERNAL DEPENDENCIES:** `.env.local` for connected production build
  - **REMAINING BLOCKER:** `.env.local` missing for live connected web build

### 2. QR Enrollment, Auth & Notifications

- **FEATURE NAME:** Secure QR Generation, Scanning & Account Linking
  - **SOURCE FILE:** `admin-web/`, `customer-web/`, `android-app/src/`, `supabase/migrations/`
  - **PREVIOUS FLAG VALUE:** Always enabled (single-use, expiring, backend-validated)
  - **CURRENT FLAG VALUE:** Always enabled
  - **IMPLEMENTATION STATUS:** `WORKING_VERIFIED`
  - **BACKEND STATUS:** Verified on PGlite (`enrollment-lifecycle`, `phase4-enrollment`)
  - **BUILD STATUS:** Web builds passed; Android APK blocked (no Java/SDK)
  - **TEST RESULT:** Passed (`tests/enrollment-lifecycle.test.ts`, `tests/phase4-enrollment.test.ts`, `tests/capability-guards.test.ts`)
  - **PHYSICAL VERIFICATION:** Not executed (camera QR scan requires physical handset)
  - **EXTERNAL DEPENDENCIES:** Android SDK/Java + physical handset + hosted Supabase
  - **REMAINING BLOCKER:** Camera/handset verification blocked in headless container

- **FEATURE NAME:** Authentication, RBAC & Session Security
  - **SOURCE FILE:** `admin-web/src/shared/lib/hosted.ts`, `android-admin/src/main/java/in/emiguard/admin/AdminSession.kt`, `supabase/migrations/20261223002000_security_hardening_and_indexes.sql`
  - **PREVIOUS FLAG VALUE:** Strict AAL2/RBAC/revocation enabled
  - **CURRENT FLAG VALUE:** Strict AAL2/RBAC/revocation enabled
  - **IMPLEMENTATION STATUS:** `WORKING_VERIFIED`
  - **BACKEND STATUS:** Verified on PGlite
  - **BUILD STATUS:** Web builds passed; Android APK blocked
  - **TEST RESULT:** Passed (`tests/access.test.ts`, `tests/security-hardening.test.ts`, `tests/p0-hardening.test.ts`, `tests/session-safety.test.ts`)
  - **PHYSICAL VERIFICATION:** Not executed
  - **EXTERNAL DEPENDENCIES:** Hosted Supabase Auth
  - **REMAINING BLOCKER:** Live auth verification requires Supabase credentials

- **FEATURE NAME:** Phone OTP Readiness
  - **SOURCE FILE:** `tests/phone-auth.test.ts`, `supabase/migrations/`
  - **PREVIOUS FLAG VALUE:** Configured in schema/tests; SMS provider external
  - **CURRENT FLAG VALUE:** Unchanged
  - **IMPLEMENTATION STATUS:** `CONFIGURATION_MISSING`
  - **BACKEND STATUS:** Schema/flow tests passed on PGlite
  - **BUILD STATUS:** Web builds passed
  - **TEST RESULT:** Passed (`tests/phone-auth.test.ts`)
  - **PHYSICAL VERIFICATION:** Not executed
  - **EXTERNAL DEPENDENCIES:** SMS OTP provider configured in hosted Supabase Auth
  - **REMAINING BLOCKER:** External SMS provider credentials absent

- **FEATURE NAME:** Firebase Cloud Messaging (FCM) Wake & Push Notifications
  - **SOURCE FILE:** `supabase/functions/push-dispatch/index.ts`, `android-app/src/`
  - **PREVIOUS FLAG VALUE:** Requires `FIREBASE_SERVICE_ACCOUNT`, `PUSH_DISPATCH_SHA256`/`PUSH_DISPATCH_SECRET`, `google-services.json`
  - **CURRENT FLAG VALUE:** Unchanged
  - **IMPLEMENTATION STATUS:** `CONFIGURATION_MISSING`
  - **BACKEND STATUS:** Bundled cleanly via `scripts/staging-functions.mjs`; Deno runtime absent
  - **BUILD STATUS:** Edge Function bundle passed; Android APK blocked
  - **TEST RESULT:** Passed (`tests/push.test.ts`); Deno & live delivery not executed
  - **PHYSICAL VERIFICATION:** Not executed
  - **EXTERNAL DEPENDENCIES:** `android-app/google-services.json`, `FIREBASE_SERVICE_ACCOUNT`, `PUSH_DISPATCH_SECRET`, Deno
  - **REMAINING BLOCKER:** Firebase project config and push dispatch secrets missing

### 3. Device Lifecycle, Recovery & Control

- **FEATURE NAME:** Device Heartbeat & Status Sync
  - **SOURCE FILE:** `android-app/src/main/java/in/emiguard/portal/DeviceSyncJobService.kt`, `supabase/migrations/`
  - **PREVIOUS FLAG VALUE:** Enabled for enrolled devices
  - **CURRENT FLAG VALUE:** Enabled (with `buildEnforcementPlan` now failing closed to `false`)
  - **IMPLEMENTATION STATUS:** `ENABLED_NOT_VERIFIED`
  - **BACKEND STATUS:** SQL RPCs verified on PGlite (`device-financing`, `qa-device-matrix`)
  - **BUILD STATUS:** Android build blocked (no Java/SDK)
  - **TEST RESULT:** Passed (`tests/device-financing.test.ts`, `tests/qa-device-matrix.test.ts`, `tests/manual-device-control.test.ts`)
  - **PHYSICAL VERIFICATION:** Not executed
  - **EXTERNAL DEPENDENCIES:** Android SDK/Java + physical handset + hosted Supabase
  - **REMAINING BLOCKER:** No Android toolchain or test handset in container

- **FEATURE NAME:** Ring Device / Stop Ring
  - **SOURCE FILE:** `supabase/migrations/20261224002100_ring_and_location_requests.sql`, `android-app/src/main/java/in/emiguard/portal/DevicePolicyEngine.kt`
  - **PREVIOUS FLAG VALUE:** Command classification enabled
  - **CURRENT FLAG VALUE:** Unchanged
  - **IMPLEMENTATION STATUS:** `ENABLED_NOT_VERIFIED`
  - **BACKEND STATUS:** Migration & RPC tests passed on PGlite
  - **BUILD STATUS:** Android build blocked (no Java/SDK)
  - **TEST RESULT:** Passed (`tests/manual-device-control.test.ts`, `tests/qa-device-matrix.test.ts`)
  - **PHYSICAL VERIFICATION:** Not executed
  - **EXTERNAL DEPENDENCIES:** Physical Android handset + FCM/sync delivery
  - **REMAINING BLOCKER:** No Android toolchain or test handset

- **FEATURE NAME:** Customer-Consented One-Shot Location (`LOCATE_DEVICE`)
  - **SOURCE FILE:** `supabase/migrations/20261224002100_ring_and_location_requests.sql`, `admin-web/src/modules/devices/pages/device-financing.tsx`
  - **PREVIOUS FLAG VALUE:** Consent-gated one-shot only
  - **CURRENT FLAG VALUE:** Consent-gated one-shot only
  - **IMPLEMENTATION STATUS:** `ENABLED_NOT_VERIFIED`
  - **BACKEND STATUS:** Verified on PGlite (`tests/manual-device-control.test.ts`)
  - **BUILD STATUS:** Web passed; Android APK blocked
  - **TEST RESULT:** Passed (`tests/manual-device-control.test.ts`, `tests/capability-guards.test.ts`)
  - **PHYSICAL VERIFICATION:** Not executed
  - **EXTERNAL DEPENDENCIES:** Physical handset & explicit runtime location permission
  - **REMAINING BLOCKER:** No Android toolchain or test handset

- **FEATURE NAME:** Background GPS Tracking (`ACCESS_BACKGROUND_LOCATION`)
  - **SOURCE FILE:** `android-app/src/main/AndroidManifest.xml`, `supabase/migrations/` (`reject_background_location()`)
  - **PREVIOUS FLAG VALUE:** Blocked / absent
  - **CURRENT FLAG VALUE:** Blocked / absent
  - **IMPLEMENTATION STATUS:** `DISABLED_BY_DESIGN`
  - **BACKEND STATUS:** Enforced by SQL guard
  - **BUILD STATUS:** Verified absent by `tests/capability-guards.test.ts`
  - **TEST RESULT:** Passed (`tests/capability-guards.test.ts`)
  - **PHYSICAL VERIFICATION:** N/A
  - **EXTERNAL DEPENDENCIES:** None (policy prohibition)
  - **REMAINING BLOCKER:** Intentionally disabled for privacy & Play policy compliance

- **FEATURE NAME:** Device Unlock & Recovery Workflows (72h Dead-Man's Switch, Dispute Hold)
  - **SOURCE FILE:** `android-app/src/main/java/in/emiguard/portal/DevicePolicyEngine.kt`, `supabase/migrations/`
  - **PREVIOUS FLAG VALUE:** Always enabled (overrides restriction flags)
  - **CURRENT FLAG VALUE:** Always enabled (`buildEnforcementPlan` now defaults `realRestrictionsEnabled = false`)
  - **IMPLEMENTATION STATUS:** `ENABLED_NOT_VERIFIED`
  - **BACKEND STATUS:** Verified on PGlite
  - **BUILD STATUS:** Android APK blocked (Kotlin JUnit tests not executed)
  - **TEST RESULT:** JS/SQL suites passed (`tests/device-financing.test.ts`, `tests/phase2-compliance.test.ts`); Kotlin `DevicePolicyEngineTest.kt` / `DpcQaIntegrationTest.kt` not executed (no Java)
  - **PHYSICAL VERIFICATION:** Not executed
  - **EXTERNAL DEPENDENCIES:** Java/Gradle + physical handset
  - **REMAINING BLOCKER:** No Java/Android SDK in container

- **FEATURE NAME:** Permanent Financing Release (`RELEASE_DEVICE`)
  - **SOURCE FILE:** `android-app/src/main/java/in/emiguard/portal/DevicePolicyEngine.kt`, `admin-web/src/modules/devices/pages/release-wizard.tsx`, `admin-web/src/modules/devices/pages/void-wizard.tsx`
  - **PREVIOUS FLAG VALUE:** Requires zero balance (or verified void) + OS clear confirmation
  - **CURRENT FLAG VALUE:** Unchanged
  - **IMPLEMENTATION STATUS:** `ENABLED_NOT_VERIFIED`
  - **BACKEND STATUS:** Verified on PGlite
  - **BUILD STATUS:** Web passed; Android APK blocked
  - **TEST RESULT:** Passed (`tests/device-financing.test.ts`, `tests/void-wrong-sale.test.ts`)
  - **PHYSICAL VERIFICATION:** Not executed
  - **EXTERNAL DEPENDENCIES:** Physical Device Owner handset to verify `clearDeviceOwnerApp`
  - **REMAINING BLOCKER:** No Java/Android SDK or test handset

- **FEATURE NAME:** Ed25519 Offline Restore Code Signing (`sign-restore-code`)
  - **SOURCE FILE:** `supabase/functions/sign-restore-code/index.ts`, `android-app/src/main/java/in/emiguard/portal/DevicePolicyEngine.kt:95-110`
  - **PREVIOUS FLAG VALUE:** Not bundled by `scripts/staging-functions.mjs`; secret unset
  - **CURRENT FLAG VALUE:** Now bundled by `scripts/staging-functions.mjs`; secret unset
  - **IMPLEMENTATION STATUS:** `IMPLEMENTATION_INCOMPLETE`
  - **BACKEND STATUS:** Server signer bundled cleanly; requires `RESTORE_SIGNING_PRIVATE_KEY`
  - **BUILD STATUS:** Edge Function bundle passed
  - **TEST RESULT:** Not executed (no Deno / no signing key)
  - **PHYSICAL VERIFICATION:** Not executed
  - **EXTERNAL DEPENDENCIES:** `RESTORE_SIGNING_PRIVATE_KEY` secret + Android client Ed25519 verifier (current client verifies HMAC-SHA256 `EMIGUARD-RESTORE-1` for API 26–32)
  - **REMAINING BLOCKER:** Client-side Ed25519 verification & server private key missing

- **FEATURE NAME:** Staging Device Restriction Profile (`profiles.staging.*`)
  - **SOURCE FILE:** `config/device-restriction-config.json`, `supabase/generated/restriction_flags.sql`, `android-app/build.gradle`
  - **PREVIOUS FLAG VALUE:** `true` (staging lab only)
  - **CURRENT FLAG VALUE:** `true` (staging lab only)
  - **IMPLEMENTATION STATUS:** `ENABLED_NOT_VERIFIED`
  - **BACKEND STATUS:** Generator synced (`--check` passed); SQL helper functions unused in migrations
  - **BUILD STATUS:** Android staging APK blocked (no Java/SDK)
  - **TEST RESULT:** Passed (`tests/capability-guards.test.ts`, `tests/feature-flag-docs.test.ts`)
  - **PHYSICAL VERIFICATION:** Not executed
  - **EXTERNAL DEPENDENCIES:** Java/Android SDK + authorized lab test handset
  - **REMAINING BLOCKER:** No Android toolchain or lab handset

- **FEATURE NAME:** Production Device Restrictions — Partial Lock, Full Lock, Lock Task Mode, Device Owner Consumer Financing, Provider-Confirmed Status (`profiles.production.*`)
  - **SOURCE FILE:** `config/device-restriction-config.json`, `android-app/src/main/java/in/emiguard/portal/DevicePolicyEngine.kt`
  - **PREVIOUS FLAG VALUE:** `false`
  - **CURRENT FLAG VALUE:** `false` (intentionally kept `false`)
  - **IMPLEMENTATION STATUS:** `EXTERNAL_AUTHORIZATION_REQUIRED`
  - **BACKEND STATUS:** DPD 30/60, notice, dispute hold & zero-balance gates enforced
  - **BUILD STATUS:** Android release APK blocked (no Java/SDK/keystore)
  - **TEST RESULT:** Guard tests passed (`tests/capability-guards.test.ts`, `tests/device-financing.test.ts`)
  - **PHYSICAL VERIFICATION:** Not executed (must not be run on consumer devices without approval)
  - **EXTERNAL DEPENDENCIES:** Signed Google Device Lock Controller (Globetek / Trustonic) or authorized OEM financing contract + official SDK/API credentials
  - **REMAINING BLOCKER:** No authorized commercial financing provider contract or credentials

- **FEATURE NAME:** Managed Device Test Provider (`ManagedDeviceTestProvider`)
  - **SOURCE FILE:** `android-app/src/test/java/in/emiguard/portal/DpcQaIntegrationTest.kt`
  - **PREVIOUS FLAG VALUE:** Test-only (`isAuthorizedForConsumerFinancing = false`)
  - **CURRENT FLAG VALUE:** Test-only (`isAuthorizedForConsumerFinancing = false`)
  - **IMPLEMENTATION STATUS:** `DISABLED_BY_DESIGN`
  - **BACKEND STATUS:** N/A (consumer financing always rejected)
  - **BUILD STATUS:** Kotlin JUnit not executed (no Java)
  - **TEST RESULT:** Guard verified statically
  - **PHYSICAL VERIFICATION:** Not executed
  - **EXTERNAL DEPENDENCIES:** None (lab-only safety class)
  - **REMAINING BLOCKER:** Intentionally disabled for consumer financing

### 4. Payments, Health, Audit & Optional Modules

- **FEATURE NAME:** Razorpay Sandbox Payment Links (`razorpay-sandbox`)
  - **SOURCE FILE:** `supabase/functions/razorpay-sandbox/index.ts`
  - **PREVIOUS FLAG VALUE:** `ENABLE_RAZORPAY_SANDBOX !== "true"` (disabled)
  - **CURRENT FLAG VALUE:** Disabled (env var absent)
  - **IMPLEMENTATION STATUS:** `CONFIGURATION_MISSING`
  - **BACKEND STATUS:** Bundled cleanly via `scripts/staging-functions.mjs`
  - **BUILD STATUS:** Bundle passed
  - **TEST RESULT:** Passed (`tests/gateway.test.ts`); Deno & live sandbox webhook not executed
  - **PHYSICAL VERIFICATION:** Not executed
  - **EXTERNAL DEPENDENCIES:** `ENABLE_RAZORPAY_SANDBOX`, `RAZORPAY_SHOP_ID`, `RAZORPAY_TEST_KEY_ID`, `RAZORPAY_TEST_KEY_SECRET`, `RAZORPAY_TEST_ACCOUNT_ID`, `RAZORPAY_TEST_WEBHOOK_SECRET`, `EMIGUARD_ENV=sandbox`
  - **REMAINING BLOCKER:** Razorpay sandbox secrets absent

- **FEATURE NAME:** Integration Health Endpoint (`integration-health`)
  - **SOURCE FILE:** `supabase/functions/integration-health/index.ts`
  - **PREVIOUS FLAG VALUE:** Requires `STAFF_ORIGIN` & `INTEGRATION_SHOP_ID`
  - **CURRENT FLAG VALUE:** Unchanged
  - **IMPLEMENTATION STATUS:** `CONFIGURATION_MISSING`
  - **BACKEND STATUS:** Bundled cleanly via `scripts/staging-functions.mjs`
  - **BUILD STATUS:** Bundle passed
  - **TEST RESULT:** Deno handler test not executed (Deno absent)
  - **PHYSICAL VERIFICATION:** N/A
  - **EXTERNAL DEPENDENCIES:** Deno + deployed Supabase Edge Function env vars
  - **REMAINING BLOCKER:** Deno runtime and hosted Supabase env absent

- **FEATURE NAME:** Audit Logging & Compliance Controls
  - **SOURCE FILE:** `supabase/migrations/`, `tests/phase2-compliance.test.ts`, `tests/security-hardening.test.ts`
  - **PREVIOUS FLAG VALUE:** Always enabled
  - **CURRENT FLAG VALUE:** Always enabled
  - **IMPLEMENTATION STATUS:** `WORKING_VERIFIED`
  - **BACKEND STATUS:** Verified on PGlite migrations
  - **BUILD STATUS:** Web passed
  - **TEST RESULT:** Passed (`tests/phase2-compliance.test.ts`, `tests/security-hardening.test.ts`, `tests/compatibility.test.ts`, `tests/secret-scanner.test.ts`)
  - **PHYSICAL VERIFICATION:** Not executed
  - **EXTERNAL DEPENDENCIES:** Hosted Supabase for live audit trail
  - **REMAINING BLOCKER:** None for code/tests

- **FEATURE NAME:** Optional Family Guard Module (Test Suite Only)
  - **SOURCE FILE:** `tests/family-guard.test.ts`, `tests/family-guard-phase2.test.ts`, `tests/family-guard-phase3.test.ts`
  - **PREVIOUS FLAG VALUE:** Migrations absent from `supabase/migrations/`
  - **CURRENT FLAG VALUE:** Migrations absent from `supabase/migrations/`
  - **IMPLEMENTATION STATUS:** `IMPLEMENTATION_INCOMPLETE`
  - **BACKEND STATUS:** Missing SQL migrations (`fg_create_family`, Phase 2, Phase 3)
  - **BUILD STATUS:** N/A (not wired into core EMI flow)
  - **TEST RESULT:** **Failed** (`family-guard.test.ts` 1/2 passed, `family-guard-phase2.test.ts` 0/1 passed, `family-guard-phase3.test.ts` 0/1 passed)
  - **PHYSICAL VERIFICATION:** Not executed
  - **EXTERNAL DEPENDENCIES:** Decision on whether Family Guard migrations belong in this branch
  - **REMAINING BLOCKER:** Missing Family Guard SQL migrations

---

## Remaining External Blockers (Honest Summary)
1. **Commercial Device Management Authorization:** No signed Google Device Lock Controller (Globetek / Trustonic) or authorized OEM financing SDK/credentials. Production lock flags must remain `false`.
2. **Android Build & Test Toolchain:** `java`, `ANDROID_HOME`, `~/.gradle`, `android-app/google-services.json`, and `EMIGUARD_KEYSTORE` are absent in this container.
3. **Deno & Edge Function Secrets:** `deno` is absent; hosted Supabase, Firebase (`FIREBASE_SERVICE_ACCOUNT`), `PUSH_DISPATCH_SECRET`, `RESTORE_SIGNING_PRIVATE_KEY`, and Razorpay sandbox secrets are unset.
4. **Client-Side Ed25519 Verifier:** `supabase/functions/sign-restore-code/index.ts` is ready and bundled, but Android `DevicePolicyEngine.restorationDeadline` still verifies HMAC-SHA256 (`EMIGUARD-RESTORE-1`) for API 26–32 compatibility.
5. **Family Guard Migrations Missing:** 3 optional `tests/family-guard*.test.ts` files fail because their SQL migrations are not present in `supabase/migrations/`.
6. **Git Repository Metadata Absent:** No `.git` directory exists in this workspace, so changes cannot be committed to the `production` branch from here.
