# 11 — Test Coverage and Release Readiness

## 1. Test Execution Results (Audit Run `2026-12-23`)

| Suite | Command / Artifact | Result | Notes |
| --- | --- | --- | --- |
| TypeScript strict | `npx tsc --noEmit` | **PASS (0 errors)** | TS 7.1.2, `strict: true` |
| Web Unit + PGlite DB | `npm test` | **PASS (68/68)** | 0 failed, 0 skipped, `19.5s`; applies all 39 migrations in `acceptance.test.ts` |
| Web Production Build | `npm run build` | **PASS (`2.44s`)** | Vite 8.4.4; outputs `dist/index.html` & `dist/customer-web/index.html` |
| Design Token Lint | `npm run lint:tokens` | **PASS (0 violations)** | 72 files scanned |
| Android JUnit (JVM) | `android-app/build/test-results/testDebugUnitTest/*.xml` | **PASS (27/27)** | 7 suites, 0 failed, 0 skipped (generated `2026-12-23 21:27`) |
| Android Lint | `android-app/build/reports/lint-results-debug.xml` | **PASS (0 errors / 71 warnings)** | 37 `UnusedResources`, 23 `UseKtx`, 2 `ObsoleteSdkInt`, 2 `InlinedApi`, 2 `QueryPermissionsNeeded`, 5 misc |
| Android Debug APK | `dist-android/EMIGuard-debug.apk` | **Verified v2 Debug** | `11,797,662 B`, `0.18-shivam` (`versionCode 18`), SHA-256 matches `.sha256` |
| Playwright Browser E2E | `npm run test:browser` | **BLOCKED (Sandbox)** | `msedge.exe` Crashpad named-pipe error inside Windows sandbox; prior local pass recorded in `docs/v0.18-validation.md` |
| Live Staging Probe | `check-hosted-readiness.mjs` + RPC probe | **FAIL** | `Phone enabled: false`; `000800` & `001200` return `404 / PGRST202` |
| Physical Android QA | `adb devices` | **NOT VERIFIED** | **0** physical devices attached |

## 2. Critical Test Coverage Gaps

1. **Migration `#39` (`void_inventory_and_data_management.sql`) DB tests:** `tests/void-inventory-data.test.ts` only tests two pure JS helpers — it does **NOT** test `void_wrong_sale` + `device_ack_command` together, `cancel_agreement`, `archive_agreement`, `set_inventory_integration`, or `data_management_summary` in PGlite (which is why the P0 void/ACK deadlock slipped through!).
2. **Cross-branch isolation (same shop):** Tests cover cross-shop isolation well, but **zero** tests verify Branch A staff cannot read/write Branch B records within the same shop.
3. **Financial edge cases:** No systematic test matrix for odd-tenure rounding residuals (3/7/11/18/24 months), leap-year month-end due dates, late-fee caps, return refunds vs `net_paid`, or post-return payment rejection.
4. **End-to-end release certificate test:** Missing full PGlite integration test requiring confirmed device ACK + revoked token + preserved borrower read access before certificate issuance.
5. **Concurrency / multi-connection DB tests:** PGlite is single-connection; double payment posting, concurrent shift closes, and racing QR redemptions are untested.
6. **Edge Functions:** `push-dispatch` and `razorpay-sandbox` have **0** dedicated function unit tests.
7. **Android unit & instrumented tests:** Zero tests for `PortalRepository` HTTP 401 behavior, `DeviceSyncJobService`, `DeviceControlManager`, `DeviceLocationHelper`, `DeviceRingManager`, `EmiguardDeviceAdminReceiver`, `CustomerViewModel`, or Compose UI/accessibility.
8. **PWA / Service Worker:** Zero tests verifying `public/sw.js` caching, updates, and `/customer-web/` offline fallback.

## 3. Build & Release Script Risks

1. **Stale APK selection risk:** `scripts/build-android.ps1:29,51-52` and `scripts/build-android.sh:42,54-55` pick the first `*.apk` without cleaning outputs or filtering by flavor/version/timestamp. (`.ps1` does abort if `$LASTEXITCODE -ne 0` — good!)
2. **Script parity gap:** `build-android.ps1` omits secret scan, Base64URL QR checksum, and `apksigner verify` (all important for release). `.sh` secret scan skips `scripts/`, `supabase/`, `public/`, `tests/`.
3. **Broken helper:** `scripts/staging-bundle.mjs:4` throws `if (names.length !== 34)` (repo now has **39** migrations).
4. **No CI lint/format gates:** `.github/workflows/ci.yml` does not run `npm run lint:tokens`, Prettier check, or `package.json` `typecheck`/`format:check` scripts.
5. **No production AAB/APK yet:** `release` variant lacks R8/ProGuard, staging Firebase guard, production origin, signing keystore/passwords, and rollback drill.
6. **Git workspace cleanliness:** 8 staged uncommitted v0.18 files on `main`, 51 untracked root `.log` files (~187 KB), and 4 tracked unreferenced screenshots in `public/assets/aistudio/` (~1.95 MB copied into `dist/`).

## 4. Production Readiness Verdict: **NO-GO**

### Mandatory Go-Live Exit Criteria
1. Fix all **12 P0 items** across DB, Android, Web, Privacy, and Build (see [12-prioritized-implementation-roadmap.md](file:///d:/Project%20Repos/EMI/docs/audit/12-prioritized-implementation-roadmap.md)).
2. Apply reviewed corrective migrations to staging with a verified backup + restore drill (`OPS-02`), confirming `000800`, `001200`, and `001300` return authenticated success (zero `404 / PGRST202`).
3. Provision separate production infrastructure (`OPS-01`: domain, Supabase prod project, SMTP, SMS OTP if used, non-staging Firebase project).
4. Run `PHYSICAL_DEVICE_QA_GUIDE.md` on actual authorized Android devices across key OEMs (camera QR, manual code, DPC provisioning, heartbeat, ring/stop, consented location if kept, reboot persistence, release ACK + uninstall, recovery).
5. Obtain Google Device Lock Controller onboarding (`DEV-02`) before enabling `ENABLE_REAL_RESTRICTIONS=true`, and written Indian legal/RBI-2026/DPDP signoff (`GOV-01`).
