# EMIGuard — Feature Flag Command Reference (Windows PowerShell)

- **Repository:** `https://github.com/manishsing-dev/EMI.git`
- **Branch:** `production`
- **Scope:** Exact, copy-paste Windows PowerShell commands for managing every existing feature flag and environment gate in this repository.
- **Safety:** No production configuration was modified and nothing was deployed. Setting a Boolean alone never activates unsupported functionality, Device Owner requirements, or missing provider approvals.

---

## Global Utility Commands (JSON, Generator, Builds, Verification, Revert)

```powershell
# Regenerate Kotlin + SQL after editing config/device-restriction-config.json
node scripts/generate-restriction-flags.mjs

# Verify config JSON, EmiguardFeatureFlags.kt, and supabase/generated/restriction_flags.sql are synced
node scripts/generate-restriction-flags.mjs --check

# Admin Web & Customer Web production build
npm run build

# Admin Web & Customer Web demo-mode build (local sample data only)
npm run build:demo

# Customer Android debug APK (defaults to EMIGUARD_PROFILE=production)
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/build-android.ps1 -Mode debug

# Customer Android signed release APK + AAB (requires prod origin + permanent keystore env vars)
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/build-android.ps1 -Mode release

# Admin Android debug APK
node scripts/build-admin-android.mjs debug

# Admin Android signed release APK + AAB (requires EMIGUARD_ADMIN_PRODUCTION_URL/KEY + keystore)
node scripts/build-admin-android.mjs release

# Full guard / security / lint verification suite
node scripts/generate-restriction-flags.mjs --check; node scripts/check-secrets.mjs; node scripts/check-design-tokens.mjs; npm run lint; node --test tests/capability-guards.test.ts tests/manual-device-control.test.ts tests/security-hardening.test.ts

# Revert any local edits to restriction config and regenerate synced outputs
git checkout -- config/device-restriction-config.json android-app/src/main/java/in/emiguard/portal/EmiguardFeatureFlags.kt supabase/generated/restriction_flags.sql
node scripts/generate-restriction-flags.mjs --check
```

---

## GROUP A — Ordinary Application Features (Can Be Enabled Immediately)

No external Google DLC / OEM financing-provider authorization is required.

---

FEATURE: `PUSH_CONFIGURED` (Firebase Cloud Messaging wake & notifications)
FILE: `android-app/build.gradle`
LINE: 108
CURRENT VALUE: `true` (when local `android-app/google-services.json` is present)
ENABLE COMMAND:
```powershell
# Option 1: place google-services.json (containing package in.emiguard.portal) at android-app/google-services.json
# Option 2: set all four env vars (must belong to same Firebase project)
$env:EMIGUARD_FIREBASE_APP_ID = "1:<PROJECT_NUMBER>:android:<APP_ID>"
$env:EMIGUARD_FIREBASE_API_KEY = "<FIREBASE_ANDROID_API_KEY>"
$env:EMIGUARD_FIREBASE_PROJECT_ID = "<FIREBASE_PROJECT_ID>"
$env:EMIGUARD_FIREBASE_SENDER_ID = "<PROJECT_NUMBER>"
```
DISABLE COMMAND:
```powershell
Remove-Item Env:EMIGUARD_FIREBASE_APP_ID, Env:EMIGUARD_FIREBASE_API_KEY, Env:EMIGUARD_FIREBASE_PROJECT_ID, Env:EMIGUARD_FIREBASE_SENDER_ID -ErrorAction SilentlyContinue
# And move/remove android-app/google-services.json before building
```
BUILD COMMAND:
```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/build-android.ps1 -Mode debug
```
TEST COMMAND:
```powershell
Select-String -Path "android-app/build/generated/source/buildConfig/debug/in/emiguard/portal/BuildConfig.java" -Pattern "PUSH_CONFIGURED"
Push-Location android-app; .\gradlew.bat --no-daemon testDebugUnitTest --tests "in.emiguard.portal.SyncWakeTest"; Pop-Location
```
DEPENDENCIES: Firebase Android app matching `in.emiguard.portal` (production `release` rejects project IDs containing `staging`). Server-side delivery also requires `push-dispatch` secrets (`FIREBASE_SERVICE_ACCOUNT`, `PUSH_DISPATCH_SECRET` or `PUSH_DISPATCH_SHA256`).
STATUS: Operational locally; production requires non-staging Firebase project.

---

FEATURE: `VITE_SUPABASE_URL` / `VITE_SUPABASE_PUBLISHABLE_KEY` (Connected Web Mode vs Demo Mode)
FILE: `vite.config.ts` / `admin-web/main.tsx`
LINE: `vite.config.ts:5-10`, `admin-web/main.tsx:2903-2905`
CURRENT VALUE: Configured via `.env.local` (staging ref `zemqoiraiiuchmfukirf`)
ENABLE COMMAND:
```powershell
$env:VITE_SUPABASE_URL = "https://<YOUR_PROJECT_REF>.supabase.co"
$env:VITE_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_<YOUR_KEY>"
```
DISABLE COMMAND:
```powershell
# Switch to isolated local demo preview (no backend connection)
Remove-Item Env:VITE_SUPABASE_URL, Env:VITE_SUPABASE_PUBLISHABLE_KEY -ErrorAction SilentlyContinue
npm run build:demo
```
BUILD COMMAND:
```powershell
npm run build
```
TEST COMMAND:
```powershell
node --env-file=.env.local tests/check-env.mjs
npm run lint
```
DEPENDENCIES: Valid HTTPS origin and `sb_publishable_*` key only (never `sb_secret_*` or `service_role`). Non-demo builds throw if unset.
STATUS: Operational (staging project locally; dedicated production project required for commercial release).

---

FEATURE: `EMIGUARD_ALLOW_UNCONFIGURED_BUILD` (Allow Vite build without Supabase env vars)
FILE: `vite.config.ts`
LINE: 7
CURRENT VALUE: unset (strict — unconfigured non-demo builds fail)
ENABLE COMMAND:
```powershell
$env:EMIGUARD_ALLOW_UNCONFIGURED_BUILD = "true"
```
DISABLE COMMAND:
```powershell
Remove-Item Env:EMIGUARD_ALLOW_UNCONFIGURED_BUILD -ErrorAction SilentlyContinue
```
BUILD COMMAND:
```powershell
npm run build
```
TEST COMMAND:
```powershell
npm run typecheck
```
DEPENDENCIES: None (local compile check only — do NOT deploy an unconfigured build).
STATUS: Operational build utility.

---

FEATURE: `ring_phone` & `locate_device` in connected Admin Web (`if (!api)` guard)
FILE: `admin-web/device-financing.tsx`
LINE: 721-724
CURRENT VALUE: Enabled whenever connected (`api` present) and device has a verified heartbeat within 30 minutes
ENABLE COMMAND:
```powershell
# Already enabled on branch production when connected to Supabase (no env flag needed).
$env:VITE_SUPABASE_URL = "https://<YOUR_PROJECT_REF>.supabase.co"
$env:VITE_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_<YOUR_KEY>"
```
DISABLE COMMAND:
```powershell
# In the app UI, devices without a <=30-min heartbeat or released/revoked devices are automatically blocked by guard_assistance_request().
# To disable globally in Admin Web, restore the `!stagingProfile` guard in admin-web/device-financing.tsx lines 721-724.
```
BUILD COMMAND:
```powershell
npm run build
```
TEST COMMAND:
```powershell
node --test tests/capability-guards.test.ts tests/security-hardening.test.ts
```
DEPENDENCIES: Migration `20261224002100_ring_and_location_requests.sql` applied on backend, active non-revoked device enrollment token, heartbeat <= 30 min. Background/stealth GPS remains strictly blocked by `reject_background_location()`.
STATUS: Operational (customer-visible 30s ring + foreground consent location request notification).

---

FEATURE: `manual_control_mode` (Shop-level manual-only lock control safeguard)
FILE: `supabase/migrations/20261222180000_manual_device_control_mode.sql`
LINE: 9, 27-65
CURRENT VALUE: `true` (default on `public.shops` — overdue EMIs never auto-trigger locks)
ENABLE COMMAND:
```powershell
# Keep TRUE (default) via owner AAL2 RPC (requires staff JWT + shop UUID):
$body = '{"p_shop":"<SHOP_UUID>","p_manual_mode":true}'
Invoke-RestMethod -Method Post -Uri "$env:VITE_SUPABASE_URL/rest/v1/rpc/set_shop_manual_control_mode" -Headers @{ apikey = $env:VITE_SUPABASE_PUBLISHABLE_KEY; Authorization = "Bearer <OWNER_AAL2_JWT>"; "Content-Type" = "application/json" } -Body $body
```
DISABLE COMMAND:
```powershell
# Set FALSE only via authenticated AAL2 owner RPC (never bypasses DPD/notice/flag gates):
$body = '{"p_shop":"<SHOP_UUID>","p_manual_mode":false}'
Invoke-RestMethod -Method Post -Uri "$env:VITE_SUPABASE_URL/rest/v1/rpc/set_shop_manual_control_mode" -Headers @{ apikey = $env:VITE_SUPABASE_PUBLISHABLE_KEY; Authorization = "Bearer <OWNER_AAL2_JWT>"; "Content-Type" = "application/json" } -Body $body
```
BUILD COMMAND:
```powershell
# Runtime DB setting — no app rebuild required.
```
TEST COMMAND:
```powershell
node --test tests/manual-device-control.test.ts
```
DEPENDENCIES: Authenticated `owner` session with MFA (`aal2`) and migration `20261222180000_manual_device_control_mode.sql`.
STATUS: Operational.

---

FEATURE: `RESTORE_SIGNING_PRIVATE_KEY` (`sign-restore-code` Ed25519 offline restoration Edge Function)
FILE: `supabase/functions/sign-restore-code/index.ts`
LINE: 7, 22
CURRENT VALUE: unset (function returns HTTP `503`)
ENABLE COMMAND:
```powershell
# Requires Supabase CLI login and linked target project (do NOT commit the private key):
npx supabase secrets set RESTORE_SIGNING_PRIVATE_KEY="<PKCS8_ED25519_PEM>" STAFF_ORIGIN="https://<STAFF_WEB_ORIGIN>"
npx supabase functions deploy sign-restore-code
```
DISABLE COMMAND:
```powershell
npx supabase secrets unset RESTORE_SIGNING_PRIVATE_KEY
```
BUILD COMMAND:
```powershell
# Edge Function deploy only. Note: Android currently verifies HMAC-SHA256 (EMIGUARD-RESTORE-1) for minSdk 26.
```
TEST COMMAND:
```powershell
node --test tests/p0-hardening.test.ts tests/security-hardening.test.ts
```
DEPENDENCIES: Ed25519 PKCS#8 private key, `STAFF_ORIGIN`, Supabase Edge Function deploy approval. Client-side Ed25519 verification on API 26-32 additionally requires an approved crypto dependency (not added).
STATUS: Blocked (secret missing / undeployed; client Ed25519 verifier pending API 26-32 library decision).

---

FEATURE: `PUSH_DISPATCH_SECRET` / `FIREBASE_SERVICE_ACCOUNT` (`push-dispatch` Edge Function)
FILE: `supabase/functions/push-dispatch/index.ts`
LINE: 26, 29
CURRENT VALUE: Configured via Supabase Edge Function secrets (external to git)
ENABLE COMMAND:
```powershell
npx supabase secrets set FIREBASE_SERVICE_ACCOUNT="<SERVICE_ACCOUNT_JSON>" PUSH_DISPATCH_SECRET="<32+_CHAR_RANDOM_SECRET>"
npx supabase functions deploy push-dispatch
```
DISABLE COMMAND:
```powershell
npx supabase secrets unset PUSH_DISPATCH_SECRET FIREBASE_SERVICE_ACCOUNT
```
BUILD COMMAND:
```powershell
# Edge Function only (pair with PUSH_CONFIGURED=true on Android).
```
TEST COMMAND:
```powershell
node --test tests/push.test.ts
```
DEPENDENCIES: Firebase Admin service account JSON with `client_email`, `private_key`, `project_id`, and `PUSH_DISPATCH_SECRET` (>= 32 chars) or `PUSH_DISPATCH_SHA256` (64 hex chars).
STATUS: Operational once secrets are configured on target Supabase project.

---

FEATURE: Safety Invariants (`unlockAlwaysAllowed`, `stopRingAlwaysAllowed`, `releaseAlwaysAllowed`)
FILE: `config/device-restriction-config.json` / `android-app/src/main/java/in/emiguard/portal/EmiguardFeatureFlags.kt`
LINE: `config/device-restriction-config.json:6-8`, `EmiguardFeatureFlags.kt:11-13`
CURRENT VALUE: `true` (hardcoded `const val` invariants)
ENABLE COMMAND:
```powershell
# Always enabled — verify with:
node scripts/generate-restriction-flags.mjs --check
```
DISABLE COMMAND:
```powershell
# NOT PERMITTED — generator and tests reject setting any safety invariant to false.
```
BUILD COMMAND:
```powershell
node scripts/generate-restriction-flags.mjs --check
```
TEST COMMAND:
```powershell
node --test tests/capability-guards.test.ts
```
DEPENDENCIES: None.
STATUS: Operational (mandatory permanent invariant).

---

## GROUP B — Authorized Staging & Spare-Phone QA Features

Intended **only** for dedicated non-customer staging backends and owner-authorized spare QA handsets. Never target real customer devices or `EMIGUARD_PRODUCTION_ORIGIN`.

---

FEATURE: `profiles.staging.*` (9 restriction flags in JSON config for staging/QA builds)
FILE: `config/device-restriction-config.json`
LINE: 11-21
CURRENT VALUE: All 9 keys `true` (`realRestrictionsEnabled`, `blockFactoryResetDuringEmi`, `blockSafeBootDuringEmi`, `blockAppsControlDuringEmi`, `blockUninstallDuringEmi`, `applyProtectionOnProvisioning`, `enforceProtectionOnSync`, `autoEnterLockTaskOnResume`, `allowRemoteLockCommands`)
ENABLE COMMAND:
```powershell
$p = "config/device-restriction-config.json"
$cfg = Get-Content $p -Raw | ConvertFrom-Json
$cfg.profiles.staging.PSObject.Properties | ForEach-Object { $_.Value = $true }
$cfg | ConvertTo-Json -Depth 5 | Set-Content $p -Encoding UTF8
node scripts/generate-restriction-flags.mjs
```
DISABLE COMMAND:
```powershell
$p = "config/device-restriction-config.json"
$cfg = Get-Content $p -Raw | ConvertFrom-Json
$cfg.profiles.staging.PSObject.Properties | ForEach-Object { $_.Value = $false }
$cfg | ConvertTo-Json -Depth 5 | Set-Content $p -Encoding UTF8
node scripts/generate-restriction-flags.mjs
```
BUILD COMMAND:
```powershell
# Applies only to builds compiled with EMIGUARD_PROFILE=staging (not production)
$env:EMIGUARD_PROFILE = "staging"
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/build-android.ps1 -Mode debug
```
TEST COMMAND:
```powershell
node scripts/generate-restriction-flags.mjs --check
node --test tests/capability-guards.test.ts
```
DEPENDENCIES: `EMIGUARD_PROFILE=staging` + Device Owner QR provisioning on a spare handset. Does not affect `profiles.production.*`.
STATUS: Operational for staging/QA spare handsets.

---

FEATURE: `EMIGUARD_PROFILE` & `EMIGUARD_ENABLE_REAL_RESTRICTIONS` (Staging APK build-time override)
FILE: `android-app/build.gradle`
LINE: 123, 128-134
CURRENT VALUE: defaults to `production` (all flags `false`)
ENABLE COMMAND:
```powershell
# Debug staging build ONLY (production + EMIGUARD_ENABLE_REAL_RESTRICTIONS=true throws GradleException):
$env:EMIGUARD_PROFILE = "staging"
$env:EMIGUARD_ENABLE_REAL_RESTRICTIONS = "true"
$env:EMIGUARD_ANDROID_ENV = "staging"
```
DISABLE COMMAND:
```powershell
$env:EMIGUARD_PROFILE = "production"
Remove-Item Env:EMIGUARD_ENABLE_REAL_RESTRICTIONS, Env:EMIGUARD_ANDROID_ENV -ErrorAction SilentlyContinue
```
BUILD COMMAND:
```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/build-android.ps1 -Mode debug
```
TEST COMMAND:
```powershell
Select-String -Path "android-app/build/generated/source/buildConfig/debug/in/emiguard/portal/BuildConfig.java" -Pattern "RESTRICTION_PROFILE|ENABLE_REAL_RESTRICTIONS|FLAG_"
```
DEPENDENCIES: `config/device-restriction-config.json` `profiles.staging.realRestrictionsEnabled=true`, staging backend URL & publishable key, Device Owner handset.
STATUS: Operational for staging/QA builds.

---

FEATURE: `dpcQaRelease` (`EMIGUARD_CONFIRM_SPARE_HANDSET_QA`)
FILE: `android-app/build.gradle`
LINE: 44-52, 195-215
CURRENT VALUE: QA-only signed release variant (`0.21.1-dpc-qa`, code 22)
ENABLE COMMAND:
```powershell
$env:EMIGUARD_PROFILE = "staging"
$env:EMIGUARD_CONFIRM_SPARE_HANDSET_QA = "YES"
$env:EMIGUARD_BACKEND_URL = "https://<STAGING_PROJECT>.supabase.co"
$env:EMIGUARD_PUBLISHABLE_KEY = "sb_publishable_<STAGING_KEY>"
$env:EMIGUARD_PRODUCTION_ORIGIN = "https://<PROD_PROJECT>.supabase.co"
$env:EMIGUARD_KEYSTORE = "<PATH_TO_KEYSTORE>"
$env:EMIGUARD_STORE_PASSWORD = "<STORE_PASSWORD>"
$env:EMIGUARD_KEY_ALIAS = "<KEY_ALIAS>"
$env:EMIGUARD_KEY_PASSWORD = "<KEY_PASSWORD>"
```
DISABLE COMMAND:
```powershell
Remove-Item Env:EMIGUARD_CONFIRM_SPARE_HANDSET_QA, Env:EMIGUARD_PROFILE -ErrorAction SilentlyContinue
```
BUILD COMMAND:
```powershell
Push-Location android-app; .\gradlew.bat --no-daemon assembleDpcQaRelease; Pop-Location
```
TEST COMMAND:
```powershell
Push-Location android-app; .\gradlew.bat --no-daemon testDpcQaReleaseUnitTest; Pop-Location
```
DEPENDENCIES: Permanent release keystore, non-production origin (`origin != EMIGUARD_PRODUCTION_ORIGIN`), explicit `YES` confirmation.
STATUS: Operational (requires signing credentials locally).

---

FEATURE: `hardwareQaRelease` (`EMIGUARD_CONFIRM_HARDWARE_QA`, `0.23.0-hw-qa`)
FILE: `android-app/build.gradle`
LINE: 53-62, 173-194
CURRENT VALUE: QA-only signed release variant (`0.23.0-hw-qa`, code 24)
ENABLE COMMAND:
```powershell
$env:EMIGUARD_PROFILE = "staging"
$env:EMIGUARD_CONFIRM_HARDWARE_QA = "YES"
$env:EMIGUARD_BACKEND_URL = "https://<STAGING_PROJECT>.supabase.co"
$env:EMIGUARD_PUBLISHABLE_KEY = "sb_publishable_<STAGING_KEY>"
$env:EMIGUARD_PRODUCTION_ORIGIN = "https://<PROD_PROJECT>.supabase.co"
$env:EMIGUARD_KEYSTORE = "<PATH_TO_KEYSTORE>"
$env:EMIGUARD_STORE_PASSWORD = "<STORE_PASSWORD>"
$env:EMIGUARD_KEY_ALIAS = "<KEY_ALIAS>"
$env:EMIGUARD_KEY_PASSWORD = "<KEY_PASSWORD>"
```
DISABLE COMMAND:
```powershell
Remove-Item Env:EMIGUARD_CONFIRM_HARDWARE_QA, Env:EMIGUARD_PROFILE -ErrorAction SilentlyContinue
```
BUILD COMMAND:
```powershell
Push-Location android-app; .\gradlew.bat --no-daemon assembleHardwareQaRelease; Pop-Location
```
TEST COMMAND:
```powershell
Push-Location android-app; .\gradlew.bat --no-daemon testHardwareQaReleaseUnitTest; Pop-Location
```
DEPENDENCIES: Permanent release keystore, non-production origin, spare handset only, explicit `YES` confirmation.
STATUS: Operational (requires signing credentials locally).

---

FEATURE: `VITE_EMIGUARD_PROFILE` (Admin Web staging restriction buttons)
FILE: `admin-web/device-financing.tsx` / `.github/workflows/static.yml`
LINE: `admin-web/device-financing.tsx:717,735`, `.github/workflows/static.yml:7-8,42`
CURRENT VALUE: unset / `"production"` (partial & full lock buttons disabled in prod web builds)
ENABLE COMMAND:
```powershell
$env:VITE_EMIGUARD_PROFILE = "staging"
```
DISABLE COMMAND:
```powershell
$env:VITE_EMIGUARD_PROFILE = "production"
# or: Remove-Item Env:VITE_EMIGUARD_PROFILE -ErrorAction SilentlyContinue
```
BUILD COMMAND:
```powershell
npm run build
```
TEST COMMAND:
```powershell
node --test tests/capability-guards.test.ts
```
DEPENDENCIES: Rebuild required after flipping env var. Only unlocks UI buttons for `request_partial_restriction` / `request_full_restriction`; backend DPD/notice/dispute rules and Android `ENABLE_REAL_RESTRICTIONS` still apply.
STATUS: Operational for staging QA web builds.

---

FEATURE: `is_qa_fixture` / `set_qa_fixture_mode` (Simulated 65 DPD on flagged QA fixture loans)
FILE: `supabase/migrations/20261224002200_qa_fixture_mode.sql` / `admin-web/device-financing.tsx`
LINE: `20261224002200_qa_fixture_mode.sql:7,214-245`, `device-financing.tsx:1072-1095`
CURRENT VALUE: `false` on all real agreements (DB strictly rejects toggling non-fixture loans)
ENABLE COMMAND:
```powershell
# Only on an agreement ALREADY flagged is_qa_fixture = true (staging DB only):
$body = '{"p_shop":"<SHOP_UUID>","p_loan":"<QA_LOAN_UUID>","p_enabled":true,"p_simulated_dpd":65}'
Invoke-RestMethod -Method Post -Uri "$env:VITE_SUPABASE_URL/rest/v1/rpc/set_qa_fixture_mode" -Headers @{ apikey = $env:VITE_SUPABASE_PUBLISHABLE_KEY; Authorization = "Bearer <OWNER_AAL2_JWT>"; "Content-Type" = "application/json" } -Body $body
```
DISABLE COMMAND:
```powershell
$body = '{"p_shop":"<SHOP_UUID>","p_loan":"<QA_LOAN_UUID>","p_enabled":false,"p_simulated_dpd":0}'
Invoke-RestMethod -Method Post -Uri "$env:VITE_SUPABASE_URL/rest/v1/rpc/set_qa_fixture_mode" -Headers @{ apikey = $env:VITE_SUPABASE_PUBLISHABLE_KEY; Authorization = "Bearer <OWNER_AAL2_JWT>"; "Content-Type" = "application/json" } -Body $body
```
BUILD COMMAND:
```powershell
# Runtime DB RPC — no rebuild required.
```
TEST COMMAND:
```powershell
node --test tests/device-financing.test.ts tests/qa-device-matrix.test.ts
```
DEPENDENCIES: Staging agreement with `is_qa_fixture = true` + AAL2 owner session.
STATUS: Operational for isolated QA fixtures only.

---

FEATURE: `ENABLE_RAZORPAY_SANDBOX` & `EMIGUARD_ENV` (`razorpay-sandbox` Edge Function)
FILE: `supabase/functions/razorpay-sandbox/index.ts` / `supabase/functions/integration-health/handler.ts`
LINE: `razorpay-sandbox/index.ts:30,46`, `integration-health/handler.ts:64,68`
CURRENT VALUE: unset / disabled (returns HTTP `403` when not `"true"`)
ENABLE COMMAND:
```powershell
# Sandbox test mode ONLY (enforces rzp_test_* keys and EMIGUARD_ENV=sandbox):
npx supabase secrets set ENABLE_RAZORPAY_SANDBOX="true" EMIGUARD_ENV="sandbox" RAZORPAY_SHOP_ID="<SHOP_UUID>" RAZORPAY_TEST_KEY_ID="rzp_test_<KEY>" RAZORPAY_TEST_KEY_SECRET="<SECRET>" RAZORPAY_TEST_ACCOUNT_ID="<MERCHANT_ID>" RAZORPAY_TEST_WEBHOOK_SECRET="<WEBHOOK_SECRET>" STAFF_ORIGIN="https://<STAFF_WEB_ORIGIN>"
npx supabase functions deploy razorpay-sandbox
```
DISABLE COMMAND:
```powershell
npx supabase secrets set ENABLE_RAZORPAY_SANDBOX="false"
```
BUILD COMMAND:
```powershell
# Edge Function deploy only.
```
TEST COMMAND:
```powershell
node --test tests/gateway.test.ts
```
DEPENDENCIES: Razorpay test-mode keys (`rzp_test_*`), merchant account ID, webhook secret.
STATUS: Sandbox-only (cannot process live payments).

---

## GROUP C — Production Device-Management Features (Blocked by External Authorization)

No bypass commands are provided. Gradle, generator, and provider checks intentionally keep these `false` until verified external authorization and legal sign-off are completed.

---

FEATURE: `profiles.production.*` (All 9 production device restriction flags)
FILE: `config/device-restriction-config.json` / `android-app/build.gradle` / `scripts/generate-restriction-flags.mjs`
LINE: `config/device-restriction-config.json:22-32`, `android-app/build.gradle:128-142`, `scripts/generate-restriction-flags.mjs:41-45`
CURRENT VALUE: All 9 keys `false` (`ENABLE_REAL_RESTRICTIONS = false`)
ENABLE COMMAND:
```powershell
# BLOCKED — no enable command permitted before external authorization.
# Attempting to set EMIGUARD_ENABLE_REAL_RESTRICTIONS=true with EMIGUARD_PROFILE=production
# intentionally throws a GradleException in android-app/build.gradle:130-132.
```
DISABLE COMMAND:
```powershell
# Confirm safe false state:
git checkout -- config/device-restriction-config.json android-app/src/main/java/in/emiguard/portal/EmiguardFeatureFlags.kt supabase/generated/restriction_flags.sql
node scripts/generate-restriction-flags.mjs --check
```
BUILD COMMAND:
```powershell
# Verify production profile builds with all restriction flags false:
$env:EMIGUARD_PROFILE = "production"
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/build-android.ps1 -Mode debug
```
TEST COMMAND:
```powershell
node scripts/generate-restriction-flags.mjs --check
node --test tests/capability-guards.test.ts
```
DEPENDENCIES: Signed Google DLC (Globetek / Trustonic) or OEM financing-provider agreement, written Indian legal / RBI-2026 / DPDP Act sign-off, dedicated non-staging Supabase/Firebase production projects, permanent release signing keystores, and physical multi-OEM QA sign-off (`PHYSICAL_DEVICE_QA_GUIDE.md`).
STATUS: **BLOCKED** — intentionally `false` until external authorization is obtained.

---

FEATURE: `OfficialDeviceLockManagerProvider` (`programAuthorized` / `officialDeviceLockAuthorized`)
FILE: `android-app/src/main/java/in/emiguard/portal/FinancingProvider.kt` / `android-app/src/main/java/in/emiguard/portal/DeviceCompatibilityEngine.kt`
LINE: `FinancingProvider.kt:105-123,180,185`, `DeviceCompatibilityEngine.kt:100,118,125,133`
CURRENT VALUE: `programAuthorized = false`, `officialDeviceLockAuthorized = false`, `isAuthorizedForConsumerFinancing = false`
ENABLE COMMAND:
```powershell
# BLOCKED — placeholder contract returns UnsupportedDeviceProvider even when programAuthorized=true
# until an official Android 14+ DeviceLockManager adapter (Globetek or Trustonic) is integrated and verified.
```
DISABLE COMMAND:
```powershell
# Verify no provider claims consumer financing authorization:
git grep -n "isAuthorizedForConsumerFinancing\s*=\s*true" -- "android-app/src/"
```
BUILD COMMAND:
```powershell
Push-Location android-app; .\gradlew.bat --no-daemon testDebugUnitTest --tests "in.emiguard.portal.DpcQaIntegrationTest"; Pop-Location
```
TEST COMMAND:
```powershell
Push-Location android-app; .\gradlew.bat --no-daemon testDebugUnitTest --tests "in.emiguard.portal.DeviceCompatibilityTest"; Pop-Location
```
DEPENDENCIES: Official Google Device Lock Controller onboarding (Globetek / Trustonic), verified partner SDK/API adapter, device attestation, and legal review.
STATUS: **BLOCKED** — placeholder contract only.

---

FEATURE: `AuthorizedOemFinancingProvider` (`oemAgreementActive` / `oemFinancingAuthorized`)
FILE: `android-app/src/main/java/in/emiguard/portal/FinancingProvider.kt` / `android-app/src/main/java/in/emiguard/portal/DeviceCompatibilityEngine.kt`
LINE: `FinancingProvider.kt:128-145,181,186`, `DeviceCompatibilityEngine.kt:101,118,125,134`
CURRENT VALUE: `oemAgreementActive = false`, `oemFinancingAuthorized = false`, `isAuthorizedForConsumerFinancing = false`
ENABLE COMMAND:
```powershell
# BLOCKED — placeholder contract returns UnsupportedDeviceProvider even when oemAgreementActive=true
# until a signed OEM financing SDK/API adapter is implemented and verified on target hardware.
```
DISABLE COMMAND:
```powershell
git grep -n "isAuthorizedForConsumerFinancing\s*=\s*true" -- "android-app/src/"
```
BUILD COMMAND:
```powershell
Push-Location android-app; .\gradlew.bat --no-daemon testDebugUnitTest --tests "in.emiguard.portal.DpcQaIntegrationTest"; Pop-Location
```
TEST COMMAND:
```powershell
Push-Location android-app; .\gradlew.bat --no-daemon testDebugUnitTest --tests "in.emiguard.portal.DeviceCompatibilityTest"; Pop-Location
```
DEPENDENCIES: Signed OEM commercial financing API agreement, OEM SDK/credentials, physical-device QA across enrolled OEMs.
STATUS: **BLOCKED** — placeholder contract only.

---

FEATURE: Background / stealth GPS (`reject_background_location` trigger)
FILE: `supabase/migrations/20261223001500_incident_device_assistance_guard.sql`
LINE: 29-37
CURRENT VALUE: Blocked (`before insert on public.device_locations` always raises `42501`; Android manifest has no `ACCESS_BACKGROUND_LOCATION`)
ENABLE COMMAND:
```powershell
# BLOCKED BY DESIGN — only foreground, customer-consented location requests are supported.
```
DISABLE COMMAND:
```powershell
# Verify trigger and manifest guard remain intact:
node --test tests/capability-guards.test.ts tests/security-hardening.test.ts
```
BUILD COMMAND:
```powershell
# Not applicable (prohibited by architecture and privacy policy).
```
TEST COMMAND:
```powershell
node --test tests/capability-guards.test.ts
```
DEPENDENCIES: Explicit legal/privacy redesign if ever reconsidered; currently prohibited.
STATUS: **BLOCKED BY DESIGN** (foreground consented requests only).

---

FEATURE: Phone OTP SMS recovery (`external.phone` in Supabase Auth)
FILE: `scripts/check-hosted-readiness.mjs` / `android-app/src/main/java/in/emiguard/portal/CustomerActivity.kt`
LINE: `scripts/check-hosted-readiness.mjs:13-14`, `CustomerActivity.kt:194-217`
CURRENT VALUE: Client UI implemented; depends on Supabase Auth SMS provider status (`external.phone`)
ENABLE COMMAND:
```powershell
# Configure SMS provider (e.g. Twilio/MessageBird/etc.) in Supabase Dashboard -> Authentication -> Providers -> Phone.
# Then probe read-only status (never print credentials):
node --env-file=.env.local scripts/check-hosted-readiness.mjs
```
DISABLE COMMAND:
```powershell
# Disable Phone provider in Supabase Dashboard -> Authentication -> Providers -> Phone.
```
BUILD COMMAND:
```powershell
# Runtime Supabase Auth setting — no app rebuild required.
```
TEST COMMAND:
```powershell
node --test tests/phone-auth.test.ts
```
DEPENDENCIES: Commercial SMS provider account, DLT/sender registration (India), Supabase Auth configuration.
STATUS: **BLOCKED** pending SMS provider configuration in Supabase Auth.
