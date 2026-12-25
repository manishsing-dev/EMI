# EMIGuard — Production Branch Report

- **Branch:** `production` (branched from `main` at `a014252`, verified against `origin/main`)
- **Configured remote (`origin`):** `https://github.com/manishsing-dev/EMI.git` (note: differs from requested `https://github.com/Wanderlust-explore/Ai-Emi-Management`; remote was not altered)
- **Date:** 2026-12-24
- **Production readiness verdict:** **NOT YET READY FOR COMMERCIAL PRODUCTION RELEASE** — web/app core functionality and safety gates are verified, while signed release builds, dedicated production Supabase/Firebase infrastructure, external DLC/OEM approvals, SMS OTP provider, Ed25519 restore-signing secret, legal sign-off, and physical-device QA remain blocked.

---

## 1. Feature Flag & Gate Report

Source of truth: [config/device-restriction-config.json](../../config/device-restriction-config.json), generated into [EmiguardFeatureFlags.kt](../../android-app/src/main/java/in/emiguard/portal/EmiguardFeatureFlags.kt) and [restriction_flags.sql](../../supabase/generated/restriction_flags.sql) via `scripts/generate-restriction-flags.mjs`.

| Flag / Variable | Current (`production`) | Current (`staging`) | Target (`production`) | Environment / Scope | Dependencies | Implementation Status |
| --- | --- | --- | --- | --- | --- | --- |
| `invariants.unlockAlwaysAllowed` | `true` (const) | `true` (const) | `true` | Android + Config | None | Operational (mandatory invariant) |
| `invariants.stopRingAlwaysAllowed` | `true` (const) | `true` (const) | `true` | Android + Config | None | Operational (mandatory invariant) |
| `invariants.releaseAlwaysAllowed` | `true` (const) | `true` (const) | `true` | Android + Config | Zero balance or verified void + Device Owner | Operational (mandatory invariant) |
| `realRestrictionsEnabled` | `false` | `true` | `false` (until DLC/OEM approval) | Android + SQL | `EMIGUARD_PROFILE`, provider approval, legal signoff | Gated intentionally |
| `blockFactoryResetDuringEmi` | `false` | `true` | `false` (until approval) | Android + SQL | `ENABLE_REAL_RESTRICTIONS`, Device Owner | Gated intentionally |
| `blockSafeBootDuringEmi` | `false` | `true` | `false` (until approval) | Android + SQL | `ENABLE_REAL_RESTRICTIONS`, Device Owner | Gated intentionally |
| `blockAppsControlDuringEmi` | `false` | `true` | `false` (until approval) | Android + SQL | `ENABLE_REAL_RESTRICTIONS`, Device Owner | Gated intentionally |
| `blockUninstallDuringEmi` | `false` | `true` | `false` (until approval) | Android + SQL | `ENABLE_REAL_RESTRICTIONS`, Device Owner | Gated intentionally |
| `applyProtectionOnProvisioning` | `false` | `true` | `false` (until approval) | Android + SQL | `ENABLE_REAL_RESTRICTIONS`, Device Owner QR | Gated intentionally |
| `enforceProtectionOnSync` | `false` | `true` | `false` (until approval) | Android + SQL | `ENABLE_REAL_RESTRICTIONS`, Device Owner | Gated intentionally |
| `autoEnterLockTaskOnResume` | `false` | `true` | `false` (until approval) | Android + SQL | `ENABLE_REAL_RESTRICTIONS`, Lock Task | Gated intentionally |
| `allowRemoteLockCommands` | `false` | `true` | `false` (until approval) | Android + SQL | `ENABLE_REAL_RESTRICTIONS`, 30/60 DPD + notices + no dispute | Gated intentionally |
| `EMIGUARD_PROFILE` | default `production` | `staging` (`dpcQaRelease`, `hardwareQaRelease`) | `production` | Android Gradle | Throws `GradleException` if invalid or combined with `ENABLE_REAL_RESTRICTIONS=true` | Operational |
| `EMIGUARD_ENABLE_REAL_RESTRICTIONS` | unset (forbidden=`true` in prod) | optional `false` override | unset | Android Gradle | `EMIGUARD_PROFILE=staging` | Operational |
| `VITE_EMIGUARD_PROFILE` | unset (non-staging) | `"staging"` | unset (until approval) | Admin Web | Gates `request_partial_restriction` & `request_full_restriction` only | Updated on `production` |
| `VITE_SUPABASE_URL` / `VITE_SUPABASE_PUBLISHABLE_KEY` | set via `.env.local` (points to staging ref `zemqoiraiiuchmfukirf`) | staging project | dedicated production HTTPS origin + `sb_publishable_*` key | Admin Web + Customer Web + Android | Required at Vite build time unless demo mode | Staging only locally; prod missing |
| `PUSH_CONFIGURED` | `true` (local `google-services.json`) | `true` | `true` (non-staging Firebase project) | Android Customer | `EMIGUARD_FIREBASE_*` or `google-services.json`; prod refuses project containing `staging` | Operational locally |
| `ENABLE_RAZORPAY_SANDBOX` | disabled unless `"true"` | optional sandbox | disabled in prod (live provider TBD) | Edge Function `razorpay-sandbox` | `rzp_test_*`, `EMIGUARD_ENV=sandbox`, webhook secret | Sandbox-only |
| `RESTORE_SIGNING_PRIVATE_KEY` | unset (`503`) | unset (`503`) | configured Edge Function secret | Edge Function `sign-restore-code` | Ed25519 PKCS#8 private key + `STAFF_ORIGIN` + API 26+ verifier | Missing secret / undeployed |

### Runtime Eligibility & Safeguards (Preserved Intact)

- **DevicePolicyEngine.kt:** 30+ DPD required for `PARTIAL_RESTRICT`, 60+ DPD required for `FULL_RESTRICT`, dispute hold / expired monotonic lease (72h) / zero balance force `UNRESTRICTED` or `RELEASED`, emergency numbers (`112`, `100`, `108`) and incoming calls/SMS always allowed.
- **Backend migrations:** Migration #21 (`20261224002100_ring_and_location_requests.sql`) enables customer-visible 30s `ring_phone` and foreground consent `locate_device` notifications when a non-revoked enrollment token and <=30-min heartbeat exist. `reject_background_location()` strictly blocks background/stealth GPS inserts. `is_qa_fixture = false` agreements cannot simulate DPD.
- **No silent demo fallback:** `admin-web/main.tsx` only enables demo storage when `import.meta.env.MODE === "demo"`; `vite.config.ts` throws on unconfigured non-demo builds.

---

## 2. Changes Made on `production`

1. **[admin-web/src/modules/devices/pages/device-financing.tsx](../../admin-web/src/modules/devices/pages/device-financing.tsx):**
   - Unblocked `ring_phone` and `locate_device` for connected production builds (`if (!api)` instead of `if (!api || !stagingProfile)`), matching backend migration `20261224002100_ring_and_location_requests.sql` and foreground-consent Android handling. Partial/full restrictions remain gated by `!api || !stagingProfile`.
   - Corrected ring confirmation copy from `60s` to `30s` (matches `DeviceRingManager.kt` `AUTO_STOP_MS = 30_000L`).
   - Clarified `locate_device` confirmation copy (visible foreground consent request; no background GPS).
   - Updated restriction diagnostics label to `"Disabled (pending DLC/OEM authorization)"`.
2. **[tests/capability-guards.test.ts](../../tests/capability-guards.test.ts):** Added regression guard ensuring connected production web allows `ring_phone` and `locate_device` while keeping partial/full restrictions gated and confirming the 30s ring copy.
3. **[.github/workflows/ci.yml](../../.github/workflows/ci.yml)** & **[.github/workflows/admin-android.yml](../../.github/workflows/admin-android.yml):** Added `production` to `push`/`pull_request` branch triggers so CI runs checks and debug builds automatically on `production` (no deploy jobs added).

---

## 3. Build & Test Verification Results

| Suite / Build | Command | Result | Details |
| --- | --- | --- | --- |
| Flag sync check | `node scripts/generate-restriction-flags.mjs --check` | PASS | Matches `config/device-restriction-config.json` |
| Secret scan | `node scripts/check-secrets.mjs` | PASS | 0 violations across 241 files |
| Design token lint | `node scripts/check-design-tokens.mjs` | PASS | 0 violations across 72 files |
| TypeScript & Prettier | `npm run lint` (`tsc --noEmit` + `format:check`) | PASS | Clean |
| Web production build | `npm run build` | PASS | Built in 2.82s to `dist/` (note: uses `.env.local` staging URL) |
| Node + PGlite full suite | `npm test` | **105 PASS / 3 FAIL** | All EMI/security/acceptance/QA tests passed; 3 failures are pre-existing `family-guard*.test.ts` referencing archived migrations in `supabase/migrations_archive/family_guard/` |
| Targeted verification after edits | `node --test tests/capability-guards.test.ts tests/p0-hardening.test.ts tests/security-hardening.test.ts tests/acceptance.test.ts` | PASS | 22/22 passed |
| Customer Android (`debug`, `EMIGUARD_PROFILE=production`) | `scripts/build-android.ps1 -Mode debug` | PASS | `testDebugUnitTest` 54/54 passed, `lintDebug` passed, APK built |
| Admin Android (`debug`) | `node scripts/build-admin-android.mjs debug` | PASS | `testDebugUnitTest` 9/9 passed, `lintDebug` passed, APK built |
| Signed Customer/Admin `release` APK & AAB | Not executed | **BLOCKED** | Missing signing keystores (`EMIGUARD_KEYSTORE*`, `EMIGUARD_ADMIN_KEYSTORE*`) and dedicated production backend origin (`preReleaseBuild` rejects staging ref `zemqoiraiiuchmfukirf`) |
| Browser E2E / live staging / physical-device QA | Not executed | **NOT RUN** | No physical Android devices / AVD attached; no deploy performed |

### Built Artifacts (Local Paths)

- **Admin Web build:** `dist/` (`dist/index.html`, `dist/customer-web/index.html`, `dist/assets/*`)
- **Customer Android APK (`production` flags, debug-signed):** `dist-android/EMIGuard-debug.apk` (`in.emiguard.portal` v0.20.0 code 20, `11,911,209` bytes, SHA-256 `a9c9f57947e9175e715e1569532839b8333d8b18ee87ef32466304820cfc1a8a`, base64url `qcn1eUfpF15xXhVpUyg5uDM9ixjuh-8yRmMEggz8Goo`)
- **Admin Android APK (debug-signed):** `dist-android/admin/debug/EMIGuard-Admin-debug.apk` (`in.emiguard.admin.dev` v0.3.1 code 4, `9,353,539` bytes, SHA-256 `99a0c88736f518e1eefa8afa0d5928293246cc4f93ad1353fae36bce3d6638e0`, base64url `maDIhzb1GOHu-or6DVkoKTJGzE-TrRNT-uNrzj1mOOA`)
- **Lint & Test Reports:** `android-app/build/reports/lint-results-debug.html`, `android-admin/build/reports/lint-results-debug.html`

---

## 4. Remaining Blockers

| Priority | Blocker | Exact Gap / Required Action |
| --- | --- | --- |
| P0 | **Git remote mismatch** | `origin` is `https://github.com/manishsing-dev/EMI.git`; prompt cited `https://github.com/Wanderlust-explore/Ai-Emi-Management`. Confirm target remote before pushing. |
| P0 | **Production infrastructure & signing** | Missing dedicated production Supabase project (non-`zemqoiraiiuchmfukirf`), non-staging Firebase project, `EMIGUARD_KEYSTORE*`, `EMIGUARD_ADMIN_KEYSTORE*`, `EMIGUARD_PRODUCTION_ORIGIN`, `EMIGUARD_ADMIN_PRODUCTION_URL/KEY`, and custom SMTP. |
| P0 | **Google DLC / OEM Financing authorization** | `OfficialDeviceLockManagerProvider` (Globetek / Trustonic) and `AuthorizedOemFinancingProvider` remain placeholder contracts (`isAuthorizedForConsumerFinancing = false`) pending partner approval and signed agreements. |
| P0 | **Legal & regulatory sign-off** | Written RBI-2026 / DPDP Act compliance approval required before enabling real restrictions. |
| P0 | **Physical-device QA** | No Android devices/emulator attached; run `PHYSICAL_DEVICE_QA_GUIDE.md` across target OEMs (emergency dialer, Device Owner provisioning, tamper controls, release clearing ownership). |
| P1 | **Signed Ed25519 offline restore codes** | `supabase/functions/sign-restore-code` requires `RESTORE_SIGNING_PRIVATE_KEY` + deployment. Android currently verifies HMAC-SHA256 (`EMIGUARD-RESTORE-1`) for `minSdk 26` compatibility; JCA native `Ed25519` requires API 33+, so supporting Ed25519 on API 26–32 needs an approved crypto dependency (not added per policy). |
| P1 | **Phone OTP SMS recovery** | Requires SMS provider configuration in Supabase Auth (`external.phone = true`). |
| P1 | **Online payment gateway webhooks** | `razorpay-sandbox` is strictly test-mode (`rzp_test_*`). Live merchant credentials and webhook verification remain unconfigured. |
| P2 | **Pre-existing Family Guard test failures** | 3 tests (`tests/family-guard*.test.ts`) expect migrations that were moved to `supabase/migrations_archive/family_guard/`. Not altered or deleted. |
