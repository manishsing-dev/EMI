# 04 — Incomplete, Broken, Simulated, UI-Only & Backend-Only Features

Every finding below is backed by direct source inspection, test execution, or live read-only staging probes.

## 1. Broken Features (9)

1. **`AGR-02` — Agreement Voiding vs Device Release ACK Conflict (P0)**
   - `supabase/migrations/20261223001200_void_inventory_and_data_management.sql:161-194` keeps `device_enrollment_tokens` alive and queues `release_permanently` when voiding an enrolled agreement.
   - **Breakage:** `device_ack_command` (`20261223000900_ring_and_device_control.sql:260-261`) queries `where ... and voided_at is null` and raises `Agreement unavailable`. Enrolled phones on voided agreements can **never** confirm release and stay orphaned!
   - **Secondary bug:** `void_wrong_sale:197-202` sets `devices.sold = false` even when `v_has_enrollment and not v_release_confirmed`, permitting resale of an enrolled/locked device. Also skips checking open `emilock_private.return_cases`.
   - **UI bug:** `admin-web/src/modules/devices/pages/void-wizard.tsx:56-60` fakes success when `!workspace.sales?.voidWrongSale`, and lines `104-106` report inventory updated based on localStorage rather than DB state.
   - **Staging status:** `#39` returns **`404 / PGRST202`**.

2. **`DEV-03` — Android `DeviceDiagnostics()` Policy Bypass (P0)**
   - `android-app/src/main/java/in/emiguard/portal/CustomerActivity.kt:854-910` renders **Partial lock / Full lock / Unlock** buttons calling `DeviceControlManager.applyPlanVerified(..., simulatedOnly = false)` directly whenever `isDeviceOwner == true`.
   - Completely bypasses `BuildConfig.ENABLE_REAL_RESTRICTIONS`, `DevicePolicyEngine`, 30/60 DPD thresholds, dispute holds, and zero-balance checks.

3. **`DEV-05` — Remote Live Location (`LOCATE_DEVICE`) Privacy & OS Failure (P0)**
   - `android-app/src/main/AndroidManifest.xml:9-10`, `DeviceLocationHelper.kt`, `DeviceSyncJobService.kt:138-150`, `20261223001000_live_location.sql`.
   - Zero customer opt-in consent flag, zero disclosure dialog, zero notification when locating, zero retention purge, zero DPD/hold/balance gate.
   - Directly contradicts KFS text in `issue_document()` (`20261222080000:255`), `README.md:3`, `SECURITY.md:20`, and `values-hi`/`values-gu/strings.xml:97,105`.
   - Missing `ACCESS_BACKGROUND_LOCATION`, so background `JobService` location requests are blocked/throttled by Android 10+.
   - `public.device_locations` lacks `REVOKE ALL` and uses `ON DELETE CASCADE`; `device_control_overview` lacks AAL2; `device_report_location` wrapper has redundant double `SECURITY DEFINER`.
   - Demo mode uses fake Ahmedabad coordinates (`device-financing.tsx:104`).

4. **`SYS-01` — Silent Production Fallback to Demo Mode (P0)**
   - `admin-web/main.tsx:2803-2807`: If `VITE_SUPABASE_URL` or `VITE_SUPABASE_PUBLISHABLE_KEY` is missing or malformed, production builds silently boot PGlite `Metro Mobiles` fake data.
   - `vite.config.ts:4-17` only throws when one of the two env vars is set — not when both are absent.
   - `android-app/build.gradle:96-109` does not block `google-services.json` pointing to `emiguard-staging` in `preReleaseBuild`.

5. **`SEC-01` — Security Incidents Console Offline on Staging (P0)**
   - Live read-only probe confirms both `security_incident_index` and `sale_security_incidents` (`20261223000800_security_incidents.sql`) return **`404 / PGRST202`** on `zemqoiraiiuchmfukirf.supabase.co`.
   - Also missing `compliance_audit_logs` write, `p_kind` allowlist check, and `p_offset` upper bound.

6. **`CUST-05` — KYC Upload Silent Metadata Loss (P1)**
   - `admin-web/src/shared/lib/hosted.ts:271-279` uploads to `kyc-private` Storage and calls `client.rpc("record_kyc_document", ...)` **without checking `{ error }`**. If the RPC fails, upload succeeds visually while the DB metadata row is silently lost and the Storage file is orphaned.
   - `documents.tsx:120,136` hardcodes review notes (`"Verified by owner"` / `"Rejected; upload clearer copy"`).
   - `hosted.ts:246` caps `storage.list` at `100` files; `hosted.ts:260` `listKycMeta()` has no pagination.

7. **`INV-02` — Optional Inventory Integration Toggle Is localStorage-Only (P1)**
   - `admin-web/src/modules/data/pages/data-management.tsx:263` and `admin-web/src/shared/lib/sale-utils.ts:624` read/write `emiguard-inventory-integration-v1` in `localStorage` only.
   - Never calls `public.set_inventory_integration` (`20261223001200`, which itself returns `404 / PGRST202` on staging).

8. **`ENR-05` — Android Revoked Enrollment Token Bypasses State D (P1)**
   - `PortalRepository.kt:335` throws `SessionExpired` on HTTP `401`, whereas `CustomerViewModel.sync()` (`CustomerActivity.kt:260-270`) only transitions to State D (`REVOKED_OR_EXPIRED`) on `PortalRequestFailed(401|403|404)`.
   - Result: revoked enrollment tokens stay stored and users see a generic `login_failed` error instead of recovery guidance.

9. **`SYS-05` — Local Demo Mode PGlite Schema Drift (P2)**
   - `admin-web/src/modules/data/lib/db.ts:2` loads **only** `20261220160209_core.sql`, missing all **38** subsequent migrations, tables, and RPCs.

## 2. Backend-Only Features (2)

- **`AGR-03` — `cancel_agreement` (`#39`):** No frontend caller (`main.tsx:2715` is a stub notice button). Backend also does not cancel pending restriction commands or block subsequent payments. Staging: **`404 / PGRST202`**.
- **`AGR-04` — `archive_agreement` (`#39`):** No frontend caller (`archive.tsx` handles customers and devices only). Backend does not check `release_receipts` before archiving; `retail_snapshot` does not filter `archived_at`. Staging: **`404 / PGRST202`**.

## 3. Partially Implemented Features (14)

- **`CUST-02`**: Add Customer modal (`main.tsx:1628`) omits email, address, notes, photo.
- **`CUST-03`**: Customer profile edit exists only inside `NewSaleWizard` Step 1.
- **`AGR-01`**: `NewSaleWizard` permits manual `"verified"` selection (`new-sale-wizard.tsx:1401`, `sale-utils.ts:255`); `main.tsx:1954-1959` generates fake client-side UUID token if RPC omits one; demo mode inserts lack atomicity; missing JS validation for `deposit <= price` / `months`.
- **`AGR-07`**: `sale-timeline.ts:55,68` reads `created_at` instead of `posted`/`opened`, losing timestamps.
- **`FIN-03`**: `late_fee_bps` saved and printed in KFS, never calculated or posted.
- **`ENR-03`**: Server `#38` blocks forged `verified` without heartbeat, but accepts any stale heartbeat and checks `device_heartbeats` instead of `release_receipts`.
- **`ENR-04`**: `EmiguardDeviceAdminReceiver.saveProvisioningExtras` omits `enc_agreement_id_v1`, breaking launch auto-restore after factory-reset QR provisioning.
- **`DEV-10`**: `DeviceIdentity.signChallenge()` is never called; fingerprint is never sent to server.
- **`REL-01`**: `refreshReleaseStatus()` (`release-wizard.tsx:136`) is never wired to a button; labeled `"5-stage"` when it has 6 stages; Stage 5 `"Simulate device confirmation"` never enables certificate; post-release doesn't cancel `JOB_ID=202609` or delete Keystore keys; demo mode fakes Stage 5.
- **`DAT-01`**: `data-management.tsx` never calls `data_management_summary` (missing AAL2 + staging `404`), truncates at `.slice(0, 50)`, uses brittle `ais-` hostname heuristic.
- **`REP-01`**: CSV formula-injection gap in `main.tsx:1430` and `device-financing.tsx:582`; `export_compliance_audit` lacks AAL2; no aging buckets/branch comparisons.
- **`DOC-01`**: `pdf.ts` strips Devanagari/Gujarati characters to spaces.
- **`POR-02`**: Android portal ships hardcoded `"simulated protection"` / `"Commercial locks disabled"` strings, exposes `adb shell dpm` instructions, exposes developer `"Supabase Auth (charges apply)"` copy, and has heavily untranslated/outdated HI/GU UI.
- **`SYS-07`**: `public/assets/aistudio/` (1.95 MB, 4 tracked screenshots) copied into `dist/`; `scripts/staging-bundle.mjs` broken (`!== 34`); `build-android.{ps1,sh}` can export stale APKs; no R8/ProGuard; 51 root `.log` files.

## 4. Simulated / Placeholder / Dead Paths

| Location | Behavior | Classification |
| --- | --- | --- |
| `admin-web/src/modules/finance/pages/payments.tsx` | Razorpay Sandbox UI (never imported or wired) | Dead / Blocked (`PAY-03`) |
| `android-app/.../FinancingProvider.kt` | `OfficialDeviceLockManager` (Globetek/Trustonic) & `AuthorizedOem` contract stubs | Placeholder / Blocked (`DEV-02`) |
| `admin-web/main.tsx:1954-1959, 2331` & `device-financing.tsx:530,549` | Generates fake client-side UUID token when API unavailable | Risky fallback (fix!) |
| `admin-web/src/modules/devices/pages/device-financing.tsx:104` | Demo-mode fake Ahmedabad GPS coordinates | Simulation (demo only) |
| `admin-web/src/modules/devices/pages/release-wizard.tsx:166-175, 473` | Fake Stage 5 advance / `simulatedConfirmed` toggle | Simulation (label cleanly) |
| `admin-web/src/modules/devices/pages/void-wizard.tsx:56-60` | Fake `"Agreement voided safely"` when API absent | Risky fallback (fix!) |
| `admin-web/main.tsx:2715` | `"Cancel agreement"` stub button | UI stub (wire to `#39`) |
| `android-app/.../MainActivity.kt` | Unregistered offline JSON viewer | Deprecated dead code |
| `android-app/.../DeviceCompatibilityEngine.kt` | Hardcoded 14-OEM rules (unused at runtime) | Dead runtime module |
| `admin-web/src/design-system/layouts/AppShell.tsx` | Unused layout component | Deprecated dead code |
| `admin-web/design-system-preview.tsx` | Exposed to `owner` in prod (`main.tsx:833`) | Dev screen leaked to prod |
| `admin-web/main.tsx:194-196` | Unused `voidOpen`, `voidReason`, `voidBusy` state | Dead state |
| `scripts/fix-contrast-tokens.mjs`, `migrate-css-tokens.mjs`, `tokenize-learning-center.mjs` | One-off unconditional mutating codemods | Deprecated scripts |
| `admin-web/learning-center.tsx` | Interactive training simulator | Intentional isolated simulation (`SYS-03`) |
| `customer-web/portal.tsx:148` | `"Offline demo file (unverified)"` tab shown even when Supabase is active | Minor leak (hide in prod) |

## 5. Additional Security Regression in Migration `#36`

- `20261223000900_ring_and_device_control.sql` silently overwrote `emilock_private.device_ack_command` and **removed** migration `#24`'s (`20261222210000_verified_release.sql`) hard block rejecting `PARTIAL_RESTRICT`/`FULL_RESTRICT` ACKs when no commercial provider is enabled. Restore this guard immediately!
