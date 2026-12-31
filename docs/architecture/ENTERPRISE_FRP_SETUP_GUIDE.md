# Enterprise Factory Reset Protection (EFRP) Setup Guide

This guide explains how to set up Google's **free Enterprise Factory Reset Protection (`FactoryResetProtectionPolicy`)** for **company-owned Safety Guard (`corporate_mdm`) Android phones**.

> **Scope & Safety Boundary**
> - Applies **only** to **company-owned corporate devices** running `corporateProductionRelease` (`IS_CORPORATE_MDM = true`, `ENABLE_REAL_RESTRICTIONS = true`) in Device Owner mode on **Android 11+ (API 30+)** with **Google Play Services (`com.google.android.gms`)**.
> - Does **not** apply to consumer-owned retail EMI customer phones (retail builds keep `ENABLE_REAL_RESTRICTIONS = false`; commercial retail locking requires official Google Device Lock Controller partner onboarding such as Globetek or Trustonic).
> - **Never store Google passwords, app passwords, or OAuth tokens in the app, database, Git, or chat.**

---

## 1. Create & Secure Two Company Recovery Google Accounts

1. Create **two dedicated company Google accounts** (never personal employee accounts):
   - **Primary recovery account:** e.g., `frp-primary@yourcompany.com` (or a dedicated Gmail account owned by the company)
   - **Backup recovery account:** e.g., `frp-backup@yourcompany.com` (so losing access to one account never locks you out of fleet resets)
2. On **both** accounts:
   - Set strong, unique passwords.
   - Enable **2-Step Verification (2FA)**.
   - Set company-controlled recovery phone/email addresses.
   - Save the **email addresses, passwords, and 2FA backup codes** inside your **company password manager** (accessible only to authorized owners/IT administrators).
3. **Wait 72 hours for newly created accounts:** Google documents that newly created Google accounts may not be accepted to unlock a factory-reset Android device for up to **72 hours**.

---

## 2. Find Each Account's Numeric Google Account ID

Android's `DevicePolicyManager.setFactoryResetProtectionPolicy()` does **not** accept an email address or password — it requires the **numeric Google Account ID** (`userId`, typically 21 digits).

Repeat these steps once for the **primary** account and once for the **backup** account:

1. Open Google's official **People API `people.get` Explorer**:
   `https://developers.google.com/people/api/rest/v1/people/get`
2. In the **"Try this method"** panel:
   - Set `resourceName` to `people/me`
   - Leave `personFields` as `metadata` (or `names,emailAddresses`)
3. Click **Execute** and sign in with the **recovery Google account** (use an incognito/private browser profile so you don't accidentally copy your personal Google ID).
4. In the JSON response, find `resourceName`:
   ```json
   {
     "resourceName": "people/109876543210987654321"
   }
   ```
5. Copy **only the digits** after `people/` (e.g., `109876543210987654321`).
   - Validation rule: **10 to 30 digits**, no leading `0`, no spaces, no `people/` prefix.

> **Google Workspace tip:** If your organization uses Google Workspace, your IT admin can also fetch numeric user IDs via the Workspace Admin Directory API (`users.get`), returning the same numeric `id`.

---

## 3. Save Reusable Company Defaults in Safety Guard

1. Sign in to the Admin Web Portal with a **company `owner` account** that has **AAL2 MFA (TOTP)** enabled.
2. Open **Settings → Company Setup → Enterprise reset recovery accounts (EFRP)**.
3. Enter:
   - Primary recovery **email label** (reference only, shown to approvers) + **numeric Google Account ID**
   - Backup recovery **email label** + **numeric Google Account ID**
4. Check whether both accounts are already older than **72 hours** (if not, you can still save them and the UI will show a **72h cooldown** warning until 72 hours have passed).
5. Confirm company ownership and off-platform password storage, then click **Save company recovery defaults**.

After saving:
- Full numeric IDs are stored in the private table `corporate_private.company_recovery_accounts` (RLS enabled, all direct table access revoked from `public`, `anon`, and `authenticated`).
- The Admin UI and compliance audit log show **only** the email labels and masked endings (e.g., `••••4321`).

---

## 4. Enable EFRP on a Corporate Device (Dual-Owner Approval)

Every device policy stays **opt-in** and requires **two distinct MFA-authenticated company owners**:

1. Ensure the device meets prerequisites:
   - Assigned to an active employee with the **current employee notice accepted**.
   - Fresh device capability report (≤ 30 minutes old) showing **Device Owner = true**, **Android 11+ (API 30+)**, and **Google Play Services available**.
   - **OEM unlocking disabled** in Developer Options (**Google disables FRP if OEM unlocking is enabled**).
2. **Owner #1 (Preparer):** Open the asset's **Capabilities** tab → **Enterprise reset recovery** → check the ownership/notice confirmation → click **Prepare from company defaults** (or enter device-specific override IDs).
3. **Owner #2 (Independent Approver):** A **different** MFA-authenticated company `owner` opens the same asset, checks the reference email labels and `••••tail` endings, verifies ownership & recovery access independently, and clicks **Approve per-device policy**.
4. **Device sync:** On the next check-in, `DeviceSyncJobService` fetches `corporate_enterprise_recovery_by_token`, calls `CorporateRecoveryPolicy.reconcileApprovedPolicy(...)`, applies `setFactoryResetProtectionPolicy(...)`, sends `com.google.android.gms.auth.FRP_CONFIG_CHANGED` explicitly to `com.google.android.gms`, and reads the policy back from the OS to verify it.

---

## 5. Production Build Requirements (`corporateProductionRelease`)

Enterprise FRP reconciliation is **intentionally blocked** in `debug` and retail builds. From `android-app/build.gradle`, `corporateProductionRelease` requires:

- Permanent release signing secrets: `EMIGUARD_KEYSTORE`, `EMIGUARD_STORE_PASSWORD`, `EMIGUARD_KEY_ALIAS`, `EMIGUARD_KEY_PASSWORD`
- `EMIGUARD_PROFILE=corporate_mdm`
- `EMIGUARD_ENABLE_REAL_RESTRICTIONS=true`
- Separate production API origin (`EMIGUARD_BACKEND_URL == EMIGUARD_PRODUCTION_ORIGIN`, distinct from staging and `zemqoiraiiuchmfukirf`) + `EMIGUARD_PUBLISHABLE_KEY`
- Separate production Firebase config (`EMIGUARD_FIREBASE_PROJECT_ID`, distinct from staging)

---

## 6. Spare-Device Hardware Reset Test Checklist

Never test wipes on an employee's active phone. Test **one owned spare stock-ROM device** per model/firmware first:

1. Confirm the asset shows **`Policy reported (reset untested)`**.
2. Remember Google's behavior on fully managed devices:
   - Resetting via **Android Settings** does **not** trigger FRP.
   - Resetting via **Android Recovery Mode** (hardware keys / untrusted reset) **triggers FRP**.
3. Wipe the spare handset via **Android Recovery Mode**.
4. Reboot and step through setup:
   - Confirm Android blocks skipping setup and demands the previously synced / authorized Google account.
   - Sign in with the **primary recovery email + password** (from your password manager) and confirm setup completes.
   - (Optional) Repeat on a second test to confirm the **backup recovery email + password** also unlocks setup.
5. In the asset's **Enterprise reset recovery → Physical factory-reset test record**, log the result (`Passed` / `Failed`), reset method (`Android Recovery Mode`), Android version, model, and notes (no passwords or full account IDs).
   - Only a **`Passed`** untrusted reset (`recovery_menu` or `fastboot_wipe`) matching the active policy revision displays **`Hardware reset verified`**.

---

## 7. Permanent Release & Handover Cleanup

When permanently releasing a device:
1. Click **Disable recovery policy** (or initiate the verified permanent release workflow).
2. The device clears `setFactoryResetProtectionPolicy(admin, null)`, broadcasts `FRP_CONFIG_CHANGED` to `com.google.android.gms`, and verifies `getFactoryResetProtectionPolicy(admin) == null` **before** relinquishing Device Owner (`clearExistingPolicyBeforeRelease`).
3. Do not hand over a device until removal is verified on the device (and note that an employee's personal Google account added later triggers normal consumer FRP unless removed first).
4. Remember: `FactoryResetProtectionPolicy` cannot prevent low-level firmware flashing or unlocked-bootloader attacks — keep OEM unlocking disabled and treat each OEM/firmware version as unverified until tested on hardware.
