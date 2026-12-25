# Safety Guard — Corporate MDM Setup & Operations Guide

> **Scope:** Company-owned Android sales device management (`corporate_mdm` profile on branch `feat/company-mdm-safety-guard`).
> Legacy consumer-EMI shops (`emi_financing`) remain isolated under RBI-2026 DPD, formal notice, and `production` flag guards.

---

## 1. Architecture Overview

- **Admin Web Console (`admin-web/src/modules/corporate/pages/corporate-mdm.tsx`):** Shown automatically when built with `VITE_EMIGUARD_PROFILE=corporate_mdm`. Manages employees, device assignments & history, single-use enrollment QR codes, Partial/Full Kiosk Lock, Unlock, Permanent Release, Remote Wipe (with asset ID confirmation), and Managed Google Play app requests.
- **Android Agent (`android-app/`):** Built with `EMIGUARD_PROFILE=corporate_mdm` (all 9 Device Owner restriction flags enabled in `config/device-restriction-config.json`). No employee login ID/password required; the device auto-restores its provisioned credential and always displays Company, Employee, Employee ID, Department, Model, Serial, Asset ID, Management Mode, Last Sync, live OS policy state, and IT support phone on the home screen and lock screen (`setShowWhenLocked`).
- **Supabase Backend (`supabase/migrations/20261224002700` & `20261224002800`):** Additive migrations adding `shops.management_mode`, `emilock_private.platform_admins` guard trigger, `public.corporate_employees`, `public.corporate_device_assignments`, `public.corporate_managed_apps`, and `public.issue_corporate_remote_wipe()`.

---

## 2. Security Guarantees

1. **Platform-admin-only `management_mode`:** Trigger `emilock_private.guard_shop_management_mode()` blocks ordinary shop owners/cashiers from switching an `emi_financing` shop to `corporate_mdm`. Only `service_role`, migrations, or UUIDs in `emilock_private.platform_admins` can set it.
2. **Owner + 2FA (`aal2`) required:** All corporate writes (`issue_corporate_remote_wipe`, `corporate_upsert_employee`, `corporate_assign_device`, `corporate_return_device`, `corporate_request_managed_app`) enforce `auth.jwt()->>'aal' = 'aal2'`, shop membership, and `role = 'owner'`.
3. **Emergency & safety invariants:** `112`/`100`/`108` emergency calls, Dialer, Settings, Unlock, Stop Ring, and Permanent Release always work.
4. **No surveillance:** `reject_background_location()` remains active. No contacts, photos, SMS, call log, or storage permissions exist in `AndroidManifest.xml`.
5. **Single-use expiring QR tokens:** Enrollment QR tokens expire and are exchanged once into renewable 90-day device credentials.

---

## 3. Environment & Keystore Setup

### Android Release Keystore
Generate a permanent release keystore outside the repository (never commit `.jks` / `.keystore`):
```bash
keytool -genkeypair -v -keystore safetyguard-release.jks -alias safetyguard \
  -keyalg RSA -keysize 4096 -validity 10000
```
Set environment variables:
```bash
export EMIGUARD_KEYSTORE=/path/to/safetyguard-release.jks
export EMIGUARD_STORE_PASSWORD="<store-password>"
export EMIGUARD_KEY_ALIAS="safetyguard"
export EMIGUARD_KEY_PASSWORD="<key-password>"
export EMIGUARD_PROFILE=corporate_mdm
export EMIGUARD_BACKEND_URL="https://<your-project>.supabase.co"
export EMIGUARD_PUBLISHABLE_KEY="sb_publishable_<key>"
export EMIGUARD_RESTORE_SIGNING_PUBLIC_KEY="<base64-spki-ed25519-public-key>"
```

### Firebase Cloud Messaging (FCM) — Instant Wake
1. Create a Firebase project and register Android app `in.emiguard.portal`.
2. Download `google-services.json` OR set `EMIGUARD_FIREBASE_APP_ID`, `EMIGUARD_FIREBASE_API_KEY`, `EMIGUARD_FIREBASE_PROJECT_ID`, `EMIGUARD_FIREBASE_SENDER_ID`.
3. Store the Firebase service account JSON in Supabase Edge Function secrets as `FIREBASE_SERVICE_ACCOUNT`.

### Ed25519 Offline Recovery Key Pair
```bash
openssl genpkey -algorithm ED25519 -out restore-private.pem
openssl pkey -in restore-private.pem -pubout -out restore-public.pem
```
- Upload `restore-private.pem` contents to Supabase Edge Function secret `RESTORE_SIGNING_PRIVATE_KEY` (`sign-restore-code`). **Never put the private key in Android or web code.**
- Put the SPKI Base64 public key from `restore-public.pem` into `EMIGUARD_RESTORE_SIGNING_PUBLIC_KEY` when building `android-app`.
- Compact code format accepted by Android: `ed25519-v1:<loan-uuid>:<expires-epoch-sec>:<base64url-signature>` (or the JSON response from `sign-restore-code`).

---

## 4. Supabase Database Activation (Staging / Local First)

1. Apply migrations in order (including `20261224002700_corporate_mdm_mode.sql` and `20261224002800_corporate_mdm_full.sql`).
2. As platform admin / `service_role`, authorize your company organization:
   ```sql
   update public.shops set management_mode = 'corporate_mdm' where id = '<your-company-shop-uuid>';
   ```
3. Verify RLS blocks unauthorized owners from switching mode.

---

## 5. Hosting the APK & QR Enrollment

1. Build the corporate MDM APK:
   ```bash
   node scripts/generate-restriction-flags.mjs --check
   EMIGUARD_PROFILE=corporate_mdm ./scripts/build-android.sh debug
   ```
2. Compute the URL-safe Base64 SHA-256 checksum for Android Enterprise QR provisioning:
   ```bash
   node scripts/compute-apk-checksum.mjs dist-android/EMIGuard-debug.apk
   ```
3. Host the APK on a public HTTPS endpoint (no login/HTML redirect).
4. In Admin Web (`VITE_EMIGUARD_PROFILE=corporate_mdm`):
   - Add employee (`Employees` tab).
   - Assign asset to employee (`Assets` tab).
   - Click **Enrollment QR** and scan on the factory-reset welcome screen (6× tap) or inside the app.

---

## 6. Managed Google Play (Silent App Install / Remove)

Silent app install/remove is **not** possible using only self-managed `DevicePolicyManager` without Google Enterprise binding. To enable it:
1. Create a Google Cloud project and enable **Android Management API**.
2. Register your organization as an **Android Enterprise** via Managed Google Play EMM signup.
3. Configure a policy JSON referencing the approved `packageName` entries (`installType: FORCE_INSTALLED` or `BLOCKED`).
4. Wire a server-side Edge Function using your Enterprise service account to fulfill rows queued in `public.corporate_managed_apps` (`status = 'awaiting_google_enterprise'`).

---

## 7. Factory-Reset Phone Verification Checklist

- [ ] Wipe a spare Android phone and provision via QR as **Device Owner**.
- [ ] Confirm **no employee login screen** appears after enrollment.
- [ ] Confirm **Company Asset & Employee Details** card displays Company, Employee, Employee ID, Department, Model, Serial, Asset ID, Mode, Last Sync, OS state, and IT Support number.
- [ ] Turn off Wi-Fi/data, restart the phone, and confirm details + active protections persist offline and after reboot.
- [ ] From Admin Web, send **Partial lock** → confirm web stays unconfirmed until phone checks in and ACKs `PARTIAL_RESTRICTED`.
- [ ] Send **Full kiosk lock** → confirm non-essential apps are blocked, emergency dialer `112`/`100`/`108` and Settings work, and kiosk resumes after restart.
- [ ] Queue a command while phone is offline → reconnect and confirm it executes once (duplicate/older `seq` dropped).
- [ ] Test **Ed25519 offline recovery code** generated by `sign-restore-code` with phone offline.
- [ ] Send **Unlock** → confirm unrestricted access returns and phone ACKs `ACTIVE_UNRESTRICTED`.
- [ ] Test **Remote wipe** confirmation (wrong asset ID rejected; exact asset ID queues audited command).
- [ ] Send **Release asset** → confirm `isDeviceOwnerApp()` becomes `false` before web shows Released.

---

## 8. Keystore Backup & Google Play Protect Risk

- **Keystore Backup:** Store an encrypted copy of `safetyguard-release.jks` and its passwords in at least two separate offline/vault locations (e.g., password manager + encrypted USB backup). Losing the keystore prevents updating existing enrolled Device Owner devices without wiping them.
- **Play Protect Risk:** Sideloaded APKs outside Google Play may trigger Google Play Protect warnings during installation. Mitigate by using a consistent permanent signing certificate, completing factory-reset QR provisioning (which skips interactive sideload prompts on managed devices), and keeping the APK free of unneeded sensitive permissions.

---

## 9. Fresh Database Reset & Release Prerequisites

- **Do NOT reset a Supabase project while active enrolled phones exist.** Verify `release_status = 'confirmed'` for every enrolled device first.
- **Required external items before a signed GitHub Release & GitHub Pages deployment:**
  - Permanent release keystore (`EMIGUARD_KEYSTORE`, `EMIGUARD_STORE_PASSWORD`, `EMIGUARD_KEY_ALIAS`, `EMIGUARD_KEY_PASSWORD`)
  - GitHub CLI (`gh`) or GitHub Actions secrets for publishing the release asset and updating Pages/default branch
  - `supabase` CLI or Dashboard backup/restore verification before any database reset
  - Explicit confirmation: `RESET <project-ref>`
