# Safety Guard — Node.js + Express + MongoDB Backend

Standalone replacement backend in `backend/` only. Existing `admin-web/`, `android-app/`, and `supabase/` code is **untouched**.

## Supabase → Express Endpoint Parity Table

| Supabase Feature | Express Endpoint (`backend/src/`) | Status |
|---|---|---|
| Auth (`auth.users` signup/login) | `POST /api/v1/auth/signup`, `POST /api/v1/auth/login` | Done (not yet tested vs live MongoDB) |
| TOTP MFA (`aal2`) | `/api/v1/auth/mfa/enroll`, `/api/v1/auth/mfa/verify` | Missing |
| Platform Super Admin (`emilock_private.platform_admins`, `corporate_platform_*`) | `GET /api/v1/platform/overview`, `GET /api/v1/platform/companies`, `PATCH /api/v1/platform/companies/:id/state`, `POST /api/v1/platform/companies/:id/licenses` | Done (not yet tested vs live MongoDB) |
| Company Applications (`corporate_submit_*`, `corporate_review_*`) | `POST /api/v1/applications`, `GET /api/v1/applications`, `PATCH /api/v1/applications/:id/review` | Done (not yet tested vs live MongoDB) |
| Employees (`corporate_employees`) | `GET /api/v1/companies/:companyId/employees`, `POST /api/v1/companies/:companyId/employees` | Done (not yet tested vs live MongoDB) |
| Devices / Assets (`devices`, `corporate_assets`) | `GET /api/v1/companies/:companyId/devices`, `POST /api/v1/companies/:companyId/devices` | Done (not yet tested vs live MongoDB) |
| Device Commands (`device_commands`) | `POST /api/v1/companies/:companyId/commands`, `GET /api/v1/device/commands`, `POST /api/v1/device/commands/:commandId/ack` | Done (not yet tested vs live MongoDB) |
| Heartbeat & Location | `POST /api/v1/device/heartbeat` | Done (not yet tested vs live MongoDB) |
| Health History (`device_report_health_by_token`) | `POST /api/v1/device/health`, `GET /api/v1/companies/:companyId/devices/:deviceId/health` | Done (not yet tested vs live MongoDB) |
| Recovery Incidents (`corporate_*_recovery_incident`) | `POST /api/v1/companies/:companyId/recovery` | Done (not yet tested vs live MongoDB) |
| Offline Recovery Code (`sign-restore-code`, Ed25519) | `POST /api/v1/companies/:companyId/devices/:deviceId/restore-code` | Done (not yet tested vs live MongoDB) |
| Disclosures / Consent | `GET /api/v1/companies/:companyId/disclosures`, `POST /api/v1/companies/:companyId/disclosures` | Done (not yet tested vs live MongoDB) |
| Support Cases | `GET /api/v1/companies/:companyId/support-cases`, `POST /api/v1/companies/:companyId/support-cases` | Done (not yet tested vs live MongoDB) |
| Cloudflare R2 Media Upload (photos, logos, signatures) | `services/storage.ts` config + `buildMediaKey()` | Done (presigned URL signing pending AWS SDK install, not tested) |
| Agreements / EMI / Payments ledger | `models/finance.ts`, `GET/POST /api/v1/companies/:companyId/agreements`, `POST .../payments` | Done (not tested vs live MongoDB) |
| TOTP MFA (`aal2`) | `services/mfa.ts` (RFC 6238 pure Node `crypto`) | Done (route wiring & live test pending) |
| FCM Push Wake Sender | `services/fcm.ts` (env-only HTTP v1 wake hint helper) | Done (not tested vs live Firebase) |
| Rate Limiting & Audit Log Middleware | `middleware/security.ts`, `AuditLog` model, `GET .../audit-logs` | Done (not tested vs live MongoDB) |
| Automated Tests (login, roles, tenant isolation) | Pending local MongoDB instance | Not run (no MongoDB running in sandbox) |
