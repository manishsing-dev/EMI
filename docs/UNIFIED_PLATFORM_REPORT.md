# EMIGuard Unified Platform Modernization Report

## 1. Core Architectural Shift

EMIGuard now operates around two streamlined, cohesive experiences backed by a shared JSON → Web/Android design-token source:

1. **Retailer Web Administration Portal (Sale-Centric)** — Unified primary navigation with a centralized **Sale Workspace** containing 6 contextual tabs (`Overview`, `Payments`, `EMI Schedule`, `Device & Enrollment`, `Customer & Documents`, `Activity & Incidents`).
2. **Android Customer Application (Device-Enrollment-Centric)** — Formal 5-state startup machine (`FIRST_INSTALL`, `ENROLLED`, `OFFLINE`, `REVOKED_OR_EXPIRED`, `COMPLETED`) with hardware-backed `AndroidKeyStore` ECDSA P-256 device identity and encrypted AES-256-GCM credential + offline snapshot storage.

## 2. Shared Cross-Platform Design Tokens

- **Canonical source:** `design-system/tokens/{primitives,semantic,spacing,typography,motion,components}.json`
- **Generator:** `scripts/generate-design-tokens.mjs` (`npm run tokens:generate`)
- **Generated targets:**
  - `design-system/generated/web/tokens.css`
  - `design-system/generated/android/EmiGeneratedTokens.kt`
- **Token enforcement lint:** `scripts/check-design-tokens.mjs` (`npm run lint:tokens`) — **0 hardcoded color violations** across 69 scanned files (4 documented exceptions).

## 3. Web Navigation & Unified Sale Workspace

- **Streamlined Primary Navigation:** `Overview`, `Sales` (heading **Sales & EMI**), `Customers`, `Inventory`, `Collections`, `Reports`, `Staff & Branches` (owner shortcut), `Settings`, plus collapsible `More tools` preserving every existing route (`Disputes`, `Device financing`, `Guarantors`, `Compatibility`, `Learning Center`, `Push diagnostics`, `Payments`, `Design system`).
- **Upgraded Sales DataGrid:** Added `Sale ID` (click-to-open workspace), `Customer`, `Mobile` (masked), `Device`, `Sale amount`, `Down payment`, `Financed`, `Total paid`, `Outstanding`, `Next EMI`, `Payment status` (`StatusBadge`), `Enrollment` (`StatusBadge` + filter), and contextual `Actions` (`Collect`, `Manage device`).
- **Unified Sale Workspace Tabs (with direct deep link `?sale=<id>&tab=<tab>` or `/sales/:saleId` + `Copy sale link`):**
  1. `Overview` — Hero balance card, progress bar, terms grid, masked IMEIs, 3-step Enrollment progress strip, Device access quick bar (`Device controls`, `Release device…`), schedule preview, and quick actions toolbar.
  2. `Payments` — Token-based **`DataGrid`** for all sale payments & reversals (`Reference`, `Date`, `Amount`, `Type`, `View receipt`, `Reverse`).
  3. `EMI Schedule` — Full installment breakdown with partial/overdue states and inline `Collect next installment` action.
  4. `Device & Enrollment` — Embedded `DeviceFinancing` control centre, QR/activation token tools, enrollment status updater, and borrower link manager.
  5. `Customer & Documents` — Masked customer summary, private KYC document manager (owner), issued `FinancialCopy` KFS/agreement PDF/JSON, and guarantor link.
  6. `Activity & Incidents` — Chronological **Activity timeline** built strictly from real persisted events (`buildSaleTimeline`), `SaleSecurityIncidents` (lost/stolen/recovered), and owner `Void / delete wrong sale` guard.

## 4. Android Customer App Redesign & Auto-Enrollment

- **New `DeviceIdentity.kt`:** Generates/retains a non-exportable ECDSA P-256 key pair in `AndroidKeyStore` (`emiguard_device_binding_key_v1`) without using IMEI/serial/Android ID as credentials.
- **New `EnrollmentState.kt`:**
  - Formal `AppStartupState` enum (`FIRST_INSTALL`, `ENROLLED`, `OFFLINE`, `REVOKED_OR_EXPIRED`, `COMPLETED`).
  - `EnrollmentParser` supporting JSON provisioning extras, delimited `<uuid>:<token>` / `<uuid>|<token>` codes, and separate manual fields (pure Kotlin JSON extraction verified on JVM unit tests).
  - `normalizeBorrowerStatus()` mapping `borrower_status_by_token` into the existing `EmiCustomerApp` dashboard model.
- **Extended `SecureDpcStore.kt`:** Encrypted `saveEnrolledAgreement`/`readEnrolledAgreement` (Keystore AES-256-GCM) and encrypted offline snapshot cache (`saveCachedSnapshot`/`readCachedSnapshot`).
- **Upgraded `CustomerActivity.kt`:**
  - State A (`FIRST_INSTALL`): Device-enrollment-first Welcome screen with 3-step explainer and activation code/QR payload entry (existing Mobile OTP / Email sign-in tucked into a collapsible recovery option).
  - State B (`ENROLLED`): Auto-restores enrollment and opens dashboard with zero login screen.
  - State C (`OFFLINE`): Displays encrypted cached agreement with explicit offline banner, last sync timestamp, and Retry button.
  - State D (`REVOKED_OR_EXPIRED`): Clear recovery / re-enrollment screen.
  - State E (`COMPLETED`): Celebratory completion card with total paid and release confirmation status.

## 5. Verification Results

| Suite | Result |
| --- | --- |
| `npm run tokens:generate` | **PASS** — generated web CSS & Android Kotlin token files |
| `npm run lint:tokens` | **PASS** — 69 files scanned, **0 violations** |
| `npm run build` (`tsc --noEmit && vite build`) | **PASS** (969 ms) |
| `npm run build:demo` | **PASS** |
| `node --test tests/sale-timeline.test.ts` | **PASS** — 2/2 |
| `.\android-app\gradlew.bat -p android-app testDebugUnitTest assembleDebug --offline` | **PASS** — **27/27 Android JVM unit tests + full debug APK (`BUILD SUCCESSFUL in 49s`)** |
| `node tests/design-system.mjs` (Playwright) | **PASS** — 14/14 viewports (`320px–2560px`), Unified Sale Workspace tabs, Design System Preview, 0 console/page errors |
| `node tests/retail-layout.mjs` (Playwright) | **PASS** |
| `node tests/browser.mjs` (Playwright E2E) | **PASS** |
| `npm test` (existing DB/unit suite) | 50/56 pass (6 pre-existing baseline assertions: `Expected 34 SQL migrations, actual 35` in untouched DB suites) |

## 6. Remaining Limitations & Honest Disclosures

- **QR camera scanning on Android activation screen:** Welcome screen supports pasting/entering activation codes & scanned JSON payloads directly without adding a new camera dependency or runtime permission; physical camera scanning integration requires explicit dependency approval and device testing.
- **Physical device management / DPC lock:** Commercial financing restrictions remain intentionally disabled and simulated pending authorized Android Enterprise / DLC partner onboarding.
- **Pre-existing DB migration test count:** 6 unrelated SQL migration tests assert `34` migrations while the repo contains `35` migration files (left untouched per test-preservation policy).
