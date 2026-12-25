# EMIGuard Release, QA, and Rollback Guide

## 1. Summary of Completed Engineering Work
- **Agreement Workspace Redesign (6 non-redundant modules):**
  1. `Overview` — fixed-precision financial breakdown (sale price, down payment, financed principal, interest, disclosed fees, total repayment, overdue alert) and enrollment progress snapshot.
  2. `Payments` — unified EMI `Schedule` and payment `History` with receipts and reversal access.
  3. `Device` — compact 2×3 device controls, transparent opt-in recovery location preview, connection/sync status, single authoritative Enrollment lifecycle & QR panel, masked activation credentials with reveal toggle, restricted advanced details, and 5-stage Release Wizard trigger.
  4. `Customer` — customer details, guarantor link, agreement copy, and KYC files.
  5. `Actions` — centralized Action Centre grouped into Financial, Device, Customer, and Administrative operations (role-gated; `Void agreement` restricted to owners with ₹0 net paid).
  6. `Activity` — unified timeline, disputes, and security incidents.
- **Compact Agreement Hero Card:** Displays customer name, device model, masked device serial, agreement ref, status pill, outstanding balance, repayment progress bar, next due date, next instalment amount, and enrollment lifecycle label, paired with a persistent `Collect payment` bar when payable.
- **Enrollment Verification Integrity (`supabase/migrations/20261223001100_hardening_and_release_audit.sql`):**
  - Blocks manual UI updates from setting `enrollment_status = 'verified'` unless real device telemetry (`device_heartbeats`) exists.
  - Prevents altering enrollment status once a device is confirmed `RELEASED_COMPLETED`.
  - Frontend manual status dropdown (`MANUAL_ENROLLMENT_STATUS_OPTIONS`) excludes `verified`.
- **6-Stage Device Release Wizard (`admin-web/src/modules/devices/pages/release-wizard.tsx`):**
  - Stages: `Review` → `Reason` → `Authorize` → `Process` → `Verify` → `Complete` with 8 release reasons, 7 verification states, release reference (`REL-XXXXXXXX`), customer acknowledgment, idempotent dispatch, and downloadable **Release Certificate PDF** and **Final Settlement Statement PDF**.
- **Critical Voiding, Inventory Independence & Data Management (`supabase/migrations/20261223001200_void_inventory_and_data_management.sql`):**
  - Fixes `void_wrong_sale` so it no longer orphans enrolled Android devices: when real enrollment evidence exists (`device_enrolled`/`verified`, `device_heartbeats`, or `device_owner_dpc` status) and release is not yet confirmed (`RELEASED_COMPLETED` heartbeat or `release_receipts`), `device_enrollment_tokens` is preserved and a `release_permanently` command is queued with `release_status = 'pending'`.
  - Adds non-destructive `cancel_agreement`, `archive_agreement`, `set_inventory_integration`, and `data_management_summary` RPCs (owner + AAL2 for mutations; owner read-only for summary).
  - Adds `shops.inventory_integration_enabled` (defaults `true` for backward compatibility); when `false`, voiding never modifies `public.devices.sold`.
  - Adds dedicated `VoidWizard` (`admin-web/src/modules/devices/pages/void-wizard.tsx`) and `Settings → Data management` (`admin-web/src/modules/data/pages/data-management.tsx`).
- **Android Privacy & Disclosure Alignment (`android-app/src/main/res/values/strings.xml`):**
  - Updated device admin description and privacy notice to transparently reflect opt-in, permission-gated recovery location.
- **Reproducible Cross-Platform Build Scripts:**
  - `scripts/build-android.sh` (Linux/macOS) and `scripts/build-android.ps1` (Windows PowerShell) with secret scanning, unit tests, lint, env-driven signing, and SHA-256 checksums.

## 2. External Blockers & Required Manual Steps
1. **Apply Pending Supabase Migrations (Live Database):**
   Run these in Supabase SQL Editor (in order) if not yet applied:
   - `supabase/migrations/20261223000900_ring_and_device_control.sql`
   - `supabase/migrations/20261223001000_live_location.sql`
   - `supabase/migrations/20261223001100_hardening_and_release_audit.sql`
   - `supabase/migrations/20261223001200_void_inventory_and_data_management.sql`
2. **Android APK/AAB Compilation:**
   This workspace container does not include JDK 17 or the Android SDK. Run `.github/workflows/ci.yml`, `.github/workflows/staging-apk.yml`, `scripts/build-android.sh`, or `scripts/build-android.ps1` on a runner/workstation with JDK 17 + Android SDK.
3. **Production Signing Credentials:**
   Supply `EMIGUARD_KEYSTORE`, `EMIGUARD_STORE_PASSWORD`, `EMIGUARD_KEY_ALIAS`, `EMIGUARD_KEY_PASSWORD`, `EMIGUARD_BACKEND_URL`, `EMIGUARD_PRODUCTION_ORIGIN`, and `EMIGUARD_PUBLISHABLE_KEY` via CI secrets or local environment variables. Never commit keystores or secrets.
4. **Physical Device QA:**
   Validate Device Owner enrollment, emergency calling (`112/100/108`), permission prompts (camera/location/notifications), ring/stop-ring, offline sync recovery, and permanent release on physical target handsets before commercial rollout.
5. **Hosted Inventory Toggle Sync:**
   In the web UI, the `Inventory integration` toggle currently persists in browser `localStorage` (`emiguard-inventory-integration-v1`) for demo/local sessions; wire it to the `public.set_inventory_integration` RPC after `20261223001200` is applied to the live Supabase database.

## 3. Rollback & Recovery Plan
- **Web App Rollback:** Redeploy the previous git commit/tag via CI or hosting platform. Legacy deep links (`?tab=schedule`) are automatically mapped to `Payments → Schedule` so bookmarked links keep working.
- **SQL Migration Rollback (`20261223001100` & `20261223001200`):**
  - Both migrations are strictly additive and never delete customer, agreement, payment, inventory, or audit rows.
  - To roll back `update_agreement_enrollment_status`, re-run its prior definition from `supabase/migrations/20261222110000_new_sale_ad_hoc.sql` (lines 417–449).
  - To roll back `void_wrong_sale`, re-run its prior definition from `supabase/migrations/20261222190000_void_wrong_sale.sql` (lines 139–233) — note that doing so restores the old behavior of deleting tokens on void.
- **Android Rollback:** Distribute the previous signed APK/AAB version only if `versionCode` compatibility is maintained via managed reinstall or recovery reset on test devices.
- **Offline Customer Recovery:** If an enrolled handset cannot reach the backend during release, use the offline emergency unlock code flow (`scripts/emergency-unlock-code.mjs`) or have the customer connect to Wi-Fi/mobile data and tap refresh inside EMIGuard.
