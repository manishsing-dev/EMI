# EMIGuard QR Provisioning & Operations Runbook

This guide covers signing the self-owned **EMIGuard** Android Enterprise Device Owner (DPC) APK, computing its SHA-256 checksum, generating the QR provisioning payload in `admin-web`, and verifying RBI-2026 compliance on a **factory-reset spare Android device**.

> Never use a personal daily phone for Device Owner testing. Never commit release keystores, passwords, service-role keys, or bot tokens into the repository.

---

## 1. Strict Privacy & Legal Boundaries

- **Zero prohibited permissions:** `android-app/src/main/AndroidManifest.xml` requests only `INTERNET`, `ACCESS_NETWORK_STATE`, `RECEIVE_BOOT_COMPLETED`, and `POST_NOTIFICATIONS`.
- **Zero contacts, photos, SMS reading, call logs, storage, or GPS location** exist anywhere in the Android app, backend schema, or web portal.
- **RBI-2026 timelines enforced in PostgreSQL & on-device:**
  - `0–29 DPD`: Reminders only (automated reminders restricted to **8:00 AM – 7:00 PM IST**).
  - `30–59 DPD`: Partial restriction (`setPackagesSuspended` for non-essential launchable user apps + persistent reminder notification) after formal default notice. Dialer, SMS, UPI payment apps, Settings, and EMIGuard remain enabled.
  - `60+ DPD`: Full compliant Lock Task Mode after a **7-day matured** advance notice. Emergency calls (`112`, `100`, `108`), incoming calls, SMS, UPI apps, and Settings remain accessible.
  - **1-hour unlock SLA:** Payment clearing or opening a dispute automatically queues `UNLOCK` / `RELEASE_DEVICE` and tracks ₹250/hour compensation liability (capped at disbursed principal) if delayed past 60 minutes.
  - **Permanent release:** Reaching ₹0.00 balance lifts all restrictions/suspensions and calls `clearDeviceOwnerApp`.

---

## 2. Build & Sign the Release APK

1. Generate a secure release keystore outside the repo (keep offline backups):
   ```powershell
   keytool -genkeypair -v -keystore emiguard-release.jks -alias emiguard -keyalg RSA -keysize 4096 -validity 10000
   ```
2. Build the staging/debug APK for lab QA:
   ```powershell
   .\android-app\gradlew.bat -p android-app assembleDebug lintDebug testDebugUnitTest
   ```
3. For signed release distribution, sign and align with Android SDK `apksigner` / `zipalign`, then host the APK over **HTTPS**.

---

## 3. Compute the QR Provisioning Checksum

Run the bundled checksum helper:

```powershell
node scripts/compute-apk-checksum.mjs android-app/build/outputs/apk/debug/EMIGuard-debug.apk
```

Copy the printed 43-character URL-safe Base64 string into `admin-web` → **Device financing → QR provisioning**.

---

## 4. Generate the Provisioning Payload in `admin-web`

1. Configure shop compliance info under **Settings → RBI-2026 Compliance, GRO & UPI** (GRO name/email/phone, merchant UPI VPA, KFS late-fee bps).
2. Register the financed phone under **Inventory → Add device** (brand, model, serial, IMEI-1, IMEI-2).
3. Activate the EMI agreement and complete **Agreement details → Record signed handover**.
4. Open **Device financing → QR provisioning**:
   - Enter the signed **HTTPS APK URL**
   - Enter the **43-char SHA-256 checksum**
   - Confirm the HTTPS **API base URL**
   - Select the agreement and click **Issue one-time enrollment token** (stored SHA-256 hashed server-side; returned once!)
   - Download `emiguard-qr-provisioning.json` and encode it into a standard Android Enterprise QR code.

---

## 5. Provision a Factory-Reset Test Phone

### Option A — Out-of-box QR Provisioning
1. Factory-reset a spare Android device (no accounts configured).
2. On the initial **"Hi there" / Welcome** screen, tap **6 times** on empty space to launch the Android Enterprise QR reader.
3. Connect to Wi-Fi and scan the QR generated from `emiguard-qr-provisioning.json`.
4. Android installs EMIGuard, sets `EmiguardDeviceAdminReceiver` as Device Owner, passes `loan_id`, `enrollment_token`, and `api_base_url` via `EXTRA_PROVISIONING_ADMIN_EXTRAS_BUNDLE`, schedules `DeviceSyncJobService`, and opens `CustomerActivity`.

### Option B — Fast `adb` Lab Test (No QR Needed)
```powershell
adb install -r android-app/build/outputs/apk/debug/EMIGuard-debug.apk
adb shell dpm set-device-owner in.emiguard.portal/.EmiguardDeviceAdminReceiver
```

---

## 6. Database Migration Order & Verification

Apply migrations in timestamp order up through:
- `20261222070000_device_financing_controls.sql`
- `20261222080000_full_platform_phase1_phase2.sql`

Verify locally:
```powershell
npm test
npm run build
npm run test:browser
.\android-app\gradlew.bat -p android-app assembleDebug lintDebug testDebugUnitTest --offline
```
