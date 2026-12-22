# EMIGuard Android Build & CI Report

**Branch:** `dev/phase-4-enrollment-validation` (on top of merged `main` baseline `eaf5d46`)  
**Commercial Restriction Flag:** `BuildConfig.ENABLE_REAL_RESTRICTIONS = false`  
**Gradle Wrapper Fix (`EMIA-026`):** Already merged in `eaf5d46` — `android-app/gradlew` Git mode `100755`, LF line endings in `.gitattributes`, defensive `chmod +x` in CI.

---

## 1. Local Phase 4 Build Results

Command executed on Windows:
```powershell
Set-Location "d:\Project Repos\EMI\android-app"
.\gradlew.bat testDebugUnitTest assembleDebug lintDebug
```

| Check | Result | Details |
| --- | --- | --- |
| Compilation (`compileDebugKotlin`) | **PASS** | `BUILD SUCCESSFUL in 1m 15s` (exit code 0) |
| Unit tests (`testDebugUnitTest`) | **PASS (12/12)** | 0 failures, 0 errors, 0 skipped |
| Debug APK (`assembleDebug`) | **PASS** | `android-app/build/outputs/apk/debug/EMIGuard-debug.apk` (**10,056,229 bytes / ~9.6 MB**, built `2026-12-22 12:11:26 IST`) |
| Android Lint (`lintDebug`) | **PASS (0 errors)** | 0 Fatal, 0 Error, **25 Warnings** (`UseKtx` ×19, `UnusedResources` ×2, `QueryPermissionsNeeded` ×2, `DataExtractionRules` ×1, `AndroidGradlePluginVersion` ×1) |

### JUnit Test Breakdown (`android-app/build/test-results/testDebugUnitTest/`)

**`DeviceCompatibilityTest` (5/5 passed — `0.089s`):**
1. `neverClaimsVerifiedOrConsumerAuthorizedWithoutExplicitProgram` — PASS
2. `belowApi26IsMarkedUnsupported` — PASS
3. `globetekAndTrustonicPartnerContractsStayUnauthorizedByDefault` — PASS *(new in Phase 4)*
4. `classifiesAll14TargetManufacturers` — PASS
5. `officialProviderRejectsUnauthorizedOrPreAndroid14Devices` — PASS

**`DevicePolicyEngineTest` (7/7 passed — `0.612s`):**
1. `simulatedModeNeverActivatesDeviceLockEvenAt90Dpd` — PASS
2. `disputeHoldAnd72HourDeadManSwitchUnlockDevice` — PASS
3. `secureDpcStoreEncryptsMigratesLegacyTokenAndHandlesTamperSafely` — PASS
4. `blocksPartialBefore30DpdAndFullBefore60Dpd` — PASS
5. `emergencyUnlockCodeUsesPerLoanHmacAndRejectsWrongValues` — PASS
6. `zeroBalanceOrReleasedTriggersPermanentOwnerClear` — PASS
7. `backgroundCommandEvaluatorEnforcesSafetyAndRejectsUnknownCommands` — PASS

### Report Locations (Local)
- APK: `android-app/build/outputs/apk/debug/EMIGuard-debug.apk`
- HTML Lint Report: `android-app/build/reports/lint-results-debug.html`
- XML Lint Report: `android-app/build/reports/lint-results-debug.xml`
- JUnit XMLs: `android-app/build/test-results/testDebugUnitTest/`

---

## 2. GitHub Actions Workflows & Artifact Names

| Workflow File | Trigger | Key Safeguards | Uploaded Artifacts |
| --- | --- | --- | --- |
| `.github/workflows/ci.yml` | `push` (`main`), `pull_request`, `workflow_dispatch` | Full web/DB/browser/Android validation; `EMIGUARD_ENABLE_REAL_RESTRICTIONS=false` | `EMIGuard-Customer-debug.apk`, unit test & lint reports |
| `.github/workflows/staging-apk.yml` *(new in Phase 4)* | `workflow_dispatch` (optional `build_label`) | Scans for leaked `sb_secret_`, `service_role` JWTs, or Telegram bot tokens before building; reads only `vars.VITE_SUPABASE_URL` / `vars.VITE_SUPABASE_PUBLISHABLE_KEY`; forces `EMIGUARD_ENABLE_REAL_RESTRICTIONS: "false"` | **`EMIGuard-Staging-debug-apk`** (`EMIGuard-Staging-debug.apk`, 30 days) & **`staging-android-reports`** (unit tests + lint HTML/XML, 30 days) |

---

## 3. Android Permission Audit
`android-app/src/main/AndroidManifest.xml` declares only `INTERNET`, `ACCESS_NETWORK_STATE`, `RECEIVE_BOOT_COMPLETED`, and `POST_NOTIFICATIONS`. Zero contacts, SMS, call logs, photos/media, storage, or background/fine/coarse GPS permissions are present.
