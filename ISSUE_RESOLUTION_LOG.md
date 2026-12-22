# EMIGuard Issue Resolution Log

Tracks Phases 1–3 across `main` (`014f84f`) and `dev/phase-3-android-compatibility`.

## Phase 3 New Issues (`EMIA-026`–`EMIA-031`)
- **EMIA-026 (P0 — Ready for Retest):** Android CI `./gradlew: Permission denied` (exit 126). Fixed Git mode `100644 → 100755`, added `.gitattributes` LF enforcement, and added `chmod +x android-app/gradlew` in `.github/workflows/ci.yml`.
- **EMIA-027 (P1 — Ready for Retest):** Automatic downloadable APK artifact (`EMIGuard-Customer-debug.apk`) + unit test & lint report uploads + `workflow_dispatch` added to `.github/workflows/ci.yml`.
- **EMIA-028 (P1 — Ready for Retest):** Universal 14-OEM `DeviceCompatibilityEngine.kt` & separated `FinancingProvider.kt` architecture (zero silent substitution; 4 new JUnit tests passing).
- **EMIA-029 (P1 — Ready for Retest):** Migration #18 `public.device_compatibility_registry` enforcing `fully_compatible` evidence rule + pagination + RBAC (`tests/compatibility.test.ts`).
- **EMIA-030 (P1 — Ready for Retest):** Admin Compatibility Dashboard (`admin-web/compatibility.tsx`) with manufacturer/status filters, search, pagination, and evidence logging form.
- **EMIA-031 (P1 — Open / Pending hardware):** Expanded `ANDROID_DEVICE_QA_MATRIX.md` covering all 14 target manufacturers (Samsung, Pixel, Motorola, OnePlus, Oppo, Realme, Vivo, iQOO, Nothing, Xiaomi, Redmi, POCO, Infinix, Tecno).

## Prior Issues Summary
- **18 issues Ready for Retest (`EMIA-001–005, 008, 009, 012–020, 022, 024`)** — verified locally via 48/48 `npm test`, `npm run build`, `test:browser`, and 11/11 Android JUnit tests.
- **Open (live staging / physical hardware):** `EMIA-006`, `EMIA-007`, `EMIA-011`, `EMIA-021`, `EMIA-023`.
- **Externally Blocked:** `EMIA-010`, `EMIA-025`.
