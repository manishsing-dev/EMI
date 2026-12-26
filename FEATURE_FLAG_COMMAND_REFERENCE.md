# EMIGuard — 100% Feature Flag & Configuration Audit Reference (Windows PowerShell)

- **Repository:** `https://github.com/manishsing-dev/EMI.git`
- **Target Branch:** `production` *(Note: workspace lacks `.git`, so local git commits are externally blocked — see External Blockers below.)*
- **Audit Scope:** Every feature flag, configuration switch, environment variable, SQL trigger/guard, authorization gate, runtime condition, build variant, CI input, local storage flag, and Android manifest hardening control across the entire repository.
- **Safety Posture:** No application feature flags, SQL guards, or code defaults were changed during this audit. Setting a Boolean alone never activates unsupported functionality, Device Owner privileges, or missing Google DLC / OEM provider approvals.

---

## Executive Audit Summary & Corrected Entries

### Key Newly Discovered & Previously Undocumented Controls
1. **Entire `android-admin/build.gradle` configuration** (`EMIGUARD_ADMIN_DEVELOPMENT_URL`/`KEY`, `EMIGUARD_ADMIN_STAGING_URL`/`KEY`, `EMIGUARD_ADMIN_PRODUCTION_URL`/`KEY`, signing vars `EMIGUARD_ADMIN_KEYSTORE`/`STORE_PASSWORD`/`KEY_ALIAS`/`KEY_PASSWORD`, build types `debug`, `staging`, `stagingRelease`, `release`, and `FLAG_SECURE` window protection in `android-admin/src/main/java/in/emiguard/admin/MainActivity.kt:41`).
2. **Android Customer Gradle gaps** (`stagingRelease`, `preReleaseBuild`, `EMIGUARD_ANDROID_ENV`, `EMIGUARD_BACKEND_URL`, `EMIGUARD_PUBLISHABLE_KEY`, `EMIGUARD_PRODUCTION_ORIGIN`, signing vars `EMIGUARD_KEYSTORE`/`STORE_PASSWORD`/`KEY_ALIAS`/`KEY_PASSWORD`, `google-services.json` parsing & staging Firebase rejection).
3. **Shop-level inventory integration flag** (`public.shops.inventory_integration_enabled` + `public.set_inventory_integration(uuid, boolean)` in `supabase/migrations/20261223001200_void_inventory_and_data_management.sql:12-62` paired with `localStorage` key `emiguard-inventory-integration-v1` in `admin-web/src/shared/lib/sale-utils.ts:628-646`).
4. **Customer location opt-in gate** (`public.agreements.location_consent_at` / `location_consent_by` enforced in `emilock_private.device_report_location` and `device_control_overview`).
5. **Android SharedPreferences push toggle** (`push_enabled`, default `true`, in `android-app/src/main/java/in/emiguard/portal/SyncWakeService.kt:29,104`).
6. **Android Manifest privacy & security flags** (`firebase_messaging_auto_init_enabled=false`, `firebase_analytics_collection_enabled=false`, `allowBackup=false`, `usesCleartextTraffic=false` in both app manifests).
7. **Web environment & build gates**: `import.meta.env.DEV` (Design System page in `admin-web/main.tsx:870`), `import.meta.env.PROD` (Service Worker registration in `admin-web/main.tsx:3073`), `import.meta.env.MODE === "demo"` (`admin-web/main.tsx:3072`, `customer-web/portal.tsx:58`), `import.meta.env.BASE_URL` (`admin-web/main.tsx:2655,3076`, `admin-web/src/modules/auth/pages/auth.tsx:297,320`), `family-guard/supabase.ts:19-30`, and `SESSION_IDLE_MS` (60 hours in `admin-web/src/modules/auth/pages/auth.tsx:33`).
8. **Edge Function secrets & env vars**: `STAFF_ORIGIN`, `INTEGRATION_SHOP_ID`, `PUSH_DISPATCH_SHA256`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `RAZORPAY_SHOP_ID`, `RAZORPAY_TEST_KEY_ID`, `RAZORPAY_TEST_KEY_SECRET`, `RAZORPAY_TEST_ACCOUNT_ID`, `RAZORPAY_TEST_WEBHOOK_SECRET`, `RESTORE_SIGNING_PRIVATE_KEY`.
9. **Ops & distribution script env vars**: `EMIGUARD_ENROLLMENT_TOKEN` (`scripts/emergency-unlock-code.mjs:13`), `TELEGRAM_BOT_TOKEN` & `TELEGRAM_CHAT_ID` (`scripts/send-apk-telegram.mjs:13-14`), `GOOGLE_APPLICATION_CREDENTIALS` (`scripts/configure-staging-push.ps1:17`), `ANDROID_HOME` (`scripts/verify-release-apk.ps1:14`).
10. **GitHub Actions workflows** (`ci.yml`, `admin-android.yml`, `staging-apk.yml`, `static.yml`, `family-guard-release.yml`, `qa-auto-release.yml`) including manual inputs, staging variables, and release artifact rules.
11. **Unused generated SQL helpers & disabled draft file**:
    - `emilock_private.restriction_profile_enabled(text)` and `emilock_private.restriction_profile_flags(text)` in `supabase/generated/restriction_flags.sql:5-21` are **generated helpers not called by any migration or runtime RPC**.
    - `supabase/20261223001700_enable_device_restrictions.sql.disabled` is a disabled draft left outside `supabase/migrations/`.
12. **Fail-closed default verified**: `DevicePolicyEngine.buildEnforcementPlan(..., realRestrictionsEnabled: Boolean = false)` (`android-app/src/main/java/in/emiguard/portal/DevicePolicyEngine.kt:146`) now defaults to `false`, matching `evaluateCommandPlan` (line `119`). All callers that intend active staging behavior must explicitly pass `realRestrictionsEnabled = true`.

### Line-Number & Accuracy Corrections vs Prior Revision
| Entry | Prior Doc | Verified Current Disk Location |
| --- | --- | --- |
| `dpcQaRelease` buildType | `android-app/build.gradle:44-52` | `android-app/build.gradle:40-50` |
| `preDpcQaReleaseBuild` | `android-app/build.gradle:195-215` | `android-app/build.gradle:196-217` |
| `hardwareQaRelease` buildType | `android-app/build.gradle:53-62` | `android-app/build.gradle:51-61` |
| `preHardwareQaReleaseBuild` | `android-app/build.gradle:173-194` | `android-app/build.gradle:174-195` |
| `hasSupabaseConfig` / `useDemo` | `admin-web/main.tsx:2903-2905` | `admin-web/main.tsx:3069-3072` |
| `ring_phone` / `locate_device` UI guard | `admin-web/src/modules/devices/pages/device-financing.tsx:721-724` | `admin-web/src/modules/devices/pages/device-financing.tsx:721-744` |
| `is_qa_fixture` UI toggle | `admin-web/src/modules/devices/pages/device-financing.tsx:1072-1095` | `admin-web/src/modules/devices/pages/device-financing.tsx:1066-1096` |
| `DeviceCompatibilityEngine` OEM auth flags | `DeviceCompatibilityEngine.kt:100-101` | Confirmed `100-101, 118, 125, 133-134` |
| `EmiguardFeatureFlags.kt` constants | `EmiguardFeatureFlags.kt:11-13` | Confirmed `11-13` (invariants), `16-41` (profile flags) |

### Migration Evolution of `emilock_private.guard_assistance_request()`
1. `supabase/migrations/20261223001500_incident_device_assistance_guard.sql:4-26` — Blocked `ring_phone`, `locate_device`, `request_partial_restriction`, `request_full_restriction` (`0A000`); allowed `stop_ring` with <=30 min heartbeat.
2. `supabase/migrations/20261223001800_enable_device_restrictions.sql:6-26` — Removed `request_partial_restriction` & `request_full_restriction` from the `0A000` block (DPD 30/60, notice, dispute, balance, and token checks still enforced). Kept `ring_phone` & `locate_device` blocked.
3. `supabase/migrations/20261223002000_security_hardening_and_indexes.sql:88-108` — Added `t.revoked_at is null` check to `stop_ring` and restored `grant execute on emilock_private.device_ack_command` revoked by `001800`.
4. `supabase/migrations/20261224002100_ring_and_location_requests.sql:6-24` — Current effective trigger: enables `ring_phone`, `stop_ring`, and `locate_device` requiring active non-revoked credential, non-voided agreement, not released, and heartbeat <= 30 min. Background/stealth GPS remains strictly blocked by `reject_background_location()`.

---

## Global Utility Commands (Generator, Builds, Verification, Rollback)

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

# Admin Android debug / staging / release builds
node scripts/build-admin-android.mjs debug
node scripts/build-admin-android.mjs staging
node scripts/build-admin-android.mjs release

# Full guard / security / lint / doc-consistency verification suite
node scripts/generate-restriction-flags.mjs --check
node scripts/check-secrets.mjs
node scripts/check-design-tokens.mjs
npm run lint
node --test tests/capability-guards.test.ts tests/manual-device-control.test.ts tests/security-hardening.test.ts tests/feature-flag-docs.test.ts

# Prepare forward-only Supabase SQL migration bundle (dry-run rollback + commit files)
node scripts/staging-bundle.mjs

# Bundle Edge Functions into supabase/.temp/
node scripts/staging-functions.mjs

# Verify signed release APK metadata & signature (requires ANDROID_HOME)
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/verify-release-apk.ps1 -ApkPath dist-android/EMIGuard-Customer-release.apk -ExpectedPackage in.emiguard.portal -ExpectedBuildType release

# Rollback any local edits to restriction config and regenerate synced outputs
git checkout -- config/device-restriction-config.json android-app/src/main/java/in/emiguard/portal/EmiguardFeatureFlags.kt supabase/generated/restriction_flags.sql
node scripts/generate-restriction-flags.mjs --check
```

---

## GROUP A — Ordinary Application Features & Runtime Controls

No external Google DLC / OEM consumer financing-provider authorization is required for these controls.

---

FEATURE: `PUSH_CONFIGURED` (Firebase Cloud Messaging wake & notifications)
FILE: `android-app/build.gradle`
LINE: `80-108`
CURRENT VALUE: `true` if local `android-app/google-services.json` exists or all 4 `EMIGUARD_FIREBASE_*` env vars are set; otherwise `false`
DEFAULT VALUE: `false` (when neither `google-services.json` nor env vars are supplied)
STAGING VALUE: `true` (staging Firebase project `emiguard-staging`)
PRODUCTION VALUE: `true` (must use non-staging Firebase project; `preReleaseBuild` lines `243-250` rejects `staging` in project ID)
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
# Remove or rename android-app/google-services.json before building
```
ROLLBACK COMMAND:
```powershell
Remove-Item Env:EMIGUARD_FIREBASE_APP_ID, Env:EMIGUARD_FIREBASE_API_KEY, Env:EMIGUARD_FIREBASE_PROJECT_ID, Env:EMIGUARD_FIREBASE_SENDER_ID -ErrorAction SilentlyContinue
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/build-android.ps1 -Mode debug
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
DEPENDENCIES: Matching Firebase Android app `in.emiguard.portal`, `APP_ID` prefix `1:${SENDER_ID}:android:`, server-side `push-dispatch` secrets (`FIREBASE_SERVICE_ACCOUNT`, `PUSH_DISPATCH_SHA256` or `PUSH_DISPATCH_SECRET`).

Corporate QA checks `EMIGUARD_STAGING_FIREBASE_PROJECT_ID` against the build’s Firebase project and `EMIGUARD_PRODUCTION_FIREBASE_PROJECT_ID` against the separate production project. See the [Corporate QA release configuration](COMPLETE_DATABASE_ARCHITECTURE.md#176-corporate-qa-release-configuration).
AUTHORIZATION REQUIREMENTS: Firebase project ownership; no Google DLC approval needed.
VERIFICATION STATUS: `ENABLED_NOT_VERIFIED` (unit-tested locally; physical device delivery requires staged FCM credentials and test phone).

---

FEATURE: `push_enabled` (Android client-side FCM wake opt-in/out preference)
FILE: `android-app/src/main/java/in/emiguard/portal/SyncWakeService.kt` / `android-app/src/main/java/in/emiguard/portal/SecureDpcStore.kt`
LINE: `SyncWakeService.kt:29,104`, `SecureDpcStore.kt:214`
CURRENT VALUE: `true` (default in SharedPreferences `emiguard_dpc`; preserved on management retirement)
DEFAULT VALUE: `true`
STAGING VALUE: `true`
PRODUCTION VALUE: `true` (user may disable in app)
ENABLE COMMAND:
```powershell
# Runtime Android SharedPreferences key (toggled by user in Customer app UI or via adb on debug builds).
# No build-time env var.
```
DISABLE COMMAND:
```powershell
# User turns off push notifications in Customer app settings, or sets push_enabled=false (returns "" token to deregister server push_tokens row).
```
ROLLBACK COMMAND:
```powershell
# Re-enable push notifications in Customer app UI (triggers DeviceSyncJobService token re-registration).
```
BUILD COMMAND:
```powershell
# Runtime preference — no rebuild required.
```
TEST COMMAND:
```powershell
Push-Location android-app; .\gradlew.bat --no-daemon testDebugUnitTest --tests "in.emiguard.portal.SyncWakeTest"; Pop-Location
```
DEPENDENCIES: `BuildConfig.PUSH_CONFIGURED = true` and `POST_NOTIFICATIONS` permission on Android 13+.
AUTHORIZATION REQUIREMENTS: Customer notification permission on API 33+.
VERIFICATION STATUS: `ENABLED_NOT_VERIFIED`

---

FEATURE: `VITE_SUPABASE_URL` / `VITE_SUPABASE_PUBLISHABLE_KEY` / `VITE_EMIGUARD_PROFILE` / `VITE_EMIGUARD_PRODUCTION_URL` (Connected Web Mode vs Demo Mode)
FILE: `vite.config.ts` / `admin-web/main.tsx` / `admin-web/src/shared/lib/hosted.ts` / `customer-web/portal.tsx` / `family-guard/supabase.ts`
LINE: `vite.config.ts:5-25`, `admin-web/main.tsx:189,289,3069-3072`, `admin-web/src/shared/lib/hosted.ts:21-22`, `admin-web/src/modules/settings/pages/compliance-settings.tsx:17`, `admin-web/src/modules/devices/pages/device-financing.tsx:294`, `admin-web/src/modules/devices/pages/new-sale-wizard.tsx:179,191`, `customer-web/portal.tsx:58`, `family-guard/supabase.ts:19-30`
CURRENT VALUE: Configured via `.env.local` or CI vars/secrets (staging ref `zemqoiraiiuchmfukirf`)
DEFAULT VALUE: Profile `production`; URL/key and production origin required for configured builds
STAGING VALUE: Staging HTTPS Supabase URL + `sb_publishable_*` key; profile `staging`; production origin must be different
PRODUCTION VALUE: Dedicated production HTTPS Supabase URL + `sb_publishable_*` key; profile `production`; URL must match `VITE_EMIGUARD_PRODUCTION_URL`
ENABLE COMMAND:
```powershell
$env:VITE_SUPABASE_URL = "https://<YOUR_PROJECT_REF>.supabase.co"
$env:VITE_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_<YOUR_KEY>"
$env:VITE_EMIGUARD_PROFILE = "staging" # or production
$env:VITE_EMIGUARD_PRODUCTION_URL = "https://<PRODUCTION_PROJECT_REF>.supabase.co"
```
DISABLE COMMAND:
```powershell
Remove-Item Env:VITE_SUPABASE_URL, Env:VITE_SUPABASE_PUBLISHABLE_KEY -ErrorAction SilentlyContinue
npm run build:demo
```
ROLLBACK COMMAND:
```powershell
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
node --env-file=.env.local scripts/check-hosted-readiness.mjs
npm run lint
```
DEPENDENCIES: Valid HTTPS project origins with no path/query/credentials and `sb_publishable_*` key only (never `sb_secret_*` or `service_role`); staging and production origins must not match.
AUTHORIZATION REQUIREMENTS: Supabase project API key (publishable only).
VERIFICATION STATUS: `ENABLED_NOT_VERIFIED` (staging configured locally; production project not yet provisioned).

---

FEATURE: `EMIGUARD_ALLOW_UNCONFIGURED_BUILD` (Allow Vite build without Supabase env vars)
FILE: `vite.config.ts`
LINE: `7`
CURRENT VALUE: unset
DEFAULT VALUE: unset (strict — non-demo `vite build` fails without Supabase vars)
STAGING VALUE: unset
PRODUCTION VALUE: unset (never deploy unconfigured builds)
ENABLE COMMAND:
```powershell
$env:EMIGUARD_ALLOW_UNCONFIGURED_BUILD = "true"
```
DISABLE COMMAND:
```powershell
Remove-Item Env:EMIGUARD_ALLOW_UNCONFIGURED_BUILD -ErrorAction SilentlyContinue
```
ROLLBACK COMMAND:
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
DEPENDENCIES: None (local compile check only; UI displays "Supabase setup required" if built without vars).
AUTHORIZATION REQUIREMENTS: None.
VERIFICATION STATUS: `READY`

---

FEATURE: `EMIGUARD_BACKEND_URL` / `EMIGUARD_PUBLISHABLE_KEY` / `EMIGUARD_PRODUCTION_ORIGIN` / `EMIGUARD_ANDROID_ENV` (Customer Android backend & distribution)
FILE: `android-app/build.gradle`
LINE: `23-25, 114-120, 185-193, 207-215, 223-227, 238-242`
CURRENT VALUE: Falls back to `../.env.local` (`VITE_SUPABASE_URL` / `VITE_SUPABASE_PUBLISHABLE_KEY`) for debug; `EMIGUARD_ANDROID_ENV` defaults to `'development'`
DEFAULT VALUE: `EMIGUARD_ANDROID_ENV='development'` (`"Development simulation"`)
STAGING VALUE: `EMIGUARD_ANDROID_ENV='staging'` (`"Staging integration"`), staging URL/key
PRODUCTION VALUE: `EMIGUARD_BACKEND_URL == EMIGUARD_PRODUCTION_ORIGIN` (must not contain `zemqoiraiiuchmfukirf` or CI fixture), prod `sb_publishable_*` key; `EMIGUARD_STAGING_BACKEND_URL` is the explicit denied staging origin, when configured.
ENABLE COMMAND:
```powershell
$env:EMIGUARD_ANDROID_ENV = "staging"
$env:EMIGUARD_BACKEND_URL = "https://<PROJECT_REF>.supabase.co"
$env:EMIGUARD_PUBLISHABLE_KEY = "sb_publishable_<KEY>"
$env:EMIGUARD_PRODUCTION_ORIGIN = "https://<PROD_PROJECT_REF>.supabase.co"
```
DISABLE COMMAND:
```powershell
Remove-Item Env:EMIGUARD_ANDROID_ENV, Env:EMIGUARD_BACKEND_URL, Env:EMIGUARD_PUBLISHABLE_KEY, Env:EMIGUARD_PRODUCTION_ORIGIN -ErrorAction SilentlyContinue
```
ROLLBACK COMMAND:
```powershell
Remove-Item Env:EMIGUARD_ANDROID_ENV, Env:EMIGUARD_BACKEND_URL, Env:EMIGUARD_PUBLISHABLE_KEY, Env:EMIGUARD_PRODUCTION_ORIGIN -ErrorAction SilentlyContinue
```
BUILD COMMAND:
```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/build-android.ps1 -Mode debug
```
TEST COMMAND:
```powershell
Select-String -Path "android-app/build/generated/source/buildConfig/debug/in/emiguard/portal/BuildConfig.java" -Pattern "BACKEND_URL|DISTRIBUTION"
```
DEPENDENCIES: `../.env.local` fallback if env vars unset (debug only). Release variants enforce explicit HTTPS URL + `sb_publishable_*` key.
AUTHORIZATION REQUIREMENTS: None beyond target Supabase project access.
VERIFICATION STATUS: `READY`

---

FEATURE: `EMIGUARD_ADMIN_DEVELOPMENT_*` / `EMIGUARD_ADMIN_STAGING_*` / `EMIGUARD_ADMIN_PRODUCTION_*` (Admin Android backend config)
FILE: `android-admin/build.gradle`
LINE: `10-30, 53-78, 88-100`
CURRENT VALUE: `DEVELOPMENT` falls back to `../.env.local`; `STAGING` and `PRODUCTION` unset unless provided
DEFAULT VALUE: Empty string `""` (app shows `"This build needs a Supabase connection."` via `AdminApi.kt:20` & `MainActivity.kt:72`)
STAGING VALUE: `EMIGUARD_ADMIN_STAGING_URL` + `EMIGUARD_ADMIN_STAGING_KEY` (required by `preStagingBuild` & `preStagingReleaseBuild`)
PRODUCTION VALUE: `EMIGUARD_ADMIN_PRODUCTION_URL` + `EMIGUARD_ADMIN_PRODUCTION_KEY` (required by `preReleaseBuild`)
ENABLE COMMAND:
```powershell
$env:EMIGUARD_ADMIN_STAGING_URL = "https://<STAGING_PROJECT>.supabase.co"
$env:EMIGUARD_ADMIN_STAGING_KEY = "sb_publishable_<STAGING_KEY>"
# For production release:
$env:EMIGUARD_ADMIN_PRODUCTION_URL = "https://<PROD_PROJECT>.supabase.co"
$env:EMIGUARD_ADMIN_PRODUCTION_KEY = "sb_publishable_<PROD_KEY>"
```
DISABLE COMMAND:
```powershell
Remove-Item Env:EMIGUARD_ADMIN_DEVELOPMENT_URL, Env:EMIGUARD_ADMIN_DEVELOPMENT_KEY, Env:EMIGUARD_ADMIN_STAGING_URL, Env:EMIGUARD_ADMIN_STAGING_KEY, Env:EMIGUARD_ADMIN_PRODUCTION_URL, Env:EMIGUARD_ADMIN_PRODUCTION_KEY -ErrorAction SilentlyContinue
```
ROLLBACK COMMAND:
```powershell
Remove-Item Env:EMIGUARD_ADMIN_STAGING_URL, Env:EMIGUARD_ADMIN_STAGING_KEY, Env:EMIGUARD_ADMIN_PRODUCTION_URL, Env:EMIGUARD_ADMIN_PRODUCTION_KEY -ErrorAction SilentlyContinue
```
BUILD COMMAND:
```powershell
node scripts/build-admin-android.mjs debug
# or: node scripts/build-admin-android.mjs staging
# or: node scripts/build-admin-android.mjs release
```
TEST COMMAND:
```powershell
Push-Location android-app; .\gradlew.bat -p ..\android-admin testDebugUnitTest lintDebug; Pop-Location
```
DEPENDENCIES: Release builds also require `EMIGUARD_ADMIN_KEYSTORE`, `EMIGUARD_ADMIN_STORE_PASSWORD`, `EMIGUARD_ADMIN_KEY_ALIAS`, `EMIGUARD_ADMIN_KEY_PASSWORD` (`android-admin/build.gradle:23-24`).
AUTHORIZATION REQUIREMENTS: Permanent Admin release keystore for `stagingRelease` / `release`.
VERIFICATION STATUS: `CONFIGURATION_MISSING` (production backend & signing keystore not yet configured).

---

FEATURE: `ring_phone`, `stop_ring`, `locate_device` (Connected Admin Web & DB assistance guard)
FILE: `admin-web/src/modules/devices/pages/device-financing.tsx` / `supabase/migrations/20261224002100_ring_and_location_requests.sql`
LINE: `admin-web/src/modules/devices/pages/device-financing.tsx:721-744`, `20261224002100_ring_and_location_requests.sql:6-24`
CURRENT VALUE: Enabled when backend is connected (`api` present), credential is non-revoked & unexpired, agreement is non-voided, not released, and heartbeat <= 30 min
DEFAULT VALUE: Enabled in connected mode (blocked in offline demo mode via `if (!api)`)
STAGING VALUE: Enabled (customer-visible 30s auto-stop ring + foreground consent prompt notification)
PRODUCTION VALUE: Enabled for assistance requests (zero background GPS; `reject_background_location()` remains active)
ENABLE COMMAND:
```powershell
# Enabled on branch production when migration 20261224002100_ring_and_location_requests.sql is applied and Supabase env vars are set:
$env:VITE_SUPABASE_URL = "https://<YOUR_PROJECT_REF>.supabase.co"
$env:VITE_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_<YOUR_KEY>"
```
DISABLE COMMAND:
```powershell
# Runtime DB: re-apply guard blocking ring_phone/locate_device from supabase/migrations/20261223002000_security_hardening_and_indexes.sql:88-108
# Devices without <=30-min heartbeat or released/revoked credentials are automatically blocked by guard_assistance_request().
```
ROLLBACK COMMAND:
```powershell
# Re-apply guard_assistance_request() from supabase/migrations/20261223002000_security_hardening_and_indexes.sql:88-108 via Supabase SQL Editor or migration.
```
BUILD COMMAND:
```powershell
npm run build
```
TEST COMMAND:
```powershell
node --test tests/capability-guards.test.ts tests/security-hardening.test.ts
```
DEPENDENCIES: Migration `20261224002100_ring_and_location_requests.sql`, active non-revoked enrollment token, verified heartbeat <= 30 min, customer foreground location consent for GPS sharing.
AUTHORIZATION REQUIREMENTS: Owner AAL2 session to issue command; customer consent on device for location share.
VERIFICATION STATUS: `ENABLED_NOT_VERIFIED` (unit/guard tests pass; physical-phone ring & notification UX require handset QA).

---

FEATURE: `manual_control_mode` (Shop-level manual-only lock control safeguard)
FILE: `supabase/migrations/20261222180000_manual_device_control_mode.sql`
LINE: `9, 27-66, 102-129`
CURRENT VALUE: `true` (default on `public.shops` — overdue EMIs never auto-trigger locks)
DEFAULT VALUE: `true`
STAGING VALUE: `true`
PRODUCTION VALUE: `true`
ENABLE COMMAND:
```powershell
$body = '{"p_shop":"<SHOP_UUID>","p_manual_mode":true}'
Invoke-RestMethod -Method Post -Uri "$env:VITE_SUPABASE_URL/rest/v1/rpc/set_shop_manual_control_mode" -Headers @{ apikey = $env:VITE_SUPABASE_PUBLISHABLE_KEY; Authorization = "Bearer <OWNER_AAL2_JWT>"; "Content-Type" = "application/json" } -Body $body
```
DISABLE COMMAND:
```powershell
# Never bypasses DPD/notice/dispute/flag gates — changes shop posture from 'manual' to 'assisted':
$body = '{"p_shop":"<SHOP_UUID>","p_manual_mode":false}'
Invoke-RestMethod -Method Post -Uri "$env:VITE_SUPABASE_URL/rest/v1/rpc/set_shop_manual_control_mode" -Headers @{ apikey = $env:VITE_SUPABASE_PUBLISHABLE_KEY; Authorization = "Bearer <OWNER_AAL2_JWT>"; "Content-Type" = "application/json" } -Body $body
```
ROLLBACK COMMAND:
```powershell
$body = '{"p_shop":"<SHOP_UUID>","p_manual_mode":true}'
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
DEPENDENCIES: Authenticated `owner` JWT with MFA (`aal2`) and migration `20261222180000_manual_device_control_mode.sql`.
AUTHORIZATION REQUIREMENTS: Owner AAL2 session.
VERIFICATION STATUS: `READY`

---

FEATURE: `inventory_integration_enabled` / `emiguard-inventory-integration-v1` (Shop inventory sync switch)
FILE: `supabase/migrations/20261223001200_void_inventory_and_data_management.sql` / `admin-web/src/shared/lib/sale-utils.ts` / `admin-web/main.tsx`
LINE: `20261223001200_void_inventory_and_data_management.sql:12-62,91,396`, `admin-web/src/shared/lib/sale-utils.ts:628-646`, `admin-web/main.tsx:327-328`
CURRENT VALUE: `true` (default on `public.shops` and browser `localStorage`)
DEFAULT VALUE: `true`
STAGING VALUE: `true`
PRODUCTION VALUE: `true` (owner may disable per shop; never deletes existing inventory records)
ENABLE COMMAND:
```powershell
$body = '{"p_shop":"<SHOP_UUID>","p_enabled":true}'
Invoke-RestMethod -Method Post -Uri "$env:VITE_SUPABASE_URL/rest/v1/rpc/set_inventory_integration" -Headers @{ apikey = $env:VITE_SUPABASE_PUBLISHABLE_KEY; Authorization = "Bearer <OWNER_AAL2_JWT>"; "Content-Type" = "application/json" } -Body $body
```
DISABLE COMMAND:
```powershell
$body = '{"p_shop":"<SHOP_UUID>","p_enabled":false}'
Invoke-RestMethod -Method Post -Uri "$env:VITE_SUPABASE_URL/rest/v1/rpc/set_inventory_integration" -Headers @{ apikey = $env:VITE_SUPABASE_PUBLISHABLE_KEY; Authorization = "Bearer <OWNER_AAL2_JWT>"; "Content-Type" = "application/json" } -Body $body
```
ROLLBACK COMMAND:
```powershell
$body = '{"p_shop":"<SHOP_UUID>","p_enabled":true}'
Invoke-RestMethod -Method Post -Uri "$env:VITE_SUPABASE_URL/rest/v1/rpc/set_inventory_integration" -Headers @{ apikey = $env:VITE_SUPABASE_PUBLISHABLE_KEY; Authorization = "Bearer <OWNER_AAL2_JWT>"; "Content-Type" = "application/json" } -Body $body
```
BUILD COMMAND:
```powershell
# Runtime DB setting synced to localStorage — no rebuild required.
```
TEST COMMAND:
```powershell
node --test tests/void-inventory-data.test.ts
```
DEPENDENCIES: Migration `20261223001200_void_inventory_and_data_management.sql` and owner AAL2 session.
AUTHORIZATION REQUIREMENTS: Owner AAL2 session.
VERIFICATION STATUS: `READY`

---

FEATURE: `PUSH_DISPATCH_SECRET` / `PUSH_DISPATCH_SHA256` / `FIREBASE_SERVICE_ACCOUNT` (`push-dispatch` Edge Function)
FILE: `supabase/functions/push-dispatch/index.ts` / `supabase/functions/push-dispatch/authorize.ts` / `supabase/functions/integration-health/handler.ts` / `scripts/configure-staging-push.ps1`
LINE: `push-dispatch/index.ts:8-9,24-31`, `authorize.ts:3-10`, `integration-health/handler.ts:44-49`, `configure-staging-push.ps1:17-37`
CURRENT VALUE: External Supabase Edge Function secrets (not committed to git)
DEFAULT VALUE: Unset (returns HTTP `403` / `503`)
STAGING VALUE: Dedicated `emiguard-push@emiguard-staging.iam.gserviceaccount.com` + `PUSH_DISPATCH_SHA256` (64 hex chars)
PRODUCTION VALUE: Dedicated production Firebase sender service account + rotated secret digest (`--no-verify-jwt`, protected by timing-safe `x-dispatch-secret` SHA-256 check)
ENABLE COMMAND:
```powershell
# Staging helper (dry-run first, then -Apply):
$env:GOOGLE_APPLICATION_CREDENTIALS = "<PATH_TO_LOCAL_STAGING_SENDER_JSON>"
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/configure-staging-push.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/configure-staging-push.ps1 -Apply

# Manual generic secret configuration:
npx supabase secrets set FIREBASE_SERVICE_ACCOUNT="<SERVICE_ACCOUNT_JSON>" PUSH_DISPATCH_SHA256="<64_HEX_SHA256>"
npx supabase functions deploy push-dispatch --no-verify-jwt
```
DISABLE COMMAND:
```powershell
npx supabase secrets unset PUSH_DISPATCH_SECRET PUSH_DISPATCH_SHA256 FIREBASE_SERVICE_ACCOUNT
```
ROLLBACK COMMAND:
```powershell
npx supabase secrets unset PUSH_DISPATCH_SECRET PUSH_DISPATCH_SHA256 FIREBASE_SERVICE_ACCOUNT
```
BUILD COMMAND:
```powershell
node scripts/staging-functions.mjs
```
TEST COMMAND:
```powershell
node --test tests/push.test.ts
```
DEPENDENCIES: Firebase Admin service account JSON (`client_email`, `private_key`, `project_id`), `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `PUSH_DISPATCH_SHA256` (preferred) or `PUSH_DISPATCH_SECRET` (>= 32 chars), `pg_cron` job `emiguard-push-drain`.
AUTHORIZATION REQUIREMENTS: Supabase CLI login + project secret write access + Firebase service account.
VERIFICATION STATUS: `ENABLED_NOT_VERIFIED` (staging script exists; production sender credentials not yet provisioned).

---

FEATURE: `STAFF_ORIGIN` & `INTEGRATION_SHOP_ID` (`integration-health`, `razorpay-sandbox`, `sign-restore-code` CORS & tenant guard)
FILE: `supabase/functions/integration-health/handler.ts` / `supabase/functions/razorpay-sandbox/index.ts` / `supabase/functions/sign-restore-code/index.ts`
LINE: `integration-health/handler.ts:3,23,30`, `razorpay-sandbox/index.ts:5,32`, `sign-restore-code/index.ts:7,16`
CURRENT VALUE: External Supabase Edge Function secrets (unset fails closed with HTTP `403`)
DEFAULT VALUE: Unset (all browser calls return `403`)
STAGING VALUE: Exact staging web origin + staging shop UUID
PRODUCTION VALUE: Exact production web origin + production shop UUID
ENABLE COMMAND:
```powershell
npx supabase secrets set STAFF_ORIGIN="https://<STAFF_WEB_ORIGIN>" INTEGRATION_SHOP_ID="<SHOP_UUID>"
npx supabase functions deploy integration-health
```
DISABLE COMMAND:
```powershell
npx supabase secrets unset STAFF_ORIGIN INTEGRATION_SHOP_ID
```
ROLLBACK COMMAND:
```powershell
npx supabase secrets unset STAFF_ORIGIN INTEGRATION_SHOP_ID
```
BUILD COMMAND:
```powershell
node scripts/staging-functions.mjs
```
TEST COMMAND:
```powershell
deno test supabase/functions/integration-health/handler_test.ts
```
DEPENDENCIES: Exact Origin header match (no wildcard `*`).
AUTHORIZATION REQUIREMENTS: Supabase Edge Function secret write permission.
VERIFICATION STATUS: `CONFIGURATION_MISSING` (must be set per target hosted project; Deno runtime tests not executed in this Node-only environment).

---

FEATURE: `import.meta.env.DEV` / `import.meta.env.PROD` / `import.meta.env.MODE` / `import.meta.env.BASE_URL` (Web compile-time environment gates)
FILE: `admin-web/main.tsx` / `admin-web/src/modules/auth/pages/auth.tsx` / `customer-web/portal.tsx`
LINE: `admin-web/main.tsx:870,2655,3072-3076`, `admin-web/src/modules/auth/pages/auth.tsx:297,320`, `customer-web/portal.tsx:58`
CURRENT VALUE: Set automatically by Vite (`vite` = `DEV:true`, `vite build` = `PROD:true`, `vite build --mode demo` = `MODE:"demo"`)
DEFAULT VALUE: Production build (`PROD:true`, `DEV:false`, `MODE:"production"`, `BASE_URL:"/"`)
STAGING VALUE: Same as production (use `VITE_EMIGUARD_PROFILE=staging` if needed for QA)
PRODUCTION VALUE: `PROD:true`, `DEV:false` (hides Design System nav item `i === 16`), `MODE:"production"` (registers `sw.js`, disables demo fallback)
ENABLE COMMAND:
```powershell
# Local dev server (shows Design System nav item i === 16, disables SW):
npm run dev
# Local isolated demo build (disables Supabase client & SW):
npm run build:demo
```
DISABLE COMMAND:
```powershell
# Standard production build (hides Design System page, enables SW, forbids demo fallback):
npm run build
```
ROLLBACK COMMAND:
```powershell
npm run build
```
BUILD COMMAND:
```powershell
npm run build
```
TEST COMMAND:
```powershell
npm run typecheck
```
DEPENDENCIES: GitHub Pages builds pass `--base=/EMI/` (`.github/workflows/static.yml:48`).
AUTHORIZATION REQUIREMENTS: None.
VERIFICATION STATUS: `READY`

---

FEATURE: Ops Script Environment Variables (`EMIGUARD_ENROLLMENT_TOKEN`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `ANDROID_HOME`)
FILE: `scripts/emergency-unlock-code.mjs` / `scripts/send-apk-telegram.mjs` / `scripts/verify-release-apk.ps1`
LINE: `emergency-unlock-code.mjs:13`, `send-apk-telegram.mjs:13-14`, `verify-release-apk.ps1:14`
CURRENT VALUE: Unset (scripts fail closed if missing)
DEFAULT VALUE: Unset
STAGING VALUE: Set transiently in operator shell only (never commit)
PRODUCTION VALUE: Set transiently in operator shell only (never commit)
ENABLE COMMAND:
```powershell
# Offline daily-rotating emergency unlock helper (counter recovery only):
$env:EMIGUARD_ENROLLMENT_TOKEN = "<ONE_TIME_TOKEN>"
node scripts/emergency-unlock-code.mjs <LOAN_UUID>

# Optional APK upload to Telegram Bot API (max 50 MB):
$env:TELEGRAM_BOT_TOKEN = "<ROTATED_BOT_TOKEN>"
$env:TELEGRAM_CHAT_ID = "<NUMERIC_CHAT_ID>"
node scripts/send-apk-telegram.mjs dist-android/EMIGuard-debug.apk
```
DISABLE COMMAND:
```powershell
Remove-Item Env:EMIGUARD_ENROLLMENT_TOKEN, Env:TELEGRAM_BOT_TOKEN, Env:TELEGRAM_CHAT_ID -ErrorAction SilentlyContinue
```
ROLLBACK COMMAND:
```powershell
Remove-Item Env:EMIGUARD_ENROLLMENT_TOKEN, Env:TELEGRAM_BOT_TOKEN, Env:TELEGRAM_CHAT_ID -ErrorAction SilentlyContinue
```
BUILD COMMAND:
```powershell
# Utility scripts — no build required.
```
TEST COMMAND:
```powershell
node scripts/check-secrets.mjs
```
DEPENDENCIES: Never hardcode or commit tokens.
AUTHORIZATION REQUIREMENTS: Operator possession of rotated credentials / enrollment token.
VERIFICATION STATUS: `READY`

---

FEATURE: Safety Invariants (`unlockAlwaysAllowed`, `stopRingAlwaysAllowed`, `releaseAlwaysAllowed`)
FILE: `config/device-restriction-config.json` / `android-app/src/main/java/in/emiguard/portal/EmiguardFeatureFlags.kt` / `scripts/generate-restriction-flags.mjs`
LINE: `config/device-restriction-config.json:6-8`, `EmiguardFeatureFlags.kt:11-13`, `generate-restriction-flags.mjs:29-33,59-61`
CURRENT VALUE: `true` (hardcoded `const val` invariants)
DEFAULT VALUE: `true`
STAGING VALUE: `true`
PRODUCTION VALUE: `true` (must never be `false`)
ENABLE COMMAND:
```powershell
node scripts/generate-restriction-flags.mjs --check
```
DISABLE COMMAND:
```powershell
# NOT PERMITTED — generator and tests strictly reject setting any safety invariant to false.
```
ROLLBACK COMMAND:
```powershell
git checkout -- config/device-restriction-config.json android-app/src/main/java/in/emiguard/portal/EmiguardFeatureFlags.kt supabase/generated/restriction_flags.sql
node scripts/generate-restriction-flags.mjs --check
```
BUILD COMMAND:
```powershell
node scripts/generate-restriction-flags.mjs --check
```
TEST COMMAND:
```powershell
node --test tests/capability-guards.test.ts tests/feature-flag-docs.test.ts
```
DEPENDENCIES: None.
AUTHORIZATION REQUIREMENTS: Immutable safety invariant.
VERIFICATION STATUS: `READY`

---

## GROUP B — Authorized Staging & Spare-Phone QA Features

Intended **only** for dedicated non-customer staging backends and owner-authorized spare QA handsets. Never target real customer devices or `EMIGUARD_PRODUCTION_ORIGIN`.

---

FEATURE: `profiles.staging.*` (9 restriction flags in JSON config for staging/QA builds)
FILE: `config/device-restriction-config.json` / `supabase/generated/restriction_flags.sql` / `android-app/src/main/java/in/emiguard/portal/EmiguardFeatureFlags.kt`
LINE: `config/device-restriction-config.json:11-21`, `restriction_flags.sql:8,17`, `EmiguardFeatureFlags.kt:16-41`
CURRENT VALUE: All 9 keys `true` (`realRestrictionsEnabled`, `blockFactoryResetDuringEmi`, `blockSafeBootDuringEmi`, `blockAppsControlDuringEmi`, `blockUninstallDuringEmi`, `applyProtectionOnProvisioning`, `enforceProtectionOnSync`, `autoEnterLockTaskOnResume`, `allowRemoteLockCommands`)
DEFAULT VALUE: `true` (staging profile only — production remains all `false`)
STAGING VALUE: `true`
PRODUCTION VALUE: N/A (only compiled when `EMIGUARD_PROFILE=staging`)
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
ROLLBACK COMMAND:
```powershell
git checkout -- config/device-restriction-config.json android-app/src/main/java/in/emiguard/portal/EmiguardFeatureFlags.kt supabase/generated/restriction_flags.sql
node scripts/generate-restriction-flags.mjs --check
```
BUILD COMMAND:
```powershell
$env:EMIGUARD_PROFILE = "staging"
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/build-android.ps1 -Mode debug
```
TEST COMMAND:
```powershell
node scripts/generate-restriction-flags.mjs --check
node --test tests/capability-guards.test.ts tests/feature-flag-docs.test.ts
```
DEPENDENCIES: `EMIGUARD_PROFILE=staging` + Device Owner QR provisioning on a spare handset. Does not affect `profiles.production.*`. Note: `supabase/generated/restriction_flags.sql` helpers are currently not called by runtime SQL migrations.
AUTHORIZATION REQUIREMENTS: Dedicated spare QA handset only.
VERIFICATION STATUS: `ENABLED_NOT_VERIFIED` (compiled for staging/QA; requires physical multi-OEM handset verification).

---

FEATURE: `EMIGUARD_PROFILE` & `EMIGUARD_ENABLE_REAL_RESTRICTIONS` (Staging APK build-time override)
FILE: `android-app/build.gradle`
LINE: `122-142`
CURRENT VALUE: defaults to `production` (`ENABLE_REAL_RESTRICTIONS = false`, all 8 `FLAG_* = false`)
DEFAULT VALUE: `EMIGUARD_PROFILE='production'`, `EMIGUARD_ENABLE_REAL_RESTRICTIONS=unset`
STAGING VALUE: `EMIGUARD_PROFILE='staging'`, `EMIGUARD_ENABLE_REAL_RESTRICTIONS='true'` (or unset; only `'false'` disables staging)
PRODUCTION VALUE: `EMIGUARD_PROFILE='production'` (`EMIGUARD_ENABLE_REAL_RESTRICTIONS='true'` throws `GradleException` at lines `130-132`)
ENABLE COMMAND:
```powershell
$env:EMIGUARD_PROFILE = "staging"
$env:EMIGUARD_ENABLE_REAL_RESTRICTIONS = "true"
$env:EMIGUARD_ANDROID_ENV = "staging"
```
DISABLE COMMAND:
```powershell
$env:EMIGUARD_PROFILE = "production"
Remove-Item Env:EMIGUARD_ENABLE_REAL_RESTRICTIONS, Env:EMIGUARD_ANDROID_ENV -ErrorAction SilentlyContinue
```
ROLLBACK COMMAND:
```powershell
$env:EMIGUARD_PROFILE = "production"
Remove-Item Env:EMIGUARD_ENABLE_REAL_RESTRICTIONS, Env:EMIGUARD_ANDROID_ENV -ErrorAction SilentlyContinue
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/build-android.ps1 -Mode debug
```
BUILD COMMAND:
```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/build-android.ps1 -Mode debug
```
TEST COMMAND:
```powershell
Select-String -Path "android-app/build/generated/source/buildConfig/debug/in/emiguard/portal/BuildConfig.java" -Pattern "RESTRICTION_PROFILE|ENABLE_REAL_RESTRICTIONS|FLAG_"
```
DEPENDENCIES: `config/device-restriction-config.json` `profiles.staging.realRestrictionsEnabled=true`, staging backend URL & publishable key.
AUTHORIZATION REQUIREMENTS: Spare QA handset only; prohibited for `production`.
VERIFICATION STATUS: `ENABLED_NOT_VERIFIED`

---

FEATURE: `stagingRelease` (Signed staging QA build with real restrictions kept FALSE)
FILE: `android-app/build.gradle`
LINE: `29-39, 218-232`
CURRENT VALUE: Disabled unless explicitly built with signing secrets
DEFAULT VALUE: Requires `EMIGUARD_PROFILE='production'` (`preStagingReleaseBuild` lines `228-230` throws otherwise)
STAGING VALUE: Signed non-debuggable staging APK with all commercial restriction flags `false`
PRODUCTION VALUE: Not for customer release (use `release`)
ENABLE COMMAND:
```powershell
$env:EMIGUARD_PROFILE = "production"
$env:EMIGUARD_BACKEND_URL = "https://<STAGING_PROJECT>.supabase.co"
$env:EMIGUARD_PUBLISHABLE_KEY = "sb_publishable_<STAGING_KEY>"
$env:EMIGUARD_KEYSTORE = "<PATH_TO_KEYSTORE>"
$env:EMIGUARD_STORE_PASSWORD = "<STORE_PASSWORD>"
$env:EMIGUARD_KEY_ALIAS = "<KEY_ALIAS>"
$env:EMIGUARD_KEY_PASSWORD = "<KEY_PASSWORD>"
```
DISABLE COMMAND:
```powershell
Remove-Item Env:EMIGUARD_KEYSTORE, Env:EMIGUARD_STORE_PASSWORD, Env:EMIGUARD_KEY_ALIAS, Env:EMIGUARD_KEY_PASSWORD -ErrorAction SilentlyContinue
```
ROLLBACK COMMAND:
```powershell
Remove-Item Env:EMIGUARD_KEYSTORE, Env:EMIGUARD_STORE_PASSWORD, Env:EMIGUARD_KEY_ALIAS, Env:EMIGUARD_KEY_PASSWORD -ErrorAction SilentlyContinue
```
BUILD COMMAND:
```powershell
Push-Location android-app; .\gradlew.bat --no-daemon assembleStagingRelease; Pop-Location
```
TEST COMMAND:
```powershell
Push-Location android-app; .\gradlew.bat --no-daemon testStagingReleaseUnitTest; Pop-Location
```
DEPENDENCIES: Permanent release keystore, staging HTTPS URL + publishable key.
AUTHORIZATION REQUIREMENTS: Signing keystore access.
VERIFICATION STATUS: `CONFIGURATION_MISSING` (local keystore not in repository).

---

FEATURE: `dpcQaRelease` (`EMIGUARD_CONFIRM_SPARE_HANDSET_QA`, `0.21.1-dpc-qa`, code 22)
FILE: `android-app/build.gradle`
LINE: `40-50, 151-156, 196-217`
CURRENT VALUE: QA-only signed release variant (`IS_DPC_QA_BUILD=true`, `IS_HARDWARE_QA_BUILD=false`)
DEFAULT VALUE: Blocked unless `EMIGUARD_CONFIRM_SPARE_HANDSET_QA=YES` & `EMIGUARD_PROFILE=staging` & non-prod origin
STAGING VALUE: Spare-handset DPC QA APK only
PRODUCTION VALUE: Prohibited (refuses `EMIGUARD_PRODUCTION_ORIGIN`)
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
ROLLBACK COMMAND:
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
DEPENDENCIES: Permanent release keystore, non-production origin, explicit `YES` confirmation.
AUTHORIZATION REQUIREMENTS: Owner confirmation that device is an authorized spare handset.
VERIFICATION STATUS: `CONFIGURATION_MISSING` (signing credentials external to repo).

---

FEATURE: `hardwareQaRelease` (`EMIGUARD_CONFIRM_HARDWARE_QA`, `0.23.0-hw-qa`, code 24)
FILE: `android-app/build.gradle` / `android-app/src/main/java/in/emiguard/portal/CustomerActivity.kt` / `android-app/src/main/java/in/emiguard/portal/ui/HardwareQaPanel.kt` / `android-app/src/main/java/in/emiguard/portal/ui/QaHardwareHome.kt`
LINE: `android-app/build.gradle:51-61,157-162,174-195`, `CustomerActivity.kt:621`, `HardwareQaPanel.kt:25,90,102,125`, `QaHardwareHome.kt:36,117`
CURRENT VALUE: QA-only signed release variant (`IS_DPC_QA_BUILD=true`, `IS_HARDWARE_QA_BUILD=true`)
DEFAULT VALUE: Blocked unless `EMIGUARD_CONFIRM_HARDWARE_QA=YES` & `EMIGUARD_PROFILE=staging` & non-prod origin
STAGING VALUE: Stripped-down `QaHardwareHome` UI + local 15s/20s auto-unlock OS self-test panel
PRODUCTION VALUE: Prohibited (refuses `EMIGUARD_PRODUCTION_ORIGIN`)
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
ROLLBACK COMMAND:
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
DEPENDENCIES: Permanent release keystore, non-production origin, Device Owner spare handset, explicit `YES` confirmation.
AUTHORIZATION REQUIREMENTS: Owner confirmation that device is a dedicated spare phone.
VERIFICATION STATUS: `CONFIGURATION_MISSING` (signing credentials external to repo).

---

FEATURE: `VITE_EMIGUARD_PROFILE` (Admin Web staging restriction buttons)
FILE: `admin-web/src/modules/devices/pages/device-financing.tsx` / `.github/workflows/static.yml`
LINE: `admin-web/src/modules/devices/pages/device-financing.tsx:717,735`, `.github/workflows/static.yml:7-11,42`
CURRENT VALUE: unset / `"production"` (partial & full lock buttons disabled in prod web builds)
DEFAULT VALUE: `"production"` (`stagingProfile = false`)
STAGING VALUE: `"staging"` (via `inputs.staging_profile=true` on manual `static.yml` dispatch or local env var)
PRODUCTION VALUE: `"production"`
ENABLE COMMAND:
```powershell
$env:VITE_EMIGUARD_PROFILE = "staging"
```
DISABLE COMMAND:
```powershell
$env:VITE_EMIGUARD_PROFILE = "production"
# or: Remove-Item Env:VITE_EMIGUARD_PROFILE -ErrorAction SilentlyContinue
```
ROLLBACK COMMAND:
```powershell
$env:VITE_EMIGUARD_PROFILE = "production"
npm run build
```
BUILD COMMAND:
```powershell
npm run build
```
TEST COMMAND:
```powershell
node --test tests/capability-guards.test.ts
```
DEPENDENCIES: Rebuild required after changing env var. Never bypasses backend DPD/notice/dispute checks or Android `ENABLE_REAL_RESTRICTIONS`.
AUTHORIZATION REQUIREMENTS: Staging QA web deployment only.
VERIFICATION STATUS: `READY`

---

FEATURE: `is_qa_fixture` / `qa_simulated_dpd` / `set_qa_fixture_mode` (Simulated 35/65 DPD on flagged QA fixture loans)
FILE: `supabase/migrations/20261224002200_qa_fixture_mode.sql` / `admin-web/src/modules/devices/pages/device-financing.tsx`
LINE: `20261224002200_qa_fixture_mode.sql:7-9,59,214-291`, `device-financing.tsx:1066-1096`
CURRENT VALUE: `false` / `0` on all real agreements (RPC strictly rejects non-fixture loans with `42501`)
DEFAULT VALUE: `is_qa_fixture = false`, `qa_simulated_dpd = 0`
STAGING VALUE: Opt-in per fictional QA loan (`0`, `35`, or `65` DPD; auto-inserts `[QA_FIXTURE]` notices)
PRODUCTION VALUE: `false` on all real customer agreements
ENABLE COMMAND:
```powershell
$body = '{"p_shop":"<SHOP_UUID>","p_loan":"<QA_LOAN_UUID>","p_enabled":true,"p_simulated_dpd":65}'
Invoke-RestMethod -Method Post -Uri "$env:VITE_SUPABASE_URL/rest/v1/rpc/set_qa_fixture_mode" -Headers @{ apikey = $env:VITE_SUPABASE_PUBLISHABLE_KEY; Authorization = "Bearer <OWNER_AAL2_JWT>"; "Content-Type" = "application/json" } -Body $body
```
DISABLE COMMAND:
```powershell
$body = '{"p_shop":"<SHOP_UUID>","p_loan":"<QA_LOAN_UUID>","p_enabled":false,"p_simulated_dpd":0}'
Invoke-RestMethod -Method Post -Uri "$env:VITE_SUPABASE_URL/rest/v1/rpc/set_qa_fixture_mode" -Headers @{ apikey = $env:VITE_SUPABASE_PUBLISHABLE_KEY; Authorization = "Bearer <OWNER_AAL2_JWT>"; "Content-Type" = "application/json" } -Body $body
```
ROLLBACK COMMAND:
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
DEPENDENCIES: Staging loan already flagged `is_qa_fixture = true` + AAL2 owner session.
AUTHORIZATION REQUIREMENTS: Owner AAL2 session.
VERIFICATION STATUS: `READY`

---

FEATURE: `ENABLE_RAZORPAY_SANDBOX` & `EMIGUARD_ENV` (`razorpay-sandbox` Edge Function)
FILE: `supabase/functions/razorpay-sandbox/index.ts` / `supabase/functions/integration-health/handler.ts`
LINE: `razorpay-sandbox/index.ts:3-5,30,36-47`, `integration-health/handler.ts:64-79`
CURRENT VALUE: unset / disabled (returns HTTP `403` when not `"true"`)
DEFAULT VALUE: disabled
STAGING VALUE: `ENABLE_RAZORPAY_SANDBOX="true"`, `EMIGUARD_ENV="sandbox"`, `rzp_test_*` keys only
PRODUCTION VALUE: `false` / unset (live payment gateway not implemented)
ENABLE COMMAND:
```powershell
npx supabase secrets set ENABLE_RAZORPAY_SANDBOX="true" EMIGUARD_ENV="sandbox" RAZORPAY_SHOP_ID="<SHOP_UUID>" RAZORPAY_TEST_KEY_ID="rzp_test_<KEY>" RAZORPAY_TEST_KEY_SECRET="<SECRET>" RAZORPAY_TEST_ACCOUNT_ID="<MERCHANT_ID>" RAZORPAY_TEST_WEBHOOK_SECRET="<WEBHOOK_SECRET>" STAFF_ORIGIN="https://<STAFF_WEB_ORIGIN>"
npx supabase functions deploy razorpay-sandbox
```
DISABLE COMMAND:
```powershell
npx supabase secrets set ENABLE_RAZORPAY_SANDBOX="false"
```
ROLLBACK COMMAND:
```powershell
npx supabase secrets set ENABLE_RAZORPAY_SANDBOX="false"
```
BUILD COMMAND:
```powershell
node scripts/staging-functions.mjs
```
TEST COMMAND:
```powershell
node --test tests/gateway.test.ts
```
DEPENDENCIES: Razorpay test-mode keys (`rzp_test_*`), merchant account ID, webhook secret, `STAFF_ORIGIN`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`.
AUTHORIZATION REQUIREMENTS: Razorpay sandbox merchant account; cannot process live payments.
VERIFICATION STATUS: `CONFIGURATION_MISSING` (sandbox-only; live gateway not authorized/implemented).

---

## GROUP C — Production Device-Management & Blocked Features

No bypass commands are provided. Gradle, generator, SQL triggers, and provider contracts intentionally keep these disabled until verified external authorization and legal sign-off are completed.

---

FEATURE: `profiles.production.*` (All 9 production device restriction flags)
FILE: `config/device-restriction-config.json` / `android-app/build.gradle` / `scripts/generate-restriction-flags.mjs` / `supabase/generated/restriction_flags.sql`
LINE: `config/device-restriction-config.json:22-32`, `android-app/build.gradle:128-142`, `scripts/generate-restriction-flags.mjs:41-45`, `restriction_flags.sql:9,18`
CURRENT VALUE: All 9 keys `false` (`ENABLE_REAL_RESTRICTIONS = false`)
DEFAULT VALUE: All `false`
STAGING VALUE: N/A (see `profiles.staging.*`)
PRODUCTION VALUE: All `false`
ENABLE COMMAND:
```powershell
# BLOCKED — no enable command permitted before external authorization.
# Setting EMIGUARD_ENABLE_REAL_RESTRICTIONS=true with EMIGUARD_PROFILE=production throws GradleException (android-app/build.gradle:130-132).
```
DISABLE COMMAND:
```powershell
git checkout -- config/device-restriction-config.json android-app/src/main/java/in/emiguard/portal/EmiguardFeatureFlags.kt supabase/generated/restriction_flags.sql
node scripts/generate-restriction-flags.mjs --check
```
ROLLBACK COMMAND:
```powershell
git checkout -- config/device-restriction-config.json android-app/src/main/java/in/emiguard/portal/EmiguardFeatureFlags.kt supabase/generated/restriction_flags.sql
node scripts/generate-restriction-flags.mjs --check
```
BUILD COMMAND:
```powershell
$env:EMIGUARD_PROFILE = "production"
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/build-android.ps1 -Mode debug
```
TEST COMMAND:
```powershell
node scripts/generate-restriction-flags.mjs --check
node --test tests/capability-guards.test.ts tests/feature-flag-docs.test.ts
```
DEPENDENCIES: Signed Google DLC (Globetek / Trustonic) or OEM financing-provider agreement, written Indian legal / RBI-2026 / DPDP Act sign-off, dedicated non-staging Supabase/Firebase production projects, permanent release signing keystores, physical multi-OEM QA sign-off (`PHYSICAL_DEVICE_QA_GUIDE.md`).
AUTHORIZATION REQUIREMENTS: External Google DLC / OEM authorization + independent legal review.
VERIFICATION STATUS: `EXTERNAL_AUTHORIZATION_REQUIRED`

---

FEATURE: `OfficialDeviceLockManagerProvider` (`programAuthorized` / `officialDeviceLockAuthorized`)
FILE: `android-app/src/main/java/in/emiguard/portal/FinancingProvider.kt` / `android-app/src/main/java/in/emiguard/portal/DeviceCompatibilityEngine.kt`
LINE: `FinancingProvider.kt:97-124,180,185`, `DeviceCompatibilityEngine.kt:100,118,125,133`
CURRENT VALUE: `programAuthorized = false`, `officialDeviceLockAuthorized = false`, `isAuthorizedForConsumerFinancing = false`
DEFAULT VALUE: `false`
STAGING VALUE: `false`
PRODUCTION VALUE: `false`
ENABLE COMMAND:
```powershell
# BLOCKED — placeholder returns UnsupportedDeviceProvider even if programAuthorized=true until official Android 14+ DeviceLockManager adapter (Globetek or Trustonic) is implemented & verified.
```
DISABLE COMMAND:
```powershell
Select-String -Path "android-app/src/**/*.kt" -Pattern "isAuthorizedForConsumerFinancing\s*=\s*true"
```
ROLLBACK COMMAND:
```powershell
# Keep ProviderRouter.select defaults false.
```
BUILD COMMAND:
```powershell
Push-Location android-app; .\gradlew.bat --no-daemon testDebugUnitTest --tests "in.emiguard.portal.DpcQaIntegrationTest"; Pop-Location
```
TEST COMMAND:
```powershell
Push-Location android-app; .\gradlew.bat --no-daemon testDebugUnitTest --tests "in.emiguard.portal.DeviceCompatibilityTest"; Pop-Location
```
DEPENDENCIES: Google Device Lock Controller onboarding (Globetek / Trustonic), verified partner SDK/API adapter, device attestation.
AUTHORIZATION REQUIREMENTS: Official Google DLC partner contract.
VERIFICATION STATUS: `EXTERNAL_AUTHORIZATION_REQUIRED`

---

FEATURE: `AuthorizedOemFinancingProvider` (`oemAgreementActive` / `oemFinancingAuthorized`)
FILE: `android-app/src/main/java/in/emiguard/portal/FinancingProvider.kt` / `android-app/src/main/java/in/emiguard/portal/DeviceCompatibilityEngine.kt`
LINE: `FinancingProvider.kt:127-146,181,186`, `DeviceCompatibilityEngine.kt:101,118,125,134`
CURRENT VALUE: `oemAgreementActive = false`, `oemFinancingAuthorized = false`, `isAuthorizedForConsumerFinancing = false`
DEFAULT VALUE: `false`
STAGING VALUE: `false`
PRODUCTION VALUE: `false`
ENABLE COMMAND:
```powershell
# BLOCKED — placeholder returns UnsupportedDeviceProvider even if oemAgreementActive=true until signed OEM SDK/API adapter is implemented & verified.
```
DISABLE COMMAND:
```powershell
Select-String -Path "android-app/src/**/*.kt" -Pattern "isAuthorizedForConsumerFinancing\s*=\s*true"
```
ROLLBACK COMMAND:
```powershell
# Keep ProviderRouter.select defaults false.
```
BUILD COMMAND:
```powershell
Push-Location android-app; .\gradlew.bat --no-daemon testDebugUnitTest --tests "in.emiguard.portal.DpcQaIntegrationTest"; Pop-Location
```
TEST COMMAND:
```powershell
Push-Location android-app; .\gradlew.bat --no-daemon testDebugUnitTest --tests "in.emiguard.portal.DeviceCompatibilityTest"; Pop-Location
```
DEPENDENCIES: Signed OEM commercial financing API agreement, OEM SDK/credentials, physical-device QA.
AUTHORIZATION REQUIREMENTS: Official OEM commercial agreement.
VERIFICATION STATUS: `EXTERNAL_AUTHORIZATION_REQUIRED`

---

FEATURE: `RESTORE_SIGNING_PRIVATE_KEY` (`sign-restore-code` Ed25519 offline restoration signer; paired Android public key env var: `EMIGUARD_RESTORE_SIGNING_PUBLIC_KEY`)
FILE: `supabase/functions/sign-restore-code/index.ts`
LINE: `7, 22-28, 64-75`
CURRENT VALUE: unset (returns HTTP `503`)
DEFAULT VALUE: unset
STAGING VALUE: unset (Android client currently verifies HMAC-SHA256 `EMIGUARD-RESTORE-1` for API 26–32 compatibility)
PRODUCTION VALUE: unset until client-side Ed25519 verifier is shipped
ENABLE COMMAND:
```powershell
npx supabase secrets set RESTORE_SIGNING_PRIVATE_KEY="<PKCS8_ED25519_PEM>" STAFF_ORIGIN="https://<STAFF_WEB_ORIGIN>"
npx supabase functions deploy sign-restore-code
```
DISABLE COMMAND:
```powershell
npx supabase secrets unset RESTORE_SIGNING_PRIVATE_KEY
```
ROLLBACK COMMAND:
```powershell
npx supabase secrets unset RESTORE_SIGNING_PRIVATE_KEY
```
BUILD COMMAND:
```powershell
node scripts/staging-functions.mjs
# Bundles integration-health, razorpay-sandbox, push-dispatch, and sign-restore-code.
```
TEST COMMAND:
```powershell
node --test tests/p0-hardening.test.ts tests/security-hardening.test.ts
```
DEPENDENCIES: Ed25519 PKCS#8 private key, `STAFF_ORIGIN`, Android API 26–32 Ed25519 verifier library decision.
AUTHORIZATION REQUIREMENTS: Key management approval + client implementation.
VERIFICATION STATUS: `IMPLEMENTATION_INCOMPLETE` (server signer implemented; client Ed25519 verifier not yet implemented).

---

FEATURE: Background / stealth GPS (`reject_background_location` trigger)
FILE: `supabase/migrations/20261223001500_incident_device_assistance_guard.sql` / `android-app/src/main/AndroidManifest.xml`
LINE: `20261223001500_incident_device_assistance_guard.sql:29-37`, `AndroidManifest.xml:1-10`
CURRENT VALUE: Permanently blocked (`before insert on public.device_locations` always raises `42501`; no `ACCESS_BACKGROUND_LOCATION` permission)
DEFAULT VALUE: Blocked
STAGING VALUE: Blocked
PRODUCTION VALUE: Blocked
ENABLE COMMAND:
```powershell
# DISABLED BY DESIGN — only foreground, customer-consented location requests are permitted.
```
DISABLE COMMAND:
```powershell
node --test tests/capability-guards.test.ts tests/security-hardening.test.ts
```
ROLLBACK COMMAND:
```powershell
# Trigger must remain active.
```
BUILD COMMAND:
```powershell
# Not applicable (prohibited by privacy boundary).
```
TEST COMMAND:
```powershell
node --test tests/capability-guards.test.ts
```
DEPENDENCIES: None.
AUTHORIZATION REQUIREMENTS: Prohibited by privacy policy and architecture.
VERIFICATION STATUS: `DISABLED_BY_DESIGN`

---

FEATURE: Phone OTP SMS recovery (`external.phone` in Supabase Auth)
FILE: `scripts/check-hosted-readiness.mjs` / `android-app/src/main/java/in/emiguard/portal/CustomerActivity.kt` / `android-app/src/main/java/in/emiguard/portal/PortalRepository.kt`
LINE: `scripts/check-hosted-readiness.mjs:13-14`, `CustomerActivity.kt:194-223`, `PortalRepository.kt:47-49`
CURRENT VALUE: Client UI implemented; depends on Supabase Auth SMS provider (`external.phone`)
DEFAULT VALUE: `false` (until SMS provider configured in Supabase Dashboard)
STAGING VALUE: Provider-dependent
PRODUCTION VALUE: Requires DLT-registered Indian SMS sender + Supabase Auth Phone provider
ENABLE COMMAND:
```powershell
# Configure SMS provider in Supabase Dashboard -> Authentication -> Providers -> Phone, then probe:
node --env-file=.env.local scripts/check-hosted-readiness.mjs
```
DISABLE COMMAND:
```powershell
# Disable Phone provider in Supabase Dashboard -> Authentication -> Providers -> Phone.
```
ROLLBACK COMMAND:
```powershell
# Disable Phone provider in Supabase Dashboard -> Authentication -> Providers -> Phone.
```
BUILD COMMAND:
```powershell
# Runtime Supabase Auth setting — no rebuild required.
```
TEST COMMAND:
```powershell
node --test tests/phone-auth.test.ts
```
DEPENDENCIES: Commercial SMS provider, India DLT sender registration.
AUTHORIZATION REQUIREMENTS: External telecom/SMS provider onboarding.
VERIFICATION STATUS: `CONFIGURATION_MISSING`

---

## Device Management Controls Matrix (All 22 Controls)

| # | Control / Flag | Source File & Line | Staging | Production | Safety Invariant? | Readiness |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `realRestrictionsEnabled` / `ENABLE_REAL_RESTRICTIONS` / `REAL_RESTRICTIONS_ENABLED` | `config/device-restriction-config.json:12,23`, `EmiguardFeatureFlags.kt:16-17` | `true` | `false` | No | `EXTERNAL_AUTHORIZATION_REQUIRED` |
| 2 | `blockFactoryResetDuringEmi` / `FLAG_BLOCK_FACTORY_RESET_DURING_EMI` | `config/device-restriction-config.json:13,24`, `DeviceControlManager.kt:158` | `true` | `false` | No | `EXTERNAL_AUTHORIZATION_REQUIRED` |
| 3 | `blockSafeBootDuringEmi` / `FLAG_BLOCK_SAFE_BOOT_DURING_EMI` | `config/device-restriction-config.json:14,25`, `DeviceControlManager.kt:159` | `true` | `false` | No | `EXTERNAL_AUTHORIZATION_REQUIRED` |
| 4 | `blockAppsControlDuringEmi` / `FLAG_BLOCK_APPS_CONTROL_DURING_EMI` | `config/device-restriction-config.json:15,26`, `DeviceControlManager.kt:160` | `true` | `false` | No | `EXTERNAL_AUTHORIZATION_REQUIRED` |
| 5 | `blockUninstallDuringEmi` / `FLAG_BLOCK_UNINSTALL_DURING_EMI` | `config/device-restriction-config.json:16,27`, `DeviceControlManager.kt:161` | `true` | `false` | No | `EXTERNAL_AUTHORIZATION_REQUIRED` |
| 6 | `applyProtectionOnProvisioning` / `FLAG_APPLY_PROTECTION_ON_PROVISIONING` | `config/device-restriction-config.json:17,28`, `AdminPolicyComplianceActivity.kt:15`, `EmiguardDeviceAdminReceiver.kt:19` | `true` | `false` | No | `EXTERNAL_AUTHORIZATION_REQUIRED` |
| 7 | `enforceProtectionOnSync` / `FLAG_ENFORCE_PROTECTION_ON_SYNC` | `config/device-restriction-config.json:18,29`, `DeviceSyncJobService.kt:176` | `true` | `false` | No | `EXTERNAL_AUTHORIZATION_REQUIRED` |
| 8 | `autoEnterLockTaskOnResume` / `FLAG_AUTO_ENTER_LOCK_TASK_ON_RESUME` | `config/device-restriction-config.json:19,30`, `CustomerActivity.kt:435` | `true` | `false` | No | `EXTERNAL_AUTHORIZATION_REQUIRED` |
| 9 | `allowRemoteLockCommands` / `FLAG_ALLOW_REMOTE_LOCK_COMMANDS` | `config/device-restriction-config.json:20,31`, `DeviceSyncJobService.kt:219` | `true` | `false` | No | `EXTERNAL_AUTHORIZATION_REQUIRED` |
| 10 | `unlockAlwaysAllowed` / `UNLOCK_ALWAYS_ALLOWED` | `config/device-restriction-config.json:6`, `EmiguardFeatureFlags.kt:11` | `true` | `true` | **Yes** | `READY` |
| 11 | `stopRingAlwaysAllowed` / `STOP_RING_ALWAYS_ALLOWED` | `config/device-restriction-config.json:7`, `EmiguardFeatureFlags.kt:12` | `true` | `true` | **Yes** | `READY` |
| 12 | `releaseAlwaysAllowed` / `RELEASE_ALWAYS_ALLOWED` | `config/device-restriction-config.json:8`, `EmiguardFeatureFlags.kt:13` | `true` | `true` | **Yes** | `READY` |
| 13 | `ring_phone` (`RING_PHONE`, 30s auto-stop) | `20261224002100_ring_and_location_requests.sql:9`, `DeviceSyncJobService.kt:193-197` | Enabled | Enabled | No | `ENABLED_NOT_VERIFIED` |
| 14 | `stop_ring` (`STOP_RING`) | `20261224002100_ring_and_location_requests.sql:9`, `DeviceSyncJobService.kt:198-201` | Enabled | Enabled | **Yes** | `ENABLED_NOT_VERIFIED` |
| 15 | `locate_device` (`LOCATE_DEVICE`, foreground consent prompt only) | `20261224002100_ring_and_location_requests.sql:9`, `DeviceSyncJobService.kt:206-211` | Enabled | Enabled | No | `ENABLED_NOT_VERIFIED` |
| 16 | `reject_background_location` (blocks all `device_locations` inserts) | `20261223001500_incident_device_assistance_guard.sql:29-37` | Blocked | Blocked | **Yes** | `DISABLED_BY_DESIGN` |
| 17 | `manual_control_mode` (shop-level manual-only safeguard) | `20261222180000_manual_device_control_mode.sql:9` | `true` | `true` | No | `READY` |
| 18 | `device_owner_dpc` (self-managed DO mode reporting) | `DeviceControlManager.kt:67-71` | Active on QA | Inactive | No | `EXTERNAL_AUTHORIZATION_REQUIRED` |
| 19 | `OfficialDeviceLockManagerProvider` (Globetek / Trustonic) | `FinancingProvider.kt:97-124` | `false` | `false` | No | `EXTERNAL_AUTHORIZATION_REQUIRED` |
| 20 | `AuthorizedOemFinancingProvider` | `FinancingProvider.kt:127-146` | `false` | `false` | No | `EXTERNAL_AUTHORIZATION_REQUIRED` |
| 21 | `ManagedDeviceTestProvider` (lab-only, never consumer) | `FinancingProvider.kt:69-94,187` | `false` | `false` | No | `DISABLED_BY_DESIGN` |
| 22 | `QaHardwareHome` / `HardwareQaPanel` (`IS_HARDWARE_QA_BUILD`) | `CustomerActivity.kt:621`, `HardwareQaPanel.kt:25`, `QaHardwareHome.kt:36` | `hardwareQaRelease` only | `false` | No | `CONFIGURATION_MISSING` |

---

## Financial Eligibility Gates (Enforced Server-Side & Defense-in-Depth on Android)

| Gate | Threshold / Rule | SQL Source | Android / Web Mirror | Error Code |
| --- | --- | --- | --- | --- |
| Partial restriction DPD | `>= 30` days past due | `20261223001000_live_location.sql:227-229` | `DevicePolicyEngine.kt:210`, `device-financing.tsx:729` | `EM103` |
| Full restriction DPD | `>= 60` days past due | `20261223001000_live_location.sql:240-242` | `DevicePolicyEngine.kt:199`, `device-financing.tsx:732` | `EM105` |
| Partial default notice | `has_partial_notice = true` (`partial_notice` row) | `20261224002200_qa_fixture_mode.sql:72-75`, `20261223001000_live_location.sql:230-232` | `device-financing.tsx:730` | `EM104` |
| Full 7-day advance notice | `full_advance_notice` with `sent_at <= now() - interval '7 days'` | `20261224002200_qa_fixture_mode.sql:76-81`, `20261223001000_live_location.sql:243-245` | `device-financing.tsx:733` | `EM106` |
| Dispute hold | Open row in `public.cases` where `resolution is null` | `20261224002200_qa_fixture_mode.sql:62-65`, `20261223001000_live_location.sql:221,234` | `DevicePolicyEngine.kt:174`, `device-financing.tsx:726` | `EM101` |
| Paid balance block | `balance <= 0` blocks restrictions | `20261223001000_live_location.sql:224,237` | `DevicePolicyEngine.kt:161`, `device-financing.tsx:727` | `EM102` |
| Permanent release | `balance = 0` (or voided agreement with net entries `= 0`) | `20261223001000_live_location.sql:249`, `20261223001800_enable_device_restrictions.sql:82-90`, `20261223001700_void_release_eligibility.sql:3-18` | `DevicePolicyEngine.kt:60-61,123,161`, `device-financing.tsx:755` | `EM107` |
| Released device lock block | `active_tier = 'released'` blocks further commands | `20261223001000_live_location.sql:216-218` | `device-financing.tsx:720` | `EM108` |
| Payment reversal validation | Exact `-original` amount + non-empty `reason`; owner AAL2 only | `20261223000300_payment_links.sql:70-84` | — | `42501` / error |
| Razorpay gateway posting | Only service-role settlement matching `RZP-<LINK_ID>` and `status='issued'` | `20261223000300_payment_links.sql:65-69` | — | `42501` |
| QA simulated DPD | Only `0`, `35`, or `65` on agreements with `is_qa_fixture = true` | `20261224002200_qa_fixture_mode.sql:7-9,59,229-241` | `device-financing.tsx:1072-1096` | `42501` / `22023` |
| Monotonic dead-man's switch | `72 hours` max unverified lock lease (`MAX_UNVERIFIED_LOCK_MS`) | — | `DevicePolicyEngine.kt:63,77-88`, `DeviceSyncJobService.kt:79-85` | Auto-unlock |
| Heartbeat recency gate | `recorded_at >= now() - interval '30 minutes'` for `ring_phone`/`stop_ring`/`locate_device` | `20261224002100_ring_and_location_requests.sql:16` | `device-financing.tsx:738-741` | `22023` |
| Pending command expiry | Pending restriction commands expire after `1 hour` | `20261223001900_enrollment_credential_lifecycle.sql:522-525` | — | `expired` |
| Offline restore ticket | `600s` (10 min) TTL; `30s` issuance cooldown | `20261223002000_security_hardening_and_indexes.sql:278-282` | `DevicePolicyEngine.kt:95-110` | Exception |
| Manual push cooldown | `1 minute` per loan (`push_console`) | `20261223000200_push_delivery.sql:77-78` | — | Exception |
| Push retry & expiry | Max `6` attempts, exponential `60 * 2^(attempts-1)` sec backoff, `1 hour` expiry | `20261223000200_push_delivery.sql:95-96,120-122` | — | `DELIVERY_TIMEOUT` |
| Staff web idle timeout | `60 hours` (`SESSION_IDLE_MS = 60 * 60 * 60 * 1000`) | — | `admin-web/src/modules/auth/pages/auth.tsx:33` | Sign-out |

---

## Backend Authorization & Security Controls

| Control | Implementation File & Lines | Rule / Enforcement |
| --- | --- | --- |
| Owner MFA (`aal2`) + Role check | `20261222180000_manual_device_control_mode.sql:33,77`, `20261223001100_hardening_and_release_audit.sql:18`, `20261223001300_admin_device_release.sql:14-16`, `20261223001900_enrollment_credential_lifecycle.sql:114,383`, `20261224002200_qa_fixture_mode.sql:88,225` | `(auth.jwt()->>'aal') = 'aal2'` and `public.members.role = 'owner'` (or `'cashier'` on read/cash ops). |
| Device token auth (`verify_device_caller`) | `20261223001900_enrollment_credential_lifecycle.sql:86-100` | Matches SHA-256 hash, rejects revoked (`revoked_at is not null`), expired (`expires_at <= now()`), or released (`release_receipts`). |
| Non-enumerating diagnostics (`assert_device_caller`) | `20261223001900_enrollment_credential_lifecycle.sql:26-83` | Returns generic `Forbidden` unless caller already possesses matching hash for `p_agreement`. |
| Pairing QR vs enrolled credential lifecycle | `20261223001900_enrollment_credential_lifecycle.sql:104-420` | 7-day single-use `pairing_qr` exchanged via `exchange_enrollment_token` for 90-day `enrolled_device` (auto-renewed within 14 days via `renew_device_credential`); owner revocation via `revoke_device_enrollment_token` clears `push_tokens` & expires waiting `push_jobs`. |
| Enrollment status verification guard | `20261223001100_hardening_and_release_audit.sql:5-70` | Blocks marking `verified` without real `device_heartbeats`; blocks changing status after `RELEASED_COMPLETED`. |
| Honest command completion tracking | `20261222180000_manual_device_control_mode.sql:13-25,71-99` | Manual admin closure sets `completion_source='admin_closed_unconfirmed'` and `provider_confirmed=false`. |
| `emilock_private` RLS lockdown | `20261223002000_security_hardening_and_indexes.sql:39-65` | RLS enabled with zero permissive policies + `revoke all` on 12 private tables (`borrower_links`, `branch_staff`, `cash_closes`, `payment_links`, `push_jobs`, `push_tokens`, `release_receipts`, `restorations`, `return_cases`, `security_incidents`, `till_events`, `tills`). |
| Worker dispatch auth (`workerAuthorized`) | `supabase/functions/push-dispatch/authorize.ts:3-10` | Length 32–512, SHA-256 `timingSafeEqual` against `PUSH_DISPATCH_SHA256` (or `PUSH_DISPATCH_SECRET`). |
| Advisory locks | `20261222200000_daily_cash_close.sql:39`, `20261223000600_branch_staff.sql:28` | `pg_advisory_xact_lock` prevents concurrent close/branch races. |
| Location opt-in privacy gate | `20261223001400_audit_p0_hardening.sql:6-8,42-47,386,406`, `20261224002200_qa_fixture_mode.sql:114,134` | `location_consent_at` must be non-null to expose `latest_location` or accept fixes (and `reject_background_location()` blocks all inserts). |
| Android Manifest hardening | `android-app/src/main/AndroidManifest.xml:34-37,94-95`, `android-admin/src/main/AndroidManifest.xml:3`, `android-admin/src/main/java/in/emiguard/admin/MainActivity.kt:41` | `usesCleartextTraffic=false`, `allowBackup=false`, `firebase_messaging_auto_init_enabled=false`, `firebase_analytics_collection_enabled=false`, Admin `FLAG_SECURE`. |

---

## Build Configuration, Android Variants & CI Workflows Matrix

### Customer Android Build Variants (`android-app/build.gradle`)
| Build Type | Version | `IS_DPC_QA_BUILD` | `IS_HARDWARE_QA_BUILD` | `EMIGUARD_PROFILE` Rule | Signing / Backend Preconditions |
| --- | --- | --- | --- | --- | --- |
| `debug` | `0.26.0` (26) | `false` | `false` | Defaults `'production'`; `'staging'` allowed | `EMIGUARD_ANDROID_ENV` in `['development','staging']`; `.env.local` fallback allowed |
| `stagingRelease` | `0.26.0` (26) | `false` | `false` | Must be `'production'` (lines `228-230`) | Release keystore + explicit HTTPS URL/key |
| `dpcQaRelease` | `0.21.1-dpc-qa` (22) | `true` | `false` | Must be `'staging'` (lines `201-203`) | Release keystore + `EMIGUARD_CONFIRM_SPARE_HANDSET_QA=YES` + origin != prod |
| `hardwareQaRelease` | `0.23.0-hw-qa` (24) | `true` | `true` | Must be `'staging'` (lines `179-181`) | Release keystore + `EMIGUARD_CONFIRM_HARDWARE_QA=YES` + origin != prod |
| `release` | `0.26.0` (26) | `false` | `false` | `'production'` (`true` override throws) | Release keystore + origin != `zemqoiraiiuchmfukirf` + origin == `EMIGUARD_PRODUCTION_ORIGIN` + non-staging Firebase project |

### Admin Android Build Variants (`android-admin/build.gradle`)
| Build Type | Suffix | Version | Backend Source | Preconditions |
| --- | --- | --- | --- | --- |
| `debug` | `.dev` | `0.3.2` (5) | `EMIGUARD_ADMIN_DEVELOPMENT_URL`/`KEY` (fallback `.env.local`) | Optional at build time (shows setup alert if empty) |
| `connectedQa` | `.qa` | `0.3.2` (5) | `EMIGUARD_ADMIN_CONNECTED_QA_URL` / `EMIGUARD_ADMIN_CONNECTED_QA_KEY` | Non-debuggable test signing; configured endpoint, never fixture |
| `staging` | `.staging` | `0.3.2` (5) | `EMIGUARD_ADMIN_STAGING_URL`/`KEY` | `preStagingBuild` requires staging URL |
| `stagingRelease` | *(none)* | `0.3.2` (5) | `EMIGUARD_ADMIN_STAGING_URL`/`KEY` | `preStagingReleaseBuild` requires staging URL/key + `EMIGUARD_ADMIN_*` signing |
| `release` | *(none)* | `0.3.2` (5) | `EMIGUARD_ADMIN_PRODUCTION_URL`/`KEY` | `preReleaseBuild` requires production URL + `EMIGUARD_ADMIN_*` signing |

### GitHub Actions Workflows (`.github/workflows/*.yml`)
| Workflow | Trigger | Profile / Inputs | Key Env Vars & Secrets |
| --- | --- | --- | --- |
| `ci.yml` | PR/push `main`, `production`, `dev/**`, dispatch | `EMIGUARD_PROFILE="production"` (line `56`) | CI fixture URL/key (`ci-fixture.supabase.co`); runs secret scan, flag `--check`, `tsc`, `lint:tokens`, `npm test`, `npm run build`, Android unit/debug/lint |
| `admin-android.yml` | PR/push `main`, `production` on admin paths, dispatch | `node scripts/build-admin-android.mjs debug` (line `28`) | Uploads `EMIGuard-Admin-debug` and test/lint reports |
| `staging-apk.yml` | `workflow_dispatch` (`build_label`) | `EMIGUARD_PROFILE="staging"`, `EMIGUARD_ANDROID_ENV=staging` (lines `45-46`) | `vars/secrets.VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` (with staging placeholder fallbacks) |
| `static.yml` | `workflow_dispatch` (`staging_profile` bool, default `false`) | `VITE_EMIGUARD_PROFILE`: `staging` if input true else `production` (line `42`) | `vars/secrets.VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`; builds with `--base=/EMI/` |
| `family-guard-release.yml` | `workflow_dispatch` (`build_variant`: `debug`/`release`) | `EMIGUARD_PROFILE="production"` (lines `35,63`) | Debug uses `VITE_SUPABASE_*`; release uses `EMIGUARD_KEYSTORE`, `STORE_PASSWORD`, `KEY_ALIAS`, `KEY_PASSWORD`, `EMIGUARD_BACKEND_URL`, `EMIGUARD_PRODUCTION_ORIGIN`, `EMIGUARD_PUBLISHABLE_KEY` |

---

## Production Readiness Matrix

Status taxonomy: `READY` | `ENABLED_NOT_VERIFIED` | `IMPLEMENTATION_INCOMPLETE` | `EXTERNAL_AUTHORIZATION_REQUIRED` | `CONFIGURATION_MISSING` | `DISABLED_BY_DESIGN`

| Area / Feature | Current Status | Blocker / Next Action |
| --- | --- | --- |
| Flag config generator & sync (`generate-restriction-flags.mjs`) | `READY` | Keep `--check` in CI; note SQL helpers in `restriction_flags.sql` are not invoked by migrations |
| Safety invariants (`unlock`, `stop_ring`, `release`) | `READY` | Permanent `true` invariants verified by automated tests |
| Manual-only lock mode (`manual_control_mode`) | `READY` | Default `true` on `public.shops` |
| Inventory integration flag (`inventory_integration_enabled`) | `READY` | Default `true`; AAL2 owner toggle verified by tests |
| QA fixture isolation (`is_qa_fixture` / `set_qa_fixture_mode`) | `READY` | Strict `42501` rejection on real agreements |
| Enrollment credential lifecycle (7d pairing QR → 90d enrolled) | `READY` | Implemented & tested in migrations + Android sync worker |
| `emilock_private` RLS & grant hardening (`002000`) | `READY` | 12 tables locked down; `device_ack_command` grant restored |
| Remote `ring_phone`, `stop_ring`, `locate_device` (foreground) | `ENABLED_NOT_VERIFIED` | Requires physical Android handset verification |
| Firebase Cloud Messaging wake (`push-dispatch`) | `ENABLED_NOT_VERIFIED` | Requires dedicated production Firebase sender account & physical delivery test |
| Web production deployment (Admin & Customer) | `CONFIGURATION_MISSING` | Dedicated non-staging production Supabase project required |
| Admin & Customer Android signed release APK/AAB | `CONFIGURATION_MISSING` | Permanent release keystores & production URL/key env vars required |
| Hardware QA / DPC QA signed APKs | `CONFIGURATION_MISSING` | Local keystore + `YES` confirmation + non-prod backend required |
| Razorpay live payments | `CONFIGURATION_MISSING` | Only `ENABLE_RAZORPAY_SANDBOX` (`rzp_test_*`) exists |
| `integration-health` & `STAFF_ORIGIN` / `INTEGRATION_SHOP_ID` | `CONFIGURATION_MISSING` | Must be set per target Supabase project |
| Phone OTP SMS auth (`external.phone`) | `CONFIGURATION_MISSING` | SMS provider + India DLT sender onboarding required |
| Ed25519 offline restore signing (`sign-restore-code`) | `IMPLEMENTATION_INCOMPLETE` | Server signer ready; Android client still verifies HMAC-SHA256 (`EMIGUARD-RESTORE-1`) for API 26–32 |
| Enforcement of `supabase/generated/restriction_flags.sql` in SQL RPCs | `IMPLEMENTATION_INCOMPLETE` | Generated helpers exist but are not yet called by `issue_device_control_command` |
| Commercial device restrictions (`profiles.production.*`) | `EXTERNAL_AUTHORIZATION_REQUIRED` | Signed Google DLC (Globetek / Trustonic) or OEM contract + legal sign-off |
| `OfficialDeviceLockManagerProvider` / `AuthorizedOemFinancingProvider` | `EXTERNAL_AUTHORIZATION_REQUIRED` | Official partner SDK/API integration & attestation |
| Background / stealth GPS (`reject_background_location`) | `DISABLED_BY_DESIGN` | Permanently blocked by DB trigger & missing manifest permission |
| `ManagedDeviceTestProvider` for consumer loans | `DISABLED_BY_DESIGN` | Lab testing only; `isAuthorizedForConsumerFinancing = false` |

---

## External Blockers

1. **No `.git` directory in current workspace** — Changes cannot be committed to the `production` branch from this environment; run `git add` / `git commit` inside the local cloned repository.
2. **External Google DLC / OEM authorization** — Required before flipping any `profiles.production.*` flag or implementing partner adapters.
3. **Production infrastructure & signing secrets** — Dedicated production Supabase project, non-staging Firebase project/sender key, permanent Android signing keystores (Customer + Admin), SMS DLT provider, and live payment gateway approval.
4. **Physical multi-OEM device QA** — Required to verify FCM delivery, Doze/OEM battery restrictions, emergency dialer (112/100/108), ring auto-stop (30s), foreground location consent UX, and permanent `clearDeviceOwnerApp()` release confirmation.

Provider-neutral aliases: `VITE_EMIGUARD_API_URL` and `VITE_EMIGUARD_API_PUBLIC_KEY` select the configured API origin and its public client key as a pair. Legacy `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` remain valid for the current compatible API adapter. Never mix environments or use a privileged/service key.
