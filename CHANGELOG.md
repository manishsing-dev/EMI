# EMIGuard Changelog

## `dev/master-continuation-p0` (2026-12-22)
- **`EMIA-032` / `EMIA-034`:** Strictly separated QR payload formats (`parseQrPayloadKind`, `buildCustomerLinkUrl`), stopped pre-save `"qr_generated"` claims (defaults honestly to `"pending_scan"`), updated Step 3 & Agreement details copy, and wired `issue_qr_session` (24h single-use session) in `admin-web/main.tsx`.
- **`EMIA-001` / `005` / `008` / `009` / `SEC-03`:** Added `SessionCoordinator.kt` (pure Kotlin `Mutex` single-flight refresh + encrypted session storage via `SecureDpcStore`), auto session restore in `CustomerActivity.kt`, and `PortalSessionLifecycleTest.kt`.
- **Tests & Docs:** Updated `tests/sale-utils.test.ts` (**50/50** `npm test`), `tests/auth.mjs` (asserts honest `"Pending Scan"`), and added master continuation validation reports.

## `main` (`7646e0a`, 2026-12-22)
- Merged `dev/android-premium-ui-modernization` (`7846010`): Design system, 16 `Emi*` components, 5-tab adaptive UI, `en`/`hi`/`gu` strings, `EmiFormatTest`, 5 Android docs.
- Merged `dev/interactive-learning-center` (`6a504bd`): 14-module Learning Center, 20-step simulator, EMI calculator, guided tours, standalone offline HTML guide, 7-viewport Playwright tests.
- Merged `dev/phase-4-enrollment-validation` (`29b4540`): Migration #19 QR sessions & requested vs. verified overview, Globetek/Trustonic contract, `staging-apk.yml`, Phase 4 reports.
- Earlier merges: Phase 3 (`eaf5d46`), Phase 2 (`014f84f`), Phase 1 stabilization (`be44b06`), QR persistence (`c86163f`), New Sale wizard (`daae6f3`).
