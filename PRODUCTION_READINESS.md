# EMIGuard Production Readiness Report

**Main branch baseline:** `be44b06` (merged `dev/master-stabilization` into `main` and pushed).  
**Phase 2 branch:** `dev/final-stabilization-phase-2` (not merged to `main` pending review).  
**Device restriction gate:** `BuildConfig.ENABLE_REAL_RESTRICTIONS = false` (simulated mode by default).

## Verification Status
- **Automated Web & PostgreSQL tests:** **47/47 passed** across all **17 SQL migrations** (including clean blank-DB §11 acceptance test and zero `42725` overload check).
- **Web production build:** `tsc --noEmit && vite build` **PASS** (`index.html` + `customer-web/index.html`, zero demo fallbacks).
- **Browser E2E tests:** `tests/auth.mjs` & `tests/browser.mjs` **PASS**.
- **Android unit tests, APK & lint:** `DevicePolicyEngineTest` (incl. `SecureDpcStore` Keystore migration/tamper/wipe), `assembleDebug`, and `lintDebug` (see final session output).

## Release Readiness Distinction
| Category | Status | Notes |
| --- | --- | --- |
| **Core EMI ledger, ad-hoc New Sale, Guarantors, KYC, PDFs** | Implemented & Independently Tested (local PGlite + Playwright) | Ready for staging QA after Migrations #15–#17 apply. |
| **Android Keystore token storage (`EMIA-009`)** | Implemented & JVM Unit Tested | Hardware Keystore cipher wired in `SecureDpcStore.kt`; physical migration test pending. |
| **Live borrower portal & URL token scrubbing** | Implemented & Built | Reads `#loan=...&token=...` fragment and strips URL immediately via `history.replaceState`. |
| **Real device restrictions (`EMIA-010`)** | **Simulated / Externally Blocked** | Disabled by default (`ENABLE_REAL_RESTRICTIONS = false`). Requires official Android/Google/OEM financing authorization. |
| **Physical OEM device matrix (`EMIA-006`, `EMIA-021`)** | **Pending Hardware** | Test plan ready in `ANDROID_DEVICE_QA_MATRIX.md`. |
| **Live Supabase staging (`EMIA-011`, `EMIA-023`)** | **Pending Manual Apply** | Run Migrations #15 → #16 → #17 + `notify pgrst, 'reload schema';`. |
| **RBI-2026 legal & pilot signoff (`EMIA-025`)** | **Externally Blocked** | Independent legal review and documented approvals required before pilot. |
