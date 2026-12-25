# EMIGuard Issue Resolution Log

Tracks Phases 1–4 across merged `main` baseline (`eaf5d46`) and active Phase 4 branch `dev/phase-4-enrollment-validation` (not yet merged to `main`).

## Phase 4 Progress (`dev/phase-4-enrollment-validation`)
- **Migration #19 (`20261222150000_phase4_qr_enrollment_validation.sql`):** Single-use, expiring, SHA-256 hashed, tenant-bound QR enrollment sessions (`qr_kind` enum distinguishing 4 QR tracks), non-PII device metadata (`android_version`, `firmware_version`, `selected_provider`), and paginated `list_registered_devices_overview` RPC separating `requested_state` from heartbeat-backed `verified_device_state`. Verified by `tests/phase4-enrollment.test.ts` (**49/49 `npm test` pass**).
- **Future Google DLC Partner Contracts (`FinancingProvider.kt`):** Added `OfficialDlcPartner` (`UNASSIGNED`, `GLOBETEK`, `TRUSTONIC`) to `OfficialDeviceLockManagerProvider`; unauthorized by default (`DeviceCompatibilityTest` **5/5 pass**).
- **Admin Device Management & QR Copy (`admin-web/src/modules/devices/pages/compatibility.tsx`, `admin-web/src/shared/lib/hosted.ts`, `admin-web/main.tsx`):** Added Registered Devices overview panel (search, pagination, requested vs. verified state) and clarified all 4 QR tracks including Globetek / Trustonic pending authorization.
- **Dedicated Staging APK Workflow (`.github/workflows/staging-apk.yml`):** Manual `workflow_dispatch` build with privileged-secret scan, `EMIGUARD_ENABLE_REAL_RESTRICTIONS="false"`, uploading `EMIGuard-Staging-debug-apk` & `staging-android-reports`.
- **Deliverable Reports & Tracker CSV:** Created `PHASE_4_IMPLEMENTATION_REPORT.md`, `QR_ENROLLMENT_VALIDATION_REPORT.md`, `STAGING_MIGRATION_REPORT.md`, `ANDROID_BUILD_REPORT.md`, `DEVICE_COMPATIBILITY_MATRIX.md`, `PHYSICAL_DEVICE_QA_GUIDE.md`, and `NOTION_UPDATE.csv`.

## Phase 3 Issues (Merged to `main` at `eaf5d46`)
- **EMIA-026 (P0 — Ready for Retest):** Android CI `./gradlew: Permission denied` (exit 126). Fixed Git mode `100644 → 100755`, added `.gitattributes` LF rule, and `chmod +x` in `.github/workflows/ci.yml`.
- **EMIA-027 (P1 — Ready for Retest):** Automatic downloadable APK artifact (`EMIGuard-Customer-debug.apk`) + unit test & lint reports + `workflow_dispatch`.
- **EMIA-028 (P1 — Ready for Retest):** Universal 14-OEM `DeviceCompatibilityEngine.kt` & separated `FinancingProvider.kt` architecture (extended with Globetek / Trustonic enum in Phase 4).
- **EMIA-029 (P1 — Ready for Retest):** Migration #18 `public.device_compatibility_registry` enforcing `fully_compatible` evidence rule + pagination + RBAC.
- **EMIA-030 (P1 — Ready for Retest):** Admin Compatibility Dashboard (`admin-web/src/modules/devices/pages/compatibility.tsx`, extended in Phase 4 with Registered Devices overview).
- **EMIA-031 (P1 — Open / Pending hardware):** Expanded 14-manufacturer physical QA matrix & `PHYSICAL_DEVICE_QA_GUIDE.md`.

## Summary of All 31 `EMIA-*` Issues
- **Ready for Retest (23):** `EMIA-001–005, 008, 009, 012–020, 022, 024, 026–030`.
- **Open (6):** `EMIA-006`, `EMIA-007`, `EMIA-011`, `EMIA-021`, `EMIA-023`, `EMIA-031` (awaiting manual live staging Migration #19 apply / authorized spare hardware).
- **Externally Blocked (2):** `EMIA-010` (official Google/OEM DLC partner onboarding via Globetek / Trustonic), `EMIA-025` (independent legal & RBI-2026 compliance signoff).
