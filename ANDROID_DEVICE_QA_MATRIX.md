# EMIGuard Universal Android Physical QA Matrix (`EMIA-006`, `EMIA-021`)

> **Safety Rule:** Run ONLY on authorized spare/lab test hardware with fictional agreements. Keep `EMIGUARD_ENABLE_REAL_RESTRICTIONS=false` until official financing program authorization and independent legal review (`EMIA-010`, `EMIA-025`) are documented. **Never mark an untested device as `fully_compatible`.**

## All 14 Target Manufacturers

| # | Manufacturer | OS Versions | Install & Enroll | Auth & Recovery | Keystore Migration | Emergency (`112/100/108`) & SMS | Support & UPI | Offline 72h & Restart | Crash & Firmware Update | Battery & Sync | Release (`clearDeviceOwnerApp`) | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Samsung | Android 14–16 | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending | **Pending hardware** |
| 2 | Google Pixel | Android 14–16 | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending | **Pending hardware** |
| 3 | Motorola | Android 14–16 | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending | **Pending hardware** |
| 4 | OnePlus | Android 14–16 | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending | **Pending hardware** |
| 5 | Oppo | Android 14–16 | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending | **Pending hardware** |
| 6 | Realme | Android 14–16 | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending | **Pending hardware** |
| 7 | Vivo | Android 14–16 | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending | **Pending hardware** |
| 8 | iQOO | Android 14–16 | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending | **Pending hardware** |
| 9 | Nothing | Android 14–16 | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending | **Pending hardware** |
| 10 | Xiaomi | Android 14–16 | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending | **Pending hardware** |
| 11 | Redmi | Android 14–16 | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending | **Pending hardware** |
| 12 | POCO | Android 14–16 | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending | **Pending hardware** |
| 13 | Infinix | Android 14–16 | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending | **Pending hardware** |
| 14 | Tecno | Android 14–16 | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending | **Pending hardware** |

## Evidence Recording Workflow
Log each completed physical test in **Admin Web → Compatibility** (backed by `public.device_compatibility_registry`, Migration #18). PostgreSQL automatically blocks `overall_status = 'fully_compatible'` unless **all 5 validations = `pass`**, **`authorization_status = 'authorized_pilot'`**, **`last_tested_at`**, and **`test_evidence`** are recorded.
