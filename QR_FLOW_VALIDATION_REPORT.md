# EMIGuard QR Flow Validation Report (`EMIA-032`, `EMIA-033`, `EMIA-034`)

## Root Causes Found & Fixed
1. **Prefix / Purpose Confusion (`EMIA-032`):** Previously `admin-web/src/modules/devices/pages/new-sale-wizard.tsx` rendered an unpersisted `EMIGUARD:ENROLL:1:<shortRef>` code before save, while `enrollment-scan.tsx` expects `EMIGUARD:REG:1:<uuid>`, and customer linking uses a URL hash fragment (`#loan=<id>&token=<token>`).
2. **Premature Status Claim (`EMIA-034`):** Step 3 previously defaulted `enrollmentStatus` to `"qr_generated"` **before** the agreement was persisted in PostgreSQL, causing saved agreements to display `"QR Generated"` before any QR session was issued.
3. **Unverified Compliance Copy:** Step 3 previously displayed `"RBI-2026 compliant DPC"` on a pre-save draft screen.

## Corrections Implemented
- **`admin-web/src/shared/lib/sale-utils.ts`:**
  - Added `parseQrPayloadKind()` distinguishing **`device_registration_reference`**, **`internal_enrollment_reference`**, **`customer_account_link`**, **`managed_test_provisioning`**, and **`unknown`**.
  - Added `buildCustomerLinkUrl()` producing clean hash-fragment links (`.../customer-web/#loan=...&token=...`) so tokens never appear in query parameters or HTTP server logs.
- **`admin-web/src/modules/devices/pages/new-sale-wizard.tsx`:**
  - Default `enrollmentStatus` changed from `"qr_generated"` → **`"pending_scan"`** unless pre-linked to a real Android registration.
  - Step 3 explicitly labeled **"Internal Reference (Pre-Save Only) — Not active until agreement is saved"** with all **4 separate QR tracks** documented honestly.
- **`admin-web/main.tsx` (`Agreement details`):**
  - Wired **"Issue single-use linking session (24h)"** directly to Migration #19 RPC `workspace.deviceRegistry.issueQrSession(current.id, "customer_link", 1440)`.
  - Replaced raw inline URL string concatenation with `buildCustomerLinkUrl()`.
- **Regression tests (`tests/sale-utils.test.ts` + `tests/auth.mjs`):**
  - Round-trip `jsQR` decode test verifies actual `buildCustomerLinkUrl()` output & rejects unknown payloads.
  - `tests/auth.mjs` now explicitly asserts saved agreement stays **`"Pending Scan"`** until a real post-save QR session is issued!

## Remaining Verification
- Physical spare-device camera scan across Android OEMs (`EMIA-033`, `EMIA-021`, `EMIA-031`) remains open pending test hardware.
