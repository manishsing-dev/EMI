# EMIGuard — Complete Production Activation Master Guide

> **Audit Scope:** Repository-wide static audit of `https://github.com/manishsing-dev/EMI.git`.
> **Branch Audit Note:** The requested branch is `production` (local ref `4d97f25`), while the active working tree checked out in this workspace is `main` (`1c1df2a`). The `main` branch is ahead of `production` and contains `tests/feature-flag-docs.test.ts`, `qa-auto-release.yml`, Family Guard migrations (`20261224002300`–`20261224002600`), and updated `FEATURE_FLAG_COMMAND_REFERENCE.md`. All paths and line numbers below are verified against the active working tree (`main` @ `1c1df2a`).
> **Safety Notice:** This guide is **documentation only**. No application code, feature flags, security controls, deployments, or database migrations were modified. No secrets or private credentials are included.

---

## 1. Executive Summary

EMIGuard is a multi-surface Android Device Owner & EMI retail management platform consisting of:

- **Customer / DPC Android App** (`android-app/`, package `in.emiguard.portal`, `versionCode 20`, `versionName 0.20.0`, `minSdk 26`, `targetSdk 36`, `compileSdk 36`).
- **Admin Android App** (`android-admin/`, package `in.emiguard.admin`, `versionCode 4`, `versionName 0.3.1`, `minSdk 26`, `targetSdk 36`, `compileSdk 36`).
- **Admin Web & Customer Web** (`admin-web/`, `customer-web/`, built via Vite 8.4.4 + React 19.3.1 + TypeScript 7.1.2).
- **Family Guard Web Module** (`family-guard/`, sharing Supabase configuration via `family-guard/supabase.ts`).
- **Supabase Backend** (`supabase/`: 53 SQL migrations, 4 Edge Functions, generated SQL restriction helpers).
- **CI/CD Pipelines** (`.github/workflows/`: 6 workflows covering CI, Admin Android, Staging APK, QA Prerelease, Family Guard, and GitHub Pages).

### Core Production Activation Verdict

EMIGuard is **NOT yet ready for commercial consumer-financing lock enforcement**. While the core accounting, enrollment, credential lifecycle, push wake, customer-consented ring/location request flows, and safety invariants are implemented in source code:

1. **All production restriction flags are intentionally `false`** in [`config/device-restriction-config.json`](config/device-restriction-config.json#L22-L32), and [`scripts/generate-restriction-flags.mjs`](scripts/generate-restriction-flags.mjs#L38-L42) actively rejects any production flag set to `true`.
2. **All financing provider adapters return `isAuthorizedForConsumerFinancing = false`** in [`FinancingProvider.kt`](android-app/src/main/java/in/emiguard/portal/FinancingProvider.kt#L34-L162). Official Google Device Lock Controller (`Globetek` / `Trustonic`) and OEM financing SDK adapters are placeholder contracts only.
3. **Production signing, Firebase, SMS OTP, live payment gateway, and Ed25519 offline restoration secrets** are external environment/configuration dependencies that cannot be verified from source code alone.
4. **Hosted database migration state cannot be determined from the local repository alone.** This workspace contains 53 SQL migration files under `supabase/migrations/`, but hosted migration history must be verified directly against the target Supabase project using `supabase migration list`.

---

## 2. Quick File Location Index

| Feature / Subsystem | Exact File Path | Lines | Class / Object / Function | Editable | Source of Truth |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Restriction Config JSON | [`config/device-restriction-config.json`](config/device-restriction-config.json#L1-L34) | 1–34 | JSON `invariants`, `profiles.staging`, `profiles.production` | YES (staging/prod gated) | Canonical single source of truth |
| Flag Generator & Guard | [`scripts/generate-restriction-flags.mjs`](scripts/generate-restriction-flags.mjs#L1-L145) | 1–145 | `validate()`, `renderKotlin()`, `renderSql()` | Code | Enforces invariants & prod=false |
| Generated Kotlin Flags | [`EmiguardFeatureFlags.kt`](android-app/src/main/java/in/emiguard/portal/EmiguardFeatureFlags.kt#L1-L42) | 1–42 | `object EmiguardFeatureFlags` | NO (generated) | `config/device-restriction-config.json` |
| Generated SQL Flags | [`restriction_flags.sql`](supabase/generated/restriction_flags.sql#L1-L21) | 1–21 | `emilock_private.restriction_profile_enabled`, `restriction_profile_flags` | NO (generated) | `config/device-restriction-config.json` |
| Customer Android Gradle | [`android-app/build.gradle`](android-app/build.gradle#L1-L253) | 1–253 | `buildTypes`, `defaultConfig`, `tasks.configureEach` | Via env vars | JSON + Gradle env vars |
| Admin Android Gradle | [`android-admin/build.gradle`](android-admin/build.gradle#L1-L110) | 1–110 | `config()`, `buildTypes`, `tasks.configureEach` | Via env vars | Gradle env vars |
| Device Policy Evaluator | [`DevicePolicyEngine.kt`](android-app/src/main/java/in/emiguard/portal/DevicePolicyEngine.kt#L1-L230) | 1–230 | `object DevicePolicyEngine` | Code | Defense-in-depth policy engine |
| Device Owner Controller | [`DeviceControlManager.kt`](android-app/src/main/java/in/emiguard/portal/DeviceControlManager.kt#L1-L328) | 1–328 | `object DeviceControlManager` | Code | Android `DevicePolicyManager` |
| Background Sync Job | [`DeviceSyncJobService.kt`](android-app/src/main/java/in/emiguard/portal/DeviceSyncJobService.kt#L1-L506) | 1–506 | `class DeviceSyncJobService` | Code | Android `JobScheduler` |
| Financing Provider Router | [`FinancingProvider.kt`](android-app/src/main/java/in/emiguard/portal/FinancingProvider.kt#L1-L191) | 1–191 | `ProviderRouter`, `OfficialDeviceLockManagerProvider`, `AuthorizedOemFinancingProvider` | Code | Contract placeholders |
| Compatibility Engine | [`DeviceCompatibilityEngine.kt`](android-app/src/main/java/in/emiguard/portal/DeviceCompatibilityEngine.kt#L1-L176) | 1–176 | `object DeviceCompatibilityEngine` | Code | Public Android APIs |
| Ring Manager | [`DeviceRingManager.kt`](android-app/src/main/java/in/emiguard/portal/DeviceRingManager.kt#L1-L188) | 1–188 | `object DeviceRingManager`, `class StopRingReceiver` | Code | Android `MediaPlayer` / `Vibrator` |
| Location Helper | [`DeviceLocationHelper.kt`](android-app/src/main/java/in/emiguard/portal/DeviceLocationHelper.kt#L1-L92) | 1–92 | `object DeviceLocationHelper` | Code | Android `LocationManager` |
| FCM Wake Service | [`SyncWakeService.kt`](android-app/src/main/java/in/emiguard/portal/SyncWakeService.kt#L1-L109) | 1–109 | `object SyncWake`, `class SyncWakeService` | Code | Firebase Messaging |
| Device Admin Receiver | [`EmiguardDeviceAdminReceiver.kt`](android-app/src/main/java/in/emiguard/portal/EmiguardDeviceAdminReceiver.kt#L1-L88) | 1–88 | `class EmiguardDeviceAdminReceiver` | Code | Android Enterprise DPC |
| Provisioning Mode Activity | [`GetProvisioningModeActivity.kt`](android-app/src/main/java/in/emiguard/portal/GetProvisioningModeActivity.kt#L1-L38) | 1–38 | `class GetProvisioningModeActivity` | Code | Android 12+ QR Provisioning |
| Policy Compliance Activity | [`AdminPolicyComplianceActivity.kt`](android-app/src/main/java/in/emiguard/portal/AdminPolicyComplianceActivity.kt#L1-L22) | 1–22 | `class AdminPolicyComplianceActivity` | Code | Android 12+ QR Provisioning |
| Customer Activity (Lock Task) | [`CustomerActivity.kt`](android-app/src/main/java/in/emiguard/portal/CustomerActivity.kt#L433-L443) | 433–443 | `CustomerActivity.onResume()` | Code | `EmiguardFeatureFlags` |
| Android RPC Repository | [`PortalRepository.kt`](android-app/src/main/java/in/emiguard/portal/PortalRepository.kt#L92-L329) | 92–329 | `PortalRepository` | Code | Supabase PostgREST RPCs |
| Admin Web Control UI | [`admin-web/src/modules/devices/pages/device-financing.tsx`](admin-web/src/modules/devices/pages/device-financing.tsx#L1-L1647) | 1–1647 | `DeviceFinancing()`, `actionAvailability()` | Code / env | `VITE_EMIGUARD_PROFILE` |
| Admin Web Bootstrap | [`admin-web/src/app/bootstrap.tsx`](admin-web/src/app/bootstrap.tsx#L25-L90) | 25–90 | Bootstrap root & SW registration | Code / env | `VITE_SUPABASE_*` |
| Admin Web Supabase Client | [`admin-web/src/shared/lib/hosted.ts`](admin-web/src/shared/lib/hosted.ts#L20-L47) | 20–47 | `connect()`, `memberships()`, `hosted()` | Code / env | `VITE_SUPABASE_*` |
| Customer Web Portal | [`customer-web/portal.tsx`](customer-web/portal.tsx#L58) | 58 | `Portal()` | Code / env | `MODE`, `connect()` |
| Family Guard Supabase Client | [`family-guard/supabase.ts`](family-guard/supabase.ts#L18-L49) | 18–49 | `isSupabaseConfigured()`, `getFamilyGuardSupabase()` | Code / env | `VITE_SUPABASE_*` |
| Vite Build Config | [`vite.config.ts`](vite.config.ts#L1-L66) | 1–66 | `defineConfig()` | Env vars | Origin isolation check |
| Supabase Local Config | [`supabase/config.jsonc`](supabase/config.jsonc#L1-L497) | 1–497 | `auth`, `api`, `db`, `edge_runtime` | Config | Local/CLI config |
| Active Restriction Migration | [`20261223001800_enable_device_restrictions.sql`](supabase/migrations/20261223001800_enable_device_restrictions.sql#L1-L152) | 1–152 | `guard_assistance_request()`, `device_ack_command()` | Migration | Supabase PostgreSQL |
| Disabled Duplicate Copy | [`20261223001700_enable_device_restrictions.sql.disabled`](supabase/20261223001700_enable_device_restrictions.sql.disabled#L1-L80) | 1–152 | Inactive reference copy (not in `migrations/`) | Inactive | Do not re-enable |
| Ring/Location Migration | [`20261224002100_ring_and_location_requests.sql`](supabase/migrations/20261224002100_ring_and_location_requests.sql#L1-L24) | 1–24 | `guard_assistance_request()` | Migration | Supabase PostgreSQL |
| QA Fixture Mode Migration | [`20261224002200_qa_fixture_mode.sql`](supabase/migrations/20261224002200_qa_fixture_mode.sql#L1-L291) | 1–291 | `loan_compliance_snapshot()`, `set_qa_fixture_mode()` | Migration | Opt-in QA fixture only |
| Edge Fn: Integration Health | [`integration-health/handler.ts`](supabase/functions/integration-health/handler.ts#L1-L115) | 1–115 | `health()` | Secrets | Deno Edge Runtime |
| Edge Fn: Push Dispatch | [`push-dispatch/index.ts`](supabase/functions/push-dispatch/index.ts#L1-L58) | 1–58 | `Deno.serve()` + `deliver()` | Secrets | FCM v1 OAuth |
| Edge Fn: Razorpay Sandbox | [`razorpay-sandbox/index.ts`](supabase/functions/razorpay-sandbox/index.ts#L1-L127) | 1–127 | `Deno.serve()` | Secrets | Sandbox only (`rzp_test_`) |
| Edge Fn: Offline Restore Signer | [`sign-restore-code/index.ts`](supabase/functions/sign-restore-code/index.ts#L1-L77) | 1–77 | `Deno.serve()` | Secrets | Ed25519 PKCS#8 |
| Feature Flag Docs Test | [`tests/feature-flag-docs.test.ts`](tests/feature-flag-docs.test.ts#L1-L118) | 1–118 | `node:test` assertions | Test | Automated doc drift guard |

---

## 3. Complete Feature Flag Inventory

### 3.1 Safety Invariants (Non-Editable — Must Remain `true`)

Defined in [`config/device-restriction-config.json`](config/device-restriction-config.json#L5-L9) and [`EmiguardFeatureFlags.kt`](android-app/src/main/java/in/emiguard/portal/EmiguardFeatureFlags.kt#L11-L13).

| Key (`JSON`) | Kotlin Constant | Current Value | Target Prod Value | Editable | Enforcement |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `unlockAlwaysAllowed` | `UNLOCK_ALWAYS_ALLOWED` | `true` | `true` | NO | `validate()` throws if `!== true` |
| `stopRingAlwaysAllowed` | `STOP_RING_ALWAYS_ALLOWED` | `true` | `true` | NO | `validate()` throws if `!== true` |
| `releaseAlwaysAllowed` | `RELEASE_ALWAYS_ALLOWED` | `true` | `true` | NO | `validate()` throws if `!== true` |

### 3.2 Profile-Driven Restriction Flags

Source of truth: [`config/device-restriction-config.json`](config/device-restriction-config.json#L10-L33).
Injected into `BuildConfig` via [`android-app/build.gradle`](android-app/build.gradle#L115-L138).
All individual Kotlin flags are ANDed with `BuildConfig.ENABLE_REAL_RESTRICTIONS` in [`EmiguardFeatureFlags.kt`](android-app/src/main/java/in/emiguard/portal/EmiguardFeatureFlags.kt#L16-L41).

| JSON Flag Key | Kotlin Property | `BuildConfig` Field | Staging Value | Production Value | Target Prod Value (Until Approved) | Rebuild Required | Deployment Required | Verification Required |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `realRestrictionsEnabled` | `REAL_RESTRICTIONS_ENABLED` | `ENABLE_REAL_RESTRICTIONS` | `true` | `false` | `false` | YES (Android + SQL gen) | YES | Legal/DLC approval + multi-OEM QA |
| `blockFactoryResetDuringEmi` | `BLOCK_FACTORY_RESET_DURING_EMI` | `FLAG_BLOCK_FACTORY_RESET_DURING_EMI` | `true` | `false` | `false` | YES | YES | Device Owner factory reset test |
| `blockSafeBootDuringEmi` | `BLOCK_SAFE_BOOT_DURING_EMI` | `FLAG_BLOCK_SAFE_BOOT_DURING_EMI` | `true` | `false` | `false` | YES | YES | Safe boot restriction test |
| `blockAppsControlDuringEmi` | `BLOCK_APPS_CONTROL_DURING_EMI` | `FLAG_BLOCK_APPS_CONTROL_DURING_EMI` | `true` | `false` | `false` | YES | YES | App control & uninstall test |
| `blockUninstallDuringEmi` | `BLOCK_UNINSTALL_DURING_EMI` | `FLAG_BLOCK_UNINSTALL_DURING_EMI` | `true` | `false` | `false` | YES | YES | Uninstall block + release clear test |
| `applyProtectionOnProvisioning` | `APPLY_PROTECTION_ON_PROVISIONING` | `FLAG_APPLY_PROTECTION_ON_PROVISIONING` | `true` | `false` | `false` | YES | YES | QR provisioning completion test |
| `enforceProtectionOnSync` | `ENFORCE_PROTECTION_ON_SYNC` | `FLAG_ENFORCE_PROTECTION_ON_SYNC` | `true` | `false` | `false` | YES | YES | `DeviceSyncJobService` sync test |
| `autoEnterLockTaskOnResume` | `AUTO_ENTER_LOCK_TASK_ON_RESUME` | `FLAG_AUTO_ENTER_LOCK_TASK_ON_RESUME` | `true` | `false` | `false` | YES | YES | `CustomerActivity.onResume()` test |
| `allowRemoteLockCommands` | `ALLOW_REMOTE_LOCK_COMMANDS` | `FLAG_ALLOW_REMOTE_LOCK_COMMANDS` | `true` | `false` | `false` | YES | YES | Remote command ACK + emergency dialer |

### 3.3 Hardcoded / Build-Time Guards

| Flag / Guard | File & Line | Current Value | Behavior |
| :--- | :--- | :--- | :--- |
| `RESTRICTION_PROFILE` | [`android-app/build.gradle`](android-app/build.gradle#L117-L129) | Defaults to `"production"` | Reads `EMIGUARD_PROFILE`; throws if `EMIGUARD_PROFILE=production` and `EMIGUARD_ENABLE_REAL_RESTRICTIONS=true` |
| `PUSH_CONFIGURED` | [`android-app/build.gradle`](android-app/build.gradle#L102) | Derived (`firebase.APP_ID ? true : false`) | Controls FCM registration token upload and `SyncWakeService` handling |
| `IS_DPC_QA_BUILD` | [`android-app/build.gradle`](android-app/build.gradle#L26-L65) | `true` only on `dpcQaRelease` / `hardwareQaRelease` | `false` on `debug`, `stagingRelease`, and `release` |
| `IS_HARDWARE_QA_BUILD` | [`android-app/build.gradle`](android-app/build.gradle#L27-L66) | `true` only on `hardwareQaRelease` | Compiles `HardwareQaPanel` and `QaHardwareHome` only for spare-phone QA |
| `isAuthorizedForConsumerFinancing` | [`FinancingProvider.kt`](android-app/src/main/java/in/emiguard/portal/FinancingProvider.kt#L34-L162) | `false` on all 5 classes | Hardcoded safety gate pending Google DLC / OEM contract & adapter implementation |
| `stagingProfile` | [`admin-web/src/modules/devices/pages/device-financing.tsx`](admin-web/src/modules/devices/pages/device-financing.tsx#L717) | `import.meta.env.VITE_EMIGUARD_PROFILE === "staging"` | Disables Partial/Full lock buttons in production Admin Web builds |

---

## 4. Android Configuration

### 4.1 Customer / DPC App (`android-app/build.gradle`)

Build types configured in [`android-app/build.gradle`](android-app/build.gradle#L21-L69):

- `debug`: `EMIGUARD_ANDROID_ENV` defaults to `development` (`development` or `staging` allowed).
- `stagingRelease`: requires signing creds, HTTPS staging URL, publishable key, AND `EMIGUARD_PROFILE=production` ([lines 213–228](android-app/build.gradle#L213-L228)).
- `dpcQaRelease`: `versionCode 22`, `versionName 0.21.1-dpc-qa`; requires signing creds, `EMIGUARD_PROFILE=staging`, `EMIGUARD_CONFIRM_SPARE_HANDSET_QA=YES`, and refuses `EMIGUARD_PRODUCTION_ORIGIN` ([lines 190–211](android-app/build.gradle#L190-L211)).
- `hardwareQaRelease`: `versionCode 24`, `versionName 0.23.0-hw-qa`; requires signing creds, `EMIGUARD_PROFILE=staging`, `EMIGUARD_CONFIRM_HARDWARE_QA=YES`, and refuses `EMIGUARD_PRODUCTION_ORIGIN` ([lines 167–188](android-app/build.gradle#L167-L188)).
- `release`: requires signing creds, `EMIGUARD_BACKEND_URL == EMIGUARD_PRODUCTION_ORIGIN`, refuses staging ref `zemqoiraiiuchmfukirf`, requires `EMIGUARD_PUBLISHABLE_KEY`, and refuses any Firebase project ID containing `staging` ([lines 229–252](android-app/build.gradle#L229-L252)).

### 4.2 Required Android Environment Variables

| Variable | App | Purpose | Required for Prod Release |
| :--- | :--- | :--- | :--- |
| `EMIGUARD_BACKEND_URL` | `android-app` | HTTPS Supabase origin | YES |
| `EMIGUARD_PRODUCTION_ORIGIN` | `android-app` | Guard ensuring `release` targets prod and QA refuses prod | YES |
| `EMIGUARD_PUBLISHABLE_KEY` | `android-app` | Supabase publishable key (`sb_publishable_*`) | YES |
| `EMIGUARD_PROFILE` | `android-app` | `production` or `staging` | YES (`production`) |
| `EMIGUARD_ANDROID_ENV` | `android-app` | `development` or `staging` (debug builds only) | Debug only |
| `EMIGUARD_ENABLE_REAL_RESTRICTIONS` | `android-app` | Optional staging override; blocked on `production` | NO |
| `EMIGUARD_CONFIRM_SPARE_HANDSET_QA` | `android-app` | Must be `YES` for `dpcQaRelease` | QA only |
| `EMIGUARD_CONFIRM_HARDWARE_QA` | `android-app` | Must be `YES` for `hardwareQaRelease` | QA only |
| `EMIGUARD_KEYSTORE`, `EMIGUARD_STORE_PASSWORD`, `EMIGUARD_KEY_ALIAS`, `EMIGUARD_KEY_PASSWORD` | `android-app` | Permanent release keystore signing | YES |
| `EMIGUARD_FIREBASE_APP_ID`, `EMIGUARD_FIREBASE_API_KEY`, `EMIGUARD_FIREBASE_PROJECT_ID`, `EMIGUARD_FIREBASE_SENDER_ID` | `android-app` | FCM config (or provide `android-app/google-services.json`) | YES for push |
| `EMIGUARD_ADMIN_DEVELOPMENT_URL`, `EMIGUARD_ADMIN_DEVELOPMENT_KEY` | `android-admin` | Admin dev backend | Dev only |
| `EMIGUARD_ADMIN_STAGING_URL`, `EMIGUARD_ADMIN_STAGING_KEY` | `android-admin` | Admin staging backend | Staging only |
| `EMIGUARD_ADMIN_PRODUCTION_URL`, `EMIGUARD_ADMIN_PRODUCTION_KEY` | `android-admin` | Admin production backend | YES |
| `EMIGUARD_ADMIN_KEYSTORE`, `EMIGUARD_ADMIN_STORE_PASSWORD`, `EMIGUARD_ADMIN_KEY_ALIAS`, `EMIGUARD_ADMIN_KEY_PASSWORD` | `android-admin` | Admin APK/AAB signing | YES |

### 4.3 Android Permissions (`AndroidManifest.xml`)

Verified in [`android-app/src/main/AndroidManifest.xml`](android-app/src/main/AndroidManifest.xml#L1-L38):
- Declared: `INTERNET`, `ACCESS_NETWORK_STATE`, `RECEIVE_BOOT_COMPLETED`, `POST_NOTIFICATIONS`, `ACCESS_COARSE_LOCATION`, `ACCESS_FINE_LOCATION`, `CAMERA`, `VIBRATE`.
- Privacy boundary: **zero** contacts, photos, SMS, call log, or storage permissions.
- `android:usesCleartextTraffic="false"`, `android:allowBackup="false"`.
- `<queries>` whitelist for `ACTION_DIAL`, `ACTION_SETTINGS`, `CATEGORY_HOME`, and `upi://` scheme.

---

## 5. Admin Web Configuration

- **Entry & Auth Gate:** [`admin-web/src/app/bootstrap.tsx`](admin-web/src/app/bootstrap.tsx#L25-L90) checks `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` (`sb_publishable_*`). Demo mode is strictly gated to `import.meta.env.MODE === "demo"`. Service worker `${BASE_URL}sw.js` registers only in `PROD && !useDemo && hasSupabaseConfig`.
- **Supabase Client:** [`admin-web/src/shared/lib/hosted.ts`](admin-web/src/shared/lib/hosted.ts#L20-L47) configures PKCE flow with `storageKey: "emiguard-staff"`, `autoRefreshToken: true`, `persistSession: true`, and exponential backoff realtime reconnect.
- **Design System Preview Gate:** [`admin-web/src/shell/AppSidebar.tsx`](admin-web/src/shell/AppSidebar.tsx#L53) restricts page index `16` to `import.meta.env.DEV`.
- **Device Control Centre:** [`admin-web/src/modules/devices/pages/device-financing.tsx`](admin-web/src/modules/devices/pages/device-financing.tsx#L717-L746) enforces `actionAvailability()`:
  - Blocks `request_partial_restriction` / `request_full_restriction` if `on_hold`, `balance <= 0`, `<30`/`<60` DPD, missing formal notices, or `!api || !stagingProfile`.
  - Requires a verified heartbeat within the last 30 minutes (`30 * 60 * 1000` ms) for `ring_phone`, `stop_ring`, `locate_device`, and `restore_access`.
- **Vite Origin Validation:** [`vite.config.ts`](vite.config.ts#L1-L66) throws at build time if `VITE_EMIGUARD_PRODUCTION_URL` is missing, if `profile === "staging"` matches the production origin, or if `profile === "production"` diverges from it.

---

## 6. Customer Web Configuration

- **Entry:** [`customer-web/portal.tsx`](customer-web/portal.tsx#L58) uses `import.meta.env.MODE === "demo" ? null : connect()`, sharing `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`.
- **Token Hygiene:** Reads `loan` and `token` from `location.hash` fragment (not query string) so enrollment tokens are not sent to HTTP access logs or referrers.
- **Multi-page Build:** Included via `rollupOptions.input: ["index.html", "customer-web/index.html"]` in [`vite.config.ts`](vite.config.ts#L62).

---

## 7. Supabase Configuration

### 7.1 Local & Auth Config (`supabase/config.jsonc`)

| Setting | File & Line | Current Local Value | Production Recommendation |
| :--- | :--- | :--- | :--- |
| `api.max_rows` | [`supabase/config.jsonc`](supabase/config.jsonc#L19) | `1000` | Keep bounded |
| `db.major_version` | [`supabase/config.jsonc`](supabase/config.jsonc#L48) | `17` | Match hosted Postgres major version |
| `auth.jwt_expiry` | [`supabase/config.jsonc`](supabase/config.jsonc#L179) | `900` (15 min) | Keep short-lived (`<= 900`) |
| `auth.enable_signup` | [`supabase/config.jsonc`](supabase/config.jsonc#L189) | `false` | Keep `false` (invite/owner-provisioned) |
| `auth.enable_anonymous_sign_ins` | [`supabase/config.jsonc`](supabase/config.jsonc#L191) | `false` | Keep `false` |
| `auth.minimum_password_length` | [`supabase/config.jsonc`](supabase/config.jsonc#L195) | `12` | Keep `>= 12` (`lower_upper_letters_digits`) |
| `auth.email.enable_confirmations` | [`supabase/config.jsonc`](supabase/config.jsonc#L236) | `true` | Keep `true` + configure SMTP |
| `auth.sms.enabled` | [`supabase/config.jsonc`](supabase/config.jsonc#L276) | `false` | Enable Twilio/supported SMS provider if phone OTP is required |
| `auth.mfa.totp.enroll_enabled` | [`supabase/config.jsonc`](supabase/config.jsonc#L323) | `true` | Required for `aal2` owner RPCs |

### 7.2 Edge Functions & Required Secrets

| Edge Function | File | Required Secrets / Env Vars | Current Production Status |
| :--- | :--- | :--- | :--- |
| `integration-health` | [`supabase/functions/integration-health/handler.ts`](supabase/functions/integration-health/handler.ts#L1-L115) | `STAFF_ORIGIN`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `INTEGRATION_SHOP_ID`, `FIREBASE_SERVICE_ACCOUNT`, `PUSH_DISPATCH_SECRET` or `PUSH_DISPATCH_SHA256`, `ENABLE_RAZORPAY_SANDBOX`, `EMIGUARD_ENV`, `RAZORPAY_TEST_KEY_ID`, `RAZORPAY_TEST_KEY_SECRET`, `RAZORPAY_TEST_WEBHOOK_SECRET`, `RAZORPAY_SHOP_ID`, `RAZORPAY_TEST_ACCOUNT_ID` | `CONFIGURATION_REQUIRED` |
| `push-dispatch` | [`supabase/functions/push-dispatch/index.ts`](supabase/functions/push-dispatch/index.ts#L1-L58) | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `FIREBASE_SERVICE_ACCOUNT`, `PUSH_DISPATCH_SHA256` or `PUSH_DISPATCH_SECRET` | `CONFIGURATION_REQUIRED` |
| `razorpay-sandbox` | [`supabase/functions/razorpay-sandbox/index.ts`](supabase/functions/razorpay-sandbox/index.ts#L1-L127) | `ENABLE_RAZORPAY_SANDBOX`, `EMIGUARD_ENV=sandbox`, `STAFF_ORIGIN`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `RAZORPAY_SHOP_ID`, `RAZORPAY_TEST_KEY_ID` (`rzp_test_*`), `RAZORPAY_TEST_KEY_SECRET`, `RAZORPAY_TEST_ACCOUNT_ID`, `RAZORPAY_TEST_WEBHOOK_SECRET` | `BLOCKED_BY_DESIGN` (sandbox-only; live payment gateway not implemented) |
| `sign-restore-code` | [`supabase/functions/sign-restore-code/index.ts`](supabase/functions/sign-restore-code/index.ts#L1-L77) | `STAFF_ORIGIN`, `RESTORE_SIGNING_PRIVATE_KEY` (Ed25519 PKCS#8 PEM/DER), `SUPABASE_URL`, `SUPABASE_ANON_KEY` | `IMPLEMENTATION_REQUIRED` (Android client still uses HMAC restoration token in `DevicePolicyEngine.restorationDeadline()`) |

### 7.3 Core RPC & Authorization Controls

All sensitive staff RPCs enforce `auth.jwt()->>'aal' = 'aal2'` and `public.members` membership checks (e.g., [`20261224002200_qa_fixture_mode.sql`](supabase/migrations/20261224002200_qa_fixture_mode.sql#L82-L87)).
Device RPCs (`device_send_heartbeat`, `device_poll_commands`, `device_ack_command`, `device_void_release_eligible`, `report_restoration`, `device_report_location`, `device_push`, `borrower_status_by_token`, `exchange_enrollment_token`, `renew_device_credential`) authenticate via `emilock_private.verify_device_caller(p_agreement, p_enrollment_token)` using SHA-256 token digests in `emilock_private.device_enrollment_tokens`.

---

## 8. Firebase Configuration

- **Android App Integration:** [`android-app/build.gradle`](android-app/build.gradle#L76-L102) accepts either `android-app/google-services.json` (package `in.emiguard.portal`) OR all 4 env vars:
  - `EMIGUARD_FIREBASE_APP_ID` (must match `1:<SENDER_ID>:android:...`)
  - `EMIGUARD_FIREBASE_API_KEY`
  - `EMIGUARD_FIREBASE_PROJECT_ID` (cannot contain `staging` for `release` builds)
  - `EMIGUARD_FIREBASE_SENDER_ID`
- **Push Dispatch Delivery:** [`supabase/functions/push-dispatch/delivery.ts`](supabase/functions/push-dispatch/delivery.ts#L1-L42) sends FCM v1 high-priority data messages (`{ wake: "sync", delivery: job.id }`, `ttl: "300s"`). Zero customer PII/names/amounts are sent in push payloads.
- **Device Wake Receiver:** [`SyncWakeService.kt`](android-app/src/main/java/in/emiguard/portal/SyncWakeService.kt#L16-L108) validates strict `{wake: "sync", delivery: UUID}` shape, posts a privacy-safe notification, and schedules `DeviceSyncJobService.wake(this, delivery)`.

---

## 9. Device Management Integration

| Operation | Admin Web Entry | Backend RPC / Trigger | Android Handler / API | Provider / Permission | Success ACK / Failure Handling |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Partial Lock** | `DeviceFinancing` (`request_partial_restriction`) | `public.issue_device_control_command` → `emilock_private.issue_device_control_command` | `DeviceSyncJobService` → `DevicePolicyEngine.evaluateCommandPlan` → `DeviceControlManager.applyPlanVerified` (`setPackagesSuspended`, `DISALLOW_FACTORY_RESET`, `DISALLOW_SAFE_BOOT`, `DISALLOW_APPS_CONTROL`) | `EmiguardFeatureFlags.ALLOW_REMOTE_LOCK_COMMANDS` + Device Owner | `device_ack_command` (`ACKED` only if uninstall blocked & suspend succeeded; else `FAILED`) |
| **Full Lock** | `DeviceFinancing` (`request_full_restriction`) | Same + 60 DPD + matured 7-day advance notice | `DeviceControlManager.applyPlanVerified` (`setLockTaskPackages`, `setLockTaskFeatures`, `startLockTask`) | Same + Dialer/Settings whitelist pre-check | `ACKED` only after `isLockTaskPermitted()` returns `true` |
| **Unlock / Restore** | `DeviceFinancing` (`restore_access`) | Same (always allowed invariant) | `DeviceControlManager.applyPlanVerified` (clears restrictions, unsuspends, `stopLockTask`) | `UNLOCK_ALWAYS_ALLOWED = true` | `ACKED` only after `getLockTaskPackages()` is empty and unsuspends succeed |
| **Permanent Release** | `DeviceFinancing` / 6-stage `release-wizard.tsx` (`release_permanently`) | `device_void_release_eligible` + `device_ack_command` | `DeviceControlManager.applyPlanVerified` (`clearDeviceOwnerApp`) + `DevicePolicyEngine.shouldAckReleaseCompleted` | `RELEASE_ALWAYS_ALLOWED = true` | Defers `ACKED` via `pending_release_ack_cmd_id` until OS confirms `!isDeviceOwnerApp()` |
| **Ring Device** | `DeviceFinancing` (`ring_phone`) | `guard_assistance_request()` (`20261224002100`) | `DeviceRingManager.start()` (`MediaPlayer` alarm stream + vibration, 30s auto-stop) | `POST_NOTIFICATIONS`, `VIBRATE`, 30-min heartbeat | Ongoing notification with Stop Ringing action; 1-min cooldown |
| **Stop Ring** | `DeviceFinancing` (`stop_ring`) | `guard_assistance_request()` | `DeviceRingManager.stop()` / `StopRingReceiver` | `STOP_RING_ALWAYS_ALLOWED = true` | Cancels alarm, vibration, and notification |
| **Customer-Consented Location** | `DeviceFinancing` (`locate_device`) | `guard_assistance_request()` (`reject_background_location()` blocks stealth inserts) | `SyncWake.notifyLocationRequest()` + foreground `DeviceLocationHelper.getCurrentFix()` | `ACCESS_COARSE_LOCATION` / `ACCESS_FINE_LOCATION` | Notification only from background; foreground consent required |
| **Device Owner Enrollment** | QR payload in `device-financing.tsx` | `issue_enrollment_token` → `exchange_enrollment_token` | `GetProvisioningModeActivity`, `AdminPolicyComplianceActivity`, `EmiguardDeviceAdminReceiver` | Factory-reset QR + `BIND_DEVICE_ADMIN` | Promotes 7-day `pairing_qr` to 90-day renewable `enrolled_device` |
| **Google Device Lock Controller** | Diagnostic badge only | None | `OfficialDeviceLockManagerProvider` (`Globetek` / `Trustonic`) | **Unimplemented** | Always returns `UnsupportedDeviceProvider` |
| **OEM Financing SDK** | Diagnostic badge only | None | `AuthorizedOemFinancingProvider` | **Unimplemented** | Always returns `UnsupportedDeviceProvider` |
| **Lock Task Mode** | Via Full Lock | Via `FULL_RESTRICT` | `CustomerActivity.onResume()` + `DeviceControlManager` | `AUTO_ENTER_LOCK_TASK_ON_RESUME` | Only enters when `applied_state == "FULL_RESTRICTED"` |
| **Device Compatibility** | `admin-web/src/modules/devices/pages/compatibility.tsx` | Registry migration `20261222140000` | `DeviceCompatibilityEngine.inspectDevice()` | Public `Build.*` + `FEATURE_DEVICE_ADMIN` | Never marks untested device `VERIFIED` |
| **FCM Wake** | `admin-web/push-console.tsx` | `claim_push` / `finish_push` + `push-dispatch` | `SyncWakeService` → `DeviceSyncJobService.wake()` | `PUSH_CONFIGURED` + `FIREBASE_SERVICE_ACCOUNT` | Strict UUID validation; privacy-safe notification |
| **Heartbeat / Sync** | Status grid in `device-financing.tsx` | `device_send_heartbeat` / `device_poll_commands` | `DeviceSyncJobService` (15-min periodic `JobScheduler`, persisted) | `RECEIVE_BOOT_COMPLETED`, `INTERNET` | Pauses retries on auth/revocation/env mismatch |
| **Offline Recovery** | `RestorePanel` (`admin-web/src/modules/devices/pages/restoration.tsx`) | `restoration_console` + `sign-restore-code` | `DevicePolicyEngine.restorationDeadline()` (HMAC-SHA256) | **Algorithm mismatch** (see Section 11) | 10-min expiry, single-use monotonic timestamp |

---

## 10. Production Environment Requirements

1. **Production Supabase Project:** Separate project from staging (never `zemqoiraiiuchmfukirf`), Postgres 17, all 53 migrations applied and verified, MFA TOTP enabled, SMTP configured for auth emails, public signups disabled.
2. **Production Firebase Project:** Project ID must **not** contain `staging`. Provide `FIREBASE_SERVICE_ACCOUNT` JSON as a Supabase Edge Function secret and either `google-services.json` or the 4 `EMIGUARD_FIREBASE_*` build vars.
3. **Android Signing:** Permanent production keystore stored outside git; supply `EMIGUARD_KEYSTORE`, `EMIGUARD_STORE_PASSWORD`, `EMIGUARD_KEY_ALIAS`, `EMIGUARD_KEY_PASSWORD` (and `EMIGUARD_ADMIN_*` equivalents for Admin APK).
4. **Admin Web & Customer Web Deployment:** Build with `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_EMIGUARD_PROFILE=production`, `VITE_EMIGUARD_PRODUCTION_URL` (matching `VITE_SUPABASE_URL`). Note GitHub Pages workflow [`.github/workflows/static.yml`](.github/workflows/static.yml#L44) builds with `--base=/EMI/`.
5. **SMS OTP Provider:** Currently disabled in [`supabase/config.jsonc`](supabase/config.jsonc#L276). Configure Twilio (or approved Indian DLT SMS provider) in Supabase Auth before enabling phone OTP login.
6. **Payment Gateway:** Currently **manual UPI / cash verification only**. `razorpay-sandbox` rejects non-sandbox (`rzp_test_*`) keys.
7. **Offline Restoration:** Set `RESTORE_SIGNING_PRIVATE_KEY` (Ed25519) on Supabase Edge Functions once client verification is aligned (see Section 11).
8. **GitHub Actions Secrets/Vars:** Configure `EMIGUARD_STAGING_BACKEND_URL`, `EMIGUARD_STAGING_PUBLISHABLE_KEY`, `EMIGUARD_PRODUCTION_ORIGIN`, `EMIGUARD_FIREBASE_*`, and signing secrets in repository settings.

---

## 11. Missing Implementations

1. **Official Google Device Lock Controller Adapter:** `OfficialDeviceLockManagerProvider` in [`FinancingProvider.kt`](android-app/src/main/java/in/emiguard/portal/FinancingProvider.kt#L98-L119) is a placeholder returning `UnsupportedDeviceProvider`.
2. **OEM Financing SDK Adapters:** `AuthorizedOemFinancingProvider` in [`FinancingProvider.kt`](android-app/src/main/java/in/emiguard/portal/FinancingProvider.kt#L122-L141) is a placeholder returning `UnsupportedDeviceProvider`.
3. **Live Payment Gateway:** Only `razorpay-sandbox` (`rzp_test_*`) exists in [`supabase/functions/razorpay-sandbox/index.ts`](supabase/functions/razorpay-sandbox/index.ts#L34-L45). Production UPI/payment-link creation, live webhook reconciliation, and refund handling are unimplemented.
4. **Ed25519 Offline Restoration Client Verification:** [`sign-restore-code/index.ts`](supabase/functions/sign-restore-code/index.ts#L60-L68) signs `EMIGUARD-RESTORE-ED25519:<loan>:<expires>` with Ed25519, whereas [`DevicePolicyEngine.restorationDeadline()`](android-app/src/main/java/in/emiguard/portal/DevicePolicyEngine.kt#L91-L106) still verifies 24-hex HMAC-SHA256 codes (`EMIGUARD-RESTORE-1:<loan>:<expires>`).
5. **SMS Provider / DLT Configuration:** Phone OTP is disabled in `supabase/config.jsonc` and no Indian DLT template/sender integration exists in the repo.
6. **Physical Multi-OEM Verification:** Battery optimization caveats across Samsung, OnePlus, Oppo, Realme, Vivo, iQOO, Xiaomi/Redmi/POCO, Infinix, and Tecno are documented in [`DeviceCompatibilityEngine.kt`](android-app/src/main/java/in/emiguard/portal/DeviceCompatibilityEngine.kt#L7-L23) and remain unverified on physical hardware.

---

## 12. Required SQL Migrations

This repository contains **53 active migrations** under `supabase/migrations/` (from `20261220160209_core.sql` through `20261224002600_family_guard_fk_indexes.sql`).

Key activation-critical migrations:
- `20261222070000_device_financing_controls.sql` — device control tables, notices, commands, SLAs, audit log.
- `20261222080000_full_platform_phase1_phase2.sql` — `device_poll_commands`, `device_ack_command`, `device_send_heartbeat`.
- `20261222140000_device_compatibility_registry.sql` — OEM compatibility registry.
- `20261222150000_phase4_qr_enrollment_validation.sql` — QR enrollment validation.
- `20261222210000_verified_release.sql` — verified Device Owner release receipts.
- `20261223000200_push_delivery.sql` — push queue (`claim_push`, `finish_push`).
- `20261223000400_offline_restore.sql` — `restoration_console`.
- `20261223001500_incident_device_assistance_guard.sql` — `reject_background_location()` trigger.
- `20261223001800_enable_device_restrictions.sql` — enables `PARTIAL_RESTRICT`/`FULL_RESTRICT` command ACK checks. (Note: `supabase/20261223001700_enable_device_restrictions.sql.disabled` is an inactive duplicate outside `migrations/`.)
- `20261223001900_enrollment_credential_lifecycle.sql` — `exchange_enrollment_token` & `renew_device_credential`.
- `20261223002000_security_hardening_and_indexes.sql` — security hardening & indexes.
- `20261224002100_ring_and_location_requests.sql` — enables `ring_phone`, `stop_ring`, `locate_device` request notifications.
- `20261224002200_qa_fixture_mode.sql` — opt-in `is_qa_fixture` / `qa_simulated_dpd`.
- `20261224002300`–`20261224002600` — Family Guard tables, sync, live ops, and FK indexes.

> **Hosted Status Disclaimer:** Hosted database migration state was **not** queried during this documentation-only audit. Run `supabase migration list` against the target project before applying anything.

---

## 13. Enable/Disable Procedures

### 13.1 Staging Restriction Flags (Spare-Handset QA Only)

- **WHERE TO ENABLE:** [`config/device-restriction-config.json`](config/device-restriction-config.json#L11-L21) (`profiles.staging.*`). Currently all `true`.
- **HOW TO ENABLE:** Build Android with `EMIGUARD_PROFILE=staging` (and `EMIGUARD_CONFIRM_SPARE_HANDSET_QA=YES` for `dpcQaRelease`, or `EMIGUARD_CONFIRM_HARDWARE_QA=YES` for `hardwareQaRelease`).
- **WHERE TO DISABLE:** Same JSON keys, OR pass `EMIGUARD_ENABLE_REAL_RESTRICTIONS=false` at Gradle build time.
- **HOW TO DISABLE:** Set the desired staging flag to `false`, re-run the generator, rebuild, and redeploy.
- **HOW TO APPLY:**
  ```bash
  node scripts/generate-restriction-flags.mjs
  node scripts/generate-restriction-flags.mjs --check
  EMIGUARD_PROFILE=staging ./scripts/build-android.sh debug
  ```

### 13.2 Production Restriction Flags

- **WHERE TO ENABLE:** [`config/device-restriction-config.json`](config/device-restriction-config.json#L22-L32) (`profiles.production.*`).
- **LEGITIMATE ACTIVATION PROCEDURE:** Do **not** hardcode booleans to `true` or bypass `validate()` in `scripts/generate-restriction-flags.mjs`. Activation requires:
  1. Official Google DLC (Globetek/Trustonic) or OEM financing agreement and implemented provider adapter in `FinancingProvider.kt`.
  2. Independent legal/RBI-2026 compliance sign-off.
  3. Multi-OEM physical QA verification (including emergency dialer `112`/`100`/`108`, UPI access, unlock, and permanent release).
  4. Coordinated PR updating `scripts/generate-restriction-flags.mjs`, `config/device-restriction-config.json`, `android-app/build.gradle`, and `admin-web/src/modules/devices/pages/device-financing.tsx`.
- **HOW TO DISABLE / ROLLBACK:** Keep `EMIGUARD_PROFILE=production` (all flags `false`) and re-run `node scripts/generate-restriction-flags.mjs --check`.

---

## 14. Production Readiness Matrix

| Feature | Current Status | Required Change | File Location | Backend Dependency | External Dependency | Test Requirement | Production Readiness |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| Safety invariants (Unlock/StopRing/Release) | `READY` | None | `config/device-restriction-config.json` | `device_ack_command` | None | `npm test` + physical release | `READY` |
| Restriction flag generator & drift guard | `READY` | None | `scripts/generate-restriction-flags.mjs` | `supabase/generated/restriction_flags.sql` | None | `node scripts/generate-restriction-flags.mjs --check` | `READY` |
| Admin Web & Customer Web builds | `IMPLEMENTED_NOT_VERIFIED` | Supply prod `VITE_*` env vars | `vite.config.ts`, `admin-web/main.tsx` | All 53 migrations | Hosting (GitHub Pages / HTTPS) | `npm run build` + `npm run test:browser` | `CONFIGURATION_REQUIRED` |
| Device Owner enrollment & QR credential lifecycle | `IMPLEMENTED_NOT_VERIFIED` | Verify hosted migrations & physical QR | `EmiguardDeviceAdminReceiver.kt`, `20261223001900` | `exchange_enrollment_token`, `renew_device_credential` | HTTPS APK host + SHA-256 | Physical factory-reset QR test | `IMPLEMENTED_NOT_VERIFIED` |
| Heartbeat & periodic command sync | `IMPLEMENTED_NOT_VERIFIED` | Physical multi-OEM battery QA | `DeviceSyncJobService.kt` | `device_send_heartbeat`, `device_poll_commands` | OEM battery exemptions | Physical sync across Doze/reboot | `IMPLEMENTED_NOT_VERIFIED` |
| Ring / Stop Ring | `IMPLEMENTED_NOT_VERIFIED` | Verify migration `20261224002100` on prod | `DeviceRingManager.kt` | `guard_assistance_request` | `POST_NOTIFICATIONS` | Physical alarm + auto-stop 30s | `IMPLEMENTED_NOT_VERIFIED` |
| Customer-consented foreground location | `IMPLEMENTED_NOT_VERIFIED` | Verify migration `20261224002100` on prod | `DeviceLocationHelper.kt` | `device_report_location` | Runtime location permission | Physical consent prompt test | `IMPLEMENTED_NOT_VERIFIED` |
| Stealth background GPS | `BLOCKED_BY_DESIGN` | None (must remain blocked) | `20261223001500_incident_device_assistance_guard.sql` | `reject_background_location` | None | Security test confirms rejection | `BLOCKED_BY_DESIGN` |
| FCM Push Wake | `CONFIGURATION_REQUIRED` | Supply prod Firebase creds & secret | `SyncWakeService.kt`, `push-dispatch/index.ts` | `claim_push`, `finish_push` | Production Firebase project | Real device wake test | `CONFIGURATION_REQUIRED` |
| Android Release Signing (Customer & Admin) | `CONFIGURATION_REQUIRED` | Supply permanent keystores in CI | `android-app/build.gradle`, `android-admin/build.gradle` | None | Keystore vault | `verify-release-apk.ps1` | `CONFIGURATION_REQUIRED` |
| SMS OTP Customer Auth | `CONFIGURATION_REQUIRED` | Enable SMS provider + DLT templates | `supabase/config.jsonc` | Supabase Auth | Twilio / Indian DLT SMS | Live OTP delivery test | `CONFIGURATION_REQUIRED` |
| Ed25519 Offline Restoration | `IMPLEMENTATION_REQUIRED` | Align Android verifier with Ed25519 signer | `sign-restore-code/index.ts`, `DevicePolicyEngine.kt` | `restoration_console` | `RESTORE_SIGNING_PRIVATE_KEY` | Round-trip offline unlock test | `IMPLEMENTATION_REQUIRED` |
| Live Payment Gateway (Razorpay) | `IMPLEMENTATION_REQUIRED` | Build live payment adapter (current is sandbox) | `razorpay-sandbox/index.ts` | `reconcile_payment_link` | Razorpay live merchant KYC | Live test ₹1 + webhook test | `IMPLEMENTATION_REQUIRED` |
| Commercial Partial/Full Lock (DLC / OEM) | `EXTERNAL_AUTHORIZATION_REQUIRED` | Implement authorized adapter & legal review | `FinancingProvider.kt`, `config/device-restriction-config.json` | `issue_device_control_command` | Google DLC (Globetek/Trustonic) or OEM SDK | Multi-OEM compliance QA | `EXTERNAL_AUTHORIZATION_REQUIRED` |
| Production Branch Alignment | `CONFIGURATION_REQUIRED` | Reconcile `main` (`1c1df2a`) vs `production` (`4d97f25`) | Git branches | None | Repo maintainer approval | CI pass on `production` | `CONFIGURATION_REQUIRED` |

---

## 15. Implementation Checklist

### P0 — Core Functionality and Security
- [ ] Reconcile `main` vs `production` branches and confirm CI passes on `production`.
- [ ] Verify hosted Supabase migration history matches all 53 files in `supabase/migrations/`.
- [ ] Configure permanent production signing keystores for `android-app` and `android-admin`.
- [ ] Provision production Firebase project (no `staging` in ID) and configure `FIREBASE_SERVICE_ACCOUNT`.
- [ ] Run secret scanner (`node scripts/check-secrets.mjs`) and confirm zero privileged keys in clients.

### P1 — Backend Integrations
- [ ] Deploy Edge Functions (`integration-health`, `push-dispatch`, `sign-restore-code`) with production secrets.
- [ ] Configure SMTP and MFA TOTP in production Supabase Auth; verify `aal2` enforcement on owner RPCs.
- [ ] Configure SMS OTP provider (Twilio / DLT) if phone OTP customer login is enabled for launch.
- [ ] Align `DevicePolicyEngine.restorationDeadline()` with Ed25519 signatures from `sign-restore-code/index.ts`.

### P1 — Authorized Device Management
- [ ] Execute Google Device Lock Controller onboarding (Globetek / Trustonic) or OEM financing SDK agreement.
- [ ] Implement concrete adapter in `FinancingProvider.kt` (replacing placeholder returns).
- [ ] Complete independent RBI-2026 legal review before modifying `scripts/generate-restriction-flags.mjs` production guard.

### P1 — Payment and Recovery
- [ ] Implement live payment gateway Edge Function (replacing `razorpay-sandbox` `rzp_test_*` restriction) and verify signed webhooks.
- [ ] Verify offline recovery ticket flow end-to-end with zero internet connectivity.

### P2 — Reliability & P3 — UI Improvements
- [ ] Complete physical multi-OEM background sync & battery optimization QA (Samsung, Xiaomi, Vivo, Oppo, Realme, OnePlus, Motorola, Pixel).
- [ ] Verify `DeviceRingManager` cooldown, 30s auto-stop, and notification action across Android 12–16.
- [ ] Reconcile design-token drift noted in `docs/audit/14-feature-registry.csv` (`SYS-04`).

---

## 16. Build and Test Commands (Bash / GitHub Codespaces)

```bash
# 1. Git branch verification
git status
git branch -vv
git log -n 5 --oneline

# 2. Feature flag inspection & drift check
cat config/device-restriction-config.json
node scripts/generate-restriction-flags.mjs --check

# 3. Regenerate flags after approved config change
node scripts/generate-restriction-flags.mjs

# 4. Supabase migration inspection (local files & hosted status)
ls -1 supabase/migrations/*.sql | sort
npx supabase migration list

# 5. Supabase security & permission check
npm run lint
node --test tests/p0-hardening.test.ts tests/security-hardening.test.ts tests/capability-guards.test.ts

# 6. Full unit, PGlite migration & doc verification tests
npm test
node --test tests/feature-flag-docs.test.ts

# 7. Web build (requires VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY, VITE_EMIGUARD_PRODUCTION_URL)
npm run typecheck
npm run build

# 8. Android builds (Customer & Admin)
./scripts/build-android.sh debug
node scripts/build-admin-android.mjs debug

# 9. APK checksum for QR provisioning
node scripts/compute-apk-checksum.mjs dist-android/EMIGuard-debug.apk

# 10. Safe rollback (restore config & regenerate)
git checkout -- config/device-restriction-config.json
node scripts/generate-restriction-flags.mjs
node scripts/generate-restriction-flags.mjs --check
```

---

## 17. Rollback Procedures

1. **Immediate Device-Lock Disable:** Keep `EMIGUARD_PROFILE=production` (all flags `false`) in CI and rebuild `android-app` / `admin-web`.
2. **Active Device Recovery:** `UNLOCK`, `STOP_RING`, and `RELEASE_DEVICE` are hardcoded safety invariants and remain executable even when restriction flags are `false`.
3. **Web Rollback:** Redeploy the previous verified GitHub Pages artifact or build with `VITE_EMIGUARD_PROFILE=production`.
4. **Database Rollback:** Never run destructive `DROP` statements against production data. Revert policy flags via a forward migration that restores `emilock_private.guard_assistance_request()`.
5. **Credential Revocation:** Rotate `PUSH_DISPATCH_SECRET`, `RESTORE_SIGNING_PRIVATE_KEY`, or `FIREBASE_SERVICE_ACCOUNT` in Supabase Edge Function secrets without touching client APKs (except when updating public keys).

---

## 18. External Authorization Requirements

- **Google Device Lock Controller (DLC):** Onboarding through a Google-confirmed partner (`Globetek` or `Trustonic`, listed in [`FinancingProvider.kt`](android-app/src/main/java/in/emiguard/portal/FinancingProvider.kt#L92-L96)).
- **OEM Financing SDK Agreements:** Written licensing and signing agreements per OEM for any non-DLC financing control.
- **Legal / Regulatory Review:** Independent RBI-2026 compliance review of DPD thresholds (30/60), notice intervals (7-day advance), 1-hour unlock SLA (₹250/hr), and borrower consent flows.
- **Payment Gateway KYC:** Live Razorpay (or equivalent) merchant onboarding and webhook secret provisioning.
- **SMS DLT Registration (India):** Entity, sender ID, and OTP template approval for production SMS OTP.

---

## 19. Remaining Blockers

1. **No approved Google DLC / OEM consumer-financing authorization** (`isAuthorizedForConsumerFinancing = false` across all providers).
2. **Production branch divergence** (`main` @ `1c1df2a` is ahead of local `production` @ `4d97f25`).
3. **Unverified hosted Supabase migration state** (must be checked against live project).
4. **Ed25519 vs HMAC-SHA256 mismatch** between `sign-restore-code/index.ts` and `DevicePolicyEngine.restorationDeadline()`.
5. **No live payment gateway** (only `razorpay-sandbox` exists).
6. **Production signing, Firebase, SMS OTP, and CI secrets** not verifiable from repository source.
7. **Physical multi-OEM hardware QA** pending for background sync, Lock Task Mode, Dialer/UPI whitelisting, and release deprovisioning.
