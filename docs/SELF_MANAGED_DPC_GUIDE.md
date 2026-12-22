# Self-Managed EMIGuard DPC Guide (RBI-2026 Aligned)

EMIGuard now includes a **single, self-owned Android Enterprise Device Owner (DPC)** subsystem and matching **PostgreSQL / staff-portal policy engine** — with **no third-party lock SaaS**.

## Built-in legal & privacy boundaries

1. **Financed device only & explicit consent:** Intended strictly for the specific smartphone financed by the agreement, after upfront disclosure and customer consent.
2. **Graded overdue timeline enforced in PostgreSQL *and* on the phone:**
   - **0–29 days past due (DPD):** Reminders only — restrictions are rejected (`EM103` / `EM105`).
   - **30–59 DPD:** Partial restriction only after a formal `partial_notice` is logged (`EM104`).
   - **60+ DPD:** Full compliant Lock Task restriction only after a `full_advance_notice` has aged **7 full days** (`EM106`).
3. **Dispute protection:** Opening a dispute blocks new restrictions (`EM101`) and automatically queues `restore_access` with a **1-hour SLA**.
4. **Auto-restore & permanent release:** Paying down overdue installments auto-queues `restore_access` (1-hour SLA). Reaching **₹0.00 balance** auto-queues `release_permanently` (1-hour SLA), which unblocks uninstall, clears restrictions, and calls `clearDeviceOwnerApp(...)`.
5. **Essential access always kept open:** Emergency dialer (`112`, `100`, `108`), default phone/incoming calls, default SMS app, and Settings essentials remain whitelisted even in full restriction mode.
6. **Zero prohibited data collection:** `AndroidManifest.xml` requests only `INTERNET` (and `BIND_DEVICE_ADMIN` on the receiver). No contacts, photos, SMS reading, call logs, `wipe-data`, or GPS location permissions exist.

## Applying the backend migration

Apply [`20261222070000_device_financing_controls.sql`](../supabase/migrations/20261222070000_device_financing_controls.sql) to staging/target PostgreSQL **after** `20261220161600_enrollment_lookup.sql`. Verify with `npm test` first.

## Testing Device Owner mode on a spare Android phone

> Never run Device Owner provisioning on a personal daily phone.

1. Build the debug APK:
   ```powershell
   .\android-app\gradlew.bat -p android-app assembleDebug lintDebug testDebugUnitTest
   ```
2. Install on a clean spare phone (with no Google/work accounts added):
   ```powershell
   adb install -r android-app/build/outputs/apk/debug/EMIGuard-debug.apk
   adb shell dpm set-device-owner in.emiguard.portal/.EmiguardDeviceAdminReceiver
   ```
3. For out-of-box **QR provisioning** on a factory-reset phone, open **Device financing → Test-phone provisioning** in the staff portal, enter your signed **HTTPS APK URL** and **43-char URL-safe Base64 SHA-256 checksum**, and generate the official Android Enterprise JSON payload.
4. Open EMIGuard, sign in as the linked verified test customer, and confirm **Device financing protection** reports `Managed · Self-owned Device Owner`.

## Known limits before real-world use

- **Not firmware tamper-proof:** Unlike Samsung Knox Guard or Google's restricted `DeviceLockManager`, a self-built Device Owner app cannot block low-level bootloader/firmware flashing.
- **Play Store & developer verification:** Publishing an EMI-lock app requires complying with Google Play *Device and Network Abuse* and *Personal Loans* policies, plus Android Developer Verification.
- **Regulatory compliance:** Confirm exact RBI circular wording (including any compensation clauses), state **Money Lending Act** licensing, and **DPDP Act** privacy notices with an Indian lawyer/CA before lending real money.
