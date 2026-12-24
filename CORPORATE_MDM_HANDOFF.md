# Safety Guard — Corporate MDM Detailed Implementation & Pending Features Guide

**Updated:** 2026-12-24
**Repository:** `https://github.com/manishsing-dev/EMI`
**Default Branch:** `main` (`c439b90`) — Safety Guard Corporate MDM merged
**Legacy Branch:** `legacy` (`1c1df2a`) — original EMIGuard preserved untouched
**Feature Branch:** `feat/company-mdm-safety-guard` (`d6ee77a`)
**Supabase Project:** `zemqoiraiiuchmfukirf` (`https://zemqoiraiiuchmfukirf.supabase.co`)
**Organization:** `Safety Guard` (`3d2202af-8ba5-4bd0-8f7d-af34b40593d7`, `management_mode = 'corporate_mdm'`)
**Live Admin Web (GitHub Pages):** `https://manishsing-dev.github.io/EMI/`
**Latest CI APK (`mdm-20261224-5`):** `https://github.com/manishsing-dev/EMI/releases/download/mdm-20261224-5/SafetyGuard-MDM.apk`
**APK SHA-256 (Base64URL for QR):** `tStLzOfYKewKHUbKdCo9Rm9-Oeif3M3K91s_7WN9S6Q`
**Local DB Backup (outside git):** `C:\Users\msms5\.gemini\antigravity\brain\b60d8e7d-66f5-4055-9143-6084600bb1b1\scratch\zemqoiraiiuchmfukirf-backup.json`

---

## 1. Status Legend

- **DONE_TESTED:** Implemented and verified by automated tests / builds / live DB check.
- **DONE_UNVERIFIED_HW:** Implemented and compiled cleanly; **needs physical factory-reset Android phone test**.
- **PARTIAL_NEEDS_WIRING:** Backend/table/helper exists, **needs UI or sync wiring** to be end-to-end.
- **PENDING:** Not yet built.
- **BLOCKED_EXTERNAL:** Requires external account, credentials, or keys only the owner can provide.

---

## 2. Admin Web UI — Implemented vs Pending

### Dedicated App Shell (`admin-web/main.tsx`)
| UI Feature | Status | Details |
| :--- | :--- | :--- |
| Dedicated Safety Guard header (no Sales/EMI sidebar) | `DONE_TESTED` | Renders directly when `VITE_EMIGUARD_PROFILE === "corporate_mdm"`. Shows `Safety Guard`, org name, role, **Sign out** button. |
| Auth + 2FA (`aal2`) login gate | `DONE_TESTED` | Reuses existing Supabase PKCE auth + TOTP MFA flow (`admin-web/auth.tsx`). |
| Theme / dark mode toggle & compact density | `DONE_TESTED` | Inherits `app dark` / `data-compact` from Design System Provider. |
| Branch/asset creation form inside corporate shell | `PENDING` | Currently `Assets` tab reads from existing `agreements`/`devices` rows passed via `rows`. Adding a dedicated **"Add Device / Create Asset"** modal directly inside `CorporateMdmConsole` (without relying on legacy sales wizard) is still pending. |
| Global search & filter bar on Assets tab | `PENDING` | Assets tab currently uses a `<select>` dropdown; adding a searchable table with status badges (Online / Offline / Locked / Unconfirmed / Released) is still pending. |
| Command history list inside Assets tab | `PENDING` | `CommandHistory` component exists (`admin-web/command-history.tsx`) and should be embedded directly inside the `Assets` tab for the selected device. |

### Tab 1: Assets (`admin-web/corporate-mdm.tsx`)
| UI Feature | Status | Details |
| :--- | :--- | :--- |
| Asset selector & summary grid | `DONE_TESTED` | Shows Asset ID, Device model + serial tail, Assigned employee, Last sync (IST), Requested lock state, Phone-confirmed state. |
| Partial Lock button (`request_partial_restriction`) | `DONE_UNVERIFIED_HW` | Queues command; does not claim "locked" until heartbeat confirms `PARTIAL_RESTRICTED`. |
| Full Kiosk Lock button (`request_full_restriction`) | `DONE_UNVERIFIED_HW` | Queues command; waits for phone ACK `FULL_RESTRICTED`. |
| Unlock button (`restore_access`) | `DONE_UNVERIFIED_HW` | Always available (safety invariant). |
| Release Asset button (`release_permanently`) | `DONE_UNVERIFIED_HW` | Admin-only (`aal2`), clears Device Owner after OS confirmation. |
| Remote Wipe dialog (`issue_corporate_remote_wipe`) | `DONE_UNVERIFIED_HW` | Owner-only (`aal2`), requires typing exact Asset ID + 5–500 char reason, audit logged. |
| Enrollment QR generation (`QrCodeSvg`) | `DONE_UNVERIFIED_HW` | Issues single-use expiring enrollment token via `issueEnrollmentToken()`. |
| Android Enterprise factory-reset QR JSON payload | `PARTIAL_NEEDS_WIRING` | `apk_download_url`, `apk_sha256`, `api_base_url` are auto-synced to `public.shops`; the **Assets** tab currently renders the in-app JSON QR (`{agreement_id, enrollment_token}`). Wire the full `android.app.extra.PROVISIONING_*` factory-reset QR toggle directly into `CorporateMdmConsole` too. |
| Assign / Reassign / Return asset | `DONE_TESTED` | Calls `corporate_assign_device` / `corporate_return_device` and updates assignment history. |
| Assignment history log | `DONE_TESTED` | Shows employee name, code, department, assigned/returned timestamps, note. |
| Per-device policy override UI | `PENDING` | Backend `corporate_upsert_policy(p_shop, p_loan, p_policy)` supports per-device overrides, but UI currently only edits company default (`p_loan: null`). |
| Ring / Stop Ring / Location request buttons | `PENDING` | Available in legacy `device-financing.tsx`; add quick buttons to `CorporateMdmConsole` Assets tab if desired. |

### Tab 2: Employees (`admin-web/corporate-mdm.tsx`)
| UI Feature | Status | Details |
| :--- | :--- | :--- |
| Search employees (name, code, dept, phone) | `DONE_TESTED` | Calls `corporate_list_employees(p_shop, p_search)`. |
| Add / Edit employee form | `DONE_TESTED` | Saves `name`, `employee_code`, `department`, `phone` via `corporate_upsert_employee`. |
| Activate / Deactivate employee | `DONE_TESTED` | Calls `corporate_set_employee_active`. |
| Home address input field | `PARTIAL_NEEDS_WIRING` | Column `corporate_employees.home_address` exists in DB; add input to form & pass to RPC. |
| Employee photo upload & private signed URL preview | `PARTIAL_NEEDS_WIRING` | Private bucket `corporate-media` + RLS exist; add `<input type="file">`, upload to `<shop_uuid>/employees/<id>.jpg`, save `photo_path`, render via short-lived `createSignedUrl()`. |

### Tab 3: Controls (`admin-web/corporate-mdm.tsx`)
| UI Feature | Status | Details |
| :--- | :--- | :--- |
| 14 Device Owner restriction toggles | `DONE_TESTED` | Camera, screenshots, USB transfer, external storage, Bluetooth sharing, printing, unknown sources, hotspot, Wi-Fi config, factory reset, safe boot, dev options, add user, modify accounts. Saves via `corporate_upsert_policy(p_shop, null, ...)`. |
| Minimum password length input (4–16) | `DONE_TESTED` | Saved to `corporate_device_policies.password_min_length`. |
| Load existing saved policy on tab open | `PENDING` | Currently initializes toggles to defaults on mount instead of querying current `corporate_device_policies` row from Supabase. |
| App allowlist / blocklist editor UI | `PARTIAL_NEEDS_WIRING` | DB columns `app_allowlist`, `app_blocklist` exist and Android `applyCorporatePolicies()` suspends `app_blocklist`; add package-name list editor to UI. |
| Website blocklist note | `BLOCKED_EXTERNAL` | Clearly labeled in UI: requires Managed Google Play or VPN/proxy policy. |
| Per-control phone-confirmed state display | `PENDING` | Show each control's confirmed OS status reported back by heartbeat. |

### Tab 4: Branding & Lock Screen (`admin-web/corporate-mdm.tsx`)
| UI Feature | Status | Details |
| :--- | :--- | :--- |
| Company name, support phone, address, return message | `DONE_TESTED` | Saves via `corporate_upsert_settings`. |
| Per-field lock screen show/hide toggles (12 fields) | `DONE_TESTED` | `show_home_address` & `show_personal_mobile` default to `false`. |
| Live lock screen preview card | `DONE_TESTED` | Dynamically reflects enabled toggles. |
| Load existing saved settings on tab open | `PENDING` | Query `corporate_company_settings` on mount so reloads show saved values. |
| Company logo upload & signed URL preview | `PARTIAL_NEEDS_WIRING` | Column `logo_path` + private `corporate-media` bucket exist; wire upload & preview. |

### Tab 5: Consent (`admin-web/corporate-mdm.tsx`)
| UI Feature | Status | Details |
| :--- | :--- | :--- |
| Publish new consent version (title + body) | `DONE_TESTED` | Calls `corporate_publish_consent_version`. |
| View published version history & acceptance log | `PENDING` | Tables `corporate_consent_versions` & `corporate_consent_acceptances` exist; add read-only history table in tab. |

### Tab 6: Managed Apps (`admin-web/corporate-mdm.tsx`)
| UI Feature | Status | Details |
| :--- | :--- | :--- |
| Queue install / remove app request | `DONE_TESTED` | Validates Android package name regex; saves as `awaiting_google_enterprise`. |
| Silent Play Store install/remove execution | `BLOCKED_EXTERNAL` | Requires Google Android Enterprise registration + Android Management API service account. |

---

## 3. Android App UI & Features — Implemented vs Pending

| Feature / UI | File | Status | Details |
| :--- | :--- | :--- | :--- |
| Zero-login startup (auto-restore enrolled device) | `CustomerActivity.kt` | `DONE_TESTED` | Skips login screen when `EmiguardDeviceAdminReceiver.enrolledAgreement()` exists. |
| Always-visible Company Asset & Employee Details card | `ui/EmiCustomerApp.kt` | `DONE_UNVERIFIED_HW` | Home screen shows Company, Employee, Employee ID, Department, Device Model, Serial tail, Asset ID, Mode, Last Sync, live OS state (`DeviceControlManager.readActualOsState()`), and IT support dial button. |
| Company-managed device disclosure notice | `ui/EmiCustomerApp.kt` | `DONE_UNVERIFIED_HW` | Plain-language notice explaining what IT can control and confirming no contacts/SMS/photos/call logs/background GPS monitoring. |
| Top corporate mode banner | `ui/EmiCustomerApp.kt` | `DONE_TESTED` | `SAFETY GUARD · COMPANY-OWNED ASSET · corporate asset controls active`. |
| Lock screen visibility (`setShowWhenLocked` / `setTurnScreenOn`) | `CustomerActivity.kt` | `DONE_UNVERIFIED_HW` | Shows asset/employee details over lock screen in `corporate_mdm` or `FULL_RESTRICTED`. |
| Boot / restart persistence (`BootCompletedReceiver`) | `EmiguardDeviceAdminReceiver.kt`, `AndroidManifest.xml` | `DONE_UNVERIFIED_HW` | Re-applies active protections, schedules sync, and re-launches kiosk activity on `BOOT_COMPLETED`. |
| 9 corporate_mdm restriction flags | `config/device-restriction-config.json`, `EmiguardFeatureFlags.kt` | `DONE_TESTED` | All 9 flags `true` in `corporate_mdm`; legacy `production` stays `false`; safety invariants stay `true`. |
| Granular Device Owner policy applier (`applyCorporatePolicies`) | `DeviceControlManager.kt` | `PARTIAL_NEEDS_WIRING` | Implemented & compiled cleanly (14 user/device controls + app blocklist + password complexity), **not yet automatically invoked during `DeviceSyncJobService`**. Needs backend RPC returning effective policy JSON + call in `DeviceSyncJobService`. |
| Remote wipe (`wipeCorporateDevice` / `wipeData(0)`) | `DeviceControlManager.kt`, `DeviceSyncJobService.kt` | `DONE_UNVERIFIED_HW` | Only executes when `BuildConfig.IS_CORPORATE_MDM && isDeviceOwner`; ACKs before wipe. |
| Duplicate / stale / out-of-order command protection | `DevicePolicyEngine.kt`, `DeviceSyncJobService.kt` | `DONE_TESTED` | `shouldSkipStaleCommand(cmdSeq, lastAppliedSeq)` + persists `last_applied_cmd_seq`. |
| Ed25519 offline recovery verification | `DevicePolicyEngine.kt`, `CustomerActivity.kt` | `DONE_TESTED` | Matches `sign-restore-code` message format (`EMIGUARD-RESTORE-ED25519:<loan>:<expires>`); private key never leaves server. |
| Respect company `lock_screen_fields` toggles on Android | `EmiCustomerApp.kt`, `EnrollmentState.kt` | `PENDING` | Extend `borrower_status_by_token()` to return `corporate_company_settings` (`lock_screen_fields`, `return_message`, `logo_path`) and conditionally show/hide fields on Home & Lock Screen. |
| Employee photo & company logo rendering on Android | `EmiCustomerApp.kt` | `PENDING` | Depends on short-lived signed URLs returned from server & cached securely for offline use. |
| Clear previous employee's cached data on reassignment | `DeviceSyncJobService.kt`, `SecureDpcStore.kt` | `PENDING` | Detect when `employee_code` or `employee_name` changes on sync and clear stale cached snapshot/photo/consent flag. |
| Consent acceptance dialog on Android (no login) | `EmiCustomerApp.kt`, `PortalRepository.kt` | `PARTIAL_NEEDS_WIRING` | Backend RPC `corporate_accept_consent_by_token()` exists; add Android prompt displaying latest consent version + "Accept" button. |
| Remove EMI-only bottom tabs/copy in `corporate_mdm` | `ui/EmiCustomerApp.kt` | `PENDING` | Hide legacy EMI schedule/UPI payment tabs when `BuildConfig.IS_CORPORATE_MDM` is `true` so employees only see Asset Details, Support, and Consent/Notices. |

---

## 4. Database, Security & CI/CD — Implemented vs Pending

| Item | Status | Details |
| :--- | :--- | :--- |
| Clean DB reset on `zemqoiraiiuchmfukirf` + local backup | `DONE_TESTED` | Backup saved outside git; `customers/devices/agreements/enrollment_tokens = 0`; existing owner + MFA preserved. |
| Migrations `20261224002700`, `20261224002800`, `20261224002900` | `DONE_TESTED` | Applied to `zemqoiraiiuchmfukirf` AND verified in PGlite (`122/122` tests). |
| Platform-admin-only `management_mode` trigger | `DONE_TESTED` | `emilock_private.platform_admins` + `zz_guard_shop_management_mode` active. |
| Private `corporate-media` storage bucket + `aal2` RLS | `DONE_TESTED` | Created (`public = false`) with shop-prefix RLS. |
| Immutable financial & audit triggers | `DONE_TESTED` | Verified enabled (`3/3` active safety triggers). |
| Auto-sync APK URL + Base64URL SHA-256 to Supabase | `DONE_TESTED` | Verified live on `mdm-20261224-5`. |
| Auto-deploy GitHub Pages (`--base=/EMI/`) | `DONE_TESTED` | Deployed from `feat/company-mdm-safety-guard` (`github-pages` branch rule added). |
| Trigger CI workflow on `main` branch too | `PENDING` | Update `.github/workflows/corporate-mdm-release.yml` `on.push.branches` to include `"main"` (currently only `feat/company-mdm-safety-guard`). |
| Add `main` branch to `github-pages` allowed branches | `BLOCKED_EXTERNAL` | GitHub Settings → Environments → `github-pages` → allow `main` too. |
| Permanent Android release keystore in GitHub Secrets | `BLOCKED_EXTERNAL` | Set `EMIGUARD_KEYSTORE`, `EMIGUARD_STORE_PASSWORD`, `EMIGUARD_KEY_ALIAS`, `EMIGUARD_KEY_PASSWORD` (current APK is debug-signed). |
| Ed25519 key pair in Supabase + GitHub Secrets | `BLOCKED_EXTERNAL` | Private key → Supabase `RESTORE_SIGNING_PRIVATE_KEY`; public key → GitHub `EMIGUARD_RESTORE_SIGNING_PUBLIC_KEY`. |
| Confirm GitHub repo visibility (public vs private) | `BLOCKED_EXTERNAL` | Factory-reset QR download requires a public HTTPS APK URL with no login. |
| Google Android Enterprise / Managed Google Play | `BLOCKED_EXTERNAL` | Required for silent Play Store app install/remove and website filtering. |

---

## 5. Prioritized Pending Checklist (For Next Session)

### P0 — Before Handing Phones to Real Employees
- [ ] Run full physical QA on wiped **Redmi Note 5 Pro** (follow `docs/corporate-mdm.md` Section 7).
- [ ] Add permanent release keystore secrets in GitHub Actions and cut a signed release APK.
- [ ] Add `main` to `.github/workflows/corporate-mdm-release.yml` and GitHub `github-pages` allowed branches.
- [ ] Generate & configure Ed25519 offline recovery key pair (`RESTORE_SIGNING_PRIVATE_KEY` + `EMIGUARD_RESTORE_SIGNING_PUBLIC_KEY`).

### P1 — Complete End-to-End MDM UI & Sync Wiring
- [ ] Add **"Add Device / Create Asset"** modal + searchable device table + embedded `CommandHistory` + Ring/Stop Ring/Location buttons inside `admin-web/corporate-mdm.tsx`.
- [ ] Add full factory-reset `PROVISIONING_*` QR payload view inside `admin-web/corporate-mdm.tsx` (using auto-synced `public.shops` URL + checksum).
- [ ] Load saved `corporate_company_settings` and `corporate_device_policies` rows on mount in Admin Web; add per-device policy override selector + `app_allowlist`/`app_blocklist` editor.
- [ ] Wire `borrower_status_by_token()` + `DeviceSyncJobService` to fetch & auto-apply `corporate_device_policies`, `lock_screen_fields`, and `corporate_consent_versions`.
- [ ] Add Android **Consent acceptance prompt** (calling `corporate_accept_consent_by_token()`) and hide legacy EMI schedule/UPI tabs when `BuildConfig.IS_CORPORATE_MDM` is `true`.
- [ ] Clear previous employee's cached snapshot/photo/consent flag on reassignment.

### P2 — Media, Polish & Enterprise Play
- [ ] Wire employee photo & company logo upload (Admin Web) + short-lived signed URL display (Web & Android) using private `corporate-media` bucket.
- [ ] Add `home_address` input to employee form (hidden on lock screen by default).
- [ ] Add consent version history & acceptance audit table in Admin Web `Consent` tab.
- [ ] Configure Google Android Enterprise + Android Management API for silent Managed Google Play app install/remove.

---

## 6. Verification Baseline (Last Run)
- `npm test` (Node + PGlite, all migrations): **122 pass, 0 fail**
- `npm run typecheck` (`tsc --noEmit`): **PASS**
- `vite build` (`corporate_mdm` profile): **PASS**
- `node scripts/check-secrets.mjs`: **PASS** (250 files scanned)
- `node scripts/generate-restriction-flags.mjs --check`: **PASS**
- Android `.\gradlew.bat --no-daemon testDebugUnitTest assembleDebug` (`corporate_mdm`): **BUILD SUCCESSFUL**
