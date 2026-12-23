# Build & Artifact Verification Report

**Date:** 2026-12-23 · **Branch:** `main` (baseline `ab64b90`, Family Guard excluded)

## Verified Build & Test Matrix

| Target | Command | Result | Details |
| --- | --- | --- | --- |
| TypeScript (`strict`) | `npm run typecheck` | **PASS** | `0` errors |
| Design Token Lint | `npm run lint:tokens` | **PASS** | `0` hardcoded violations across `72` files |
| Web Unit & PGlite DB | `npm test` | **PASS (75/75)** | `0` failed, `0` skipped; includes all `40` migrations + `tests/p0-hardening.test.ts` |
| Web Production Build | `npm run build` | **PASS (`2.81s`)** | Outputs `dist/index.html` & `dist/customer-web/index.html` (fail-closed without Supabase env) |
| Migration Bundle | `node scripts/staging-bundle.mjs --from=20261223000800` | **PASS** | Generates `supabase/.temp/{rollback,commit}.txt` for 7 migrations (`000800..001400`) |
| Customer Android (`android-app/`) | `scripts/build-android.ps1 debug` | **PASS** | `in.emiguard.portal` v`0.18-shivam` (`code 18`); **29/29 JUnit** across `8` suites; **0 Lint errors** (`87` warnings) |
| Admin Android (`android-admin/`) | `node scripts/build-admin-android.mjs debug` | **PASS** | `in.emiguard.admin.dev` v`0.1.0`; **3/3 JUnit** (`FinanceTest`); `lintDebug` PASS |
| Playwright Browser E2E | `npm run test:browser` | **BLOCKED (Sandbox)** | Headless `msedge.exe` Crashpad named-pipe error inside Windows sandbox |

## Verified Artifacts & Checksums

| Artifact | Path | SHA-256 |
| --- | --- | --- |
| Customer Debug APK | `dist-android/EMIGuard-debug.apk` | `0d5e2a90ec353582838df34524ae92f8dfd44cfe64ee149577461d749c290b3e` |
| Admin Debug APK | `dist-android/admin/debug/EMIGuard-Admin-debug.apk` | `c32ce72ac71b78e343058091109ac342732167138af63c2efe52ac9a6b3559d0` |
| Admin Build Report | `dist-android/admin/debug/build-report.json` | JSON metadata |

> **Note:** Debug APKs are NOT production releases. Signed release APKs and AABs require dedicated production origins, non-staging Firebase configs, and signing keystores (`OPS-01`, `SIGNING`).
> **Note:** `scripts/build-android.ps1` now enforces secret scanning, clean output dirs, exact `output-metadata.json` verification, and lowercase `sha256sum` formatting.
