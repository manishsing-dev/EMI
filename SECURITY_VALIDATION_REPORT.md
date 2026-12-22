# EMIGuard Security Validation Report (`SEC-01–03`, `KYC-01`, `EMIA-022`)

## Verified Controls (Automated + Live Staging `zemqoiraiiuchmfukirf`)
- **Row-Level Security:** **13/13** audited tables live with `rowsecurity = true` (`device_control_notices`, `device_control_commands`, `device_management_status`, `device_handovers`, `kyc_documents`, `compliance_audit_logs`, `device_commands`, `device_heartbeats`, `device_sla_events`, `guarantors`, `agreement_guarantors`, `device_compatibility_registry`, `emilock_private.enrollment_qr_sessions`).
- **PII Column Masking:** Live staging confirmed `has_column_privilege('authenticated', 'public.devices', 'imei1', 'SELECT') = false` and `imei1_tail = true`.
- **MFA & Role Enforcement:** `owner` mutations require `aal2`; `cashier` blocked from reversals/staff changes; `clerk` blocked from sales/collections (`42501`); `anon` denied on staff/overview RPCs (`42501`).
- **Private KYC Bucket (`KYC-01`):** `kyc-private` bucket MFA-gated, non-public; cross-shop access blocked (`tests/auth.mjs`).
- **QR & Token Hygiene:** Raw session codes hashed via SHA-256 (`code_sha256`); customer link tokens placed strictly in URL **hash fragment** (`#loan=...&token=...`) and scrubbed immediately on load.
- **Android Keystore Storage:** Enrollment tokens and customer access/refresh tokens encrypted with **AndroidKeyStore AES-256-GCM** (`SecureDpcStore.kt`); zero plaintext tokens persisted; wiped automatically on logout or revoked refresh token.
- **Android Manifest Privacy:** Only `INTERNET`, `ACCESS_NETWORK_STATE`, `RECEIVE_BOOT_COMPLETED`, and `POST_NOTIFICATIONS`. Zero contacts, SMS, call logs, photos, storage, or GPS permissions.
- **Commercial Restriction Gate:** `BuildConfig.ENABLE_REAL_RESTRICTIONS = false` in all builds.
- **Secret Scanning:** `.github/workflows/staging-apk.yml` fails the build if `sb_secret_`, `service_role` JWTs, or Telegram bot tokens appear in source files.
