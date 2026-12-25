# EMIGuard — Production Flag & Gate Control Locations

> **Purpose:** Complete audit map of every file and line in this repository where a flag, environment variable, code guard, SQL trigger, or workflow controls whether production/commercial device restrictions or sensitive capabilities are `true` or `false`.
>
> Use this checklist during **code review, PR audits, and incident rollback** to verify nothing accidentally enables real restrictions in production — and to revert any flag back to `false` if it was changed.

---

## Quick PR Review Checklist (Safe `false` State)

If a PR touches **any** of these files, verify the production posture stays safe:

- [ ] `config/device-restriction-config.json` — all 9 flags under `profiles.production` are `false`; all 3 `invariants` are `true`.
- [ ] `scripts/generate-restriction-flags.mjs` — validation still rejects any `production` flag set to `true` and rejects any invariant set to `false`.
- [ ] `supabase/generated/restriction_flags.sql` — `'production'` returns `false` for every key.
- [ ] `android-app/build.gradle` — `EMIGUARD_PROFILE` defaults to `'production'`; `production` + `EMIGUARD_ENABLE_REAL_RESTRICTIONS=true` still throws `GradleException`; `preReleaseBuild` still rejects `zemqoiraiiuchmfukirf` and `staging` Firebase projects.
- [ ] `android-app/src/main/java/in/emiguard/portal/EmiguardFeatureFlags.kt` — matches generator output; all 8 flags ANDed with `BuildConfig.ENABLE_REAL_RESTRICTIONS`.
- [ ] `android-app/src/main/java/in/emiguard/portal/FinancingProvider.kt` & `DeviceCompatibilityEngine.kt` — `isAuthorizedForConsumerFinancing = false` across all providers; `ProviderRouter.select` defaults authorization params to `false`.
- [ ] `admin-web/src/modules/devices/pages/device-financing.tsx` — `request_partial_restriction` and `request_full_restriction` remain gated by `!api || !stagingProfile`.
- [ ] `.github/workflows/*.yml` — production/CI workflows pass `EMIGUARD_PROFILE: "production"` and `VITE_EMIGUARD_PROFILE: "production"`.
- [ ] `supabase/migrations/20261223001500_incident_device_assistance_guard.sql` — `reject_background_location()` trigger still blocks all inserts into `public.device_locations`.
- [ ] `supabase/migrations/20261224002200_qa_fixture_mode.sql` — `is_qa_fixture` defaults to `false`; `set_qa_fixture_mode()` rejects non-fixture agreements.
- [ ] `tests/capability-guards.test.ts` — passes with `node scripts/generate-restriction-flags.mjs --check`.

---

## Layer 1 — Single Source of Truth & Code Generator

| File | Lines | Exact Flag / Rule | Safe Value | What Happens If Changed |
| --- | --- | --- | --- | --- |
| [config/device-restriction-config.json](../../config/device-restriction-config.json) | 22–32 | `profiles.production.*` (all 9 keys):<br>• `realRestrictionsEnabled`<br>• `blockFactoryResetDuringEmi`<br>• `blockSafeBootDuringEmi`<br>• `blockAppsControlDuringEmi`<br>• `blockUninstallDuringEmi`<br>• `applyProtectionOnProvisioning`<br>• `enforceProtectionOnSync`<br>• `autoEnterLockTaskOnResume`<br>• `allowRemoteLockCommands` | All `false` | Even if flipped `true` here, `build.gradle` line 129 and `generate-restriction-flags.mjs` line 42 block it until both are also changed. Revert all 9 keys back to `false` and rerun `node scripts/generate-restriction-flags.mjs`. |
| [config/device-restriction-config.json](../../config/device-restriction-config.json) | 11–21 | `profiles.staging.*` (same 9 keys) | `true` (staging/QA only) | Used **only** when `EMIGUARD_PROFILE=staging` (`dpcQaRelease`, `hardwareQaRelease`, `staging-apk.yml`). Set to `false` to disable even in staging/QA APKs. |
| [scripts/generate-restriction-flags.mjs](../../scripts/generate-restriction-flags.mjs) | 41–45 | `if (cfg.profiles.production[key] !== false) throw ...` | Must keep throwing | Removing this lets the generator emit `true` into SQL/Kotlin for production. |
| [scripts/generate-restriction-flags.mjs](../../scripts/generate-restriction-flags.mjs) | 64–89 | Renders `EmiguardFeatureFlags.kt` (every getter ANDed with `BuildConfig.ENABLE_REAL_RESTRICTIONS`) | Must keep AND | Removing `BuildConfig.ENABLE_REAL_RESTRICTIONS &&` lets individual flags turn on independently of the master kill-switch. |
| [scripts/generate-restriction-flags.mjs](../../scripts/generate-restriction-flags.mjs) | 101–116 | Renders `supabase/generated/restriction_flags.sql` | Generated from config | Do not edit generated output by hand. Always regenerate after changing JSON. |
| [supabase/generated/restriction_flags.sql](../../supabase/generated/restriction_flags.sql) | 5–21 | `emilock_private.restriction_profile_enabled('production')` and `restriction_profile_flags('production')` | `false` / all keys `false` | SQL helper mirroring config JSON. Revert via `node scripts/generate-restriction-flags.mjs`. |

---

## Layer 2 — Build-Time Gates, Build Scripts & CI Workflows

### Android Customer Gradle ([android-app/build.gradle](../../android-app/build.gradle))

| Lines | Flag / Guard | Safe State | Effect If Weakened / Flipped |
| --- | --- | --- | --- |
| 25–26 | `debug` buildType `IS_DPC_QA_BUILD`, `IS_HARDWARE_QA_BUILD` | `false` | Exposes spare-handset QA UI/controls in debug builds. |
| 41–42 | `stagingRelease` buildType QA flags | `false` | Exposes QA controls in `stagingRelease`. |
| 49–50 | `dpcQaRelease` buildType `IS_DPC_QA_BUILD=true`, `IS_HARDWARE_QA_BUILD=false` | QA-only variant (`0.21.1-dpc-qa`) | Never distribute to customers. |
| 59–60 | `hardwareQaRelease` buildType `IS_DPC_QA_BUILD=true`, `IS_HARDWARE_QA_BUILD=true` | QA-only variant (`0.23.0-hw-qa`) | Never distribute to customers. |
| 68–69 | `release` buildType `IS_DPC_QA_BUILD`, `IS_HARDWARE_QA_BUILD` | `false` | Exposes spare-handset QA UI in production release APK/AAB. |
| 123–126 | `EMIGUARD_PROFILE` default `.orElse('production')` | `'production'` | Changing default to `'staging'` turns on real restrictions for every unspecified build! |
| 128–129 | `EMIGUARD_ENABLE_REAL_RESTRICTIONS` & `def realRestrictions = (restrictionProfile == 'staging' && envOverride != 'false') ? profileFlags.realRestrictionsEnabled : false` | Forces `false` for `production` | Master Gradle kill-switch. Changing this allows `production` builds to enable `ENABLE_REAL_RESTRICTIONS`. |
| 130–132 | `if (restrictionProfile == 'production' && envOverride == 'true') throw new GradleException(...)` | Must keep throwing | Prevents CI/local overrides from forcing real restrictions in `production`. |
| 134–142 | `BuildConfig.ENABLE_REAL_RESTRICTIONS` and all 8 `BuildConfig.FLAG_*` fields | All `false` under `production` | Baked into compiled APK — changing config alone does nothing until rebuilt. |
| 179–184 | `preHardwareQaReleaseBuild`: requires `EMIGUARD_PROFILE=staging` + `EMIGUARD_CONFIRM_HARDWARE_QA=YES` + non-prod origin | Must keep | Prevents accidental customer targeting with hardware QA APK. |
| 201–206 | `preDpcQaReleaseBuild`: requires `EMIGUARD_PROFILE=staging` + `EMIGUARD_CONFIRM_SPARE_HANDSET_QA=YES` + non-prod origin | Must keep | Prevents accidental customer targeting with DPC QA APK. |
| 228–230 | `preStagingReleaseBuild`: requires `EMIGUARD_PROFILE=production` | Must keep | Keeps signed `stagingRelease` safe with restrictions `false`. |
| 234–249 | `preReleaseBuild`: requires release keystore, rejects `zemqoiraiiuchmfukirf`, requires `EMIGUARD_BACKEND_URL == EMIGUARD_PRODUCTION_ORIGIN`, rejects Firebase project containing `staging` | Must keep | Prevents shipping a staging-connected production release APK/AAB. |

### Android Admin Gradle ([android-admin/build.gradle](../../android-admin/build.gradle))

| Lines | Guard | Safe State | Effect If Weakened |
| --- | --- | --- | --- |
| 92–95 | `preStagingBuild` / `preStagingReleaseBuild` | Requires staging backend URL/key & signing | Allows unconfigured or unsigned admin staging builds. |
| 96–98 | `preReleaseBuild` | Requires `EMIGUARD_ADMIN_PRODUCTION_URL` & admin release signing | Allows unconfigured or unsigned admin production release builds. |

### Local Build Scripts

| File | Lines | Flag / Variable | Safe Value |
| --- | --- | --- | --- |
| [scripts/build-android.ps1](../../scripts/build-android.ps1) | 47–49 | `$env:EMIGUARD_PROFILE` default for `debug` | `"production"` |
| [scripts/build-android.sh](../../scripts/build-android.sh) | 39 | `EMIGUARD_PROFILE="${EMIGUARD_PROFILE:-production}"` | `"production"` |
| [vite.config.ts](../../vite.config.ts) | 7–10 | `EMIGUARD_ALLOW_UNCONFIGURED_BUILD` | Unset (requires `VITE_SUPABASE_URL` & `VITE_SUPABASE_PUBLISHABLE_KEY` on non-demo builds) |

### GitHub Actions Workflows

| File | Lines | Variable / Input | Safe Value | Notes |
| --- | --- | --- | --- | --- |
| [.github/workflows/ci.yml](../../.github/workflows/ci.yml) | 56 | `EMIGUARD_PROFILE` | `"production"` | Runs on `main`, `production`, `dev/**`. |
| [.github/workflows/family-guard-release.yml](../../.github/workflows/family-guard-release.yml) | 35, 63 | `EMIGUARD_PROFILE` | `"production"` | Release workflow safeguard. |
| [.github/workflows/staging-apk.yml](../../.github/workflows/staging-apk.yml) | 45 | `EMIGUARD_PROFILE` | `"staging"` | Manual `workflow_dispatch` QA build only; never deploy to customers. |
| [.github/workflows/static.yml](../../.github/workflows/static.yml) | 7–8, 42 | `inputs.staging_profile` → `VITE_EMIGUARD_PROFILE` | Default `false` (`'production'`) | Setting `staging_profile=true` enables partial/full lock buttons in the deployed web app. |

---

## Layer 3 — Android Runtime Flag Definitions & Enforcement Call Sites

| File | Lines | Symbol / Check | Role (If Flag Were `true`) |
| --- | --- | --- | --- |
| [EmiguardFeatureFlags.kt](../../android-app/src/main/java/in/emiguard/portal/EmiguardFeatureFlags.kt) | 16–41 | `REAL_RESTRICTIONS_ENABLED` + 8 getters | **Generated file.** Every getter is `BuildConfig.ENABLE_REAL_RESTRICTIONS && BuildConfig.FLAG_*`. Flipping any getter to hardcoded `true` bypasses config & Gradle! |
| [DevicePolicyEngine.kt](../../android-app/src/main/java/in/emiguard/portal/DevicePolicyEngine.kt) | 119 | `evaluateCommandPlan(..., realRestrictionsEnabled: Boolean = false)` | Default `false`. Evaluates `PARTIAL` (30+ DPD) and `FULL` (60+ DPD) restrictions. |
| [DevicePolicyEngine.kt](../../android-app/src/main/java/in/emiguard/portal/DevicePolicyEngine.kt) | 146, 187 | `buildEnforcementPlan(..., realRestrictionsEnabled: Boolean = true)` | **Watch out:** default param on `buildEnforcementPlan` is `true` — callers **must** pass `realRestrictionsEnabled` explicitly! Line 187 forces `UNRESTRICTED` (`simulatedOnly = true`) when `false`. |
| [DeviceControlManager.kt](../../android-app/src/main/java/in/emiguard/portal/DeviceControlManager.kt) | 153–161 | `if (!EmiguardFeatureFlags.REAL_RESTRICTIONS_ENABLED) return false` then `DISALLOW_FACTORY_RESET`, `DISALLOW_SAFE_BOOT`, `DISALLOW_APPS_CONTROL`, `setUninstallBlocked` | Applies baseline Device Owner tamper restrictions only when `REAL_RESTRICTIONS_ENABLED` and individual flags are `true`. |
| [AdminPolicyComplianceActivity.kt](../../android-app/src/main/java/in/emiguard/portal/AdminPolicyComplianceActivity.kt) | 15 | `if (EmiguardFeatureFlags.APPLY_PROTECTION_ON_PROVISIONING)` | Applies baseline tamper restrictions during QR provisioning compliance step. |
| [EmiguardDeviceAdminReceiver.kt](../../android-app/src/main/java/in/emiguard/portal/EmiguardDeviceAdminReceiver.kt) | 19 | `if (EmiguardFeatureFlags.APPLY_PROTECTION_ON_PROVISIONING)` | Applies baseline tamper restrictions on Device Owner provisioning callback. |
| [DeviceSyncJobService.kt](../../android-app/src/main/java/in/emiguard/portal/DeviceSyncJobService.kt) | 63, 96 | `EmiguardFeatureFlags.REAL_RESTRICTIONS_ENABLED` | Reports `ACTIVE_UNRESTRICTED` vs `SIMULATED_UNRESTRICTED` and passes flag into policy engine on sync. |
| [DeviceSyncJobService.kt](../../android-app/src/main/java/in/emiguard/portal/DeviceSyncJobService.kt) | 176 | `if (EmiguardFeatureFlags.ENFORCE_PROTECTION_ON_SYNC && isOwner && balancePaise > 0L && !onHold && !leaseExpired)` | Re-applies baseline tamper protection on background sync for active unpaid non-disputed loans. |
| [DeviceSyncJobService.kt](../../android-app/src/main/java/in/emiguard/portal/DeviceSyncJobService.kt) | 219, 231 | `EmiguardFeatureFlags.ALLOW_REMOTE_LOCK_COMMANDS` | Gates remote `PARTIAL_RESTRICT` / `FULL_RESTRICT` command execution (`UNLOCK` & `RELEASE_DEVICE` always pass `true`). |
| [CustomerActivity.kt](../../android-app/src/main/java/in/emiguard/portal/CustomerActivity.kt) | 435 | `if (!EmiguardFeatureFlags.AUTO_ENTER_LOCK_TASK_ON_RESUME \|\| !EmiguardFeatureFlags.REAL_RESTRICTIONS_ENABLED) return` | Controls auto-entering kiosk Lock Task mode on app resume. |
| [CustomerActivity.kt](../../android-app/src/main/java/in/emiguard/portal/CustomerActivity.kt) | 621 | `if (BuildConfig.IS_HARDWARE_QA_BUILD)` | Switches to stripped-down `QaHardwareHome` screen (only in `hardwareQaRelease`). |
| [DeviceCompatibilityEngine.kt](../../android-app/src/main/java/in/emiguard/portal/DeviceCompatibilityEngine.kt) | 174 | `realRestrictionsAuthorized = EmiguardFeatureFlags.REAL_RESTRICTIONS_ENABLED` | Feeds device capability report. |
| [EmiCustomerApp.kt](../../android-app/src/main/java/in/emiguard/portal/ui/EmiCustomerApp.kt) | 119–135, 571, 626 | `BuildConfig.IS_DPC_QA_BUILD`, `BuildConfig.IS_HARDWARE_QA_BUILD`, `EmiguardFeatureFlags.REAL_RESTRICTIONS_ENABLED` | QA status banner and QA controls panel visibility. |
| [HardwareQaPanel.kt](../../android-app/src/main/java/in/emiguard/portal/ui/HardwareQaPanel.kt) | 25, 90, 102, 125 | `BuildConfig.IS_HARDWARE_QA_BUILD`, `EmiguardFeatureFlags.REAL_RESTRICTIONS_ENABLED` | Local OS self-test lock/unlock buttons (compiled active only in `hardwareQaRelease`). |

---

## Layer 4 — Provider Authorization Contracts (Google DLC & OEM)

All four classes intentionally report `isAuthorizedForConsumerFinancing = false`. If someone changes any of these without a signed partner agreement, it bypasses provider authorization checks.

| File | Lines | Symbol / Parameter | Safe Value |
| --- | --- | --- | --- |
| [FinancingProvider.kt](../../android-app/src/main/java/in/emiguard/portal/FinancingProvider.kt) | 35, 71, 109, 131, 152 | `override val isAuthorizedForConsumerFinancing` | `false` in every implementation |
| [FinancingProvider.kt](../../android-app/src/main/java/in/emiguard/portal/FinancingProvider.kt) | 54 | `SimulatedFinancingProvider` → `realRestrictionsEnabled = false` | `false` |
| [FinancingProvider.kt](../../android-app/src/main/java/in/emiguard/portal/FinancingProvider.kt) | 105, 119 | `OfficialDeviceLockManagerProvider(programAuthorized)` | Returns `UnsupportedDeviceProvider` even when `true` until adapter is verified |
| [FinancingProvider.kt](../../android-app/src/main/java/in/emiguard/portal/FinancingProvider.kt) | 128, 141 | `AuthorizedOemFinancingProvider(oemAgreementActive)` | Returns `UnsupportedDeviceProvider` even when `true` until adapter is verified |
| [FinancingProvider.kt](../../android-app/src/main/java/in/emiguard/portal/FinancingProvider.kt) | 180–187 | `ProviderRouter.select(officialDeviceLockAuthorized = false, oemAgreementActive = false, managedLabMode = false)` | All default `false` |
| [DeviceCompatibilityEngine.kt](../../android-app/src/main/java/in/emiguard/portal/DeviceCompatibilityEngine.kt) | 100–101, 118, 125, 133–134 | `officialDeviceLockAuthorized: Boolean = false`, `oemFinancingAuthorized: Boolean = false` | Both default `false` |

---

## Layer 5 — Web Build & UI Gates

| File | Lines | Flag / Guard | Safe Value | Notes |
| --- | --- | --- | --- | --- |
| [admin-web/src/modules/devices/pages/device-financing.tsx](../../admin-web/src/modules/devices/pages/device-financing.tsx) | 717 | `const stagingProfile = import.meta.env.VITE_EMIGUARD_PROFILE === "staging";` | `false` in production build | Build-time Vite env var. Setting `VITE_EMIGUARD_PROFILE=staging` enables the UI lock buttons. |
| [admin-web/src/modules/devices/pages/device-financing.tsx](../../admin-web/src/modules/devices/pages/device-financing.tsx) | 721–724 | `if (!api)` for `locate_device` & `ring_phone` | Connected backend + <=30m heartbeat required | Unblocked on `production` branch to match migration `20261224002100_ring_and_location_requests.sql` (foreground consent / 30s ring only; zero background GPS). |
| [admin-web/src/modules/devices/pages/device-financing.tsx](../../admin-web/src/modules/devices/pages/device-financing.tsx) | 725–736 | `if (!api \|\| !stagingProfile) return "Provider approval and verification are required.";` | Blocks `request_partial_restriction` & `request_full_restriction` in prod | Keep intact until DLC/OEM authorization and legal sign-off. |
| [admin-web/src/modules/devices/pages/device-financing.tsx](../../admin-web/src/modules/devices/pages/device-financing.tsx) | 1066–1095 | `selected.is_qa_fixture === true` + `api.setQaFixtureMode` | Hidden for all real loans | Spare-Phone QA Mode (65 simulated DPD) only appears on flagged QA fixtures. |
| [admin-web/main.tsx](../../admin-web/main.tsx) | 2905 | `const useDemo = import.meta.env.MODE === "demo";` | `false` for production builds | Ensures connected builds never silently switch to demo data. |

---

## Layer 6 — Supabase Backend SQL & Edge Functions

| File | Lines | Guard / Secret / Column | Safe State | Effect If Changed |
| --- | --- | --- | --- | --- |
| [20261223001500_incident_device_assistance_guard.sql](../../supabase/migrations/20261223001500_incident_device_assistance_guard.sql) | 29–37 | `emilock_private.reject_background_location()` trigger on `public.device_locations` | Active (`before insert` always raises `42501`) | Dropping/disabling allows background/stealth location inserts. |
| [20261224002100_ring_and_location_requests.sql](../../supabase/migrations/20261224002100_ring_and_location_requests.sql) | 6–24 | `emilock_private.guard_assistance_request()` | Active; requires non-revoked credential, non-voided loan, non-released device, heartbeat <= 30 min | Weakening lets stale/revoked/released devices receive assistance commands. |
| [20261223001800_enable_device_restrictions.sql](../../supabase/migrations/20261223001800_enable_device_restrictions.sql) | 1–152 | Server command issuance & ACK guard (`PARTIAL_RESTRICT`/`FULL_RESTRICT` still enforce 30/60 DPD, formal notices, dispute holds, zero balance, voided checks) | Active | Note: [20261223001700_enable_device_restrictions.sql.disabled](../../supabase/20261223001700_enable_device_restrictions.sql.disabled) is a disabled earlier draft. |
| [20261222180000_manual_device_control_mode.sql](../../supabase/migrations/20261222180000_manual_device_control_mode.sql) | 9, 27–65 | `public.shops.manual_control_mode` + `set_shop_manual_control_mode()` | Default `true` (never auto-locks overdue EMIs) | Setting `false` switches a shop out of manual-only control mode. |
| [20261224002200_qa_fixture_mode.sql](../../supabase/migrations/20261224002200_qa_fixture_mode.sql) | 7, 59, 214–245 | `agreements.is_qa_fixture` + `set_qa_fixture_mode()` | Default `false`; rejects non-fixture agreements | Setting `is_qa_fixture = true` on a real agreement would allow simulating 65 DPD. |
| [supabase/functions/razorpay-sandbox/index.ts](../../supabase/functions/razorpay-sandbox/index.ts) | 30, 46 | `ENABLE_RAZORPAY_SANDBOX` & `EMIGUARD_ENV` | Unset / not `"true"` & not `"sandbox"` | Must stay disabled in production (uses `rzp_test_*` keys only). |
| [supabase/functions/integration-health/handler.ts](../../supabase/functions/integration-health/handler.ts) | 64, 68 | `ENABLE_RAZORPAY_SANDBOX` & `EMIGUARD_ENV` | Reports `"Disabled"` when unset | Read-only health probe. |
| [supabase/functions/sign-restore-code/index.ts](../../supabase/functions/sign-restore-code/index.ts) | 22–28 | `RESTORE_SIGNING_PRIVATE_KEY` | Unset (returns `503`) | Edge Function secret; required only when deploying Ed25519 offline restore signing. |

---

## Mandatory Safety Invariants (Must Always Stay `true`)

Never change these to `false`:

| File | Lines | Flag | Required Value |
| --- | --- | --- | --- |
| [config/device-restriction-config.json](../../config/device-restriction-config.json) | 6–8 | `invariants.unlockAlwaysAllowed`, `stopRingAlwaysAllowed`, `releaseAlwaysAllowed` | `true` |
| [EmiguardFeatureFlags.kt](../../android-app/src/main/java/in/emiguard/portal/EmiguardFeatureFlags.kt) | 11–13 | `UNLOCK_ALWAYS_ALLOWED`, `STOP_RING_ALWAYS_ALLOWED`, `RELEASE_ALWAYS_ALLOWED` | `const val ... = true` |
| [scripts/generate-restriction-flags.mjs](../../scripts/generate-restriction-flags.mjs) | 29–33, 59–61 | Generator validation + Kotlin const emission | `true` |
| [DeviceSyncJobService.kt](../../android-app/src/main/java/in/emiguard/portal/DeviceSyncJobService.kt) | 218–222 | `UNLOCK` and `RELEASE_DEVICE` always bypass `ALLOW_REMOTE_LOCK_COMMANDS` | Always `true` |

---

## Automated Guard Tests (Keep Passing)

| Test File | Lines | What It Locks Down |
| --- | --- | --- |
| [tests/capability-guards.test.ts](../../tests/capability-guards.test.ts) | 5–23 | All `profiles.production` keys are `false`, all `invariants` are `true`, `build.gradle` defaults `EMIGUARD_PROFILE` to `'production'`, Kotlin file is generated. |
| [tests/capability-guards.test.ts](../../tests/capability-guards.test.ts) | 25–30 | No `ACCESS_BACKGROUND_LOCATION` in manifest; no `getCurrentFix` / `reportLocation` in background worker. |
| [tests/capability-guards.test.ts](../../tests/capability-guards.test.ts) | 32–37 | Connected production web allows `ring_phone` / `locate_device` while keeping partial/full restrictions gated behind `stagingProfile`. |
| [tests/security-hardening.test.ts](../../tests/security-hardening.test.ts) | 212–213 | `emilock_private.guard_assistance_request()` is revoked from `anon` and `authenticated`. |
| [tests/manual-device-control.test.ts](../../tests/manual-device-control.test.ts) | 48–75 | `manual_control_mode` defaults to `true` and requires AAL2 owner to change. |
| [DpcQaIntegrationTest.kt](../../android-app/src/test/java/in/emiguard/portal/DpcQaIntegrationTest.kt) | 26–65 | All provider stubs assert `isAuthorizedForConsumerFinancing == false`. |
| [DeviceCompatibilityTest.kt](../../android-app/src/test/java/in/emiguard/portal/DeviceCompatibilityTest.kt) | 51–113 | `managedLabMode`, `programAuthorized`, and partner tracks never claim consumer financing authorization. |

---

## Fast Verification Commands

Run these anytime to prove production flags are still `false` and nothing drifted:

```powershell
# 1. Verify config JSON, Kotlin flags, and SQL flags are synced and production=false
node scripts/generate-restriction-flags.mjs --check

# 2. Verify all guard tests pass
node --test tests/capability-guards.test.ts tests/manual-device-control.test.ts tests/security-hardening.test.ts

# 3. Scan repo for any unexpected true/staging override
git grep -n -E "EMIGUARD_PROFILE|ENABLE_REAL_RESTRICTIONS|VITE_EMIGUARD_PROFILE|isAuthorizedForConsumerFinancing" -- ":!docs/" ":!dist-staging/" ":!*.md"
```
