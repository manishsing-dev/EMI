# EMIGuard Physical Device QA Guide (`EMIA-006`, `EMIA-007`, `EMIA-021`, `EMIA-031`)

> **Mandatory Safety Rule:** Test **only** on authorized spare/lab phones using fictional customers and fictional EMI agreements. Keep `EMIGUARD_ENABLE_REAL_RESTRICTIONS=false`. **Never test restrictive policies on real customer devices.**

---

## 1. Test Prerequisites
1. Download the staging build artifact **`EMIGuard-Staging-debug.apk`** from `.github/workflows/staging-apk.yml` (or use local debug build `android-app/build/outputs/apk/debug/EMIGuard-debug.apk`).
2. Confirm staging Migration #19 is applied and `admin-web` points to staging `zemqoiraiiuchmfukirf`.
3. Create a fictional test customer, fictional device, and fictional agreement (e.g., ₹20,000 sale, ₹5,000 down, 12% flat, 6 months).
4. Record the device's **exact Manufacturer, Model, Android Version, and Firmware Build (`Build.DISPLAY`)**.

---

## 2. Step-by-Step Safe Hardware Verification Checklist

Run every check below on each target OEM family (Samsung, Google Pixel, Motorola, OnePlus, Oppo, Realme, Vivo, iQOO, Nothing, Xiaomi, Redmi, POCO, Infinix, Tecno):

| Step | Test Case | Pass Criteria | Evidence to Capture |
| --- | --- | --- | --- |
| 1 | **APK Install & Startup** | App installs cleanly; no crash; zero contacts/SMS/call-log/storage/GPS permission prompts | Screenshot of App Info → Permissions |
| 2 | **QR Enrollment Distinction** | Staff issues `device_registration`, `customer_link`, and (on factory-reset lab device) `managed_test_enrollment`; UI explicitly states commercial financing is unauthorized | Screenshot of Agreement details + Admin Compatibility panel |
| 3 | **Single-Use QR Validation** | Consuming an issued QR code succeeds once; re-scan returns already-consumed error (`23505`); wrong `qr_kind` rejected | Note/screenshot of server error |
| 4 | **Keystore Credential Storage** | Log in / link token; force-stop & reopen app; session survives encrypted without plaintext token in `shared_prefs` | Redacted test note |
| 5 | **Heartbeat & Verified State** | Trigger sync; Admin Web → Compatibility updates `verified_device_state` and `last_communication_at` separately from `requested_state` | Screenshot of both columns |
| 6 | **Emergency Access (`EMIA-006`)** | Confirm dialer can reach `112`, `100`, `108` / SOS, SMS, incoming calls, network/Wi-Fi settings, and EMIGuard support/UPI card | Video/photo on lab device |
| 7 | **Offline 72h & Reboot (`EMIA-007`)** | Enable airplane mode, reboot device, simulate network loss & server outage; confirm app recovers cleanly on reconnect and never traps user without essential access | Timestamped log/photo |
| 8 | **Application Crash & Background Rules** | Force-stop app, re-open, check OEM battery optimization caveat (One UI / HyperOS / ColorOS / Funtouch OS / XOS / HiOS) | Exact OEM setting path & note |
| 9 | **Dispute Hold & Safe Restore** | Open dispute in Admin Web → confirm restriction escalation pauses and `UNLOCK_PENDING` queues safely | Audit log row screenshot |
| 10 | **Full Repayment & Release** | Post fictional ₹15,900 payoff → confirm `UNLOCK_PENDING` → device ACK `ACKED` → `RELEASED_COMPLETED` (and `clearDeviceOwnerApp` on managed lab device) | Admin & device screenshots |

---

## 3. Recording Results in Supabase
Log each tested `(manufacturer, model, android_version, firmware_version)` in **Admin Web → Compatibility** (`public.device_compatibility_registry`, Migration #18).
PostgreSQL rejects `overall_status = 'fully_compatible'` unless:
- All 5 validations (`enrollment`, `emergency_access`, `offline_recovery`, `safe_restoration`, `permanent_release`) = **`pass`**
- `authorization_status` = **`authorized_pilot`**
- `last_tested_at` date is populated
- `test_evidence` reference text is non-empty
