# 01 — Executive Summary

**Application:** EMIGuard (`main` branch, HEAD `c8f5483`, 8 staged uncommitted v0.18 validation files)  
**Audit Date:** 2026-12-23  
**Scope:** Original EMIGuard only (Family Guard strictly excluded — 0 code/script/migration references; only mentioned as excluded in `docs/v0.18-validation.md:21`).  
**Production Readiness Verdict:** **NOT PRODUCTION READY** — Multiple P0 security, privacy, data-integrity, and live-staging drift blockers must be resolved before real-money or customer-facing launch.

## 1. Verification Snapshot

| Check | Result | Evidence |
| --- | --- | --- |
| TypeScript strict check (`npx tsc --noEmit`) | **PASS (0 errors)** | Exit code `0` |
| Unit & PGlite DB tests (`npm test`) | **PASS (68/68)** | 0 failed, 0 skipped, `19.5s` |
| Web production build (`npm run build`) | **PASS** | Vite 8.4.4, `2.44s`, 2 entries (`index.html`, `customer-web/index.html`) |
| Design token lint (`npm run lint:tokens`) | **PASS (0 violations)** | 72 files scanned (4 exceptions) |
| Android JUnit tests (`testDebugUnitTest`) | **PASS (27/27)** | 7 suites, 0 failed, 0 skipped (existing XML from `2026-12-23 21:27`) |
| Android Lint (`lintDebug`) | **PASS (0 errors / 71 warnings)** | Existing XML from `2026-12-23 21:27` |
| Android Staging Debug APK | **Verified Debug v2** | `dist-android/EMIGuard-debug.apk` (`11,797,662 B`), `0.18-shivam` (versionCode `18`), SHA-256 matches `.sha256` (`72535950...03D8FF`) |
| Playwright Browser E2E (`npm run test:browser`) | **BLOCKED (Sandbox)** | `msedge.exe` Crashpad named-pipe error inside Windows sandbox; prior run logged in `docs/v0.18-validation.md` |
| Physical Android Devices (`adb devices`) | **NOT VERIFIED (0 attached)** | Camera, provisioning, lock/unlock, ring, location, reboot, release ACK unverified on hardware |
| Live Staging Probe (`zemqoiraiiuchmfukirf`) | **FAIL (Drift + Phone Auth Off)** | `Email enabled: true`, **`Phone enabled: false`**; `000800` & `001200` return **`404 / PGRST202`**; `000500`, `000600`, `000700`, `001000`, `001100` return **`401 / 42501`** |
| Secret Scan (tracked files) | **PASS (0 real secrets)** | Only publishable keys, test fixtures, and validation regexes found |

## 2. Feature Registry Totals (Calculated from [14-feature-registry.json](file:///d:/Project%20Repos/EMI/docs/audit/14-feature-registry.json))

| Status | Count |
| --- | ---: |
| IMPLEMENTED BUT NOT FULLY TESTED | 20 |
| FULLY IMPLEMENTED AND VERIFIED | 14 |
| PARTIALLY IMPLEMENTED | 14 |
| BROKEN | 9 |
| MISSING | 9 |
| BLOCKED BY EXTERNAL REQUIREMENTS | 3 |
| BACKEND ONLY | 2 |
| DEPRECATED | 2 |
| UNSUPPORTED | 2 |
| DUPLICATED | 1 |
| **Total Discovered Features** | **76** |

**By Priority:** `P0`: **12** · `P1`: **16** · `P2`: **27** · `P3`: **19** · `P4`: **2** (Total: **76**).

## 3. Core Strengths

1. **Strong financial ledger core:** Integer paise (`bigint`) across PostgreSQL tables and `parseHundredths()` on web, FIFO partial payment allocation, immutable SHA-256 `financial_documents` and `compliance_audit_logs` triggers (`prevent_mutation()`), append-only reversal entries, and zero `complete_new_sale` overload ambiguity (42725 guarded).
2. **Solid auth & tenant foundation:** Mandatory TOTP MFA (`aal2`) on staff sessions, strict `shop_id` composite foreign keys, disjoint `branch_staff` vs `members` scopes, masked `*_tail` PII columns (phone, serial, IMEI1, IMEI2), zero `search_path`-missing `SECURITY DEFINER` functions, and zero real secrets in source control.
3. **Clean QR kind separation:** Registration, draft reference, 24h statement link, 15-min single-use agreement QR, in-app activation QR, and Android Enterprise provisioning JSON are strictly separated and validated (`sale-utils.ts:138`, jsQR v1–v18 round-trip tested).
4. **Offline-safe restoration & zero coercive bypasses:** Daily-rotating HMAC-SHA256 offline unlock, 72-hour dead-man's switch, emergency dialer access (`112`/`100`/`108`), and explicit separation of return closure from confirmed device release (in staged v0.18 code).

## 4. Critical P0 Blockers Preventing Production Launch

1. **Voiding an enrolled agreement permanently orphans the device** (`20261223001200_void_inventory_and_data_management.sql:161-194` vs `20261223000900_ring_and_device_control.sql:260-261`): `void_wrong_sale` keeps the token alive so the handset can ACK `RELEASE_DEVICE`, but `device_ack_command` rejects any agreement where `voided_at IS NOT NULL`. Also frees `devices.sold = false` prematurely while release is still pending.
2. **Regression silently re-enabled restriction ACKs** (`20261223000900_ring_and_device_control.sql`): Overwrote `device_ack_command` and removed migration `#24`'s hard block against `PARTIAL_RESTRICT`/`FULL_RESTRICT` ACKs before commercial provider onboarding.
3. **Customer-accessible Android policy bypass** (`CustomerActivity.kt:854-910`): `DeviceDiagnostics()` renders **Partial lock / Full lock / Unlock** buttons with hardcoded `simulatedOnly = false`, bypassing `ENABLE_REAL_RESTRICTIONS`, `DevicePolicyEngine`, 30/60 DPD, hold, and zero-balance checks whenever `isDeviceOwner == true`.
4. **Silent production fallback to demo mode** (`admin-web/main.tsx:2803-2807`, `vite.config.ts:4-17`): Missing or malformed Supabase env vars cause a production build to silently boot PGlite `Metro Mobiles` fake data.
5. **Live location privacy, consent & KFS contradiction** (`AndroidManifest.xml:9-10`, `DeviceSyncJobService.kt:138-150`, `20261223001000_live_location.sql`): `LOCATE_DEVICE` runs with zero customer consent flag, disclosure modal, device notification, retention limit, or DPD/hold gate — directly contradicting `issue_document()` KFS text (`20261222080000:255`), `README.md`, `SECURITY.md`, and Hindi/Gujarati `strings.xml`.
6. **5 `SECURITY DEFINER` RPCs missing AAL2 MFA check:** `device_control_overview`, `device_sla_report`, `export_compliance_audit`, `guarantor_overview`, and `data_management_summary`.
7. **Live staging migration drift & disabled Phone OTP:** `20261223000800_security_incidents.sql` and `20261223001200_void_inventory_and_data_management.sql` return `404 / PGRST202` on staging while `000500`/`000600`/`000700`/`001000`/`001100` are live (`401 / 42501`). Phone OTP auth is `enabled: false` on staging.
8. **Unprotected CSV exports & missing backup/legal/hardware gates:** Ledger export (`main.tsx:1430`) and audit CSV export (`device-financing.tsx:582`) omit `csvCell()` formula neutralization; no automated backup restore drill (`OPS-02`), no physical Android hardware QA, no production Supabase/domain/Firebase isolation (`OPS-01`), no Google Device Lock Controller onboarding (`DEV-02`), and no Indian legal/RBI-2026/DPDP signoff (`GOV-01`).

## 5. Evidence-Based Module Scoring (0–100)

Weights: Functional Completeness (30) · Reliability (20) · Security & Privacy (20) · Test Coverage (15) · UX (10) · Maintainability (5).

| Module | Score | Func (30) | Rel (20) | Sec (20) | Test (15) | UX (10) | Maint (5) | Evidence Summary |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Business Dashboard | **74** | 24 | 15 | 16 | 8 | 7 | 4 | Live DB KPIs; minor active/completed filter nuance (`portfolio-pulse.tsx:41`) |
| Customer Management | **69** | 21 | 13 | 14 | 10 | 7 | 4 | Lookup/archive strong; KYC RPC error swallowed, `guarantor_overview` lacks AAL2, no standalone edit |
| Agreement Management | **60** | 19 | 10 | 14 | 9 | 5 | 3 | Wizard solid; void/ACK conflict P0, cancel/archive unwired, no draft/edit/renew |
| Financial Management | **79** | 24 | 16 | 17 | 11 | 7 | 4 | Exact `bigint` paise & FIFO; `check_entry` misses `return_closed_at`, late fee not posted |
| Payment Collection | **75** | 22 | 16 | 17 | 10 | 7 | 3 | Cash/UPI/bank & owner QR verified; Razorpay blocked/unwired, no collection assignment |
| Inventory Management | **67** | 21 | 12 | 15 | 9 | 6 | 4 | Dual-IMEI verified; optional inventory toggle localStorage-only (broken) |
| Device Enrollment | **66** | 21 | 11 | 14 | 11 | 6 | 3 | QR separation verified; Android 401 bug, missing `enc_agreement_id_v1`, manual `verified` option |
| Device Management | **44** | 15 | 8 | 6 | 7 | 5 | 3 | `DeviceDiagnostics` lock bypass P0, silent GPS contradiction P0, `#36` ACK regression P0 |
| Device Release | **66** | 22 | 11 | 16 | 8 | 6 | 3 | Separation fixed in v0.18; unwired refresh button, fake demo advance, no physical ACK |
| Data Management | **38** | 10 | 8 | 10 | 3 | 5 | 2 | `#39` missing on staging, RPC unwired, missing AAL2, no retention/restore drill |
| Collections | **68** | 21 | 14 | 16 | 8 | 6 | 3 | Holds & queues work; no agent assignment, PTP, sort, or export |
| Reports & Documents | **64** | 19 | 14 | 13 | 8 | 7 | 3 | SHA-256 immutable PDFs; CSV injection gap, `export_compliance_audit` lacks AAL2, no Unicode PDF |
| Staff & Branches | **79** | 25 | 16 | 17 | 9 | 8 | 4 | Strong AAL2 shop RBAC & scoped branch RPC; missing cross-branch isolation test |
| Security Incidents | **34** | 14 | 4 | 9 | 2 | 4 | 1 | Clean UI; both staging RPCs return `404 / PGRST202`, skips `compliance_audit_logs` |
| Notifications & Push | **61** | 16 | 13 | 15 | 7 | 6 | 4 | Opaque FCM wake secure; no templates/prefs, staging Firebase unblocked in release |
| System Admin & Build | **55** | 16 | 11 | 11 | 9 | 5 | 3 | `tsc`/build/tests pass; prod demo fallback P0, `public/assets/aistudio/` leaked, no R8 |
| **Assessed Mean (16 modules)** | **62.4** | — | — | — | — | — | — | Excludes physical-hardware & legal-gated capabilities (**Not Verified**) |
