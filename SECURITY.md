# EMIGuard Security & Privacy Controls

## Authentication & Authorization
- **Staff (`admin-web`):** Supabase Email + Password (≥12 chars) + mandatory TOTP MFA (`aal2`) before any shop data loads.
- **Role-Based Access (`members.role`):**
  - `owner`: full shop config, staff management, sales, reversals, disputes, KYC review, guarantors, device control commands.
  - `cashier`: read accounts, collect payments, lookup customers by phone, guarantor overview.
  - `clerk`: read/add inventory and check device IMEI/serial collisions only.
- **Borrower Portal (`customer-web` & Android):**
  - Token-scoped read/sync via `verify_device_caller(p_agreement, p_enrollment_token)` (SHA-256 hashed in `emilock_private.device_enrollment_tokens`, 7-day expiry).
  - Optional verified email/password linking via `emilock_private.customer_accounts`.
- **Guarantor Portal:** Verified email + TOTP `aal2` invite (24h expiry); read-only, zero raw phone/IMEI/device controls.

## Data Masking & Storage
- Raw `customers.phone`, `devices.serial`, `devices.imei1`, `devices.imei2`, and `guarantors.phone` have `SELECT` revoked from `authenticated` and `anon`; only `*_tail` generated columns are readable.
- Private KYC files live in the `kyc-private` bucket (PDF/JPG/PNG ≤ 5 MB) with SHA-256 integrity metadata in `public.kyc_documents`.
- Financial documents (`financial_documents`) and compliance audit logs (`compliance_audit_logs`) are append-only via `prevent_mutation()` triggers.

## Device & Privacy Boundaries
- `android-app/src/main/AndroidManifest.xml` declares: `INTERNET`, `ACCESS_NETWORK_STATE`, `RECEIVE_BOOT_COMPLETED`, `POST_NOTIFICATIONS`, `CAMERA` (`required=false`), `VIBRATE`, `ACCESS_COARSE_LOCATION`, and `ACCESS_FINE_LOCATION` (plus FCM merged `WAKE_LOCK`/`C2DM RECEIVE`).
- Zero permissions for contacts, SMS, call logs, photos, external storage, or `ACCESS_BACKGROUND_LOCATION`.
- Remote recovery location is **disabled by default** and requires explicit recorded customer opt-in (`location_consent_at` in PostgreSQL and `location_sharing_opt_in` on Android).
- `android:allowBackup="false"` and `android:usesCleartextTraffic="false"`.
- **Default-off safety gate:** `BuildConfig.ENABLE_REAL_RESTRICTIONS` defaults to `false` in debug/staging builds, and customer diagnostics are strictly read-only.
- **Offline emergency unlock:** Per-loan daily-rotating HMAC-SHA256 code derived from the loan's `enrollment_token` (no hardcoded master passwords).

## Secrets
- Frontend builds accept **only** `VITE_SUPABASE_URL` (HTTPS) and `VITE_SUPABASE_PUBLISHABLE_KEY` (`sb_publishable_*`).
- Never expose `service_role` keys, bot tokens, or signing passwords in source control.
