# Family Guard — Security, Compatibility & Release Guide

## 1. Standalone Product Architecture
- **Parent & Family Management Web App (`family-guard/FamilyGuardApp.tsx`):**
  - 5 core navigation sections: **Home**, **Family location**, **Device controls**, **Activity**, and **Settings**.
  - Black, graphite, white, and brushed-gold design system with Light, Dark, and System themes, `Plus Jakarta Sans` + `JetBrains Mono` tabular typography, state-aware switches, and responsive mobile bottom navigation.
- **Child & Family Companion View (`family-guard/FamilyCompanionApp.tsx` at `/customer-web/`):**
  - Shows active schedules and remaining screen time transparently, **Request More Time** form connected to the parent Home dashboard, **Emergency SOS** with direct `112`/`100`/`108` actions, visible support session banner, and voluntary adult location-sharing toggle.
- **Database Schema (`supabase/migrations/20261223001300_family_guard_platform.sql`):**
  - Strictly additive migration preserving all existing tables and historical records.
  - Multi-family isolation via Row-Level Security (`fg_private.is_family_member` / `fg_private.is_family_guardian`) across every `fg_*` table.
  - Enforces adult vs supervised-child separation at the database layer (`fg_update_policy` rejects applying child parental controls to adult devices).
  - Pairing invitations store only SHA-256 hashes (`fg_private.fg_invitations`).
  - Honest 8-state command lifecycle (`requested`, `pending`, `acknowledged`, `applied`, `failed`, `expired`, `cancelled`, `unsupported`).

## 2. Privacy & Safety Safeguards
- No hidden tracking, no covert remote administration, no interception of private messages/passwords, and no camera/microphone/photo collection.
- Emergency calling (`112`, `100`, `108`) is enforced by SQL `CHECK (emergency_calls_always_allowed = true)` constraints and UI policies.
- Device release follows an explicit **8-step wizard** that restores normal access first, preserves pairing tokens temporarily if offline so the device never gets orphaned, revokes obsolete credentials after confirmation, and enables normal uninstall through Android Settings.

## 3. Android Compatibility Matrix
| Android Version | Management Model | Status | Notes |
| --- | --- | --- | --- |
| Android 15 (SDK 35) | Supervised child / Voluntary adult | Supported | Foreground location indicator & notification permission enforced |
| Android 14 (SDK 34) | Supervised child / Voluntary adult | Supported | OEM battery-optimization walkthrough recommended |
| Android 13 (SDK 33) | Supervised child / Voluntary adult | Supported | Runtime `POST_NOTIFICATIONS` required |
| Android 11–12 (SDK 30–32) | Supervised child / Voluntary adult | Supported | Standard explicit background-location prompt |
| Android 10 & below | Voluntary adult / Limited child | Limited | Upgrade recommended for latest safety APIs |

## 4. Build, CI & Release Pipeline
- Web app: `npm run build` (`tsc --noEmit && vite build`).
- Automated checks: `npm test` (including `tests/family-guard.test.ts` validating RLS & family isolation in PostgreSQL/PGlite).
- Android APK/AAB: run `scripts/build-android.sh` (Linux/macOS) or `scripts/build-android.ps1` (Windows PowerShell) with JDK 17 + Android SDK and environment-injected signing credentials.

## 5. Honest Status & Remaining Blockers
- **Implemented & Verified in This Workspace:** Complete Family Guard web app, Companion preview, additive Supabase SQL schema (`20261223001300_family_guard_platform.sql`), PGlite isolation tests, unit tests, and Android string rebranding.
- **External Manual Steps Required:**
  1. Apply `supabase/migrations/20261223001300_family_guard_platform.sql` to your live Supabase database and connect live auth/realtime syncing (the browser preview currently operates with local persistent sample state).
  2. Compile signed Android APK/AAB artifacts on a machine/CI runner with JDK 17 and Android SDK (not installed in this container).
  3. Complete physical Android device QA (location permission grant/revocation, geofence arrival/departure, bedtime/school schedules, offline sync, and normal uninstall after release) before production rollout.
