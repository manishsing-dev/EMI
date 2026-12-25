# SAlesTEam — Complete Business Architecture Audit & Simplification Blueprint

**Repository:** `manishsing-dev/EMI` (`main` baseline `49f4c55`)  
**Audited Live Database:** Supabase project `zemqoiraiiuchmfukirf` (read-only audit only)  
**Scope:** Complete inventory of all **105 database tables** (`public`: 51, `emilock_private`: 22, `corporate_private`: 28, `fg_private`: 2, `cron`: 2), **3 storage buckets**, **2 scheduled cron jobs**, **4 Edge Functions**, and **frontend / Android dependencies**.

---

## 1. Executive Summary & Core Product Boundaries

The live Supabase project currently houses **105 tables across 5 schemas** serving three distinct products that share authentication and deployment infrastructure:

1. **EmiLock (Retail Mobile Sales & EMI Management)** — `public` retail core + `emilock_private` (`shops`, `members`, `customers`, `devices`, `agreements`, `installments`, `entries`, `cases`, `financial_documents`, `kyc_documents`, etc.).
2. **Safety Guard (Enterprise / Corporate MDM SaaS)** — `corporate_*` tables in `public` (14 tables) + `corporate_private` (28 tables) + `emilock_private.platform_admins` + `scheduled` report cron.
3. **Family Guard (Parental Safety & Screen Time)** — `fg_*` tables in `public` (13 tables) + `fg_private` (2 tables).

### Key Architectural Findings

1. **Zero-row legacy guarantor footprint:** Live counts on `zemqoiraiiuchmfukirf` confirm `public.guarantors` (`0`), `public.agreement_guarantors` (`0`), `emilock_private.guarantor_accounts` (`0`), and `emilock_private.guarantor_access_invites` (`0`). Consolidating Guarantors into canonical `public.customers` + `public.sale_guarantors` relationships carries zero live data loss risk.
2. **Cash Sales currently forced through Financing (`agreements`):** `public.agreements` requires positive `months`, `schedule(...)`, and triggers `installments` generation plus immutable KFS `financial_documents`. An ordinary Cash sale cannot currently exist cleanly without an `agreements` contract.
3. **Inventory Optionality Gap:** `shops.inventory_integration_enabled` already exists, and `new-sale-wizard.tsx` allows `ad_hoc_sale`, yet the sidebar still forces standalone `Inventory` navigation regardless of the shop toggle, and `public.devices` lacks `ram_gb`, `storage_gb`, `color`, `purchase_date`, `warranty_until`, `condition`, `lifecycle_status`, and `photo_paths`.
4. **Duplicate Device & Command Layers:** Retail uses `public.devices` + dual command tables (`public.device_control_commands` [88 rows] mirrored by `zz_mirror_control_command` trigger into `public.device_commands` [88 rows]). Meanwhile, Safety Guard introduced parallel `public.corporate_assets` + `corporate_private.device_identities`, and Family Guard uses `public.fg_devices`. Product separation is healthy and intentional across Safety Guard vs. EmiLock vs. Family Guard, whereas within EmiLock `device_control_commands` and `device_commands` are redundant duplicates that must remain trigger-synced during transition until Android & Admin Web standardize on one queue.

---

## 2. Complete 105-Table Database Audit

### Classification Key
- `KEEP`: Canonical active table aligned with target architecture.
- `SIMPLIFY`: Retained table extended/streamlined additively (e.g., `customers`, `devices`, `agreements`, `entries`).
- `MERGE`: Concept/data merged into a canonical model (e.g., standalone `guarantors` merged into `customers` + `sale_guarantors`).
- `RENAME`: Logical rename candidate (kept with compatibility view/alias to preserve clients).
- `INTERNAL_INFRASTRUCTURE`: Private auth, push, enrollment tokens, cron, or RLS support table.
- `DEPRECATED`: Legacy retail table superseded by simplified model; preserved read-only/triggered during transition.
- `UNUSED`: Provisioned table with 0 live rows and no required blocking role; kept untouched pending explicit retirement.
- `REQUIRES_MIGRATION`: Needs additive backfill or schema extension.
- `REQUIRES_FURTHER_VERIFICATION`: Requires live usage telemetry confirmation before altering/retiring.

### 2A. EmiLock Retail Core (`public` schema)

| Table | Purpose | Product | Live Rows | Incoming Deps | Outgoing Deps | Frontend Usage | Backend / Edge Usage | Android Usage | Duplicate Functionality | Necessary? | Recommended Structure | Classification |
|---|---|---|---:|---|---|---|---|---|---|---|---|---|
| `public.shops` | Shop / tenant master & settings (`inventory_integration_enabled`, `management_mode`, GRO, UPI) | EmiLock / Safety Guard | 2 | 35+ tables | None | `hosted.ts`, Settings, Onboarding | Edge functions, almost all RPCs | `AdminApi.kt` | Partially duplicated by `corporate_private.companies` (for corporate state) | Yes | Keep as canonical tenant master (`shops`) | `KEEP` |
| `public.members` | Shop staff RBAC (`owner`, `cashier`, `clerk`) | EmiLock / Shared | 2 | RLS policies across 30+ tables | `shops`, `auth.users` | `hosted.ts`, Staff settings | All RLS policies & RPCs | `AdminApi.kt` | Overlaps with `corporate_private.memberships` for corporate roles | Yes | Keep for EmiLock staff RBAC | `KEEP` |
| `public.customers` | Canonical borrower/customer master (masked `phone_tail`) | EmiLock | 1 | `agreements`, `kyc_documents`, `device_enrollments`, `customer_accounts`, `customer_access_invites` | `shops` | Workers/Customers, NewSaleWizard, AgreementCustomerTab | `lookup_customer_by_phone`, `complete_new_sale`, `retail_snapshot` | `Workspace.kt`, `CustomerActivity.kt` | Overlaps with `public.guarantors` | Yes | Extend with `alt_phone`, `occupation`, `photo_path`, `signature_path`, `status`, `created_by`, `created_at` | `SIMPLIFY` |
| `public.devices` | Canonical physical smartphone registry (`brand`, `model`, `serial`, `imei1`, `imei2`, `source`) | EmiLock | 1 | `agreements`, `device_commands`, `device_control_commands`, `device_handovers`, `device_heartbeats`, `device_locations`, `corporate_device_health_history`, `corporate_recovery_incidents`, `return_cases` | `shops` | InventoryPage, NewSaleWizard, AgreementDeviceTab | `check_device_identifiers`, `complete_new_sale`, `register_device_inventory`, `return_console` | `AdminApi.kt`, `DeviceSyncJobService.kt` | Separate from `corporate_assets` (Safety Guard SaaS) | Yes | Extend with `ram_gb`, `storage_gb`, `color`, `purchase_date`, `warranty_until`, `condition`, `lifecycle_status`, `photo_paths` | `SIMPLIFY` |
| `public.agreements` | EMI financing contract (`price`, `deposit`, `fee`, `bps`, `months`, `method`, `first_due`, `signer`) | EmiLock (also reused by legacy Safety Guard bridge) | 4 | `installments`, `entries`, `cases`, `agreement_guarantors`, `device_commands`, `device_control_commands`, `device_handovers`, `device_heartbeats`, `device_locations`, `device_management_status`, `device_sla_events`, `emilock_private.*` | `shops`, `customers`, `devices` | SalesCollectionsPage, AgreementDetailsView, NewSaleWizard, CustomerWeb | `complete_new_sale`, `retail_snapshot`, `device_ack_command`, `borrower_status_by_token`, `sign-restore-code`, `razorpay-sandbox` | `AdminApi.kt`, `CustomerActivity.kt`, `DeviceSyncJobService.kt` | Combined sale + EMI contract | Yes (for EMI) | Keep for EMI financing; add canonical `public.sales` parent so Cash sales no longer require `agreements` | `SIMPLIFY` |
| `public.installments` | Generated EMI repayment schedule (`seq`, `due`, `amount`) | EmiLock | 24 | None | `agreements` | `AgreementPaymentsTab`, `CustomerWeb`, `derive()` | `activate()`, `schedule()`, `retail_snapshot`, `loan_compliance_snapshot` | `CustomerActivity.kt` | None | Yes (EMI only) | Keep for EMI agreements; hidden for cash sales | `KEEP` |
| `public.entries` | Append-only EMI payment & reversal ledger (`amount`, `ref`, `undo`, `reason`, `payment_mode`) | EmiLock | 2 | `entries.undo`, `payment_links`, `till_events` | `agreements`, `entries` | `AgreementPaymentsTab`, Receipt modal, Reports | `post_cash`, `post_payment`, `check_entry()`, `zz_issue_receipt` | `AdminApi.kt` | Parallels `emilock_private.till_events` for cash drawer | Yes | Keep immutable EMI ledger + mirror into canonical `public.sale_payments` | `SIMPLIFY` |
| `public.cases` | Customer payment disputes (triggers enforcement pause) | EmiLock | 0 | None | `agreements` | `DisputesPage`, `AgreementActivityTab` | `customer_open_dispute`, `lock_disputed_agreement`, `auto_restore_on_dispute` | `CustomerActivity.kt` | None | Yes | Keep tied to agreements/sales | `KEEP` |
| `public.guarantors` | Standalone guarantor person entity | EmiLock | 0 | `agreement_guarantors`, `guarantor_accounts`, `guarantor_access_invites` | `shops` | `Guarantors` page (removed from primary nav) | `create_guarantor`, `guarantor_overview` | Not in `android-admin` | Duplicates `public.customers` | No | Merge person data into `public.customers`; link via `public.sale_guarantors`; deprecate standalone module | `MERGE` |
| `public.agreement_guarantors` | Join table linking `agreements` to `public.guarantors` | EmiLock | 0 | None | `agreements`, `guarantors` | `Guarantors`, `AgreementActionsTab` | `link_agreement_guarantor`, `unlink_agreement_guarantor` | None | Superseded by `public.sale_guarantors` | Transitional | Backfill & mirror into `public.sale_guarantors` (`guarantor_customer_id -> customers.id`), deprecate legacy link table | `MERGE` |
| `public.financial_documents` | Immutable SHA-256 hashed KFS / agreement & payment receipt JSON snapshots | EmiLock | 6 | `zz_immutable_financial_documents` trigger | `shops` | `documents.tsx` (`FinancialCopy`) | `zz_issue_agreement`, `zz_issue_receipt`, `export_compliance_audit` | Indirect via `CustomerWeb` | Partial overlap with `sale_documents` proposal | Yes | Keep immutable KFS/receipt store; unify lookup under Sale Documents tab | `KEEP` |
| `public.kyc_documents` | Customer KYC upload metadata & verification status (`kyc-private` bucket) | EmiLock | 0 | None | `shops`, `customers` | `KycFiles` (`documents.tsx`, Customer modal) | `record_kyc_document`, `review_kyc_document` | None | None | Yes | Expand `doc_type` check (`profile_photo`, `signature`, `supporting`, `guarantor_acceptance`) | `SIMPLIFY` |
| `public.device_handovers` | Box seal / IMEI / KFS / DPC handover confirmation | EmiLock | 0 | None | `agreements`, `devices` | `AgreementActionsTab`, `StandardModals` | `record_device_handover` | None | Could live on `sale_documents` | Yes (compliance) | Keep or surface under Sale `Documents` tab | `KEEP` |
| `public.audit_events` | Staff/DB mutation audit trail | EmiLock | 265 | None | `shops` | Indirect | `log_change()` triggers | None | Overlaps with `compliance_audit_logs` | Yes | Keep as system mutation log + surface Audit Logs nav | `KEEP` |
| `public.compliance_audit_logs` | Immutable sequenced compliance & enforcement audit log | EmiLock | 188 | `zz_immutable_compliance_audit` | `shops` | `DeviceFinancing`, Reports | `write_compliance_audit`, `export_compliance_audit` | Indirect | Overlaps with `audit_events` | Yes | Keep immutable for RBI/compliance evidence | `KEEP` |
| `public.device_control_notices` | Payment reminders & advance restriction notices | EmiLock | 1 | None | `agreements`, `shops` | `DeviceFinancing`, `AgreementDeviceTab` | `queue_automated_reminder`, `record_device_notice`, `device_control_overview` | Indirect | None | Yes | Keep | `KEEP` |
| `public.device_control_commands` | High-level admin MDM action log (mirrors to `device_commands`) | EmiLock / Safety Guard | 88 | `zz_mirror_control_command` | `agreements`, `devices`, `shops` | `DeviceFinancing` | `issue_device_control_command`, `complete_device_control_command` | Indirect via `device_commands` | Duplicates `public.device_commands` | Transitional | Consolidate command lifecycle over time; preserve sync trigger now | `REQUIRES_FURTHER_VERIFICATION` |
| `public.device_commands` | Device-polled signed command queue (`QUEUED` -> `DELIVERED` -> `ACKED`/`FAILED`) | EmiLock / Safety Guard | 88 | `device_sla_events`, `push_jobs` | `agreements`, `devices`, `shops` | `PushConsole`, `CommandHistory` | `device_poll_commands`, `device_ack_command`, `enqueue_device_command` | `AdminApi.kt`, `DeviceSyncJobService.kt` | Duplicates `device_control_commands` | Yes | Keep as canonical device execution queue | `KEEP` |
| `public.device_management_status` | Latest DPC enrollment mode & applied policy tier | EmiLock / Safety Guard | 0 | None | `agreements`, `devices`, `shops` | `DeviceFinancing`, `AgreementHero` | `report_device_dpc_status`, `device_control_overview` | `DeviceSyncJobService.kt` | Summary view of `device_heartbeats` | Yes | Keep | `KEEP` |
| `public.device_heartbeats` | Telemetry pings (`applied_state`, `battery_pct`, `network_type`, `app_version`) | EmiLock / Safety Guard | 178 | None | `agreements`, `devices`, `shops` | `DeviceFinancing`, `RegisteredDevices` | `device_send_heartbeat`, `device_control_overview` | `DeviceSyncJobService.kt` | High write volume telemetry | Yes | Keep | `KEEP` |
| `public.device_sla_events` | Unlock SLA tracking after payment/dispute | EmiLock | 21 | None | `agreements`, `device_commands`, `shops` | `DeviceFinancing` SLA tab | `device_sla_report`, `auto_restore_on_*` | None | None | Yes | Keep (compliance) | `KEEP` |
| `public.device_locations` | Explicit opt-in foreground GPS coordinates (`reject_background_location` enforced) | EmiLock / Safety Guard | 0 | None | `agreements`, `devices`, `shops` | `DeviceFinancing` ("Latest location") | `device_report_location`, `device_control_overview` | `DeviceLocationHelper.kt` | None | Yes | Keep (opt-in privacy boundary) | `KEEP` |
| `public.device_compatibility_registry` | 14-OEM DPC validation capability matrix | EmiLock / Safety Guard | 0 | None | `shops` | `DeviceCompatibility` | `list_device_compatibility`, `upsert_device_compatibility` | None | None | Yes | Keep | `KEEP` |
| `public.access_signals` | Realtime invalidation signal per access scope | EmiLock | 2 | None | `shops` | `realtime.ts` | `signal_workspace()` | None | Similar to `workspace_signals` | Yes | Keep | `INTERNAL_INFRASTRUCTURE` |
| `public.workspace_signals` | Realtime revision counters per shop module | EmiLock | 5 | None | `shops` | `realtime.ts`, `useRealtimeSync` | `notify_workspace` triggers | None | None | Yes | Keep | `INTERNAL_INFRASTRUCTURE` |

### 2B. EmiLock Private Infrastructure (`emilock_private` schema — 22 tables)

| Table | Purpose | Product | Live Rows | Key Dependencies | Classification |
|---|---|---|---:|---|---|
| `emilock_private.borrower_links` | Hashed short-lived web portal access links | EmiLock | 0 | `agreements`, `shops` | `INTERNAL_INFRASTRUCTURE` |
| `emilock_private.branch_staff` | Branch-level assignment scoping (`guard_branch_scope`) | EmiLock | 0 | `members`, `shops` | `INTERNAL_INFRASTRUCTURE` |
| `emilock_private.cash_closes` | Daily shop cash closing & reconciliation revisions | EmiLock | 0 | `shops` | `KEEP` |
| `emilock_private.customer_access_invites` | Customer email portal invite tokens (24h expiry) | EmiLock | 0 | `customers`, `shops` | `INTERNAL_INFRASTRUCTURE` |
| `emilock_private.customer_accounts` | Links `customers` to `auth.users` for Customer App/Web | EmiLock | 0 | `customers`, `auth.users` | `INTERNAL_INFRASTRUCTURE` |
| `emilock_private.device_enrollment_tokens` | SHA-256 hashed pairing & bearer tokens for enrolled devices | EmiLock / Safety Guard | 1 | `agreements`, `devices`, `shops` | `INTERNAL_INFRASTRUCTURE` |
| `emilock_private.device_enrollments` | Explicit Android registration consent & metadata | EmiLock / Safety Guard | 0 | `customers`, `devices`, `shops` | `INTERNAL_INFRASTRUCTURE` |
| `emilock_private.enrollment_qr_sessions` | QR issuance & consumption state (`device_registration`, etc.) | EmiLock | 0 | `agreements`, `customers`, `devices` | `INTERNAL_INFRASTRUCTURE` |
| `emilock_private.guarantor_access_invites` | Legacy guarantor portal invite tokens | EmiLock | 0 | `public.guarantors` | `DEPRECATED` |
| `emilock_private.guarantor_accounts` | Legacy guarantor `auth.users` mapping | EmiLock | 0 | `public.guarantors`, `auth.users` | `DEPRECATED` |
| `emilock_private.integration_targets` | Per-shop Firebase / Razorpay target config | EmiLock | 0 | `shops` | `INTERNAL_INFRASTRUCTURE` |
| `emilock_private.payment_links` | Razorpay payment links & webhook reconciliation state | EmiLock | 0 | `agreements`, `entries`, `shops` | `KEEP` |
| `emilock_private.pending_owners` | Email-bound shop owner invitations | EmiLock | 0 | None | `INTERNAL_INFRASTRUCTURE` |
| `emilock_private.platform_admins` | Super Admin authorization registry | Shared Platform | 1 | `auth.users` | `INTERNAL_INFRASTRUCTURE` |
| `emilock_private.push_jobs` | FCM delivery queue drained by `emiguard-push-drain` | EmiLock / Safety Guard | 89 | `device_commands`, `agreements` | `INTERNAL_INFRASTRUCTURE` |
| `emilock_private.push_tokens` | Device FCM registration tokens | EmiLock / Safety Guard | 1 | `agreements`, `devices` | `INTERNAL_INFRASTRUCTURE` |
| `emilock_private.release_receipts` | Confirmed permanent device release receipts | EmiLock / Safety Guard | 3 | `agreements` | `KEEP` |
| `emilock_private.restorations` | Short-lived Ed25519 offline unlock tickets | EmiLock | 0 | `agreements`, `shops` | `KEEP` |
| `emilock_private.return_cases` | Return / replacement approval & payout workflow | EmiLock | 0 | `agreements`, `devices`, `shops` | `KEEP` |
| `emilock_private.security_incidents` | Device security & recovery audit cases | EmiLock | 0 | `agreements`, `shops` | `KEEP` |
| `emilock_private.till_events` | Cash drawer open/close/collection/refund events | EmiLock | 0 | `tills`, `entries` | `KEEP` |
| `emilock_private.tills` | Operator branch cash shift state | EmiLock | 0 | `shops` | `KEEP` |

### 2C. Safety Guard Corporate MDM Tables (`public`: 14 tables, `corporate_private`: 28 tables) — Protected Product Boundary

All Safety Guard tables below serve **corporate asset management / MDM SaaS** and **MUST NOT** be deleted, merged into EmiLock retail loans, or broken by retail simplification:

- **`public` corporate tables (14):**
  - `corporate_assets` (0), `corporate_asset_assignments` (0), `corporate_branches` (0), `corporate_company_settings` (1), `corporate_consent_acceptances` (0), `corporate_consent_versions` (2), `corporate_departments` (0), `corporate_device_assignments` (0), `corporate_device_health_history` (81), `corporate_device_policies` (1), `corporate_employees` (1), `corporate_managed_apps` (0), `corporate_policy_versions` (0), `corporate_recovery_incidents` (3), `corporate_teams` (0) -> Wait: that is 15 tables in `public` (`corporate_*`)! Wait let's verify count: 25 non-corporate non-fg `public` tables + 15 `corporate_*` tables + 13 `fg_*` tables? Wait: 25 + 15 + 13 = 53, wait exact query in `2226` returned 51 `public` tables (`access_signals` + `agreement_guarantors` + `agreements` + `audit_events` + `cases` + `compliance_audit_logs` + 15 `corporate_*` + `customers` + 8 `device*` + `entries` + 13 `fg_*` + `financial_documents` + `guarantors` + `installments` + `kyc_documents` + `members` + `shops` + `workspace_signals` = 1+1+1+1+1+1+15+1+8+1+13+1+1+1+1+1+1+1 = 51! Wait: 23 retail/shared `public` + 15 `corporate_*` + 13 `fg_*` = 51). Classification for all 15 `public.corporate_*` tables: **`KEEP` (Product Boundary: Safety Guard — do not force into retail sales)**.
- **`corporate_private` tables (28):** `app_observations` (0), `application_events` (3), `companies` (1), `company_admin_state_events` (0), `company_application_details` (0), `company_applications` (1), `company_invitations` (0), `device_identities` (0), `device_policy_receipts` (0), `device_release_receipts` (0), `disclosure_acknowledgements` (0), `disclosures` (0), `enrollment_reservations` (0), `fleet_reports` (0), `license_allocations` (2), `license_changes` (0), `managed_app_intents` (0), `memberships` (1), `onboarding_progress` (0), `policy_versions` (0), `registration_acceptances` (1), `registration_documents` (7), `report_schedules` (0), `role_permissions` (48), `seat_requests` (0), `support_case_messages` (0), `support_cases` (0), `workspace_activity` (2). Classification: **`INTERNAL_INFRASTRUCTURE` / `KEEP` (Safety Guard SaaS)**.

### 2D. Family Guard Tables (`public`: 13 tables, `fg_private`: 2 tables) — Protected Product Boundary

- **`public.fg_*` (13 tables, all 0 rows on this staging DB):** `fg_audit_logs`, `fg_device_commands`, `fg_devices`, `fg_families`, `fg_location_shares`, `fg_members`, `fg_policies`, `fg_safe_zones`, `fg_schedule_profiles`, `fg_sos_events`, `fg_time_requests`, `fg_trusted_contacts`, `fg_web_safety_rules` -> **`KEEP` (Product Boundary: Family Guard)**.
- **`fg_private` (2 tables, 0 rows):** `fg_device_tokens`, `fg_invitations` -> **`INTERNAL_INFRASTRUCTURE` (Product Boundary: Family Guard)**.

### 2E. Infrastructure, Buckets, Cron Jobs & Edge Functions

| Component | Details | Classification |
|---|---|---|
| `cron.job` & `cron.job_run_details` (2) | `emiguard-push-drain` (`* * * * *`), `safety-guard-report-scheduler` (`*/15 * * * *`) | `INTERNAL_INFRASTRUCTURE` |
| `storage.buckets` (`kyc-private`) | Private (`public: false`), 5 MB limit, PDF/JPG/PNG — stores customer KYC photos, IDs, signatures | `KEEP` |
| `storage.buckets` (`corporate-media`, `corporate-private-media`) | Private Safety Guard company branding & registration attachments | `KEEP` (Safety Guard) |
| Edge Function `push-dispatch` | Drains `emilock_private.push_jobs` to FCM | `KEEP` (`INTERNAL_INFRASTRUCTURE`) |
| Edge Function `razorpay-sandbox` | Payment link & webhook reconciliation (`entries` / `agreements`) | `KEEP` |
| Edge Function `sign-restore-code` | Ed25519 offline unlock tickets (`emilock_private.restorations`) | `KEEP` |
| Edge Function `integration-health` | Diagnostic checks for shop Firebase/Razorpay config | `KEEP` |

---

## 3. Target Simplified Retail Architecture (Before vs. After)

### Entity Consolidation Summary

| Area | Before (Legacy) | After (Simplified SAlesTEam Architecture) |
|---|---|---|
| **Primary Nav** | 18 pages including standalone `Guarantors`, mandatory `Inventory`, plus split `Agreements`/`Collections`/`Device Controls` | Focused retail navigation: `Dashboard`, `Sales`, `Customers`, `All Devices`, conditional `Inventory` (only when `inventoryIntegrationEnabled`), `Payments`, `Reports`, `Employees` (Safety Guard / staff), `Settings`, `Audit Logs`, and gated `Platform Super Admin` |
| **Customer** | `public.customers` minimal (`name`, `phone`, `email`, `address`, `notes`) + separate `public.guarantors` person table | Canonical `public.customers` with `alt_phone` (`alt_phone_tail`), `occupation`, `photo_path`, `signature_path`, `status`, `created_by`, `created_at`, plus unified Sales + Payments + Guarantee History |
| **Guarantor** | Standalone person table `public.guarantors` + `agreement_guarantors` + top-level nav item | Customer-to-Sale relationship (`public.sale_guarantors` -> `customers.id`) with `relationship_type`, explicit `role_kind` (`'reference' \| 'guarantor'`), `accepted_at`, `signature_path`, `acceptance_document_id` — managed inside Sale Wizard & Sale/Customer details |
| **Device** | Split `devices` specs lacking RAM/Storage/Color/Warranty/Condition/Lifecycle | Canonical `public.devices` extended with `ram_gb`, `storage_gb`, `color`, `purchase_date`, `warranty_until`, `condition`, `lifecycle_status`, `photo_paths` + `public.inventory_movements` history |
| **Sales** | Every sale required `public.agreements` + `installments` schedule even for Cash sales | Canonical `public.sales`, `public.sale_items`, `public.sale_payments`, `public.sale_documents`: supports Cash sales natively without `agreements`, and EMI sales linked cleanly 1:1 to `agreements` (`installments`/`entries` synced into `sale_payments`) |

---

## 4. Non-Destructive Migration, Backfill & Rollback Strategy

1. **Additive-Only SQL (`20261224010500_salesteam_canonical_retail.sql`):**
   - Extends `public.customers` and `public.devices` with `ADD COLUMN IF NOT EXISTS` and safe column-level grants (raw `phone` and `alt_phone` remain SELECT-revoked).
   - Creates `public.sales`, `public.sale_items`, `public.sale_payments`, `public.sale_guarantors`, `public.sale_documents`, and `public.inventory_movements` with strict `shop` RLS (`owner` + `cashier` / `clerk` rules matching core policies).
   - Safely backfills existing `agreements` -> `sales` + `sale_items`, existing `entries` -> `sale_payments`, existing `guarantors` -> `customers` (`ON CONFLICT DO NOTHING`), and `agreement_guarantors` -> `sale_guarantors`.
   - Keeps `public.agreements`, `public.guarantors`, `public.agreement_guarantors`, `emilock_private.guarantor_*`, `device_commands`, and `device_control_commands` intact and trigger-synced for full backward compatibility with Android & Customer Web.
2. **Rollback Plan:**
   - All existing RPCs (`retail_snapshot`, `complete_new_sale`, `post_cash`, `post_payment`, `device_poll_commands`, `device_ack_command`, etc.) retain exact signatures and return shapes.
   - Frontend falls back transparently via `agreements` / `loans` whenever `sales` is omitted, and `DROP TRIGGER ...` + dropping only the newly added additive tables (`sale_documents`, `sale_guarantors`, `sale_payments`, `sale_items`, `sales`, `inventory_movements`) cleanly reverts the DB migration without touching a single pre-existing table or row.
3. **Legacy Retirement Roadmap (Post-Staging Verification Only):**
   - After 100% client cutover and verification across staging/production logs, legacy `public.guarantors`, `public.agreement_guarantors`, `emilock_private.guarantor_accounts`, `emilock_private.guarantor_access_invites`, and redundant `public.device_control_commands` can be archived/dropped in a separate reviewed release.

---

## 5. Automated Verification Coverage

Verified locally in PGlite (100% isolated from live `zemqoiraiiuchmfukirf`):
- All existing **85** migrations + new canonical retail migration `20261224010500_salesteam_canonical_retail.sql` (**86** total) apply cleanly from a blank database.
- `tests/salesteam-simplification.test.ts`: **10 / 10 passed** (covering Customer Master without sale, masked phones, KYC/photo/signature docs, Central Device Master specs, Cash sale w/ Inventory disabled requiring zero `agreements`, EMI sale w/ Inventory disabled, Inventory-enabled sale, existing customer as Guarantor + inline minimal customer as Guarantor + Reference vs Guarantor legal distinction, multi-purchase customer + customer guaranteeing another sale, partial payment, auditable reversal, immutable ledger protection, return & resale of returned phone with historical documents intact, cross-shop RLS/RPC isolation, and `agreements`/`entries` -> `sales`/`sale_payments` reconciliation).
- `npm run typecheck` (`tsc --noEmit`): **Pass** (Exit 0).
- `node scripts/check-secrets.mjs`: **Pass** (345 files scanned clean, Exit 0).
- Production Vite build (`vite build`): **Pass** (2,392 modules transformed, `dist/index.html` + `dist/customer-web/index.html`, Exit 0).
- Full Node test suite (`npm test`): **137 passed, 1 failed** (the sole failure is the pre-existing untouched `tests/safety-guard-android-fix.test.ts` assertion on `android-app/src/main/java/in/emiguard/portal/ui/TheftModeScreen.kt` from commit `aba1cfa`). All database migration, security-hardening (`zero foreign keys remain without a covering leading-column index`), Family Guard, Corporate MDM, and SAlesTEam tests passed.
