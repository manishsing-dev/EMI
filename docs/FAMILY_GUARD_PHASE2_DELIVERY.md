# Family Guard — Phase 2 Delivery, Deployment & Device Compatibility Guide

This document covers local setup, environment separation, Supabase migration rollout, Android companion CI/CD builds, physical-device compatibility status, and honest external blockers for **Family Guard Phase 2**.

---

## 1. Environment Separation

Copy `.env.example` to your local or CI secret store and configure each environment independently. Never commit real credentials or `service_role` / `sb_secret_` keys to client bundles or version control.

| Environment | Purpose | Supabase Keys | Demo Fallback |
| --- | --- | --- | --- |
| **Demo** | Local preview with fictional family records | Unset (`VITE_SUPABASE_URL` empty) | Enabled and explicitly labeled |
| **Development** | Engineering integration against dev project | `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` (`sb_publishable_*`) | Disabled on errors |
| **Staging** | Pre-release QA with test devices | Staging URL + publishable key | Disabled on errors |
| **Production** | Live families and companion devices | Production URL + publishable key | Disabled on errors |

Android CI builds use:
- `EMIGUARD_BACKEND_URL` (HTTPS Supabase origin)
- `EMIGUARD_PUBLISHABLE_KEY` (publishable key only)
- `EMIGUARD_PRODUCTION_ORIGIN` (optional verified origin)
- `EMIGUARD_ENABLE_REAL_RESTRICTIONS` (`false` in CI fixtures; configure explicitly for managed child builds)
- Release signing secrets (optional; signed APK/AAB only built when present): `EMIGUARD_KEYSTORE`, `EMIGUARD_STORE_PASSWORD`, `EMIGUARD_KEY_ALIAS`, `EMIGUARD_KEY_PASSWORD`

---

## 2. Installation & Local Verification

```bash
npm ci
npm run lint     # Secret scan, unsafe DOM sink scan, design-token check, tsc --noEmit
npm test         # Unit & PGlite migration tests across all 41 migrations
npm run build    # Production Vite build for parent (/) and companion (/customer-web/)
```

Or run all checks together:

```bash
npm run check
```

---

## 3. Supabase Deployment Guide (Additive & Non-Destructive)

Before applying production migrations:
1. Take and verify a database backup / point-in-time snapshot of your live Supabase project.
2. Confirm migrations `20261223001300_family_guard_platform.sql` and `20261223001400_family_guard_phase2_sync.sql` have not been altered.
3. Push additive migrations via Supabase CLI:

```bash
supabase db push
```

These migrations:
- Preserve all 39 prior EMIGuard/historical tables and records untouched.
- Add `fg_*` tables with strict family-level RLS and `fg_private.fg_device_tokens` storing only SHA-256 hashes.
- Expose authenticated guardian RPCs (`fg_issue_invitation`, `fg_resolve_time_request`, `fg_resolve_sos`, `fg_update_retention`, `fg_family_snapshot`) and token-authenticated device RPCs (`fg_redeem_invitation`, `fg_device_report_status`, `fg_device_report_location`, `fg_device_poll_commands`, `fg_device_ack_command`, `fg_device_request_time`, `fg_device_trigger_sos`).
- Enforce location consent server-side (`location_sharing_enabled = true`, except explicit `sos_share`).
- Exclude adult accounts from child policy delivery.
- Revoke device tokens and halt location collection only after `release_device` is acknowledged as `applied`.

---

## 4. Android CI/CD Build Pipeline

Workflow: `.github/workflows/family-guard-release.yml`
- Installs Temurin JDK 17 and configures Gradle caching.
- Runs `./gradlew testDebugUnitTest lintDebug assembleDebug`.
- Computes SHA-256 checksums for built artifacts.
- Conditionally runs `assembleRelease` and `bundleRelease` only when signing secrets are configured.
- Uploads APKs, AABs, checksums, unit-test reports, and lint reports as workflow artifacts.

---

## 5. Android Physical-Device Compatibility Matrix

Unit logic (`FamilyGuardEngine`) and sync coordinator (`FamilyGuardSyncCoordinator`) follow Android API 26–36 guidelines with transparent, non-covert behavior and `112`/`100`/`108` emergency dial preservation. No physical devices were attached during this automated build session, so physical-device rows are honestly marked **Pending physical QA**.

| Manufacturer / OEM | OS Skin | Expected Behavior & OEM Considerations | Local Unit Tests | Physical-Device QA |
| --- | --- | --- | --- | --- |
| **Google Pixel** | Stock Android | Reference WorkManager & runtime permission behavior | Authored (`FamilyGuardEngineTest.kt`) | Pending physical QA |
| **Samsung** | One UI | Verify Sleeping / Deep Sleeping Apps battery exclusion prompt | Authored | Pending physical QA |
| **Vivo** | Funtouch OS / OriginOS | Verify Background Power Consumption & Autostart prompt | Authored | Pending physical QA |
| **Oppo** | ColorOS | Verify App Quick Freeze / Auto-launch settings guidance | Authored | Pending physical QA |
| **Xiaomi** | HyperOS / MIUI | Verify Battery Saver ("No restrictions") & Autostart guidance | Authored | Pending physical QA |
| **Redmi** | HyperOS / MIUI | Same HyperOS background policy checks as Xiaomi | Authored | Pending physical QA |
| **Realme** | Realme UI | Verify Background Activity & Freeze controls | Authored | Pending physical QA |
| **Motorola** | My UX / Hello UI | Near-stock Android; verify Adaptive Battery impact | Authored | Pending physical QA |
| **OnePlus** | OxygenOS | Verify Optimize Battery Use & Background Freeze prompts | Authored | Pending physical QA |

---

## 6. Phase 2 Release Notes

- Added additive migration `20261223001400_family_guard_phase2_sync.sql` with hashed device tokens, single-use pairing invitations, server-side location consent enforcement, 8-state command ACKs, time-extension requests, SOS events, retention controls, and `fg_family_snapshot`.
- Wired live Supabase Auth, Realtime subscriptions, and explicit Live vs Demo separation (`family-guard/supabase.ts`, `LiveAuthBanner.tsx`).
- Reorganized `DeviceDetailDrawer` into 8 tabs: Overview, Health, Location, Policies, Usage, Assistance, Activity, Release.
- Added browser geolocation opt-in sharing in `LocationView.tsx`.
- Added native Android companion modules (`FamilyGuardEngine.kt`, `FamilyGuardRepository.kt`, `FamilyGuardSyncService.kt`) and `FamilyGuardEngineTest.kt`.
- Added `scripts/lint.mjs`, wired `npm run lint` and `npm run check`, and updated CI/CD release workflows.
- Preserved visibility of the companion app, emergency calling (`112`/`100`/`108`), adult privacy separation, and all historical records.

---

## 7. Honest External Blockers

The following items require external infrastructure, credentials, or physical hardware and were **not** executed in this workspace:
1. **Live Supabase migration push**: Migrations `20261223001300` and `20261223001400` are verified in local PGlite only; push them to your live Supabase project after backup.
2. **Live project credentials**: `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` must be configured in your deployment environment to test live multi-device Auth & Realtime.
3. **Android Gradle / APK / AAB compilation**: Requires JDK 17 + Android SDK (configured in `.github/workflows/family-guard-release.yml` on GitHub Actions; not installed locally).
4. **Release signing**: Production APK/AAB signing requires uploading your keystore and password secrets to GitHub Actions.
5. **Physical Android QA**: OEM background limits, runtime permissions, and release-flow verification must be executed on real devices across the matrix above.
