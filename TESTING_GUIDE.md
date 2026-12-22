# EMIGuard Testing Guide

## 1. Automated Web & PostgreSQL Suite (43 tests)
```bash
npm test
```
Covers all **17 SQL migrations** inside isolated in-memory PGlite:
- `tests/core.test.ts` — Flat/reducing schedules, partial/full/overpayment, reversals, tenant isolation.
- `tests/access.test.ts` — AAL2 MFA enforcement, masked columns, owner/cashier/clerk RBAC.
- `tests/device-financing.test.ts` — 30/60 DPD guards, 7-day notice, dispute auto-restore, release.
- `tests/phase2-compliance.test.ts` — GRO/UPI settings, dual-IMEI, KYC metadata, IST window, SLA breach cap, immutable audit log.
- `tests/guarantors.test.ts` — Consent, masked phone, multi-device dashboard, cross-shop denial.
- `tests/new-sale.test.ts` — Phone-first ad-hoc sale, returning lookup, duplicate IMEI (`23505`), provisioning defaults, shop support info (#17), anonymous token-backed DPC sync, and `anon` denials (`42501`).
- `tests/sale-utils.test.ts` — Phone normalization, Luhn IMEI, scan parser, provisioning validation, and `jsQR` round-trip decoding across **QR Versions 1–20** (incl. full Android Enterprise JSON).

## 2. Type Check & Production Build
```bash
npm run build
```
Runs `tsc --noEmit && vite build` for both `index.html` and `customer-web/index.html` (zero demo fallback).

## 3. Browser End-to-End Tests
```bash
npm run test:browser
```
Runs `tests/auth.mjs` (simulated Supabase Auth/MFA/PostgREST) and `tests/browser.mjs` (demo 4-step New Sale wizard, ad-hoc IMEI capture, QR SVG rendering, receipts, disputes, hold queues).

## 4. Android Unit Tests & Debug APK
```powershell
cd android-app
.\gradlew.bat testDebugUnitTest assembleDebug
```
Runs `DevicePolicyEngineTest` (6 JUnit assertions covering 30/60 DPD guards, dispute holds, 72h dead-man's switch, simulated mode, premature release ACK prevention, and HMAC offline unlock).

## 5. Manual Checks Still Required Before Pilot
- Apply Migrations **#15, #16, #17** on live Supabase staging (`zemqoiraiiuchmfukirf`) and run `notify pgrst, 'reload schema';`.
- Run physical Android recovery matrix (`EMIA-021`) on an authorized spare test phone (emergency calls `112/100/108`, UPI app access, offline unlock, release confirmation).
