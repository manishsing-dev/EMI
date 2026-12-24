# Safety Guard — Additional Features & Permissions Tracker

> **Scope:** Corporate-owned sales devices (`corporate_mdm` on `main` / `feat/company-mdm-safety-guard`). `legacy` remains completely untouched.
> **Privacy boundary:** No call recording, SMS/WhatsApp reading, contacts, personal photos/videos, banking/OTP monitoring, camera/mic surveillance, screen monitoring, keylogging, or continuous GPS tracking.

## Summary Table

| Group | Feature IDs | Final Status | Backend | Android | External Dependency / Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Security** | `SEC-01`, `SEC-04`, `SEC-05`, `SEC-06`, `SEC-07`, `SEC-12` | Implemented (HW verify pending) | `corporate_device_health_history`, `device_report_health_by_token()` | `DeviceHealthCollector.kt` (`KeyguardManager`, `DPM.storageEncryptionStatus`, `Build.TAGS`, `Build.VERSION.*`) | Full root attestation requires Play Integrity API |
| **Security** | `SEC-02`, `SEC-03` | Implemented (HW verify pending) | `corporate_device_policies` (`password_min_length`) | `DeviceControlManager.applyCorporatePolicies()` | Screen timeout uses `setMaximumTimeToLock` (Device Owner) |
| **Security** | `SEC-08`, `SEC-09`, `SEC-10`, `SEC-11` | Partially implemented | `SEC-11` credential revocation already implemented (`device_enrollment_tokens.revoked_at`); `update_available` column ready | `DeviceHealthCollector.kt` | `SEC-08/09` full OTA scheduling requires `SystemUpdatePolicy` / AMAPI |
| **Device Health** | `DEV-01..DEV-20` | Implemented (HW verify pending) | `corporate_device_health_history`, `device_report_health_by_token()` | `DeviceHealthCollector.kt` (`Build.*`, `BatteryManager`, `StatFs`) | `DEV-18` update check requires Play/OEM/AMAPI |
| **Photos & Branding** | `EMP-01..EMP-14` | Partially implemented | Private bucket `corporate-media` + `aal2` shop-prefix RLS + `corporate_company_settings` + `corporate_employees.photo_path` | Pending signed-URL image rendering | Upload UI & canvas signature exist in `corporate-onboarding-wizard.tsx`; cropping/compression pending |
| **Corporate Apps** | `APP-01..APP-12` | Externally blocked | `corporate_managed_apps` (`status = 'awaiting_google_enterprise'`) | `DeviceControlManager` supports blocklist suspend | Requires Google Android Enterprise + Android Management API |
| **Corporate Permissions** | `PER-01..PER-10` | Partially implemented | `corporate_device_policies` | `DeviceControlManager.applyCorporatePolicies()` | `PER-05/06/09/10` (enterprise Wi-Fi/VPN/certs/work profile) require Managed Config / AMAPI |
| **Asset Recovery** | `REC-01..REC-03`, `REC-05`, `REC-06`, `REC-08..REC-12` | Implemented (HW verify pending) | `corporate_recovery_incidents`, `corporate_report_recovery_incident()`, `corporate_resolve_recovery_incident()`, audit log | `DeviceControlManager`, `DevicePolicyEngine` (`112`/`100`/`108` always allowed) | `REC-04` official Lost Mode requires AMAPI; `REC-07` foreground consent only |
| **Policy Management** | `POL-01..POL-19` | Partially implemented | `corporate_device_policies` + `corporate_policy_versions` (`default`, `branch`, `department`, `device`) | `DeviceControlManager.applyCorporatePolicies()` | Conflict detection / rollback UI pending |
| **Command Reliability** | `CMD-01..CMD-14` | Already implemented | `device_commands`, `device_control_commands`, `issue_device_control_command()`, `device_ack_command()` | `DeviceSyncJobService.kt` (`last_applied_cmd_seq`, ACK-only confirmation) | Never displays success before phone confirms |
| **Consent & Transparency** | `CON-01..CON-12` | Partially implemented | `corporate_consent_versions`, `corporate_consent_acceptances`, `corporate_accept_consent_by_token()` | Company-managed disclosure notice in `EmiCustomerApp.kt` | Agreement export & reassignment cleanup UI wiring pending |
