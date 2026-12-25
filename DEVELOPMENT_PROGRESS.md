# EMIGuard Development Progress

- **Baseline (`daae6f3`):** 4-step New Sale wizard, ad-hoc devices, returning customer lookup, QR SVG encoder (v1–v10).
- **Phase 1 Stabilization (`be44b06`, merged to `main`):** Persisted QR enrollment + shop provisioning defaults + token-auth DPC sync (#16), shop support info (#17), DPC safety hardening (`applyPlanVerified`, deferred release ACK, `ENABLE_REAL_RESTRICTIONS=false`), live `customer-web`, CI workflow.
- **Phase 2 Final Stabilization (`014f84f`, merged to `main`):** Android Keystore AES-256-GCM credential storage (`SecureDpcStore.kt`), URL hash-fragment borrower link + scrubbing, clean blank-DB §11 acceptance test (`tests/acceptance.test.ts`), CI `lintDebug` + `main` trigger.
- **Phase 3 Android Compatibility (`dev/phase-3-android-compatibility`):**
  - Fixed `./gradlew: Permission denied` (exit 126): committed mode `100755`, added `.gitattributes` LF rule, defensive `chmod +x`, `workflow_dispatch`, and artifact uploads for `EMIGuard-Customer-debug.apk`, JUnit reports, and lint reports.
  - Added `DeviceCompatibilityEngine.kt` (14 target OEMs, Android 14–16+ API detection, honest limitations).
  - Added `FinancingProvider.kt` (5 cleanly separated provider contracts preventing silent substitution).
  - Added Migration #18 (`device_compatibility_registry`) + `admin-web/src/modules/devices/pages/compatibility.tsx` dashboard + `tests/compatibility.test.ts` + `DeviceCompatibilityTest.kt`.
  - Expanded `ANDROID_DEVICE_QA_MATRIX.md` to all 14 manufacturers.
