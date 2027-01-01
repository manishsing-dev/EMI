# EMIGuard

Self-owned, **RBI-2026 compliant** retail smartphone EMI management and Android Enterprise Device Owner (DPC) platform — **zero third-party device-lock SaaS dependencies** and **zero prohibited personal data collection** (no contacts, photos, SMS reading, call logs, or GPS location).

## Architecture

- **`admin-web/`** — React 19 + strict TypeScript + Vite staff portal: Dashboard, Customers & KYC (`KYC-01` SHA-256 metadata + review), Dual-IMEI Inventory & Signed Handovers (`INV-01`), Agreements & downloadable **KFS/Agreement PDFs with SHA-256 hashes** (`AGR-01`), Cash/UPI/Bank Transfer collections, Disputes, **Device control centre** (8-state RBI-2026 machine, 8 AM–7 PM IST reminder guard, 1-hour SLA watchdog with ₹250/hr compensation cap, QR provisioning payload + enrollment tokens, immutable Audit Log CSV/PDF export), and **GRO/UPI Settings**.
- **`android-app/`** — Single native Kotlin + Compose app (`in.emiguard.portal`, English/Hindi/Gujarati) combining Customer Portal (live balance, **UPI Pay Now**, **KFS/Receipt downloads**, **Raise Dispute**, **GRO contact card**, `112`/`100`/`108` emergency dialers) + Retailer enrollment + self-owned **Device Owner DPC** (`EmiguardDeviceAdminReceiver`, `DevicePolicyEngine`, `DeviceControlManager`, `DeviceSyncJobService` via built-in `JobScheduler`).
- **`customer-web/`** — Offline browser viewer for exported JSON statement snapshots.
- **`supabase/migrations/`** — 13 ordered PostgreSQL migrations with strict RLS, AAL2 MFA enforcement, SHA-256 immutable documents, append-only `compliance_audit_logs`, and database-enforced RBI-2026 guardrails.
- **`scripts/compute-apk-checksum.mjs`** — Helper to compute URL-safe Base64 SHA-256 checksums for Android Enterprise QR provisioning.

## Quick Commands

```powershell
# Setup (Node 24)
npm ci

# Run local demo (synthetic PGlite browser DB)
npm run demo

# Run all unit + embedded PostgreSQL RLS/RBI-2026 integration tests
npm test

# Optional: run nine isolated corporate admin UI browser fixtures
# Uses a locally installed Playwright Chromium; alternatively set EMI_CHROMIUM_PATH.
npm run test:corporate:browser

# Type-check and build web apps
npm run build

# Run browser E2E regression suite (Edge + Playwright)
npm run test:browser

# Build & lint Android app (JDK 17, Android SDK 36)
.\android-app\gradlew.bat -p android-app assembleDebug lintDebug testDebugUnitTest --offline

# Compute QR provisioning checksum for a signed APK
node scripts/compute-apk-checksum.mjs android-app/build/outputs/apk/debug/EMIGuard-debug.apk
```

## Documentation

- [Supabase Migration Guide (Run Order & SQL Editor Steps)](SUPABASE_MIGRATION_GUIDE.md)
- [QR Provisioning & Operations Runbook](QR_PROVISIONING_GUIDE.md)
- [Self-Managed DPC Guide](docs/SELF_MANAGED_DPC_GUIDE.md)
- [Supabase Staging Setup](docs/SUPABASE.md)
- [Device Financing Feasibility](docs/DEVICE_FINANCING_FEASIBILITY.md)
- [Android Installation Guide](docs/ANDROID_INSTALLATION_GUIDE.md)

## Security & Release Notes

- Copy `.env.example` to ignored `.env.local` with **publishable keys only** — never commit service-role keys, signing keystores, or bot tokens.
- Keep live lending gated on qualified legal review (exact RBI circular clauses, state Money Lending Act licensing, DPDP Act notices) and separate production HTTPS infrastructure (`OPS-01`, `OPS-02`, `GOV-01`).
