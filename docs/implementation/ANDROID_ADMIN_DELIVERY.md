# Native Android Administrator App Delivery (`android-admin/`)

Reused and verified the existing independent Kotlin + Jetpack Compose administrator module added in commit `ab64b90` (never duplicating directories or using a WebView wrapper).

## Identity & Variants

| Variant | Application ID | Backend Env Vars | Status |
| --- | --- | --- | --- |
| Debug | `in.emiguard.admin.dev` | `EMIGUARD_ADMIN_DEVELOPMENT_{URL,KEY}` or `.env.local` | **BUILT & VERIFIED** |
| Staging | `in.emiguard.admin.staging` | `EMIGUARD_ADMIN_STAGING_{URL,KEY}` | Configured (needs staging env vars) |
| Release | `in.emiguard.admin` | `EMIGUARD_ADMIN_PRODUCTION_{URL,KEY}` + signing keystore | Configured (needs prod origin & keystore) |

Customer app remains isolated under `in.emiguard.portal`. The admin APK requests **zero** device-owner/management permissions on staff phones.

## Verified Debug Build Output
- **APK:** `dist-android/admin/debug/EMIGuard-Admin-debug.apk`
- **Version:** `0.1.0` (`in.emiguard.admin.dev`)
- **SHA-256:** `c32ce72ac71b78e343058091109ac342732167138af63c2efe52ac9a6b3559d0`
- **Unit Tests:** `in.emiguard.admin.FinanceTest` — **3/3 PASS** (`0` failed, `0` errors)
- **Lint:** `lintDebug` — **PASS**
- **Report:** `dist-android/admin/debug/build-report.json`

## Current Parity & Next Steps
- **Included now:** Shop/branch selector, portfolio overview, agreement search & combined filters, cash collection, schedules, customer create/archive/restore, stocked-device sale creation, masked device records, command history, derived task centre, daily net collections, read-only staff directory, and `admin_device_release` integration.
- **Next-phase expansions:** Standalone customer edit, KYC camera upload/review, drafts/returns/replacements/void/cancel UI, advanced 31-filter server RPC, audit log viewer, approvals, support tickets, push notifications, and Hindi/Gujarati localization.
