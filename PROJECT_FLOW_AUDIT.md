# EMIGuard — End-to-End Project Flow, Architecture & Implementation Audit

> **Audit Basis:** Generated directly from the repository state at commit **`daae6f3`** (`main`), inspecting `admin-web/`, `customer-web/`, `android-app/`, `supabase/migrations/` (15 SQL migrations), `scripts/`, `.github/workflows/static.yml`, and `tests/`. No external claims or unverified guesses are included.

---

## 1. Executive Progress Overview

EMIGuard is a self-owned, RBI-2026–aligned smartphone EMI financing ledger and Android Enterprise Device Owner (DPC) platform backed by Supabase (PostgreSQL + Auth + Storage + RLS). There are **zero third-party device-lock SaaS dependencies**.

| Module | Status | Evidence / Primary Files | Notes |
| --- | --- | --- | --- |
| **Core EMI Ledger & Amortization** | `Done` | `supabase/migrations/20261220160209_core.sql`, `20261220160211_staff_access.sql`, `admin-web/main.tsx`, `admin-web/src/shared/types/model.ts` | Flat & Reducing schedules (`schedule()`), immutable agreements, append-only `entries`, reversal chain (`undo`), dispute collection holds. Verified in PGlite (`tests/core.test.ts`). |
| **New Sale 4-Step Wizard (Ad-hoc + Inventory)** | `Done` (DB migration pending on live Supabase) | `admin-web/src/modules/devices/pages/new-sale-wizard.tsx`, `admin-web/src/shared/lib/sale-utils.ts`, `admin-web/src/shared/lib/qr-encoder.ts`, `admin-web/src/shared/components/qr-code.tsx`, `supabase/migrations/20261222110000_new_sale_ad_hoc.sql` | Refactored in `daae6f3`. Supports returning-customer lookup by phone, unlisted `ad_hoc_sale` devices, Luhn IMEI checks + supervisor override, collision pre-check, always-visible Enrollment QR step, and atomic `complete_new_sale` RPC. **Migration #15 must still be applied to live Supabase staging.** |
| **Customer Lookup & Profile Creation** | `Done` (DB migration pending on live Supabase) | `supabase/migrations/20261222110000_new_sale_ad_hoc.sql`, `admin-web/src/modules/devices/pages/new-sale-wizard.tsx` | Debounced normalized 10-digit Indian phone lookup (`lookup_customer_by_phone`), returning banner, `Use existing` / `Edit profile info` / `Use as new`. Raw `phone` stays `SELECT`-revoked from `authenticated`. |
| **Inventory & Dual-IMEI Registry** | `Done` | `supabase/migrations/20261222080000_full_platform_phase1_phase2.sql`, `admin-web/main.tsx` | Supports `brand`, `model`, `serial`, `imei1`, `imei2`, `purchase_price`, `down_payment`, masked tails, `source` (`inventory` \| `ad_hoc_sale`), signed handover checklist (`device_handovers`), and zero-balance returns. |
| **Private KYC Storage & Review** | `Done` | `supabase/migrations/20261220161000_private_records.sql`, `20261222080000_full_platform_phase1_phase2.sql`, `admin-web/src/modules/documents/pages/documents.tsx` | Private `kyc-private` bucket (PDF/JPG/PNG ≤ 5 MB), SHA-256 hash stored in `kyc_documents`, owner verify/reject workflow. |
| **Immutable KFS / Agreement / Receipt Records** | `Done` | `supabase/migrations/20261222080000_full_platform_phase1_phase2.sql`, `admin-web/src/shared/lib/pdf.ts`, `admin-web/src/modules/documents/pages/documents.tsx` | `financial_documents` stores immutable JSON payloads + `sha256_hex` (`prevent_mutation()` trigger). Client generates downloadable PDFs via `buildPdfBlob()`. |
| **Staff Auth, MFA & RBAC** | `Done` | `admin-web/src/modules/auth/pages/auth.tsx`, `admin-web/src/modules/staff/pages/staff.tsx`, `supabase/migrations/20261220160211_staff_access.sql`, `20261220160346_verified_onboarding.sql` | Strict AAL2 TOTP MFA required before any shop data loads. Roles: `owner`, `cashier`, `clerk`. Owner-verified invitation onboarding via `emilock_private.pending_owners`. |
| **Guarantors & Read-Only Guarantor Portal** | `Done` (DB migration pending on live Supabase if not yet run) | `supabase/migrations/20261222103000_guarantors.sql`, `admin-web/src/modules/guarantors/pages/guarantors.tsx`, `admin-web/src/modules/guarantors/pages/guarantor-portal.tsx`, `admin-web/src/modules/auth/pages/auth.tsx` | Masked guarantor phone (`phone_tail`), multi-device linking (`agreement_guarantors`), verified 24h email invites, read-only dashboard routed in `auth.tsx`. |
| **RBI-2026 Restriction State Machine & SLA Engine** | `Done` | `supabase/migrations/20261222070000_device_financing_controls.sql`, `20261222080000_full_platform_phase1_phase2.sql`, `admin-web/src/modules/devices/pages/device-financing.tsx` | 30/60 DPD hard SQL guards, 7-day advance notice for full lock, dispute hold auto-unlock, 8 AM–7 PM IST reminder window, `device_commands`, `device_heartbeats`, `device_sla_events` (₹250/hr capped at principal), immutable `compliance_audit_logs`. |
| **Android Enterprise DPC App (`in.emiguard.portal`)** | `Partial` | `android-app/src/main/java/in/emiguard/portal/*.kt`, `android-app/src/main/AndroidManifest.xml` | Compiles cleanly with zero prohibited permissions (`INTERNET`, `ACCESS_NETWORK_STATE`, `RECEIVE_BOOT_COMPLETED`, `POST_NOTIFICATIONS` only). Enforces Device Owner policies, IME exclusion, 72h dead-man's switch, and HMAC emergency unlock. **Gap:** background sync RPCs in `PortalRepository.kt` require a signed-in customer JWT (`session?.access`), so an un-signed-in QR-provisioned device cannot autonomously poll commands yet; `testDebugUnitTest` has `NO-SOURCE`. |
| **QR Provisioning (Full Android Enterprise JSON)** | `Partial` | `admin-web/src/modules/devices/pages/new-sale-wizard.tsx` (Step 3), `admin-web/src/modules/devices/pages/device-financing.tsx` (`showQr`), `scripts/compute-apk-checksum.mjs` | Two separate QR flows exist (see §2.3). Step 3 of New Sale renders a crisp scannable SVG of a short session reference (`EMIGUARD:ENROLL:1:<id>`), **not** the full Android Enterprise JSON. `device-financing.tsx` builds the real `EXTRA_PROVISIONING_*` JSON as copyable text only (requires manual APK URL, SHA-256 checksum, and HTTPS API base). |
| **Customer Account Provisioning** | `Partial` | `supabase/migrations/20261220161400_retail_enrollment.sql`, `admin-web/main.tsx`, `android-app/.../CustomerActivity.kt` | Manual email invite only (`invite_customer`, 24h TTL). No auto-account creation during New Sale; customer must separately sign up on Android, verify email, and sign in to trigger `claim_customer_access()`. |
| **Customer Web Portal (`customer-web/`)** | `Broken/Hidden` (Demo-only) | `customer-web/index.html`, `customer-web/portal.tsx` | Offline static JSON viewer expecting `format: "EMIGuard-demo-1"`. Does **not** connect to Supabase Auth or live statements. |
| **Live Payment Gateway & UPI Collection** | `Missing` (Intentional per shop workflow) | `admin-web/src/modules/settings/pages/compliance-settings.tsx`, `admin-web/main.tsx` | UPI VPA (`shops.upi_vpa`) is stored as configuration only. Payments (`cash`, `upi`, `bank_transfer`) are recorded manually by staff. No payment gateway, webhook, or UPI QR image display is implemented. |
| **Shop Location / Find-Device Helpers** | `Missing` | — | Not yet implemented (intentionally zero background GPS tracking for privacy/RBI-2026 compliance). |
| **GitHub Pages CI/CD Deployment** | `Done` | `.github/workflows/static.yml`, `vite.config.ts` | Node 24 build with `tsc --noEmit && vite build --base=/EMI/`, uploads `./dist` with zero demo fallback. Shows *"Supabase setup required"* if `VITE_SUPABASE_URL` / `VITE_SUPABASE_PUBLISHABLE_KEY` are missing. |
| **Telegram APK Distribution Script** | `Done` | `scripts/send-apk-telegram.mjs` | Zero hardcoded secrets; reads bot token & chat ID from environment variables. |

---

## 2. End-to-End User & Staff Flows

```mermaid
flowchart TD
    Staff["Staff Browser (admin-web)"] --> Auth["Auth.tsx (Email + Password + TOTP AAL2)"]
    Auth -->|"members row"| Dash["App Dashboard (main.tsx)"]
    Auth -->|"no members, guarantor invite"| GP["GuarantorPortal (read-only)"]
    Dash --> NewSale["NewSaleWizard (4 steps)"]
    NewSale -->|"Step 1"| Lookup["lookup_customer_by_phone"]
    NewSale -->|"Step 2"| DevCheck["check_device_identifiers (or Inventory)"]
    NewSale -->|"Step 3"| EnrollQR["SVG QR: EMIGUARD:ENROLL:1:..."]
    NewSale -->|"Step 4"| Save["complete_new_sale (atomic)"]
    Save --> Agree["Agreement details modal"]
    Dash --> Inv["Inventory → Open Android registration"]
    Inv -->|"scans EMIGUARD:REG:1:uuid"| NewSale
    Dash --> DF["Device financing (device-financing.tsx)"]
    DF -->|"JSON payload + 1-time token"| Droid["Android DPC (in.emiguard.portal)"]
    Droid -->|"Customer signs in with email/pwd"| CustSync["PortalRepository RPCs"]
```

### 2.1 New Sale (Inventory-Backed vs. Ad-Hoc / Unlisted Device)
Entry point: **New sale** button in [main.tsx](file:///d:/Project%20Repos/EMI/admin-web/main.tsx) opens `<NewSaleWizard />` ([new-sale-wizard.tsx](file:///d:/Project%20Repos/EMI/admin-web/src/modules/devices/pages/new-sale-wizard.tsx)) inside `<dialog className="wizard-dialog">` (bypassing the outer `<form onSubmit={submit}>`).

1. **Step 1 — Customer Lookup & Entry:**
   - Typing a mobile number triggers a 400ms debounced call (plus manual **Search** button) to `normalizeIndianPhone()` → `workspace.sales.lookupCustomer()` (hosted RPC `lookup_customer_by_phone`) or local `customers` array match (demo mode).
   - **Returning match:** Displays **Returning Customer Found** card (`total_loans`, `active_loans`, `last_agreement_date`, masked `phone_tail`) with three options:
     - `Use existing` (links existing `customer_id`, locks all fields).
     - `Edit profile info` (`customerMode = "update_profile"`, unlocks only `email`, `address`, `notes`; locks `name` and `phone` so historical signer records are never mutated).
     - `Use as new` (clears match so staff can intentionally enter another customer).
   - **No match:** Keeps form ready for new customer creation (`customerMode = "new"`, requires consent checkbox).
2. **Step 2 — Device Capture (`inventory` vs. `ad_hoc_sale`):**
   - Toggle between **From inventory** and **Unlisted device (ad-hoc sale)**. **Auto-defaults to `ad_hoc_sale` if `stock.length === 0`.**
   - *Inventory path:* Dropdown of unsold devices in the active branch.
   - *Ad-hoc path:* Camera QR/barcode scanner (dynamic `import("jsqr")` + native `BarcodeDetector` when available) with graceful error fallback + manual text paste box parsed by `parseDeviceScanPayload()` ([sale-utils.ts](file:///d:/Project%20Repos/EMI/admin-web/src/shared/lib/sale-utils.ts)). Captures `brand`, `model`, `serial`, `branch`, `imei1`, `imei2`.
   - Live Luhn checksum pill (`isValidImeiLuhn`) + optional **Supervisor override** checkbox requiring ≥ 5-character reason (stored in `agreements.imei_override_reason` and audited).
   - Live 350ms debounced `check_device_identifiers` pre-check:
     - `none` → auto-creates `public.devices` row with `source = 'ad_hoc_sale'` on save.
     - `available_inventory` → attaches seamlessly to existing unsold inventory row (`source` returned as `'inventory'`).
     - `duplicate_sold` → hard red banner blocking checkout (`23505` enforced at DB level too).
3. **Step 3 — Enrollment / Lock Permission QR (Always Visible):**
   - Renders compact reference `EMIGUARD:ENROLL:1:<short-id>` as a `184×184px` `<QrCodeSvg />` + **Copy code** button + 6-tap / `adb shell dpm set-device-owner` instructions.
   - Tracks explicit state via `canTransitionEnrollment()`: `pending_scan` → `qr_generated` → `device_enrolled` → `verified` → `failed_or_skipped_with_reason` (requires ≥ 3-char note; allows retry back to `qr_generated`).
   - Checkbox (hosted mode, default ON) to issue a 7-day one-time provisioning token on save (`p_issue_token = true`).
4. **Step 4 — Review & Atomic Save:**
   - Displays summary card (Customer + Device + `ad_hoc_sale`/`inventory` + Enrollment Status), editable EMI terms (`price`, `deposit`, `fee`, `rate`, `Flat`/`Reducing`, `months`, `firstDue`), live quote preview via `execute("quote", ...)`, exact typed `signer` match, and 2 required checkboxes.
   - Calls `workspace.sales.completeNewSale(...)` (hosted atomic transaction `complete_new_sale`) or sequential demo inserts (`customer` → `device` → `sale`).
   - On success, refreshes snapshot and opens **Agreement details** displaying `device_source`, masked IMEI tails, `enrollment_status` pill, one-time token banner (if issued), and owner `Update status` editor.

### 2.2 Customer Lookup & Profile Creation
Two separate entry paths exist:
- **Standalone Customers page:** `Add customer` modal in `main.tsx` calls `execute("customer", [shop, name, phone])` (writes only `shop`, `name`, `phone`).
- **New Sale Wizard Step 1:** Uses `lookup_customer_by_phone` and creates/updates `email`, `address`, `notes` via `complete_new_sale`.
- **Android Retail Setup:** `enroll_device()` ([20261220161400_retail_enrollment.sql](file:///d:/Project%20Repos/EMI/supabase/migrations/20261220161400_retail_enrollment.sql)) inserts customer with `on conflict (shop, phone) do nothing`, rejecting if an existing phone belongs to a different name (`23505`).

### 2.3 Device QR / IMEI Scanning & Lock/MDM Enrollment
There are currently **three distinct QR/token concepts** across the repo:
1. **`EMIGUARD:REG:1:<uuid>` (Android → Web):** Generated in `RetailSetup.kt` (lines 174–182) after an **owner** signs into the Android app with email + password + 6-digit TOTP MFA, registers the customer/device, and calls `enroll_device()`. Scanned in `admin-web/main.tsx` via `Inventory → Open Android registration` (`enrollment-scan.tsx` → `lookup_device_enrollment()`). Opens `NewSaleWizard` pre-locked at Step 3.
2. **`EMIGUARD:ENROLL:1:<short-id>` (Web New Sale Step 3):** Client-generated reference inside `new-sale-wizard.tsx` (`makeShortRef()`). Displayed as SVG QR for staff handoff/pairing tracking, **not persisted in PostgreSQL** and **not consumed by Android provisioning**.
3. **Android Enterprise Provisioning JSON (`device-financing.tsx`):** Builds `android.app.extra.PROVISIONING_*` payload containing `PROVISIONING_DEVICE_ADMIN_COMPONENT_NAME`, `PACKAGE_DOWNLOAD_LOCATION`, `PACKAGE_CHECKSUM`, and `PROVISIONING_ADMIN_EXTRAS_BUNDLE` (`loan_id`, `enrollment_token`, `api_base_url`). Consumed by `EmiguardDeviceAdminReceiver.onProfileProvisioningComplete()` and stored in `SharedPreferences("emiguard_dpc")`. Rendered as **JSON text only** (not an SVG QR).

### 2.4 Loan / EMI Creation & Customer Account Provisioning
- **Loan creation:** `insert into public.agreements(...)` triggers:
  1. `public.activate()` (`20261220160211_staff_access.sql`): verifies signer matches `customers.name`, `first_due >= today (IST)`, marks `devices.sold = true`, generates `public.installments` via `schedule()`.
  2. `emilock_private.issue_document()` (`20261222080000_full_platform_phase1_phase2.sql`): writes immutable KFS + agreement snapshot + SHA-256 hash into `public.financial_documents`.
- **Customer account provisioning:** **Decoupled from loan creation.** After sale activation, the shop **owner** must manually go to `Customers → Link customer account`, enter the customer's email (`invite_customer`), and ask the customer to download the Android app, sign up with that exact email + password, verify their email, and sign in (`claim_customer_access()`).

---

## 3. Auth, Identity & Account Coupling

### 3.1 Where `auth.users`, `email`, `password`, or MFA Are Created or Required

| Actor | Entry Point | Credentials Required | Verification / Linking Mechanism |
| --- | --- | --- | --- |
| **Shop Owner (bootstrap)** | `admin-web/src/modules/auth/pages/auth.tsx` (Signup/Login) | Email + ≥12-char password + TOTP MFA (`aal2`) | Pre-seeded row in `emilock_private.pending_owners(shop, email)`; consumed once by `claim_owner()` after email confirmed + `aal2`. |
| **Cashier / Clerk** | `admin-web/src/modules/auth/pages/auth.tsx` + `admin-web/src/modules/staff/pages/staff.tsx` | Email + ≥12-char password + TOTP MFA (`aal2`) | User copies their UUID from `blocked` screen → Owner manually pastes UUID into `Settings → Shop staff` (`set_staff()`). |
| **Retailer on Android** | `android-app/.../RetailSetup.kt` | Email + password + 6-digit TOTP MFA (`aal2`) | Calls `verifyRetailer()` → `retailShops()` (`role=eq.owner`) → `enroll_device()`. Signs out automatically after QR is shown. |
| **Customer (Borrower)** | `android-app/.../CustomerActivity.kt` | Email + password (no MFA required) | Owner calls `invite_customer(shop, customer, email)` (24h TTL) → Customer manually signs up & verifies email → `claim_customer_access()` links `emilock_private.customer_accounts`. |
| **Guarantor (Read-only)** | `admin-web/src/modules/auth/pages/auth.tsx` → `guarantor-portal.tsx` | Email + ≥12-char password + TOTP MFA (`aal2`) | Owner calls `invite_guarantor(shop, guarantor, email)` (24h TTL) → `auth.tsx` calls `claim_guarantor_access()` → `guarantor_dashboard()`. |
| **Customer Web (`customer-web/`)** | `customer-web/portal.tsx` | **None (offline JSON upload only)** | Validates `format === "EMIGuard-demo-1"` locally; no auth or backend connection. |
| **Android DPC Background Sync** | `DeviceSyncJobService.kt`, `PortalRepository.kt` | **Coupled to customer Supabase JWT** | `device_send_heartbeat`, `device_poll_commands`, and `device_ack_command` SQL RPCs support `p_enrollment_token`, **but** `PortalRepository.kt` (lines 56, 64, 78) returns early unless `session?.access` is non-null! |

### 3.2 Entity & Foreign-Key Coupling Diagram

```mermaid
erDiagram
    "auth.users" ||--o{ members : "actor -> id (cascade)"
    shops ||--o{ members : "shop -> id"
    shops ||--o{ customers : "shop -> id"
    shops ||--o{ devices : "shop -> id"
    shops ||--o{ guarantors : "shop -> id"
    customers ||--o{ agreements : "(shop, customer)"
    devices ||--o| agreements : "(shop, device) UNIQUE"
    agreements ||--o{ installments : "(shop, loan)"
    agreements ||--o{ entries : "(shop, loan)"
    agreements ||--o{ cases : "(shop, loan)"
    agreements ||--o| agreement_guarantors : "(shop, loan)"
    guarantors ||--o{ agreement_guarantors : "(shop, guarantor)"
    "auth.users" ||--o| "emilock_private.customer_accounts" : "account -> id (cascade)"
    customers ||--o| "emilock_private.customer_accounts" : "(shop, customer)"
    "auth.users" ||--o| "emilock_private.guarantor_accounts" : "account -> id (cascade)"
    guarantors ||--o| "emilock_private.guarantor_accounts" : "(shop, guarantor)"
    agreements ||--o| "emilock_private.device_enrollment_tokens" : "(shop, loan)"
    devices ||--o| "emilock_private.device_enrollment_tokens" : "(shop, device)"
    agreements ||--o{ device_commands : "(shop, loan)"
    agreements ||--o{ device_heartbeats : "(shop, loan)"
    agreements ||--o{ device_sla_events : "(shop, loan)"
```

Key structural constraints:
- **1 device ↔ at most 1 agreement** (`agreements.device uuid not null unique`).
- **1 customer ↔ 1 portal auth account per shop** (`customer_accounts` PK `(shop, customer)`, UNIQUE `(shop, account)`).
- **1 guarantor ↔ 1 portal auth account per shop** (`guarantor_accounts` PK `(shop, guarantor)`, UNIQUE `(shop, account)`).
- **1 agreement ↔ at most 1 guarantor** (`agreement_guarantors` PK `(shop, loan)`), while **1 guarantor ↔ many agreements/devices**.
- **Raw PII column revocation:** `customers.phone`, `devices.serial`, `devices.imei1`, `devices.imei2`, and `guarantors.phone` are all `REVOKE SELECT` from `authenticated`; only `*_tail` generated columns are selectable over PostgREST.

---

## 4. API Routes, State & Database Schema Summary

There is no custom Node/Express backend; all API calls go directly from browser/Android to **Supabase PostgREST** (`/rest/v1/*`), **Supabase Auth** (`/auth/v1/*`), and **Supabase Storage** (`kyc-private`).

### 4.1 Core Tables (15 Migrations in `supabase/migrations/`)
- **Public schema (RLS enabled):** `shops`, `members`, `customers`, `devices`, `agreements`, `installments`, `entries`, `cases`, `audit_events`, `financial_documents`, `kyc_documents`, `device_handovers`, `device_returns`, `device_control_notices`, `device_control_commands`, `device_management_status`, `device_commands`, `device_heartbeats`, `device_sla_events`, `compliance_audit_logs`, `guarantors`, `agreement_guarantors`.
- **Private schema (`emilock_private`, zero direct table grants):** `pending_owners`, `customer_accounts`, `customer_access_invites`, `device_enrollments`, `device_enrollment_tokens`, `guarantor_accounts`, `guarantor_access_invites`.

### 4.2 Key RPCs & Validation Rules

| RPC (`public.*` wrapper → `emilock_private.*` definer) | Allowed Roles / Auth | Core Validation Rules |
| --- | --- | --- |
| `schedule(price, deposit, fee, bps, months, method, first_due)` | `authenticated` | `price <= 1e9`, `deposit >= 0`, `principal >= months`, `fee ∈ [0, 1e8]`, `bps ∈ [0, 10000]`, `months ∈ [1, 120]`, `method ∈ ('Flat','Reducing')`. |
| `retail_snapshot(p_shop)` | Any member (`aal2`) | Hard capacity cap (`installments > 20k`, `entries > 10k`, `customers/devices > 3k`, `cases > 2k` → `54000`). Includes `device_source`, `imei1_tail`, `imei2_tail`, `email`, `address`, `notes` after #15. |
| `lookup_customer_by_phone(p_shop, p_phone)` | `owner`, `cashier` (`aal2`) | Normalizes `+91`/`0091`/`0` to 10 digits; returns masked `phone_tail` + loan counts. |
| `check_device_identifiers(p_shop, p_serial, p_imei1, p_imei2)` | `owner`, `cashier`, `clerk` (`aal2`) | Returns `none` \| `available_inventory` \| `duplicate_sold`. |
| `complete_new_sale(... 28 params ...)` | `owner` (`aal2`) | Atomic customer resolve/create (`update_profile` never changes `name`/`phone`), inventory attach or `ad_hoc_sale` create, duplicate sold IMEI/serial `23505`, exact `signer == name`, skip-reason ≥ 3 chars, optional 7-day hashed token, audit log. |
| `update_agreement_enrollment_status(p_shop, p_loan, p_status, p_note)` | `owner` (`aal2`) | Valid enum; `failed_or_skipped_with_reason` requires note ≥ 3 chars. |
| `post_cash` / `post_payment` | `owner`, `cashier` (`aal2`) | Idempotent ref per shop; rejects overpayment or open-dispute loans; triggers 1-hr restore if overdue cleared / release if balance = 0. |
| `enroll_device` / `lookup_device_enrollment` | `owner` (`aal2`) | Advisory lock by `p_request` UUID (idempotent); phone mismatch rejects `23505`. |
| `record_device_notice` / `queue_automated_reminder` | `owner`, `cashier` (`aal2`) | Reminder enforces 8:00 AM–7:00 PM IST contact window (`is_within_ist_contact_window`). |
| `issue_device_control_command` | `owner` (`aal2`) | Hard DB guards: `< 30 DPD` rejected; `30–59` needs `partial_notice`; `60+` needs matured 7-day `full_advance_notice`; open dispute blocks lock; release requires `balance = 0`. |
| `device_poll_commands` / `device_ack_command` / `device_send_heartbeat` | Linked customer **or** valid `p_enrollment_token` | Token matched via SHA-256 against `emilock_private.device_enrollment_tokens`. |
| `guarantor_overview` / `create_guarantor` / `link_agreement_guarantor` / `invite_guarantor` / `guarantor_dashboard` | Staff (`aal2`) / verified guarantor | Consent required; masked `phone_tail`; read-only dashboard hides phone/IMEI/controls. |

### 4.3 Hidden / Gated UI Routes & Feature Flags
- **Build mode flag (`import.meta.env.MODE === "demo"`):** In `admin-web/main.tsx:1624`, demo mode loads local PGlite (`db.ts`) + fictional `Metro Mobiles` seed (`demo.ts`). Production / GitHub Pages builds (`npm run build`, `.github/workflows/static.yml`) **never bundle `demo.ts`**.
- **Role-based navigation gating (`admin-web/main.tsx:634–635, 1035, 1045`):**
  - `clerk` sees **only** `Inventory` (index 2) and `Settings` (index 7); defaults to `Inventory`.
  - `cashier` cannot see `Open Android registration`, `Add customer`, `New sale`, `Private documents`, `Reverse payment`, `Signed handover`, `Record device return`, `Open dispute`, or `Staff` management.
  - `Device financing` (index 8) and `Guarantors` (index 9) are hidden from `clerk`.
- **Capability gating (`workspace.*` optional namespaces in `hosted.ts` vs `db.ts`):**
  - Demo mode (`db.ts`) omits `documents`, `compliance`, `staff`, `guarantors`, `deviceFinancing`, `sales`, `lookupEnrollment`, `linkCustomer`, `unlinkCustomer` — so those panels fall back to read-only simulations or stay hidden.
  - In `hosted.ts`, `workspace.sales` is attached for **all** roles even though `lookup_customer_by_phone` rejects `clerk` and `complete_new_sale` / `update_agreement_enrollment_status` reject `cashier` & `clerk` (`42501`).
- **Secondary modal toggle:** Full Android Enterprise provisioning JSON in `device-financing.tsx` is behind the `QR provisioning` button (`showQr` defaults to `false`).

---

## 5. Gaps, Blockers & Risk List

| Severity | Issue | Exact Location | Impact |
| --- | --- | --- | --- |
| **High** | **Migration #15 (and #14 guide snippets) pending on live Supabase** | `supabase/migrations/20261222110000_new_sale_ad_hoc.sql`, `SUPABASE_MIGRATION_GUIDE.md` | Live GitHub Pages UI will fail New Sale RPC calls until Migration #15 is applied + `notify pgrst, 'reload schema'`. Step 2 of `SUPABASE_MIGRATION_GUIDE.md` also only has copy-paste snippets for #12 & #13. |
| **High** | **Un-signed-in QR-provisioned Android devices don't sync autonomously** | `android-app/.../PortalRepository.kt` (lines 56, 64, 78) | Even though backend RPCs accept `p_enrollment_token` without a user session, `PortalRepository.kt` skips network calls when `session?.access == null`. A phone provisioned via QR won't send heartbeats or receive unlock commands until the customer signs in with email+password. |
| **High** | **Two disconnected QR flows + no visual QR for full Android Enterprise JSON** | `admin-web/src/modules/devices/pages/new-sale-wizard.tsx` vs `admin-web/src/modules/devices/pages/device-financing.tsx` | Step 3 QR (`EMIGUARD:ENROLL:1:<short-id>`) is ephemeral UI state (not saved to DB, not scannable by Android Setup Wizard). Real `EXTRA_PROVISIONING_*` JSON is hidden inside `Device financing → QR provisioning` as raw JSON text only (manual APK URL + SHA-256 entry). |
| **Medium** | **Manual email-only customer account provisioning** | `admin-web/main.tsx` (`Link customer account`), `CustomerActivity.kt` | No seamless onboarding during New Sale; customer must separately install app, sign up with exact invited email, confirm email, and log in within 24h. |
| **Medium** | **`customer-web/` is offline demo-only** | `customer-web/portal.tsx` | Cannot be used by real customers to view live EMI schedules, receipts, or UPI details from Supabase. |
| **Medium** | **RBI-2026 1-hr SLA / ₹250/hr UI conflicts with manual UPI workflow** | `admin-web/src/modules/devices/pages/device-financing.tsx`, `20261222080000_full_platform_phase1_phase2.sql` | No real payment gateway is wired; shop owner relies on manual UPI/cash confirmation. Showing ₹250/hr compensation liability without automated settlement can confuse shop staff. |
| **Medium** | **`workspace.sales` not role-gated on client** | `admin-web/src/shared/lib/hosted.ts` | `sales` methods are exposed on `clerk`/`cashier` objects even though Postgres enforces `42501`. |
| **Low** | **Dead code in `admin-web/main.tsx`** | `admin-web/main.tsx:443–479` | Old `submit()` branches for `"New sale"` and `"Review agreement"` remain after `<NewSaleWizard />` replaced them. |
| **Low** | **Zero Android JUnit tests & loose root log files** | `android-app/build.gradle`, `demo-preview.log`, `staging-preview.log` | `./gradlew testDebugUnitTest` reports `NO-SOURCE`; leftover preview log files sit in repo root. |

---

### Recommended Refactor Order (Effort / Risk)

1. **Apply Migration #15 on Supabase & update `SUPABASE_MIGRATION_GUIDE.md` snippets** *(Effort: 10 min | Risk: Low)* — Immediately unblocks the live GitHub Pages New Sale wizard.
2. **Allow token-authenticated device sync in `PortalRepository.kt` (no login required)** *(Effort: 0.5 day | Risk: Medium)* — Pass `anon`/publishable apikey header with `p_enrollment_token` so QR-provisioned phones heartbeat and receive lock/unlock commands even before customer sign-in.
3. **Unify QR Provisioning inside Step 3 & `Agreement details`** *(Effort: 1 day | Risk: Medium)* — Add shop-level default `apk_download_url` + `apk_sha256` settings, persist the enrollment reference/token on sale creation, and render a scannable full provisioning QR (or short HTTPS redirect/config endpoint).
4. **Add Owner UPI QR / Shop Contact Card & clarify SLA copy** *(Effort: 0.5 day | Risk: Low)* — Store/display shop UPI QR image + Google Maps address link on borrower screens, and label the 1-hr unlock SLA / ₹250/hr counter as *RBI-2026 statutory tracker (post-verification)* rather than automatic gateway payout.
5. **Gate `workspace.sales` by role, prune dead `submit()` branches & log files** *(Effort: 2 hr | Risk: Low)* — Align client capability flags with Postgres RLS and keep `main.tsx` lean.
6. **Upgrade `customer-web/` to live Supabase Auth OR retire it in favor of Android** *(Effort: 1–2 days | Risk: Low)* — Remove confusion around the offline `EMIGuard-demo-1` JSON uploader.
7. **Add JUnit tests for `DevicePolicyEngine.kt` & emergency unlock HMAC** *(Effort: 0.5 day | Risk: Low)* — Verify 72h dead-man's switch, loan binding, and offline unlock codes automatically in Gradle.
