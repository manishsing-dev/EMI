# EMIGuard Physical Android Device QA Matrix (`EMIA-006`, `EMIA-021`)

> **Safety Rule:** Run ONLY on authorized spare/lab test devices with fictional agreements. Keep `EMIGUARD_ENABLE_REAL_RESTRICTIONS=false` until official financing program approval and independent legal signoff (`EMIA-010`, `EMIA-025`) are documented.

## Target Manufacturer Matrix

| OEM / Family | OS Version | Auth & Recovery | Keystore Migration (`EMIA-009`) | Emergency Dial (`112/100/108`) & SMS | UPI App & IME Usable | 72h Offline Auto-Unlock (`EMIA-007`) | Release (`clearDeviceOwnerApp`) | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Samsung (One UI) | Android 13–15 | Pending | Pending | Pending | Pending | Pending | Pending | **Pending hardware** |
| Xiaomi / Redmi (HyperOS / MIUI) | Android 13–15 | Pending | Pending | Pending | Pending | Pending | Pending | **Pending hardware** |
| Realme (Realme UI) | Android 13–15 | Pending | Pending | Pending | Pending | Pending | Pending | **Pending hardware** |
| Oppo (ColorOS) | Android 13–15 | Pending | Pending | Pending | Pending | Pending | Pending | **Pending hardware** |
| Vivo (Funtouch OS) | Android 13–15 | Pending | Pending | Pending | Pending | Pending | Pending | **Pending hardware** |
| Motorola (MyUX / Hello UI) | Android 13–15 | Pending | Pending | Pending | Pending | Pending | Pending | **Pending hardware** |
| Google Pixel | Android 14–16 | Pending | Pending | Pending | Pending | Pending | Pending | **Pending hardware** |

## Required Physical Test Evidence Per Device
1. **Provisioning & Keystore:** Confirm `emiguard_dpc` stores `enc_enrollment_token_v1` (not plaintext `enrollment_token`) and survives app restart.
2. **Offline Safety:** Airplane mode > 72h (or lab clock advance) triggers automatic unlock without requiring internet.
3. **Essential Access:** Dial `112`, incoming call, incoming SMS, default keyboard (IME), Wi-Fi settings, and at least one UPI app remain accessible in every state.
4. **OEM Background Killers:** Verify Xiaomi/Oppo/Vivo battery optimizations do not permanently kill `DeviceSyncJobService` (15-min periodic `JobScheduler`).
5. **Release Confirmation:** Confirm Settings shows Device Owner **removed** after `RELEASE_DEVICE` command and only then does backend transition `UNLOCK_PENDING → RELEASED_COMPLETED`.
