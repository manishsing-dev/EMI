# COMPLETE_DATABASE_ARCHITECTURE.md — EMIGuard / SalesTeam / Safety Guard / Family Guard Live PostgreSQL & Supabase Architecture Reference

**Initial Read-Only Baseline Audit (UTC):** `2026-12-25 14:51:40.236372+00` (`91` migrations, `105` app tables, `335` app functions — documented in Sections **1–15**)  
**Post-Migration & Clean-Reset Live State (UTC):** `2026-12-25 15:45:00Z` (**`95` applied migrations**, **`113` application tables**, **`358` application functions** on `zemqoiraiiuchmfukirf`, plus clean test-data reset preserving only `msms5476@gmail.com` + MFA + seed catalogs — documented in **Section 14.2** and **Section 16**)  
**Repository Baseline:** `manishsing-dev/EMI` (local working tree ahead of `main` until committed/pushed)

> [!IMPORTANT]
> **Table Count Timeline:** Sections **1–15** contain the full column-by-column catalog from the pre-reset `91`-migration audit (**105** application tables: `public` **53**, `emilock_private` **22**, `corporate_private` **28**, `fg_private` **2**, plus **53** infrastructure/system tables). Applying `010500` (**+6** retail/sales tables) and `010600` (**+2** reliability/entitlement tables) live brought `zemqoiraiiuchmfukirf` to **113 application tables** and **358 application functions** across **95 applied migrations** (see **Section 16**).

## Table of Contents

1. [1. Database Overview](#1-database-overview)
2. [2. Complete Schema Inventory](#2-complete-schema-inventory)
3. [3. Complete Table and Column Details (All 105 Application Tables / 933 Columns)](#3-complete-table-and-column-details)
   - [3.1 Schema: public (53 Tables)](#31-schema-public-53-tables)
   - [3.2 Schema: emilock_private (22 Tables)](#32-schema-emilock_private-22-tables)
   - [3.3 Schema: corporate_private (28 Tables)](#33-schema-corporate_private-28-tables)
   - [3.4 Schema: fg_private (2 Tables)](#34-schema-fg_private-2-tables)
   - [3.5 Supabase-Managed and Infrastructure Tables (53 Tables)](#35-supabase-managed-and-infrastructure-tables-53-tables)
4. [4. Complete Table Relationships (166 Foreign Keys + Logical Links)](#4-complete-table-relationships)
5. [5. Complete Cross-Schema Connections](#5-complete-cross-schema-connections)
6. [6. Complete Entity Relationship and Architecture Diagrams](#6-complete-entity-relationship-and-architecture-diagrams)
7. [7. Complete Database Functions, RPCs & Edge Functions (335 DB Functions + 4 Edge Functions)](#7-complete-database-functions-and-rpcs)
8. [8. Complete Triggers and Scheduled Jobs (76 Triggers + 2 Cron Jobs)](#8-complete-triggers-and-scheduled-jobs)
9. [9. Complete Security and RLS Policies (71 RLS Policies + Grants Matrix)](#9-complete-security-and-rls-policies)
10. [10. Complete Storage Architecture (3 Buckets)](#10-complete-storage-architecture)
11. [11. Complete Indexes, Constraints, Sequences and Enums](#11-complete-indexes-constraints-sequences-and-enums)
12. [12. Application-to-Database Dependency Mapping](#12-application-to-database-dependency-mapping)
13. [13. Complete Business Workflow Mapping (Verified Live Behavior)](#13-complete-business-workflow-mapping-verified-live-behavior)
14. [14. Database Dependency and Complexity Analysis (Observational Only)](#14-database-dependency-and-complexity-analysis-observational-only)
15. [15. Documentation Completeness Verification](#15-documentation-completeness-verification)
16. [16. Ecosystem Simplification, P0 Corporate Reliability & Reconciliation Plan (`010500`–`010600`)](#16-ecosystem-simplification-p0-corporate-reliability-and-reconciliation-plan-010500010600)
17. [17. Safety Guard functional integration and controlled QA](#17-safety-guard-functional-integration-and-controlled-qa)
18. [18. Unified Authentication, User Roles, Organization Access & Routing (`010800`)](#18-unified-authentication-user-roles-organization-access-and-routing-010800)

---

## 1. Database Overview

| Metric | Verified Value | Scope / Notes |
|---|---|---|
| **Database Name** | `postgres` | Connected Supabase PostgreSQL instance (`zemqoiraiiuchmfukirf`) |
| **PostgreSQL Version** | `PostgreSQL 17.12 on aarch64-unknown-linux-gnu, compiled by gcc (GCC) 15.2.0, 64-bit` | 64-bit ARM Linux Supabase managed runtime |
| **Database Size** | `22 MB` (2,28,20,531 bytes) | Verified via `pg_database_size(current_database())` |
| **Total Non-System Schemas** | **14** | **4** app-owned (`public`, `emilock_private`, `corporate_private`, `fg_private`) + **10** Supabase/extension-managed |
| **Total Tables (App / Total)** | **105** app / **158** DB-wide | `public` (53), `emilock_private` (22), `corporate_private` (28), `fg_private` (2); + 53 infrastructure tables |
| **Total Columns (App Schemas)** | **933** | Zero omitted columns across all 105 application tables |
| **Total Views** | **3** DB-wide (**0** app) | `extensions.pg_stat_statements`, `extensions.pg_stat_statements_info`, `vault.decrypted_secrets` |
| **Total App Functions** | **335** | `public` (213), `emilock_private` (104), `corporate_private` (14), `fg_private` (4) |
| **Public RPC Grants (`routine_privileges`)** | **316** grant rows | Covers `authenticated`, `anon`, and `PUBLIC` execute grants across app schemas |
| **Total Non-Internal Triggers** | **76** | Covers `public`, `emilock_private`, `corporate_private`, `storage` (0 on `fg_private`) |
| **Total Indexes (App Schemas)** | **306** | Includes PK indexes, unique indexes, partial indexes, expression indexes, and covering FK indexes |
| **Total Constraints (App Schemas)** | **573** | **105** PKs, **166** FKs, **61** Unique, **241** Check |
| **Total RLS Policies** | **71** | **61** on `public` + **10** on `storage.objects` (all 52 private tables have RLS enabled & zero client grants) |
| **Total Storage Buckets** | **3** | `kyc-private`, `corporate-media`, `corporate-private-media` (all `public = false`) |
| **Total Enum Types** | **13** DB-wide (**0** app) | App schemas use `TEXT + CHECK` constraints rather than custom `CREATE TYPE ... AS ENUM`; 13 enums live in `auth`, `net`, `realtime`, `storage` |
| **Installed Extensions** | **7** | `pg_cron`, `pg_net`, `pg_stat_statements`, `pgcrypto`, `plpgsql`, `supabase_vault`, `uuid-ossp` |
| **Sequences (App + Cron)** | **6** | 4 `BIGINT` audit/command sequences in `public` + 2 in `cron` |
| **Scheduled Cron Jobs** | **2** | `emiguard-push-drain` (`* * * * *`), `safety-guard-report-scheduler` (`*/15 * * * *`) |
| **Last Verification Date** | `2026-12-25` | Live catalog queries executed prior to file generation |

### Distinction: Application-Owned vs. Supabase-Managed Objects
- **Application-Owned (`public`, `emilock_private`, `corporate_private`, `fg_private`):** 105 tables, 933 columns, 335 functions, 76 triggers (note: 10 Storage RLS policies live on `storage.objects` created by app migrations), 61 `public` RLS policies, 4 sequences, 306 indexes, and 573 constraints.
- **Supabase-Managed & Extension Infrastructure (`auth`, `storage`, `realtime`, `net`, `cron`, `vault`, `extensions`, `graphql`, `graphql_public`, `supabase_migrations`):** 53 tables, 3 views, 13 enums, 2 sequences in `cron`, and platform helper functions.

---

## 2. Complete Schema Inventory

| Schema | Owner | Classification | Purpose | Tables | Views | Sequences | Functions | Enums | Dependencies (Outbound) | Dependents (Inbound) | Consuming Apps | Security Boundary |
|---|---|---|---|---:|---:|---:|---:|---:|---|---|---|---|
| `auth` | `supabase_admin` | Supabase-Managed | GoTrue authentication: users, sessions, MFA factors/AMR claims (`aal2`), OAuth, refresh tokens. | 27 | 0 | 1 | 4 | 9 | extensions | public, emilock_private, corporate_private, fg_private | All web/mobile clients via Supabase Auth API | Managed auth schema; referenced via `auth.uid()`, `auth.jwt()`, and FK references to `auth.users(id)` |
| `corporate_private` | `postgres` | Application-Owned (Private) | Safety Guard Multi-Tenant Corporate SaaS domain: company applications, license quotas, reservations, memberships, role_permissions, disclosures, support cases, fleet reports. | 28 | 0 | 0 | 14 | 0 | public, auth, storage, extensions, pg_catalog | public, storage, cron | Admin Web (indirect via public.corporate_* RPCs) | NOT exposed directly as REST tables; RLS enabled + REVOKE ALL on tables; RBAC gated via has_company_permission() & is_platform_reviewer() |
| `cron` | `supabase_admin` | Extension-Managed (`pg_cron`) | PostgreSQL job scheduler (`cron.job`, `cron.job_run_details`). | 2 | 0 | 2 | 7 | 0 | emilock_private, corporate_private | None | Background DB jobs | Executes as `postgres`; triggers push worker and corporate fleet reports |
| `emilock_private` | `postgres` | Application-Owned (Private) | Internal retail & device security logic: hashed enrollment/pairing tokens, QR sessions, push jobs/tokens, tills, return cases, payment links, platform_admins, and SECURITY DEFINER RPC implementations. | 22 | 0 | 0 | 104 | 0 | public, auth, extensions, pg_catalog | public, cron | Edge Functions (service_role), Admin/Android indirectly via public.* RPC wrappers | NOT exposed directly as REST tables; RLS enabled + REVOKE ALL on tables; usage granted to authenticated only for SECURITY INVOKER wrapper calls |
| `extensions` | `postgres` | Extension-Managed | Shared extension objects (`pgcrypto`, `uuid-ossp`, `pg_stat_statements`). | 0 | 2 | 0 | 57 | 0 | None | public, emilock_private, corporate_private, fg_private | SQL functions (`sha256`, `gen_random_uuid`) | Usage granted cleanly |
| `fg_private` | `postgres` | Application-Owned (Private) | Family Guard private credentials & pairing invitations (fg_device_tokens, fg_invitations) + family RBAC helper functions. | 2 | 0 | 0 | 4 | 0 | public, auth, extensions, pg_catalog | public | Android App Family Guard (indirect via public.fg_* RPCs) | NOT exposed directly as REST tables; RLS enabled + REVOKE ALL |
| `graphql` | `supabase_admin` | Supabase-Managed (`pg_graphql`) | Internal GraphQL schema engine. | 0 | 0 | 0 | 0 | 0 | None | None | None (unused by repo) | Managed |
| `graphql_public` | `supabase_admin` | Supabase-Managed (`pg_graphql`) | Public GraphQL RPC entrypoint. | 0 | 0 | 0 | 1 | 0 | graphql | None | None (unused by repo) | Exposed if GraphQL enabled |
| `net` | `supabase_admin` | Extension-Managed (`pg_net`) | Async PostgreSQL HTTP client queue. | 2 | 0 | 1 | 12 | 1 | extensions | None | DB async HTTP (if invoked) | Extension-managed |
| `public` | `pg_database_owner` | Application-Owned (Exposed API) | Primary PostgREST-exposed schema housing EmiLock retail core, Safety Guard company tables, and Family Guard household tables. | 53 | 0 | 4 | 213 | 0 | auth, emilock_private, corporate_private, fg_private, extensions, pg_catalog | emilock_private, corporate_private, fg_private, storage | Admin Web, Customer Web, Android App, Android Admin, Edge Functions | Exposed via PostgREST/Data API; every table enforces RLS + column-level SELECT revocations on raw PII |
| `realtime` | `supabase_admin` | Supabase-Managed | Supabase Realtime CDC / broadcast subscriptions & WAL polling. | 10 | 0 | 1 | 19 | 2 | extensions | Admin Web (workspace_signals / access_signals) | Admin Web (`realtime.ts`) | WebSocket CDC constrained by `public` table RLS |
| `storage` | `supabase_admin` | Supabase-Managed | Object storage metadata (`buckets`, `objects`, S3 multipart, vector buckets). | 10 | 0 | 0 | 24 | 1 | auth | corporate_private | Admin Web (`kyc-private`, `corporate-media`, `corporate-private-media`) | Enforces `storage.objects` RLS via 10 app-defined policies calling `can_access_kyc()`, `has_company_permission()`, and `members` |
| `supabase_migrations` | `postgres` | Supabase CLI Infrastructure | Tracks 91 applied migration versions/names. | 1 | 0 | 0 | 0 | 0 | None | None | Supabase CLI / Deploy | Restricted to `postgres` |
| `vault` | `supabase_admin` | Supabase-Managed (`supabase_vault`) | Encrypted secrets store + decrypted view. | 1 | 1 | 0 | 5 | 0 | extensions | None | Platform infra | Restricted to privileged DB roles |

---

## 3. Complete Table and Column Details
### 3.1 Schema: public (53 Tables)

Contains **53** application tables.

#### `public.access_signals`

- **Business Purpose:** Per-actor membership revision counters notifying staff of role or access updates.
- **Product Ownership:** EmiLock Retail & EMI | **Owner:** `postgres` | **Est. Live Rows:** `2` *(pg_stat_user_tables estimate)* | **Disk Size:** `40960` bytes
- **RLS Enabled:** `true` | **Client Grants:** authenticated:SELECT | **RLS Policies (1):** `own_access_signal` (SELECT)
- **Tenant Isolation Mechanism:** `shop` UUID membership via `public.members` + AAL2 guards (or platform_admin/service boundary)
- **Primary Key:** `access_signals_pkey`: `PRIMARY KEY (actor, shop)`
- **Foreign Keys (1 outgoing / 0 incoming):** Outgoing: `access_signals_shop_fkey`: `FOREIGN KEY (shop) REFERENCES shops(id) ON DELETE CASCADE` (ON DELETE CASCADE) | Incoming from: None
- **Unique Constraints:** None
- **Check Constraints:** None
- **Indexes (2):** `access_signals_pkey` (PK), `access_signals_shop_idx`
- **Triggers (0):** None
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `actor` | `uuid` | NO | `—` | PK | — | Authenticated auth.users UUID of actor/creator |
| `shop` | `uuid` | NO | `—` | FK, PK | `shops(id)` | Tenant shop UUID boundary |
| `revision` | `uuid` | NO | `gen_random_uuid()` | — | — | Domain attribute `revision` on `public.access_signals` |

#### `public.agreement_guarantors`

- **Business Purpose:** Legacy junction table linking public.agreements to public.guarantors (0 live rows).
- **Product Ownership:** EmiLock Retail & EMI | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `16384` bytes
- **RLS Enabled:** `true` | **Client Grants:** authenticated:SELECT | **RLS Policies (1):** `read_agreement_guarantors` (SELECT)
- **Tenant Isolation Mechanism:** `shop` UUID membership via `public.members` + AAL2 guards (or platform_admin/service boundary)
- **Primary Key:** `agreement_guarantors_pkey`: `PRIMARY KEY (shop, loan)`
- **Foreign Keys (2 outgoing / 0 incoming):** Outgoing: `agreement_guarantors_shop_guarantor_fkey`: `FOREIGN KEY (shop, guarantor) REFERENCES guarantors(shop, id)` (ON DELETE NO ACTION); `agreement_guarantors_shop_loan_fkey`: `FOREIGN KEY (shop, loan) REFERENCES agreements(shop, id)` (ON DELETE NO ACTION) | Incoming from: None
- **Unique Constraints:** None
- **Check Constraints:** None
- **Indexes (2):** `agreement_guarantors_by_guarantor`, `agreement_guarantors_pkey` (PK)
- **Triggers (0):** None
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **DEPRECATED / MERGE_CANDIDATE (0 live rows; legacy standalone guarantor)**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `shop` | `uuid` | NO | `—` | FK, PK | `guarantors(shop, id)`; `agreements(shop, id)` | Tenant shop UUID boundary |
| `loan` | `uuid` | NO | `—` | FK, PK | `agreements(shop, id)` | Parent EMI agreement UUID reference |
| `guarantor` | `uuid` | NO | `—` | FK | `guarantors(shop, id)` | Domain attribute `guarantor` on `public.agreement_guarantors` |
| `linked_by` | `uuid` | YES | `auth.uid()` | — | — | Domain attribute `linked_by` on `public.agreement_guarantors` |
| `linked_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |

#### `public.agreements`

- **Business Purpose:** EMI financing contract linking customer + device within a shop; triggers installment schedule generation (activate trigger) and KFS snapshot creation (zz_issue_agreement). Stores enrollment state, token timestamps, release status, cancellation, void, return closure, and corporate employee metadata.
- **Product Ownership:** EmiLock Retail & EMI | **Owner:** `postgres` | **Est. Live Rows:** `4` *(pg_stat_user_tables estimate)* | **Disk Size:** `163840` bytes
- **RLS Enabled:** `true` | **Client Grants:** authenticated:SELECT | **RLS Policies (2):** `own` (INSERT), `visible` (SELECT)
- **Tenant Isolation Mechanism:** `shop` UUID membership via `public.members` + AAL2 guards (or platform_admin/service boundary)
- **Primary Key:** `agreements_pkey`: `PRIMARY KEY (id)`
- **Foreign Keys (2 outgoing / 28 incoming):** Outgoing: `agreements_shop_customer_fkey`: `FOREIGN KEY (shop, customer) REFERENCES customers(shop, id)` (ON DELETE NO ACTION); `agreements_shop_device_fkey`: `FOREIGN KEY (shop, device) REFERENCES devices(shop, id)` (ON DELETE NO ACTION) | Incoming from: `emilock_private.borrower_links`, `emilock_private.device_enrollment_tokens`, `emilock_private.enrollment_qr_sessions`, `emilock_private.payment_links`, `emilock_private.push_jobs`, `emilock_private.push_tokens`, `emilock_private.release_receipts`, `emilock_private.restorations`, `emilock_private.return_cases`, `emilock_private.security_incidents`, `public.agreement_guarantors`, `public.cases`, `public.corporate_consent_acceptances`, `public.corporate_device_assignments`, `public.corporate_device_health_history`, `public.corporate_device_policies`, `public.corporate_policy_versions`, `public.corporate_recovery_incidents`, `public.device_commands`, `public.device_control_commands`, `public.device_control_notices`, `public.device_handovers`, `public.device_heartbeats`, `public.device_locations`, `public.device_management_status`, `public.device_sla_events`, `public.entries`, `public.installments`
- **Unique Constraints:** `agreements_shop_id_key`: `UNIQUE (shop, id)`
- **Check Constraints:** `agreements_enrollment_note_check`: `CHECK (((enrollment_note IS NULL) OR (length(TRIM(BOTH FROM enrollment_note)) <= 500)))`; `agreements_enrollment_reference_check`: `CHECK (((enrollment_reference IS NULL) OR ((length(TRIM(BOTH FROM enrollment_reference)) >= 4) AND (length(TRIM(BOTH FROM enrollment_reference)) <= 80))))`; `agreements_enrollment_status_check`: `CHECK ((enrollment_status = ANY (ARRAY['pending_scan'::text, 'qr_generated'::text, 'device_enrolled'::text, 'verified'::text, 'failed_or_skipped_with_reason'::text])))`; `agreements_imei_override_reason_check`: `CHECK (((imei_override_reason IS NULL) OR (length(TRIM(BOTH FROM imei_override_reason)) <= 500)))`; `agreements_qa_simulated_dpd_check`: `CHECK ((qa_simulated_dpd = ANY (ARRAY[0, 35, 65])))`; `agreements_release_status_check`: `CHECK ((release_status = ANY (ARRAY['not_requested'::text, 'requested'::text, 'pending'::text, 'processing'::text, 'confirmed'::text, 'failed'::text])))`; `agreements_signer_check`: `CHECK ((length(TRIM(BOTH FROM signer)) > 0))`; `agreements_signer_check1`: `CHECK ((length(signer) <= 120))`; `agreements_void_reason_check`: `CHECK (((void_reason IS NULL) OR ((length(TRIM(BOTH FROM void_reason)) >= 5) AND (length(TRIM(BOTH FROM void_reason)) <= 500))))`
- **Indexes (9):** `agreements_active_device_uniq` (UNIQUE), `agreements_by_shop`, `agreements_customer`, `agreements_device`, `agreements_pkey` (PK), `agreements_shop_enrollment_ref_uniq` (UNIQUE), `agreements_shop_enrollment_status_idx`, `agreements_shop_id_key` (UNIQUE), `agreements_shop_voided_idx`
- **Triggers (5):** `activate` -> `public.activate()`, `guard_active_sale` -> `emilock_private.guard_active_record()`, `log_change` -> `public.log_change()`, `notify_workspace` -> `emilock_private.signal_workspace()`, `zz_issue_agreement` -> `emilock_private.issue_document()`
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `shop` | `uuid` | NO | `—` | FK, UNIQUE | `customers(shop, id)`; `devices(shop, id)` | Tenant shop UUID boundary |
| `id` | `uuid` | NO | `gen_random_uuid()` | PK, UNIQUE | — | Primary record UUID identifier |
| `customer` | `uuid` | NO | `—` | FK | `customers(shop, id)` | Domain attribute `customer` on `public.agreements` |
| `device` | `uuid` | NO | `—` | FK | `devices(shop, id)` | Domain attribute `device` on `public.agreements` |
| `price` | `bigint` | NO | `—` | — | — | Monetary value stored in minor units (paise/INR per schema contract) |
| `deposit` | `bigint` | NO | `—` | — | — | Monetary value stored in minor units (paise/INR per schema contract) |
| `fee` | `bigint` | NO | `—` | — | — | Monetary value stored in minor units (paise/INR per schema contract) |
| `bps` | `integer` | NO | `—` | — | — | Domain attribute `bps` on `public.agreements` |
| `months` | `integer` | NO | `—` | — | — | Domain attribute `months` on `public.agreements` |
| `method` | `text` | NO | `—` | — | — | Domain attribute `method` on `public.agreements` |
| `first_due` | `date` | NO | `—` | — | — | Domain attribute `first_due` on `public.agreements` |
| `signer` | `text` | NO | `—` | CHECK | — | Domain attribute `signer` on `public.agreements` |
| `accepted_at` | `timestamp with time zone` | YES | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `actor` | `uuid` | YES | `auth.uid()` | — | — | Authenticated auth.users UUID of actor/creator |
| `enrollment_status` | `text` | NO | `'pending_scan'::text` | CHECK | — | Lifecycle state / role discriminator |
| `enrollment_note` | `text` | YES | `—` | CHECK | — | Domain attribute `enrollment_note` on `public.agreements` |
| `imei_override_reason` | `text` | YES | `—` | CHECK | — | Domain attribute `imei_override_reason` on `public.agreements` |
| `enrollment_reference` | `text` | YES | `—` | CHECK | — | Domain attribute `enrollment_reference` on `public.agreements` |
| `enrollment_token_issued_at` | `timestamp with time zone` | YES | `—` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `enrollment_token_expires_at` | `timestamp with time zone` | YES | `—` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `voided_at` | `timestamp with time zone` | YES | `—` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `voided_by` | `uuid` | YES | `—` | — | — | Domain attribute `voided_by` on `public.agreements` |
| `void_reason` | `text` | YES | `—` | CHECK | — | Domain attribute `void_reason` on `public.agreements` |
| `return_closed_at` | `timestamp with time zone` | YES | `—` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `cancelled_at` | `timestamp with time zone` | YES | `—` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `cancelled_by` | `uuid` | YES | `—` | — | — | Domain attribute `cancelled_by` on `public.agreements` |
| `cancel_reason` | `text` | YES | `—` | — | — | Domain attribute `cancel_reason` on `public.agreements` |
| `archived_at` | `timestamp with time zone` | YES | `—` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `archived_by` | `uuid` | YES | `—` | — | — | Domain attribute `archived_by` on `public.agreements` |
| `archive_reason` | `text` | YES | `—` | — | — | Domain attribute `archive_reason` on `public.agreements` |
| `release_status` | `text` | NO | `'not_requested'::text` | CHECK | — | Lifecycle state / role discriminator |
| `release_reference` | `text` | YES | `—` | — | — | Domain attribute `release_reference` on `public.agreements` |
| `release_reason` | `text` | YES | `—` | — | — | Domain attribute `release_reason` on `public.agreements` |
| `release_requested_at` | `timestamp with time zone` | YES | `—` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `release_confirmed_at` | `timestamp with time zone` | YES | `—` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `location_consent_at` | `timestamp with time zone` | YES | `—` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `location_consent_by` | `uuid` | YES | `—` | — | — | Domain attribute `location_consent_by` on `public.agreements` |
| `is_qa_fixture` | `boolean` | NO | `false` | — | — | Domain attribute `is_qa_fixture` on `public.agreements` |
| `qa_simulated_dpd` | `integer` | NO | `0` | CHECK | — | Domain attribute `qa_simulated_dpd` on `public.agreements` |
| `employee_code` | `text` | YES | `—` | — | — | Domain attribute `employee_code` on `public.agreements` |
| `department` | `text` | YES | `—` | — | — | Domain attribute `department` on `public.agreements` |

#### `public.audit_events`

- **Business Purpose:** Append-only database change audit log populated by generic log_change() triggers across core tables.
- **Product Ownership:** EmiLock Retail & EMI | **Owner:** `postgres` | **Est. Live Rows:** `269` *(pg_stat_user_tables estimate)* | **Disk Size:** `131072` bytes
- **RLS Enabled:** `true` | **Client Grants:** authenticated:SELECT | **RLS Policies (1):** `owner_read` (SELECT)
- **Tenant Isolation Mechanism:** `shop` UUID membership via `public.members` + AAL2 guards (or platform_admin/service boundary)
- **Primary Key:** `audit_events_pkey`: `PRIMARY KEY (id)`
- **Foreign Keys (1 outgoing / 0 incoming):** Outgoing: `audit_events_shop_fkey`: `FOREIGN KEY (shop) REFERENCES shops(id)` (ON DELETE NO ACTION) | Incoming from: None
- **Unique Constraints:** None
- **Check Constraints:** None
- **Indexes (2):** `audit_by_shop`, `audit_events_pkey` (PK)
- **Triggers (0):** None
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | PK | — | Primary record UUID identifier |
| `shop` | `uuid` | NO | `—` | FK | `shops(id)` | Tenant shop UUID boundary |
| `actor` | `uuid` | YES | `—` | — | — | Authenticated auth.users UUID of actor/creator |
| `entity` | `uuid` | NO | `—` | — | — | Domain attribute `entity` on `public.audit_events` |
| `action` | `text` | NO | `—` | — | — | Domain attribute `action` on `public.audit_events` |
| `recorded_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |

#### `public.cases`

- **Business Purpose:** Customer payment dispute records per agreement; an open dispute (resolution IS NULL) places the agreement on enforcement hold.
- **Product Ownership:** EmiLock Retail & EMI | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `32768` bytes
- **RLS Enabled:** `true` | **Client Grants:** authenticated:SELECT | **RLS Policies (3):** `own` (INSERT), `resolve` (UPDATE), `visible` (SELECT)
- **Tenant Isolation Mechanism:** `shop` UUID membership via `public.members` + AAL2 guards (or platform_admin/service boundary)
- **Primary Key:** `cases_pkey`: `PRIMARY KEY (id)`
- **Foreign Keys (1 outgoing / 0 incoming):** Outgoing: `cases_shop_loan_fkey`: `FOREIGN KEY (shop, loan) REFERENCES agreements(shop, id)` (ON DELETE NO ACTION) | Incoming from: None
- **Unique Constraints:** None
- **Check Constraints:** `cases_check`: `CHECK (((length(reason) <= 2000) AND (length(resolution) <= 2000)))`; `cases_reason_check`: `CHECK ((length(TRIM(BOTH FROM reason)) > 0))`; `cases_resolution_check`: `CHECK ((length(TRIM(BOTH FROM resolution)) > 0))`
- **Indexes (3):** `cases_by_shop`, `cases_loan`, `cases_pkey` (PK)
- **Triggers (5):** `lock_disputed_agreement` -> `emilock_private.lock_disputed_agreement()`, `log_change` -> `public.log_change()`, `notify_workspace` -> `emilock_private.signal_workspace()`, `push_dispute` -> `emilock_private.push_event()`, `zz_auto_restore_on_dispute` -> `emilock_private.auto_restore_on_dispute()`
- **Direct App References:** Admin Web: `admin-web/src/shared/lib/hosted.ts:103`
- **Architectural Classification:** **KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `shop` | `uuid` | NO | `—` | FK | `agreements(shop, id)` | Tenant shop UUID boundary |
| `id` | `uuid` | NO | `gen_random_uuid()` | PK | — | Primary record UUID identifier |
| `loan` | `uuid` | NO | `—` | FK | `agreements(shop, id)` | Parent EMI agreement UUID reference |
| `reason` | `text` | NO | `—` | CHECK | — | Domain attribute `reason` on `public.cases` |
| `opened` | `timestamp with time zone` | YES | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `resolution` | `text` | YES | `—` | CHECK | — | Domain attribute `resolution` on `public.cases` |

#### `public.compliance_audit_logs`

- **Business Purpose:** Immutable sequenced RBI/compliance event log tracking sale completion, enrollment tokens, commands, holds, voids, and returns.
- **Product Ownership:** EmiLock Retail & EMI | **Owner:** `postgres` | **Est. Live Rows:** `191` *(pg_stat_user_tables estimate)* | **Disk Size:** `147456` bytes
- **RLS Enabled:** `true` | **Client Grants:** authenticated:SELECT | **RLS Policies (1):** `owner_read_compliance_audit` (SELECT)
- **Tenant Isolation Mechanism:** `shop` UUID membership via `public.members` + AAL2 guards (or platform_admin/service boundary)
- **Primary Key:** `compliance_audit_logs_pkey`: `PRIMARY KEY (id)`
- **Foreign Keys (1 outgoing / 0 incoming):** Outgoing: `compliance_audit_logs_shop_fkey`: `FOREIGN KEY (shop) REFERENCES shops(id)` (ON DELETE NO ACTION) | Incoming from: None
- **Unique Constraints:** `compliance_audit_logs_seq_key`: `UNIQUE (seq)`
- **Check Constraints:** None
- **Indexes (3):** `compliance_audit_by_shop`, `compliance_audit_logs_pkey` (PK), `compliance_audit_logs_seq_key` (UNIQUE)
- **Triggers (1):** `zz_immutable_compliance_audit` -> `emilock_private.prevent_mutation()`
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | PK | — | Primary record UUID identifier |
| `seq` | `bigint` | NO | `nextval('compliance_audit_logs_seq_seq'::regclass)` | UNIQUE | — | Domain attribute `seq` on `public.compliance_audit_logs` |
| `shop` | `uuid` | NO | `—` | FK | `shops(id)` | Tenant shop UUID boundary |
| `loan` | `uuid` | YES | `—` | — | — | Parent EMI agreement UUID reference |
| `actor` | `uuid` | YES | `—` | — | — | Authenticated auth.users UUID of actor/creator |
| `actor_role` | `text` | NO | `—` | — | — | Domain attribute `actor_role` on `public.compliance_audit_logs` |
| `event_type` | `text` | NO | `—` | — | — | Domain attribute `event_type` on `public.compliance_audit_logs` |
| `from_state` | `text` | YES | `—` | — | — | Domain attribute `from_state` on `public.compliance_audit_logs` |
| `to_state` | `text` | YES | `—` | — | — | Domain attribute `to_state` on `public.compliance_audit_logs` |
| `details` | `jsonb` | NO | `'{}'::jsonb` | — | — | Structured JSONB metadata / payload document |
| `recorded_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |

#### `public.corporate_asset_assignments`

- **Business Purpose:** Safety Guard SaaS assignment history binding corporate_assets to corporate_employees with active single-assignment partial unique index.
- **Product Ownership:** Safety Guard (Corporate MDM) | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `40960` bytes
- **RLS Enabled:** `true` | **Client Grants:** authenticated:SELECT | **RLS Policies (1):** `corporate_asset_assignment_read` (SELECT)
- **Tenant Isolation Mechanism:** `company_id` scoped via `has_company_permission()` / platform reviewer checks
- **Primary Key:** `corporate_asset_assignments_pkey`: `PRIMARY KEY (company_id, id)`
- **Foreign Keys (2 outgoing / 1 incoming):** Outgoing: `corporate_asset_assignments_company_id_asset_id_fkey`: `FOREIGN KEY (company_id, asset_id) REFERENCES corporate_assets(company_id, id)` (ON DELETE NO ACTION); `corporate_asset_assignments_company_id_employee_id_fkey`: `FOREIGN KEY (company_id, employee_id) REFERENCES corporate_employees(shop, id)` (ON DELETE NO ACTION) | Incoming from: `corporate_private.disclosure_acknowledgements`
- **Unique Constraints:** None
- **Check Constraints:** `corporate_asset_assignments_check`: `CHECK (((returned_at IS NULL) = (returned_by IS NULL)))`; `corporate_asset_assignments_check1`: `CHECK (((returned_at IS NULL) OR (returned_at >= assigned_at)))`
- **Indexes (5):** `corporate_asset_assignments_pkey` (PK), `corporate_asset_history`, `corporate_asset_one_assignment` (UNIQUE), `corporate_assignments_asset_history_idx`, `corporate_assignments_employee_history_idx`
- **Triggers (1):** `corporate_activity_assignments` -> `corporate_private.audit_workspace_activity()`
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `company_id` | `uuid` | NO | `—` | FK, PK | `corporate_assets(company_id, id)`; `corporate_employees(shop, id)` | Authoritative Safety Guard corporate tenant UUID (= shops.id) |
| `id` | `uuid` | NO | `gen_random_uuid()` | PK | — | Primary record UUID identifier |
| `asset_id` | `uuid` | NO | `—` | FK | `corporate_assets(company_id, id)` | Domain attribute `asset_id` on `public.corporate_asset_assignments` |
| `employee_id` | `uuid` | NO | `—` | FK | `corporate_employees(shop, id)` | Domain attribute `employee_id` on `public.corporate_asset_assignments` |
| `assigned_at` | `timestamp with time zone` | NO | `now()` | CHECK | — | Timestamp with time zone (lifecycle / audit timing) |
| `assigned_by` | `uuid` | NO | `—` | — | — | Domain attribute `assigned_by` on `public.corporate_asset_assignments` |
| `returned_at` | `timestamp with time zone` | YES | `—` | CHECK | — | Timestamp with time zone (lifecycle / audit timing) |
| `returned_by` | `uuid` | YES | `—` | CHECK | — | Domain attribute `returned_by` on `public.corporate_asset_assignments` |

#### `public.corporate_assets`

- **Business Purpose:** Safety Guard SaaS asset registry scoped by company_id with asset tag, branch assignment, and operational state.
- **Product Ownership:** Safety Guard (Corporate MDM) | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `32768` bytes
- **RLS Enabled:** `true` | **Client Grants:** authenticated:SELECT | **RLS Policies (1):** `corporate_asset_read` (SELECT)
- **Tenant Isolation Mechanism:** `company_id` scoped via `has_company_permission()` / platform reviewer checks
- **Primary Key:** `corporate_assets_pkey`: `PRIMARY KEY (company_id, id)`
- **Foreign Keys (2 outgoing / 3 incoming):** Outgoing: `corporate_assets_company_id_branch_id_fkey`: `FOREIGN KEY (company_id, branch_id) REFERENCES corporate_branches(company_id, id)` (ON DELETE NO ACTION); `corporate_assets_company_id_fkey`: `FOREIGN KEY (company_id) REFERENCES corporate_private.companies(company_id)` (ON DELETE NO ACTION) | Incoming from: `corporate_private.device_identities`, `corporate_private.enrollment_reservations`, `public.corporate_asset_assignments`
- **Unique Constraints:** `corporate_assets_company_id_asset_tag_key`: `UNIQUE (company_id, asset_tag)`
- **Check Constraints:** `corporate_assets_asset_tag_check`: `CHECK (((char_length(btrim(asset_tag)) >= 1) AND (char_length(btrim(asset_tag)) <= 100)))`; `corporate_assets_display_name_check`: `CHECK (((char_length(btrim(display_name)) >= 1) AND (char_length(btrim(display_name)) <= 160)))`
- **Indexes (3):** `corporate_assets_branch_idx`, `corporate_assets_company_id_asset_tag_key` (UNIQUE), `corporate_assets_pkey` (PK)
- **Triggers (1):** `corporate_activity_assets` -> `corporate_private.audit_workspace_activity()`
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `company_id` | `uuid` | NO | `—` | FK, PK, UNIQUE | `corporate_branches(company_id, id)`; `corporate_private.companies(company_id)` | Authoritative Safety Guard corporate tenant UUID (= shops.id) |
| `id` | `uuid` | NO | `gen_random_uuid()` | PK | — | Primary record UUID identifier |
| `asset_tag` | `text` | NO | `—` | CHECK, UNIQUE | — | Domain attribute `asset_tag` on `public.corporate_assets` |
| `display_name` | `text` | NO | `—` | CHECK | — | Domain attribute `display_name` on `public.corporate_assets` |
| `branch_id` | `uuid` | YES | `—` | FK | `corporate_branches(company_id, id)` | Domain attribute `branch_id` on `public.corporate_assets` |
| `created_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |

#### `public.corporate_branches`

- **Business Purpose:** Safety Guard SaaS organizational branches under a corporate company_id.
- **Product Ownership:** Safety Guard (Corporate MDM) | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `24576` bytes
- **RLS Enabled:** `true` | **Client Grants:** authenticated:SELECT | **RLS Policies (1):** `corporate_branch_read` (SELECT)
- **Tenant Isolation Mechanism:** `company_id` scoped via `has_company_permission()` / platform reviewer checks
- **Primary Key:** `corporate_branches_pkey`: `PRIMARY KEY (company_id, id)`
- **Foreign Keys (1 outgoing / 3 incoming):** Outgoing: `corporate_branches_company_id_fkey`: `FOREIGN KEY (company_id) REFERENCES corporate_private.companies(company_id)` (ON DELETE NO ACTION) | Incoming from: `corporate_private.memberships`, `public.corporate_assets`, `public.corporate_departments`
- **Unique Constraints:** `corporate_branches_company_id_name_key`: `UNIQUE (company_id, name)`
- **Check Constraints:** `corporate_branches_name_check`: `CHECK ((btrim(name) <> ''::text))`
- **Indexes (2):** `corporate_branches_company_id_name_key` (UNIQUE), `corporate_branches_pkey` (PK)
- **Triggers (1):** `corporate_activity_branches` -> `corporate_private.audit_workspace_activity()`
- **Direct App References:** Admin Web: `admin-web/src/modules/corporate/pages/corporate-applications.tsx:737`
- **Architectural Classification:** **KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `company_id` | `uuid` | NO | `—` | FK, PK, UNIQUE | `corporate_private.companies(company_id)` | Authoritative Safety Guard corporate tenant UUID (= shops.id) |
| `id` | `uuid` | NO | `gen_random_uuid()` | PK | — | Primary record UUID identifier |
| `name` | `text` | NO | `—` | CHECK, UNIQUE | — | Domain attribute `name` on `public.corporate_branches` |

#### `public.corporate_company_settings`

- **Business Purpose:** Corporate tenant branding & lock-screen recovery contact configuration (logo_path, accent_color, support_phone, return_message, lock_screen_fields).
- **Product Ownership:** Safety Guard (Corporate MDM) | **Owner:** `postgres` | **Est. Live Rows:** `1` *(pg_stat_user_tables estimate)* | **Disk Size:** `32768` bytes
- **RLS Enabled:** `true` | **Client Grants:** authenticated:SELECT | **RLS Policies (1):** `read_corporate_settings` (SELECT)
- **Tenant Isolation Mechanism:** `shop` UUID membership via `public.members` + AAL2 guards (or platform_admin/service boundary)
- **Primary Key:** `corporate_company_settings_pkey`: `PRIMARY KEY (shop)`
- **Foreign Keys (1 outgoing / 0 incoming):** Outgoing: `corporate_company_settings_shop_fkey`: `FOREIGN KEY (shop) REFERENCES shops(id) ON DELETE CASCADE` (ON DELETE CASCADE) | Incoming from: None
- **Unique Constraints:** None
- **Check Constraints:** `corporate_company_settings_accent_color_check`: `CHECK (((accent_color IS NULL) OR (accent_color ~ '^#[0-9a-fA-F]{6}$'::text)))`
- **Indexes (1):** `corporate_company_settings_pkey` (PK)
- **Triggers (1):** `corporate_activity_settings` -> `corporate_private.audit_workspace_activity()`
- **Direct App References:** Admin Web: `admin-web/src/modules/corporate/pages/corporate-mdm.tsx:225`
- **Architectural Classification:** **KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `shop` | `uuid` | NO | `—` | FK, PK | `shops(id)` | Tenant shop UUID boundary |
| `company_name` | `text` | NO | `''::text` | — | — | Domain attribute `company_name` on `public.corporate_company_settings` |
| `logo_path` | `text` | YES | `—` | — | — | Domain attribute `logo_path` on `public.corporate_company_settings` |
| `address` | `text` | NO | `''::text` | — | — | Domain attribute `address` on `public.corporate_company_settings` |
| `support_phone` | `text` | NO | `''::text` | — | — | Domain attribute `support_phone` on `public.corporate_company_settings` |
| `return_message` | `text` | NO | `'If found, please return to the company IT department.'::text` | — | — | Domain attribute `return_message` on `public.corporate_company_settings` |
| `lock_screen_fields` | `jsonb` | NO | `jsonb_build_object('show_company_name', true, 'show_logo', true, 'show_employee_name', true, 'show_employee_code', true, 'show_department', true, 'show_device_model', true, 'show_serial_tail', true, 'show_asset_id', true, 'show_support_phone', true, 'show_return_message', true, 'show_home_address', false, 'show_personal_mobile', false)` | — | — | Structured JSONB metadata / payload document |
| `updated_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `accent_color` | `text` | YES | `—` | CHECK | — | Domain attribute `accent_color` on `public.corporate_company_settings` |

#### `public.corporate_consent_acceptances`

- **Business Purpose:** Recorded employee acceptances of corporate consent versions.
- **Product Ownership:** Safety Guard (Corporate MDM) | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `24576` bytes
- **RLS Enabled:** `true` | **Client Grants:** authenticated:SELECT | **RLS Policies (1):** `read_corporate_consent_acceptances` (SELECT)
- **Tenant Isolation Mechanism:** `shop` UUID membership via `public.members` + AAL2 guards (or platform_admin/service boundary)
- **Primary Key:** `corporate_consent_acceptances_pkey`: `PRIMARY KEY (id)`
- **Foreign Keys (2 outgoing / 0 incoming):** Outgoing: `corporate_consent_acceptances_shop_employee_id_fkey`: `FOREIGN KEY (shop, employee_id) REFERENCES corporate_employees(shop, id) ON DELETE SET NULL` (ON DELETE SET NULL); `corporate_consent_acceptances_shop_loan_fkey`: `FOREIGN KEY (shop, loan) REFERENCES agreements(shop, id) ON DELETE CASCADE` (ON DELETE CASCADE) | Incoming from: None
- **Unique Constraints:** None
- **Check Constraints:** None
- **Indexes (3):** `corporate_consent_acceptances_emp_idx`, `corporate_consent_acceptances_loan_idx`, `corporate_consent_acceptances_pkey` (PK)
- **Triggers (0):** None
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | PK | — | Primary record UUID identifier |
| `shop` | `uuid` | NO | `—` | FK | `corporate_employees(shop, id)`; `agreements(shop, id)` | Tenant shop UUID boundary |
| `loan` | `uuid` | NO | `—` | FK | `agreements(shop, id)` | Parent EMI agreement UUID reference |
| `employee_id` | `uuid` | YES | `—` | FK | `corporate_employees(shop, id)` | Domain attribute `employee_id` on `public.corporate_consent_acceptances` |
| `version` | `integer` | NO | `—` | — | — | Domain attribute `version` on `public.corporate_consent_acceptances` |
| `accepted_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |

#### `public.corporate_consent_versions`

- **Business Purpose:** Published corporate monitoring/disclosure versions requiring employee acknowledgment.
- **Product Ownership:** Safety Guard (Corporate MDM) | **Owner:** `postgres` | **Est. Live Rows:** `2` *(pg_stat_user_tables estimate)* | **Disk Size:** `49152` bytes
- **RLS Enabled:** `true` | **Client Grants:** authenticated:SELECT | **RLS Policies (1):** `read_corporate_consent_versions` (SELECT)
- **Tenant Isolation Mechanism:** `shop` UUID membership via `public.members` + AAL2 guards (or platform_admin/service boundary)
- **Primary Key:** `corporate_consent_versions_pkey`: `PRIMARY KEY (id)`
- **Foreign Keys (1 outgoing / 0 incoming):** Outgoing: `corporate_consent_versions_shop_fkey`: `FOREIGN KEY (shop) REFERENCES shops(id) ON DELETE CASCADE` (ON DELETE CASCADE) | Incoming from: None
- **Unique Constraints:** `corporate_consent_versions_shop_version_key`: `UNIQUE (shop, version)`
- **Check Constraints:** `corporate_consent_versions_version_check`: `CHECK ((version >= 1))`
- **Indexes (2):** `corporate_consent_versions_pkey` (PK), `corporate_consent_versions_shop_version_key` (UNIQUE)
- **Triggers (0):** None
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | PK | — | Primary record UUID identifier |
| `shop` | `uuid` | NO | `—` | FK, UNIQUE | `shops(id)` | Tenant shop UUID boundary |
| `version` | `integer` | NO | `—` | CHECK, UNIQUE | — | Domain attribute `version` on `public.corporate_consent_versions` |
| `title` | `text` | NO | `—` | — | — | Domain attribute `title` on `public.corporate_consent_versions` |
| `body` | `text` | NO | `—` | — | — | Domain attribute `body` on `public.corporate_consent_versions` |
| `published_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `published_by` | `uuid` | YES | `auth.uid()` | — | — | Domain attribute `published_by` on `public.corporate_consent_versions` |

#### `public.corporate_departments`

- **Business Purpose:** Safety Guard SaaS departments scoped under a corporate branch.
- **Product Ownership:** Safety Guard (Corporate MDM) | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `24576` bytes
- **RLS Enabled:** `true` | **Client Grants:** authenticated:SELECT | **RLS Policies (1):** `corporate_department_read` (SELECT)
- **Tenant Isolation Mechanism:** `company_id` scoped via `has_company_permission()` / platform reviewer checks
- **Primary Key:** `corporate_departments_pkey`: `PRIMARY KEY (company_id, id)`
- **Foreign Keys (1 outgoing / 3 incoming):** Outgoing: `corporate_departments_company_id_branch_id_fkey`: `FOREIGN KEY (company_id, branch_id) REFERENCES corporate_branches(company_id, id)` (ON DELETE NO ACTION) | Incoming from: `corporate_private.memberships`, `public.corporate_employees`, `public.corporate_teams`
- **Unique Constraints:** `corporate_departments_company_id_branch_id_name_key`: `UNIQUE (company_id, branch_id, name)`
- **Check Constraints:** `corporate_departments_name_check`: `CHECK ((btrim(name) <> ''::text))`
- **Indexes (2):** `corporate_departments_company_id_branch_id_name_key` (UNIQUE), `corporate_departments_pkey` (PK)
- **Triggers (1):** `corporate_activity_departments` -> `corporate_private.audit_workspace_activity()`
- **Direct App References:** Admin Web: `admin-web/src/modules/corporate/pages/corporate-applications.tsx:738`
- **Architectural Classification:** **KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `company_id` | `uuid` | NO | `—` | FK, PK, UNIQUE | `corporate_branches(company_id, id)` | Authoritative Safety Guard corporate tenant UUID (= shops.id) |
| `id` | `uuid` | NO | `gen_random_uuid()` | PK | — | Primary record UUID identifier |
| `branch_id` | `uuid` | NO | `—` | FK, UNIQUE | `corporate_branches(company_id, id)` | Domain attribute `branch_id` on `public.corporate_departments` |
| `name` | `text` | NO | `—` | CHECK, UNIQUE | — | Domain attribute `name` on `public.corporate_departments` |

#### `public.corporate_device_assignments`

- **Business Purpose:** Legacy shop-scoped device assignment history linking agreements (loan) to corporate_employees.
- **Product Ownership:** Safety Guard (Corporate MDM) | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `40960` bytes
- **RLS Enabled:** `true` | **Client Grants:** authenticated:SELECT | **RLS Policies (1):** `read_corporate_assignments` (SELECT)
- **Tenant Isolation Mechanism:** `shop` UUID membership via `public.members` + AAL2 guards (or platform_admin/service boundary)
- **Primary Key:** `corporate_device_assignments_pkey`: `PRIMARY KEY (id)`
- **Foreign Keys (3 outgoing / 0 incoming):** Outgoing: `corporate_device_assignments_shop_device_fkey`: `FOREIGN KEY (shop, device) REFERENCES devices(shop, id) ON DELETE CASCADE` (ON DELETE CASCADE); `corporate_device_assignments_shop_employee_id_fkey`: `FOREIGN KEY (shop, employee_id) REFERENCES corporate_employees(shop, id) ON DELETE RESTRICT` (ON DELETE RESTRICT); `corporate_device_assignments_shop_loan_fkey`: `FOREIGN KEY (shop, loan) REFERENCES agreements(shop, id) ON DELETE CASCADE` (ON DELETE CASCADE) | Incoming from: None
- **Unique Constraints:** None
- **Check Constraints:** `corporate_device_assignments_note_check`: `CHECK ((length(note) <= 500))`
- **Indexes (4):** `corporate_assignments_employee_idx`, `corporate_assignments_shop_device_idx`, `corporate_assignments_shop_loan_idx`, `corporate_device_assignments_pkey` (PK)
- **Triggers (0):** None
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **REQUIRES_FURTHER_VERIFICATION (hybrid legacy shop vs SaaS boundary)**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | PK | — | Primary record UUID identifier |
| `shop` | `uuid` | NO | `—` | FK | `devices(shop, id)`; `corporate_employees(shop, id)`; `agreements(shop, id)` | Tenant shop UUID boundary |
| `loan` | `uuid` | NO | `—` | FK | `agreements(shop, id)` | Parent EMI agreement UUID reference |
| `device` | `uuid` | NO | `—` | FK | `devices(shop, id)` | Domain attribute `device` on `public.corporate_device_assignments` |
| `employee_id` | `uuid` | NO | `—` | FK | `corporate_employees(shop, id)` | Domain attribute `employee_id` on `public.corporate_device_assignments` |
| `assigned_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `returned_at` | `timestamp with time zone` | YES | `—` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `assigned_by` | `uuid` | YES | `auth.uid()` | — | — | Domain attribute `assigned_by` on `public.corporate_device_assignments` |
| `note` | `text` | NO | `''::text` | CHECK | — | Domain attribute `note` on `public.corporate_device_assignments` |

#### `public.corporate_device_health_history`

- **Business Purpose:** Android device security posture telemetry (battery, storage, screen lock, encryption, integrity compromise, patch level) synced via device_report_health_by_token.
- **Product Ownership:** Safety Guard (Corporate MDM) | **Owner:** `postgres` | **Est. Live Rows:** `82` *(pg_stat_user_tables estimate)* | **Disk Size:** `131072` bytes
- **RLS Enabled:** `true` | **Client Grants:** authenticated:SELECT | **RLS Policies (1):** `read_corporate_health_history` (SELECT)
- **Tenant Isolation Mechanism:** `shop` UUID membership via `public.members` + AAL2 guards (or platform_admin/service boundary)
- **Primary Key:** `corporate_device_health_history_pkey`: `PRIMARY KEY (id)`
- **Foreign Keys (2 outgoing / 0 incoming):** Outgoing: `corporate_device_health_history_shop_device_fkey`: `FOREIGN KEY (shop, device) REFERENCES devices(shop, id) ON DELETE CASCADE` (ON DELETE CASCADE); `corporate_device_health_history_shop_loan_fkey`: `FOREIGN KEY (shop, loan) REFERENCES agreements(shop, id) ON DELETE CASCADE` (ON DELETE CASCADE) | Incoming from: None
- **Unique Constraints:** None
- **Check Constraints:** `corporate_device_health_history_battery_pct_check`: `CHECK (((battery_pct IS NULL) OR ((battery_pct >= 0) AND (battery_pct <= 100))))`; `corporate_device_health_history_storage_available_mb_check`: `CHECK (((storage_available_mb IS NULL) OR (storage_available_mb >= 0)))`; `corporate_device_health_history_storage_total_mb_check`: `CHECK (((storage_total_mb IS NULL) OR (storage_total_mb >= 0)))`
- **Indexes (3):** `corporate_device_health_history_pkey` (PK), `corporate_health_shop_device_idx`, `corporate_health_shop_loan_time_idx`
- **Triggers (0):** None
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | PK | — | Primary record UUID identifier |
| `shop` | `uuid` | NO | `—` | FK | `devices(shop, id)`; `agreements(shop, id)` | Tenant shop UUID boundary |
| `loan` | `uuid` | NO | `—` | FK | `agreements(shop, id)` | Parent EMI agreement UUID reference |
| `device` | `uuid` | NO | `—` | FK | `devices(shop, id)` | Domain attribute `device` on `public.corporate_device_health_history` |
| `manufacturer` | `text` | NO | `''::text` | — | — | Domain attribute `manufacturer` on `public.corporate_device_health_history` |
| `model` | `text` | NO | `''::text` | — | — | Domain attribute `model` on `public.corporate_device_health_history` |
| `android_version` | `text` | NO | `''::text` | — | — | Domain attribute `android_version` on `public.corporate_device_health_history` |
| `security_patch` | `text` | NO | `''::text` | — | — | Domain attribute `security_patch` on `public.corporate_device_health_history` |
| `serial_tail` | `text` | NO | `''::text` | — | — | Domain attribute `serial_tail` on `public.corporate_device_health_history` |
| `battery_pct` | `integer` | YES | `—` | CHECK | — | Domain attribute `battery_pct` on `public.corporate_device_health_history` |
| `charging` | `boolean` | YES | `—` | — | — | Domain attribute `charging` on `public.corporate_device_health_history` |
| `storage_total_mb` | `bigint` | YES | `—` | CHECK | — | Domain attribute `storage_total_mb` on `public.corporate_device_health_history` |
| `storage_available_mb` | `bigint` | YES | `—` | CHECK | — | Domain attribute `storage_available_mb` on `public.corporate_device_health_history` |
| `screen_lock_compliant` | `boolean` | YES | `—` | — | — | Domain attribute `screen_lock_compliant` on `public.corporate_device_health_history` |
| `encryption_compliant` | `boolean` | YES | `—` | — | — | Domain attribute `encryption_compliant` on `public.corporate_device_health_history` |
| `integrity_compromised` | `boolean` | YES | `—` | — | — | Domain attribute `integrity_compromised` on `public.corporate_device_health_history` |
| `app_version` | `text` | NO | `''::text` | — | — | Domain attribute `app_version` on `public.corporate_device_health_history` |
| `applied_policy_version` | `integer` | YES | `—` | — | — | Domain attribute `applied_policy_version` on `public.corporate_device_health_history` |
| `confirmed_policy_status` | `text` | NO | `'unconfirmed'::text` | — | — | Lifecycle state / role discriminator |
| `update_available` | `boolean` | YES | `—` | — | — | Domain attribute `update_available` on `public.corporate_device_health_history` |
| `capabilities` | `jsonb` | NO | `'{}'::jsonb` | — | — | Structured JSONB metadata / payload document |
| `recorded_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |

#### `public.corporate_device_policies`

- **Business Purpose:** Company-wide default and per-device JSON MDM policy settings scoped by shop.
- **Product Ownership:** Safety Guard (Corporate MDM) | **Owner:** `postgres` | **Est. Live Rows:** `1` *(pg_stat_user_tables estimate)* | **Disk Size:** `57344` bytes
- **RLS Enabled:** `true` | **Client Grants:** authenticated:SELECT | **RLS Policies (1):** `read_corporate_policies` (SELECT)
- **Tenant Isolation Mechanism:** `shop` UUID membership via `public.members` + AAL2 guards (or platform_admin/service boundary)
- **Primary Key:** `corporate_device_policies_pkey`: `PRIMARY KEY (id)`
- **Foreign Keys (2 outgoing / 0 incoming):** Outgoing: `corporate_device_policies_shop_fkey`: `FOREIGN KEY (shop) REFERENCES shops(id) ON DELETE CASCADE` (ON DELETE CASCADE); `corporate_device_policies_shop_loan_fkey`: `FOREIGN KEY (shop, loan) REFERENCES agreements(shop, id) ON DELETE CASCADE` (ON DELETE CASCADE) | Incoming from: None
- **Unique Constraints:** None
- **Check Constraints:** `corporate_device_policies_password_min_length_check`: `CHECK (((password_min_length >= 4) AND (password_min_length <= 16)))`
- **Indexes (3):** `corporate_device_policies_default_idx` (UNIQUE), `corporate_device_policies_loan_idx` (UNIQUE), `corporate_device_policies_pkey` (PK)
- **Triggers (0):** None
- **Direct App References:** Admin Web: `admin-web/src/modules/corporate/pages/corporate-mdm.tsx:226`
- **Architectural Classification:** **KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | PK | — | Primary record UUID identifier |
| `shop` | `uuid` | NO | `—` | FK | `shops(id)`; `agreements(shop, id)` | Tenant shop UUID boundary |
| `loan` | `uuid` | YES | `—` | FK | `agreements(shop, id)` | Parent EMI agreement UUID reference |
| `camera_disabled` | `boolean` | NO | `false` | — | — | Domain attribute `camera_disabled` on `public.corporate_device_policies` |
| `screenshots_disabled` | `boolean` | NO | `false` | — | — | Domain attribute `screenshots_disabled` on `public.corporate_device_policies` |
| `usb_file_transfer_disabled` | `boolean` | NO | `false` | — | — | Domain attribute `usb_file_transfer_disabled` on `public.corporate_device_policies` |
| `external_storage_disabled` | `boolean` | NO | `false` | — | — | Domain attribute `external_storage_disabled` on `public.corporate_device_policies` |
| `bluetooth_sharing_disabled` | `boolean` | NO | `false` | — | — | Domain attribute `bluetooth_sharing_disabled` on `public.corporate_device_policies` |
| `printing_disabled` | `boolean` | NO | `false` | — | — | Domain attribute `printing_disabled` on `public.corporate_device_policies` |
| `unknown_sources_disabled` | `boolean` | NO | `true` | — | — | Domain attribute `unknown_sources_disabled` on `public.corporate_device_policies` |
| `hotspot_disabled` | `boolean` | NO | `false` | — | — | Domain attribute `hotspot_disabled` on `public.corporate_device_policies` |
| `wifi_config_disabled` | `boolean` | NO | `false` | — | — | Domain attribute `wifi_config_disabled` on `public.corporate_device_policies` |
| `factory_reset_disabled` | `boolean` | NO | `true` | — | — | Domain attribute `factory_reset_disabled` on `public.corporate_device_policies` |
| `safe_boot_disabled` | `boolean` | NO | `true` | — | — | Domain attribute `safe_boot_disabled` on `public.corporate_device_policies` |
| `debugging_features_disabled` | `boolean` | NO | `true` | — | — | Domain attribute `debugging_features_disabled` on `public.corporate_device_policies` |
| `add_user_disabled` | `boolean` | NO | `true` | — | — | Domain attribute `add_user_disabled` on `public.corporate_device_policies` |
| `modify_accounts_disabled` | `boolean` | NO | `false` | — | — | Domain attribute `modify_accounts_disabled` on `public.corporate_device_policies` |
| `app_allowlist` | `jsonb` | NO | `'[]'::jsonb` | — | — | Structured JSONB metadata / payload document |
| `app_blocklist` | `jsonb` | NO | `'[]'::jsonb` | — | — | Structured JSONB metadata / payload document |
| `website_blocklist` | `jsonb` | NO | `'[]'::jsonb` | — | — | Structured JSONB metadata / payload document |
| `password_min_length` | `integer` | NO | `6` | CHECK | — | Domain attribute `password_min_length` on `public.corporate_device_policies` |
| `updated_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |

#### `public.corporate_employees`

- **Business Purpose:** Corporate employee directory supporting both legacy shop bridge and SaaS unit_id/work_email indexing with restrictive saas_directory_boundary RLS.
- **Product Ownership:** Safety Guard (Corporate MDM) | **Owner:** `postgres` | **Est. Live Rows:** `1` *(pg_stat_user_tables estimate)* | **Disk Size:** `106496` bytes
- **RLS Enabled:** `true` | **Client Grants:** authenticated:SELECT | **RLS Policies (2):** `read_corporate_employees` (SELECT), `saas_directory_boundary` (SELECT)
- **Tenant Isolation Mechanism:** `shop` UUID membership via `public.members` + AAL2 guards (or platform_admin/service boundary)
- **Primary Key:** `corporate_employees_pkey`: `PRIMARY KEY (id)`
- **Foreign Keys (2 outgoing / 3 incoming):** Outgoing: `corporate_employees_shop_fkey`: `FOREIGN KEY (shop) REFERENCES shops(id) ON DELETE CASCADE` (ON DELETE CASCADE); `corporate_employees_shop_unit_id_fkey`: `FOREIGN KEY (shop, unit_id) REFERENCES corporate_departments(company_id, id)` (ON DELETE NO ACTION) | Incoming from: `public.corporate_asset_assignments`, `public.corporate_consent_acceptances`, `public.corporate_device_assignments`
- **Unique Constraints:** `corporate_employees_shop_employee_code_key`: `UNIQUE (shop, employee_code)`; `corporate_employees_shop_id_key`: `UNIQUE (shop, id)`
- **Check Constraints:** `corporate_employees_department_check`: `CHECK ((length(department) <= 80))`; `corporate_employees_employee_code_check`: `CHECK (((length(TRIM(BOTH FROM employee_code)) >= 1) AND (length(TRIM(BOTH FROM employee_code)) <= 40)))`; `corporate_employees_home_address_check`: `CHECK ((length(home_address) <= 300))`; `corporate_employees_job_title_check`: `CHECK ((length(job_title) <= 100))`; `corporate_employees_name_check`: `CHECK (((length(TRIM(BOTH FROM name)) >= 2) AND (length(TRIM(BOTH FROM name)) <= 120)))`; `corporate_employees_phone_check`: `CHECK ((length(phone) <= 24))`; `corporate_employees_work_email_check`: `CHECK (((length(work_email) <= 254) AND (work_email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'::text)))`
- **Indexes (6):** `corporate_employees_pkey` (PK), `corporate_employees_shop_active_idx`, `corporate_employees_shop_employee_code_key` (UNIQUE), `corporate_employees_shop_id_key` (UNIQUE), `corporate_unit_people`, `corporate_work_email` (UNIQUE)
- **Triggers (1):** `corporate_activity_employees` -> `corporate_private.audit_workspace_activity()`
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **REQUIRES_FURTHER_VERIFICATION (hybrid legacy shop vs SaaS boundary)**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | PK, UNIQUE | — | Primary record UUID identifier |
| `shop` | `uuid` | NO | `—` | FK, UNIQUE | `shops(id)`; `corporate_departments(company_id, id)` | Tenant shop UUID boundary |
| `name` | `text` | NO | `—` | CHECK | — | Domain attribute `name` on `public.corporate_employees` |
| `employee_code` | `text` | NO | `—` | CHECK, UNIQUE | — | Domain attribute `employee_code` on `public.corporate_employees` |
| `department` | `text` | NO | `''::text` | CHECK | — | Domain attribute `department` on `public.corporate_employees` |
| `phone` | `text` | NO | `''::text` | CHECK | — | Sensitive / PII identifier (direct SELECT restricted by column grants or RPC masking) |
| `active` | `boolean` | NO | `true` | — | — | Domain attribute `active` on `public.corporate_employees` |
| `created_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `updated_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `photo_path` | `text` | YES | `—` | — | — | Domain attribute `photo_path` on `public.corporate_employees` |
| `home_address` | `text` | NO | `''::text` | CHECK | — | Domain attribute `home_address` on `public.corporate_employees` |
| `unit_id` | `uuid` | YES | `—` | FK | `corporate_departments(company_id, id)` | Domain attribute `unit_id` on `public.corporate_employees` |
| `work_email` | `text` | YES | `—` | CHECK | — | Sensitive / PII identifier (direct SELECT restricted by column grants or RPC masking) |
| `job_title` | `text` | YES | `—` | CHECK | — | Domain attribute `job_title` on `public.corporate_employees` |

#### `public.corporate_managed_apps`

- **Business Purpose:** Requested managed Google Play app install/uninstall intents scoped by shop.
- **Product Ownership:** Safety Guard (Corporate MDM) | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `24576` bytes
- **RLS Enabled:** `true` | **Client Grants:** authenticated:SELECT | **RLS Policies (1):** `read_corporate_managed_apps` (SELECT)
- **Tenant Isolation Mechanism:** `shop` UUID membership via `public.members` + AAL2 guards (or platform_admin/service boundary)
- **Primary Key:** `corporate_managed_apps_pkey`: `PRIMARY KEY (id)`
- **Foreign Keys (1 outgoing / 0 incoming):** Outgoing: `corporate_managed_apps_shop_fkey`: `FOREIGN KEY (shop) REFERENCES shops(id) ON DELETE CASCADE` (ON DELETE CASCADE) | Incoming from: None
- **Unique Constraints:** None
- **Check Constraints:** `corporate_managed_apps_action_type_check`: `CHECK ((action_type = ANY (ARRAY['install'::text, 'remove'::text])))`; `corporate_managed_apps_display_name_check`: `CHECK (((length(TRIM(BOTH FROM display_name)) >= 1) AND (length(TRIM(BOTH FROM display_name)) <= 120)))`; `corporate_managed_apps_package_name_check`: `CHECK ((package_name ~ '^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z0-9_]+)+$'::text))`; `corporate_managed_apps_status_check`: `CHECK ((status = ANY (ARRAY['awaiting_google_enterprise'::text, 'queued'::text, 'applied'::text, 'failed'::text])))`
- **Indexes (2):** `corporate_managed_apps_pkey` (PK), `corporate_managed_apps_shop_idx`
- **Triggers (0):** None
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | PK | — | Primary record UUID identifier |
| `shop` | `uuid` | NO | `—` | FK | `shops(id)` | Tenant shop UUID boundary |
| `package_name` | `text` | NO | `—` | CHECK | — | Domain attribute `package_name` on `public.corporate_managed_apps` |
| `display_name` | `text` | NO | `—` | CHECK | — | Domain attribute `display_name` on `public.corporate_managed_apps` |
| `action_type` | `text` | NO | `—` | CHECK | — | Domain attribute `action_type` on `public.corporate_managed_apps` |
| `status` | `text` | NO | `'awaiting_google_enterprise'::text` | CHECK | — | Lifecycle state / role discriminator |
| `requested_by` | `uuid` | YES | `auth.uid()` | — | — | Domain attribute `requested_by` on `public.corporate_managed_apps` |
| `requested_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `updated_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |

#### `public.corporate_policy_versions`

- **Business Purpose:** Historical versioned policy snapshots across default, branch, department, and device scopes.
- **Product Ownership:** Safety Guard (Corporate MDM) | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `32768` bytes
- **RLS Enabled:** `true` | **Client Grants:** authenticated:SELECT | **RLS Policies (1):** `read_corporate_policy_versions` (SELECT)
- **Tenant Isolation Mechanism:** `shop` UUID membership via `public.members` + AAL2 guards (or platform_admin/service boundary)
- **Primary Key:** `corporate_policy_versions_pkey`: `PRIMARY KEY (id)`
- **Foreign Keys (2 outgoing / 0 incoming):** Outgoing: `corporate_policy_versions_shop_fkey`: `FOREIGN KEY (shop) REFERENCES shops(id) ON DELETE CASCADE` (ON DELETE CASCADE); `corporate_policy_versions_shop_loan_fkey`: `FOREIGN KEY (shop, loan) REFERENCES agreements(shop, id) ON DELETE CASCADE` (ON DELETE CASCADE) | Incoming from: None
- **Unique Constraints:** None
- **Check Constraints:** `corporate_policy_versions_scope_check`: `CHECK ((scope = ANY (ARRAY['default'::text, 'branch'::text, 'department'::text, 'device'::text])))`; `corporate_policy_versions_version_check`: `CHECK ((version >= 1))`
- **Indexes (3):** `corporate_policy_versions_pkey` (PK), `corporate_policy_versions_shop_idx`, `corporate_policy_versions_shop_loan_idx`
- **Triggers (0):** None
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | PK | — | Primary record UUID identifier |
| `shop` | `uuid` | NO | `—` | FK | `shops(id)`; `agreements(shop, id)` | Tenant shop UUID boundary |
| `loan` | `uuid` | YES | `—` | FK | `agreements(shop, id)` | Parent EMI agreement UUID reference |
| `version` | `integer` | NO | `—` | CHECK | — | Domain attribute `version` on `public.corporate_policy_versions` |
| `scope` | `text` | NO | `—` | CHECK | — | Domain attribute `scope` on `public.corporate_policy_versions` |
| `scope_key` | `text` | NO | `''::text` | — | — | Domain attribute `scope_key` on `public.corporate_policy_versions` |
| `policy` | `jsonb` | NO | `'{}'::jsonb` | — | — | Structured JSONB metadata / payload document |
| `archived` | `boolean` | NO | `false` | — | — | Domain attribute `archived` on `public.corporate_policy_versions` |
| `created_by` | `uuid` | YES | `auth.uid()` | — | — | Authenticated auth.users UUID of actor/creator |
| `created_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |

#### `public.corporate_recovery_incidents`

- **Business Purpose:** Authorized lost/stolen corporate handset recovery workflow with recovery message and resolution audit trail.
- **Product Ownership:** Safety Guard (Corporate MDM) | **Owner:** `postgres` | **Est. Live Rows:** `3` *(pg_stat_user_tables estimate)* | **Disk Size:** `65536` bytes
- **RLS Enabled:** `true` | **Client Grants:** authenticated:SELECT | **RLS Policies (1):** `read_corporate_recovery_incidents` (SELECT)
- **Tenant Isolation Mechanism:** `shop` UUID membership via `public.members` + AAL2 guards (or platform_admin/service boundary)
- **Primary Key:** `corporate_recovery_incidents_pkey`: `PRIMARY KEY (id)`
- **Foreign Keys (2 outgoing / 0 incoming):** Outgoing: `corporate_recovery_incidents_shop_device_fkey`: `FOREIGN KEY (shop, device) REFERENCES devices(shop, id) ON DELETE CASCADE` (ON DELETE CASCADE); `corporate_recovery_incidents_shop_loan_fkey`: `FOREIGN KEY (shop, loan) REFERENCES agreements(shop, id) ON DELETE CASCADE` (ON DELETE CASCADE) | Incoming from: None
- **Unique Constraints:** None
- **Check Constraints:** `corporate_recovery_incidents_incident_type_check`: `CHECK ((incident_type = ANY (ARRAY['lost'::text, 'stolen'::text])))`; `corporate_recovery_incidents_reason_check`: `CHECK (((length(TRIM(BOTH FROM reason)) >= 5) AND (length(TRIM(BOTH FROM reason)) <= 500)))`; `corporate_recovery_incidents_status_check`: `CHECK ((status = ANY (ARRAY['open'::text, 'recovered'::text, 'cancelled'::text])))`
- **Indexes (3):** `corporate_recovery_incidents_pkey` (PK), `corporate_recovery_shop_device_idx`, `corporate_recovery_shop_loan_idx`
- **Triggers (0):** None
- **Direct App References:** Admin Web: `admin-web/src/modules/devices/pages/device-financing.tsx:1405`
- **Architectural Classification:** **KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | PK | — | Primary record UUID identifier |
| `shop` | `uuid` | NO | `—` | FK | `devices(shop, id)`; `agreements(shop, id)` | Tenant shop UUID boundary |
| `loan` | `uuid` | NO | `—` | FK | `agreements(shop, id)` | Parent EMI agreement UUID reference |
| `device` | `uuid` | NO | `—` | FK | `devices(shop, id)` | Domain attribute `device` on `public.corporate_recovery_incidents` |
| `incident_type` | `text` | NO | `—` | CHECK | — | Domain attribute `incident_type` on `public.corporate_recovery_incidents` |
| `status` | `text` | NO | `'open'::text` | CHECK | — | Lifecycle state / role discriminator |
| `reason` | `text` | NO | `—` | CHECK | — | Domain attribute `reason` on `public.corporate_recovery_incidents` |
| `recovery_message` | `text` | NO | `'If found, please return to the company IT department.'::text` | — | — | Domain attribute `recovery_message` on `public.corporate_recovery_incidents` |
| `support_contact` | `text` | NO | `''::text` | — | — | Domain attribute `support_contact` on `public.corporate_recovery_incidents` |
| `reported_by` | `uuid` | YES | `auth.uid()` | — | — | Domain attribute `reported_by` on `public.corporate_recovery_incidents` |
| `reported_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `resolved_by` | `uuid` | YES | `—` | — | — | Domain attribute `resolved_by` on `public.corporate_recovery_incidents` |
| `resolved_at` | `timestamp with time zone` | YES | `—` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `resolution_note` | `text` | NO | `''::text` | — | — | Domain attribute `resolution_note` on `public.corporate_recovery_incidents` |

#### `public.corporate_teams`

- **Business Purpose:** Safety Guard SaaS sub-teams scoped under a corporate department.
- **Product Ownership:** Safety Guard (Corporate MDM) | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `24576` bytes
- **RLS Enabled:** `true` | **Client Grants:** authenticated:SELECT | **RLS Policies (1):** `corporate_team_read` (SELECT)
- **Tenant Isolation Mechanism:** `company_id` scoped via `has_company_permission()` / platform reviewer checks
- **Primary Key:** `corporate_teams_pkey`: `PRIMARY KEY (company_id, id)`
- **Foreign Keys (1 outgoing / 0 incoming):** Outgoing: `corporate_teams_company_id_department_id_fkey`: `FOREIGN KEY (company_id, department_id) REFERENCES corporate_departments(company_id, id)` (ON DELETE NO ACTION) | Incoming from: None
- **Unique Constraints:** `corporate_teams_company_id_department_id_name_key`: `UNIQUE (company_id, department_id, name)`
- **Check Constraints:** `corporate_teams_name_check`: `CHECK ((btrim(name) <> ''::text))`
- **Indexes (2):** `corporate_teams_company_id_department_id_name_key` (UNIQUE), `corporate_teams_pkey` (PK)
- **Triggers (1):** `corporate_activity_teams` -> `corporate_private.audit_workspace_activity()`
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `company_id` | `uuid` | NO | `—` | FK, PK, UNIQUE | `corporate_departments(company_id, id)` | Authoritative Safety Guard corporate tenant UUID (= shops.id) |
| `id` | `uuid` | NO | `gen_random_uuid()` | PK | — | Primary record UUID identifier |
| `department_id` | `uuid` | NO | `—` | FK, UNIQUE | `corporate_departments(company_id, id)` | Domain attribute `department_id` on `public.corporate_teams` |
| `name` | `text` | NO | `—` | CHECK, UNIQUE | — | Domain attribute `name` on `public.corporate_teams` |

#### `public.customers`

- **Business Purpose:** Retail borrower / customer master storing name, 10-digit phone (SELECT-revoked), masked phone_tail, email, address, notes, consent timestamp, and archive timestamp.
- **Product Ownership:** EmiLock Retail & EMI | **Owner:** `postgres` | **Est. Live Rows:** `1` *(pg_stat_user_tables estimate)* | **Disk Size:** `81920` bytes
- **RLS Enabled:** `true` | **Client Grants:** Column-level SELECT only (12 granted columns for authenticated) | **RLS Policies (2):** `own` (INSERT), `visible` (SELECT)
- **Tenant Isolation Mechanism:** `shop` UUID membership via `public.members` + AAL2 guards (or platform_admin/service boundary)
- **Primary Key:** `customers_pkey`: `PRIMARY KEY (id)`
- **Foreign Keys (1 outgoing / 6 incoming):** Outgoing: `customers_shop_fkey`: `FOREIGN KEY (shop) REFERENCES shops(id)` (ON DELETE NO ACTION) | Incoming from: `emilock_private.customer_access_invites`, `emilock_private.customer_accounts`, `emilock_private.device_enrollments`, `emilock_private.enrollment_qr_sessions`, `public.agreements`, `public.kyc_documents`
- **Unique Constraints:** `customers_shop_id_key`: `UNIQUE (shop, id)`; `customers_shop_phone_key`: `UNIQUE (shop, phone)`
- **Check Constraints:** `customers_address_check`: `CHECK (((address IS NULL) OR (length(TRIM(BOTH FROM address)) <= 400)))`; `customers_email_check`: `CHECK (((email IS NULL) OR (length(TRIM(BOTH FROM email)) <= 160)))`; `customers_name_check`: `CHECK ((length(TRIM(BOTH FROM name)) > 0))`; `customers_name_check1`: `CHECK ((length(name) <= 120))`; `customers_notes_check`: `CHECK (((notes IS NULL) OR (length(TRIM(BOTH FROM notes)) <= 500)))`; `customers_phone_check`: `CHECK ((phone ~ '^[0-9]{10}$'::text))`
- **Indexes (4):** `customers_pkey` (PK), `customers_shop_archived_idx`, `customers_shop_id_key` (UNIQUE), `customers_shop_phone_key` (UNIQUE)
- **Triggers (2):** `log_change` -> `public.log_change()`, `notify_workspace` -> `emilock_private.signal_workspace()`
- **Direct App References:** Android Admin App: `android-admin/src/main/java/in/emiguard/admin/AdminApi.kt:120`
- **Architectural Classification:** **KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `shop` | `uuid` | NO | `—` | FK, UNIQUE | `shops(id)` | Tenant shop UUID boundary |
| `id` | `uuid` | NO | `gen_random_uuid()` | PK, UNIQUE | — | Primary record UUID identifier |
| `name` | `text` | NO | `—` | CHECK | — | Domain attribute `name` on `public.customers` |
| `phone` | `text` | NO | `—` | CHECK, UNIQUE | — | Sensitive / PII identifier (direct SELECT restricted by column grants or RPC masking) |
| `consent_at` | `timestamp with time zone` | YES | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `phone_tail` | `text` | YES | `"right"(phone, 4)` | GENERATED ALWAYS | — | Stored generated column (last 4 masked digits for privacy) |
| `email` | `text` | YES | `—` | CHECK | — | Domain attribute `email` on `public.customers` |
| `address` | `text` | YES | `—` | CHECK | — | Domain attribute `address` on `public.customers` |
| `notes` | `text` | YES | `—` | CHECK | — | Domain attribute `notes` on `public.customers` |
| `archived_at` | `timestamp with time zone` | YES | `—` | — | — | Timestamp with time zone (lifecycle / audit timing) |

#### `public.device_commands`

- **Business Purpose:** Device-polled signed MDM command queue (REMIND, PARTIAL_RESTRICT, FULL_RESTRICT, UNLOCK, RELEASE_DEVICE, RING_PHONE, STOP_RING, LOCATE_DEVICE, WIPE_DEVICE).
- **Product Ownership:** EmiLock Retail & EMI | **Owner:** `postgres` | **Est. Live Rows:** `89` *(pg_stat_user_tables estimate)* | **Disk Size:** `204800` bytes
- **RLS Enabled:** `true` | **Client Grants:** authenticated:SELECT | **RLS Policies (1):** `read_device_commands_v2` (SELECT)
- **Tenant Isolation Mechanism:** `shop` UUID membership via `public.members` + AAL2 guards (or platform_admin/service boundary)
- **Primary Key:** `device_commands_pkey`: `PRIMARY KEY (id)`
- **Foreign Keys (2 outgoing / 2 incoming):** Outgoing: `device_commands_shop_device_fkey`: `FOREIGN KEY (shop, device) REFERENCES devices(shop, id)` (ON DELETE NO ACTION); `device_commands_shop_loan_fkey`: `FOREIGN KEY (shop, loan) REFERENCES agreements(shop, id)` (ON DELETE NO ACTION) | Incoming from: `emilock_private.release_receipts`, `public.device_sla_events`
- **Unique Constraints:** `device_commands_idempotency_key_key`: `UNIQUE (idempotency_key)`; `device_commands_seq_key`: `UNIQUE (seq)`
- **Check Constraints:** `device_commands_command_type_check`: `CHECK ((command_type = ANY (ARRAY['REMIND'::text, 'PARTIAL_RESTRICT'::text, 'FULL_RESTRICT'::text, 'UNLOCK'::text, 'RELEASE_DEVICE'::text, 'RING_PHONE'::text, 'STOP_RING'::text, 'LOCATE_DEVICE'::text, 'WIPE_DEVICE'::text])))`; `device_commands_status_check`: `CHECK ((status = ANY (ARRAY['QUEUED'::text, 'DELIVERED'::text, 'ACKED'::text, 'FAILED'::text])))`
- **Indexes (6):** `device_commands_idempotency_key_key` (UNIQUE), `device_commands_pkey` (PK), `device_commands_queue_idx`, `device_commands_seq_key` (UNIQUE), `device_commands_shop_device_idx`, `device_pending_by_shop`
- **Triggers (2):** `notify_workspace` -> `emilock_private.signal_workspace()`, `push_command` -> `emilock_private.push_event()`
- **Direct App References:** Admin Web: `admin-web/src/shared/lib/hosted.ts:862`; Android Admin App: `android-admin/src/main/java/in/emiguard/admin/AdminApi.kt:151`
- **Architectural Classification:** **KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | PK | — | Primary record UUID identifier |
| `seq` | `bigint` | NO | `nextval('device_commands_seq_seq'::regclass)` | UNIQUE | — | Domain attribute `seq` on `public.device_commands` |
| `idempotency_key` | `text` | NO | `—` | UNIQUE | — | Domain attribute `idempotency_key` on `public.device_commands` |
| `shop` | `uuid` | NO | `—` | FK | `devices(shop, id)`; `agreements(shop, id)` | Tenant shop UUID boundary |
| `loan` | `uuid` | NO | `—` | FK | `agreements(shop, id)` | Parent EMI agreement UUID reference |
| `device` | `uuid` | NO | `—` | FK | `devices(shop, id)` | Domain attribute `device` on `public.device_commands` |
| `command_type` | `text` | NO | `—` | CHECK | — | Domain attribute `command_type` on `public.device_commands` |
| `status` | `text` | NO | `'QUEUED'::text` | CHECK | — | Lifecycle state / role discriminator |
| `payload` | `jsonb` | NO | `'{}'::jsonb` | — | — | Structured JSONB metadata / payload document |
| `signature_sha256` | `text` | NO | `—` | — | — | Cryptographic SHA-256 hash/digest (no plaintext token stored) |
| `queued_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `delivered_at` | `timestamp with time zone` | YES | `—` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `acked_at` | `timestamp with time zone` | YES | `—` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `failed_reason` | `text` | YES | `—` | — | — | Domain attribute `failed_reason` on `public.device_commands` |

#### `public.device_compatibility_registry`

- **Business Purpose:** 14-OEM Android compatibility and validation test matrix scoped by shop.
- **Product Ownership:** EmiLock Retail & EMI | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `40960` bytes
- **RLS Enabled:** `true` | **Client Grants:** authenticated:SELECT | **RLS Policies (1):** `read_compat_registry` (SELECT)
- **Tenant Isolation Mechanism:** `shop` UUID membership via `public.members` + AAL2 guards (or platform_admin/service boundary)
- **Primary Key:** `device_compatibility_registry_pkey`: `PRIMARY KEY (id)`
- **Foreign Keys (1 outgoing / 0 incoming):** Outgoing: `device_compatibility_registry_shop_fkey`: `FOREIGN KEY (shop) REFERENCES shops(id)` (ON DELETE NO ACTION) | Incoming from: None
- **Unique Constraints:** `device_compatibility_registry_shop_manufacturer_model_andro_key`: `UNIQUE (shop, manufacturer, model, android_version)`
- **Check Constraints:** `device_compatibility_registr_permanent_release_validation_check`: `CHECK ((permanent_release_validation = ANY (ARRAY['untested'::text, 'pass'::text, 'fail'::text, 'blocked'::text])))`; `device_compatibility_registry_android_version_check`: `CHECK (((length(TRIM(BOTH FROM android_version)) >= 1) AND (length(TRIM(BOTH FROM android_version)) <= 40)))`; `device_compatibility_registry_app_version_check`: `CHECK ((length(app_version) <= 40))`; `device_compatibility_registry_authorization_status_check`: `CHECK ((authorization_status = ANY (ARRAY['simulated_only'::text, 'unverified_not_authorized'::text, 'authorized_test_only'::text, 'authorized_pilot'::text])))`; `device_compatibility_registry_emergency_access_validation_check`: `CHECK ((emergency_access_validation = ANY (ARRAY['untested'::text, 'pass'::text, 'fail'::text, 'blocked'::text])))`; `device_compatibility_registry_enrollment_validation_check`: `CHECK ((enrollment_validation = ANY (ARRAY['untested'::text, 'pass'::text, 'fail'::text, 'blocked'::text])))`; `device_compatibility_registry_firmware_version_check`: `CHECK ((length(firmware_version) <= 120))`; `device_compatibility_registry_known_limitations_check`: `CHECK ((length(known_limitations) <= 1000))`; `device_compatibility_registry_manufacturer_check`: `CHECK (((length(TRIM(BOTH FROM manufacturer)) >= 1) AND (length(TRIM(BOTH FROM manufacturer)) <= 60)))`; `device_compatibility_registry_model_check`: `CHECK (((length(TRIM(BOTH FROM model)) >= 1) AND (length(TRIM(BOTH FROM model)) <= 120)))`; `device_compatibility_registry_offline_recovery_validation_check`: `CHECK ((offline_recovery_validation = ANY (ARRAY['untested'::text, 'pass'::text, 'fail'::text, 'blocked'::text])))`; `device_compatibility_registry_overall_status_check`: `CHECK ((overall_status = ANY (ARRAY['untested'::text, 'partial'::text, 'simulated_only'::text, 'unsupported'::text, 'fully_compatible'::text])))`; `device_compatibility_registry_safe_restoration_validation_check`: `CHECK ((safe_restoration_validation = ANY (ARRAY['untested'::text, 'pass'::text, 'fail'::text, 'blocked'::text])))`; `device_compatibility_registry_test_evidence_check`: `CHECK ((length(test_evidence) <= 2000))`
- **Indexes (4):** `compat_registry_shop_mfg_idx`, `device_compatibility_registry_pkey` (PK), `device_compatibility_registry_shop_lower_model_idx`, `device_compatibility_registry_shop_manufacturer_model_andro_key` (UNIQUE)
- **Triggers (1):** `zz_compute_compatibility_status` -> `emilock_private.compute_compatibility_status()`
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | PK | — | Primary record UUID identifier |
| `shop` | `uuid` | NO | `—` | FK, UNIQUE | `shops(id)` | Tenant shop UUID boundary |
| `manufacturer` | `text` | NO | `—` | CHECK, UNIQUE | — | Domain attribute `manufacturer` on `public.device_compatibility_registry` |
| `model` | `text` | NO | `—` | CHECK, UNIQUE | — | Domain attribute `model` on `public.device_compatibility_registry` |
| `android_version` | `text` | NO | `—` | CHECK, UNIQUE | — | Domain attribute `android_version` on `public.device_compatibility_registry` |
| `firmware_version` | `text` | NO | `''::text` | CHECK | — | Domain attribute `firmware_version` on `public.device_compatibility_registry` |
| `app_version` | `text` | NO | `''::text` | CHECK | — | Domain attribute `app_version` on `public.device_compatibility_registry` |
| `capabilities` | `jsonb` | NO | `'{}'::jsonb` | — | — | Structured JSONB metadata / payload document |
| `authorization_status` | `text` | NO | `'unverified_not_authorized'::text` | CHECK | — | Lifecycle state / role discriminator |
| `enrollment_validation` | `text` | NO | `'untested'::text` | CHECK | — | Domain attribute `enrollment_validation` on `public.device_compatibility_registry` |
| `emergency_access_validation` | `text` | NO | `'untested'::text` | CHECK | — | Domain attribute `emergency_access_validation` on `public.device_compatibility_registry` |
| `offline_recovery_validation` | `text` | NO | `'untested'::text` | CHECK | — | Domain attribute `offline_recovery_validation` on `public.device_compatibility_registry` |
| `safe_restoration_validation` | `text` | NO | `'untested'::text` | CHECK | — | Domain attribute `safe_restoration_validation` on `public.device_compatibility_registry` |
| `permanent_release_validation` | `text` | NO | `'untested'::text` | CHECK | — | Domain attribute `permanent_release_validation` on `public.device_compatibility_registry` |
| `overall_status` | `text` | NO | `'untested'::text` | CHECK | — | Lifecycle state / role discriminator |
| `known_limitations` | `text` | NO | `''::text` | CHECK | — | Domain attribute `known_limitations` on `public.device_compatibility_registry` |
| `test_evidence` | `text` | NO | `''::text` | CHECK | — | Domain attribute `test_evidence` on `public.device_compatibility_registry` |
| `last_tested_at` | `date` | YES | `—` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `updated_by` | `uuid` | YES | `auth.uid()` | — | — | Domain attribute `updated_by` on `public.device_compatibility_registry` |
| `created_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `updated_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |

#### `public.device_control_commands`

- **Business Purpose:** Admin-initiated control request log that mirrors into public.device_commands via trigger zz_mirror_control_command and tracks SLA completion.
- **Product Ownership:** EmiLock Retail & EMI | **Owner:** `postgres` | **Est. Live Rows:** `89` *(pg_stat_user_tables estimate)* | **Disk Size:** `163840` bytes
- **RLS Enabled:** `true` | **Client Grants:** authenticated:SELECT | **RLS Policies (1):** `read_device_commands` (SELECT)
- **Tenant Isolation Mechanism:** `shop` UUID membership via `public.members` + AAL2 guards (or platform_admin/service boundary)
- **Primary Key:** `device_control_commands_pkey`: `PRIMARY KEY (id)`
- **Foreign Keys (2 outgoing / 0 incoming):** Outgoing: `device_control_commands_shop_device_fkey`: `FOREIGN KEY (shop, device) REFERENCES devices(shop, id)` (ON DELETE NO ACTION); `device_control_commands_shop_loan_fkey`: `FOREIGN KEY (shop, loan) REFERENCES agreements(shop, id)` (ON DELETE NO ACTION) | Incoming from: None
- **Unique Constraints:** `device_control_commands_seq_key`: `UNIQUE (seq)`
- **Check Constraints:** `device_control_commands_action_check`: `CHECK ((action = ANY (ARRAY['request_partial_restriction'::text, 'request_full_restriction'::text, 'restore_access'::text, 'release_permanently'::text, 'ring_phone'::text, 'stop_ring'::text, 'locate_device'::text, 'remote_wipe'::text])))`; `device_control_commands_completion_source_check`: `CHECK ((completion_source = ANY (ARRAY['pending'::text, 'device_ack'::text, 'admin_closed_unconfirmed'::text, 'provider_confirmed'::text, 'cancelled'::text, 'expired'::text, 'failed'::text])))`; `device_control_commands_reason_check`: `CHECK (((length(TRIM(BOTH FROM reason)) >= 3) AND (length(TRIM(BOTH FROM reason)) <= 500)))`; `device_control_commands_status_check`: `CHECK ((status = ANY (ARRAY['pending'::text, 'completed'::text, 'cancelled'::text])))`
- **Indexes (5):** `device_commands_by_loan`, `device_control_commands_pkey` (PK), `device_control_commands_seq_key` (UNIQUE), `device_control_commands_shop_device_idx`, `device_control_commands_shop_status_action_idx`
- **Triggers (6):** `guard_assistance_request` -> `emilock_private.guard_assistance_request()`, `log_change` -> `public.log_change()`, `notify_workspace` -> `emilock_private.signal_workspace()`, `retire_control_delivery` -> `emilock_private.retire_control_delivery()`, `retired_device_command` -> `emilock_private.prevent_retired_assignment()`, `zz_mirror_control_command` -> `emilock_private.mirror_control_command()`
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **REQUIRES_FURTHER_VERIFICATION (mirrors device_commands; consolidation candidate)**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | PK | — | Primary record UUID identifier |
| `seq` | `bigint` | NO | `nextval('device_control_commands_seq_seq'::regclass)` | UNIQUE | — | Domain attribute `seq` on `public.device_control_commands` |
| `shop` | `uuid` | NO | `—` | FK | `devices(shop, id)`; `agreements(shop, id)` | Tenant shop UUID boundary |
| `loan` | `uuid` | NO | `—` | FK | `agreements(shop, id)` | Parent EMI agreement UUID reference |
| `device` | `uuid` | NO | `—` | FK | `devices(shop, id)` | Domain attribute `device` on `public.device_control_commands` |
| `action` | `text` | NO | `—` | CHECK | — | Domain attribute `action` on `public.device_control_commands` |
| `status` | `text` | NO | `'pending'::text` | CHECK | — | Lifecycle state / role discriminator |
| `reason` | `text` | NO | `—` | CHECK | — | Domain attribute `reason` on `public.device_control_commands` |
| `requested_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `sla_due_at` | `timestamp with time zone` | YES | `—` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `completed_at` | `timestamp with time zone` | YES | `—` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `actor` | `uuid` | YES | `auth.uid()` | — | — | Authenticated auth.users UUID of actor/creator |
| `completion_source` | `text` | NO | `'pending'::text` | CHECK | — | Domain attribute `completion_source` on `public.device_control_commands` |
| `provider_confirmed` | `boolean` | NO | `false` | CHECK | — | Domain attribute `provider_confirmed` on `public.device_control_commands` |

#### `public.device_control_notices`

- **Business Purpose:** Pre-restriction compliance notice log (reminder, partial_notice, full_advance_notice) per agreement.
- **Product Ownership:** EmiLock Retail & EMI | **Owner:** `postgres` | **Est. Live Rows:** `1` *(pg_stat_user_tables estimate)* | **Disk Size:** `65536` bytes
- **RLS Enabled:** `true` | **Client Grants:** authenticated:SELECT | **RLS Policies (1):** `read_device_notices` (SELECT)
- **Tenant Isolation Mechanism:** `shop` UUID membership via `public.members` + AAL2 guards (or platform_admin/service boundary)
- **Primary Key:** `device_control_notices_pkey`: `PRIMARY KEY (id)`
- **Foreign Keys (1 outgoing / 0 incoming):** Outgoing: `device_control_notices_shop_loan_fkey`: `FOREIGN KEY (shop, loan) REFERENCES agreements(shop, id)` (ON DELETE NO ACTION) | Incoming from: None
- **Unique Constraints:** None
- **Check Constraints:** `device_control_notices_channel_check`: `CHECK ((channel = ANY (ARRAY['sms'::text, 'email'::text, 'in_app'::text, 'written'::text])))`; `device_control_notices_note_check`: `CHECK (((length(TRIM(BOTH FROM note)) >= 3) AND (length(TRIM(BOTH FROM note)) <= 500)))`; `device_control_notices_notice_type_check`: `CHECK ((notice_type = ANY (ARRAY['reminder'::text, 'partial_notice'::text, 'full_advance_notice'::text])))`
- **Indexes (3):** `device_control_notices_lookup_idx`, `device_control_notices_pkey` (PK), `device_notices_by_loan`
- **Triggers (2):** `log_change` -> `public.log_change()`, `notify_workspace` -> `emilock_private.signal_workspace()`
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | PK | — | Primary record UUID identifier |
| `shop` | `uuid` | NO | `—` | FK | `agreements(shop, id)` | Tenant shop UUID boundary |
| `loan` | `uuid` | NO | `—` | FK | `agreements(shop, id)` | Parent EMI agreement UUID reference |
| `notice_type` | `text` | NO | `—` | CHECK | — | Domain attribute `notice_type` on `public.device_control_notices` |
| `channel` | `text` | NO | `—` | CHECK | — | Domain attribute `channel` on `public.device_control_notices` |
| `note` | `text` | NO | `—` | CHECK | — | Domain attribute `note` on `public.device_control_notices` |
| `sent_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `actor` | `uuid` | YES | `auth.uid()` | — | — | Authenticated auth.users UUID of actor/creator |

#### `public.device_handovers`

- **Business Purpose:** Pre-handover compliance checklist records confirming sealed box, IMEI match, KFS explanation, DPC disclosure, and customer signature.
- **Product Ownership:** EmiLock Retail & EMI | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `40960` bytes
- **RLS Enabled:** `true` | **Client Grants:** authenticated:SELECT | **RLS Policies (1):** `read_handovers` (SELECT)
- **Tenant Isolation Mechanism:** `shop` UUID membership via `public.members` + AAL2 guards (or platform_admin/service boundary)
- **Primary Key:** `device_handovers_pkey`: `PRIMARY KEY (id)`
- **Foreign Keys (2 outgoing / 0 incoming):** Outgoing: `device_handovers_shop_device_fkey`: `FOREIGN KEY (shop, device) REFERENCES devices(shop, id)` (ON DELETE NO ACTION); `device_handovers_shop_loan_fkey`: `FOREIGN KEY (shop, loan) REFERENCES agreements(shop, id)` (ON DELETE NO ACTION) | Incoming from: None
- **Unique Constraints:** `device_handovers_loan_key`: `UNIQUE (loan)`
- **Check Constraints:** `device_handovers_signer_name_check`: `CHECK (((length(TRIM(BOTH FROM signer_name)) >= 1) AND (length(TRIM(BOTH FROM signer_name)) <= 120)))`
- **Indexes (4):** `device_handovers_loan_key` (UNIQUE), `device_handovers_pkey` (PK), `device_handovers_shop_device_idx`, `device_handovers_shop_loan_idx`
- **Triggers (0):** None
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | PK | — | Primary record UUID identifier |
| `shop` | `uuid` | NO | `—` | FK | `devices(shop, id)`; `agreements(shop, id)` | Tenant shop UUID boundary |
| `loan` | `uuid` | NO | `—` | FK, UNIQUE | `agreements(shop, id)` | Parent EMI agreement UUID reference |
| `device` | `uuid` | NO | `—` | FK | `devices(shop, id)` | Domain attribute `device` on `public.device_handovers` |
| `box_sealed_verified` | `boolean` | NO | `—` | — | — | Domain attribute `box_sealed_verified` on `public.device_handovers` |
| `imei_matched_box` | `boolean` | NO | `—` | — | — | Domain attribute `imei_matched_box` on `public.device_handovers` |
| `kfs_explained` | `boolean` | NO | `—` | — | — | Domain attribute `kfs_explained` on `public.device_handovers` |
| `dpc_disclosed` | `boolean` | NO | `—` | — | — | Domain attribute `dpc_disclosed` on `public.device_handovers` |
| `signer_name` | `text` | NO | `—` | CHECK | — | Domain attribute `signer_name` on `public.device_handovers` |
| `recorded_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `actor` | `uuid` | YES | `auth.uid()` | — | — | Authenticated auth.users UUID of actor/creator |

#### `public.device_heartbeats`

- **Business Purpose:** Periodic Android DPC check-in telemetry storing applied_state, app_version, battery_pct, and network_type.
- **Product Ownership:** EmiLock Retail & EMI | **Owner:** `postgres` | **Est. Live Rows:** `179` *(pg_stat_user_tables estimate)* | **Disk Size:** `180224` bytes
- **RLS Enabled:** `true` | **Client Grants:** authenticated:SELECT | **RLS Policies (1):** `read_device_heartbeats` (SELECT)
- **Tenant Isolation Mechanism:** `shop` UUID membership via `public.members` + AAL2 guards (or platform_admin/service boundary)
- **Primary Key:** `device_heartbeats_pkey`: `PRIMARY KEY (id)`
- **Foreign Keys (2 outgoing / 0 incoming):** Outgoing: `device_heartbeats_shop_device_fkey`: `FOREIGN KEY (shop, device) REFERENCES devices(shop, id)` (ON DELETE NO ACTION); `device_heartbeats_shop_loan_fkey`: `FOREIGN KEY (shop, loan) REFERENCES agreements(shop, id)` (ON DELETE NO ACTION) | Incoming from: None
- **Unique Constraints:** None
- **Check Constraints:** `device_heartbeats_app_version_check`: `CHECK (((length(TRIM(BOTH FROM app_version)) >= 1) AND (length(TRIM(BOTH FROM app_version)) <= 40)))`; `device_heartbeats_battery_pct_check`: `CHECK (((battery_pct IS NULL) OR ((battery_pct >= 0) AND (battery_pct <= 100))))`; `device_heartbeats_network_type_check`: `CHECK ((network_type = ANY (ARRAY['wifi'::text, 'cellular'::text, 'offline'::text, 'unknown'::text])))`
- **Indexes (3):** `device_heartbeats_loan_idx`, `device_heartbeats_pkey` (PK), `device_heartbeats_shop_device_time_idx`
- **Triggers (1):** `notify_workspace` -> `emilock_private.signal_workspace()`
- **Direct App References:** Android Admin App: `android-admin/src/main/java/in/emiguard/admin/AdminApi.kt:142`
- **Architectural Classification:** **KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | PK | — | Primary record UUID identifier |
| `shop` | `uuid` | NO | `—` | FK | `devices(shop, id)`; `agreements(shop, id)` | Tenant shop UUID boundary |
| `loan` | `uuid` | NO | `—` | FK | `agreements(shop, id)` | Parent EMI agreement UUID reference |
| `device` | `uuid` | NO | `—` | FK | `devices(shop, id)` | Domain attribute `device` on `public.device_heartbeats` |
| `applied_state` | `text` | NO | `—` | — | — | Domain attribute `applied_state` on `public.device_heartbeats` |
| `app_version` | `text` | NO | `—` | CHECK | — | Domain attribute `app_version` on `public.device_heartbeats` |
| `battery_pct` | `integer` | YES | `—` | CHECK | — | Domain attribute `battery_pct` on `public.device_heartbeats` |
| `network_type` | `text` | NO | `'unknown'::text` | CHECK | — | Domain attribute `network_type` on `public.device_heartbeats` |
| `recorded_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |

#### `public.device_locations`

- **Business Purpose:** Foreground-only opt-in GPS/network recovery coordinates; background inserts are blocked by reject_background_location trigger and no ON DELETE CASCADE exists.
- **Product Ownership:** EmiLock Retail & EMI | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `40960` bytes
- **RLS Enabled:** `true` | **Client Grants:** authenticated:SELECT | **RLS Policies (1):** `device_locations_read_staff` (SELECT)
- **Tenant Isolation Mechanism:** `shop` UUID membership via `public.members` + AAL2 guards (or platform_admin/service boundary)
- **Primary Key:** `device_locations_pkey`: `PRIMARY KEY (id)`
- **Foreign Keys (3 outgoing / 0 incoming):** Outgoing: `device_locations_device_fkey`: `FOREIGN KEY (device) REFERENCES devices(id)` (ON DELETE NO ACTION); `device_locations_loan_fkey`: `FOREIGN KEY (loan) REFERENCES agreements(id)` (ON DELETE NO ACTION); `device_locations_shop_fkey`: `FOREIGN KEY (shop) REFERENCES shops(id)` (ON DELETE NO ACTION) | Incoming from: None
- **Unique Constraints:** None
- **Check Constraints:** `device_locations_accuracy_m_check`: `CHECK (((accuracy_m IS NULL) OR (accuracy_m >= (0)::double precision)))`; `device_locations_lat_check`: `CHECK (((lat >= ('-90'::integer)::double precision) AND (lat <= (90)::double precision)))`; `device_locations_lng_check`: `CHECK (((lng >= ('-180'::integer)::double precision) AND (lng <= (180)::double precision)))`; `device_locations_source_check`: `CHECK ((source = ANY (ARRAY['gps'::text, 'network'::text, 'fused'::text, 'manual'::text])))`
- **Indexes (4):** `device_locations_device_idx`, `device_locations_loan_idx`, `device_locations_pkey` (PK), `device_locations_shop_loan_time_idx`
- **Triggers (1):** `reject_background_location` -> `emilock_private.reject_background_location()`
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | PK | — | Primary record UUID identifier |
| `shop` | `uuid` | NO | `—` | FK | `shops(id)` | Tenant shop UUID boundary |
| `loan` | `uuid` | NO | `—` | FK | `agreements(id)` | Parent EMI agreement UUID reference |
| `device` | `uuid` | NO | `—` | FK | `devices(id)` | Domain attribute `device` on `public.device_locations` |
| `lat` | `double precision` | NO | `—` | CHECK | — | Domain attribute `lat` on `public.device_locations` |
| `lng` | `double precision` | NO | `—` | CHECK | — | Domain attribute `lng` on `public.device_locations` |
| `accuracy_m` | `real` | YES | `—` | CHECK | — | Domain attribute `accuracy_m` on `public.device_locations` |
| `source` | `text` | NO | `'gps'::text` | CHECK | — | Domain attribute `source` on `public.device_locations` |
| `recorded_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |

#### `public.device_management_status`

- **Business Purpose:** Current per-device DPC enrollment mode (unmanaged, device_owner_dpc, released) and applied policy tier summary.
- **Product Ownership:** EmiLock Retail & EMI | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `40960` bytes
- **RLS Enabled:** `true` | **Client Grants:** authenticated:SELECT | **RLS Policies (1):** `read_device_status` (SELECT)
- **Tenant Isolation Mechanism:** `shop` UUID membership via `public.members` + AAL2 guards (or platform_admin/service boundary)
- **Primary Key:** `device_management_status_pkey`: `PRIMARY KEY (device)`
- **Foreign Keys (2 outgoing / 0 incoming):** Outgoing: `device_management_status_shop_device_fkey`: `FOREIGN KEY (shop, device) REFERENCES devices(shop, id)` (ON DELETE NO ACTION); `device_management_status_shop_loan_fkey`: `FOREIGN KEY (shop, loan) REFERENCES agreements(shop, id)` (ON DELETE NO ACTION) | Incoming from: None
- **Unique Constraints:** `device_management_status_loan_key`: `UNIQUE (loan)`
- **Check Constraints:** `device_management_status_app_version_check`: `CHECK (((length(TRIM(BOTH FROM app_version)) >= 1) AND (length(TRIM(BOTH FROM app_version)) <= 40)))`; `device_management_status_applied_tier_check`: `CHECK ((applied_tier = ANY (ARRAY['unrestricted'::text, 'partial'::text, 'full'::text, 'released'::text])))`; `device_management_status_emergency_allowed_check`: `CHECK ((emergency_allowed = true))`; `device_management_status_enrollment_mode_check`: `CHECK ((enrollment_mode = ANY (ARRAY['unmanaged'::text, 'device_owner_dpc'::text, 'released'::text])))`; `device_management_status_incoming_calls_allowed_check`: `CHECK ((incoming_calls_allowed = true))`
- **Indexes (4):** `device_management_status_loan_key` (UNIQUE), `device_management_status_pkey` (PK), `device_management_status_shop_device_idx`, `device_management_status_shop_loan_idx`
- **Triggers (0):** None
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `device` | `uuid` | NO | `—` | FK, PK | `devices(shop, id)` | Domain attribute `device` on `public.device_management_status` |
| `shop` | `uuid` | NO | `—` | FK | `devices(shop, id)`; `agreements(shop, id)` | Tenant shop UUID boundary |
| `loan` | `uuid` | NO | `—` | FK, UNIQUE | `agreements(shop, id)` | Parent EMI agreement UUID reference |
| `enrollment_mode` | `text` | NO | `'unmanaged'::text` | CHECK | — | Domain attribute `enrollment_mode` on `public.device_management_status` |
| `applied_tier` | `text` | NO | `'unrestricted'::text` | CHECK | — | Domain attribute `applied_tier` on `public.device_management_status` |
| `emergency_allowed` | `boolean` | NO | `true` | CHECK | — | Domain attribute `emergency_allowed` on `public.device_management_status` |
| `incoming_calls_allowed` | `boolean` | NO | `true` | CHECK | — | Domain attribute `incoming_calls_allowed` on `public.device_management_status` |
| `app_version` | `text` | NO | `—` | CHECK | — | Domain attribute `app_version` on `public.device_management_status` |
| `last_checkin_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |

#### `public.device_sla_events`

- **Business Purpose:** 1-hour unlock SLA tracker measuring elapsed minutes from payment/dispute/release trigger to device unlock acknowledgment.
- **Product Ownership:** EmiLock Retail & EMI | **Owner:** `postgres` | **Est. Live Rows:** `22` *(pg_stat_user_tables estimate)* | **Disk Size:** `65536` bytes
- **RLS Enabled:** `true` | **Client Grants:** authenticated:SELECT | **RLS Policies (1):** `read_device_sla` (SELECT)
- **Tenant Isolation Mechanism:** `shop` UUID membership via `public.members` + AAL2 guards (or platform_admin/service boundary)
- **Primary Key:** `device_sla_events_pkey`: `PRIMARY KEY (id)`
- **Foreign Keys (2 outgoing / 0 incoming):** Outgoing: `device_sla_events_command_id_fkey`: `FOREIGN KEY (command_id) REFERENCES device_commands(id)` (ON DELETE NO ACTION); `device_sla_events_shop_loan_fkey`: `FOREIGN KEY (shop, loan) REFERENCES agreements(shop, id)` (ON DELETE NO ACTION) | Incoming from: None
- **Unique Constraints:** `device_sla_events_command_id_key`: `UNIQUE (command_id)`
- **Check Constraints:** `device_sla_events_trigger_type_check`: `CHECK ((trigger_type = ANY (ARRAY['payment'::text, 'dispute'::text, 'closure'::text, 'manual_restore'::text])))`
- **Indexes (3):** `device_sla_events_command_id_key` (UNIQUE), `device_sla_events_pkey` (PK), `device_sla_loan_idx`
- **Triggers (0):** None
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | PK | — | Primary record UUID identifier |
| `shop` | `uuid` | NO | `—` | FK | `agreements(shop, id)` | Tenant shop UUID boundary |
| `loan` | `uuid` | NO | `—` | FK | `agreements(shop, id)` | Parent EMI agreement UUID reference |
| `trigger_type` | `text` | NO | `—` | CHECK | — | Domain attribute `trigger_type` on `public.device_sla_events` |
| `command_id` | `uuid` | YES | `—` | FK, UNIQUE | `device_commands(id)` | Domain attribute `command_id` on `public.device_sla_events` |
| `payment_realised_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `unlock_queued_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `unlock_acked_at` | `timestamp with time zone` | YES | `—` | — | — | Timestamp with time zone (lifecycle / audit timing) |

#### `public.devices`

- **Business Purpose:** Canonical physical smartphone registry holding brand, model, serial/IMEI1/IMEI2 (masked tails for queries), branch, purchase price, default down payment, return status, source (inventory vs ad_hoc_sale), and archive status.
- **Product Ownership:** EmiLock Retail & EMI | **Owner:** `postgres` | **Est. Live Rows:** `1` *(pg_stat_user_tables estimate)* | **Disk Size:** `131072` bytes
- **RLS Enabled:** `true` | **Client Grants:** Column-level SELECT only (22 granted columns for authenticated) | **RLS Policies (3):** `configured_branch` (INSERT), `own` (INSERT), `visible` (SELECT)
- **Tenant Isolation Mechanism:** `shop` UUID membership via `public.members` + AAL2 guards (or platform_admin/service boundary)
- **Primary Key:** `devices_pkey`: `PRIMARY KEY (id)`
- **Foreign Keys (1 outgoing / 14 incoming):** Outgoing: `devices_shop_fkey`: `FOREIGN KEY (shop) REFERENCES shops(id)` (ON DELETE NO ACTION) | Incoming from: `emilock_private.device_enrollment_tokens`, `emilock_private.device_enrollments`, `emilock_private.enrollment_qr_sessions`, `emilock_private.return_cases`, `public.agreements`, `public.corporate_device_assignments`, `public.corporate_device_health_history`, `public.corporate_recovery_incidents`, `public.device_commands`, `public.device_control_commands`, `public.device_handovers`, `public.device_heartbeats`, `public.device_locations`, `public.device_management_status`
- **Unique Constraints:** `devices_shop_id_key`: `UNIQUE (shop, id)`; `devices_shop_serial_key`: `UNIQUE (shop, serial)`
- **Check Constraints:** `devices_android_version_check`: `CHECK ((length(android_version) <= 40))`; `devices_check`: `CHECK ((((length(TRIM(BOTH FROM branch)) >= 1) AND (length(TRIM(BOTH FROM branch)) <= 80)) AND (length(model) <= 120) AND (length(serial) <= 100)))`; `devices_default_down_payment_check`: `CHECK (((default_down_payment IS NULL) OR (default_down_payment >= 0)))`; `devices_distinct_imeis`: `CHECK (((imei1 IS NULL) OR (imei2 IS NULL) OR (imei1 <> imei2)))`; `devices_firmware_version_check`: `CHECK ((length(firmware_version) <= 120))`; `devices_imei1_check`: `CHECK (((imei1 IS NULL) OR (imei1 ~ '^[0-9]{15}$'::text)))`; `devices_imei2_check`: `CHECK (((imei2 IS NULL) OR (imei2 ~ '^[0-9]{15}$'::text)))`; `devices_model_check`: `CHECK ((length(TRIM(BOTH FROM model)) > 0))`; `devices_purchase_price_check`: `CHECK (((purchase_price IS NULL) OR (purchase_price >= 0)))`; `devices_selected_provider_check`: `CHECK ((selected_provider = ANY (ARRAY['simulated'::text, 'managed_device_test'::text, 'official_device_lock_manager'::text, 'authorized_oem'::text, 'unsupported'::text])))`; `devices_serial_check`: `CHECK ((length(TRIM(BOTH FROM serial)) >= 5))`; `devices_source_check`: `CHECK ((source = ANY (ARRAY['inventory'::text, 'ad_hoc_sale'::text])))`
- **Indexes (7):** `devices_pkey` (PK), `devices_shop_archived_sold_idx`, `devices_shop_id_key` (UNIQUE), `devices_shop_imei1_uniq` (UNIQUE), `devices_shop_imei2_uniq` (UNIQUE), `devices_shop_serial_key` (UNIQUE), `scoped_inventory`
- **Triggers (2):** `log_change` -> `public.log_change()`, `notify_workspace` -> `emilock_private.signal_workspace()`
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `shop` | `uuid` | NO | `—` | FK, UNIQUE | `shops(id)` | Tenant shop UUID boundary |
| `id` | `uuid` | NO | `gen_random_uuid()` | PK, UNIQUE | — | Primary record UUID identifier |
| `model` | `text` | NO | `—` | CHECK | — | Domain attribute `model` on `public.devices` |
| `serial` | `text` | NO | `—` | CHECK, UNIQUE | — | Sensitive / PII identifier (direct SELECT restricted by column grants or RPC masking) |
| `branch` | `text` | NO | `—` | CHECK | — | Domain attribute `branch` on `public.devices` |
| `serial_tail` | `text` | YES | `"right"(serial, 4)` | GENERATED ALWAYS | — | Stored generated column (last 4 masked digits for privacy) |
| `sold` | `boolean` | NO | `false` | — | — | Domain attribute `sold` on `public.devices` |
| `brand` | `text` | YES | `—` | — | — | Domain attribute `brand` on `public.devices` |
| `imei1` | `text` | YES | `—` | CHECK | — | Sensitive / PII identifier (direct SELECT restricted by column grants or RPC masking) |
| `imei2` | `text` | YES | `—` | CHECK | — | Sensitive / PII identifier (direct SELECT restricted by column grants or RPC masking) |
| `purchase_price` | `bigint` | YES | `—` | CHECK | — | Monetary value stored in minor units (paise/INR per schema contract) |
| `default_down_payment` | `bigint` | YES | `—` | CHECK | — | Monetary value stored in minor units (paise/INR per schema contract) |
| `returned_at` | `timestamp with time zone` | YES | `—` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `return_reason` | `text` | YES | `—` | — | — | Domain attribute `return_reason` on `public.devices` |
| `imei1_tail` | `text` | YES | `"right"(imei1, 4)` | GENERATED ALWAYS | — | Stored generated column (last 4 masked digits for privacy) |
| `imei2_tail` | `text` | YES | `"right"(imei2, 4)` | GENERATED ALWAYS | — | Stored generated column (last 4 masked digits for privacy) |
| `source` | `text` | NO | `'inventory'::text` | CHECK | — | Domain attribute `source` on `public.devices` |
| `android_version` | `text` | NO | `''::text` | CHECK | — | Domain attribute `android_version` on `public.devices` |
| `firmware_version` | `text` | NO | `''::text` | CHECK | — | Domain attribute `firmware_version` on `public.devices` |
| `selected_provider` | `text` | NO | `'simulated'::text` | CHECK | — | Domain attribute `selected_provider` on `public.devices` |
| `archived_at` | `timestamp with time zone` | YES | `—` | — | — | Timestamp with time zone (lifecycle / audit timing) |

#### `public.entries`

- **Business Purpose:** Append-only financial payment and reversal ledger per agreement (amount in paise, payment_mode, unique ref, undo self-FK, reversal reason).
- **Product Ownership:** EmiLock Retail & EMI | **Owner:** `postgres` | **Est. Live Rows:** `2` *(pg_stat_user_tables estimate)* | **Disk Size:** `114688` bytes
- **RLS Enabled:** `true` | **Client Grants:** authenticated:SELECT | **RLS Policies (2):** `own` (INSERT), `visible` (SELECT)
- **Tenant Isolation Mechanism:** `shop` UUID membership via `public.members` + AAL2 guards (or platform_admin/service boundary)
- **Primary Key:** `entries_pkey`: `PRIMARY KEY (id)`
- **Foreign Keys (2 outgoing / 3 incoming):** Outgoing: `entries_shop_loan_fkey`: `FOREIGN KEY (shop, loan) REFERENCES agreements(shop, id)` (ON DELETE NO ACTION); `entries_undo_fkey`: `FOREIGN KEY (undo) REFERENCES entries(id)` (ON DELETE NO ACTION) | Incoming from: `emilock_private.payment_links`, `emilock_private.till_events`, `public.entries`
- **Unique Constraints:** `entries_shop_ref_key`: `UNIQUE (shop, ref)`; `entries_undo_key`: `UNIQUE (undo)`
- **Check Constraints:** `entries_check`: `CHECK (((length(ref) <= 100) AND (length(reason) <= 1000)))`; `entries_payment_mode_check`: `CHECK ((payment_mode = ANY (ARRAY['cash'::text, 'upi'::text, 'bank_transfer'::text, 'razorpay'::text])))`; `entries_ref_check`: `CHECK ((length(TRIM(BOTH FROM ref)) > 0))`
- **Indexes (6):** `entries_by_loan`, `entries_loan`, `entries_pkey` (PK), `entries_shop_posted`, `entries_shop_ref_key` (UNIQUE), `entries_undo_key` (UNIQUE)
- **Triggers (9):** `cancel_unsettled_release` -> `emilock_private.cancel_unsettled_release()`, `check_entry` -> `public.check_entry()`, `log_change` -> `public.log_change()`, `notify_workspace` -> `emilock_private.signal_workspace()`, `push_payment` -> `emilock_private.push_event()`, `record_till_entry` -> `emilock_private.record_till_entry()`, `zz_auto_restore_on_payment` -> `emilock_private.auto_restore_on_payment()`, `zz_enforce_collection_hold` -> `emilock_private.enforce_collection_hold()`, `zz_issue_receipt` -> `emilock_private.issue_document()`
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `shop` | `uuid` | NO | `—` | FK, UNIQUE | `agreements(shop, id)` | Tenant shop UUID boundary |
| `id` | `uuid` | NO | `gen_random_uuid()` | PK | — | Primary record UUID identifier |
| `loan` | `uuid` | NO | `—` | FK | `agreements(shop, id)` | Parent EMI agreement UUID reference |
| `ref` | `text` | NO | `—` | CHECK, UNIQUE | — | Domain attribute `ref` on `public.entries` |
| `amount` | `bigint` | NO | `—` | — | — | Monetary value stored in minor units (paise/INR per schema contract) |
| `posted` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `actor` | `uuid` | YES | `auth.uid()` | — | — | Authenticated auth.users UUID of actor/creator |
| `undo` | `uuid` | YES | `—` | FK, UNIQUE | `entries(id)` | Domain attribute `undo` on `public.entries` |
| `reason` | `text` | YES | `—` | CHECK | — | Domain attribute `reason` on `public.entries` |
| `payment_mode` | `text` | NO | `'cash'::text` | CHECK | — | Domain attribute `payment_mode` on `public.entries` |

#### `public.fg_audit_logs`

- **Business Purpose:** Family Guard activity and policy change audit trail.
- **Product Ownership:** Family Guard | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `24576` bytes
- **RLS Enabled:** `true` | **Client Grants:** authenticated:SELECT | **RLS Policies (1):** `fg_audit_read` (SELECT)
- **Tenant Isolation Mechanism:** `family_id` scoped via `is_family_member()` / `is_family_guardian()`
- **Primary Key:** `fg_audit_logs_pkey`: `PRIMARY KEY (id)`
- **Foreign Keys (1 outgoing / 0 incoming):** Outgoing: `fg_audit_logs_family_id_fkey`: `FOREIGN KEY (family_id) REFERENCES fg_families(id) ON DELETE RESTRICT` (ON DELETE RESTRICT) | Incoming from: None
- **Unique Constraints:** None
- **Check Constraints:** None
- **Indexes (2):** `fg_audit_family_idx`, `fg_audit_logs_pkey` (PK)
- **Triggers (0):** None
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | PK | — | Primary record UUID identifier |
| `family_id` | `uuid` | NO | `—` | FK | `fg_families(id)` | Family Guard tenant UUID |
| `actor` | `uuid` | YES | `—` | — | — | Authenticated auth.users UUID of actor/creator |
| `actor_role` | `text` | NO | `—` | — | — | Domain attribute `actor_role` on `public.fg_audit_logs` |
| `event_type` | `text` | NO | `—` | — | — | Domain attribute `event_type` on `public.fg_audit_logs` |
| `target_type` | `text` | YES | `—` | — | — | Domain attribute `target_type` on `public.fg_audit_logs` |
| `target_id` | `uuid` | YES | `—` | — | — | Domain attribute `target_id` on `public.fg_audit_logs` |
| `summary` | `text` | NO | `—` | — | — | Domain attribute `summary` on `public.fg_audit_logs` |
| `details` | `jsonb` | NO | `'{}'::jsonb` | — | — | Structured JSONB metadata / payload document |
| `created_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |

#### `public.fg_device_commands`

- **Business Purpose:** Parental control commands queued for Family Guard devices.
- **Product Ownership:** Family Guard | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `40960` bytes
- **RLS Enabled:** `true` | **Client Grants:** authenticated:SELECT | **RLS Policies (1):** `fg_commands_read` (SELECT)
- **Tenant Isolation Mechanism:** `family_id` scoped via `is_family_member()` / `is_family_guardian()`
- **Primary Key:** `fg_device_commands_pkey`: `PRIMARY KEY (id)`
- **Foreign Keys (2 outgoing / 0 incoming):** Outgoing: `fg_device_commands_family_id_device_id_fkey`: `FOREIGN KEY (family_id, device_id) REFERENCES fg_devices(family_id, id) ON DELETE RESTRICT` (ON DELETE RESTRICT); `fg_device_commands_family_id_fkey`: `FOREIGN KEY (family_id) REFERENCES fg_families(id) ON DELETE RESTRICT` (ON DELETE RESTRICT) | Incoming from: None
- **Unique Constraints:** `fg_device_commands_idempotency_key_key`: `UNIQUE (idempotency_key)`; `fg_device_commands_seq_key`: `UNIQUE (seq)`
- **Check Constraints:** `fg_device_commands_command_type_check`: `CHECK ((command_type = ANY (ARRAY['refresh_status'::text, 'find_device'::text, 'ring'::text, 'stop_ring'::text, 'sync_policy'::text, 'restore_normal_access'::text, 'start_support_session'::text, 'end_support_session'::text, 'release_device'::text])))`; `fg_device_commands_reason_check`: `CHECK (((reason IS NULL) OR (length(reason) <= 300)))`; `fg_device_commands_state_check`: `CHECK ((state = ANY (ARRAY['requested'::text, 'pending'::text, 'acknowledged'::text, 'applied'::text, 'failed'::text, 'expired'::text, 'cancelled'::text, 'unsupported'::text])))`
- **Indexes (4):** `fg_commands_device_idx`, `fg_device_commands_idempotency_key_key` (UNIQUE), `fg_device_commands_pkey` (PK), `fg_device_commands_seq_key` (UNIQUE)
- **Triggers (0):** None
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | PK | — | Primary record UUID identifier |
| `seq` | `bigint` | NO | `nextval('fg_device_commands_seq_seq'::regclass)` | UNIQUE | — | Domain attribute `seq` on `public.fg_device_commands` |
| `family_id` | `uuid` | NO | `—` | FK | `fg_devices(family_id, id)`; `fg_families(id)` | Family Guard tenant UUID |
| `device_id` | `uuid` | NO | `—` | FK | `fg_devices(family_id, id)` | Domain attribute `device_id` on `public.fg_device_commands` |
| `command_type` | `text` | NO | `—` | CHECK | — | Domain attribute `command_type` on `public.fg_device_commands` |
| `state` | `text` | NO | `'requested'::text` | CHECK | — | Lifecycle state / role discriminator |
| `reason` | `text` | YES | `—` | CHECK | — | Domain attribute `reason` on `public.fg_device_commands` |
| `idempotency_key` | `text` | NO | `—` | UNIQUE | — | Domain attribute `idempotency_key` on `public.fg_device_commands` |
| `requested_by` | `uuid` | YES | `auth.uid()` | — | — | Domain attribute `requested_by` on `public.fg_device_commands` |
| `requested_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `acknowledged_at` | `timestamp with time zone` | YES | `—` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `completed_at` | `timestamp with time zone` | YES | `—` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `failure_reason` | `text` | YES | `—` | — | — | Domain attribute `failure_reason` on `public.fg_device_commands` |

#### `public.fg_devices`

- **Business Purpose:** Enrolled family smartphones linked to a family member and capability/policy state.
- **Product Ownership:** Family Guard | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `32768` bytes
- **RLS Enabled:** `true` | **Client Grants:** authenticated:SELECT | **RLS Policies (1):** `fg_devices_read` (SELECT)
- **Tenant Isolation Mechanism:** `family_id` scoped via `is_family_member()` / `is_family_guardian()`
- **Primary Key:** `fg_devices_pkey`: `PRIMARY KEY (id)`
- **Foreign Keys (2 outgoing / 4 incoming):** Outgoing: `fg_devices_family_id_fkey`: `FOREIGN KEY (family_id) REFERENCES fg_families(id) ON DELETE RESTRICT` (ON DELETE RESTRICT); `fg_devices_family_id_member_id_fkey`: `FOREIGN KEY (family_id, member_id) REFERENCES fg_members(family_id, id) ON DELETE RESTRICT` (ON DELETE RESTRICT) | Incoming from: `fg_private.fg_device_tokens`, `public.fg_device_commands`, `public.fg_policies`, `public.fg_time_requests`
- **Unique Constraints:** `fg_devices_family_id_id_key`: `UNIQUE (family_id, id)`
- **Check Constraints:** `fg_devices_battery_pct_check`: `CHECK (((battery_pct IS NULL) OR ((battery_pct >= 0) AND (battery_pct <= 100))))`; `fg_devices_connection_status_check`: `CHECK ((connection_status = ANY (ARRAY['online'::text, 'offline'::text, 'stale'::text, 'unknown'::text])))`; `fg_devices_device_name_check`: `CHECK (((length(TRIM(BOTH FROM device_name)) >= 1) AND (length(TRIM(BOTH FROM device_name)) <= 80)))`; `fg_devices_enrollment_status_check`: `CHECK ((enrollment_status = ANY (ARRAY['not_enrolled'::text, 'invitation_pending'::text, 'awaiting_consent'::text, 'awaiting_verification'::text, 'enrolled_verified'::text, 'enrollment_failed'::text, 'release_pending'::text, 'released'::text, 'unlinked'::text])))`; `fg_devices_management_model_check`: `CHECK ((management_model = ANY (ARRAY['voluntary_companion'::text, 'supervised_child'::text, 'work_profile'::text])))`; `fg_devices_sdk_level_check`: `CHECK (((sdk_level IS NULL) OR ((sdk_level >= 26) AND (sdk_level <= 40))))`
- **Indexes (3):** `fg_devices_family_id_id_key` (UNIQUE), `fg_devices_family_idx`, `fg_devices_pkey` (PK)
- **Triggers (0):** None
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | PK, UNIQUE | — | Primary record UUID identifier |
| `family_id` | `uuid` | NO | `—` | FK, UNIQUE | `fg_families(id)`; `fg_members(family_id, id)` | Family Guard tenant UUID |
| `member_id` | `uuid` | NO | `—` | FK | `fg_members(family_id, id)` | Domain attribute `member_id` on `public.fg_devices` |
| `device_name` | `text` | NO | `—` | CHECK | — | Domain attribute `device_name` on `public.fg_devices` |
| `manufacturer` | `text` | NO | `'Android'::text` | — | — | Domain attribute `manufacturer` on `public.fg_devices` |
| `model` | `text` | NO | `'Unknown'::text` | — | — | Domain attribute `model` on `public.fg_devices` |
| `android_version` | `text` | NO | `'14'::text` | — | — | Domain attribute `android_version` on `public.fg_devices` |
| `sdk_level` | `integer` | YES | `—` | CHECK | — | Domain attribute `sdk_level` on `public.fg_devices` |
| `masked_identifier` | `text` | NO | `'••••'::text` | — | — | Domain attribute `masked_identifier` on `public.fg_devices` |
| `management_model` | `text` | NO | `—` | CHECK | — | Domain attribute `management_model` on `public.fg_devices` |
| `enrollment_status` | `text` | NO | `'invitation_pending'::text` | CHECK | — | Lifecycle state / role discriminator |
| `connection_status` | `text` | NO | `'offline'::text` | CHECK | — | Lifecycle state / role discriminator |
| `battery_pct` | `integer` | YES | `—` | CHECK | — | Domain attribute `battery_pct` on `public.fg_devices` |
| `battery_charging` | `boolean` | NO | `false` | — | — | Domain attribute `battery_charging` on `public.fg_devices` |
| `last_sync_at` | `timestamp with time zone` | YES | `—` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `verified_at` | `timestamp with time zone` | YES | `—` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `released_at` | `timestamp with time zone` | YES | `—` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `unlinked_at` | `timestamp with time zone` | YES | `—` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `capabilities` | `jsonb` | NO | `'{"ring": true, "location": true, "app_limits": false, "web_safety": false, "screen_time": false, "camera_policy": false}'::jsonb` | — | — | Structured JSONB metadata / payload document |
| `created_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `app_version` | `text` | NO | `'1.0.0'::text` | — | — | Domain attribute `app_version` on `public.fg_devices` |
| `last_location_error` | `text` | YES | `—` | — | — | Domain attribute `last_location_error` on `public.fg_devices` |

#### `public.fg_families`

- **Business Purpose:** Family Guard tenant root representing a household group.
- **Product Ownership:** Family Guard | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `16384` bytes
- **RLS Enabled:** `true` | **Client Grants:** authenticated:SELECT | **RLS Policies (1):** `fg_families_read` (SELECT)
- **Tenant Isolation Mechanism:** `family_id` scoped via `is_family_member()` / `is_family_guardian()`
- **Primary Key:** `fg_families_pkey`: `PRIMARY KEY (id)`
- **Foreign Keys (0 outgoing / 14 incoming):** Outgoing: None | Incoming from: `fg_private.fg_device_tokens`, `fg_private.fg_invitations`, `public.fg_audit_logs`, `public.fg_device_commands`, `public.fg_devices`, `public.fg_location_shares`, `public.fg_members`, `public.fg_policies`, `public.fg_safe_zones`, `public.fg_schedule_profiles`, `public.fg_sos_events`, `public.fg_time_requests`, `public.fg_trusted_contacts`, `public.fg_web_safety_rules`
- **Unique Constraints:** None
- **Check Constraints:** `fg_families_activity_retention_days_check`: `CHECK (((activity_retention_days >= 7) AND (activity_retention_days <= 365)))`; `fg_families_location_retention_days_check`: `CHECK (((location_retention_days >= 1) AND (location_retention_days <= 90)))`; `fg_families_name_check`: `CHECK (((length(TRIM(BOTH FROM name)) >= 2) AND (length(TRIM(BOTH FROM name)) <= 80)))`
- **Indexes (1):** `fg_families_pkey` (PK)
- **Triggers (0):** None
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | PK | — | Primary record UUID identifier |
| `name` | `text` | NO | `—` | CHECK | — | Domain attribute `name` on `public.fg_families` |
| `created_by` | `uuid` | NO | `auth.uid()` | — | — | Authenticated auth.users UUID of actor/creator |
| `timezone` | `text` | NO | `'Asia/Kolkata'::text` | — | — | Domain attribute `timezone` on `public.fg_families` |
| `location_retention_days` | `integer` | NO | `14` | CHECK | — | Domain attribute `location_retention_days` on `public.fg_families` |
| `activity_retention_days` | `integer` | NO | `90` | CHECK | — | Domain attribute `activity_retention_days` on `public.fg_families` |
| `archived_at` | `timestamp with time zone` | YES | `—` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `created_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `updated_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |

#### `public.fg_location_shares`

- **Business Purpose:** Consent-gated family location share records.
- **Product Ownership:** Family Guard | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `24576` bytes
- **RLS Enabled:** `true` | **Client Grants:** authenticated:SELECT | **RLS Policies (1):** `fg_location_read` (SELECT)
- **Tenant Isolation Mechanism:** `family_id` scoped via `is_family_member()` / `is_family_guardian()`
- **Primary Key:** `fg_location_shares_pkey`: `PRIMARY KEY (id)`
- **Foreign Keys (2 outgoing / 0 incoming):** Outgoing: `fg_location_shares_family_id_fkey`: `FOREIGN KEY (family_id) REFERENCES fg_families(id) ON DELETE RESTRICT` (ON DELETE RESTRICT); `fg_location_shares_family_id_member_id_fkey`: `FOREIGN KEY (family_id, member_id) REFERENCES fg_members(family_id, id) ON DELETE RESTRICT` (ON DELETE RESTRICT) | Incoming from: None
- **Unique Constraints:** None
- **Check Constraints:** `fg_location_shares_accuracy_m_check`: `CHECK ((accuracy_m >= (0)::double precision))`; `fg_location_shares_lat_check`: `CHECK (((lat >= ('-90'::integer)::double precision) AND (lat <= (90)::double precision)))`; `fg_location_shares_lng_check`: `CHECK (((lng >= ('-180'::integer)::double precision) AND (lng <= (180)::double precision)))`; `fg_location_shares_source_check`: `CHECK ((source = ANY (ARRAY['permission_granted'::text, 'manual_check_in'::text, 'sos_share'::text])))`
- **Indexes (2):** `fg_location_member_idx`, `fg_location_shares_pkey` (PK)
- **Triggers (0):** None
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | PK | — | Primary record UUID identifier |
| `family_id` | `uuid` | NO | `—` | FK | `fg_families(id)`; `fg_members(family_id, id)` | Family Guard tenant UUID |
| `member_id` | `uuid` | NO | `—` | FK | `fg_members(family_id, id)` | Domain attribute `member_id` on `public.fg_location_shares` |
| `device_id` | `uuid` | YES | `—` | — | — | Domain attribute `device_id` on `public.fg_location_shares` |
| `lat` | `double precision` | NO | `—` | CHECK | — | Domain attribute `lat` on `public.fg_location_shares` |
| `lng` | `double precision` | NO | `—` | CHECK | — | Domain attribute `lng` on `public.fg_location_shares` |
| `accuracy_m` | `double precision` | NO | `—` | CHECK | — | Domain attribute `accuracy_m` on `public.fg_location_shares` |
| `place_label` | `text` | YES | `—` | — | — | Domain attribute `place_label` on `public.fg_location_shares` |
| `source` | `text` | NO | `'permission_granted'::text` | CHECK | — | Domain attribute `source` on `public.fg_location_shares` |
| `recorded_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |

#### `public.fg_members`

- **Business Purpose:** Family members (guardians and children/adults) within a Family Guard family.
- **Product Ownership:** Family Guard | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `40960` bytes
- **RLS Enabled:** `true` | **Client Grants:** authenticated:SELECT | **RLS Policies (1):** `fg_members_read` (SELECT)
- **Tenant Isolation Mechanism:** `family_id` scoped via `is_family_member()` / `is_family_guardian()`
- **Primary Key:** `fg_members_pkey`: `PRIMARY KEY (id)`
- **Foreign Keys (1 outgoing / 5 incoming):** Outgoing: `fg_members_family_id_fkey`: `FOREIGN KEY (family_id) REFERENCES fg_families(id) ON DELETE RESTRICT` (ON DELETE RESTRICT) | Incoming from: `fg_private.fg_invitations`, `public.fg_devices`, `public.fg_location_shares`, `public.fg_sos_events`, `public.fg_time_requests`
- **Unique Constraints:** `fg_members_family_id_id_key`: `UNIQUE (family_id, id)`
- **Check Constraints:** `fg_adult_age_check`: `CHECK ((((role = 'child'::text) AND (age_group = ANY (ARRAY['under_13'::text, 'teen_13_17'::text]))) OR ((role = ANY (ARRAY['primary_guardian'::text, 'guardian'::text, 'adult'::text])) AND (age_group = 'adult'::text))))`; `fg_members_age_group_check`: `CHECK ((age_group = ANY (ARRAY['under_13'::text, 'teen_13_17'::text, 'adult'::text])))`; `fg_members_contact_tail_check`: `CHECK (((contact_tail IS NULL) OR (length(contact_tail) <= 8)))`; `fg_members_display_name_check`: `CHECK (((length(TRIM(BOTH FROM display_name)) >= 1) AND (length(TRIM(BOTH FROM display_name)) <= 80)))`; `fg_members_role_check`: `CHECK ((role = ANY (ARRAY['primary_guardian'::text, 'guardian'::text, 'adult'::text, 'child'::text])))`
- **Indexes (4):** `fg_members_actor_idx`, `fg_members_family_id_id_key` (UNIQUE), `fg_members_family_idx`, `fg_members_pkey` (PK)
- **Triggers (0):** None
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | PK, UNIQUE | — | Primary record UUID identifier |
| `family_id` | `uuid` | NO | `—` | FK, UNIQUE | `fg_families(id)` | Family Guard tenant UUID |
| `actor` | `uuid` | YES | `—` | — | — | Authenticated auth.users UUID of actor/creator |
| `display_name` | `text` | NO | `—` | CHECK | — | Domain attribute `display_name` on `public.fg_members` |
| `role` | `text` | NO | `—` | CHECK | — | Lifecycle state / role discriminator |
| `age_group` | `text` | NO | `'adult'::text` | CHECK | — | Domain attribute `age_group` on `public.fg_members` |
| `contact_tail` | `text` | YES | `—` | CHECK | — | Domain attribute `contact_tail` on `public.fg_members` |
| `photo_url` | `text` | YES | `—` | — | — | Domain attribute `photo_url` on `public.fg_members` |
| `location_sharing_enabled` | `boolean` | NO | `false` | — | — | Domain attribute `location_sharing_enabled` on `public.fg_members` |
| `location_consent_at` | `timestamp with time zone` | YES | `—` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `location_revoked_at` | `timestamp with time zone` | YES | `—` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `archived_at` | `timestamp with time zone` | YES | `—` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `created_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |

#### `public.fg_policies`

- **Business Purpose:** Per-device parental policy rules (daily limit, bedtime, school mode, safe browsing, install approval).
- **Product Ownership:** Family Guard | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `32768` bytes
- **RLS Enabled:** `true` | **Client Grants:** authenticated:SELECT | **RLS Policies (1):** `fg_policies_read` (SELECT)
- **Tenant Isolation Mechanism:** `family_id` scoped via `is_family_member()` / `is_family_guardian()`
- **Primary Key:** `fg_policies_pkey`: `PRIMARY KEY (id)`
- **Foreign Keys (2 outgoing / 0 incoming):** Outgoing: `fg_policies_family_id_device_id_fkey`: `FOREIGN KEY (family_id, device_id) REFERENCES fg_devices(family_id, id) ON DELETE RESTRICT` (ON DELETE RESTRICT); `fg_policies_family_id_fkey`: `FOREIGN KEY (family_id) REFERENCES fg_families(id) ON DELETE RESTRICT` (ON DELETE RESTRICT) | Incoming from: None
- **Unique Constraints:** `fg_policies_device_id_key`: `UNIQUE (device_id)`
- **Check Constraints:** `fg_policies_daily_limit_minutes_check`: `CHECK (((daily_limit_minutes >= 0) AND (daily_limit_minutes <= 1440)))`; `fg_policies_emergency_calls_allowed_check`: `CHECK ((emergency_calls_allowed = true))`; `fg_policies_sync_state_check`: `CHECK ((sync_state = ANY (ARRAY['requested'::text, 'pending'::text, 'acknowledged'::text, 'applied'::text, 'failed'::text, 'expired'::text, 'cancelled'::text, 'unsupported'::text])))`
- **Indexes (3):** `fg_policies_device_id_key` (UNIQUE), `fg_policies_family_device_idx`, `fg_policies_pkey` (PK)
- **Triggers (0):** None
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | PK | — | Primary record UUID identifier |
| `family_id` | `uuid` | NO | `—` | FK | `fg_devices(family_id, id)`; `fg_families(id)` | Family Guard tenant UUID |
| `device_id` | `uuid` | NO | `—` | FK, UNIQUE | `fg_devices(family_id, id)` | Domain attribute `device_id` on `public.fg_policies` |
| `daily_limit_minutes` | `integer` | NO | `180` | CHECK | — | Domain attribute `daily_limit_minutes` on `public.fg_policies` |
| `bedtime_enabled` | `boolean` | NO | `false` | — | — | Domain attribute `bedtime_enabled` on `public.fg_policies` |
| `school_mode_enabled` | `boolean` | NO | `false` | — | — | Domain attribute `school_mode_enabled` on `public.fg_policies` |
| `study_mode_enabled` | `boolean` | NO | `false` | — | — | Domain attribute `study_mode_enabled` on `public.fg_policies` |
| `focus_mode_enabled` | `boolean` | NO | `false` | — | — | Domain attribute `focus_mode_enabled` on `public.fg_policies` |
| `install_approval_required` | `boolean` | NO | `true` | — | — | Domain attribute `install_approval_required` on `public.fg_policies` |
| `safe_browsing_enabled` | `boolean` | NO | `true` | — | — | Domain attribute `safe_browsing_enabled` on `public.fg_policies` |
| `purchase_approval_required` | `boolean` | NO | `true` | — | — | Domain attribute `purchase_approval_required` on `public.fg_policies` |
| `camera_allowed` | `boolean` | NO | `true` | — | — | Domain attribute `camera_allowed` on `public.fg_policies` |
| `emergency_calls_allowed` | `boolean` | NO | `true` | CHECK | — | Domain attribute `emergency_calls_allowed` on `public.fg_policies` |
| `paused_until` | `timestamp with time zone` | YES | `—` | — | — | Domain attribute `paused_until` on `public.fg_policies` |
| `revision` | `integer` | NO | `1` | — | — | Domain attribute `revision` on `public.fg_policies` |
| `sync_state` | `text` | NO | `'pending'::text` | CHECK | — | Domain attribute `sync_state` on `public.fg_policies` |
| `updated_by` | `uuid` | YES | `—` | — | — | Domain attribute `updated_by` on `public.fg_policies` |
| `updated_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |

#### `public.fg_safe_zones`

- **Business Purpose:** Geofence safe zone definitions with arrival/departure notification flags.
- **Product Ownership:** Family Guard | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `24576` bytes
- **RLS Enabled:** `true` | **Client Grants:** authenticated:SELECT | **RLS Policies (1):** `fg_safe_zones_read` (SELECT)
- **Tenant Isolation Mechanism:** `family_id` scoped via `is_family_member()` / `is_family_guardian()`
- **Primary Key:** `fg_safe_zones_pkey`: `PRIMARY KEY (id)`
- **Foreign Keys (1 outgoing / 0 incoming):** Outgoing: `fg_safe_zones_family_id_fkey`: `FOREIGN KEY (family_id) REFERENCES fg_families(id) ON DELETE RESTRICT` (ON DELETE RESTRICT) | Incoming from: None
- **Unique Constraints:** None
- **Check Constraints:** `fg_safe_zones_lat_check`: `CHECK (((lat >= ('-90'::integer)::double precision) AND (lat <= (90)::double precision)))`; `fg_safe_zones_lng_check`: `CHECK (((lng >= ('-180'::integer)::double precision) AND (lng <= (180)::double precision)))`; `fg_safe_zones_name_check`: `CHECK (((length(TRIM(BOTH FROM name)) >= 1) AND (length(TRIM(BOTH FROM name)) <= 60)))`; `fg_safe_zones_radius_m_check`: `CHECK (((radius_m >= 50) AND (radius_m <= 5000)))`; `fg_safe_zones_zone_type_check`: `CHECK ((zone_type = ANY (ARRAY['home'::text, 'school'::text, 'activities'::text, 'custom'::text])))`
- **Indexes (2):** `fg_safe_zones_family_idx`, `fg_safe_zones_pkey` (PK)
- **Triggers (0):** None
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | PK | — | Primary record UUID identifier |
| `family_id` | `uuid` | NO | `—` | FK | `fg_families(id)` | Family Guard tenant UUID |
| `name` | `text` | NO | `—` | CHECK | — | Domain attribute `name` on `public.fg_safe_zones` |
| `zone_type` | `text` | NO | `'custom'::text` | CHECK | — | Domain attribute `zone_type` on `public.fg_safe_zones` |
| `lat` | `double precision` | NO | `—` | CHECK | — | Domain attribute `lat` on `public.fg_safe_zones` |
| `lng` | `double precision` | NO | `—` | CHECK | — | Domain attribute `lng` on `public.fg_safe_zones` |
| `radius_m` | `integer` | NO | `200` | CHECK | — | Domain attribute `radius_m` on `public.fg_safe_zones` |
| `notify_arrival` | `boolean` | NO | `true` | — | — | Domain attribute `notify_arrival` on `public.fg_safe_zones` |
| `notify_departure` | `boolean` | NO | `true` | — | — | Domain attribute `notify_departure` on `public.fg_safe_zones` |
| `enabled` | `boolean` | NO | `true` | — | — | Domain attribute `enabled` on `public.fg_safe_zones` |
| `created_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |

#### `public.fg_schedule_profiles`

- **Business Purpose:** Recurring time-window schedules (bedtime/school/study) per family.
- **Product Ownership:** Family Guard | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `24576` bytes
- **RLS Enabled:** `true` | **Client Grants:** authenticated:SELECT | **RLS Policies (1):** `fg_schedules_read` (SELECT)
- **Tenant Isolation Mechanism:** `family_id` scoped via `is_family_member()` / `is_family_guardian()`
- **Primary Key:** `fg_schedule_profiles_pkey`: `PRIMARY KEY (id)`
- **Foreign Keys (1 outgoing / 0 incoming):** Outgoing: `fg_schedule_profiles_family_id_fkey`: `FOREIGN KEY (family_id) REFERENCES fg_families(id) ON DELETE RESTRICT` (ON DELETE RESTRICT) | Incoming from: None
- **Unique Constraints:** None
- **Check Constraints:** `fg_schedule_profiles_emergency_calls_always_allowed_check`: `CHECK ((emergency_calls_always_allowed = true))`; `fg_schedule_profiles_end_time_check`: `CHECK ((end_time ~ '^\d{2}:\d{2}$'::text))`; `fg_schedule_profiles_name_check`: `CHECK (((length(TRIM(BOTH FROM name)) >= 1) AND (length(TRIM(BOTH FROM name)) <= 60)))`; `fg_schedule_profiles_priority_check`: `CHECK (((priority >= 1) AND (priority <= 100)))`; `fg_schedule_profiles_profile_type_check`: `CHECK ((profile_type = ANY (ARRAY['school'::text, 'homework'::text, 'bedtime'::text, 'weekend'::text, 'holiday'::text, 'custom'::text])))`; `fg_schedule_profiles_start_time_check`: `CHECK ((start_time ~ '^\d{2}:\d{2}$'::text))`
- **Indexes (2):** `fg_schedule_profiles_family_idx`, `fg_schedule_profiles_pkey` (PK)
- **Triggers (0):** None
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | PK | — | Primary record UUID identifier |
| `family_id` | `uuid` | NO | `—` | FK | `fg_families(id)` | Family Guard tenant UUID |
| `name` | `text` | NO | `—` | CHECK | — | Domain attribute `name` on `public.fg_schedule_profiles` |
| `profile_type` | `text` | NO | `—` | CHECK | — | Domain attribute `profile_type` on `public.fg_schedule_profiles` |
| `days_of_week` | `integer[]` | NO | `ARRAY[1, 2, 3, 4, 5]` | — | — | PostgreSQL array column |
| `start_time` | `text` | NO | `—` | CHECK | — | Domain attribute `start_time` on `public.fg_schedule_profiles` |
| `end_time` | `text` | NO | `—` | CHECK | — | Domain attribute `end_time` on `public.fg_schedule_profiles` |
| `priority` | `integer` | NO | `50` | CHECK | — | Domain attribute `priority` on `public.fg_schedule_profiles` |
| `enabled` | `boolean` | NO | `true` | — | — | Domain attribute `enabled` on `public.fg_schedule_profiles` |
| `emergency_calls_always_allowed` | `boolean` | NO | `true` | CHECK | — | Domain attribute `emergency_calls_always_allowed` on `public.fg_schedule_profiles` |
| `created_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |

#### `public.fg_sos_events`

- **Business Purpose:** SOS emergency alert log triggered by device or guardian.
- **Product Ownership:** Family Guard | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `24576` bytes
- **RLS Enabled:** `true` | **Client Grants:** authenticated:SELECT | **RLS Policies (1):** `fg_sos_read` (SELECT)
- **Tenant Isolation Mechanism:** `family_id` scoped via `is_family_member()` / `is_family_guardian()`
- **Primary Key:** `fg_sos_events_pkey`: `PRIMARY KEY (id)`
- **Foreign Keys (2 outgoing / 0 incoming):** Outgoing: `fg_sos_events_family_id_fkey`: `FOREIGN KEY (family_id) REFERENCES fg_families(id) ON DELETE RESTRICT` (ON DELETE RESTRICT); `fg_sos_events_family_id_member_id_fkey`: `FOREIGN KEY (family_id, member_id) REFERENCES fg_members(family_id, id) ON DELETE RESTRICT` (ON DELETE RESTRICT) | Incoming from: None
- **Unique Constraints:** None
- **Check Constraints:** `fg_sos_events_note_check`: `CHECK (((note IS NULL) OR (length(note) <= 300)))`; `fg_sos_events_status_check`: `CHECK ((status = ANY (ARRAY['active'::text, 'acknowledged'::text, 'resolved'::text])))`
- **Indexes (2):** `fg_sos_events_family_member_idx`, `fg_sos_events_pkey` (PK)
- **Triggers (0):** None
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | PK | — | Primary record UUID identifier |
| `family_id` | `uuid` | NO | `—` | FK | `fg_families(id)`; `fg_members(family_id, id)` | Family Guard tenant UUID |
| `member_id` | `uuid` | NO | `—` | FK | `fg_members(family_id, id)` | Domain attribute `member_id` on `public.fg_sos_events` |
| `device_id` | `uuid` | YES | `—` | — | — | Domain attribute `device_id` on `public.fg_sos_events` |
| `status` | `text` | NO | `'active'::text` | CHECK | — | Lifecycle state / role discriminator |
| `note` | `text` | YES | `—` | CHECK | — | Domain attribute `note` on `public.fg_sos_events` |
| `lat` | `double precision` | YES | `—` | — | — | Domain attribute `lat` on `public.fg_sos_events` |
| `lng` | `double precision` | YES | `—` | — | — | Domain attribute `lng` on `public.fg_sos_events` |
| `accuracy_m` | `double precision` | YES | `—` | — | — | Domain attribute `accuracy_m` on `public.fg_sos_events` |
| `triggered_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `resolved_by` | `uuid` | YES | `—` | — | — | Domain attribute `resolved_by` on `public.fg_sos_events` |
| `resolved_at` | `timestamp with time zone` | YES | `—` | — | — | Timestamp with time zone (lifecycle / audit timing) |

#### `public.fg_time_requests`

- **Business Purpose:** Child screen-time extension requests pending guardian approval.
- **Product Ownership:** Family Guard | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `32768` bytes
- **RLS Enabled:** `true` | **Client Grants:** authenticated:SELECT | **RLS Policies (1):** `fg_time_req_read` (SELECT)
- **Tenant Isolation Mechanism:** `family_id` scoped via `is_family_member()` / `is_family_guardian()`
- **Primary Key:** `fg_time_requests_pkey`: `PRIMARY KEY (id)`
- **Foreign Keys (3 outgoing / 0 incoming):** Outgoing: `fg_time_requests_family_id_device_id_fkey`: `FOREIGN KEY (family_id, device_id) REFERENCES fg_devices(family_id, id) ON DELETE RESTRICT` (ON DELETE RESTRICT); `fg_time_requests_family_id_fkey`: `FOREIGN KEY (family_id) REFERENCES fg_families(id) ON DELETE RESTRICT` (ON DELETE RESTRICT); `fg_time_requests_family_id_member_id_fkey`: `FOREIGN KEY (family_id, member_id) REFERENCES fg_members(family_id, id) ON DELETE RESTRICT` (ON DELETE RESTRICT) | Incoming from: None
- **Unique Constraints:** None
- **Check Constraints:** `fg_time_requests_reason_check`: `CHECK (((reason IS NULL) OR (length(reason) <= 240)))`; `fg_time_requests_requested_minutes_check`: `CHECK (((requested_minutes >= 5) AND (requested_minutes <= 240)))`; `fg_time_requests_status_check`: `CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'denied'::text, 'expired'::text])))`
- **Indexes (3):** `fg_time_requests_family_device_idx`, `fg_time_requests_family_member_idx`, `fg_time_requests_pkey` (PK)
- **Triggers (0):** None
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | PK | — | Primary record UUID identifier |
| `family_id` | `uuid` | NO | `—` | FK | `fg_devices(family_id, id)`; `fg_families(id)`; `fg_members(family_id, id)` | Family Guard tenant UUID |
| `member_id` | `uuid` | NO | `—` | FK | `fg_members(family_id, id)` | Domain attribute `member_id` on `public.fg_time_requests` |
| `device_id` | `uuid` | NO | `—` | FK | `fg_devices(family_id, id)` | Domain attribute `device_id` on `public.fg_time_requests` |
| `requested_minutes` | `integer` | NO | `—` | CHECK | — | Domain attribute `requested_minutes` on `public.fg_time_requests` |
| `app_label` | `text` | YES | `—` | — | — | Domain attribute `app_label` on `public.fg_time_requests` |
| `reason` | `text` | YES | `—` | CHECK | — | Domain attribute `reason` on `public.fg_time_requests` |
| `status` | `text` | NO | `'pending'::text` | CHECK | — | Lifecycle state / role discriminator |
| `resolved_by` | `uuid` | YES | `—` | — | — | Domain attribute `resolved_by` on `public.fg_time_requests` |
| `resolved_at` | `timestamp with time zone` | YES | `—` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `created_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |

#### `public.fg_trusted_contacts`

- **Business Purpose:** Approved emergency contacts per family.
- **Product Ownership:** Family Guard | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `24576` bytes
- **RLS Enabled:** `true` | **Client Grants:** authenticated:SELECT | **RLS Policies (1):** `fg_trusted_read` (SELECT)
- **Tenant Isolation Mechanism:** `family_id` scoped via `is_family_member()` / `is_family_guardian()`
- **Primary Key:** `fg_trusted_contacts_pkey`: `PRIMARY KEY (id)`
- **Foreign Keys (1 outgoing / 0 incoming):** Outgoing: `fg_trusted_contacts_family_id_fkey`: `FOREIGN KEY (family_id) REFERENCES fg_families(id) ON DELETE RESTRICT` (ON DELETE RESTRICT) | Incoming from: None
- **Unique Constraints:** None
- **Check Constraints:** `fg_trusted_contacts_name_check`: `CHECK (((length(TRIM(BOTH FROM name)) >= 1) AND (length(TRIM(BOTH FROM name)) <= 80)))`; `fg_trusted_contacts_phone_tail_check`: `CHECK (((length(TRIM(BOTH FROM phone_tail)) >= 2) AND (length(TRIM(BOTH FROM phone_tail)) <= 10)))`
- **Indexes (2):** `fg_trusted_contacts_family_idx`, `fg_trusted_contacts_pkey` (PK)
- **Triggers (0):** None
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | PK | — | Primary record UUID identifier |
| `family_id` | `uuid` | NO | `—` | FK | `fg_families(id)` | Family Guard tenant UUID |
| `name` | `text` | NO | `—` | CHECK | — | Domain attribute `name` on `public.fg_trusted_contacts` |
| `relationship` | `text` | NO | `'Guardian'::text` | — | — | Domain attribute `relationship` on `public.fg_trusted_contacts` |
| `phone_tail` | `text` | NO | `—` | CHECK | — | Domain attribute `phone_tail` on `public.fg_trusted_contacts` |
| `is_primary` | `boolean` | NO | `false` | — | — | Domain attribute `is_primary` on `public.fg_trusted_contacts` |
| `created_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |

#### `public.fg_web_safety_rules`

- **Business Purpose:** Domain/category allow or block rules for family safe browsing.
- **Product Ownership:** Family Guard | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `24576` bytes
- **RLS Enabled:** `true` | **Client Grants:** authenticated:SELECT | **RLS Policies (1):** `fg_web_rules_read` (SELECT)
- **Tenant Isolation Mechanism:** `family_id` scoped via `is_family_member()` / `is_family_guardian()`
- **Primary Key:** `fg_web_safety_rules_pkey`: `PRIMARY KEY (id)`
- **Foreign Keys (1 outgoing / 0 incoming):** Outgoing: `fg_web_safety_rules_family_id_fkey`: `FOREIGN KEY (family_id) REFERENCES fg_families(id) ON DELETE RESTRICT` (ON DELETE RESTRICT) | Incoming from: None
- **Unique Constraints:** None
- **Check Constraints:** `fg_web_safety_rules_rule_type_check`: `CHECK ((rule_type = ANY (ARRAY['category_block'::text, 'allow_domain'::text, 'block_domain'::text, 'school_schedule'::text])))`; `fg_web_safety_rules_target_check`: `CHECK (((length(TRIM(BOTH FROM target)) >= 2) AND (length(TRIM(BOTH FROM target)) <= 120)))`
- **Indexes (2):** `fg_web_safety_rules_family_idx`, `fg_web_safety_rules_pkey` (PK)
- **Triggers (0):** None
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | PK | — | Primary record UUID identifier |
| `family_id` | `uuid` | NO | `—` | FK | `fg_families(id)` | Family Guard tenant UUID |
| `device_id` | `uuid` | YES | `—` | — | — | Domain attribute `device_id` on `public.fg_web_safety_rules` |
| `rule_type` | `text` | NO | `—` | CHECK | — | Domain attribute `rule_type` on `public.fg_web_safety_rules` |
| `target` | `text` | NO | `—` | CHECK | — | Domain attribute `target` on `public.fg_web_safety_rules` |
| `enabled` | `boolean` | NO | `true` | — | — | Domain attribute `enabled` on `public.fg_web_safety_rules` |
| `created_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |

#### `public.financial_documents`

- **Business Purpose:** Immutable SHA-256 hashed legal JSON snapshots of signed EMI agreements, KFS terms, payment receipts, and reversals.
- **Product Ownership:** EmiLock Retail & EMI | **Owner:** `postgres` | **Est. Live Rows:** `6` *(pg_stat_user_tables estimate)* | **Disk Size:** `90112` bytes
- **RLS Enabled:** `true` | **Client Grants:** authenticated:SELECT | **RLS Policies (1):** `read_documents` (SELECT)
- **Tenant Isolation Mechanism:** `shop` UUID membership via `public.members` + AAL2 guards (or platform_admin/service boundary)
- **Primary Key:** `financial_documents_pkey`: `PRIMARY KEY (id)`
- **Foreign Keys (1 outgoing / 0 incoming):** Outgoing: `financial_documents_shop_fkey`: `FOREIGN KEY (shop) REFERENCES shops(id)` (ON DELETE NO ACTION) | Incoming from: None
- **Unique Constraints:** `financial_documents_shop_kind_source_id_key`: `UNIQUE (shop, kind, source_id)`
- **Check Constraints:** `financial_documents_kind_check`: `CHECK ((kind = ANY (ARRAY['agreement'::text, 'receipt'::text, 'reversal'::text])))`
- **Indexes (2):** `financial_documents_pkey` (PK), `financial_documents_shop_kind_source_id_key` (UNIQUE)
- **Triggers (1):** `zz_immutable_financial_documents` -> `emilock_private.prevent_mutation()`
- **Direct App References:** Admin Web: `admin-web/src/shared/lib/hosted.ts:302`
- **Architectural Classification:** **KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | PK | — | Primary record UUID identifier |
| `shop` | `uuid` | NO | `—` | FK, UNIQUE | `shops(id)` | Tenant shop UUID boundary |
| `kind` | `text` | NO | `—` | CHECK, UNIQUE | — | Domain attribute `kind` on `public.financial_documents` |
| `source_id` | `uuid` | NO | `—` | UNIQUE | — | Domain attribute `source_id` on `public.financial_documents` |
| `payload` | `jsonb` | NO | `—` | — | — | Structured JSONB metadata / payload document |
| `issued_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `sha256_hex` | `text` | YES | `—` | — | — | Cryptographic SHA-256 hash/digest (no plaintext token stored) |

#### `public.guarantors`

- **Business Purpose:** Legacy standalone guarantor person registry (0 live rows; candidate for consolidation into customers + customer-sale relationships).
- **Product Ownership:** EmiLock Retail & EMI | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `32768` bytes
- **RLS Enabled:** `true` | **Client Grants:** Column-level SELECT only (8 granted columns for authenticated) | **RLS Policies (1):** `read_guarantors` (SELECT)
- **Tenant Isolation Mechanism:** `shop` UUID membership via `public.members` + AAL2 guards (or platform_admin/service boundary)
- **Primary Key:** `guarantors_pkey`: `PRIMARY KEY (id)`
- **Foreign Keys (1 outgoing / 3 incoming):** Outgoing: `guarantors_shop_fkey`: `FOREIGN KEY (shop) REFERENCES shops(id)` (ON DELETE NO ACTION) | Incoming from: `emilock_private.guarantor_access_invites`, `emilock_private.guarantor_accounts`, `public.agreement_guarantors`
- **Unique Constraints:** `guarantors_shop_id_key`: `UNIQUE (shop, id)`; `guarantors_shop_phone_key`: `UNIQUE (shop, phone)`
- **Check Constraints:** `guarantors_name_check`: `CHECK (((length(TRIM(BOTH FROM name)) >= 1) AND (length(TRIM(BOTH FROM name)) <= 120)))`; `guarantors_phone_check`: `CHECK ((phone ~ '^[0-9]{10}$'::text))`; `guarantors_relation_check`: `CHECK (((length(TRIM(BOTH FROM relation)) >= 1) AND (length(TRIM(BOTH FROM relation)) <= 60)))`
- **Indexes (3):** `guarantors_pkey` (PK), `guarantors_shop_id_key` (UNIQUE), `guarantors_shop_phone_key` (UNIQUE)
- **Triggers (1):** `log_change` -> `public.log_change()`
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **DEPRECATED / MERGE_CANDIDATE (0 live rows; legacy standalone guarantor)**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | PK, UNIQUE | — | Primary record UUID identifier |
| `shop` | `uuid` | NO | `—` | FK, UNIQUE | `shops(id)` | Tenant shop UUID boundary |
| `name` | `text` | NO | `—` | CHECK | — | Domain attribute `name` on `public.guarantors` |
| `phone` | `text` | NO | `—` | CHECK, UNIQUE | — | Sensitive / PII identifier (direct SELECT restricted by column grants or RPC masking) |
| `phone_tail` | `text` | YES | `"right"(phone, 4)` | GENERATED ALWAYS | — | Stored generated column (last 4 masked digits for privacy) |
| `relation` | `text` | NO | `'Friend / Family'::text` | CHECK | — | Domain attribute `relation` on `public.guarantors` |
| `consent_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `consent_note` | `text` | NO | `'GUARANTOR-v1: Explicit consent recorded to be linked as guarantor and view repayment status.'::text` | — | — | Domain attribute `consent_note` on `public.guarantors` |
| `created_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |

#### `public.installments`

- **Business Purpose:** Generated monthly EMI schedule rows per agreement (seq, due date, amount in paise).
- **Product Ownership:** EmiLock Retail & EMI | **Owner:** `postgres` | **Est. Live Rows:** `24` *(pg_stat_user_tables estimate)* | **Disk Size:** `57344` bytes
- **RLS Enabled:** `true` | **Client Grants:** authenticated:SELECT | **RLS Policies (1):** `visible` (SELECT)
- **Tenant Isolation Mechanism:** `shop` UUID membership via `public.members` + AAL2 guards (or platform_admin/service boundary)
- **Primary Key:** `installments_pkey`: `PRIMARY KEY (loan, seq)`
- **Foreign Keys (1 outgoing / 0 incoming):** Outgoing: `installments_shop_loan_fkey`: `FOREIGN KEY (shop, loan) REFERENCES agreements(shop, id)` (ON DELETE NO ACTION) | Incoming from: None
- **Unique Constraints:** None
- **Check Constraints:** `installments_amount_check`: `CHECK ((amount > 0))`
- **Indexes (3):** `by_due`, `installments_loan`, `installments_pkey` (PK)
- **Triggers (0):** None
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `shop` | `uuid` | NO | `—` | FK | `agreements(shop, id)` | Tenant shop UUID boundary |
| `loan` | `uuid` | NO | `—` | FK, PK | `agreements(shop, id)` | Parent EMI agreement UUID reference |
| `seq` | `integer` | NO | `—` | PK | — | Domain attribute `seq` on `public.installments` |
| `due` | `date` | NO | `—` | — | — | Domain attribute `due` on `public.installments` |
| `amount` | `bigint` | NO | `—` | CHECK | — | Monetary value stored in minor units (paise/INR per schema contract) |

#### `public.kyc_documents`

- **Business Purpose:** Customer private KYC file metadata linked to private kyc-private storage objects with pending/verified/rejected review state.
- **Product Ownership:** EmiLock Retail & EMI | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `32768` bytes
- **RLS Enabled:** `true` | **Client Grants:** authenticated:SELECT | **RLS Policies (1):** `owner_read_kyc_docs` (SELECT)
- **Tenant Isolation Mechanism:** `shop` UUID membership via `public.members` + AAL2 guards (or platform_admin/service boundary)
- **Primary Key:** `kyc_documents_pkey`: `PRIMARY KEY (id)`
- **Foreign Keys (1 outgoing / 0 incoming):** Outgoing: `kyc_documents_shop_customer_fkey`: `FOREIGN KEY (shop, customer) REFERENCES customers(shop, id)` (ON DELETE NO ACTION) | Incoming from: None
- **Unique Constraints:** `kyc_documents_object_path_key`: `UNIQUE (object_path)`
- **Check Constraints:** `kyc_documents_doc_type_check`: `CHECK ((doc_type = ANY (ARRAY['id_proof'::text, 'address_proof'::text, 'customer_photo'::text, 'signed_consent'::text, 'other'::text])))`; `kyc_documents_mime_type_check`: `CHECK ((mime_type = ANY (ARRAY['application/pdf'::text, 'image/jpeg'::text, 'image/png'::text])))`; `kyc_documents_review_note_check`: `CHECK (((review_note IS NULL) OR (length(review_note) <= 500)))`; `kyc_documents_sha256_hex_check`: `CHECK (((sha256_hex IS NULL) OR (sha256_hex ~ '^[a-f0-9]{64}$'::text)))`; `kyc_documents_size_bytes_check`: `CHECK (((size_bytes >= 1) AND (size_bytes <= 5242880)))`; `kyc_documents_status_check`: `CHECK ((status = ANY (ARRAY['pending'::text, 'verified'::text, 'rejected'::text])))`
- **Indexes (3):** `kyc_docs_by_customer`, `kyc_documents_object_path_key` (UNIQUE), `kyc_documents_pkey` (PK)
- **Triggers (0):** None
- **Direct App References:** Admin Web: `admin-web/src/shared/lib/hosted.ts:325`
- **Architectural Classification:** **KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | PK | — | Primary record UUID identifier |
| `shop` | `uuid` | NO | `—` | FK | `customers(shop, id)` | Tenant shop UUID boundary |
| `customer` | `uuid` | NO | `—` | FK | `customers(shop, id)` | Domain attribute `customer` on `public.kyc_documents` |
| `object_path` | `text` | NO | `—` | UNIQUE | — | Domain attribute `object_path` on `public.kyc_documents` |
| `doc_type` | `text` | NO | `—` | CHECK | — | Domain attribute `doc_type` on `public.kyc_documents` |
| `mime_type` | `text` | NO | `—` | CHECK | — | Domain attribute `mime_type` on `public.kyc_documents` |
| `size_bytes` | `bigint` | NO | `—` | CHECK | — | Domain attribute `size_bytes` on `public.kyc_documents` |
| `sha256_hex` | `text` | YES | `—` | CHECK | — | Cryptographic SHA-256 hash/digest (no plaintext token stored) |
| `status` | `text` | NO | `'pending'::text` | CHECK | — | Lifecycle state / role discriminator |
| `uploaded_by` | `uuid` | YES | `auth.uid()` | — | — | Authenticated auth.users UUID of actor/creator |
| `uploaded_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `reviewed_by` | `uuid` | YES | `—` | — | — | Domain attribute `reviewed_by` on `public.kyc_documents` |
| `reviewed_at` | `timestamp with time zone` | YES | `—` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `review_note` | `text` | YES | `—` | CHECK | — | Domain attribute `review_note` on `public.kyc_documents` |

#### `public.members`

- **Business Purpose:** Authoritative tenant staff membership table mapping auth.users UUIDs to shop UUIDs with roles owner, cashier, or clerk.
- **Product Ownership:** Shared (EmiLock / Safety Guard) | **Owner:** `postgres` | **Est. Live Rows:** `2` *(pg_stat_user_tables estimate)* | **Disk Size:** `49152` bytes
- **RLS Enabled:** `true` | **Client Grants:** authenticated:SELECT | **RLS Policies (1):** `self` (SELECT)
- **Tenant Isolation Mechanism:** `shop` UUID membership via `public.members` + AAL2 guards (or platform_admin/service boundary)
- **Primary Key:** `members_pkey`: `PRIMARY KEY (shop, actor)`
- **Foreign Keys (2 outgoing / 0 incoming):** Outgoing: `members_actor_fkey`: `FOREIGN KEY (actor) REFERENCES auth.users(id) ON DELETE CASCADE` (ON DELETE CASCADE); `members_shop_fkey`: `FOREIGN KEY (shop) REFERENCES shops(id)` (ON DELETE NO ACTION) | Incoming from: None
- **Unique Constraints:** None
- **Check Constraints:** `members_role_check`: `CHECK ((role = ANY (ARRAY['owner'::text, 'cashier'::text, 'clerk'::text])))`
- **Indexes (2):** `members_by_actor`, `members_pkey` (PK)
- **Triggers (3):** `guard_member_scope` -> `emilock_private.guard_staff_scope()`, `log_change` -> `public.log_change()`, `notify_workspace` -> `emilock_private.signal_workspace()`
- **Direct App References:** Admin Web: `admin-web/src/shared/lib/hosted.ts:57`; Android Customer/Safety/Family App: `android-app/src/main/java/in/emiguard/portal/PortalRepository.kt:316`; Android Admin App: `android-admin/src/main/java/in/emiguard/admin/AdminApi.kt:77`
- **Architectural Classification:** **KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `shop` | `uuid` | NO | `—` | FK, PK | `shops(id)` | Tenant shop UUID boundary |
| `actor` | `uuid` | NO | `—` | FK, PK | `auth.users(id)` | Authenticated auth.users UUID of actor/creator |
| `role` | `text` | NO | `—` | CHECK | — | Lifecycle state / role discriminator |

#### `public.shops`

- **Business Purpose:** Tenant root entity storing retail shop or corporate organization name, allowed branches, GRO compliance details, UPI VPA, APK provisioning metadata, inventory toggle, and product management_mode.
- **Product Ownership:** Shared (EmiLock / Safety Guard) | **Owner:** `postgres` | **Est. Live Rows:** `2` *(pg_stat_user_tables estimate)* | **Disk Size:** `32768` bytes
- **RLS Enabled:** `true` | **Client Grants:** authenticated:SELECT | **RLS Policies (1):** `visible` (SELECT)
- **Tenant Isolation Mechanism:** `shop` UUID membership via `public.members` + AAL2 guards (or platform_admin/service boundary)
- **Primary Key:** `shops_pkey`: `PRIMARY KEY (id)`
- **Foreign Keys (0 outgoing / 23 incoming):** Outgoing: None | Incoming from: `corporate_private.companies`, `emilock_private.branch_staff`, `emilock_private.cash_closes`, `emilock_private.integration_targets`, `emilock_private.pending_owners`, `emilock_private.tills`, `public.access_signals`, `public.audit_events`, `public.compliance_audit_logs`, `public.corporate_company_settings`, `public.corporate_consent_versions`, `public.corporate_device_policies`, `public.corporate_employees`, `public.corporate_managed_apps`, `public.corporate_policy_versions`, `public.customers`, `public.device_compatibility_registry`, `public.device_locations`, `public.devices`, `public.financial_documents`, `public.guarantors`, `public.members`, `public.workspace_signals`
- **Unique Constraints:** None
- **Check Constraints:** `shops_api_base_url_chk`: `CHECK (((api_base_url = ''::text) OR (api_base_url ~ '^https://[A-Za-z0-9.-]+(:[0-9]+)?/?$'::text)))`; `shops_apk_download_url_chk`: `CHECK (((apk_download_url = ''::text) OR (apk_download_url ~ '^https://[A-Za-z0-9.-]+(:[0-9]+)?/.+'::text)))`; `shops_apk_sha256_chk`: `CHECK (((apk_sha256 = ''::text) OR (apk_sha256 ~ '^[A-Za-z0-9_-]{43}$'::text)))`; `shops_branches_check`: `CHECK ((((cardinality(branches) >= 1) AND (cardinality(branches) <= 100)) AND (array_position(branches, NULL::text) IS NULL)))`; `shops_late_fee_bps_check`: `CHECK (((late_fee_bps >= 0) AND (late_fee_bps <= 500)))`; `shops_management_mode_check`: `CHECK ((management_mode = ANY (ARRAY['emi_financing'::text, 'corporate_mdm'::text])))`; `shops_shop_maps_url_chk`: `CHECK (((shop_maps_url = ''::text) OR (shop_maps_url ~ '^https://[A-Za-z0-9.-]+(/.*)?$'::text)))`
- **Indexes (1):** `shops_pkey` (PK)
- **Triggers (1):** `zz_guard_shop_management_mode` -> `emilock_private.guard_shop_management_mode()`
- **Direct App References:** Admin Web: `admin-web/src/modules/corporate/pages/corporate-onboarding-wizard.tsx:70`; Admin Web: `admin-web/src/shared/lib/hosted.ts:346`; Admin Web: `admin-web/src/shared/lib/hosted.ts:366`; Admin Web: `admin-web/src/shared/lib/hosted.ts:387`
- **Architectural Classification:** **KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | PK | — | Primary record UUID identifier |
| `name` | `text` | NO | `—` | — | — | Domain attribute `name` on `public.shops` |
| `branches` | `text[]` | NO | `ARRAY['Main'::text]` | CHECK | — | PostgreSQL array column |
| `gro_name` | `text` | NO | `''::text` | — | — | Domain attribute `gro_name` on `public.shops` |
| `gro_email` | `text` | NO | `''::text` | — | — | Domain attribute `gro_email` on `public.shops` |
| `gro_phone` | `text` | NO | `''::text` | — | — | Domain attribute `gro_phone` on `public.shops` |
| `upi_vpa` | `text` | NO | `''::text` | — | — | Domain attribute `upi_vpa` on `public.shops` |
| `late_fee_bps` | `integer` | NO | `0` | CHECK | — | Domain attribute `late_fee_bps` on `public.shops` |
| `apk_download_url` | `text` | NO | `''::text` | CHECK | — | Domain attribute `apk_download_url` on `public.shops` |
| `apk_sha256` | `text` | NO | `''::text` | CHECK | — | Cryptographic SHA-256 hash/digest (no plaintext token stored) |
| `api_base_url` | `text` | NO | `''::text` | CHECK | — | Domain attribute `api_base_url` on `public.shops` |
| `shop_address` | `text` | NO | `''::text` | — | — | Domain attribute `shop_address` on `public.shops` |
| `shop_phone` | `text` | NO | `''::text` | — | — | Domain attribute `shop_phone` on `public.shops` |
| `shop_maps_url` | `text` | NO | `''::text` | CHECK | — | Domain attribute `shop_maps_url` on `public.shops` |
| `manual_control_mode` | `boolean` | NO | `true` | — | — | Domain attribute `manual_control_mode` on `public.shops` |
| `inventory_integration_enabled` | `boolean` | NO | `true` | — | — | Domain attribute `inventory_integration_enabled` on `public.shops` |
| `management_mode` | `text` | NO | `'emi_financing'::text` | CHECK | — | Domain attribute `management_mode` on `public.shops` |

#### `public.workspace_signals`

- **Business Purpose:** Per-shop topic revision counters used by Supabase Realtime to invalidate Admin Web caches.
- **Product Ownership:** EmiLock Retail & EMI | **Owner:** `postgres` | **Est. Live Rows:** `5` *(pg_stat_user_tables estimate)* | **Disk Size:** `65536` bytes
- **RLS Enabled:** `true` | **Client Grants:** authenticated:SELECT | **RLS Policies (1):** `permitted_signal` (SELECT)
- **Tenant Isolation Mechanism:** `shop` UUID membership via `public.members` + AAL2 guards (or platform_admin/service boundary)
- **Primary Key:** `workspace_signals_pkey`: `PRIMARY KEY (shop, topic)`
- **Foreign Keys (1 outgoing / 0 incoming):** Outgoing: `workspace_signals_shop_fkey`: `FOREIGN KEY (shop) REFERENCES shops(id) ON DELETE CASCADE` (ON DELETE CASCADE) | Incoming from: None
- **Unique Constraints:** None
- **Check Constraints:** `workspace_signals_topic_check`: `CHECK ((topic = ANY (ARRAY['portfolio'::text, 'inventory'::text, 'devices'::text, 'cash'::text, 'staff'::text])))`
- **Indexes (1):** `workspace_signals_pkey` (PK)
- **Triggers (0):** None
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `shop` | `uuid` | NO | `—` | FK, PK | `shops(id)` | Tenant shop UUID boundary |
| `topic` | `text` | NO | `—` | CHECK, PK | — | Domain attribute `topic` on `public.workspace_signals` |
| `revision` | `uuid` | NO | `gen_random_uuid()` | — | — | Domain attribute `revision` on `public.workspace_signals` |

### 3.2 Schema: emilock_private (22 Tables)

Contains **22** application tables.

#### `emilock_private.borrower_links`

- **Business Purpose:** Hashed short-lived web access codes for borrower payment status links.
- **Product Ownership:** EmiLock Retail & EMI | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `24576` bytes
- **RLS Enabled:** `true` | **Client Grants:** Zero client table grants (private/RPC-only) | **RLS Policies (0):** None — deny-by-default private schema
- **Tenant Isolation Mechanism:** `shop` UUID membership via `public.members` + AAL2 guards (or platform_admin/service boundary)
- **Primary Key:** `borrower_links_pkey`: `PRIMARY KEY (loan)`
- **Foreign Keys (1 outgoing / 0 incoming):** Outgoing: `borrower_links_loan_fkey`: `FOREIGN KEY (loan) REFERENCES agreements(id)` (ON DELETE NO ACTION) | Incoming from: None
- **Unique Constraints:** `borrower_links_digest_key`: `UNIQUE (digest)`
- **Check Constraints:** None
- **Indexes (2):** `borrower_links_digest_key` (UNIQUE), `borrower_links_pkey` (PK)
- **Triggers (0):** None
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **INTERNAL_INFRASTRUCTURE / KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `loan` | `uuid` | NO | `—` | FK, PK | `agreements(id)` | Parent EMI agreement UUID reference |
| `digest` | `text` | NO | `—` | UNIQUE | — | Cryptographic SHA-256 hash/digest (no plaintext token stored) |
| `expires_at` | `timestamp with time zone` | NO | `—` | — | — | Timestamp with time zone (lifecycle / audit timing) |

#### `emilock_private.branch_staff`

- **Business Purpose:** Restrictive branch assignment mapping for non-owner shop staff.
- **Product Ownership:** EmiLock Retail & EMI | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `24576` bytes
- **RLS Enabled:** `true` | **Client Grants:** Zero client table grants (private/RPC-only) | **RLS Policies (0):** None — deny-by-default private schema
- **Tenant Isolation Mechanism:** `shop` UUID membership via `public.members` + AAL2 guards (or platform_admin/service boundary)
- **Primary Key:** `branch_staff_pkey`: `PRIMARY KEY (shop, actor)`
- **Foreign Keys (2 outgoing / 0 incoming):** Outgoing: `branch_staff_actor_fkey`: `FOREIGN KEY (actor) REFERENCES auth.users(id) ON DELETE CASCADE` (ON DELETE CASCADE); `branch_staff_shop_fkey`: `FOREIGN KEY (shop) REFERENCES shops(id)` (ON DELETE NO ACTION) | Incoming from: None
- **Unique Constraints:** None
- **Check Constraints:** None
- **Indexes (2):** `branch_staff_pkey` (PK), `scoped_actor`
- **Triggers (1):** `guard_branch_scope` -> `emilock_private.guard_staff_scope()`
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **INTERNAL_INFRASTRUCTURE / KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `shop` | `uuid` | NO | `—` | FK, PK | `shops(id)` | Tenant shop UUID boundary |
| `actor` | `uuid` | NO | `—` | FK, PK | `auth.users(id)` | Authenticated auth.users UUID of actor/creator |
| `branch` | `text` | NO | `—` | — | — | Domain attribute `branch` on `emilock_private.branch_staff` |
| `job` | `text` | NO | `—` | — | — | Domain attribute `job` on `emilock_private.branch_staff` |
| `permissions` | `text[]` | NO | `—` | — | — | PostgreSQL array column |
| `suspended` | `boolean` | NO | `false` | — | — | Domain attribute `suspended` on `emilock_private.branch_staff` |

#### `emilock_private.cash_closes`

- **Business Purpose:** Daily end-of-day cash close revisions and counted-vs-expected variance records.
- **Product Ownership:** EmiLock Retail & EMI | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `24576` bytes
- **RLS Enabled:** `true` | **Client Grants:** Zero client table grants (private/RPC-only) | **RLS Policies (0):** None — deny-by-default private schema
- **Tenant Isolation Mechanism:** `shop` UUID membership via `public.members` + AAL2 guards (or platform_admin/service boundary)
- **Primary Key:** `cash_closes_pkey`: `PRIMARY KEY (id)`
- **Foreign Keys (1 outgoing / 0 incoming):** Outgoing: `cash_closes_shop_fkey`: `FOREIGN KEY (shop) REFERENCES shops(id)` (ON DELETE NO ACTION) | Incoming from: None
- **Unique Constraints:** `cash_closes_shop_business_day_revision_key`: `UNIQUE (shop, business_day, revision)`
- **Check Constraints:** `cash_closes_check`: `CHECK ((approved_by <> submitted_by))`; `cash_closes_counted_check`: `CHECK (((counted >= 0) AND (counted <= '9007199254740991'::bigint)))`; `cash_closes_note_check`: `CHECK ((length(note) <= 500))`
- **Indexes (2):** `cash_closes_pkey` (PK), `cash_closes_shop_business_day_revision_key` (UNIQUE)
- **Triggers (1):** `notify_workspace` -> `emilock_private.signal_workspace()`
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **INTERNAL_INFRASTRUCTURE / KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | PK | — | Primary record UUID identifier |
| `shop` | `uuid` | NO | `—` | FK, UNIQUE | `shops(id)` | Tenant shop UUID boundary |
| `business_day` | `date` | NO | `—` | UNIQUE | — | Domain attribute `business_day` on `emilock_private.cash_closes` |
| `revision` | `integer` | NO | `—` | UNIQUE | — | Domain attribute `revision` on `emilock_private.cash_closes` |
| `receipts` | `bigint` | NO | `—` | — | — | Domain attribute `receipts` on `emilock_private.cash_closes` |
| `expected` | `bigint` | NO | `—` | — | — | Domain attribute `expected` on `emilock_private.cash_closes` |
| `counted` | `bigint` | NO | `—` | CHECK | — | Domain attribute `counted` on `emilock_private.cash_closes` |
| `note` | `text` | NO | `—` | CHECK | — | Domain attribute `note` on `emilock_private.cash_closes` |
| `submitted_by` | `uuid` | NO | `—` | CHECK | — | Domain attribute `submitted_by` on `emilock_private.cash_closes` |
| `submitted_at` | `timestamp with time zone` | NO | `clock_timestamp()` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `approved_by` | `uuid` | YES | `—` | CHECK | — | Domain attribute `approved_by` on `emilock_private.cash_closes` |
| `approved_at` | `timestamp with time zone` | YES | `—` | — | — | Timestamp with time zone (lifecycle / audit timing) |

#### `emilock_private.customer_access_invites`

- **Business Purpose:** 24-hour email invitations allowing borrowers to bind their portal login.
- **Product Ownership:** EmiLock Retail & EMI | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `24576` bytes
- **RLS Enabled:** `true` | **Client Grants:** Zero client table grants (private/RPC-only) | **RLS Policies (0):** None — deny-by-default private schema
- **Tenant Isolation Mechanism:** `shop` UUID membership via `public.members` + AAL2 guards (or platform_admin/service boundary)
- **Primary Key:** `customer_access_invites_pkey`: `PRIMARY KEY (shop, customer)`
- **Foreign Keys (1 outgoing / 0 incoming):** Outgoing: `customer_access_invites_shop_customer_fkey`: `FOREIGN KEY (shop, customer) REFERENCES customers(shop, id)` (ON DELETE NO ACTION) | Incoming from: None
- **Unique Constraints:** `customer_access_invites_shop_email_key`: `UNIQUE (shop, email)`
- **Check Constraints:** None
- **Indexes (2):** `customer_access_invites_pkey` (PK), `customer_access_invites_shop_email_key` (UNIQUE)
- **Triggers (0):** None
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **INTERNAL_INFRASTRUCTURE / KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `shop` | `uuid` | NO | `—` | FK, PK, UNIQUE | `customers(shop, id)` | Tenant shop UUID boundary |
| `customer` | `uuid` | NO | `—` | FK, PK | `customers(shop, id)` | Domain attribute `customer` on `emilock_private.customer_access_invites` |
| `email` | `text` | NO | `—` | UNIQUE | — | Domain attribute `email` on `emilock_private.customer_access_invites` |
| `expires_at` | `timestamp with time zone` | NO | `(now() + '1 day'::interval)` | — | — | Timestamp with time zone (lifecycle / audit timing) |

#### `emilock_private.customer_accounts`

- **Business Purpose:** Maps customers rows to authenticated Supabase auth.users UUIDs.
- **Product Ownership:** EmiLock Retail & EMI | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `24576` bytes
- **RLS Enabled:** `true` | **Client Grants:** Zero client table grants (private/RPC-only) | **RLS Policies (0):** None — deny-by-default private schema
- **Tenant Isolation Mechanism:** `shop` UUID membership via `public.members` + AAL2 guards (or platform_admin/service boundary)
- **Primary Key:** `customer_accounts_pkey`: `PRIMARY KEY (shop, customer)`
- **Foreign Keys (2 outgoing / 0 incoming):** Outgoing: `customer_accounts_account_fkey`: `FOREIGN KEY (account) REFERENCES auth.users(id) ON DELETE CASCADE` (ON DELETE CASCADE); `customer_accounts_shop_customer_fkey`: `FOREIGN KEY (shop, customer) REFERENCES customers(shop, id)` (ON DELETE NO ACTION) | Incoming from: None
- **Unique Constraints:** `customer_accounts_shop_account_key`: `UNIQUE (shop, account)`
- **Check Constraints:** None
- **Indexes (3):** `customer_accounts_account_idx`, `customer_accounts_pkey` (PK), `customer_accounts_shop_account_key` (UNIQUE)
- **Triggers (1):** `guard_active_link` -> `emilock_private.guard_active_record()`
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **INTERNAL_INFRASTRUCTURE / KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `shop` | `uuid` | NO | `—` | FK, PK, UNIQUE | `customers(shop, id)` | Tenant shop UUID boundary |
| `customer` | `uuid` | NO | `—` | FK, PK | `customers(shop, id)` | Domain attribute `customer` on `emilock_private.customer_accounts` |
| `account` | `uuid` | NO | `—` | FK, UNIQUE | `auth.users(id)` | Domain attribute `account` on `emilock_private.customer_accounts` |
| `linked_by` | `uuid` | NO | `—` | — | — | Domain attribute `linked_by` on `emilock_private.customer_accounts` |
| `linked_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |

#### `emilock_private.device_enrollment_tokens`

- **Business Purpose:** SHA-256 hashed 7-day pairing tokens and 90-day bearer credentials authenticating Android device sync RPCs.
- **Product Ownership:** EmiLock Retail & EMI | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `131072` bytes
- **RLS Enabled:** `true` | **Client Grants:** Zero client table grants (private/RPC-only) | **RLS Policies (0):** None — deny-by-default private schema
- **Tenant Isolation Mechanism:** `shop` UUID membership via `public.members` + AAL2 guards (or platform_admin/service boundary)
- **Primary Key:** `device_enrollment_tokens_pkey`: `PRIMARY KEY (id)`
- **Foreign Keys (2 outgoing / 0 incoming):** Outgoing: `device_enrollment_tokens_shop_device_fkey`: `FOREIGN KEY (shop, device) REFERENCES devices(shop, id)` (ON DELETE NO ACTION); `device_enrollment_tokens_shop_loan_fkey`: `FOREIGN KEY (shop, loan) REFERENCES agreements(shop, id)` (ON DELETE NO ACTION) | Incoming from: None
- **Unique Constraints:** `device_enrollment_tokens_device_key`: `UNIQUE (device)`; `device_enrollment_tokens_loan_key`: `UNIQUE (loan)`; `device_enrollment_tokens_pairing_token_sha256_key`: `UNIQUE (pairing_token_sha256)`; `device_enrollment_tokens_token_sha256_key`: `UNIQUE (token_sha256)`
- **Check Constraints:** `device_enrollment_tokens_credential_kind_check`: `CHECK ((credential_kind = ANY (ARRAY['pairing_qr'::text, 'enrolled_device'::text])))`; `device_enrollment_tokens_pairing_token_sha256_check`: `CHECK (((pairing_token_sha256 IS NULL) OR (pairing_token_sha256 ~ '^[a-f0-9]{64}$'::text)))`; `device_enrollment_tokens_token_sha256_check`: `CHECK ((token_sha256 ~ '^[a-f0-9]{64}$'::text))`
- **Indexes (7):** `device_enrollment_tokens_device_key` (UNIQUE), `device_enrollment_tokens_loan_key` (UNIQUE), `device_enrollment_tokens_pairing_token_sha256_key` (UNIQUE), `device_enrollment_tokens_pkey` (PK), `device_enrollment_tokens_shop_device_idx`, `device_enrollment_tokens_shop_loan_idx`, `device_enrollment_tokens_token_sha256_key` (UNIQUE)
- **Triggers (3):** `reject_released_enrollment` -> `emilock_private.reject_released_enrollment()`, `retire_push_token` -> `emilock_private.push_event()`, `retired_device_token` -> `emilock_private.prevent_retired_assignment()`
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **INTERNAL_INFRASTRUCTURE / KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | PK | — | Primary record UUID identifier |
| `shop` | `uuid` | NO | `—` | FK | `devices(shop, id)`; `agreements(shop, id)` | Tenant shop UUID boundary |
| `loan` | `uuid` | NO | `—` | FK, UNIQUE | `agreements(shop, id)` | Parent EMI agreement UUID reference |
| `device` | `uuid` | NO | `—` | FK, UNIQUE | `devices(shop, id)` | Domain attribute `device` on `emilock_private.device_enrollment_tokens` |
| `token_sha256` | `text` | NO | `—` | CHECK, UNIQUE | — | Cryptographic SHA-256 hash/digest (no plaintext token stored) |
| `expires_at` | `timestamp with time zone` | NO | `(now() + '7 days'::interval)` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `created_by` | `uuid` | YES | `auth.uid()` | — | — | Authenticated auth.users UUID of actor/creator |
| `created_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `credential_kind` | `text` | NO | `'pairing_qr'::text` | CHECK | — | Domain attribute `credential_kind` on `emilock_private.device_enrollment_tokens` |
| `paired_at` | `timestamp with time zone` | YES | `—` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `revoked_at` | `timestamp with time zone` | YES | `—` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `last_rotated_at` | `timestamp with time zone` | YES | `—` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `pairing_token_sha256` | `text` | YES | `—` | CHECK, UNIQUE | — | Cryptographic SHA-256 hash/digest (no plaintext token stored) |
| `pairing_expires_at` | `timestamp with time zone` | YES | `—` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `pairing_consumed_at` | `timestamp with time zone` | YES | `—` | — | — | Timestamp with time zone (lifecycle / audit timing) |

#### `emilock_private.device_enrollments`

- **Business Purpose:** Pre-sale Android enrollment consent capture records with metadata JSONB.
- **Product Ownership:** EmiLock Retail & EMI | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `40960` bytes
- **RLS Enabled:** `true` | **Client Grants:** Zero client table grants (private/RPC-only) | **RLS Policies (0):** None — deny-by-default private schema
- **Tenant Isolation Mechanism:** `shop` UUID membership via `public.members` + AAL2 guards (or platform_admin/service boundary)
- **Primary Key:** `device_enrollments_pkey`: `PRIMARY KEY (id)`
- **Foreign Keys (2 outgoing / 0 incoming):** Outgoing: `device_enrollments_shop_customer_fkey`: `FOREIGN KEY (shop, customer) REFERENCES customers(shop, id)` (ON DELETE NO ACTION); `device_enrollments_shop_device_fkey`: `FOREIGN KEY (shop, device) REFERENCES devices(shop, id)` (ON DELETE NO ACTION) | Incoming from: None
- **Unique Constraints:** `device_enrollments_device_key`: `UNIQUE (device)`
- **Check Constraints:** None
- **Indexes (4):** `device_enrollments_device_key` (UNIQUE), `device_enrollments_pkey` (PK), `device_enrollments_shop_customer_idx`, `device_enrollments_shop_device_idx`
- **Triggers (0):** None
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **INTERNAL_INFRASTRUCTURE / KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `id` | `uuid` | NO | `—` | PK | — | Primary record UUID identifier |
| `shop` | `uuid` | NO | `—` | FK | `customers(shop, id)`; `devices(shop, id)` | Tenant shop UUID boundary |
| `customer` | `uuid` | NO | `—` | FK | `customers(shop, id)` | Domain attribute `customer` on `emilock_private.device_enrollments` |
| `device` | `uuid` | NO | `—` | FK, UNIQUE | `devices(shop, id)` | Domain attribute `device` on `emilock_private.device_enrollments` |
| `actor` | `uuid` | NO | `—` | — | — | Authenticated auth.users UUID of actor/creator |
| `consented_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `consent_text` | `text` | NO | `—` | — | — | Domain attribute `consent_text` on `emilock_private.device_enrollments` |
| `metadata` | `jsonb` | NO | `—` | — | — | Structured JSONB metadata / payload document |

#### `emilock_private.enrollment_qr_sessions`

- **Business Purpose:** Single-use/time-bound QR session records for device registration, customer link, managed test, and DLC flows.
- **Product Ownership:** EmiLock Retail & EMI | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `98304` bytes
- **RLS Enabled:** `true` | **Client Grants:** Zero client table grants (private/RPC-only) | **RLS Policies (0):** None — deny-by-default private schema
- **Tenant Isolation Mechanism:** `shop` UUID membership via `public.members` + AAL2 guards (or platform_admin/service boundary)
- **Primary Key:** `enrollment_qr_sessions_pkey`: `PRIMARY KEY (id)`
- **Foreign Keys (3 outgoing / 0 incoming):** Outgoing: `enrollment_qr_sessions_shop_customer_fkey`: `FOREIGN KEY (shop, customer) REFERENCES customers(shop, id)` (ON DELETE NO ACTION); `enrollment_qr_sessions_shop_device_fkey`: `FOREIGN KEY (shop, device) REFERENCES devices(shop, id)` (ON DELETE NO ACTION); `enrollment_qr_sessions_shop_loan_fkey`: `FOREIGN KEY (shop, loan) REFERENCES agreements(shop, id)` (ON DELETE NO ACTION) | Incoming from: None
- **Unique Constraints:** `enrollment_qr_sessions_code_sha256_key`: `UNIQUE (code_sha256)`
- **Check Constraints:** `enrollment_qr_sessions_code_sha256_check`: `CHECK ((code_sha256 ~ '^[a-f0-9]{64}$'::text))`; `enrollment_qr_sessions_qr_kind_check`: `CHECK ((qr_kind = ANY (ARRAY['device_registration'::text, 'customer_link'::text, 'managed_test_enrollment'::text, 'official_dlc_partner'::text])))`; `enrollment_qr_sessions_status_check`: `CHECK ((status = ANY (ARRAY['issued'::text, 'consumed'::text, 'expired'::text, 'revoked'::text])))`
- **Indexes (5):** `enrollment_qr_sessions_code_sha256_key` (UNIQUE), `enrollment_qr_sessions_lookup_idx`, `enrollment_qr_sessions_pkey` (PK), `enrollment_qr_sessions_shop_customer_idx`, `enrollment_qr_sessions_shop_device_idx`
- **Triggers (0):** None
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **INTERNAL_INFRASTRUCTURE / KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | PK | — | Primary record UUID identifier |
| `shop` | `uuid` | NO | `—` | FK | `customers(shop, id)`; `devices(shop, id)`; `agreements(shop, id)` | Tenant shop UUID boundary |
| `loan` | `uuid` | NO | `—` | FK | `agreements(shop, id)` | Parent EMI agreement UUID reference |
| `device` | `uuid` | NO | `—` | FK | `devices(shop, id)` | Domain attribute `device` on `emilock_private.enrollment_qr_sessions` |
| `customer` | `uuid` | NO | `—` | FK | `customers(shop, id)` | Domain attribute `customer` on `emilock_private.enrollment_qr_sessions` |
| `qr_kind` | `text` | NO | `—` | CHECK | — | Domain attribute `qr_kind` on `emilock_private.enrollment_qr_sessions` |
| `code_sha256` | `text` | NO | `—` | CHECK, UNIQUE | — | Cryptographic SHA-256 hash/digest (no plaintext token stored) |
| `status` | `text` | NO | `'issued'::text` | CHECK | — | Lifecycle state / role discriminator |
| `expires_at` | `timestamp with time zone` | NO | `—` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `consumed_at` | `timestamp with time zone` | YES | `—` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `revoked_at` | `timestamp with time zone` | YES | `—` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `created_by` | `uuid` | YES | `auth.uid()` | — | — | Authenticated auth.users UUID of actor/creator |
| `created_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |

#### `emilock_private.guarantor_access_invites`

- **Business Purpose:** Legacy guarantor email portal invitations (0 live rows).
- **Product Ownership:** EmiLock Retail & EMI | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `24576` bytes
- **RLS Enabled:** `true` | **Client Grants:** Zero client table grants (private/RPC-only) | **RLS Policies (0):** None — deny-by-default private schema
- **Tenant Isolation Mechanism:** `shop` UUID membership via `public.members` + AAL2 guards (or platform_admin/service boundary)
- **Primary Key:** `guarantor_access_invites_pkey`: `PRIMARY KEY (shop, guarantor)`
- **Foreign Keys (1 outgoing / 0 incoming):** Outgoing: `guarantor_access_invites_shop_guarantor_fkey`: `FOREIGN KEY (shop, guarantor) REFERENCES guarantors(shop, id)` (ON DELETE NO ACTION) | Incoming from: None
- **Unique Constraints:** `guarantor_access_invites_shop_email_key`: `UNIQUE (shop, email)`
- **Check Constraints:** None
- **Indexes (2):** `guarantor_access_invites_pkey` (PK), `guarantor_access_invites_shop_email_key` (UNIQUE)
- **Triggers (0):** None
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **DEPRECATED (0 live rows; legacy guarantor portal auth)**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `shop` | `uuid` | NO | `—` | FK, PK, UNIQUE | `guarantors(shop, id)` | Tenant shop UUID boundary |
| `guarantor` | `uuid` | NO | `—` | FK, PK | `guarantors(shop, id)` | Domain attribute `guarantor` on `emilock_private.guarantor_access_invites` |
| `email` | `text` | NO | `—` | UNIQUE | — | Domain attribute `email` on `emilock_private.guarantor_access_invites` |
| `expires_at` | `timestamp with time zone` | NO | `(now() + '1 day'::interval)` | — | — | Timestamp with time zone (lifecycle / audit timing) |

#### `emilock_private.guarantor_accounts`

- **Business Purpose:** Legacy guarantor user account bindings (0 live rows).
- **Product Ownership:** EmiLock Retail & EMI | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `24576` bytes
- **RLS Enabled:** `true` | **Client Grants:** Zero client table grants (private/RPC-only) | **RLS Policies (0):** None — deny-by-default private schema
- **Tenant Isolation Mechanism:** `shop` UUID membership via `public.members` + AAL2 guards (or platform_admin/service boundary)
- **Primary Key:** `guarantor_accounts_pkey`: `PRIMARY KEY (shop, guarantor)`
- **Foreign Keys (2 outgoing / 0 incoming):** Outgoing: `guarantor_accounts_account_fkey`: `FOREIGN KEY (account) REFERENCES auth.users(id) ON DELETE CASCADE` (ON DELETE CASCADE); `guarantor_accounts_shop_guarantor_fkey`: `FOREIGN KEY (shop, guarantor) REFERENCES guarantors(shop, id)` (ON DELETE NO ACTION) | Incoming from: None
- **Unique Constraints:** `guarantor_accounts_shop_account_key`: `UNIQUE (shop, account)`
- **Check Constraints:** None
- **Indexes (3):** `guarantor_accounts_account_idx`, `guarantor_accounts_pkey` (PK), `guarantor_accounts_shop_account_key` (UNIQUE)
- **Triggers (0):** None
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **DEPRECATED (0 live rows; legacy guarantor portal auth)**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `shop` | `uuid` | NO | `—` | FK, PK, UNIQUE | `guarantors(shop, id)` | Tenant shop UUID boundary |
| `guarantor` | `uuid` | NO | `—` | FK, PK | `guarantors(shop, id)` | Domain attribute `guarantor` on `emilock_private.guarantor_accounts` |
| `account` | `uuid` | NO | `—` | FK, UNIQUE | `auth.users(id)` | Domain attribute `account` on `emilock_private.guarantor_accounts` |
| `linked_by` | `uuid` | NO | `—` | — | — | Domain attribute `linked_by` on `emilock_private.guarantor_accounts` |
| `linked_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |

#### `emilock_private.integration_targets`

- **Business Purpose:** Per-shop Firebase project ID and Razorpay merchant ID configuration for Edge health checks.
- **Product Ownership:** EmiLock Retail & EMI | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `16384` bytes
- **RLS Enabled:** `true` | **Client Grants:** Zero client table grants (private/RPC-only) | **RLS Policies (0):** None — deny-by-default private schema
- **Tenant Isolation Mechanism:** `shop` UUID membership via `public.members` + AAL2 guards (or platform_admin/service boundary)
- **Primary Key:** `integration_targets_pkey`: `PRIMARY KEY (shop)`
- **Foreign Keys (1 outgoing / 0 incoming):** Outgoing: `integration_targets_shop_fkey`: `FOREIGN KEY (shop) REFERENCES shops(id)` (ON DELETE NO ACTION) | Incoming from: None
- **Unique Constraints:** None
- **Check Constraints:** `integration_targets_firebase_check`: `CHECK (((firebase = ''::text) OR (firebase ~ '^[a-z][a-z0-9-]{4,28}[a-z0-9]$'::text)))`; `integration_targets_merchant_check`: `CHECK (((merchant = ''::text) OR (merchant ~ '^acc_[A-Za-z0-9]{5,40}$'::text)))`
- **Indexes (1):** `integration_targets_pkey` (PK)
- **Triggers (0):** None
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **INTERNAL_INFRASTRUCTURE / KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `shop` | `uuid` | NO | `—` | FK, PK | `shops(id)` | Tenant shop UUID boundary |
| `firebase` | `text` | NO | `—` | CHECK | — | Domain attribute `firebase` on `emilock_private.integration_targets` |
| `merchant` | `text` | NO | `—` | CHECK | — | Domain attribute `merchant` on `emilock_private.integration_targets` |

#### `emilock_private.payment_links`

- **Business Purpose:** Razorpay sandbox payment link lifecycle and webhook reconciliation ledger.
- **Product Ownership:** EmiLock Retail & EMI | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `65536` bytes
- **RLS Enabled:** `true` | **Client Grants:** Zero client table grants (private/RPC-only) | **RLS Policies (0):** None — deny-by-default private schema
- **Tenant Isolation Mechanism:** `shop` UUID membership via `public.members` + AAL2 guards (or platform_admin/service boundary)
- **Primary Key:** `payment_links_pkey`: `PRIMARY KEY (id)`
- **Foreign Keys (2 outgoing / 0 incoming):** Outgoing: `payment_links_entry_id_fkey`: `FOREIGN KEY (entry_id) REFERENCES entries(id)` (ON DELETE NO ACTION); `payment_links_shop_loan_fkey`: `FOREIGN KEY (shop, loan) REFERENCES agreements(shop, id)` (ON DELETE NO ACTION) | Incoming from: None
- **Unique Constraints:** `payment_links_entry_id_key`: `UNIQUE (entry_id)`; `payment_links_event_id_key`: `UNIQUE (event_id)`; `payment_links_payment_id_key`: `UNIQUE (payment_id)`; `payment_links_provider_id_key`: `UNIQUE (provider_id)`
- **Check Constraints:** `payment_links_amount_check`: `CHECK ((amount > 0))`; `payment_links_status_check`: `CHECK ((status = ANY (ARRAY['creating'::text, 'issued'::text, 'paid'::text, 'review'::text, 'expired'::text, 'cancelled'::text, 'failed'::text])))`
- **Indexes (7):** `one_open_link` (UNIQUE), `payment_link_shop`, `payment_links_entry_id_key` (UNIQUE), `payment_links_event_id_key` (UNIQUE), `payment_links_payment_id_key` (UNIQUE), `payment_links_pkey` (PK), `payment_links_provider_id_key` (UNIQUE)
- **Triggers (1):** `link_change` -> `emilock_private.signal_workspace()`
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **INTERNAL_INFRASTRUCTURE / KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `id` | `uuid` | NO | `—` | PK | — | Primary record UUID identifier |
| `shop` | `uuid` | NO | `—` | FK | `agreements(shop, id)` | Tenant shop UUID boundary |
| `loan` | `uuid` | NO | `—` | FK | `agreements(shop, id)` | Parent EMI agreement UUID reference |
| `amount` | `bigint` | NO | `—` | CHECK | — | Monetary value stored in minor units (paise/INR per schema contract) |
| `opened` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `creator` | `uuid` | NO | `—` | — | — | Domain attribute `creator` on `emilock_private.payment_links` |
| `provider_id` | `text` | YES | `—` | UNIQUE | — | Domain attribute `provider_id` on `emilock_private.payment_links` |
| `short_url` | `text` | YES | `—` | — | — | Domain attribute `short_url` on `emilock_private.payment_links` |
| `status` | `text` | NO | `'creating'::text` | CHECK | — | Lifecycle state / role discriminator |
| `payment_id` | `text` | YES | `—` | UNIQUE | — | Domain attribute `payment_id` on `emilock_private.payment_links` |
| `event_id` | `text` | YES | `—` | UNIQUE | — | Domain attribute `event_id` on `emilock_private.payment_links` |
| `entry_id` | `uuid` | YES | `—` | FK, UNIQUE | `entries(id)` | Domain attribute `entry_id` on `emilock_private.payment_links` |
| `received_at` | `timestamp with time zone` | YES | `—` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `reason` | `text` | YES | `—` | — | — | Domain attribute `reason` on `emilock_private.payment_links` |

#### `emilock_private.pending_owners`

- **Business Purpose:** Email-bound pre-approved retail shop owner invitations claimed via claim_owner().
- **Product Ownership:** EmiLock Retail & EMI | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `24576` bytes
- **RLS Enabled:** `true` | **Client Grants:** Zero client table grants (private/RPC-only) | **RLS Policies (0):** None — deny-by-default private schema
- **Tenant Isolation Mechanism:** `shop` UUID membership via `public.members` + AAL2 guards (or platform_admin/service boundary)
- **Primary Key:** `pending_owners_pkey`: `PRIMARY KEY (shop)`
- **Foreign Keys (1 outgoing / 0 incoming):** Outgoing: `pending_owners_shop_fkey`: `FOREIGN KEY (shop) REFERENCES shops(id)` (ON DELETE NO ACTION) | Incoming from: None
- **Unique Constraints:** `pending_owners_email_key`: `UNIQUE (email)`
- **Check Constraints:** `pending_owners_email_check`: `CHECK ((email = lower(TRIM(BOTH FROM email))))`
- **Indexes (2):** `pending_owners_email_key` (UNIQUE), `pending_owners_pkey` (PK)
- **Triggers (0):** None
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **INTERNAL_INFRASTRUCTURE / KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `shop` | `uuid` | NO | `—` | FK, PK | `shops(id)` | Tenant shop UUID boundary |
| `email` | `text` | NO | `—` | CHECK, UNIQUE | — | Domain attribute `email` on `emilock_private.pending_owners` |
| `valid_until` | `timestamp with time zone` | NO | `(now() + '7 days'::interval)` | — | — | Domain attribute `valid_until` on `emilock_private.pending_owners` |

#### `emilock_private.platform_admins`

- **Business Purpose:** Super Admin user ID registry authorized to approve corporate companies and modify shops.management_mode.
- **Product Ownership:** Shared Platform / Safety Guard | **Owner:** `postgres` | **Est. Live Rows:** `1` *(pg_stat_user_tables estimate)* | **Disk Size:** `32768` bytes
- **RLS Enabled:** `true` | **Client Grants:** Zero client table grants (private/RPC-only) | **RLS Policies (0):** None — deny-by-default private schema
- **Tenant Isolation Mechanism:** `shop` UUID membership via `public.members` + AAL2 guards (or platform_admin/service boundary)
- **Primary Key:** `platform_admins_pkey`: `PRIMARY KEY (actor)`
- **Foreign Keys (0 outgoing / 0 incoming):** Outgoing: None | Incoming from: None
- **Unique Constraints:** None
- **Check Constraints:** None
- **Indexes (1):** `platform_admins_pkey` (PK)
- **Triggers (0):** None
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **INTERNAL_INFRASTRUCTURE / KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `actor` | `uuid` | NO | `—` | PK | — | Authenticated auth.users UUID of actor/creator |
| `granted_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `note` | `text` | YES | `—` | — | — | Domain attribute `note` on `emilock_private.platform_admins` |

#### `emilock_private.push_jobs`

- **Business Purpose:** Asynchronous FCM wake job queue drained by pg_cron + push-dispatch Edge Function.
- **Product Ownership:** EmiLock Retail & EMI | **Owner:** `postgres` | **Est. Live Rows:** `90` *(pg_stat_user_tables estimate)* | **Disk Size:** `139264` bytes
- **RLS Enabled:** `true` | **Client Grants:** Zero client table grants (private/RPC-only) | **RLS Policies (0):** None — deny-by-default private schema
- **Tenant Isolation Mechanism:** `shop` UUID membership via `public.members` + AAL2 guards (or platform_admin/service boundary)
- **Primary Key:** `push_jobs_pkey`: `PRIMARY KEY (id)`
- **Foreign Keys (1 outgoing / 0 incoming):** Outgoing: `push_jobs_shop_loan_fkey`: `FOREIGN KEY (shop, loan) REFERENCES agreements(shop, id)` (ON DELETE NO ACTION) | Incoming from: None
- **Unique Constraints:** None
- **Check Constraints:** `push_jobs_reason_check`: `CHECK ((reason = ANY (ARRAY['payment'::text, 'command'::text, 'manual'::text, 'dispute'::text])))`; `push_jobs_state_check`: `CHECK ((state = ANY (ARRAY['waiting'::text, 'sending'::text, 'accepted'::text, 'synced'::text, 'failed'::text, 'expired'::text])))`
- **Indexes (5):** `loan_push`, `pending_push`, `push_jobs_pkey` (PK), `push_jobs_shop_loan_idx`, `recent_push`
- **Triggers (2):** `dispatch_inserted_push` -> `emilock_private.enqueue_push_dispatch()`, `push_changed` -> `emilock_private.signal_workspace()`
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **INTERNAL_INFRASTRUCTURE / KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | PK | — | Primary record UUID identifier |
| `shop` | `uuid` | NO | `—` | FK | `agreements(shop, id)` | Tenant shop UUID boundary |
| `loan` | `uuid` | NO | `—` | FK | `agreements(shop, id)` | Parent EMI agreement UUID reference |
| `reason` | `text` | NO | `—` | CHECK | — | Domain attribute `reason` on `emilock_private.push_jobs` |
| `requested` | `timestamp with time zone` | NO | `now()` | — | — | Domain attribute `requested` on `emilock_private.push_jobs` |
| `state` | `text` | NO | `'waiting'::text` | CHECK | — | Lifecycle state / role discriminator |
| `attempts` | `integer` | NO | `0` | — | — | Domain attribute `attempts` on `emilock_private.push_jobs` |
| `next_attempt` | `timestamp with time zone` | NO | `now()` | — | — | Domain attribute `next_attempt` on `emilock_private.push_jobs` |
| `claim` | `uuid` | YES | `—` | — | — | Domain attribute `claim` on `emilock_private.push_jobs` |
| `token_version` | `timestamp with time zone` | YES | `—` | — | — | Domain attribute `token_version` on `emilock_private.push_jobs` |
| `accepted_at` | `timestamp with time zone` | YES | `—` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `synced_at` | `timestamp with time zone` | YES | `—` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `error_code` | `text` | YES | `—` | — | — | Domain attribute `error_code` on `emilock_private.push_jobs` |

#### `emilock_private.push_tokens`

- **Business Purpose:** Device FCM push registration tokens per agreement/device.
- **Product Ownership:** EmiLock Retail & EMI | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `32768` bytes
- **RLS Enabled:** `true` | **Client Grants:** Zero client table grants (private/RPC-only) | **RLS Policies (0):** None — deny-by-default private schema
- **Tenant Isolation Mechanism:** `shop` UUID membership via `public.members` + AAL2 guards (or platform_admin/service boundary)
- **Primary Key:** `push_tokens_pkey`: `PRIMARY KEY (loan)`
- **Foreign Keys (1 outgoing / 0 incoming):** Outgoing: `push_tokens_loan_fkey`: `FOREIGN KEY (loan) REFERENCES agreements(id)` (ON DELETE NO ACTION) | Incoming from: None
- **Unique Constraints:** None
- **Check Constraints:** `push_tokens_token_check`: `CHECK (((length(token) >= 20) AND (length(token) <= 4096)))`
- **Indexes (1):** `push_tokens_pkey` (PK)
- **Triggers (0):** None
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **INTERNAL_INFRASTRUCTURE / KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `loan` | `uuid` | NO | `—` | FK, PK | `agreements(id)` | Parent EMI agreement UUID reference |
| `token` | `text` | NO | `—` | CHECK | — | Domain attribute `token` on `emilock_private.push_tokens` |
| `updated_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |

#### `emilock_private.release_receipts`

- **Business Purpose:** Immutable device-side cryptographic confirmation receipts for RELEASE_DEVICE execution.
- **Product Ownership:** EmiLock Retail & EMI | **Owner:** `postgres` | **Est. Live Rows:** `4` *(pg_stat_user_tables estimate)* | **Disk Size:** `49152` bytes
- **RLS Enabled:** `true` | **Client Grants:** Zero client table grants (private/RPC-only) | **RLS Policies (0):** None — deny-by-default private schema
- **Tenant Isolation Mechanism:** `shop` UUID membership via `public.members` + AAL2 guards (or platform_admin/service boundary)
- **Primary Key:** `release_receipts_pkey`: `PRIMARY KEY (command_id)`
- **Foreign Keys (2 outgoing / 0 incoming):** Outgoing: `release_receipts_command_id_fkey`: `FOREIGN KEY (command_id) REFERENCES device_commands(id)` (ON DELETE NO ACTION); `release_receipts_loan_fkey`: `FOREIGN KEY (loan) REFERENCES agreements(id)` (ON DELETE NO ACTION) | Incoming from: None
- **Unique Constraints:** None
- **Check Constraints:** None
- **Indexes (2):** `management_receipt_loan`, `release_receipts_pkey` (PK)
- **Triggers (0):** None
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **INTERNAL_INFRASTRUCTURE / KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `command_id` | `uuid` | NO | `—` | FK, PK | `device_commands(id)` | Domain attribute `command_id` on `emilock_private.release_receipts` |
| `loan` | `uuid` | NO | `—` | FK | `agreements(id)` | Parent EMI agreement UUID reference |
| `token_digest` | `text` | NO | `—` | — | — | Cryptographic SHA-256 hash/digest (no plaintext token stored) |
| `confirmed_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |

#### `emilock_private.restorations`

- **Business Purpose:** Short-lived (10-min) offline Ed25519 restoration ticket records.
- **Product Ownership:** EmiLock Retail & EMI | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `32768` bytes
- **RLS Enabled:** `true` | **Client Grants:** Zero client table grants (private/RPC-only) | **RLS Policies (0):** None — deny-by-default private schema
- **Tenant Isolation Mechanism:** `shop` UUID membership via `public.members` + AAL2 guards (or platform_admin/service boundary)
- **Primary Key:** `restorations_pkey`: `PRIMARY KEY (id)`
- **Foreign Keys (1 outgoing / 0 incoming):** Outgoing: `restorations_shop_loan_fkey`: `FOREIGN KEY (shop, loan) REFERENCES agreements(shop, id)` (ON DELETE NO ACTION) | Incoming from: None
- **Unique Constraints:** `restorations_loan_expires_key`: `UNIQUE (loan, expires)`
- **Check Constraints:** `restorations_reason_check`: `CHECK (((length(reason) >= 5) AND (length(reason) <= 500)))`
- **Indexes (3):** `restoration_history`, `restorations_loan_expires_key` (UNIQUE), `restorations_pkey` (PK)
- **Triggers (0):** None
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **INTERNAL_INFRASTRUCTURE / KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | PK | — | Primary record UUID identifier |
| `shop` | `uuid` | NO | `—` | FK | `agreements(shop, id)` | Tenant shop UUID boundary |
| `loan` | `uuid` | NO | `—` | FK, UNIQUE | `agreements(shop, id)` | Parent EMI agreement UUID reference |
| `issued_by` | `uuid` | NO | `—` | — | — | Domain attribute `issued_by` on `emilock_private.restorations` |
| `issued_at` | `timestamp with time zone` | NO | `clock_timestamp()` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `expires` | `bigint` | NO | `—` | UNIQUE | — | Timestamp with time zone (lifecycle / audit timing) |
| `reason` | `text` | NO | `—` | CHECK | — | Domain attribute `reason` on `emilock_private.restorations` |
| `redeemed_at` | `timestamp with time zone` | YES | `—` | — | — | Timestamp with time zone (lifecycle / audit timing) |

#### `emilock_private.return_cases`

- **Business Purpose:** Return/replacement intake, independent dual-staff approval, and cash/UPI refund payout tracking.
- **Product Ownership:** EmiLock Retail & EMI | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `57344` bytes
- **RLS Enabled:** `true` | **Client Grants:** Zero client table grants (private/RPC-only) | **RLS Policies (0):** None — deny-by-default private schema
- **Tenant Isolation Mechanism:** `shop` UUID membership via `public.members` + AAL2 guards (or platform_admin/service boundary)
- **Primary Key:** `return_cases_pkey`: `PRIMARY KEY (id)`
- **Foreign Keys (2 outgoing / 0 incoming):** Outgoing: `return_cases_shop_loan_fkey`: `FOREIGN KEY (shop, loan) REFERENCES agreements(shop, id)` (ON DELETE NO ACTION); `return_cases_shop_replacement_fkey`: `FOREIGN KEY (shop, replacement) REFERENCES devices(shop, id)` (ON DELETE NO ACTION) | Incoming from: None
- **Unique Constraints:** `return_cases_shop_payout_ref_key`: `UNIQUE (shop, payout_ref)`
- **Check Constraints:** `return_cases_condition_check`: `CHECK ((condition = ANY (ARRAY['resalable'::text, 'damaged'::text, 'defective'::text])))`; `return_cases_reason_check`: `CHECK (((length(reason) >= 5) AND (length(reason) <= 500)))`; `return_cases_refund_check`: `CHECK ((refund >= 0))`; `return_cases_state_check`: `CHECK ((state = ANY (ARRAY['requested'::text, 'approved'::text, 'rejected'::text, 'completed'::text])))`
- **Indexes (6):** `one_return_per_sale` (UNIQUE), `return_cases_pkey` (PK), `return_cases_shop_loan_idx`, `return_cases_shop_payout_ref_key` (UNIQUE), `return_cases_shop_replacement_idx`, `return_history`
- **Triggers (1):** `signal_returns` -> `emilock_private.signal_workspace()`
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **INTERNAL_INFRASTRUCTURE / KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | PK | — | Primary record UUID identifier |
| `shop` | `uuid` | NO | `—` | FK, UNIQUE | `agreements(shop, id)`; `devices(shop, id)` | Tenant shop UUID boundary |
| `loan` | `uuid` | NO | `—` | FK | `agreements(shop, id)` | Parent EMI agreement UUID reference |
| `condition` | `text` | NO | `—` | CHECK | — | Domain attribute `condition` on `emilock_private.return_cases` |
| `reason` | `text` | NO | `—` | CHECK | — | Domain attribute `reason` on `emilock_private.return_cases` |
| `refund` | `bigint` | NO | `—` | CHECK | — | Monetary value stored in minor units (paise/INR per schema contract) |
| `replacement` | `uuid` | YES | `—` | FK | `devices(shop, id)` | Domain attribute `replacement` on `emilock_private.return_cases` |
| `opened` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `submitted` | `uuid` | NO | `—` | — | — | Domain attribute `submitted` on `emilock_private.return_cases` |
| `state` | `text` | NO | `'requested'::text` | CHECK | — | Lifecycle state / role discriminator |
| `decided_by` | `uuid` | YES | `—` | — | — | Domain attribute `decided_by` on `emilock_private.return_cases` |
| `decided_at` | `timestamp with time zone` | YES | `—` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `decision` | `text` | YES | `—` | — | — | Domain attribute `decision` on `emilock_private.return_cases` |
| `completed_at` | `timestamp with time zone` | YES | `—` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `completed_by` | `uuid` | YES | `—` | — | — | Domain attribute `completed_by` on `emilock_private.return_cases` |
| `payout_ref` | `text` | YES | `—` | UNIQUE | — | Domain attribute `payout_ref` on `emilock_private.return_cases` |
| `payout_mode` | `text` | YES | `—` | — | — | Domain attribute `payout_mode` on `emilock_private.return_cases` |

#### `emilock_private.security_incidents`

- **Business Purpose:** Retail security incident records (e.g., tamper/assistance requests) triggering workspace signals.
- **Product Ownership:** EmiLock Retail & EMI | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `32768` bytes
- **RLS Enabled:** `true` | **Client Grants:** Zero client table grants (private/RPC-only) | **RLS Policies (0):** None — deny-by-default private schema
- **Tenant Isolation Mechanism:** `shop` UUID membership via `public.members` + AAL2 guards (or platform_admin/service boundary)
- **Primary Key:** `security_incidents_pkey`: `PRIMARY KEY (id)`
- **Foreign Keys (1 outgoing / 0 incoming):** Outgoing: `security_incidents_shop_loan_fkey`: `FOREIGN KEY (shop, loan) REFERENCES agreements(shop, id)` (ON DELETE NO ACTION) | Incoming from: None
- **Unique Constraints:** None
- **Check Constraints:** `security_incidents_kind_check`: `CHECK ((kind = ANY (ARRAY['lost'::text, 'stolen'::text, 'recovered'::text])))`; `security_incidents_reason_check`: `CHECK (((length(reason) >= 5) AND (length(reason) <= 500)))`
- **Indexes (3):** `security_incidents_pkey` (PK), `security_incidents_sale`, `security_incidents_shop_kind_time_idx`
- **Triggers (1):** `signal_security_incident` -> `emilock_private.signal_workspace()`
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **INTERNAL_INFRASTRUCTURE / KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | PK | — | Primary record UUID identifier |
| `shop` | `uuid` | NO | `—` | FK | `agreements(shop, id)` | Tenant shop UUID boundary |
| `loan` | `uuid` | NO | `—` | FK | `agreements(shop, id)` | Parent EMI agreement UUID reference |
| `kind` | `text` | NO | `—` | CHECK | — | Domain attribute `kind` on `emilock_private.security_incidents` |
| `reason` | `text` | NO | `—` | CHECK | — | Domain attribute `reason` on `emilock_private.security_incidents` |
| `actor` | `uuid` | NO | `—` | — | — | Authenticated auth.users UUID of actor/creator |
| `created_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |

#### `emilock_private.till_events`

- **Business Purpose:** Append-only cash drawer collections, floats, and refunds tied to tills.
- **Product Ownership:** EmiLock Retail & EMI | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `24576` bytes
- **RLS Enabled:** `true` | **Client Grants:** Zero client table grants (private/RPC-only) | **RLS Policies (0):** None — deny-by-default private schema
- **Tenant Isolation Mechanism:** `shop` UUID membership via `public.members` + AAL2 guards (or platform_admin/service boundary)
- **Primary Key:** `till_events_pkey`: `PRIMARY KEY (till, revision)`
- **Foreign Keys (2 outgoing / 0 incoming):** Outgoing: `till_events_entry_id_fkey`: `FOREIGN KEY (entry_id) REFERENCES entries(id)` (ON DELETE NO ACTION); `till_events_till_fkey`: `FOREIGN KEY (till) REFERENCES emilock_private.tills(id)` (ON DELETE NO ACTION) | Incoming from: None
- **Unique Constraints:** `till_events_entry_id_key`: `UNIQUE (entry_id)`
- **Check Constraints:** `till_events_amount_check`: `CHECK (((amount >= '-9007199254740991'::bigint) AND (amount <= '9007199254740991'::bigint)))`; `till_events_kind_check`: `CHECK ((kind = ANY (ARRAY['open'::text, 'collection'::text, 'reversal'::text, 'expense'::text, 'refund'::text, 'add'::text, 'remove'::text, 'submit'::text, 'approve'::text, 'reopen'::text])))`; `till_events_note_check`: `CHECK ((length(note) <= 500))`
- **Indexes (2):** `till_events_entry_id_key` (UNIQUE), `till_events_pkey` (PK)
- **Triggers (0):** None
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **INTERNAL_INFRASTRUCTURE / KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `till` | `uuid` | NO | `—` | FK, PK | `emilock_private.tills(id)` | Domain attribute `till` on `emilock_private.till_events` |
| `revision` | `integer` | NO | `—` | PK | — | Domain attribute `revision` on `emilock_private.till_events` |
| `kind` | `text` | NO | `—` | CHECK | — | Domain attribute `kind` on `emilock_private.till_events` |
| `amount` | `bigint` | NO | `—` | CHECK | — | Monetary value stored in minor units (paise/INR per schema contract) |
| `actor` | `uuid` | NO | `—` | — | — | Authenticated auth.users UUID of actor/creator |
| `at_time` | `timestamp with time zone` | NO | `clock_timestamp()` | — | — | Domain attribute `at_time` on `emilock_private.till_events` |
| `note` | `text` | NO | `—` | CHECK | — | Domain attribute `note` on `emilock_private.till_events` |
| `entry_id` | `uuid` | YES | `—` | FK, UNIQUE | `entries(id)` | Domain attribute `entry_id` on `emilock_private.till_events` |

#### `emilock_private.tills`

- **Business Purpose:** Cashier/owner daily cash drawer shift state per shop & branch.
- **Product Ownership:** EmiLock Retail & EMI | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `32768` bytes
- **RLS Enabled:** `true` | **Client Grants:** Zero client table grants (private/RPC-only) | **RLS Policies (0):** None — deny-by-default private schema
- **Tenant Isolation Mechanism:** `shop` UUID membership via `public.members` + AAL2 guards (or platform_admin/service boundary)
- **Primary Key:** `tills_pkey`: `PRIMARY KEY (id)`
- **Foreign Keys (1 outgoing / 1 incoming):** Outgoing: `tills_shop_fkey`: `FOREIGN KEY (shop) REFERENCES shops(id)` (ON DELETE NO ACTION) | Incoming from: `emilock_private.till_events`
- **Unique Constraints:** None
- **Check Constraints:** `tills_state_check`: `CHECK ((state = ANY (ARRAY['open'::text, 'submitted'::text, 'approved'::text, 'recount'::text])))`
- **Indexes (3):** `one_open_till` (UNIQUE), `till_branch`, `tills_pkey` (PK)
- **Triggers (1):** `notify_workspace` -> `emilock_private.signal_workspace()`
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **INTERNAL_INFRASTRUCTURE / KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `id` | `uuid` | NO | `—` | PK | — | Primary record UUID identifier |
| `shop` | `uuid` | NO | `—` | FK | `shops(id)` | Tenant shop UUID boundary |
| `branch` | `text` | NO | `—` | — | — | Domain attribute `branch` on `emilock_private.tills` |
| `operator` | `uuid` | NO | `—` | — | — | Domain attribute `operator` on `emilock_private.tills` |
| `opened` | `timestamp with time zone` | NO | `clock_timestamp()` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `state` | `text` | NO | `'open'::text` | CHECK | — | Lifecycle state / role discriminator |
| `revision` | `integer` | NO | `1` | — | — | Domain attribute `revision` on `emilock_private.tills` |

### 3.3 Schema: corporate_private (28 Tables)

Contains **28** application tables.

#### `corporate_private.app_observations`

- **Business Purpose:** Reported installed-app observations from corporate devices for compliance reporting.
- **Product Ownership:** Safety Guard (Corporate MDM) | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `24576` bytes
- **RLS Enabled:** `true` | **Client Grants:** Zero client table grants (private/RPC-only) | **RLS Policies (0):** None — deny-by-default private schema
- **Tenant Isolation Mechanism:** `company_id` scoped via `has_company_permission()` / platform reviewer checks
- **Primary Key:** `app_observations_pkey`: `PRIMARY KEY (company_id, identity_id, package_name)`
- **Foreign Keys (2 outgoing / 0 incoming):** Outgoing: `app_observations_company_id_identity_id_fkey`: `FOREIGN KEY (company_id, identity_id) REFERENCES corporate_private.device_identities(company_id, id)` (ON DELETE NO ACTION); `app_observations_company_id_package_name_fkey`: `FOREIGN KEY (company_id, package_name) REFERENCES corporate_private.managed_app_intents(company_id, package_name)` (ON DELETE NO ACTION) | Incoming from: None
- **Unique Constraints:** None
- **Check Constraints:** None
- **Indexes (2):** `app_observations_package`, `app_observations_pkey` (PK)
- **Triggers (0):** None
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **INTERNAL_INFRASTRUCTURE / KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `company_id` | `uuid` | NO | `—` | FK, PK | `corporate_private.device_identities(company_id, id)`; `corporate_private.managed_app_intents(company_id, package_name)` | Authoritative Safety Guard corporate tenant UUID (= shops.id) |
| `identity_id` | `uuid` | NO | `—` | FK, PK | `corporate_private.device_identities(company_id, id)` | Domain attribute `identity_id` on `corporate_private.app_observations` |
| `package_name` | `text` | NO | `—` | FK, PK | `corporate_private.managed_app_intents(company_id, package_name)` | Domain attribute `package_name` on `corporate_private.app_observations` |
| `installed` | `boolean` | NO | `—` | — | — | Domain attribute `installed` on `corporate_private.app_observations` |
| `observed_at` | `timestamp with time zone` | NO | `—` | — | — | Timestamp with time zone (lifecycle / audit timing) |

#### `corporate_private.application_events`

- **Business Purpose:** State-transition audit log for company registration applications.
- **Product Ownership:** Safety Guard (Corporate MDM) | **Owner:** `postgres` | **Est. Live Rows:** `3` *(pg_stat_user_tables estimate)* | **Disk Size:** `65536` bytes
- **RLS Enabled:** `true` | **Client Grants:** Zero client table grants (private/RPC-only) | **RLS Policies (0):** None — deny-by-default private schema
- **Tenant Isolation Mechanism:** `company_id` scoped via `has_company_permission()` / platform reviewer checks
- **Primary Key:** `application_events_pkey`: `PRIMARY KEY (id)`
- **Foreign Keys (2 outgoing / 0 incoming):** Outgoing: `application_events_actor_id_fkey`: `FOREIGN KEY (actor_id) REFERENCES auth.users(id)` (ON DELETE NO ACTION); `application_events_application_id_fkey`: `FOREIGN KEY (application_id) REFERENCES corporate_private.company_applications(id)` (ON DELETE NO ACTION) | Incoming from: None
- **Unique Constraints:** None
- **Check Constraints:** None
- **Indexes (3):** `application_events_pkey` (PK), `corporate_application_events_actor_idx`, `corporate_application_events_application_idx`
- **Triggers (0):** None
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **INTERNAL_INFRASTRUCTURE / KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | PK | — | Primary record UUID identifier |
| `application_id` | `uuid` | NO | `—` | FK | `corporate_private.company_applications(id)` | Domain attribute `application_id` on `corporate_private.application_events` |
| `actor_id` | `uuid` | NO | `—` | FK | `auth.users(id)` | Authenticated auth.users UUID of actor/creator |
| `state` | `text` | NO | `—` | — | — | Lifecycle state / role discriminator |
| `reason` | `text` | NO | `—` | — | — | Domain attribute `reason` on `corporate_private.application_events` |
| `recorded_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |

#### `corporate_private.companies`

- **Business Purpose:** Authoritative Safety Guard SaaS company state record (pending, active, suspended) 1:1 with public.shops(id).
- **Product Ownership:** Safety Guard (Corporate MDM) | **Owner:** `postgres` | **Est. Live Rows:** `1` *(pg_stat_user_tables estimate)* | **Disk Size:** `32768` bytes
- **RLS Enabled:** `true` | **Client Grants:** Zero client table grants (private/RPC-only) | **RLS Policies (0):** None — deny-by-default private schema
- **Tenant Isolation Mechanism:** `company_id` scoped via `has_company_permission()` / platform reviewer checks
- **Primary Key:** `companies_pkey`: `PRIMARY KEY (company_id)`
- **Foreign Keys (1 outgoing / 16 incoming):** Outgoing: `companies_company_id_fkey`: `FOREIGN KEY (company_id) REFERENCES shops(id)` (ON DELETE NO ACTION) | Incoming from: `corporate_private.company_admin_state_events`, `corporate_private.company_applications`, `corporate_private.company_invitations`, `corporate_private.disclosures`, `corporate_private.fleet_reports`, `corporate_private.license_allocations`, `corporate_private.managed_app_intents`, `corporate_private.memberships`, `corporate_private.onboarding_progress`, `corporate_private.policy_versions`, `corporate_private.report_schedules`, `corporate_private.seat_requests`, `corporate_private.support_cases`, `corporate_private.workspace_activity`, `public.corporate_assets`, `public.corporate_branches`
- **Unique Constraints:** None
- **Check Constraints:** `companies_state_check`: `CHECK ((state = ANY (ARRAY['pending'::text, 'active'::text, 'suspended'::text])))`
- **Indexes (1):** `companies_pkey` (PK)
- **Triggers (0):** None
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **INTERNAL_INFRASTRUCTURE / KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `company_id` | `uuid` | NO | `—` | FK, PK | `shops(id)` | Authoritative Safety Guard corporate tenant UUID (= shops.id) |
| `state` | `text` | NO | `'pending'::text` | CHECK | — | Lifecycle state / role discriminator |

#### `corporate_private.company_admin_state_events`

- **Business Purpose:** Super Admin suspension/reactivation audit trail per company.
- **Product Ownership:** Safety Guard (Corporate MDM) | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `32768` bytes
- **RLS Enabled:** `true` | **Client Grants:** Zero client table grants (private/RPC-only) | **RLS Policies (0):** None — deny-by-default private schema
- **Tenant Isolation Mechanism:** `company_id` scoped via `has_company_permission()` / platform reviewer checks
- **Primary Key:** `company_admin_state_events_pkey`: `PRIMARY KEY (id)`
- **Foreign Keys (2 outgoing / 0 incoming):** Outgoing: `company_admin_state_events_actor_id_fkey`: `FOREIGN KEY (actor_id) REFERENCES auth.users(id)` (ON DELETE NO ACTION); `company_admin_state_events_company_id_fkey`: `FOREIGN KEY (company_id) REFERENCES corporate_private.companies(company_id)` (ON DELETE NO ACTION) | Incoming from: None
- **Unique Constraints:** None
- **Check Constraints:** None
- **Indexes (3):** `company_admin_state_events_pkey` (PK), `corporate_company_state_events_actor_idx`, `corporate_company_state_events_company_idx`
- **Triggers (0):** None
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **INTERNAL_INFRASTRUCTURE / KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | PK | — | Primary record UUID identifier |
| `company_id` | `uuid` | NO | `—` | FK | `corporate_private.companies(company_id)` | Authoritative Safety Guard corporate tenant UUID (= shops.id) |
| `actor_id` | `uuid` | NO | `—` | FK | `auth.users(id)` | Authenticated auth.users UUID of actor/creator |
| `previous_state` | `text` | NO | `—` | — | — | Domain attribute `previous_state` on `corporate_private.company_admin_state_events` |
| `new_state` | `text` | NO | `—` | — | — | Domain attribute `new_state` on `corporate_private.company_admin_state_events` |
| `reason` | `text` | NO | `—` | — | — | Domain attribute `reason` on `corporate_private.company_admin_state_events` |
| `occurred_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |

#### `corporate_private.company_application_details`

- **Business Purpose:** Verified corporate legal details (GST/PAN/domain/contact) attached 1:1 to company_applications.
- **Product Ownership:** Safety Guard (Corporate MDM) | **Owner:** `postgres` | **Est. Live Rows:** `1` *(pg_stat_user_tables estimate)* | **Disk Size:** `32768` bytes
- **RLS Enabled:** `true` | **Client Grants:** Zero client table grants (private/RPC-only) | **RLS Policies (0):** None — deny-by-default private schema
- **Tenant Isolation Mechanism:** `company_id` scoped via `has_company_permission()` / platform reviewer checks
- **Primary Key:** `company_application_details_pkey`: `PRIMARY KEY (application_id)`
- **Foreign Keys (1 outgoing / 0 incoming):** Outgoing: `company_application_details_application_id_fkey`: `FOREIGN KEY (application_id) REFERENCES corporate_private.company_applications(id)` (ON DELETE NO ACTION) | Incoming from: None
- **Unique Constraints:** None
- **Check Constraints:** `company_application_details_branch_count_check`: `CHECK (((branch_count >= 1) AND (branch_count <= 10000)))`; `company_application_details_business_address_check`: `CHECK (((char_length(btrim(business_address)) >= 8) AND (char_length(btrim(business_address)) <= 400)))`; `company_application_details_business_email_check`: `CHECK (((char_length(business_email) <= 254) AND (business_email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'::text)))`; `company_application_details_business_phone_check`: `CHECK ((business_phone ~ '^[+0-9() .-]{7,32}$'::text))`; `company_application_details_business_type_check`: `CHECK (((char_length(btrim(business_type)) >= 2) AND (char_length(btrim(business_type)) <= 80)))`; `company_application_details_estimated_employees_check`: `CHECK (((estimated_employees >= 1) AND (estimated_employees <= 1000000)))`; `company_application_details_industry_check`: `CHECK (((char_length(btrim(industry)) >= 2) AND (char_length(btrim(industry)) <= 100)))`; `company_application_details_ownership_declaration_version_check`: `CHECK ((ownership_declaration_version = 'company-owned-v1'::text))`; `company_application_details_registration_number_check`: `CHECK ((char_length(registration_number) <= 80))`; `company_application_details_representative_check`: `CHECK (((char_length(btrim(representative)) >= 2) AND (char_length(btrim(representative)) <= 120)))`; `company_application_details_use_case_check`: `CHECK (((char_length(btrim(use_case)) >= 10) AND (char_length(btrim(use_case)) <= 1000)))`
- **Indexes (1):** `company_application_details_pkey` (PK)
- **Triggers (0):** None
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **INTERNAL_INFRASTRUCTURE / KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `application_id` | `uuid` | NO | `—` | FK, PK | `corporate_private.company_applications(id)` | Domain attribute `application_id` on `corporate_private.company_application_details` |
| `industry` | `text` | NO | `—` | CHECK | — | Domain attribute `industry` on `corporate_private.company_application_details` |
| `business_type` | `text` | NO | `—` | CHECK | — | Domain attribute `business_type` on `corporate_private.company_application_details` |
| `business_email` | `text` | NO | `—` | CHECK | — | Domain attribute `business_email` on `corporate_private.company_application_details` |
| `business_phone` | `text` | NO | `—` | CHECK | — | Domain attribute `business_phone` on `corporate_private.company_application_details` |
| `business_address` | `text` | NO | `—` | CHECK | — | Domain attribute `business_address` on `corporate_private.company_application_details` |
| `registration_number` | `text` | NO | `''::text` | CHECK | — | Domain attribute `registration_number` on `corporate_private.company_application_details` |
| `representative` | `text` | NO | `—` | CHECK | — | Domain attribute `representative` on `corporate_private.company_application_details` |
| `use_case` | `text` | NO | `—` | CHECK | — | Domain attribute `use_case` on `corporate_private.company_application_details` |
| `estimated_employees` | `integer` | NO | `—` | CHECK | — | Domain attribute `estimated_employees` on `corporate_private.company_application_details` |
| `branch_count` | `integer` | NO | `—` | CHECK | — | Domain attribute `branch_count` on `corporate_private.company_application_details` |
| `ownership_declared_at` | `timestamp with time zone` | NO | `—` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `ownership_declaration_version` | `text` | NO | `—` | CHECK | — | Domain attribute `ownership_declaration_version` on `corporate_private.company_application_details` |

#### `corporate_private.company_applications`

- **Business Purpose:** Corporate SaaS registration requests submitted by authenticated AAL2 applicants and reviewed by platform_admins.
- **Product Ownership:** Safety Guard (Corporate MDM) | **Owner:** `postgres` | **Est. Live Rows:** `1` *(pg_stat_user_tables estimate)* | **Disk Size:** `98304` bytes
- **RLS Enabled:** `true` | **Client Grants:** Zero client table grants (private/RPC-only) | **RLS Policies (0):** None — deny-by-default private schema
- **Tenant Isolation Mechanism:** `company_id` scoped via `has_company_permission()` / platform reviewer checks
- **Primary Key:** `company_applications_pkey`: `PRIMARY KEY (id)`
- **Foreign Keys (2 outgoing / 3 incoming):** Outgoing: `company_applications_applicant_id_fkey`: `FOREIGN KEY (applicant_id) REFERENCES auth.users(id)` (ON DELETE NO ACTION); `company_applications_company_id_fkey`: `FOREIGN KEY (company_id) REFERENCES corporate_private.companies(company_id)` (ON DELETE NO ACTION) | Incoming from: `corporate_private.application_events`, `corporate_private.company_application_details`, `corporate_private.registration_acceptances`
- **Unique Constraints:** `company_applications_company_id_key`: `UNIQUE (company_id)`
- **Check Constraints:** `company_applications_display_name_check`: `CHECK (((char_length(btrim(display_name)) >= 2) AND (char_length(btrim(display_name)) <= 120)))`; `company_applications_legal_name_check`: `CHECK (((char_length(btrim(legal_name)) >= 2) AND (char_length(btrim(legal_name)) <= 200)))`; `company_applications_requested_seats_check`: `CHECK (((requested_seats >= 1) AND (requested_seats <= 100000)))`; `company_applications_state_check`: `CHECK ((state = ANY (ARRAY['submitted'::text, 'under_review'::text, 'additional_information_required'::text, 'approved'::text, 'rejected'::text])))`
- **Indexes (5):** `company_applications_company_id_key` (UNIQUE), `company_applications_pkey` (PK), `corporate_applications_applicant_idx`, `corporate_applications_one_open` (UNIQUE), `corporate_applications_review_order_idx`
- **Triggers (0):** None
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **INTERNAL_INFRASTRUCTURE / KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | PK | — | Primary record UUID identifier |
| `applicant_id` | `uuid` | NO | `—` | FK | `auth.users(id)` | Domain attribute `applicant_id` on `corporate_private.company_applications` |
| `legal_name` | `text` | NO | `—` | CHECK | — | Domain attribute `legal_name` on `corporate_private.company_applications` |
| `display_name` | `text` | NO | `—` | CHECK | — | Domain attribute `display_name` on `corporate_private.company_applications` |
| `requested_seats` | `integer` | NO | `—` | CHECK | — | Domain attribute `requested_seats` on `corporate_private.company_applications` |
| `state` | `text` | NO | `'submitted'::text` | CHECK | — | Lifecycle state / role discriminator |
| `submitted_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `company_id` | `uuid` | YES | `—` | FK, UNIQUE | `corporate_private.companies(company_id)` | Authoritative Safety Guard corporate tenant UUID (= shops.id) |

#### `corporate_private.company_invitations`

- **Business Purpose:** Corporate staff role invitations issued by company admins.
- **Product Ownership:** Safety Guard (Corporate MDM) | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `40960` bytes
- **RLS Enabled:** `true` | **Client Grants:** Zero client table grants (private/RPC-only) | **RLS Policies (0):** None — deny-by-default private schema
- **Tenant Isolation Mechanism:** `company_id` scoped via `has_company_permission()` / platform reviewer checks
- **Primary Key:** `company_invitations_pkey`: `PRIMARY KEY (id)`
- **Foreign Keys (2 outgoing / 0 incoming):** Outgoing: `company_invitations_company_id_fkey`: `FOREIGN KEY (company_id) REFERENCES corporate_private.companies(company_id)` (ON DELETE NO ACTION); `company_invitations_issued_by_fkey`: `FOREIGN KEY (issued_by) REFERENCES auth.users(id)` (ON DELETE NO ACTION) | Incoming from: None
- **Unique Constraints:** `company_invitations_company_id_email_key`: `UNIQUE (company_id, email)`
- **Check Constraints:** `company_invitations_email_check`: `CHECK (((char_length(email) >= 3) AND (char_length(email) <= 254)))`; `company_invitations_role_check`: `CHECK ((role = ANY (ARRAY['company_admin'::text, 'it_admin'::text, 'hr_manager'::text, 'asset_manager'::text, 'auditor'::text, 'viewer'::text])))`
- **Indexes (4):** `company_invitations_company_id_email_key` (UNIQUE), `company_invitations_pkey` (PK), `corporate_invites_email_idx`, `corporate_invites_issuer_idx`
- **Triggers (0):** None
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **INTERNAL_INFRASTRUCTURE / KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | PK | — | Primary record UUID identifier |
| `company_id` | `uuid` | NO | `—` | FK, UNIQUE | `corporate_private.companies(company_id)` | Authoritative Safety Guard corporate tenant UUID (= shops.id) |
| `email` | `text` | NO | `—` | CHECK, UNIQUE | — | Domain attribute `email` on `corporate_private.company_invitations` |
| `role` | `text` | NO | `—` | CHECK | — | Lifecycle state / role discriminator |
| `issued_by` | `uuid` | NO | `—` | FK | `auth.users(id)` | Domain attribute `issued_by` on `corporate_private.company_invitations` |
| `issued_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `expires_at` | `timestamp with time zone` | NO | `(now() + '7 days'::interval)` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `redeemed_at` | `timestamp with time zone` | YES | `—` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `revoked_at` | `timestamp with time zone` | YES | `—` | — | — | Timestamp with time zone (lifecycle / audit timing) |

#### `corporate_private.device_identities`

- **Business Purpose:** Active/revoked corporate MDM device credential digests mapped to corporate_assets and provider references.
- **Product Ownership:** Safety Guard (Corporate MDM) | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `49152` bytes
- **RLS Enabled:** `true` | **Client Grants:** Zero client table grants (private/RPC-only) | **RLS Policies (0):** None — deny-by-default private schema
- **Tenant Isolation Mechanism:** `company_id` scoped via `has_company_permission()` / platform reviewer checks
- **Primary Key:** `device_identities_pkey`: `PRIMARY KEY (id)`
- **Foreign Keys (1 outgoing / 4 incoming):** Outgoing: `device_identities_company_id_asset_id_fkey`: `FOREIGN KEY (company_id, asset_id) REFERENCES corporate_assets(company_id, id)` (ON DELETE NO ACTION) | Incoming from: `corporate_private.app_observations`, `corporate_private.device_policy_receipts`, `corporate_private.device_release_receipts`, `corporate_private.disclosure_acknowledgements`
- **Unique Constraints:** `device_identities_company_id_id_key`: `UNIQUE (company_id, id)`; `device_identities_company_id_provider_device_reference_key`: `UNIQUE (company_id, provider_device_reference)`; `device_identities_credential_digest_key`: `UNIQUE (credential_digest)`
- **Check Constraints:** `device_identities_check`: `CHECK ((expires_at > issued_at))`; `device_identities_provider_device_reference_check`: `CHECK (((char_length(btrim(provider_device_reference)) >= 1) AND (char_length(btrim(provider_device_reference)) <= 300)))`
- **Indexes (5):** `corporate_device_one_active_identity` (UNIQUE), `device_identities_company_id_id_key` (UNIQUE), `device_identities_company_id_provider_device_reference_key` (UNIQUE), `device_identities_credential_digest_key` (UNIQUE), `device_identities_pkey` (PK)
- **Triggers (0):** None
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **INTERNAL_INFRASTRUCTURE / KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `company_id` | `uuid` | NO | `—` | FK, UNIQUE | `corporate_assets(company_id, id)` | Authoritative Safety Guard corporate tenant UUID (= shops.id) |
| `asset_id` | `uuid` | NO | `—` | FK | `corporate_assets(company_id, id)` | Domain attribute `asset_id` on `corporate_private.device_identities` |
| `id` | `uuid` | NO | `gen_random_uuid()` | PK, UNIQUE | — | Primary record UUID identifier |
| `credential_digest` | `bytea` | NO | `—` | UNIQUE | — | Cryptographic SHA-256 hash/digest (no plaintext token stored) |
| `provider_device_reference` | `text` | NO | `—` | CHECK, UNIQUE | — | Domain attribute `provider_device_reference` on `corporate_private.device_identities` |
| `issued_at` | `timestamp with time zone` | NO | `now()` | CHECK | — | Timestamp with time zone (lifecycle / audit timing) |
| `expires_at` | `timestamp with time zone` | NO | `—` | CHECK | — | Timestamp with time zone (lifecycle / audit timing) |
| `revoked_at` | `timestamp with time zone` | YES | `—` | — | — | Timestamp with time zone (lifecycle / audit timing) |

#### `corporate_private.device_policy_receipts`

- **Business Purpose:** Device-reported confirmations of applied policy versions.
- **Product Ownership:** Safety Guard (Corporate MDM) | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `24576` bytes
- **RLS Enabled:** `true` | **Client Grants:** Zero client table grants (private/RPC-only) | **RLS Policies (0):** None — deny-by-default private schema
- **Tenant Isolation Mechanism:** `company_id` scoped via `has_company_permission()` / platform reviewer checks
- **Primary Key:** `device_policy_receipts_pkey`: `PRIMARY KEY (company_id, identity_id, policy_id)`
- **Foreign Keys (2 outgoing / 0 incoming):** Outgoing: `device_policy_receipts_company_id_identity_id_fkey`: `FOREIGN KEY (company_id, identity_id) REFERENCES corporate_private.device_identities(company_id, id)` (ON DELETE NO ACTION); `device_policy_receipts_company_id_policy_id_fkey`: `FOREIGN KEY (company_id, policy_id) REFERENCES corporate_private.policy_versions(company_id, id)` (ON DELETE NO ACTION) | Incoming from: None
- **Unique Constraints:** None
- **Check Constraints:** `device_policy_receipts_outcome_check`: `CHECK ((outcome = ANY (ARRAY['applied'::text, 'noncompliant'::text, 'unsupported'::text])))`
- **Indexes (2):** `corporate_receipt_policy_idx`, `device_policy_receipts_pkey` (PK)
- **Triggers (0):** None
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **INTERNAL_INFRASTRUCTURE / KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `company_id` | `uuid` | NO | `—` | FK, PK | `corporate_private.device_identities(company_id, id)`; `corporate_private.policy_versions(company_id, id)` | Authoritative Safety Guard corporate tenant UUID (= shops.id) |
| `identity_id` | `uuid` | NO | `—` | FK, PK | `corporate_private.device_identities(company_id, id)` | Domain attribute `identity_id` on `corporate_private.device_policy_receipts` |
| `policy_id` | `uuid` | NO | `—` | FK, PK | `corporate_private.policy_versions(company_id, id)` | Domain attribute `policy_id` on `corporate_private.device_policy_receipts` |
| `outcome` | `text` | NO | `—` | CHECK | — | Domain attribute `outcome` on `corporate_private.device_policy_receipts` |
| `observed_at` | `timestamp with time zone` | NO | `—` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `recorded_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |

#### `corporate_private.device_release_receipts`

- **Business Purpose:** Verified device de-enrollment / release confirmation receipts in SaaS.
- **Product Ownership:** Safety Guard (Corporate MDM) | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `16384` bytes
- **RLS Enabled:** `true` | **Client Grants:** Zero client table grants (private/RPC-only) | **RLS Policies (0):** None — deny-by-default private schema
- **Tenant Isolation Mechanism:** `company_id` scoped via `has_company_permission()` / platform reviewer checks
- **Primary Key:** `device_release_receipts_pkey`: `PRIMARY KEY (company_id, identity_id)`
- **Foreign Keys (1 outgoing / 0 incoming):** Outgoing: `device_release_receipts_company_id_identity_id_fkey`: `FOREIGN KEY (company_id, identity_id) REFERENCES corporate_private.device_identities(company_id, id)` (ON DELETE NO ACTION) | Incoming from: None
- **Unique Constraints:** None
- **Check Constraints:** None
- **Indexes (1):** `device_release_receipts_pkey` (PK)
- **Triggers (0):** None
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **INTERNAL_INFRASTRUCTURE / KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `company_id` | `uuid` | NO | `—` | FK, PK | `corporate_private.device_identities(company_id, id)` | Authoritative Safety Guard corporate tenant UUID (= shops.id) |
| `identity_id` | `uuid` | NO | `—` | FK, PK | `corporate_private.device_identities(company_id, id)` | Domain attribute `identity_id` on `corporate_private.device_release_receipts` |
| `receipt_reference` | `text` | NO | `—` | — | — | Domain attribute `receipt_reference` on `corporate_private.device_release_receipts` |
| `recorded_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |

#### `corporate_private.disclosure_acknowledgements`

- **Business Purpose:** Device/employee acknowledgments of published corporate disclosures.
- **Product Ownership:** Safety Guard (Corporate MDM) | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `24576` bytes
- **RLS Enabled:** `true` | **Client Grants:** Zero client table grants (private/RPC-only) | **RLS Policies (0):** None — deny-by-default private schema
- **Tenant Isolation Mechanism:** `company_id` scoped via `has_company_permission()` / platform reviewer checks
- **Primary Key:** `disclosure_acknowledgements_pkey`: `PRIMARY KEY (company_id, assignment_id, disclosure_id)`
- **Foreign Keys (3 outgoing / 0 incoming):** Outgoing: `disclosure_acknowledgements_company_id_assignment_id_fkey`: `FOREIGN KEY (company_id, assignment_id) REFERENCES corporate_asset_assignments(company_id, id)` (ON DELETE NO ACTION); `disclosure_acknowledgements_company_id_device_identity_id_fkey`: `FOREIGN KEY (company_id, device_identity_id) REFERENCES corporate_private.device_identities(company_id, id)` (ON DELETE NO ACTION); `disclosure_acknowledgements_company_id_disclosure_id_fkey`: `FOREIGN KEY (company_id, disclosure_id) REFERENCES corporate_private.disclosures(company_id, id)` (ON DELETE NO ACTION) | Incoming from: None
- **Unique Constraints:** None
- **Check Constraints:** None
- **Indexes (3):** `corporate_ack_device_identity_idx`, `corporate_ack_disclosure_idx`, `disclosure_acknowledgements_pkey` (PK)
- **Triggers (0):** None
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **INTERNAL_INFRASTRUCTURE / KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `company_id` | `uuid` | NO | `—` | FK, PK | `corporate_asset_assignments(company_id, id)`; `corporate_private.device_identities(company_id, id)`; `corporate_private.disclosures(company_id, id)` | Authoritative Safety Guard corporate tenant UUID (= shops.id) |
| `assignment_id` | `uuid` | NO | `—` | FK, PK | `corporate_asset_assignments(company_id, id)` | Domain attribute `assignment_id` on `corporate_private.disclosure_acknowledgements` |
| `disclosure_id` | `uuid` | NO | `—` | FK, PK | `corporate_private.disclosures(company_id, id)` | Domain attribute `disclosure_id` on `corporate_private.disclosure_acknowledgements` |
| `device_identity_id` | `uuid` | NO | `—` | FK | `corporate_private.device_identities(company_id, id)` | Domain attribute `device_identity_id` on `corporate_private.disclosure_acknowledgements` |
| `acknowledged_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |

#### `corporate_private.disclosures`

- **Business Purpose:** Corporate employee disclosure notices versioned per company.
- **Product Ownership:** Safety Guard (Corporate MDM) | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `32768` bytes
- **RLS Enabled:** `true` | **Client Grants:** Zero client table grants (private/RPC-only) | **RLS Policies (0):** None — deny-by-default private schema
- **Tenant Isolation Mechanism:** `company_id` scoped via `has_company_permission()` / platform reviewer checks
- **Primary Key:** `disclosures_pkey`: `PRIMARY KEY (company_id, id)`
- **Foreign Keys (2 outgoing / 1 incoming):** Outgoing: `disclosures_company_id_fkey`: `FOREIGN KEY (company_id) REFERENCES corporate_private.companies(company_id)` (ON DELETE NO ACTION); `disclosures_published_by_fkey`: `FOREIGN KEY (published_by) REFERENCES auth.users(id)` (ON DELETE NO ACTION) | Incoming from: `corporate_private.disclosure_acknowledgements`
- **Unique Constraints:** `disclosures_company_id_version_key`: `UNIQUE (company_id, version)`
- **Check Constraints:** `disclosures_body_check`: `CHECK (((char_length(btrim(body)) >= 10) AND (char_length(btrim(body)) <= 20000)))`; `disclosures_title_check`: `CHECK (((char_length(btrim(title)) >= 2) AND (char_length(btrim(title)) <= 160)))`; `disclosures_version_check`: `CHECK ((version > 0))`
- **Indexes (3):** `corporate_disclosure_publisher_idx`, `disclosures_company_id_version_key` (UNIQUE), `disclosures_pkey` (PK)
- **Triggers (1):** `corporate_activity_disclosures` -> `corporate_private.audit_workspace_activity()`
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **INTERNAL_INFRASTRUCTURE / KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `company_id` | `uuid` | NO | `—` | FK, PK, UNIQUE | `corporate_private.companies(company_id)` | Authoritative Safety Guard corporate tenant UUID (= shops.id) |
| `id` | `uuid` | NO | `gen_random_uuid()` | PK | — | Primary record UUID identifier |
| `version` | `integer` | NO | `—` | CHECK, UNIQUE | — | Domain attribute `version` on `corporate_private.disclosures` |
| `title` | `text` | NO | `—` | CHECK | — | Domain attribute `title` on `corporate_private.disclosures` |
| `body` | `text` | NO | `—` | CHECK | — | Domain attribute `body` on `corporate_private.disclosures` |
| `published_by` | `uuid` | NO | `—` | FK | `auth.users(id)` | Domain attribute `published_by` on `corporate_private.disclosures` |
| `published_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |

#### `corporate_private.enrollment_reservations`

- **Business Purpose:** Time-bound 1-seat quota locks preventing race-condition over-allocation during enrollment.
- **Product Ownership:** Safety Guard (Corporate MDM) | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `32768` bytes
- **RLS Enabled:** `true` | **Client Grants:** Zero client table grants (private/RPC-only) | **RLS Policies (0):** None — deny-by-default private schema
- **Tenant Isolation Mechanism:** `company_id` scoped via `has_company_permission()` / platform reviewer checks
- **Primary Key:** `enrollment_reservations_pkey`: `PRIMARY KEY (company_id, asset_id)`
- **Foreign Keys (2 outgoing / 0 incoming):** Outgoing: `enrollment_reservations_company_id_asset_id_fkey`: `FOREIGN KEY (company_id, asset_id) REFERENCES corporate_assets(company_id, id)` (ON DELETE NO ACTION); `enrollment_reservations_requested_by_fkey`: `FOREIGN KEY (requested_by) REFERENCES auth.users(id)` (ON DELETE NO ACTION) | Incoming from: None
- **Unique Constraints:** `enrollment_reservations_id_key`: `UNIQUE (id)`
- **Check Constraints:** `enrollment_reservations_check`: `CHECK ((expires_at > created_at))`
- **Indexes (4):** `corporate_enrollment_reservations_actor_idx`, `corporate_enrollment_reservations_expiry_idx`, `enrollment_reservations_id_key` (UNIQUE), `enrollment_reservations_pkey` (PK)
- **Triggers (0):** None
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **INTERNAL_INFRASTRUCTURE / KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `company_id` | `uuid` | NO | `—` | FK, PK | `corporate_assets(company_id, id)` | Authoritative Safety Guard corporate tenant UUID (= shops.id) |
| `asset_id` | `uuid` | NO | `—` | FK, PK | `corporate_assets(company_id, id)` | Domain attribute `asset_id` on `corporate_private.enrollment_reservations` |
| `id` | `uuid` | NO | `gen_random_uuid()` | UNIQUE | — | Primary record UUID identifier |
| `requested_by` | `uuid` | NO | `—` | FK | `auth.users(id)` | Domain attribute `requested_by` on `corporate_private.enrollment_reservations` |
| `created_at` | `timestamp with time zone` | NO | `now()` | CHECK | — | Timestamp with time zone (lifecycle / audit timing) |
| `expires_at` | `timestamp with time zone` | NO | `—` | CHECK | — | Timestamp with time zone (lifecycle / audit timing) |

#### `corporate_private.fleet_reports`

- **Business Purpose:** Generated periodic corporate fleet health and compliance report payloads.
- **Product Ownership:** Safety Guard (Corporate MDM) | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `16384` bytes
- **RLS Enabled:** `true` | **Client Grants:** Zero client table grants (private/RPC-only) | **RLS Policies (0):** None — deny-by-default private schema
- **Tenant Isolation Mechanism:** `company_id` scoped via `has_company_permission()` / platform reviewer checks
- **Primary Key:** `fleet_reports_pkey`: `PRIMARY KEY (company_id, generated_at)`
- **Foreign Keys (1 outgoing / 0 incoming):** Outgoing: `fleet_reports_company_id_fkey`: `FOREIGN KEY (company_id) REFERENCES corporate_private.companies(company_id) ON DELETE CASCADE` (ON DELETE CASCADE) | Incoming from: None
- **Unique Constraints:** None
- **Check Constraints:** None
- **Indexes (1):** `fleet_reports_pkey` (PK)
- **Triggers (0):** None
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **INTERNAL_INFRASTRUCTURE / KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `company_id` | `uuid` | NO | `—` | FK, PK | `corporate_private.companies(company_id)` | Authoritative Safety Guard corporate tenant UUID (= shops.id) |
| `generated_at` | `timestamp with time zone` | NO | `—` | PK | — | Timestamp with time zone (lifecycle / audit timing) |
| `metrics` | `jsonb` | NO | `—` | — | — | Structured JSONB metadata / payload document |

#### `corporate_private.license_allocations`

- **Business Purpose:** Seat allocations granted to companies with expiry dates and revision locking.
- **Product Ownership:** Safety Guard (Corporate MDM) | **Owner:** `postgres` | **Est. Live Rows:** `2` *(pg_stat_user_tables estimate)* | **Disk Size:** `65536` bytes
- **RLS Enabled:** `true` | **Client Grants:** Zero client table grants (private/RPC-only) | **RLS Policies (0):** None — deny-by-default private schema
- **Tenant Isolation Mechanism:** `company_id` scoped via `has_company_permission()` / platform reviewer checks
- **Primary Key:** `license_allocations_pkey`: `PRIMARY KEY (id)`
- **Foreign Keys (2 outgoing / 2 incoming):** Outgoing: `license_allocations_allocated_by_fkey`: `FOREIGN KEY (allocated_by) REFERENCES auth.users(id)` (ON DELETE NO ACTION); `license_allocations_company_id_fkey`: `FOREIGN KEY (company_id) REFERENCES corporate_private.companies(company_id)` (ON DELETE NO ACTION) | Incoming from: `corporate_private.license_changes`, `corporate_private.seat_requests`
- **Unique Constraints:** None
- **Check Constraints:** `license_allocations_check`: `CHECK ((expires_at > allocated_at))`; `license_allocations_reason_check`: `CHECK (((char_length(btrim(reason)) >= 5) AND (char_length(btrim(reason)) <= 500)))`; `license_allocations_seats_check`: `CHECK (((seats >= 1) AND (seats <= 100000)))`; `license_allocations_term_check`: `CHECK ((term = ANY (ARRAY['custom'::text, 'monthly'::text, 'annual'::text])))`
- **Indexes (3):** `corporate_license_allocated_by_idx`, `corporate_license_company_expiry_idx`, `license_allocations_pkey` (PK)
- **Triggers (1):** `corporate_activity_allocations` -> `corporate_private.audit_workspace_activity()`
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **INTERNAL_INFRASTRUCTURE / KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | PK | — | Primary record UUID identifier |
| `company_id` | `uuid` | NO | `—` | FK | `corporate_private.companies(company_id)` | Authoritative Safety Guard corporate tenant UUID (= shops.id) |
| `allocated_by` | `uuid` | NO | `—` | FK | `auth.users(id)` | Domain attribute `allocated_by` on `corporate_private.license_allocations` |
| `seats` | `integer` | NO | `—` | CHECK | — | Domain attribute `seats` on `corporate_private.license_allocations` |
| `allocated_at` | `timestamp with time zone` | NO | `now()` | CHECK | — | Timestamp with time zone (lifecycle / audit timing) |
| `expires_at` | `timestamp with time zone` | NO | `—` | CHECK | — | Timestamp with time zone (lifecycle / audit timing) |
| `reason` | `text` | NO | `—` | CHECK | — | Domain attribute `reason` on `corporate_private.license_allocations` |
| `term` | `text` | NO | `'custom'::text` | CHECK | — | Domain attribute `term` on `corporate_private.license_allocations` |
| `revision` | `integer` | NO | `1` | — | — | Domain attribute `revision` on `corporate_private.license_allocations` |

#### `corporate_private.license_changes`

- **Business Purpose:** Audit log of seat quota extensions/adjustments per allocation.
- **Product Ownership:** Safety Guard (Corporate MDM) | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `24576` bytes
- **RLS Enabled:** `true` | **Client Grants:** Zero client table grants (private/RPC-only) | **RLS Policies (0):** None — deny-by-default private schema
- **Tenant Isolation Mechanism:** `company_id` scoped via `has_company_permission()` / platform reviewer checks
- **Primary Key:** `license_changes_pkey`: `PRIMARY KEY (id)`
- **Foreign Keys (2 outgoing / 0 incoming):** Outgoing: `license_changes_actor_id_fkey`: `FOREIGN KEY (actor_id) REFERENCES auth.users(id)` (ON DELETE NO ACTION); `license_changes_allocation_id_fkey`: `FOREIGN KEY (allocation_id) REFERENCES corporate_private.license_allocations(id)` (ON DELETE NO ACTION) | Incoming from: None
- **Unique Constraints:** None
- **Check Constraints:** `license_changes_reason_check`: `CHECK (((length(btrim(reason)) >= 5) AND (length(btrim(reason)) <= 500)))`
- **Indexes (2):** `license_changes_history`, `license_changes_pkey` (PK)
- **Triggers (0):** None
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **INTERNAL_INFRASTRUCTURE / KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | PK | — | Primary record UUID identifier |
| `allocation_id` | `uuid` | NO | `—` | FK | `corporate_private.license_allocations(id)` | Domain attribute `allocation_id` on `corporate_private.license_changes` |
| `actor_id` | `uuid` | NO | `—` | FK | `auth.users(id)` | Authenticated auth.users UUID of actor/creator |
| `changed_at` | `timestamp with time zone` | NO | `clock_timestamp()` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `previous_seats` | `integer` | NO | `—` | — | — | Domain attribute `previous_seats` on `corporate_private.license_changes` |
| `seats` | `integer` | NO | `—` | — | — | Domain attribute `seats` on `corporate_private.license_changes` |
| `previous_expiry` | `timestamp with time zone` | NO | `—` | — | — | Domain attribute `previous_expiry` on `corporate_private.license_changes` |
| `expires_at` | `timestamp with time zone` | NO | `—` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `reason` | `text` | NO | `—` | CHECK | — | Domain attribute `reason` on `corporate_private.license_changes` |

#### `corporate_private.managed_app_intents`

- **Business Purpose:** Company-scoped app deployment intents (install/block) synced to managed devices.
- **Product Ownership:** Safety Guard (Corporate MDM) | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `24576` bytes
- **RLS Enabled:** `true` | **Client Grants:** Zero client table grants (private/RPC-only) | **RLS Policies (0):** None — deny-by-default private schema
- **Tenant Isolation Mechanism:** `company_id` scoped via `has_company_permission()` / platform reviewer checks
- **Primary Key:** `managed_app_intents_pkey`: `PRIMARY KEY (company_id, package_name)`
- **Foreign Keys (2 outgoing / 1 incoming):** Outgoing: `managed_app_intents_company_id_fkey`: `FOREIGN KEY (company_id) REFERENCES corporate_private.companies(company_id)` (ON DELETE NO ACTION); `managed_app_intents_requested_by_fkey`: `FOREIGN KEY (requested_by) REFERENCES auth.users(id)` (ON DELETE NO ACTION) | Incoming from: `corporate_private.app_observations`
- **Unique Constraints:** None
- **Check Constraints:** `managed_app_intents_package_name_check`: `CHECK (((char_length(package_name) <= 200) AND (package_name ~ '^[a-zA-Z][a-zA-Z0-9_]*([.][a-zA-Z][a-zA-Z0-9_]*)+$'::text)))`; `managed_app_intents_requested_action_check`: `CHECK ((requested_action = ANY (ARRAY['install'::text, 'remove'::text])))`
- **Indexes (2):** `corporate_managed_app_intent_actor_idx`, `managed_app_intents_pkey` (PK)
- **Triggers (0):** None
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **INTERNAL_INFRASTRUCTURE / KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `company_id` | `uuid` | NO | `—` | FK, PK | `corporate_private.companies(company_id)` | Authoritative Safety Guard corporate tenant UUID (= shops.id) |
| `package_name` | `text` | NO | `—` | CHECK, PK | — | Domain attribute `package_name` on `corporate_private.managed_app_intents` |
| `requested_action` | `text` | NO | `—` | CHECK | — | Domain attribute `requested_action` on `corporate_private.managed_app_intents` |
| `requested_by` | `uuid` | NO | `—` | FK | `auth.users(id)` | Domain attribute `requested_by` on `corporate_private.managed_app_intents` |
| `requested_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |

#### `corporate_private.memberships`

- **Business Purpose:** Corporate SaaS user memberships binding auth.users(actor_id) to companies with role, optional branch/department scope, and revocation timestamp.
- **Product Ownership:** Safety Guard (Corporate MDM) | **Owner:** `postgres` | **Est. Live Rows:** `1` *(pg_stat_user_tables estimate)* | **Disk Size:** `49152` bytes
- **RLS Enabled:** `true` | **Client Grants:** Zero client table grants (private/RPC-only) | **RLS Policies (0):** None — deny-by-default private schema
- **Tenant Isolation Mechanism:** `company_id` scoped via `has_company_permission()` / platform reviewer checks
- **Primary Key:** `memberships_pkey`: `PRIMARY KEY (company_id, actor_id)`
- **Foreign Keys (4 outgoing / 0 incoming):** Outgoing: `memberships_actor_id_fkey`: `FOREIGN KEY (actor_id) REFERENCES auth.users(id)` (ON DELETE NO ACTION); `memberships_company_id_directory_branch_fkey`: `FOREIGN KEY (company_id, directory_branch) REFERENCES corporate_branches(company_id, id)` (ON DELETE NO ACTION); `memberships_company_id_directory_department_fkey`: `FOREIGN KEY (company_id, directory_department) REFERENCES corporate_departments(company_id, id)` (ON DELETE NO ACTION); `memberships_company_id_fkey`: `FOREIGN KEY (company_id) REFERENCES corporate_private.companies(company_id)` (ON DELETE NO ACTION) | Incoming from: None
- **Unique Constraints:** None
- **Check Constraints:** `memberships_check`: `CHECK ((num_nonnulls(directory_branch, directory_department) <= 1))`; `memberships_role_check`: `CHECK ((role = ANY (ARRAY['company_owner'::text, 'company_admin'::text, 'it_admin'::text, 'hr_manager'::text, 'asset_manager'::text, 'auditor'::text, 'viewer'::text])))`
- **Indexes (2):** `corporate_memberships_actor_idx`, `memberships_pkey` (PK)
- **Triggers (1):** `clear_directory_scope` -> `corporate_private.clear_directory_scope()`
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **INTERNAL_INFRASTRUCTURE / KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `company_id` | `uuid` | NO | `—` | FK, PK | `corporate_branches(company_id, id)`; `corporate_departments(company_id, id)`; `corporate_private.companies(company_id)` | Authoritative Safety Guard corporate tenant UUID (= shops.id) |
| `actor_id` | `uuid` | NO | `—` | FK, PK | `auth.users(id)` | Authenticated auth.users UUID of actor/creator |
| `role` | `text` | NO | `—` | CHECK | — | Lifecycle state / role discriminator |
| `revoked_at` | `timestamp with time zone` | YES | `—` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `directory_branch` | `uuid` | YES | `—` | CHECK, FK | `corporate_branches(company_id, id)` | Domain attribute `directory_branch` on `corporate_private.memberships` |
| `directory_department` | `uuid` | YES | `—` | CHECK, FK | `corporate_departments(company_id, id)` | Domain attribute `directory_department` on `corporate_private.memberships` |

#### `corporate_private.onboarding_progress`

- **Business Purpose:** Per-company checklist completion state for corporate setup wizard.
- **Product Ownership:** Safety Guard (Corporate MDM) | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `16384` bytes
- **RLS Enabled:** `true` | **Client Grants:** Zero client table grants (private/RPC-only) | **RLS Policies (0):** None — deny-by-default private schema
- **Tenant Isolation Mechanism:** `company_id` scoped via `has_company_permission()` / platform reviewer checks
- **Primary Key:** `onboarding_progress_pkey`: `PRIMARY KEY (company_id)`
- **Foreign Keys (1 outgoing / 0 incoming):** Outgoing: `onboarding_progress_company_id_fkey`: `FOREIGN KEY (company_id) REFERENCES corporate_private.companies(company_id)` (ON DELETE NO ACTION) | Incoming from: None
- **Unique Constraints:** None
- **Check Constraints:** `onboarding_progress_current_step_check`: `CHECK ((current_step = ANY (ARRAY['profile'::text, 'organization'::text, 'people'::text, 'assets'::text, 'disclosure'::text, 'review'::text])))`
- **Indexes (1):** `onboarding_progress_pkey` (PK)
- **Triggers (0):** None
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **INTERNAL_INFRASTRUCTURE / KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `company_id` | `uuid` | NO | `—` | FK, PK | `corporate_private.companies(company_id)` | Authoritative Safety Guard corporate tenant UUID (= shops.id) |
| `current_step` | `text` | NO | `—` | CHECK | — | Domain attribute `current_step` on `corporate_private.onboarding_progress` |
| `updated_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `completed_at` | `timestamp with time zone` | YES | `—` | — | — | Timestamp with time zone (lifecycle / audit timing) |

#### `corporate_private.policy_versions`

- **Business Purpose:** Versioned JSON corporate MDM policies published inside SaaS schema.
- **Product Ownership:** Safety Guard (Corporate MDM) | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `24576` bytes
- **RLS Enabled:** `true` | **Client Grants:** Zero client table grants (private/RPC-only) | **RLS Policies (0):** None — deny-by-default private schema
- **Tenant Isolation Mechanism:** `company_id` scoped via `has_company_permission()` / platform reviewer checks
- **Primary Key:** `policy_versions_pkey`: `PRIMARY KEY (company_id, id)`
- **Foreign Keys (2 outgoing / 1 incoming):** Outgoing: `policy_versions_company_id_fkey`: `FOREIGN KEY (company_id) REFERENCES corporate_private.companies(company_id)` (ON DELETE NO ACTION); `policy_versions_published_by_fkey`: `FOREIGN KEY (published_by) REFERENCES auth.users(id)` (ON DELETE NO ACTION) | Incoming from: `corporate_private.device_policy_receipts`
- **Unique Constraints:** `policy_versions_company_id_version_key`: `UNIQUE (company_id, version)`
- **Check Constraints:** `policy_versions_version_check`: `CHECK ((version > 0))`
- **Indexes (3):** `corporate_policy_publisher_idx`, `policy_versions_company_id_version_key` (UNIQUE), `policy_versions_pkey` (PK)
- **Triggers (0):** None
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **INTERNAL_INFRASTRUCTURE / KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `company_id` | `uuid` | NO | `—` | FK, PK, UNIQUE | `corporate_private.companies(company_id)` | Authoritative Safety Guard corporate tenant UUID (= shops.id) |
| `id` | `uuid` | NO | `gen_random_uuid()` | PK | — | Primary record UUID identifier |
| `version` | `integer` | NO | `—` | CHECK, UNIQUE | — | Domain attribute `version` on `corporate_private.policy_versions` |
| `screen_capture_disabled` | `boolean` | NO | `false` | — | — | Domain attribute `screen_capture_disabled` on `corporate_private.policy_versions` |
| `camera_disabled` | `boolean` | NO | `false` | — | — | Domain attribute `camera_disabled` on `corporate_private.policy_versions` |
| `published_by` | `uuid` | NO | `—` | FK | `auth.users(id)` | Domain attribute `published_by` on `corporate_private.policy_versions` |
| `published_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |

#### `corporate_private.registration_acceptances`

- **Business Purpose:** Clickwrap platform/corporate agreement acceptances during company registration.
- **Product Ownership:** Safety Guard (Corporate MDM) | **Owner:** `postgres` | **Est. Live Rows:** `1` *(pg_stat_user_tables estimate)* | **Disk Size:** `49152` bytes
- **RLS Enabled:** `true` | **Client Grants:** Zero client table grants (private/RPC-only) | **RLS Policies (0):** None — deny-by-default private schema
- **Tenant Isolation Mechanism:** `company_id` scoped via `has_company_permission()` / platform reviewer checks
- **Primary Key:** `registration_acceptances_pkey`: `PRIMARY KEY (id)`
- **Foreign Keys (2 outgoing / 0 incoming):** Outgoing: `registration_acceptances_actor_id_fkey`: `FOREIGN KEY (actor_id) REFERENCES auth.users(id)` (ON DELETE NO ACTION); `registration_acceptances_application_id_fkey`: `FOREIGN KEY (application_id) REFERENCES corporate_private.company_applications(id) ON DELETE CASCADE` (ON DELETE CASCADE) | Incoming from: None
- **Unique Constraints:** None
- **Check Constraints:** None
- **Indexes (2):** `registration_acceptance_history`, `registration_acceptances_pkey` (PK)
- **Triggers (0):** None
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **INTERNAL_INFRASTRUCTURE / KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | PK | — | Primary record UUID identifier |
| `application_id` | `uuid` | NO | `—` | FK | `corporate_private.company_applications(id)` | Domain attribute `application_id` on `corporate_private.registration_acceptances` |
| `actor_id` | `uuid` | NO | `—` | FK | `auth.users(id)` | Authenticated auth.users UUID of actor/creator |
| `accepted_at` | `timestamp with time zone` | NO | `clock_timestamp()` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `documents` | `jsonb` | NO | `—` | — | — | Structured JSONB metadata / payload document |

#### `corporate_private.registration_documents`

- **Business Purpose:** Supporting verification documents uploaded by corporate applicants to private storage.
- **Product Ownership:** Safety Guard (Corporate MDM) | **Owner:** `postgres` | **Est. Live Rows:** `7` *(pg_stat_user_tables estimate)* | **Disk Size:** `32768` bytes
- **RLS Enabled:** `true` | **Client Grants:** Zero client table grants (private/RPC-only) | **RLS Policies (0):** None — deny-by-default private schema
- **Tenant Isolation Mechanism:** `company_id` scoped via `has_company_permission()` / platform reviewer checks
- **Primary Key:** `registration_documents_pkey`: `PRIMARY KEY (kind, version)`
- **Foreign Keys (0 outgoing / 0 incoming):** Outgoing: None | Incoming from: None
- **Unique Constraints:** None
- **Check Constraints:** `registration_documents_version_check`: `CHECK ((version > 0))`
- **Indexes (1):** `registration_documents_pkey` (PK)
- **Triggers (0):** None
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **INTERNAL_INFRASTRUCTURE / KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `kind` | `text` | NO | `—` | PK | — | Domain attribute `kind` on `corporate_private.registration_documents` |
| `version` | `integer` | NO | `—` | CHECK, PK | — | Domain attribute `version` on `corporate_private.registration_documents` |
| `title` | `text` | NO | `—` | — | — | Domain attribute `title` on `corporate_private.registration_documents` |
| `body` | `text` | NO | `—` | — | — | Domain attribute `body` on `corporate_private.registration_documents` |

#### `corporate_private.report_schedules`

- **Business Purpose:** Recurring fleet compliance report schedules (15-min pg_cron trigger).
- **Product Ownership:** Safety Guard (Corporate MDM) | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `24576` bytes
- **RLS Enabled:** `true` | **Client Grants:** Zero client table grants (private/RPC-only) | **RLS Policies (0):** None — deny-by-default private schema
- **Tenant Isolation Mechanism:** `company_id` scoped via `has_company_permission()` / platform reviewer checks
- **Primary Key:** `report_schedules_pkey`: `PRIMARY KEY (company_id)`
- **Foreign Keys (1 outgoing / 0 incoming):** Outgoing: `report_schedules_company_id_fkey`: `FOREIGN KEY (company_id) REFERENCES corporate_private.companies(company_id) ON DELETE CASCADE` (ON DELETE CASCADE) | Incoming from: None
- **Unique Constraints:** None
- **Check Constraints:** `report_schedules_cadence_check`: `CHECK ((cadence = ANY (ARRAY['daily'::text, 'weekly'::text, 'off'::text])))`
- **Indexes (2):** `corporate_report_due`, `report_schedules_pkey` (PK)
- **Triggers (0):** None
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **INTERNAL_INFRASTRUCTURE / KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `company_id` | `uuid` | NO | `—` | FK, PK | `corporate_private.companies(company_id)` | Authoritative Safety Guard corporate tenant UUID (= shops.id) |
| `cadence` | `text` | NO | `—` | CHECK | — | Domain attribute `cadence` on `corporate_private.report_schedules` |
| `next_run` | `timestamp with time zone` | YES | `—` | — | — | Domain attribute `next_run` on `corporate_private.report_schedules` |

#### `corporate_private.role_permissions`

- **Business Purpose:** Static RBAC matrix (48 rows) mapping 7 corporate roles to granular corporate permissions.
- **Product Ownership:** Safety Guard (Corporate MDM) | **Owner:** `postgres` | **Est. Live Rows:** `48` *(pg_stat_user_tables estimate)* | **Disk Size:** `32768` bytes
- **RLS Enabled:** `true` | **Client Grants:** Zero client table grants (private/RPC-only) | **RLS Policies (0):** None — deny-by-default private schema
- **Tenant Isolation Mechanism:** `company_id` scoped via `has_company_permission()` / platform reviewer checks
- **Primary Key:** `role_permissions_pkey`: `PRIMARY KEY (role, permission)`
- **Foreign Keys (0 outgoing / 0 incoming):** Outgoing: None | Incoming from: None
- **Unique Constraints:** None
- **Check Constraints:** None
- **Indexes (1):** `role_permissions_pkey` (PK)
- **Triggers (0):** None
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **INTERNAL_INFRASTRUCTURE / KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `role` | `text` | NO | `—` | PK | — | Lifecycle state / role discriminator |
| `permission` | `text` | NO | `—` | PK | — | Domain attribute `permission` on `corporate_private.role_permissions` |

#### `corporate_private.seat_requests`

- **Business Purpose:** Company-submitted requests for additional MDM license seats.
- **Product Ownership:** Safety Guard (Corporate MDM) | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `32768` bytes
- **RLS Enabled:** `true` | **Client Grants:** Zero client table grants (private/RPC-only) | **RLS Policies (0):** None — deny-by-default private schema
- **Tenant Isolation Mechanism:** `company_id` scoped via `has_company_permission()` / platform reviewer checks
- **Primary Key:** `seat_requests_pkey`: `PRIMARY KEY (id)`
- **Foreign Keys (4 outgoing / 0 incoming):** Outgoing: `seat_requests_allocation_id_fkey`: `FOREIGN KEY (allocation_id) REFERENCES corporate_private.license_allocations(id)` (ON DELETE NO ACTION); `seat_requests_company_id_fkey`: `FOREIGN KEY (company_id) REFERENCES corporate_private.companies(company_id) ON DELETE CASCADE` (ON DELETE CASCADE); `seat_requests_requested_by_fkey`: `FOREIGN KEY (requested_by) REFERENCES auth.users(id)` (ON DELETE NO ACTION); `seat_requests_reviewed_by_fkey`: `FOREIGN KEY (reviewed_by) REFERENCES auth.users(id)` (ON DELETE NO ACTION) | Incoming from: None
- **Unique Constraints:** None
- **Check Constraints:** `seat_requests_reason_check`: `CHECK (((length(btrim(reason)) >= 5) AND (length(btrim(reason)) <= 500)))`; `seat_requests_seats_check`: `CHECK (((seats >= 1) AND (seats <= 100000)))`; `seat_requests_state_check`: `CHECK ((state = ANY (ARRAY['pending'::text, 'approved'::text, 'declined'::text])))`
- **Indexes (3):** `corporate_pending_seats` (UNIQUE), `corporate_seat_requests_history`, `seat_requests_pkey` (PK)
- **Triggers (0):** None
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **INTERNAL_INFRASTRUCTURE / KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | PK | — | Primary record UUID identifier |
| `company_id` | `uuid` | NO | `—` | FK | `corporate_private.companies(company_id)` | Authoritative Safety Guard corporate tenant UUID (= shops.id) |
| `requested_by` | `uuid` | NO | `—` | FK | `auth.users(id)` | Domain attribute `requested_by` on `corporate_private.seat_requests` |
| `seats` | `integer` | NO | `—` | CHECK | — | Domain attribute `seats` on `corporate_private.seat_requests` |
| `reason` | `text` | NO | `—` | CHECK | — | Domain attribute `reason` on `corporate_private.seat_requests` |
| `created_at` | `timestamp with time zone` | NO | `clock_timestamp()` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `state` | `text` | NO | `'pending'::text` | CHECK | — | Lifecycle state / role discriminator |
| `reviewed_by` | `uuid` | YES | `—` | FK | `auth.users(id)` | Domain attribute `reviewed_by` on `corporate_private.seat_requests` |
| `reviewed_at` | `timestamp with time zone` | YES | `—` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `response` | `text` | YES | `—` | — | — | Domain attribute `response` on `corporate_private.seat_requests` |
| `allocation_id` | `uuid` | YES | `—` | FK | `corporate_private.license_allocations(id)` | Domain attribute `allocation_id` on `corporate_private.seat_requests` |

#### `corporate_private.support_case_messages`

- **Business Purpose:** Threaded messages on corporate support cases between company admins and platform reviewers.
- **Product Ownership:** Safety Guard (Corporate MDM) | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `24576` bytes
- **RLS Enabled:** `true` | **Client Grants:** Zero client table grants (private/RPC-only) | **RLS Policies (0):** None — deny-by-default private schema
- **Tenant Isolation Mechanism:** `company_id` scoped via `has_company_permission()` / platform reviewer checks
- **Primary Key:** `support_case_messages_pkey`: `PRIMARY KEY (company_id, case_id, id)`
- **Foreign Keys (2 outgoing / 0 incoming):** Outgoing: `support_case_messages_actor_id_fkey`: `FOREIGN KEY (actor_id) REFERENCES auth.users(id)` (ON DELETE NO ACTION); `support_case_messages_company_id_case_id_fkey`: `FOREIGN KEY (company_id, case_id) REFERENCES corporate_private.support_cases(company_id, id)` (ON DELETE NO ACTION) | Incoming from: None
- **Unique Constraints:** None
- **Check Constraints:** `support_case_messages_author_scope_check`: `CHECK ((author_scope = ANY (ARRAY['company'::text, 'platform'::text])))`; `support_case_messages_body_check`: `CHECK (((char_length(btrim(body)) >= 5) AND (char_length(btrim(body)) <= 4000)))`
- **Indexes (2):** `corporate_support_messages_actor_idx`, `support_case_messages_pkey` (PK)
- **Triggers (0):** None
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **INTERNAL_INFRASTRUCTURE / KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `company_id` | `uuid` | NO | `—` | FK, PK | `corporate_private.support_cases(company_id, id)` | Authoritative Safety Guard corporate tenant UUID (= shops.id) |
| `case_id` | `uuid` | NO | `—` | FK, PK | `corporate_private.support_cases(company_id, id)` | Domain attribute `case_id` on `corporate_private.support_case_messages` |
| `id` | `uuid` | NO | `gen_random_uuid()` | PK | — | Primary record UUID identifier |
| `actor_id` | `uuid` | NO | `—` | FK | `auth.users(id)` | Authenticated auth.users UUID of actor/creator |
| `author_scope` | `text` | NO | `—` | CHECK | — | Domain attribute `author_scope` on `corporate_private.support_case_messages` |
| `body` | `text` | NO | `—` | CHECK | — | Domain attribute `body` on `corporate_private.support_case_messages` |
| `sent_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |

#### `corporate_private.support_cases`

- **Business Purpose:** Tenant-to-Platform Super Admin support ticket headers.
- **Product Ownership:** Safety Guard (Corporate MDM) | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `32768` bytes
- **RLS Enabled:** `true` | **Client Grants:** Zero client table grants (private/RPC-only) | **RLS Policies (0):** None — deny-by-default private schema
- **Tenant Isolation Mechanism:** `company_id` scoped via `has_company_permission()` / platform reviewer checks
- **Primary Key:** `support_cases_pkey`: `PRIMARY KEY (company_id, id)`
- **Foreign Keys (3 outgoing / 1 incoming):** Outgoing: `support_cases_company_id_fkey`: `FOREIGN KEY (company_id) REFERENCES corporate_private.companies(company_id)` (ON DELETE NO ACTION); `support_cases_created_by_fkey`: `FOREIGN KEY (created_by) REFERENCES auth.users(id)` (ON DELETE NO ACTION); `support_cases_diagnostic_actor_fkey`: `FOREIGN KEY (diagnostic_actor) REFERENCES auth.users(id)` (ON DELETE NO ACTION) | Incoming from: `corporate_private.support_case_messages`
- **Unique Constraints:** None
- **Check Constraints:** `support_cases_state_check`: `CHECK ((state = ANY (ARRAY['open'::text, 'resolved'::text])))`; `support_cases_subject_check`: `CHECK (((char_length(btrim(subject)) >= 5) AND (char_length(btrim(subject)) <= 140)))`
- **Indexes (3):** `corporate_support_cases_actor_idx`, `corporate_support_cases_updated_idx`, `support_cases_pkey` (PK)
- **Triggers (0):** None
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **INTERNAL_INFRASTRUCTURE / KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `company_id` | `uuid` | NO | `—` | FK, PK | `corporate_private.companies(company_id)` | Authoritative Safety Guard corporate tenant UUID (= shops.id) |
| `id` | `uuid` | NO | `gen_random_uuid()` | PK | — | Primary record UUID identifier |
| `created_by` | `uuid` | NO | `—` | FK | `auth.users(id)` | Authenticated auth.users UUID of actor/creator |
| `subject` | `text` | NO | `—` | CHECK | — | Domain attribute `subject` on `corporate_private.support_cases` |
| `state` | `text` | NO | `'open'::text` | CHECK | — | Lifecycle state / role discriminator |
| `updated_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `diagnostic_actor` | `uuid` | YES | `—` | FK | `auth.users(id)` | Domain attribute `diagnostic_actor` on `corporate_private.support_cases` |
| `diagnostic_approved` | `boolean` | NO | `false` | — | — | Domain attribute `diagnostic_approved` on `corporate_private.support_cases` |
| `diagnostic_until` | `timestamp with time zone` | YES | `—` | — | — | Domain attribute `diagnostic_until` on `corporate_private.support_cases` |

#### `corporate_private.workspace_activity`

- **Business Purpose:** Cursor-paginated corporate audit/activity feed populated by triggers across corporate tables.
- **Product Ownership:** Safety Guard (Corporate MDM) | **Owner:** `postgres` | **Est. Live Rows:** `2` *(pg_stat_user_tables estimate)* | **Disk Size:** `49152` bytes
- **RLS Enabled:** `true` | **Client Grants:** Zero client table grants (private/RPC-only) | **RLS Policies (0):** None — deny-by-default private schema
- **Tenant Isolation Mechanism:** `company_id` scoped via `has_company_permission()` / platform reviewer checks
- **Primary Key:** `workspace_activity_pkey`: `PRIMARY KEY (company_id, id)`
- **Foreign Keys (1 outgoing / 0 incoming):** Outgoing: `workspace_activity_company_id_fkey`: `FOREIGN KEY (company_id) REFERENCES corporate_private.companies(company_id)` (ON DELETE NO ACTION) | Incoming from: None
- **Unique Constraints:** None
- **Check Constraints:** None
- **Indexes (2):** `corporate_workspace_activity_page_idx`, `workspace_activity_pkey` (PK)
- **Triggers (0):** None
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **INTERNAL_INFRASTRUCTURE / KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `company_id` | `uuid` | NO | `—` | FK, PK | `corporate_private.companies(company_id)` | Authoritative Safety Guard corporate tenant UUID (= shops.id) |
| `id` | `uuid` | NO | `gen_random_uuid()` | PK | — | Primary record UUID identifier |
| `actor_id` | `uuid` | YES | `—` | — | — | Authenticated auth.users UUID of actor/creator |
| `resource_id` | `uuid` | YES | `—` | — | — | Domain attribute `resource_id` on `corporate_private.workspace_activity` |
| `action` | `text` | NO | `—` | — | — | Domain attribute `action` on `corporate_private.workspace_activity` |
| `occurred_at` | `timestamp with time zone` | NO | `clock_timestamp()` | — | — | Timestamp with time zone (lifecycle / audit timing) |

### 3.4 Schema: fg_private (2 Tables)

Contains **2** application tables.

#### `fg_private.fg_device_tokens`

- **Business Purpose:** SHA-256 hashed bearer tokens authenticating enrolled Family Guard Android devices.
- **Product Ownership:** Family Guard | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `32768` bytes
- **RLS Enabled:** `true` | **Client Grants:** Zero client table grants (private/RPC-only) | **RLS Policies (0):** None — deny-by-default private schema
- **Tenant Isolation Mechanism:** `family_id` scoped via `is_family_member()` / `is_family_guardian()`
- **Primary Key:** `fg_device_tokens_pkey`: `PRIMARY KEY (device_id)`
- **Foreign Keys (2 outgoing / 0 incoming):** Outgoing: `fg_device_tokens_family_id_device_id_fkey`: `FOREIGN KEY (family_id, device_id) REFERENCES fg_devices(family_id, id) ON DELETE RESTRICT` (ON DELETE RESTRICT); `fg_device_tokens_family_id_fkey`: `FOREIGN KEY (family_id) REFERENCES fg_families(id) ON DELETE RESTRICT` (ON DELETE RESTRICT) | Incoming from: None
- **Unique Constraints:** `fg_device_tokens_token_sha256_key`: `UNIQUE (token_sha256)`
- **Check Constraints:** `fg_device_tokens_token_sha256_check`: `CHECK ((token_sha256 ~ '^[a-f0-9]{64}$'::text))`
- **Indexes (3):** `fg_device_tokens_family_device_idx`, `fg_device_tokens_pkey` (PK), `fg_device_tokens_token_sha256_key` (UNIQUE)
- **Triggers (0):** None
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **INTERNAL_INFRASTRUCTURE / KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `device_id` | `uuid` | NO | `—` | FK, PK | `fg_devices(family_id, id)` | Domain attribute `device_id` on `fg_private.fg_device_tokens` |
| `family_id` | `uuid` | NO | `—` | FK | `fg_devices(family_id, id)`; `fg_families(id)` | Family Guard tenant UUID |
| `token_sha256` | `text` | NO | `—` | CHECK, UNIQUE | — | Cryptographic SHA-256 hash/digest (no plaintext token stored) |
| `created_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `revoked_at` | `timestamp with time zone` | YES | `—` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `last_used_at` | `timestamp with time zone` | YES | `—` | — | — | Timestamp with time zone (lifecycle / audit timing) |

#### `fg_private.fg_invitations`

- **Business Purpose:** Single-use SHA-256 hashed pairing codes for binding a Family Guard child/member handset.
- **Product Ownership:** Family Guard | **Owner:** `postgres` | **Est. Live Rows:** `0` *(pg_stat_user_tables estimate)* | **Disk Size:** `32768` bytes
- **RLS Enabled:** `true` | **Client Grants:** Zero client table grants (private/RPC-only) | **RLS Policies (0):** None — deny-by-default private schema
- **Tenant Isolation Mechanism:** `family_id` scoped via `is_family_member()` / `is_family_guardian()`
- **Primary Key:** `fg_invitations_pkey`: `PRIMARY KEY (id)`
- **Foreign Keys (2 outgoing / 0 incoming):** Outgoing: `fg_invitations_family_id_fkey`: `FOREIGN KEY (family_id) REFERENCES fg_families(id) ON DELETE RESTRICT` (ON DELETE RESTRICT); `fg_invitations_family_id_member_id_fkey`: `FOREIGN KEY (family_id, member_id) REFERENCES fg_members(family_id, id) ON DELETE RESTRICT` (ON DELETE RESTRICT) | Incoming from: None
- **Unique Constraints:** `fg_invitations_token_sha256_key`: `UNIQUE (token_sha256)`
- **Check Constraints:** `fg_invitations_intended_role_check`: `CHECK ((intended_role = ANY (ARRAY['guardian'::text, 'adult'::text, 'child'::text])))`; `fg_invitations_status_check`: `CHECK ((status = ANY (ARRAY['issued'::text, 'redeemed'::text, 'expired'::text, 'revoked'::text])))`; `fg_invitations_token_sha256_check`: `CHECK ((token_sha256 ~ '^[a-f0-9]{64}$'::text))`
- **Indexes (3):** `fg_invitations_family_member_idx`, `fg_invitations_pkey` (PK), `fg_invitations_token_sha256_key` (UNIQUE)
- **Triggers (0):** None
- **Direct App References:** Accessed via PostgreSQL SECURITY DEFINER RPCs / triggers / background jobs (see Section 7 & 12)
- **Architectural Classification:** **INTERNAL_INFRASTRUCTURE / KEEP**

| Column | Data Type | Nullable | Default | Constraints | References | Description |
|---|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | PK | — | Primary record UUID identifier |
| `family_id` | `uuid` | NO | `—` | FK | `fg_families(id)`; `fg_members(family_id, id)` | Family Guard tenant UUID |
| `member_id` | `uuid` | NO | `—` | FK | `fg_members(family_id, id)` | Domain attribute `member_id` on `fg_private.fg_invitations` |
| `token_sha256` | `text` | NO | `—` | CHECK, UNIQUE | — | Cryptographic SHA-256 hash/digest (no plaintext token stored) |
| `intended_role` | `text` | NO | `—` | CHECK | — | Domain attribute `intended_role` on `fg_private.fg_invitations` |
| `consent_notice_version` | `text` | NO | `'FG-CONSENT-v1'::text` | — | — | Domain attribute `consent_notice_version` on `fg_private.fg_invitations` |
| `status` | `text` | NO | `'issued'::text` | CHECK | — | Lifecycle state / role discriminator |
| `expires_at` | `timestamp with time zone` | NO | `(now() + '24:00:00'::interval)` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `created_by` | `uuid` | NO | `auth.uid()` | — | — | Authenticated auth.users UUID of actor/creator |
| `created_at` | `timestamp with time zone` | NO | `now()` | — | — | Timestamp with time zone (lifecycle / audit timing) |
| `redeemed_at` | `timestamp with time zone` | YES | `—` | — | — | Timestamp with time zone (lifecycle / audit timing) |

### 3.5 Supabase-Managed and Infrastructure Tables (53 Tables)

These tables belong to Supabase platform subsystems (`auth`, `storage`, `realtime`, `net`, `cron`, `vault`, `supabase_migrations`) and must never be directly altered by retail/SaaS feature migrations.

| Schema | Table | Relation Kind | Managed By | Purpose |
|---|---|---|---|---|
| `auth` | `audit_log_entries` | `base table` | Supabase / Postgres Platform | Managed platform table |
| `auth` | `custom_oauth_providers` | `base table` | Supabase / Postgres Platform | Managed platform table |
| `auth` | `flow_state` | `base table` | Supabase / Postgres Platform | Managed platform table |
| `auth` | `identities` | `base table` | Supabase / Postgres Platform | Managed platform table |
| `auth` | `instances` | `base table` | Supabase / Postgres Platform | Managed platform table |
| `auth` | `mfa_amr_claims` | `base table` | Supabase / Postgres Platform | Managed platform table |
| `auth` | `mfa_challenges` | `base table` | Supabase / Postgres Platform | Managed platform table |
| `auth` | `mfa_factors` | `base table` | Supabase / Postgres Platform | Managed platform table |
| `auth` | `mfa_recovery_code_sets` | `base table` | Supabase / Postgres Platform | Managed platform table |
| `auth` | `mfa_recovery_codes` | `base table` | Supabase / Postgres Platform | Managed platform table |
| `auth` | `oauth_authorizations` | `base table` | Supabase / Postgres Platform | Managed platform table |
| `auth` | `oauth_client_states` | `base table` | Supabase / Postgres Platform | Managed platform table |
| `auth` | `oauth_clients` | `base table` | Supabase / Postgres Platform | Managed platform table |
| `auth` | `oauth_consents` | `base table` | Supabase / Postgres Platform | Managed platform table |
| `auth` | `one_time_tokens` | `base table` | Supabase / Postgres Platform | Managed platform table |
| `auth` | `refresh_tokens` | `base table` | Supabase / Postgres Platform | Managed platform table |
| `auth` | `saml_providers` | `base table` | Supabase / Postgres Platform | Managed platform table |
| `auth` | `saml_relay_states` | `base table` | Supabase / Postgres Platform | Managed platform table |
| `auth` | `schema_migrations` | `base table` | Supabase / Postgres Platform | Managed platform table |
| `auth` | `scim_tokens` | `base table` | Supabase / Postgres Platform | Managed platform table |
| `auth` | `scim_users` | `base table` | Supabase / Postgres Platform | Managed platform table |
| `auth` | `sessions` | `base table` | Supabase / Postgres Platform | Managed platform table |
| `auth` | `sso_domains` | `base table` | Supabase / Postgres Platform | Managed platform table |
| `auth` | `sso_providers` | `base table` | Supabase / Postgres Platform | Managed platform table |
| `auth` | `users` | `base table` | Supabase / Postgres Platform | Managed platform table |
| `auth` | `webauthn_challenges` | `base table` | Supabase / Postgres Platform | Managed platform table |
| `auth` | `webauthn_credentials` | `base table` | Supabase / Postgres Platform | Managed platform table |
| `cron` | `job` | `base table` | Supabase / Postgres Platform | Managed platform table |
| `cron` | `job_run_details` | `base table` | Supabase / Postgres Platform | Managed platform table |
| `net` | `_http_response` | `base table` | Supabase / Postgres Platform | Managed platform table |
| `net` | `http_request_queue` | `base table` | Supabase / Postgres Platform | Managed platform table |
| `realtime` | `messages` | `partitioned table` | Supabase / Postgres Platform | Managed platform table |
| `realtime` | `messages_2026_12_22` | `base table` | Supabase / Postgres Platform | Managed platform table |
| `realtime` | `messages_2026_12_23` | `base table` | Supabase / Postgres Platform | Managed platform table |
| `realtime` | `messages_2026_12_24` | `base table` | Supabase / Postgres Platform | Managed platform table |
| `realtime` | `messages_2026_12_25` | `base table` | Supabase / Postgres Platform | Managed platform table |
| `realtime` | `messages_2026_12_26` | `base table` | Supabase / Postgres Platform | Managed platform table |
| `realtime` | `messages_2026_12_27` | `base table` | Supabase / Postgres Platform | Managed platform table |
| `realtime` | `messages_2026_12_28` | `base table` | Supabase / Postgres Platform | Managed platform table |
| `realtime` | `schema_migrations` | `base table` | Supabase / Postgres Platform | Managed platform table |
| `realtime` | `subscription` | `base table` | Supabase / Postgres Platform | Managed platform table |
| `storage` | `bucket_lifecycle_states` | `base table` | Supabase / Postgres Platform | Managed platform table |
| `storage` | `buckets` | `base table` | Supabase / Postgres Platform | Managed platform table |
| `storage` | `buckets_analytics` | `base table` | Supabase / Postgres Platform | Managed platform table |
| `storage` | `buckets_vectors` | `base table` | Supabase / Postgres Platform | Managed platform table |
| `storage` | `lifecycle_abandoned_artifacts` | `base table` | Supabase / Postgres Platform | Managed platform table |
| `storage` | `migrations` | `base table` | Supabase / Postgres Platform | Managed platform table |
| `storage` | `objects` | `base table` | Supabase / Postgres Platform | Managed platform table |
| `storage` | `s3_multipart_uploads` | `base table` | Supabase / Postgres Platform | Managed platform table |
| `storage` | `s3_multipart_uploads_parts` | `base table` | Supabase / Postgres Platform | Managed platform table |
| `storage` | `vector_indexes` | `base table` | Supabase / Postgres Platform | Managed platform table |
| `supabase_migrations` | `schema_migrations` | `base table` | Supabase / Postgres Platform | Managed platform table |
| `vault` | `secrets` | `base table` | Supabase / Postgres Platform | Managed platform table |

---

## 4. Complete Table Relationships

Verified database foreign keys total **166** across all 4 application schemas (**22** 1:1 / unique-constrained links and **144** N:1 parent-child links).

### 4.1 Verified Foreign Key Matrix (166 Foreign Keys)

| Source Schema.Table | Source Column(s) | Target Schema.Table | Target Column(s) | Cardinality | ON DELETE | ON UPDATE | Purpose |
|---|---|---|---|---|---|---|---|
| `corporate_private.app_observations` | `company_id, identity_id` | `corporate_private.device_identities` | `company_id, id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`app_observations_company_id_identity_id_fkey`) |
| `corporate_private.app_observations` | `company_id, package_name` | `corporate_private.managed_app_intents` | `company_id, package_name` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`app_observations_company_id_package_name_fkey`) |
| `corporate_private.application_events` | `actor_id` | `auth.users` | `id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (`application_events_actor_id_fkey`) |
| `corporate_private.application_events` | `application_id` | `corporate_private.company_applications` | `id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (`application_events_application_id_fkey`) |
| `corporate_private.companies` | `company_id` | `public.shops` | `id` | 1:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`companies_company_id_fkey`) |
| `corporate_private.company_admin_state_events` | `actor_id` | `auth.users` | `id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (`company_admin_state_events_actor_id_fkey`) |
| `corporate_private.company_admin_state_events` | `company_id` | `corporate_private.companies` | `company_id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`company_admin_state_events_company_id_fkey`) |
| `corporate_private.company_application_details` | `application_id` | `corporate_private.company_applications` | `id` | 1:1 | NO ACTION | NO ACTION | Enforces referential integrity (`company_application_details_application_id_fkey`) |
| `corporate_private.company_applications` | `applicant_id` | `auth.users` | `id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (`company_applications_applicant_id_fkey`) |
| `corporate_private.company_applications` | `company_id` | `corporate_private.companies` | `company_id` | 1:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`company_applications_company_id_fkey`) |
| `corporate_private.company_invitations` | `company_id` | `corporate_private.companies` | `company_id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`company_invitations_company_id_fkey`) |
| `corporate_private.company_invitations` | `issued_by` | `auth.users` | `id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (`company_invitations_issued_by_fkey`) |
| `corporate_private.device_identities` | `company_id, asset_id` | `public.corporate_assets` | `company_id, id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`device_identities_company_id_asset_id_fkey`) |
| `corporate_private.device_policy_receipts` | `company_id, identity_id` | `corporate_private.device_identities` | `company_id, id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`device_policy_receipts_company_id_identity_id_fkey`) |
| `corporate_private.device_policy_receipts` | `company_id, policy_id` | `corporate_private.policy_versions` | `company_id, id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`device_policy_receipts_company_id_policy_id_fkey`) |
| `corporate_private.device_release_receipts` | `company_id, identity_id` | `corporate_private.device_identities` | `company_id, id` | 1:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`device_release_receipts_company_id_identity_id_fkey`) |
| `corporate_private.disclosure_acknowledgements` | `company_id, assignment_id` | `public.corporate_asset_assignments` | `company_id, id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`disclosure_acknowledgements_company_id_assignment_id_fkey`) |
| `corporate_private.disclosure_acknowledgements` | `company_id, device_identity_id` | `corporate_private.device_identities` | `company_id, id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`disclosure_acknowledgements_company_id_device_identity_id_fkey`) |
| `corporate_private.disclosure_acknowledgements` | `company_id, disclosure_id` | `corporate_private.disclosures` | `company_id, id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`disclosure_acknowledgements_company_id_disclosure_id_fkey`) |
| `corporate_private.disclosures` | `company_id` | `corporate_private.companies` | `company_id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`disclosures_company_id_fkey`) |
| `corporate_private.disclosures` | `published_by` | `auth.users` | `id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (`disclosures_published_by_fkey`) |
| `corporate_private.enrollment_reservations` | `company_id, asset_id` | `public.corporate_assets` | `company_id, id` | 1:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`enrollment_reservations_company_id_asset_id_fkey`) |
| `corporate_private.enrollment_reservations` | `requested_by` | `auth.users` | `id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (`enrollment_reservations_requested_by_fkey`) |
| `corporate_private.fleet_reports` | `company_id` | `corporate_private.companies` | `company_id` | N:1 | CASCADE | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`fleet_reports_company_id_fkey`) |
| `corporate_private.license_allocations` | `allocated_by` | `auth.users` | `id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (`license_allocations_allocated_by_fkey`) |
| `corporate_private.license_allocations` | `company_id` | `corporate_private.companies` | `company_id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`license_allocations_company_id_fkey`) |
| `corporate_private.license_changes` | `actor_id` | `auth.users` | `id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (`license_changes_actor_id_fkey`) |
| `corporate_private.license_changes` | `allocation_id` | `corporate_private.license_allocations` | `id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (`license_changes_allocation_id_fkey`) |
| `corporate_private.managed_app_intents` | `company_id` | `corporate_private.companies` | `company_id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`managed_app_intents_company_id_fkey`) |
| `corporate_private.managed_app_intents` | `requested_by` | `auth.users` | `id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (`managed_app_intents_requested_by_fkey`) |
| `corporate_private.memberships` | `actor_id` | `auth.users` | `id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (`memberships_actor_id_fkey`) |
| `corporate_private.memberships` | `company_id, directory_branch` | `public.corporate_branches` | `company_id, id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`memberships_company_id_directory_branch_fkey`) |
| `corporate_private.memberships` | `company_id, directory_department` | `public.corporate_departments` | `company_id, id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`memberships_company_id_directory_department_fkey`) |
| `corporate_private.memberships` | `company_id` | `corporate_private.companies` | `company_id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`memberships_company_id_fkey`) |
| `corporate_private.onboarding_progress` | `company_id` | `corporate_private.companies` | `company_id` | 1:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`onboarding_progress_company_id_fkey`) |
| `corporate_private.policy_versions` | `company_id` | `corporate_private.companies` | `company_id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`policy_versions_company_id_fkey`) |
| `corporate_private.policy_versions` | `published_by` | `auth.users` | `id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (`policy_versions_published_by_fkey`) |
| `corporate_private.registration_acceptances` | `actor_id` | `auth.users` | `id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (`registration_acceptances_actor_id_fkey`) |
| `corporate_private.registration_acceptances` | `application_id` | `corporate_private.company_applications` | `id` | N:1 | CASCADE | NO ACTION | Enforces referential integrity (`registration_acceptances_application_id_fkey`) |
| `corporate_private.report_schedules` | `company_id` | `corporate_private.companies` | `company_id` | 1:1 | CASCADE | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`report_schedules_company_id_fkey`) |
| `corporate_private.seat_requests` | `allocation_id` | `corporate_private.license_allocations` | `id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (`seat_requests_allocation_id_fkey`) |
| `corporate_private.seat_requests` | `company_id` | `corporate_private.companies` | `company_id` | N:1 | CASCADE | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`seat_requests_company_id_fkey`) |
| `corporate_private.seat_requests` | `requested_by` | `auth.users` | `id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (`seat_requests_requested_by_fkey`) |
| `corporate_private.seat_requests` | `reviewed_by` | `auth.users` | `id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (`seat_requests_reviewed_by_fkey`) |
| `corporate_private.support_case_messages` | `actor_id` | `auth.users` | `id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (`support_case_messages_actor_id_fkey`) |
| `corporate_private.support_case_messages` | `company_id, case_id` | `corporate_private.support_cases` | `company_id, id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`support_case_messages_company_id_case_id_fkey`) |
| `corporate_private.support_cases` | `company_id` | `corporate_private.companies` | `company_id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`support_cases_company_id_fkey`) |
| `corporate_private.support_cases` | `created_by` | `auth.users` | `id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (`support_cases_created_by_fkey`) |
| `corporate_private.support_cases` | `diagnostic_actor` | `auth.users` | `id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (`support_cases_diagnostic_actor_fkey`) |
| `corporate_private.workspace_activity` | `company_id` | `corporate_private.companies` | `company_id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`workspace_activity_company_id_fkey`) |
| `emilock_private.borrower_links` | `loan` | `public.agreements` | `id` | 1:1 | NO ACTION | NO ACTION | Enforces referential integrity (`borrower_links_loan_fkey`) |
| `emilock_private.branch_staff` | `actor` | `auth.users` | `id` | N:1 | CASCADE | NO ACTION | Enforces referential integrity (`branch_staff_actor_fkey`) |
| `emilock_private.branch_staff` | `shop` | `public.shops` | `id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`branch_staff_shop_fkey`) |
| `emilock_private.cash_closes` | `shop` | `public.shops` | `id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`cash_closes_shop_fkey`) |
| `emilock_private.customer_access_invites` | `shop, customer` | `public.customers` | `shop, id` | 1:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`customer_access_invites_shop_customer_fkey`) |
| `emilock_private.customer_accounts` | `account` | `auth.users` | `id` | N:1 | CASCADE | NO ACTION | Enforces referential integrity (`customer_accounts_account_fkey`) |
| `emilock_private.customer_accounts` | `shop, customer` | `public.customers` | `shop, id` | 1:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`customer_accounts_shop_customer_fkey`) |
| `emilock_private.device_enrollment_tokens` | `shop, device` | `public.devices` | `shop, id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`device_enrollment_tokens_shop_device_fkey`) |
| `emilock_private.device_enrollment_tokens` | `shop, loan` | `public.agreements` | `shop, id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`device_enrollment_tokens_shop_loan_fkey`) |
| `emilock_private.device_enrollments` | `shop, customer` | `public.customers` | `shop, id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`device_enrollments_shop_customer_fkey`) |
| `emilock_private.device_enrollments` | `shop, device` | `public.devices` | `shop, id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`device_enrollments_shop_device_fkey`) |
| `emilock_private.enrollment_qr_sessions` | `shop, customer` | `public.customers` | `shop, id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`enrollment_qr_sessions_shop_customer_fkey`) |
| `emilock_private.enrollment_qr_sessions` | `shop, device` | `public.devices` | `shop, id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`enrollment_qr_sessions_shop_device_fkey`) |
| `emilock_private.enrollment_qr_sessions` | `shop, loan` | `public.agreements` | `shop, id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`enrollment_qr_sessions_shop_loan_fkey`) |
| `emilock_private.guarantor_access_invites` | `shop, guarantor` | `public.guarantors` | `shop, id` | 1:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`guarantor_access_invites_shop_guarantor_fkey`) |
| `emilock_private.guarantor_accounts` | `account` | `auth.users` | `id` | N:1 | CASCADE | NO ACTION | Enforces referential integrity (`guarantor_accounts_account_fkey`) |
| `emilock_private.guarantor_accounts` | `shop, guarantor` | `public.guarantors` | `shop, id` | 1:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`guarantor_accounts_shop_guarantor_fkey`) |
| `emilock_private.integration_targets` | `shop` | `public.shops` | `id` | 1:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`integration_targets_shop_fkey`) |
| `emilock_private.payment_links` | `entry_id` | `public.entries` | `id` | 1:1 | NO ACTION | NO ACTION | Enforces referential integrity (`payment_links_entry_id_fkey`) |
| `emilock_private.payment_links` | `shop, loan` | `public.agreements` | `shop, id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`payment_links_shop_loan_fkey`) |
| `emilock_private.pending_owners` | `shop` | `public.shops` | `id` | 1:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`pending_owners_shop_fkey`) |
| `emilock_private.push_jobs` | `shop, loan` | `public.agreements` | `shop, id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`push_jobs_shop_loan_fkey`) |
| `emilock_private.push_tokens` | `loan` | `public.agreements` | `id` | 1:1 | NO ACTION | NO ACTION | Enforces referential integrity (`push_tokens_loan_fkey`) |
| `emilock_private.release_receipts` | `command_id` | `public.device_commands` | `id` | 1:1 | NO ACTION | NO ACTION | Enforces referential integrity (`release_receipts_command_id_fkey`) |
| `emilock_private.release_receipts` | `loan` | `public.agreements` | `id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (`release_receipts_loan_fkey`) |
| `emilock_private.restorations` | `shop, loan` | `public.agreements` | `shop, id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`restorations_shop_loan_fkey`) |
| `emilock_private.return_cases` | `shop, loan` | `public.agreements` | `shop, id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`return_cases_shop_loan_fkey`) |
| `emilock_private.return_cases` | `shop, replacement` | `public.devices` | `shop, id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`return_cases_shop_replacement_fkey`) |
| `emilock_private.security_incidents` | `shop, loan` | `public.agreements` | `shop, id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`security_incidents_shop_loan_fkey`) |
| `emilock_private.till_events` | `entry_id` | `public.entries` | `id` | 1:1 | NO ACTION | NO ACTION | Enforces referential integrity (`till_events_entry_id_fkey`) |
| `emilock_private.till_events` | `till` | `emilock_private.tills` | `id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (`till_events_till_fkey`) |
| `emilock_private.tills` | `shop` | `public.shops` | `id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`tills_shop_fkey`) |
| `fg_private.fg_device_tokens` | `family_id, device_id` | `public.fg_devices` | `family_id, id` | N:1 | RESTRICT | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`fg_device_tokens_family_id_device_id_fkey`) |
| `fg_private.fg_device_tokens` | `family_id` | `public.fg_families` | `id` | N:1 | RESTRICT | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`fg_device_tokens_family_id_fkey`) |
| `fg_private.fg_invitations` | `family_id` | `public.fg_families` | `id` | N:1 | RESTRICT | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`fg_invitations_family_id_fkey`) |
| `fg_private.fg_invitations` | `family_id, member_id` | `public.fg_members` | `family_id, id` | N:1 | RESTRICT | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`fg_invitations_family_id_member_id_fkey`) |
| `public.access_signals` | `shop` | `public.shops` | `id` | N:1 | CASCADE | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`access_signals_shop_fkey`) |
| `public.agreement_guarantors` | `shop, guarantor` | `public.guarantors` | `shop, id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`agreement_guarantors_shop_guarantor_fkey`) |
| `public.agreement_guarantors` | `shop, loan` | `public.agreements` | `shop, id` | 1:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`agreement_guarantors_shop_loan_fkey`) |
| `public.agreements` | `shop, customer` | `public.customers` | `shop, id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`agreements_shop_customer_fkey`) |
| `public.agreements` | `shop, device` | `public.devices` | `shop, id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`agreements_shop_device_fkey`) |
| `public.audit_events` | `shop` | `public.shops` | `id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`audit_events_shop_fkey`) |
| `public.cases` | `shop, loan` | `public.agreements` | `shop, id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`cases_shop_loan_fkey`) |
| `public.compliance_audit_logs` | `shop` | `public.shops` | `id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`compliance_audit_logs_shop_fkey`) |
| `public.corporate_asset_assignments` | `company_id, asset_id` | `public.corporate_assets` | `company_id, id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`corporate_asset_assignments_company_id_asset_id_fkey`) |
| `public.corporate_asset_assignments` | `company_id, employee_id` | `public.corporate_employees` | `shop, id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`corporate_asset_assignments_company_id_employee_id_fkey`) |
| `public.corporate_assets` | `company_id, branch_id` | `public.corporate_branches` | `company_id, id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`corporate_assets_company_id_branch_id_fkey`) |
| `public.corporate_assets` | `company_id` | `corporate_private.companies` | `company_id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`corporate_assets_company_id_fkey`) |
| `public.corporate_branches` | `company_id` | `corporate_private.companies` | `company_id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`corporate_branches_company_id_fkey`) |
| `public.corporate_company_settings` | `shop` | `public.shops` | `id` | 1:1 | CASCADE | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`corporate_company_settings_shop_fkey`) |
| `public.corporate_consent_acceptances` | `shop, employee_id` | `public.corporate_employees` | `shop, id` | N:1 | SET NULL | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`corporate_consent_acceptances_shop_employee_id_fkey`) |
| `public.corporate_consent_acceptances` | `shop, loan` | `public.agreements` | `shop, id` | N:1 | CASCADE | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`corporate_consent_acceptances_shop_loan_fkey`) |
| `public.corporate_consent_versions` | `shop` | `public.shops` | `id` | N:1 | CASCADE | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`corporate_consent_versions_shop_fkey`) |
| `public.corporate_departments` | `company_id, branch_id` | `public.corporate_branches` | `company_id, id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`corporate_departments_company_id_branch_id_fkey`) |
| `public.corporate_device_assignments` | `shop, device` | `public.devices` | `shop, id` | N:1 | CASCADE | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`corporate_device_assignments_shop_device_fkey`) |
| `public.corporate_device_assignments` | `shop, employee_id` | `public.corporate_employees` | `shop, id` | N:1 | RESTRICT | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`corporate_device_assignments_shop_employee_id_fkey`) |
| `public.corporate_device_assignments` | `shop, loan` | `public.agreements` | `shop, id` | N:1 | CASCADE | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`corporate_device_assignments_shop_loan_fkey`) |
| `public.corporate_device_health_history` | `shop, device` | `public.devices` | `shop, id` | N:1 | CASCADE | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`corporate_device_health_history_shop_device_fkey`) |
| `public.corporate_device_health_history` | `shop, loan` | `public.agreements` | `shop, id` | N:1 | CASCADE | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`corporate_device_health_history_shop_loan_fkey`) |
| `public.corporate_device_policies` | `shop` | `public.shops` | `id` | N:1 | CASCADE | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`corporate_device_policies_shop_fkey`) |
| `public.corporate_device_policies` | `shop, loan` | `public.agreements` | `shop, id` | N:1 | CASCADE | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`corporate_device_policies_shop_loan_fkey`) |
| `public.corporate_employees` | `shop` | `public.shops` | `id` | N:1 | CASCADE | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`corporate_employees_shop_fkey`) |
| `public.corporate_employees` | `shop, unit_id` | `public.corporate_departments` | `company_id, id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`corporate_employees_shop_unit_id_fkey`) |
| `public.corporate_managed_apps` | `shop` | `public.shops` | `id` | N:1 | CASCADE | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`corporate_managed_apps_shop_fkey`) |
| `public.corporate_policy_versions` | `shop` | `public.shops` | `id` | N:1 | CASCADE | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`corporate_policy_versions_shop_fkey`) |
| `public.corporate_policy_versions` | `shop, loan` | `public.agreements` | `shop, id` | N:1 | CASCADE | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`corporate_policy_versions_shop_loan_fkey`) |
| `public.corporate_recovery_incidents` | `shop, device` | `public.devices` | `shop, id` | N:1 | CASCADE | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`corporate_recovery_incidents_shop_device_fkey`) |
| `public.corporate_recovery_incidents` | `shop, loan` | `public.agreements` | `shop, id` | N:1 | CASCADE | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`corporate_recovery_incidents_shop_loan_fkey`) |
| `public.corporate_teams` | `company_id, department_id` | `public.corporate_departments` | `company_id, id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`corporate_teams_company_id_department_id_fkey`) |
| `public.customers` | `shop` | `public.shops` | `id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`customers_shop_fkey`) |
| `public.device_commands` | `shop, device` | `public.devices` | `shop, id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`device_commands_shop_device_fkey`) |
| `public.device_commands` | `shop, loan` | `public.agreements` | `shop, id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`device_commands_shop_loan_fkey`) |
| `public.device_compatibility_registry` | `shop` | `public.shops` | `id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`device_compatibility_registry_shop_fkey`) |
| `public.device_control_commands` | `shop, device` | `public.devices` | `shop, id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`device_control_commands_shop_device_fkey`) |
| `public.device_control_commands` | `shop, loan` | `public.agreements` | `shop, id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`device_control_commands_shop_loan_fkey`) |
| `public.device_control_notices` | `shop, loan` | `public.agreements` | `shop, id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`device_control_notices_shop_loan_fkey`) |
| `public.device_handovers` | `shop, device` | `public.devices` | `shop, id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`device_handovers_shop_device_fkey`) |
| `public.device_handovers` | `shop, loan` | `public.agreements` | `shop, id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`device_handovers_shop_loan_fkey`) |
| `public.device_heartbeats` | `shop, device` | `public.devices` | `shop, id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`device_heartbeats_shop_device_fkey`) |
| `public.device_heartbeats` | `shop, loan` | `public.agreements` | `shop, id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`device_heartbeats_shop_loan_fkey`) |
| `public.device_locations` | `device` | `public.devices` | `id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (`device_locations_device_fkey`) |
| `public.device_locations` | `loan` | `public.agreements` | `id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (`device_locations_loan_fkey`) |
| `public.device_locations` | `shop` | `public.shops` | `id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`device_locations_shop_fkey`) |
| `public.device_management_status` | `shop, device` | `public.devices` | `shop, id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`device_management_status_shop_device_fkey`) |
| `public.device_management_status` | `shop, loan` | `public.agreements` | `shop, id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`device_management_status_shop_loan_fkey`) |
| `public.device_sla_events` | `command_id` | `public.device_commands` | `id` | 1:1 | NO ACTION | NO ACTION | Enforces referential integrity (`device_sla_events_command_id_fkey`) |
| `public.device_sla_events` | `shop, loan` | `public.agreements` | `shop, id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`device_sla_events_shop_loan_fkey`) |
| `public.devices` | `shop` | `public.shops` | `id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`devices_shop_fkey`) |
| `public.entries` | `shop, loan` | `public.agreements` | `shop, id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`entries_shop_loan_fkey`) |
| `public.entries` | `undo` | `public.entries` | `id` | 1:1 | NO ACTION | NO ACTION | Enforces referential integrity (`entries_undo_fkey`) |
| `public.fg_audit_logs` | `family_id` | `public.fg_families` | `id` | N:1 | RESTRICT | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`fg_audit_logs_family_id_fkey`) |
| `public.fg_device_commands` | `family_id, device_id` | `public.fg_devices` | `family_id, id` | N:1 | RESTRICT | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`fg_device_commands_family_id_device_id_fkey`) |
| `public.fg_device_commands` | `family_id` | `public.fg_families` | `id` | N:1 | RESTRICT | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`fg_device_commands_family_id_fkey`) |
| `public.fg_devices` | `family_id` | `public.fg_families` | `id` | N:1 | RESTRICT | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`fg_devices_family_id_fkey`) |
| `public.fg_devices` | `family_id, member_id` | `public.fg_members` | `family_id, id` | N:1 | RESTRICT | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`fg_devices_family_id_member_id_fkey`) |
| `public.fg_location_shares` | `family_id` | `public.fg_families` | `id` | N:1 | RESTRICT | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`fg_location_shares_family_id_fkey`) |
| `public.fg_location_shares` | `family_id, member_id` | `public.fg_members` | `family_id, id` | N:1 | RESTRICT | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`fg_location_shares_family_id_member_id_fkey`) |
| `public.fg_members` | `family_id` | `public.fg_families` | `id` | N:1 | RESTRICT | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`fg_members_family_id_fkey`) |
| `public.fg_policies` | `family_id, device_id` | `public.fg_devices` | `family_id, id` | N:1 | RESTRICT | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`fg_policies_family_id_device_id_fkey`) |
| `public.fg_policies` | `family_id` | `public.fg_families` | `id` | N:1 | RESTRICT | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`fg_policies_family_id_fkey`) |
| `public.fg_safe_zones` | `family_id` | `public.fg_families` | `id` | N:1 | RESTRICT | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`fg_safe_zones_family_id_fkey`) |
| `public.fg_schedule_profiles` | `family_id` | `public.fg_families` | `id` | N:1 | RESTRICT | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`fg_schedule_profiles_family_id_fkey`) |
| `public.fg_sos_events` | `family_id` | `public.fg_families` | `id` | N:1 | RESTRICT | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`fg_sos_events_family_id_fkey`) |
| `public.fg_sos_events` | `family_id, member_id` | `public.fg_members` | `family_id, id` | N:1 | RESTRICT | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`fg_sos_events_family_id_member_id_fkey`) |
| `public.fg_time_requests` | `family_id, device_id` | `public.fg_devices` | `family_id, id` | N:1 | RESTRICT | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`fg_time_requests_family_id_device_id_fkey`) |
| `public.fg_time_requests` | `family_id` | `public.fg_families` | `id` | N:1 | RESTRICT | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`fg_time_requests_family_id_fkey`) |
| `public.fg_time_requests` | `family_id, member_id` | `public.fg_members` | `family_id, id` | N:1 | RESTRICT | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`fg_time_requests_family_id_member_id_fkey`) |
| `public.fg_trusted_contacts` | `family_id` | `public.fg_families` | `id` | N:1 | RESTRICT | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`fg_trusted_contacts_family_id_fkey`) |
| `public.fg_web_safety_rules` | `family_id` | `public.fg_families` | `id` | N:1 | RESTRICT | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`fg_web_safety_rules_family_id_fkey`) |
| `public.financial_documents` | `shop` | `public.shops` | `id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`financial_documents_shop_fkey`) |
| `public.guarantors` | `shop` | `public.shops` | `id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`guarantors_shop_fkey`) |
| `public.installments` | `shop, loan` | `public.agreements` | `shop, id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`installments_shop_loan_fkey`) |
| `public.kyc_documents` | `shop, customer` | `public.customers` | `shop, id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`kyc_documents_shop_customer_fkey`) |
| `public.members` | `actor` | `auth.users` | `id` | N:1 | CASCADE | NO ACTION | Enforces referential integrity (`members_actor_fkey`) |
| `public.members` | `shop` | `public.shops` | `id` | N:1 | NO ACTION | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`members_shop_fkey`) |
| `public.workspace_signals` | `shop` | `public.shops` | `id` | N:1 | CASCADE | NO ACTION | Enforces referential integrity (tenant-scoped composite FK) (`workspace_signals_shop_fkey`) |

### 4.2 Structural Patterns, Self-References & Non-FK Logical Relationships
- **1:1 Relationships:** e.g., `public.agreements(device)` active partial unique index; `emilock_private.device_enrollment_tokens(loan)`; `emilock_private.device_handovers(loan)`; `emilock_private.device_management_status(loan)`; `corporate_private.companies(company_id) -> public.shops(id)`; `corporate_private.company_application_details(application_id)`.
- **Self-Referencing Relationships:** `public.entries(undo) -> public.entries(id)` (immutable reversal chain; reversing a reversal is blocked by `check_entry` + partial/unique checks); `corporate_private.license_allocations` replacement/extension chain via `license_changes`.
- **Composite Tenant-Aware FKs:** Core EmiLock tables (`agreements`, `installments`, `entries`, `cases`, `agreement_guarantors`, `device_handovers`, `kyc_documents`, `corporate_device_health_history`, `corporate_recovery_incidents`) reference `(shop, id)` unique keys rather than `id` alone, preventing accidental cross-tenant links at the PostgreSQL constraint layer.
- **Logical Relationships WITHOUT Database Foreign Keys (Verified Inferred/App-Level Links):**
  1. `public.financial_documents(kind, source_id)` -> logically points to `agreements.id` (`kind='agreement'`) or `entries.id` (`kind='receipt'|'reversal'`) without a polymorphic FK.
  2. `public.audit_events(entity)` & `public.compliance_audit_logs(loan)` -> intentionally untethered UUIDs preserving audit immutability after void/archive/cleanup.
  3. `public.device_locations(shop, loan, device)` -> intentionally omits FK / `ON DELETE CASCADE` (hardened in `20261224062036_security_hardening_and_indexes.sql`) so cascade deletes cannot hide opt-in recovery trails.
  4. `storage.objects.name` -> prefix path `<shop_uuid>/<customer_uuid>/<file_uuid>.<ext>` binds files to `public.kyc_documents.object_path` and `public.corporate_company_settings.logo_path` / `corporate_private.registration_documents.object_path`.
  5. `corporate_private.device_identities` / `corporate_assets` vs. `public.agreements` Bridge -> Safety Guard SaaS uses `company_id = public.shops.id` while current UI & Android sync still bridge some settings/health rows through `public.shops` + `public.agreements`.

---

## 5. Complete Cross-Schema Connections

| Source Schema | Source Object | Target Schema | Target Object | Connection Type | Purpose | Risk if Removed |
|---|---|---|---|---|---|---|
| `corporate_private` | `application_events.actor_id` | `auth` | `users.id` | Foreign Key (`N:1`, ON DELETE NO ACTION) | Tenant / auth / entity integrity across schemas | Breaks referential integrity and cascade/ownership rules for `corporate_private.application_events` |
| `corporate_private` | `companies.company_id` | `public` | `shops.id` | Foreign Key (`1:1`, ON DELETE NO ACTION) | Tenant / auth / entity integrity across schemas | Breaks referential integrity and cascade/ownership rules for `corporate_private.companies` |
| `corporate_private` | `company_admin_state_events.actor_id` | `auth` | `users.id` | Foreign Key (`N:1`, ON DELETE NO ACTION) | Tenant / auth / entity integrity across schemas | Breaks referential integrity and cascade/ownership rules for `corporate_private.company_admin_state_events` |
| `corporate_private` | `company_applications.applicant_id` | `auth` | `users.id` | Foreign Key (`N:1`, ON DELETE NO ACTION) | Tenant / auth / entity integrity across schemas | Breaks referential integrity and cascade/ownership rules for `corporate_private.company_applications` |
| `corporate_private` | `company_invitations.issued_by` | `auth` | `users.id` | Foreign Key (`N:1`, ON DELETE NO ACTION) | Tenant / auth / entity integrity across schemas | Breaks referential integrity and cascade/ownership rules for `corporate_private.company_invitations` |
| `corporate_private` | `device_identities.company_id, asset_id` | `public` | `corporate_assets.company_id, id` | Foreign Key (`N:1`, ON DELETE NO ACTION) | Tenant / auth / entity integrity across schemas | Breaks referential integrity and cascade/ownership rules for `corporate_private.device_identities` |
| `corporate_private` | `disclosure_acknowledgements.company_id, assignment_id` | `public` | `corporate_asset_assignments.company_id, id` | Foreign Key (`N:1`, ON DELETE NO ACTION) | Tenant / auth / entity integrity across schemas | Breaks referential integrity and cascade/ownership rules for `corporate_private.disclosure_acknowledgements` |
| `corporate_private` | `disclosures.published_by` | `auth` | `users.id` | Foreign Key (`N:1`, ON DELETE NO ACTION) | Tenant / auth / entity integrity across schemas | Breaks referential integrity and cascade/ownership rules for `corporate_private.disclosures` |
| `corporate_private` | `enrollment_reservations.company_id, asset_id` | `public` | `corporate_assets.company_id, id` | Foreign Key (`1:1`, ON DELETE NO ACTION) | Tenant / auth / entity integrity across schemas | Breaks referential integrity and cascade/ownership rules for `corporate_private.enrollment_reservations` |
| `corporate_private` | `enrollment_reservations.requested_by` | `auth` | `users.id` | Foreign Key (`N:1`, ON DELETE NO ACTION) | Tenant / auth / entity integrity across schemas | Breaks referential integrity and cascade/ownership rules for `corporate_private.enrollment_reservations` |
| `corporate_private` | `license_allocations.allocated_by` | `auth` | `users.id` | Foreign Key (`N:1`, ON DELETE NO ACTION) | Tenant / auth / entity integrity across schemas | Breaks referential integrity and cascade/ownership rules for `corporate_private.license_allocations` |
| `corporate_private` | `license_changes.actor_id` | `auth` | `users.id` | Foreign Key (`N:1`, ON DELETE NO ACTION) | Tenant / auth / entity integrity across schemas | Breaks referential integrity and cascade/ownership rules for `corporate_private.license_changes` |
| `corporate_private` | `managed_app_intents.requested_by` | `auth` | `users.id` | Foreign Key (`N:1`, ON DELETE NO ACTION) | Tenant / auth / entity integrity across schemas | Breaks referential integrity and cascade/ownership rules for `corporate_private.managed_app_intents` |
| `corporate_private` | `memberships.actor_id` | `auth` | `users.id` | Foreign Key (`N:1`, ON DELETE NO ACTION) | Tenant / auth / entity integrity across schemas | Breaks referential integrity and cascade/ownership rules for `corporate_private.memberships` |
| `corporate_private` | `memberships.company_id, directory_branch` | `public` | `corporate_branches.company_id, id` | Foreign Key (`N:1`, ON DELETE NO ACTION) | Tenant / auth / entity integrity across schemas | Breaks referential integrity and cascade/ownership rules for `corporate_private.memberships` |
| `corporate_private` | `memberships.company_id, directory_department` | `public` | `corporate_departments.company_id, id` | Foreign Key (`N:1`, ON DELETE NO ACTION) | Tenant / auth / entity integrity across schemas | Breaks referential integrity and cascade/ownership rules for `corporate_private.memberships` |
| `corporate_private` | `policy_versions.published_by` | `auth` | `users.id` | Foreign Key (`N:1`, ON DELETE NO ACTION) | Tenant / auth / entity integrity across schemas | Breaks referential integrity and cascade/ownership rules for `corporate_private.policy_versions` |
| `corporate_private` | `registration_acceptances.actor_id` | `auth` | `users.id` | Foreign Key (`N:1`, ON DELETE NO ACTION) | Tenant / auth / entity integrity across schemas | Breaks referential integrity and cascade/ownership rules for `corporate_private.registration_acceptances` |
| `corporate_private` | `seat_requests.requested_by` | `auth` | `users.id` | Foreign Key (`N:1`, ON DELETE NO ACTION) | Tenant / auth / entity integrity across schemas | Breaks referential integrity and cascade/ownership rules for `corporate_private.seat_requests` |
| `corporate_private` | `seat_requests.reviewed_by` | `auth` | `users.id` | Foreign Key (`N:1`, ON DELETE NO ACTION) | Tenant / auth / entity integrity across schemas | Breaks referential integrity and cascade/ownership rules for `corporate_private.seat_requests` |
| `corporate_private` | `support_case_messages.actor_id` | `auth` | `users.id` | Foreign Key (`N:1`, ON DELETE NO ACTION) | Tenant / auth / entity integrity across schemas | Breaks referential integrity and cascade/ownership rules for `corporate_private.support_case_messages` |
| `corporate_private` | `support_cases.created_by` | `auth` | `users.id` | Foreign Key (`N:1`, ON DELETE NO ACTION) | Tenant / auth / entity integrity across schemas | Breaks referential integrity and cascade/ownership rules for `corporate_private.support_cases` |
| `corporate_private` | `support_cases.diagnostic_actor` | `auth` | `users.id` | Foreign Key (`N:1`, ON DELETE NO ACTION) | Tenant / auth / entity integrity across schemas | Breaks referential integrity and cascade/ownership rules for `corporate_private.support_cases` |
| `emilock_private` | `borrower_links.loan` | `public` | `agreements.id` | Foreign Key (`1:1`, ON DELETE NO ACTION) | Tenant / auth / entity integrity across schemas | Breaks referential integrity and cascade/ownership rules for `emilock_private.borrower_links` |
| `emilock_private` | `branch_staff.actor` | `auth` | `users.id` | Foreign Key (`N:1`, ON DELETE CASCADE) | Tenant / auth / entity integrity across schemas | Breaks referential integrity and cascade/ownership rules for `emilock_private.branch_staff` |
| `emilock_private` | `branch_staff.shop` | `public` | `shops.id` | Foreign Key (`N:1`, ON DELETE NO ACTION) | Tenant / auth / entity integrity across schemas | Breaks referential integrity and cascade/ownership rules for `emilock_private.branch_staff` |
| `emilock_private` | `cash_closes.shop` | `public` | `shops.id` | Foreign Key (`N:1`, ON DELETE NO ACTION) | Tenant / auth / entity integrity across schemas | Breaks referential integrity and cascade/ownership rules for `emilock_private.cash_closes` |
| `emilock_private` | `customer_access_invites.shop, customer` | `public` | `customers.shop, id` | Foreign Key (`1:1`, ON DELETE NO ACTION) | Tenant / auth / entity integrity across schemas | Breaks referential integrity and cascade/ownership rules for `emilock_private.customer_access_invites` |
| `emilock_private` | `customer_accounts.account` | `auth` | `users.id` | Foreign Key (`N:1`, ON DELETE CASCADE) | Tenant / auth / entity integrity across schemas | Breaks referential integrity and cascade/ownership rules for `emilock_private.customer_accounts` |
| `emilock_private` | `customer_accounts.shop, customer` | `public` | `customers.shop, id` | Foreign Key (`1:1`, ON DELETE NO ACTION) | Tenant / auth / entity integrity across schemas | Breaks referential integrity and cascade/ownership rules for `emilock_private.customer_accounts` |
| `emilock_private` | `device_enrollment_tokens.shop, device` | `public` | `devices.shop, id` | Foreign Key (`N:1`, ON DELETE NO ACTION) | Tenant / auth / entity integrity across schemas | Breaks referential integrity and cascade/ownership rules for `emilock_private.device_enrollment_tokens` |
| `emilock_private` | `device_enrollment_tokens.shop, loan` | `public` | `agreements.shop, id` | Foreign Key (`N:1`, ON DELETE NO ACTION) | Tenant / auth / entity integrity across schemas | Breaks referential integrity and cascade/ownership rules for `emilock_private.device_enrollment_tokens` |
| `emilock_private` | `device_enrollments.shop, customer` | `public` | `customers.shop, id` | Foreign Key (`N:1`, ON DELETE NO ACTION) | Tenant / auth / entity integrity across schemas | Breaks referential integrity and cascade/ownership rules for `emilock_private.device_enrollments` |
| `emilock_private` | `device_enrollments.shop, device` | `public` | `devices.shop, id` | Foreign Key (`N:1`, ON DELETE NO ACTION) | Tenant / auth / entity integrity across schemas | Breaks referential integrity and cascade/ownership rules for `emilock_private.device_enrollments` |
| `emilock_private` | `enrollment_qr_sessions.shop, customer` | `public` | `customers.shop, id` | Foreign Key (`N:1`, ON DELETE NO ACTION) | Tenant / auth / entity integrity across schemas | Breaks referential integrity and cascade/ownership rules for `emilock_private.enrollment_qr_sessions` |
| `emilock_private` | `enrollment_qr_sessions.shop, device` | `public` | `devices.shop, id` | Foreign Key (`N:1`, ON DELETE NO ACTION) | Tenant / auth / entity integrity across schemas | Breaks referential integrity and cascade/ownership rules for `emilock_private.enrollment_qr_sessions` |
| `emilock_private` | `enrollment_qr_sessions.shop, loan` | `public` | `agreements.shop, id` | Foreign Key (`N:1`, ON DELETE NO ACTION) | Tenant / auth / entity integrity across schemas | Breaks referential integrity and cascade/ownership rules for `emilock_private.enrollment_qr_sessions` |
| `emilock_private` | `guarantor_access_invites.shop, guarantor` | `public` | `guarantors.shop, id` | Foreign Key (`1:1`, ON DELETE NO ACTION) | Tenant / auth / entity integrity across schemas | Breaks referential integrity and cascade/ownership rules for `emilock_private.guarantor_access_invites` |
| `emilock_private` | `guarantor_accounts.account` | `auth` | `users.id` | Foreign Key (`N:1`, ON DELETE CASCADE) | Tenant / auth / entity integrity across schemas | Breaks referential integrity and cascade/ownership rules for `emilock_private.guarantor_accounts` |
| `emilock_private` | `guarantor_accounts.shop, guarantor` | `public` | `guarantors.shop, id` | Foreign Key (`1:1`, ON DELETE NO ACTION) | Tenant / auth / entity integrity across schemas | Breaks referential integrity and cascade/ownership rules for `emilock_private.guarantor_accounts` |
| `emilock_private` | `integration_targets.shop` | `public` | `shops.id` | Foreign Key (`1:1`, ON DELETE NO ACTION) | Tenant / auth / entity integrity across schemas | Breaks referential integrity and cascade/ownership rules for `emilock_private.integration_targets` |
| `emilock_private` | `payment_links.entry_id` | `public` | `entries.id` | Foreign Key (`1:1`, ON DELETE NO ACTION) | Tenant / auth / entity integrity across schemas | Breaks referential integrity and cascade/ownership rules for `emilock_private.payment_links` |
| `emilock_private` | `payment_links.shop, loan` | `public` | `agreements.shop, id` | Foreign Key (`N:1`, ON DELETE NO ACTION) | Tenant / auth / entity integrity across schemas | Breaks referential integrity and cascade/ownership rules for `emilock_private.payment_links` |
| `emilock_private` | `pending_owners.shop` | `public` | `shops.id` | Foreign Key (`1:1`, ON DELETE NO ACTION) | Tenant / auth / entity integrity across schemas | Breaks referential integrity and cascade/ownership rules for `emilock_private.pending_owners` |
| `emilock_private` | `push_jobs.shop, loan` | `public` | `agreements.shop, id` | Foreign Key (`N:1`, ON DELETE NO ACTION) | Tenant / auth / entity integrity across schemas | Breaks referential integrity and cascade/ownership rules for `emilock_private.push_jobs` |
| `emilock_private` | `push_tokens.loan` | `public` | `agreements.id` | Foreign Key (`1:1`, ON DELETE NO ACTION) | Tenant / auth / entity integrity across schemas | Breaks referential integrity and cascade/ownership rules for `emilock_private.push_tokens` |
| `emilock_private` | `release_receipts.command_id` | `public` | `device_commands.id` | Foreign Key (`1:1`, ON DELETE NO ACTION) | Tenant / auth / entity integrity across schemas | Breaks referential integrity and cascade/ownership rules for `emilock_private.release_receipts` |
| `emilock_private` | `release_receipts.loan` | `public` | `agreements.id` | Foreign Key (`N:1`, ON DELETE NO ACTION) | Tenant / auth / entity integrity across schemas | Breaks referential integrity and cascade/ownership rules for `emilock_private.release_receipts` |
| `emilock_private` | `restorations.shop, loan` | `public` | `agreements.shop, id` | Foreign Key (`N:1`, ON DELETE NO ACTION) | Tenant / auth / entity integrity across schemas | Breaks referential integrity and cascade/ownership rules for `emilock_private.restorations` |
| `emilock_private` | `return_cases.shop, loan` | `public` | `agreements.shop, id` | Foreign Key (`N:1`, ON DELETE NO ACTION) | Tenant / auth / entity integrity across schemas | Breaks referential integrity and cascade/ownership rules for `emilock_private.return_cases` |
| `emilock_private` | `return_cases.shop, replacement` | `public` | `devices.shop, id` | Foreign Key (`N:1`, ON DELETE NO ACTION) | Tenant / auth / entity integrity across schemas | Breaks referential integrity and cascade/ownership rules for `emilock_private.return_cases` |
| `emilock_private` | `security_incidents.shop, loan` | `public` | `agreements.shop, id` | Foreign Key (`N:1`, ON DELETE NO ACTION) | Tenant / auth / entity integrity across schemas | Breaks referential integrity and cascade/ownership rules for `emilock_private.security_incidents` |
| `emilock_private` | `till_events.entry_id` | `public` | `entries.id` | Foreign Key (`1:1`, ON DELETE NO ACTION) | Tenant / auth / entity integrity across schemas | Breaks referential integrity and cascade/ownership rules for `emilock_private.till_events` |
| `emilock_private` | `tills.shop` | `public` | `shops.id` | Foreign Key (`N:1`, ON DELETE NO ACTION) | Tenant / auth / entity integrity across schemas | Breaks referential integrity and cascade/ownership rules for `emilock_private.tills` |
| `fg_private` | `fg_device_tokens.family_id, device_id` | `public` | `fg_devices.family_id, id` | Foreign Key (`N:1`, ON DELETE RESTRICT) | Tenant / auth / entity integrity across schemas | Breaks referential integrity and cascade/ownership rules for `fg_private.fg_device_tokens` |
| `fg_private` | `fg_device_tokens.family_id` | `public` | `fg_families.id` | Foreign Key (`N:1`, ON DELETE RESTRICT) | Tenant / auth / entity integrity across schemas | Breaks referential integrity and cascade/ownership rules for `fg_private.fg_device_tokens` |
| `fg_private` | `fg_invitations.family_id` | `public` | `fg_families.id` | Foreign Key (`N:1`, ON DELETE RESTRICT) | Tenant / auth / entity integrity across schemas | Breaks referential integrity and cascade/ownership rules for `fg_private.fg_invitations` |
| `fg_private` | `fg_invitations.family_id, member_id` | `public` | `fg_members.family_id, id` | Foreign Key (`N:1`, ON DELETE RESTRICT) | Tenant / auth / entity integrity across schemas | Breaks referential integrity and cascade/ownership rules for `fg_private.fg_invitations` |
| `public` | `corporate_assets.company_id` | `corporate_private` | `companies.company_id` | Foreign Key (`N:1`, ON DELETE NO ACTION) | Tenant / auth / entity integrity across schemas | Breaks referential integrity and cascade/ownership rules for `public.corporate_assets` |
| `public` | `corporate_branches.company_id` | `corporate_private` | `companies.company_id` | Foreign Key (`N:1`, ON DELETE NO ACTION) | Tenant / auth / entity integrity across schemas | Breaks referential integrity and cascade/ownership rules for `public.corporate_branches` |
| `public` | `members.actor` | `auth` | `users.id` | Foreign Key (`N:1`, ON DELETE CASCADE) | Tenant / auth / entity integrity across schemas | Breaks referential integrity and cascade/ownership rules for `public.members` |
| `public` | 140+ wrapper & trigger functions | `emilock_private` | Core RPC & enforcement functions | SQL/PLpgSQL Function Call | Public schema exposes `SECURITY INVOKER` wrappers validating & delegating into `emilock_private` `SECURITY DEFINER` business logic | All EmiLock Admin Web, Customer Web, and Android device sync RPCs immediately fail with 42883 |
| `public` | 25+ corporate wrapper RPCs | `corporate_private` | `has_company_permission`, `is_platform_reviewer`, SaaS workflows | SQL/PLpgSQL Function Call | Exposes authenticated Corporate SaaS & Super Admin operations without opening private SaaS tables | Corporate portal, onboarding review, licensing, and support cases fail |
| `public` | `fg_*` RPC wrappers & RLS policies | `fg_private` | `is_family_member`, `is_family_guardian`, `authenticate_device`, tokens | SQL/RLS Policy Dependency | Authorizes Family Guard households and device token polling | Family Guard portal and child device sync break |
| `storage` | 10 RLS policies on `storage.objects` | `public` & `corporate_private` | `can_access_kyc()`, `has_company_permission()`, `branding_company()`, `members` | Storage RLS Policy Call | Restricts private KYC, branding, and registration files to AAL2 authorized shop/company staff | Private KYC and corporate verification uploads/downloads become inaccessible or fail |
| `cron` | `emiguard-push-drain` job | `emilock_private` | `run_push_worker()`, `push_jobs` | pg_cron Scheduled Job | Drains pending FCM push notifications every minute | Real-time Android wake push notifications stall until next WorkManager poll |
| `cron` | `safety-guard-report-scheduler` | `corporate_private` | `generate_fleet_reports()`, `report_schedules`, `fleet_reports` | pg_cron Scheduled Job | Generates recurring corporate fleet compliance reports every 15 minutes | Scheduled Safety Guard compliance reports stop generating |
| `public`, `emilock_private`, `corporate_private` | RLS, triggers, member tables | `auth` | `auth.users`, `auth.uid()`, `auth.jwt()` (`aal2`) | Authentication / JWT Claim Dependency | Every authenticated operation checks `auth.uid()` and MFA `aal2` via Supabase Auth | Zero authenticated access possible across Admin Web, Admin App, and Customer portals |

### Schema Independence Summary
- **Cannot function independently:** `public` relies on `auth` (user JWTs + `aal2`), `emilock_private` (business logic & token auth), `corporate_private` (SaaS company permissions & licensing), `fg_private` (Family Guard auth helpers), and `storage` (private KYC/branding files).
- **Product Boundaries:** EmiLock retail tables (`customers`, `agreements`, `installments`, `entries`) and Family Guard (`fg_*`, `fg_private`) are logically disjoint **except** sharing `auth.users` and edge delivery infra. Safety Guard SaaS (`corporate_private` + `public.corporate_*`) shares `public.shops(id)` and `emilock_private.platform_admins`, plus legacy device-health/control bridge tables (`agreements`, `device_commands`) used by Android DPC today.

---

## 6. Complete Entity Relationship and Architecture Diagrams

### 6.1 Complete Ecosystem & Cross-Schema Dependency Diagram

```mermaid
flowchart LR
  AUTH["auth Schema (users, mfa_factors, aal2 JWT)"] --> PUB["public Schema (53 tables - API Exposed)"]
  PUB --> EMI["emilock_private (22 tables - Private Tokens, Push, Returns, Platform Admins)"]
  PUB --> CORP["corporate_private (28 tables - SaaS Companies, Licenses, Assets, Support)"]
  PUB --> FG["fg_private (2 tables - Family Device Tokens & Invites)"]
  STOR["storage Schema (3 Private Buckets)"] --> PUB
  STOR --> CORP
  CRON["cron Schema (2 pg_cron Jobs)"] --> EMI
  CRON --> CORP
  EDGE["Edge Functions (4 Deno Services)"] --> PUB
  EDGE --> EMI
```

### 6.2 Individual Schema: `public` EmiLock Core ER Diagram

```mermaid
erDiagram
  SHOPS ||--o{ MEMBERS : has_staff
  SHOPS ||--o{ CUSTOMERS : owns
  SHOPS ||--o{ DEVICES : owns
  CUSTOMERS ||--o{ AGREEMENTS : signs
  DEVICES ||--o{ AGREEMENTS : financed_via
  AGREEMENTS ||--o{ INSTALLMENTS : generates
  AGREEMENTS ||--o{ ENTRIES : collects
  ENTRIES ||--o| ENTRIES : reverses_undo
  AGREEMENTS ||--o{ CASES : disputed_by
  AGREEMENTS ||--o| DEVICE_HANDOVERS : verified_by
  AGREEMENTS ||--o{ AGREEMENT_GUARANTORS : legacy_link
  GUARANTORS ||--o{ AGREEMENT_GUARANTORS : guarantees
  CUSTOMERS ||--o{ KYC_DOCUMENTS : uploads
```

### 6.3 Individual Schema: `emilock_private` ER Diagram

```mermaid
erDiagram
  AGREEMENTS ||--o| DEVICE_ENROLLMENT_TOKENS : authenticates
  AGREEMENTS ||--o{ ENROLLMENT_QR_SESSIONS : pairs_via
  AGREEMENTS ||--o{ DEVICE_COMMANDS : queues
  AGREEMENTS ||--o{ DEVICE_CONTROL_COMMANDS : admin_requests
  AGREEMENTS ||--o{ DEVICE_CONTROL_NOTICES : pre_notices
  AGREEMENTS ||--o{ DEVICE_HEARTBEATS : reports
  AGREEMENTS ||--o| DEVICE_MANAGEMENT_STATUS : summarizes
  AGREEMENTS ||--o{ DEVICE_SLA_EVENTS : tracks_1hr_unlock
  AGREEMENTS ||--o| RELEASE_RECEIPTS : confirmed_release
  DEVICE_COMMANDS ||--o{ PUSH_JOBS : dispatches
  AGREEMENTS ||--o{ RETURN_CASES : returns
  TILLS ||--o{ TILL_EVENTS : logs
```

### 6.4 Individual Schema: `corporate_private` + `public.corporate_*` ER Diagram

```mermaid
erDiagram
  SHOPS ||--|| COMPANIES : maps_1_to_1
  COMPANY_APPLICATIONS ||--o| COMPANY_APPLICATION_DETAILS : has_details
  COMPANY_APPLICATIONS ||--o| COMPANIES : approved_creates
  COMPANIES ||--o{ MEMBERSHIPS : employs
  ROLE_PERMISSIONS ||--o{ MEMBERSHIPS : grants_perms
  COMPANIES ||--o{ LICENSE_ALLOCATIONS : holds_seats
  LICENSE_ALLOCATIONS ||--o{ LICENSE_CHANGES : audits
  COMPANIES ||--o{ CORPORATE_BRANCHES : organizes
  CORPORATE_BRANCHES ||--o{ CORPORATE_DEPARTMENTS : contains
  CORPORATE_DEPARTMENTS ||--o{ CORPORATE_TEAMS : contains
  COMPANIES ||--o{ CORPORATE_ASSETS : owns
  CORPORATE_ASSETS ||--o{ CORPORATE_ASSET_ASSIGNMENTS : assigned_via
  CORPORATE_EMPLOYEES ||--o{ CORPORATE_ASSET_ASSIGNMENTS : holds
  CORPORATE_ASSETS ||--o{ ENROLLMENT_RESERVATIONS : reserves_seat
  CORPORATE_ASSETS ||--o{ DEVICE_IDENTITIES : binds_identity
  COMPANIES ||--o{ SUPPORT_CASES : opens
  SUPPORT_CASES ||--o{ SUPPORT_CASE_MESSAGES : threads
```

### 6.5 Individual Schema: Family Guard (`public.fg_*` + `fg_private`) ER Diagram

```mermaid
erDiagram
  FG_FAMILIES ||--o{ FG_MEMBERS : includes
  FG_FAMILIES ||--o{ FG_DEVICES : manages
  FG_MEMBERS ||--o{ FG_DEVICES : owns
  FG_DEVICES ||--o| FG_POLICIES : governed_by
  FG_DEVICES ||--o{ FG_DEVICE_COMMANDS : receives
  FG_DEVICES ||--o{ FG_TIME_REQUESTS : requests
  FG_MEMBERS ||--o{ FG_LOCATION_SHARES : shares
  FG_FAMILIES ||--o{ FG_SAFE_ZONES : defines
  FG_FAMILIES ||--o{ FG_SCHEDULE_PROFILES : schedules
  FG_FAMILIES ||--o{ FG_WEB_SAFETY_RULES : filters
  FG_FAMILIES ||--o{ FG_SOS_EVENTS : logs
  FG_DEVICES ||--o{ FG_DEVICE_TOKENS : private_token
  FG_MEMBERS ||--o{ FG_INVITATIONS : private_invite
```

### 6.6 Authentication, Multi-Tenant Company & Tenant Isolation Architecture

```mermaid
flowchart TD
  U["Supabase Auth User JWT"] --> MFA{"AAL2 MFA Verified?"}
  MFA -- "No (aal1)" --> DENY["Blocked by RLS & SECURITY DEFINER Guards"]
  MFA -- "Yes (aal2)" --> PA{"In emilock_private.platform_admins?"}
  PA -- "Yes" --> SA["Platform Super Admin: Review Apps, Suspend Companies, Allocate Seats"]
  PA -- "No" --> MEM{"Check public.members / corporate_private.memberships / fg_members"}
  MEM -- "EmiLock shop" --> SHOP_SCOPE["Scoped to shop UUID"]
  MEM -- "Safety Guard company" --> CORP_SCOPE["Scoped to company_id + role_permissions"]
  MEM -- "Family Guard family" --> FG_SCOPE["Scoped to family_id + guardian/member role"]
```

### 6.7 Employee & Corporate Organization Hierarchy

```mermaid
flowchart LR
  PA["Platform Super Admin"] --> APP["Approve Company Application"]
  APP --> CO["Company / Shop Owner (members + corporate_private.memberships)"]
  CO --> EMP_R["Retail Staff: owner / cashier / clerk + emilock_private.branch_staff"]
  CO --> ORG["corporate_branches -> corporate_departments -> corporate_teams"]
  ORG --> EMP_C["public.corporate_employees (unit_id, work_email)"]
```

### 6.8 Device Registration, Provisioning & Enrollment Lifecycle

```mermaid
flowchart LR
  REG["Pre-sale Stock OR Inline Ad-Hoc Sale"] --> DEV["public.devices (serial, imei1, imei2 masked tails)"]
  DEV --> AGR["public.agreements (enrollment_reference)"]
  AGR --> TOK["issue_device_enrollment_token() -> 7-day SHA-256 pairing token"]
  TOK --> EX["Android DeviceSyncJobService -> exchange_enrollment_token() -> 90-day credential"]
  EX --> HB["device_send_heartbeat() + device_report_health_by_token() + device_poll_commands()"]
```

### 6.9 Customer (Device User) & Guarantor Relationships (Live vs. Local Simplification)

```mermaid
erDiagram
  CUSTOMERS ||--o{ AGREEMENTS : purchases_live
  CUSTOMERS ||--o| CUSTOMER_ACCOUNTS : portal_login
  CUSTOMERS ||--o{ KYC_DOCUMENTS : kyc_files
  GUARANTORS ||--o{ AGREEMENT_GUARANTORS : legacy_guarantor_0_rows
  AGREEMENTS ||--o{ AGREEMENT_GUARANTORS : legacy_join_0_rows
  GUARANTORS ||--o| GUARANTOR_ACCOUNTS : legacy_portal_0_rows
```

### 6.10 Sales, EMI Schedule & Payment Ledger Architecture

```mermaid
flowchart TD
  SALE["complete_new_sale()"] --> CUST["public.customers (phone SELECT revoked)"]
  SALE --> DEV["public.devices (sold = true)"]
  SALE --> AGR["public.agreements"] -->|activate trigger| INST["public.installments"]
  AGR -->|zz_issue_agreement| FDOC["public.financial_documents (SHA-256 immutable JSON)"]
  PAY["post_payment() / reconcile_payment_link()"] --> ENT["public.entries (append-only, undo self-FK)"]
  ENT -->|zz_issue_receipt| FDOC
  ENT -->|zz_auto_restore_on_payment| CMD["device_commands UNLOCK / RELEASE_DEVICE"]
  KYC["Customer Photos & IDs"] -->|upload| BKT["storage.buckets: kyc-private (<shop>/<customer>/<id>)"]
  KYC --> META["public.kyc_documents"]
```

### 6.11 Product Dependency & Boundary Map

```mermaid
flowchart TB
  SHARED["Shared Auth (auth.users + aal2) & Edge Functions"] --> EMILOCK["EmiLock Retail (public retail + emilock_private)"]
  SHARED --> SAFETY["Safety Guard SaaS (corporate_private + public.corporate_*)"]
  SHARED --> FAMILY["Family Guard (public.fg_* + fg_private)"]
  EMILOCK -. "legacy bridge via shops(id) + agreements" .-> SAFETY
  FAMILY -. "disjoint household data (family_id)" .- SAFETY
```

### 6.12 Pre-Migration (`91`) vs. Post-`010500`/`010600` (`95`) Canonical Architecture (Now Applied Live)

```mermaid
flowchart LR
  subgraph Before_91["Prior Live State (91 Migrations)"]
    LCUST["customers"] --- LAGR["agreements (forced for all sales)"]
    LGUAR["guarantors + agreement_guarantors"]
  end
  subgraph Live_010500_010600["Current Live State (95 Migrations: 010500 + 010600 Applied)"]
    NCUST["customers (alt_phone, occupation, photo, signature)"] --- NSALE["sales + sale_items + sale_payments (Cash & EMI)"]
    NSALE --> NGUAR["sale_guarantors -> customers(id) (reference vs guarantor)"]
    NSALE -. "only for EMI" .-> NAGR["agreements + installments"]
    NDEV["devices"] --> NCAP["device_capabilities + corporate_asset_details"]
    NCOMP["companies"] --> NENT["product_entitlements"]
  end
```

---

## 7. Complete Database Functions and RPCs

### 7.1 Live PostgreSQL Functions (335 Total Across Application Schemas)

| Schema | Function | Parameters | Return Type | Security | Search Path | Tables Accessed | Tables Modified | Auth / Caller Notes |
|---|---|---|---|---|---|---|---|---|
| `corporate_private` | `audit_workspace_activity` | `(none)` | `trigger` | `SECURITY DEFINER` | `search_path=""` | `corporate_private.companies`, `corporate_private.workspace_activity` | `corporate_private.workspace_activity` | Caller / invoker RLS; execute: restricted |
| `corporate_private` | `bind_verified_device` | `p_company uuid, p_asset uuid, p_reservation uuid, p_provider_device_reference text` | `record` | `SECURITY DEFINER` | `search_path=""` | `corporate_private.companies`, `corporate_private.device_identities`, `corporate_private.enrollment_reservations`, `corporate_private.license_allocations`, `public.shops` | `corporate_private.device_identities`, `corporate_private.enrollment_reservations` | Caller / invoker RLS; execute: restricted |
| `corporate_private` | `branding_company` | `p_name text` | `uuid` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: authenticated |
| `corporate_private` | `clear_directory_scope` | `(none)` | `trigger` | `SECURITY INVOKER` | `search_path=""` | `old.revoked_at`, `old.role` | — | Caller / invoker RLS; execute: restricted |
| `corporate_private` | `corporate_review_company_application` | `p_application uuid, p_state text, p_reason text` | `uuid` | `SECURITY DEFINER` | `search_path=""` | `corporate_private.application_events`, `corporate_private.companies`, `corporate_private.company_applications`, `corporate_private.memberships`, `public.members`, `public.shops` | `corporate_private.application_events`, `corporate_private.companies`, `corporate_private.company_applications`, `corporate_private.memberships`, `public.members` | Checks public.members; execute: restricted |
| `corporate_private` | `corporate_submit_verified_company` | `p_legal_name text, p_display_name text, p_requested_seats integer, p_application uuid, p_details jsonb, p_company_owned boolean` | `uuid` | `SECURITY DEFINER` | `search_path=""` | `corporate_private.company_application_details` | `corporate_private.company_application_details` | Caller / invoker RLS; execute: restricted |
| `corporate_private` | `generate_fleet_reports` | `p_company uuid` | `integer` | `SECURITY DEFINER` | `search_path=""` | `corporate_private.companies`, `corporate_private.device_identities`, `corporate_private.enrollment_reservations`, `corporate_private.fleet_reports`, `corporate_private.license_allocations`, `corporate_private.report_schedules` | `corporate_private.fleet_reports`, `corporate_private.report_schedules` | Caller / invoker RLS; execute: restricted |
| `corporate_private` | `has_company_permission` | `p_company uuid, p_permission text` | `boolean` | `SECURITY DEFINER` | `search_path=""` | `corporate_private.companies`, `corporate_private.memberships`, `corporate_private.role_permissions`, `public.shops` | — | Requires AAL2 MFA; execute: authenticated |
| `corporate_private` | `is_platform_reviewer` | `(none)` | `boolean` | `SECURITY DEFINER` | `search_path=""` | `emilock_private.platform_admins` | — | Requires AAL2 MFA; Checks platform_admins; execute: restricted |
| `corporate_private` | `is_saas_company` | `p_company uuid` | `boolean` | `SECURITY DEFINER` | `search_path=""` | `corporate_private.companies` | — | Caller / invoker RLS; execute: authenticated |
| `corporate_private` | `observe_managed_app` | `p_company uuid, p_identity uuid, p_reference text, p_package text, p_installed boolean, p_observed_at timestamp with time zone` | `void` | `SECURITY DEFINER` | `search_path=""` | `corporate_private.app_observations`, `corporate_private.device_identities`, `corporate_private.managed_app_intents` | `corporate_private.app_observations` | Caller / invoker RLS; execute: restricted |
| `corporate_private` | `record_verified_device_release` | `p_company uuid, p_identity uuid, p_provider_reference text, p_receipt_reference text` | `boolean` | `SECURITY DEFINER` | `search_path=""` | `corporate_private.companies`, `corporate_private.device_identities`, `corporate_private.device_release_receipts`, `corporate_private.workspace_activity` | `corporate_private.device_identities`, `corporate_private.device_release_receipts`, `corporate_private.workspace_activity` | Caller / invoker RLS; execute: restricted |
| `corporate_private` | `record_verified_policy_receipt` | `p_company uuid, p_identity uuid, p_provider_reference text, p_version integer, p_outcome text, p_observed_at timestamp with time zone` | `void` | `SECURITY DEFINER` | `search_path=""` | `corporate_private.device_identities`, `corporate_private.device_policy_receipts`, `corporate_private.policy_versions` | `corporate_private.device_policy_receipts` | Caller / invoker RLS; execute: restricted |
| `corporate_private` | `rotate_verified_device` | `p_company uuid, p_asset uuid, p_identity uuid, p_reference text, p_previous_issue timestamp with time zone` | `text` | `SECURITY DEFINER` | `search_path=""` | `corporate_private.companies`, `corporate_private.device_identities`, `public.shops` | `corporate_private.device_identities` | Caller / invoker RLS; execute: restricted |
| `emilock_private` | `archive_agreement` | `p_shop uuid, p_loan uuid, p_archive boolean, p_reason text` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `emilock_private.release_receipts`, `public.agreements`, `public.cases`, `public.device_heartbeats`, `public.entries`, `public.installments` | `public.agreements` | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `emilock_private` | `archive_records` | `p_shop uuid, p_kind text, p_ids uuid[], p_archive boolean, p_reason text` | `void` | `SECURITY DEFINER` | `search_path=""` | `emilock_private.customer_accounts`, `emilock_private.device_enrollment_tokens`, `public.agreements`, `public.customers`, `public.devices`, `public.members` | `public.customers`, `public.devices` | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `emilock_private` | `assert_device_caller` | `p_agreement uuid, p_enrollment_token text` | `record` | `SECURITY DEFINER` | `search_path=""` | `emilock_private.device_enrollment_tokens`, `emilock_private.release_receipts`, `public.agreements` | — | Caller / invoker RLS; execute: restricted |
| `emilock_private` | `auto_restore_on_dispute` | `(none)` | `trigger` | `SECURITY DEFINER` | `search_path=""` | `emilock_private.loan_compliance_snapshot`, `public.agreements`, `public.device_control_commands` | `public.device_control_commands` | Caller / invoker RLS; execute: restricted |
| `emilock_private` | `auto_restore_on_payment` | `(none)` | `trigger` | `SECURITY DEFINER` | `search_path=""` | `emilock_private.loan_compliance_snapshot`, `public.agreements`, `public.device_control_commands` | `public.device_control_commands` | Caller / invoker RLS; execute: restricted |
| `emilock_private` | `borrower_status_by_token` | `p_agreement uuid, p_enrollment_token text` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `emilock_private.assert_device_caller`, `emilock_private.device_enrollment_tokens`, `public.agreements`, `public.corporate_device_assignments`, `public.corporate_employees`, `public.customers` | — | Caller / invoker RLS; execute: anon/authenticated |
| `emilock_private` | `branch_permissions` | `job text` | `text[]` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: restricted |
| `emilock_private` | `cancel_agreement` | `p_shop uuid, p_loan uuid, p_reason text` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `emilock_private.release_receipts`, `public.agreements`, `public.device_commands`, `public.device_control_commands`, `public.device_heartbeats`, `public.device_management_status` | `public.agreements`, `public.device_commands`, `public.device_control_commands` | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `emilock_private` | `cancel_unsettled_release` | `(none)` | `trigger` | `SECURITY DEFINER` | `search_path=""` | `public.device_commands`, `public.device_control_commands` | `public.device_control_commands` | Caller / invoker RLS; execute: restricted |
| `emilock_private` | `cash_close` | `p_shop uuid, p_day date, p_action text, p_previous uuid, p_counted bigint, p_note text, p_receipts bigint` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `emilock_private.cash_closes`, `public.entries`, `public.members`, `r.id` | `emilock_private.cash_closes` | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `emilock_private` | `cash_shift` | `p_shop uuid, p_branch text, p_action text, p_id uuid, p_revision integer, p_amount bigint, p_note text` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `emilock_private.till_events`, `emilock_private.tills`, `public.members`, `public.shops` | `emilock_private.till_events`, `emilock_private.tills` | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `emilock_private` | `check_device_identifiers` | `p_shop uuid, p_serial text, p_imei1 text, p_imei2 text` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `public.agreements`, `public.devices`, `public.members` | — | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `emilock_private` | `claim_customer_access` | `(none)` | `void` | `SECURITY DEFINER` | `search_path=""` | `auth.users`, `emilock_private.customer_access_invites`, `emilock_private.customer_accounts`, `public.customers`, `public.members` | `emilock_private.customer_access_invites`, `emilock_private.customer_accounts` | Checks public.members; execute: authenticated |
| `emilock_private` | `claim_guarantor_access` | `(none)` | `void` | `SECURITY DEFINER` | `search_path=""` | `emilock_private.guarantor_access_invites`, `emilock_private.guarantor_accounts`, `public.members` | `emilock_private.guarantor_access_invites`, `emilock_private.guarantor_accounts` | Checks public.members; execute: authenticated |
| `emilock_private` | `claim_owner` | `(none)` | `boolean` | `SECURITY DEFINER` | `search_path=""` | `emilock_private.pending_owners`, `public.members` | `emilock_private.pending_owners`, `public.members` | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `emilock_private` | `complete_device_control_command` | `p_shop uuid, p_command uuid` | `void` | `SECURITY DEFINER` | `search_path=""` | `public.device_control_commands`, `public.members` | `public.device_control_commands` | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `emilock_private` | `complete_new_sale` | `p_shop uuid, p_customer_id uuid, p_customer_mode text, p_customer_name text, p_customer_phone text, p_customer_email text, p_customer_address text, p_customer_notes text, p_device_source text, p_device_id uuid, p_brand text, p_model text, p_serial text, p_imei1 text, p_imei2 text, p_branch text, p_imei_override_reason text, p_price bigint, p_deposit bigint, p_fee bigint, p_bps integer, p_months integer, p_method text, p_first_due date, p_signer text, p_enrollment_status text, p_enrollment_note text, p_issue_token boolean, p_enrollment_reference text` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `emilock_private.device_enrollment_tokens`, `public.agreements`, `public.customers`, `public.devices`, `public.members`, `public.shops` | `emilock_private.device_enrollment_tokens`, `public.agreements`, `public.customers`, `public.devices` | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `emilock_private` | `compute_compatibility_status` | `(none)` | `trigger` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: restricted |
| `emilock_private` | `create_guarantor` | `p_shop uuid, p_name text, p_phone text, p_relation text, p_consent boolean` | `uuid` | `SECURITY DEFINER` | `search_path=""` | `public.guarantors`, `public.members` | `public.guarantors` | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `emilock_private` | `customer_device_policy` | `(none)` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `auth.users`, `emilock_private.customer_accounts`, `public.agreements`, `public.device_control_commands`, `public.device_control_notices`, `public.device_management_status` | — | Caller / invoker RLS; execute: authenticated |
| `emilock_private` | `customer_document` | `p_agreement uuid, p_reference text` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `auth.users`, `emilock_private.customer_accounts`, `public.agreements`, `public.entries`, `public.financial_documents` | — | Caller / invoker RLS; execute: authenticated |
| `emilock_private` | `customer_open_dispute` | `p_agreement uuid, p_reason text` | `uuid` | `SECURITY DEFINER` | `search_path=""` | `auth.users`, `emilock_private.customer_accounts`, `public.agreements`, `public.cases` | `public.cases` | Caller / invoker RLS; execute: authenticated |
| `emilock_private` | `customer_statement` | `(none)` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `auth.users`, `emilock_private.customer_accounts`, `public.agreements`, `public.cases`, `public.customers`, `public.devices` | — | Caller / invoker RLS; execute: authenticated |
| `emilock_private` | `data_management_summary` | `p_shop uuid` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `public.agreements`, `public.compliance_audit_logs`, `public.customers`, `public.devices`, `public.financial_documents`, `public.members` | — | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `emilock_private` | `derive_compliance_state` | `p_shop uuid, p_loan uuid` | `text` | `SECURITY DEFINER` | `search_path=""` | `emilock_private.loan_compliance_snapshot`, `emilock_private.release_receipts`, `public.agreements`, `public.device_control_commands`, `public.device_control_notices` | — | Caller / invoker RLS; execute: restricted |
| `emilock_private` | `device_ack_command` | `p_agreement uuid, p_command_id uuid, p_status text, p_failed_reason text, p_enrollment_token text` | `void` | `SECURITY DEFINER` | `search_path=""` | `emilock_private.device_enrollment_tokens`, `emilock_private.loan_compliance_snapshot`, `emilock_private.release_receipts`, `emilock_private.verify_device_caller`, `public.agreements`, `public.device_commands` | `emilock_private.device_enrollment_tokens`, `emilock_private.release_receipts`, `public.agreements`, `public.device_commands`, `public.device_control_commands` | Device token auth; execute: anon/authenticated |
| `emilock_private` | `device_control_overview` | `p_shop uuid` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `public.agreements`, `public.customers`, `public.device_control_commands`, `public.device_control_notices`, `public.device_handovers`, `public.device_heartbeats` | — | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `emilock_private` | `device_poll_commands` | `p_agreement uuid, p_enrollment_token text` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `emilock_private.assert_device_caller`, `public.device_commands`, `public.device_control_commands` | `public.device_commands`, `public.device_control_commands` | Caller / invoker RLS; execute: anon/authenticated |
| `emilock_private` | `device_report_location` | `p_agreement uuid, p_lat double precision, p_lng double precision, p_accuracy_m real, p_source text, p_enrollment_token text` | `void` | `SECURITY DEFINER` | `search_path=""` | `emilock_private.verify_device_caller`, `public.agreements`, `public.device_locations` | `public.device_locations` | Device token auth; execute: restricted |
| `emilock_private` | `device_send_heartbeat` | `p_agreement uuid, p_applied_state text, p_app_version text, p_battery_pct integer, p_network_type text, p_enrollment_token text` | `void` | `SECURITY DEFINER` | `search_path=""` | `emilock_private.assert_device_caller`, `public.device_heartbeats` | `public.device_heartbeats` | Caller / invoker RLS; execute: anon/authenticated |
| `emilock_private` | `device_sla_report` | `p_shop uuid` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `public.agreements`, `public.customers`, `public.device_sla_events`, `public.devices`, `public.members` | — | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `emilock_private` | `enforce_collection_hold` | `(none)` | `trigger` | `SECURITY DEFINER` | `search_path=""` | `public.cases` | — | Caller / invoker RLS; execute: restricted |
| `emilock_private` | `enqueue_device_command` | `p_shop uuid, p_loan uuid, p_device uuid, p_command_type text, p_idempotency_key text, p_payload jsonb, p_trigger_type text, p_from_state text, p_to_state text, p_actor_role text` | `uuid` | `SECURITY DEFINER` | `search_path=""` | `public.device_commands`, `public.device_sla_events` | `public.device_commands`, `public.device_sla_events` | Caller / invoker RLS; execute: restricted |
| `emilock_private` | `enqueue_push_dispatch` | `(none)` | `trigger` | `SECURITY DEFINER` | `search_path=""` | — | — | Caller / invoker RLS; execute: PUBLIC |
| `emilock_private` | `enroll_device` | `p_shop uuid, p_branch text, p_request uuid, p_name text, p_phone text, p_serial text, p_model text, p_metadata jsonb, p_consent boolean` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `emilock_private.device_enrollments`, `public.customers`, `public.devices`, `public.members`, `public.shops` | `emilock_private.device_enrollments`, `public.customers`, `public.devices` | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `emilock_private` | `exchange_enrollment_token` | `p_agreement uuid, p_pairing_token text` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `emilock_private.device_enrollment_tokens`, `emilock_private.release_receipts`, `public.agreements` | `emilock_private.device_enrollment_tokens`, `public.agreements` | Caller / invoker RLS; execute: anon/authenticated |
| `emilock_private` | `export_compliance_audit` | `p_shop uuid` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `public.compliance_audit_logs`, `public.members` | — | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `emilock_private` | `get_shop_manual_control_mode` | `p_shop uuid` | `boolean` | `SECURITY DEFINER` | `search_path=""` | `public.members`, `public.shops` | — | Checks public.members; execute: authenticated |
| `emilock_private` | `guarantor_dashboard` | `(none)` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `auth.users`, `emilock_private.guarantor_accounts`, `public.guarantors`, `public.shops` | — | Caller / invoker RLS; execute: authenticated |
| `emilock_private` | `guarantor_loans_json` | `p_shop uuid, p_guarantor uuid` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `public.agreement_guarantors`, `public.agreements`, `public.customers`, `public.devices`, `public.entries`, `public.installments` | — | Caller / invoker RLS; execute: restricted |
| `emilock_private` | `guarantor_overview` | `p_shop uuid` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `emilock_private.guarantor_access_invites`, `emilock_private.guarantor_accounts`, `public.guarantors`, `public.members` | — | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `emilock_private` | `guard_active_record` | `(none)` | `trigger` | `SECURITY DEFINER` | `search_path=""` | `public.customers`, `public.devices` | — | Caller / invoker RLS; execute: restricted |
| `emilock_private` | `guard_assistance_request` | `(none)` | `trigger` | `SECURITY DEFINER` | `search_path=""` | `emilock_private.device_enrollment_tokens`, `emilock_private.release_receipts`, `public.agreements`, `public.device_heartbeats` | — | Caller / invoker RLS; execute: restricted |
| `emilock_private` | `guard_shop_management_mode` | `(none)` | `trigger` | `SECURITY DEFINER` | `search_path=""` | `emilock_private.platform_admins`, `old.management_mode` | — | Checks platform_admins; execute: restricted |
| `emilock_private` | `guard_staff_scope` | `(none)` | `trigger` | `SECURITY DEFINER` | `search_path=""` | `emilock_private.branch_staff`, `public.members` | — | Checks public.members; execute: restricted |
| `emilock_private` | `invite_customer` | `p_shop uuid, p_customer uuid, p_email text` | `void` | `SECURITY DEFINER` | `search_path=""` | `emilock_private.customer_access_invites`, `emilock_private.customer_accounts`, `public.members` | `emilock_private.customer_access_invites` | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `emilock_private` | `invite_guarantor` | `p_shop uuid, p_guarantor uuid, p_email text` | `void` | `SECURITY DEFINER` | `search_path=""` | `emilock_private.guarantor_access_invites`, `emilock_private.guarantor_accounts`, `public.guarantors`, `public.members` | `emilock_private.guarantor_access_invites` | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `emilock_private` | `issue_device_control_command` | `p_shop uuid, p_loan uuid, p_action text, p_reason text` | `uuid` | `SECURITY DEFINER` | `search_path=""` | `emilock_private.loan_compliance_snapshot`, `public.agreements`, `public.device_control_commands`, `public.members`, `public.shops` | `public.device_control_commands` | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `emilock_private` | `issue_device_enrollment_token` | `p_shop uuid, p_loan uuid` | `text` | `SECURITY DEFINER` | `search_path=""` | `emilock_private.device_enrollment_tokens`, `emilock_private.release_receipts`, `public.agreements`, `public.members` | `emilock_private.device_enrollment_tokens`, `public.agreements` | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `emilock_private` | `issue_document` | `(none)` | `trigger` | `SECURITY DEFINER` | `search_path=""` | `public.agreements`, `public.devices`, `public.financial_documents`, `public.installments`, `public.shops` | `public.financial_documents` | Caller / invoker RLS; execute: restricted |
| `emilock_private` | `issue_qr_session` | `p_shop uuid, p_loan uuid, p_qr_kind text, p_ttl_minutes integer` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `emilock_private.enrollment_qr_sessions`, `public.agreements`, `public.members` | `emilock_private.enrollment_qr_sessions` | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `emilock_private` | `link_agreement_guarantor` | `p_shop uuid, p_loan uuid, p_guarantor uuid` | `void` | `SECURITY DEFINER` | `search_path=""` | `public.agreement_guarantors`, `public.agreements`, `public.guarantors`, `public.members` | `public.agreement_guarantors` | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `emilock_private` | `link_customer` | `p_shop uuid, p_customer uuid, p_email text, p_account uuid` | `void` | `SECURITY DEFINER` | `search_path=""` | `auth.users`, `emilock_private.customer_accounts`, `public.members` | `emilock_private.customer_accounts` | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `emilock_private` | `list_device_compatibility` | `p_shop uuid, p_manufacturer text, p_status text, p_search text, p_limit integer, p_offset integer` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `public.device_compatibility_registry`, `public.members` | — | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `emilock_private` | `list_registered_devices_overview` | `p_shop uuid, p_search text, p_status text, p_limit integer, p_offset integer` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `emilock_private.enrollment_qr_sessions`, `public.agreements`, `public.customers`, `public.device_compatibility_registry`, `public.device_heartbeats`, `public.devices` | — | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `emilock_private` | `loan_compliance_snapshot` | `p_shop uuid, p_loan uuid` | `record` | `SECURITY DEFINER` | `search_path=""` | `public.agreements`, `public.cases`, `public.device_control_commands`, `public.device_control_notices`, `public.entries`, `public.installments` | — | Caller / invoker RLS; execute: restricted |
| `emilock_private` | `lock_disputed_agreement` | `(none)` | `trigger` | `SECURITY DEFINER` | `search_path=""` | `public.agreements`, `public.members` | — | Requires AAL2 MFA; Checks public.members; execute: restricted |
| `emilock_private` | `lookup_customer_by_phone` | `p_shop uuid, p_phone text` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `public.agreements`, `public.customers`, `public.members` | — | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `emilock_private` | `lookup_device_enrollment` | `p_shop uuid, p_reference uuid` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `emilock_private.device_enrollments`, `public.members` | — | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `emilock_private` | `manage_borrower_link` | `p_shop uuid, p_loan uuid, p_revoke boolean` | `text` | `SECURITY DEFINER` | `search_path=""` | `emilock_private.borrower_links`, `public.agreements`, `public.members` | `emilock_private.borrower_links` | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `emilock_private` | `mirror_control_command` | `(none)` | `trigger` | `SECURITY DEFINER` | `search_path=""` | `public.members` | — | Checks public.members; execute: restricted |
| `emilock_private` | `normalize_indian_mobile` | `p_raw text` | `text` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: restricted |
| `emilock_private` | `normalize_indian_phone` | `p_raw text` | `text` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: restricted |
| `emilock_private` | `operations_summary` | `p_shop uuid, p_branch text` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `emilock_private.release_receipts`, `emilock_private.tills`, `public.agreements`, `public.device_commands`, `public.device_heartbeats`, `public.devices` | — | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `emilock_private` | `post_cash` | `p_shop uuid, p_loan uuid, p_amount bigint, p_ref text` | `uuid` | `SECURITY DEFINER` | `search_path=""` | — | — | Caller / invoker RLS; execute: authenticated |
| `emilock_private` | `post_payment` | `p_shop uuid, p_loan uuid, p_amount bigint, p_ref text, p_mode text` | `uuid` | `SECURITY DEFINER` | `search_path=""` | `public.agreements`, `public.entries`, `public.members` | `public.entries` | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `emilock_private` | `prevent_mutation` | `(none)` | `trigger` | `SECURITY DEFINER` | `search_path=""` | — | — | Caller / invoker RLS; execute: restricted |
| `emilock_private` | `prevent_retired_assignment` | `(none)` | `trigger` | `SECURITY DEFINER` | `search_path=""` | `public.agreements` | — | Caller / invoker RLS; execute: restricted |
| `emilock_private` | `push_event` | `(none)` | `trigger` | `SECURITY DEFINER` | `search_path=""` | `emilock_private.device_enrollment_tokens`, `emilock_private.push_jobs`, `emilock_private.push_tokens` | `emilock_private.push_jobs`, `emilock_private.push_tokens` | Caller / invoker RLS; execute: restricted |
| `emilock_private` | `queue_automated_reminder` | `p_shop uuid, p_loan uuid, p_channel text, p_note text` | `uuid` | `SECURITY DEFINER` | `search_path=""` | `public.agreements`, `public.device_control_notices`, `public.members` | `public.device_control_notices` | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `emilock_private` | `read_borrower_link` | `p_agreement uuid, p_access_code text` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `emilock_private.borrower_links`, `emilock_private.release_receipts`, `public.agreements`, `public.customers`, `public.devices`, `public.entries` | — | Caller / invoker RLS; execute: anon/authenticated |
| `emilock_private` | `record_device_handover` | `p_shop uuid, p_loan uuid, p_box_sealed boolean, p_imei_matched boolean, p_kfs_explained boolean, p_dpc_disclosed boolean, p_signer_name text` | `uuid` | `SECURITY DEFINER` | `search_path=""` | `public.agreements`, `public.device_handovers`, `public.members` | `public.device_handovers` | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `emilock_private` | `record_device_notice` | `p_shop uuid, p_loan uuid, p_notice_type text, p_channel text, p_note text` | `uuid` | `SECURITY DEFINER` | `search_path=""` | `public.agreements`, `public.device_control_notices`, `public.members` | `public.device_control_notices` | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `emilock_private` | `record_device_return` | `p_shop uuid, p_device uuid, p_reason text` | `void` | `SECURITY DEFINER` | `search_path=""` | `emilock_private.loan_compliance_snapshot`, `emilock_private.release_receipts`, `public.agreements`, `public.device_heartbeats`, `public.device_management_status`, `public.devices` | `public.devices` | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `emilock_private` | `record_kyc_document` | `p_shop uuid, p_customer uuid, p_object_path text, p_doc_type text, p_mime_type text, p_size_bytes bigint, p_sha256_hex text` | `uuid` | `SECURITY DEFINER` | `search_path=""` | `public.kyc_documents`, `public.members` | `public.kyc_documents` | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `emilock_private` | `record_till_entry` | `(none)` | `trigger` | `SECURITY DEFINER` | `search_path=""` | `emilock_private.till_events`, `emilock_private.tills`, `public.entries` | `emilock_private.till_events`, `emilock_private.tills` | Caller / invoker RLS; execute: restricted |
| `emilock_private` | `redeem_customer_qr_link` | `p_code text` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `auth.users`, `emilock_private.customer_accounts`, `emilock_private.enrollment_qr_sessions`, `public.agreements`, `public.customers`, `public.members` | `emilock_private.customer_accounts`, `emilock_private.enrollment_qr_sessions` | Checks public.members; execute: authenticated |
| `emilock_private` | `register_device_inventory` | `p_shop uuid, p_brand text, p_model text, p_serial text, p_imei1 text, p_imei2 text, p_branch text, p_purchase_price bigint, p_down_payment bigint` | `uuid` | `SECURITY DEFINER` | `search_path=""` | `public.devices`, `public.members`, `public.shops` | `public.devices` | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `emilock_private` | `reject_background_location` | `(none)` | `trigger` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: restricted |
| `emilock_private` | `reject_released_enrollment` | `(none)` | `trigger` | `SECURITY DEFINER` | `search_path=""` | `emilock_private.release_receipts` | — | Caller / invoker RLS; execute: restricted |
| `emilock_private` | `renew_device_credential` | `p_agreement uuid, p_enrollment_token text` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `emilock_private.assert_device_caller`, `emilock_private.device_enrollment_tokens`, `public.agreements` | `emilock_private.device_enrollment_tokens`, `public.agreements` | Caller / invoker RLS; execute: anon/authenticated |
| `emilock_private` | `report_device_dpc_status` | `p_agreement uuid, p_enrollment_mode text, p_applied_tier text, p_app_version text, p_completed_command uuid` | `void` | `SECURITY DEFINER` | `search_path=""` | `auth.users`, `emilock_private.customer_accounts`, `public.agreements`, `public.device_management_status` | `public.device_management_status` | Caller / invoker RLS; execute: restricted |
| `emilock_private` | `retire_control_delivery` | `(none)` | `trigger` | `SECURITY DEFINER` | `search_path=""` | `public.device_commands` | `public.device_commands` | Caller / invoker RLS; execute: restricted |
| `emilock_private` | `review_kyc_document` | `p_shop uuid, p_doc_id uuid, p_status text, p_note text` | `void` | `SECURITY DEFINER` | `search_path=""` | `public.kyc_documents`, `public.members` | `public.kyc_documents` | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `emilock_private` | `revoke_device_enrollment_token` | `p_shop uuid, p_loan uuid, p_reason text` | `void` | `SECURITY DEFINER` | `search_path=""` | `emilock_private.device_enrollment_tokens`, `emilock_private.push_jobs`, `emilock_private.push_tokens`, `public.agreements`, `public.members` | `emilock_private.device_enrollment_tokens`, `emilock_private.push_jobs`, `emilock_private.push_tokens`, `public.agreements` | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `emilock_private` | `run_push_worker` | `(none)` | `void` | `SECURITY DEFINER` | `search_path=""` | `vault.decrypted_secrets` | — | Caller / invoker RLS; execute: restricted |
| `emilock_private` | `set_inventory_integration` | `p_shop uuid, p_enabled boolean` | `boolean` | `SECURITY DEFINER` | `search_path=""` | `public.members`, `public.shops` | `public.shops` | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `emilock_private` | `set_qa_fixture_mode` | `p_shop uuid, p_loan uuid, p_enabled boolean, p_simulated_dpd integer` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `public.agreements`, `public.device_control_notices`, `public.members` | `public.agreements`, `public.device_control_notices` | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `emilock_private` | `set_shop_manual_control_mode` | `p_shop uuid, p_manual_mode boolean` | `boolean` | `SECURITY DEFINER` | `search_path=""` | `public.members`, `public.shops` | `public.shops` | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `emilock_private` | `set_staff` | `p_shop uuid, p_account uuid, p_role text` | `void` | `SECURITY DEFINER` | `search_path=""` | `auth.users`, `public.members` | `public.members` | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `emilock_private` | `signal_workspace` | `(none)` | `trigger` | `SECURITY DEFINER` | `search_path=""` | `public.access_signals`, `public.workspace_signals` | `public.access_signals`, `public.workspace_signals` | Caller / invoker RLS; execute: restricted |
| `emilock_private` | `staff_list` | `p_shop uuid` | `record` | `SECURITY DEFINER` | `search_path=""` | `auth.users`, `public.members` | — | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `emilock_private` | `unlink_agreement_guarantor` | `p_shop uuid, p_loan uuid` | `void` | `SECURITY DEFINER` | `search_path=""` | `public.agreement_guarantors`, `public.members` | `public.agreement_guarantors` | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `emilock_private` | `unlink_customer` | `p_shop uuid, p_customer uuid` | `void` | `SECURITY DEFINER` | `search_path=""` | `emilock_private.customer_access_invites`, `emilock_private.customer_accounts`, `public.members` | `emilock_private.customer_access_invites`, `emilock_private.customer_accounts` | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `emilock_private` | `unlink_guarantor_account` | `p_shop uuid, p_guarantor uuid` | `void` | `SECURITY DEFINER` | `search_path=""` | `emilock_private.guarantor_access_invites`, `emilock_private.guarantor_accounts`, `public.members` | `emilock_private.guarantor_access_invites`, `emilock_private.guarantor_accounts` | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `emilock_private` | `update_agreement_enrollment_status` | `p_shop uuid, p_loan uuid, p_status text, p_note text` | `void` | `SECURITY DEFINER` | `search_path=""` | `emilock_private.release_receipts`, `public.agreements`, `public.device_heartbeats`, `public.members` | `public.agreements` | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `emilock_private` | `update_shop_compliance` | `p_shop uuid, p_gro_name text, p_gro_email text, p_gro_phone text, p_upi_vpa text, p_late_fee_bps integer` | `void` | `SECURITY DEFINER` | `search_path=""` | `public.members`, `public.shops` | `public.shops` | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `emilock_private` | `update_shop_provisioning` | `p_shop uuid, p_apk_download_url text, p_apk_sha256 text, p_api_base_url text` | `void` | `SECURITY DEFINER` | `search_path=""` | `public.members`, `public.shops` | `public.shops` | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `emilock_private` | `update_shop_support` | `p_shop uuid, p_shop_address text, p_shop_phone text, p_shop_maps_url text` | `void` | `SECURITY DEFINER` | `search_path=""` | `public.members`, `public.shops` | `public.shops` | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `emilock_private` | `upsert_device_compatibility` | `p_shop uuid, p_manufacturer text, p_model text, p_android_version text, p_firmware_version text, p_app_version text, p_capabilities jsonb, p_authorization_status text, p_enrollment_validation text, p_emergency_access_validation text, p_offline_recovery_validation text, p_safe_restoration_validation text, p_permanent_release_validation text, p_known_limitations text, p_test_evidence text, p_last_tested_at date` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `public.device_compatibility_registry`, `public.members` | `public.device_compatibility_registry` | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `emilock_private` | `validate_and_consume_qr_session` | `p_shop uuid, p_qr_kind text, p_code text` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `emilock_private.enrollment_qr_sessions`, `public.members` | `emilock_private.enrollment_qr_sessions` | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `emilock_private` | `verify_device_caller` | `p_agreement uuid, p_enrollment_token text` | `record` | `SECURITY DEFINER` | `search_path=""` | `emilock_private.device_enrollment_tokens`, `emilock_private.release_receipts`, `public.agreements` | — | Caller / invoker RLS; execute: restricted |
| `emilock_private` | `void_wrong_sale` | `p_shop uuid, p_loan uuid, p_reason text` | `void` | `SECURITY DEFINER` | `search_path=""` | `emilock_private.device_enrollment_tokens`, `emilock_private.enrollment_qr_sessions`, `emilock_private.release_receipts`, `emilock_private.return_cases`, `public.agreements`, `public.cases` | `emilock_private.device_enrollment_tokens`, `emilock_private.enrollment_qr_sessions`, `public.agreements`, `public.device_commands`, `public.device_control_commands` | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `emilock_private` | `write_compliance_audit` | `p_shop uuid, p_loan uuid, p_actor_role text, p_event_type text, p_from_state text, p_to_state text, p_details jsonb` | `void` | `SECURITY DEFINER` | `search_path=""` | `public.compliance_audit_logs` | `public.compliance_audit_logs` | Caller / invoker RLS; execute: restricted |
| `fg_private` | `authenticate_device` | `p_token text` | `fg_devices` | `SECURITY DEFINER` | `search_path=""` | `fg_private.fg_device_tokens`, `public.fg_devices` | `fg_private.fg_device_tokens` | Caller / invoker RLS; execute: PUBLIC |
| `fg_private` | `is_family_guardian` | `p_family uuid` | `boolean` | `SECURITY DEFINER` | `search_path=""` | `public.fg_members` | — | Caller / invoker RLS; execute: PUBLIC |
| `fg_private` | `is_family_member` | `p_family uuid` | `boolean` | `SECURITY DEFINER` | `search_path=""` | `public.fg_members` | — | Caller / invoker RLS; execute: PUBLIC |
| `fg_private` | `write_audit` | `p_family uuid, p_actor_role text, p_event_type text, p_target_type text, p_target_id uuid, p_summary text, p_details jsonb` | `void` | `SECURITY DEFINER` | `search_path=""` | `public.fg_audit_logs` | `public.fg_audit_logs` | Caller / invoker RLS; execute: PUBLIC |
| `public` | `activate` | `(none)` | `trigger` | `SECURITY DEFINER` | `search_path=""` | `public.customers`, `public.devices`, `public.installments`, `public.schedule` | `public.devices`, `public.installments` | Caller / invoker RLS; execute: restricted |
| `public` | `admin_device_release` | `p_shop uuid, p_loan uuid, p_reason text` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `emilock_private.device_enrollment_tokens`, `emilock_private.loan_compliance_snapshot`, `emilock_private.release_receipts`, `public.agreements`, `public.device_commands`, `public.members` | — | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `public` | `archive_agreement` | `p_shop uuid, p_loan uuid, p_archive boolean, p_reason text` | `jsonb` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: authenticated |
| `public` | `archive_records` | `p_shop uuid, p_kind text, p_ids uuid[], p_archive boolean, p_reason text` | `void` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: authenticated |
| `public` | `attach_payment_link` | `p_shop uuid, p_id uuid, p_provider text, p_url text` | `void` | `SECURITY DEFINER` | `search_path=""` | `emilock_private.payment_links` | `emilock_private.payment_links` | Caller / invoker RLS; execute: restricted |
| `public` | `borrower_status_by_token` | `p_agreement uuid, p_enrollment_token text` | `jsonb` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: anon/authenticated |
| `public` | `branch_admin` | `p_shop uuid, p_action text, p_data jsonb` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `auth.users`, `emilock_private.branch_staff`, `public.access_signals`, `public.members`, `public.shops`, `public.workspace_signals` | `emilock_private.branch_staff`, `public.access_signals`, `public.workspace_signals` | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `public` | `branch_workspace` | `p_shop uuid, p_action text, p_data jsonb` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `emilock_private.branch_staff`, `public.agreements`, `public.cases`, `public.customers`, `public.devices`, `public.entries` | `public.devices`, `public.entries` | Requires AAL2 MFA; execute: authenticated |
| `public` | `can_access_kyc` | `object_name text` | `boolean` | `SECURITY INVOKER` | `search_path=""` | `public.customers`, `public.members` | — | Checks public.members; execute: authenticated |
| `public` | `cancel_agreement` | `p_shop uuid, p_loan uuid, p_reason text` | `jsonb` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: authenticated |
| `public` | `cash_close` | `p_shop uuid, p_day date, p_action text, p_previous uuid, p_counted bigint, p_note text, p_receipts bigint` | `jsonb` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: authenticated |
| `public` | `cash_shift` | `p_shop uuid, p_branch text, p_action text, p_id uuid, p_revision integer, p_amount bigint, p_note text` | `jsonb` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: authenticated |
| `public` | `check_device_identifiers` | `p_shop uuid, p_serial text, p_imei1 text, p_imei2 text` | `jsonb` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: authenticated |
| `public` | `check_entry` | `(none)` | `trigger` | `SECURITY DEFINER` | `search_path=""` | `emilock_private.branch_staff`, `emilock_private.payment_links`, `public.agreements`, `public.devices`, `public.entries`, `public.installments` | — | Requires AAL2 MFA; Checks public.members; execute: restricted |
| `public` | `claim_customer_access` | `(none)` | `void` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: authenticated |
| `public` | `claim_guarantor_access` | `(none)` | `void` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: authenticated |
| `public` | `claim_owner` | `(none)` | `boolean` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: authenticated |
| `public` | `claim_push` | `(none)` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `emilock_private.device_enrollment_tokens`, `emilock_private.push_jobs`, `emilock_private.push_tokens`, `emilock_private.release_receipts` | `emilock_private.push_jobs` | Caller / invoker RLS; execute: restricted |
| `public` | `complete_device_control_command` | `p_shop uuid, p_command uuid` | `void` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: authenticated |
| `public` | `complete_new_sale` | `p_shop uuid, p_customer_id uuid, p_customer_mode text, p_customer_name text, p_customer_phone text, p_customer_email text, p_customer_address text, p_customer_notes text, p_device_source text, p_device_id uuid, p_brand text, p_model text, p_serial text, p_imei1 text, p_imei2 text, p_branch text, p_imei_override_reason text, p_price bigint, p_deposit bigint, p_fee bigint, p_bps integer, p_months integer, p_method text, p_first_due date, p_signer text, p_enrollment_status text, p_enrollment_note text, p_issue_token boolean, p_enrollment_reference text` | `jsonb` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: authenticated |
| `public` | `corporate_accept_consent_by_token` | `p_agreement uuid, p_version integer, p_enrollment_token text` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `emilock_private.assert_device_caller`, `public.corporate_consent_acceptances`, `public.corporate_consent_versions`, `public.corporate_device_assignments` | `public.corporate_consent_acceptances` | Caller / invoker RLS; execute: anon/authenticated |
| `public` | `corporate_accept_invitation` | `p_invitation uuid` | `uuid` | `SECURITY DEFINER` | `search_path=""` | `auth.users`, `corporate_private.companies`, `corporate_private.company_invitations`, `corporate_private.memberships`, `corporate_private.workspace_activity`, `public.shops` | `corporate_private.company_invitations`, `corporate_private.memberships`, `corporate_private.workspace_activity` | Requires AAL2 MFA; execute: authenticated |
| `public` | `corporate_acknowledge_disclosure` | `p_identity uuid, p_credential text, p_assignment uuid, p_disclosure uuid` | `timestamp with time zone` | `SECURITY DEFINER` | `search_path=""` | `corporate_private.companies`, `corporate_private.device_identities`, `corporate_private.disclosure_acknowledgements`, `public.corporate_asset_assignments`, `public.corporate_device_disclosure` | `corporate_private.disclosure_acknowledgements` | Caller / invoker RLS; execute: anon/authenticated |
| `public` | `corporate_agreement_receipt` | `p_application uuid` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `corporate_private.company_applications`, `corporate_private.registration_acceptances` | — | Requires AAL2 MFA; execute: authenticated |
| `public` | `corporate_allocate_licenses` | `p_company uuid, p_seats integer, p_expires_at timestamp with time zone, p_reason text` | `uuid` | `SECURITY DEFINER` | `search_path=""` | `corporate_private.companies`, `corporate_private.license_allocations`, `public.shops` | `corporate_private.license_allocations` | Caller / invoker RLS; execute: authenticated |
| `public` | `corporate_allocate_term` | `p_company uuid, p_seats integer, p_term text, p_reason text` | `uuid` | `SECURITY DEFINER` | `search_path=""` | `corporate_private.license_allocations` | `corporate_private.license_allocations` | Caller / invoker RLS; execute: authenticated |
| `public` | `corporate_allocation_page` | `p_company uuid, p_after uuid` | `record` | `SECURITY DEFINER` | `search_path=""` | `corporate_private.license_allocations`, `corporate_private.license_changes` | — | Caller / invoker RLS; execute: authenticated |
| `public` | `corporate_application_verification` | `p_application uuid` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `corporate_private.company_application_details`, `corporate_private.company_applications` | — | Requires AAL2 MFA; execute: authenticated |
| `public` | `corporate_asset_policy_status` | `p_company uuid, p_asset uuid` | `record` | `SECURITY DEFINER` | `search_path=""` | `corporate_private.device_identities`, `corporate_private.device_policy_receipts`, `corporate_private.policy_versions`, `public.corporate_assets` | — | Checks corporate permission; execute: authenticated |
| `public` | `corporate_assign_device` | `p_shop uuid, p_loan uuid, p_employee_id uuid, p_note text` | `uuid` | `SECURITY DEFINER` | `search_path=""` | `public.agreements`, `public.corporate_device_assignments`, `public.corporate_employees`, `public.members` | `public.agreements`, `public.corporate_device_assignments` | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `public` | `corporate_assignment_history` | `p_shop uuid, p_loan uuid` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `public.corporate_device_assignments`, `public.corporate_employees`, `public.members` | — | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `public` | `corporate_case_diagnostics` | `p_company uuid, p_case uuid, p_action text` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `auth.uid`, `corporate_private.companies`, `corporate_private.device_identities`, `corporate_private.support_case_messages`, `corporate_private.support_cases`, `corporate_private.workspace_activity` | `corporate_private.support_case_messages`, `corporate_private.support_cases`, `corporate_private.workspace_activity` | Checks corporate permission; execute: authenticated |
| `public` | `corporate_change_asset_assignment` | `p_company uuid, p_asset uuid, p_employee uuid` | `uuid` | `SECURITY DEFINER` | `search_path=""` | `public.corporate_asset_assignments`, `public.corporate_assets`, `public.corporate_employees` | `public.corporate_asset_assignments` | Checks corporate permission; execute: authenticated |
| `public` | `corporate_change_company_member` | `p_company uuid, p_member uuid, p_role text, p_revoke boolean` | `void` | `SECURITY DEFINER` | `search_path=""` | `auth.uid`, `corporate_private.memberships`, `corporate_private.workspace_activity` | `corporate_private.memberships`, `corporate_private.workspace_activity` | Checks corporate permission; execute: authenticated |
| `public` | `corporate_company_branding` | `p_company uuid` | `record` | `SECURITY DEFINER` | `search_path=""` | `public.corporate_company_settings` | — | Checks corporate permission; execute: authenticated |
| `public` | `corporate_company_support` | `p_company uuid` | `record` | `SECURITY DEFINER` | `search_path=""` | `public.corporate_company_settings` | — | Checks corporate permission; execute: authenticated |
| `public` | `corporate_compliance_page` | `p_company uuid, p_after text, p_exceptions boolean` | `record` | `SECURITY DEFINER` | `search_path=""` | `corporate_private.device_identities`, `corporate_private.device_policy_receipts`, `corporate_private.disclosure_acknowledgements`, `corporate_private.disclosures`, `corporate_private.policy_versions`, `public.corporate_asset_assignments` | — | Checks corporate permission; execute: authenticated |
| `public` | `corporate_create_asset` | `p_company uuid, p_asset_tag text, p_display_name text, p_branch uuid` | `uuid` | `SECURITY DEFINER` | `search_path=""` | `public.corporate_assets` | `public.corporate_assets` | Checks corporate permission; execute: authenticated |
| `public` | `corporate_create_unit` | `p_company uuid, p_kind text, p_name text, p_parent uuid` | `uuid` | `SECURITY DEFINER` | `search_path=""` | `public.corporate_branches`, `public.corporate_departments`, `public.corporate_teams` | `public.corporate_branches`, `public.corporate_departments`, `public.corporate_teams` | Checks corporate permission; execute: authenticated |
| `public` | `corporate_device_assignment_summary` | `p_identity uuid, p_credential text` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `corporate_private.device_identities`, `public.corporate_asset_assignments`, `public.corporate_employees` | — | Caller / invoker RLS; execute: anon/authenticated |
| `public` | `corporate_device_desired_policy` | `p_identity uuid, p_credential text` | `record` | `SECURITY DEFINER` | `search_path=""` | `corporate_private.device_identities`, `corporate_private.policy_versions` | — | Caller / invoker RLS; execute: anon/authenticated |
| `public` | `corporate_device_disclosure` | `p_identity uuid, p_credential text` | `record` | `SECURITY DEFINER` | `search_path=""` | `corporate_private.device_identities`, `corporate_private.disclosure_acknowledgements`, `corporate_private.disclosures`, `public.corporate_asset_assignments` | — | Caller / invoker RLS; execute: anon/authenticated |
| `public` | `corporate_device_profile` | `p_identity uuid, p_credential text` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `corporate_private.device_identities`, `public.corporate_assets`, `public.shops` | — | Caller / invoker RLS; execute: anon/authenticated |
| `public` | `corporate_device_snapshot` | `p_identity uuid, p_credential text` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `corporate_private.device_identities`, `corporate_private.device_policy_receipts`, `corporate_private.policy_versions`, `public.corporate_company_settings`, `public.corporate_device_desired_policy`, `public.corporate_device_disclosure` | — | Caller / invoker RLS; execute: anon/authenticated |
| `public` | `corporate_device_support` | `p_identity uuid, p_credential text` | `record` | `SECURITY DEFINER` | `search_path=""` | `corporate_private.device_identities`, `public.corporate_company_settings` | — | Caller / invoker RLS; execute: anon/authenticated |
| `public` | `corporate_directory_access` | `p_company uuid` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `auth.users`, `corporate_private.memberships` | — | Checks corporate permission; execute: authenticated |
| `public` | `corporate_employee_directory` | `p_company uuid, p_after text` | `record` | `SECURITY DEFINER` | `search_path=""` | `public.corporate_employees` | — | Checks corporate permission; execute: authenticated |
| `public` | `corporate_import_employees` | `p_company uuid, p_rows jsonb` | `integer` | `SECURITY DEFINER` | `search_path=""` | — | — | Checks corporate permission; execute: authenticated |
| `public` | `corporate_inventory_page` | `p_company uuid, p_query text, p_state text, p_after text` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `corporate_private.device_identities`, `corporate_private.enrollment_reservations`, `public.corporate_asset_assignments`, `public.corporate_assets`, `public.corporate_branches`, `public.corporate_employees` | — | Checks corporate permission; execute: authenticated |
| `public` | `corporate_invite_member` | `p_company uuid, p_email text, p_role text` | `uuid` | `SECURITY DEFINER` | `search_path=""` | `auth.users`, `corporate_private.company_invitations`, `corporate_private.workspace_activity` | `corporate_private.company_invitations`, `corporate_private.workspace_activity` | Checks corporate permission; execute: authenticated |
| `public` | `corporate_license_totals` | `p_company uuid` | `record` | `SECURITY DEFINER` | `search_path=""` | `corporate_private.license_allocations` | — | Checks corporate permission; execute: authenticated |
| `public` | `corporate_license_usage` | `p_company uuid` | `record` | `SECURITY DEFINER` | `search_path=""` | `corporate_private.device_identities`, `corporate_private.enrollment_reservations`, `corporate_private.license_allocations` | — | Checks corporate permission; execute: authenticated |
| `public` | `corporate_list_applications` | `p_review_queue boolean, p_before timestamp with time zone, p_before_id uuid` | `record` | `SECURITY DEFINER` | `search_path=""` | `corporate_private.company_applications` | — | Requires AAL2 MFA; execute: authenticated |
| `public` | `corporate_list_company_members` | `p_company uuid` | `record` | `SECURITY DEFINER` | `search_path=""` | `auth.users`, `corporate_private.memberships` | — | Checks corporate permission; execute: authenticated |
| `public` | `corporate_list_employees` | `p_shop uuid, p_search text` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `public.corporate_employees`, `public.members` | — | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `public` | `corporate_list_managed_apps` | `p_shop uuid` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `public.corporate_managed_apps`, `public.members` | — | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `public` | `corporate_list_workspaces` | `(none)` | `record` | `SECURITY DEFINER` | `search_path=""` | `corporate_private.memberships`, `public.shops` | — | Checks corporate permission; execute: authenticated |
| `public` | `corporate_management_requests` | `p_company uuid` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `corporate_private.app_observations`, `corporate_private.device_identities`, `corporate_private.managed_app_intents`, `corporate_private.policy_versions` | — | Checks corporate permission; execute: authenticated |
| `public` | `corporate_offboard_batch` | `p_company uuid, p_ids uuid[]` | `integer` | `SECURITY DEFINER` | `search_path=""` | `public.corporate_employees` | — | Checks corporate permission; execute: authenticated |
| `public` | `corporate_offboard_employee` | `p_company uuid, p_employee uuid` | `void` | `SECURITY DEFINER` | `search_path=""` | `public.corporate_asset_assignments`, `public.corporate_employees` | `public.corporate_asset_assignments`, `public.corporate_employees` | Checks corporate permission; execute: authenticated |
| `public` | `corporate_onboarding` | `p_company uuid` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `corporate_private.disclosures`, `corporate_private.onboarding_progress`, `public.corporate_assets`, `public.corporate_branches`, `public.corporate_company_settings`, `public.corporate_employees` | — | Checks corporate permission; execute: authenticated |
| `public` | `corporate_open_support_case` | `p_company uuid, p_subject text, p_body text` | `uuid` | `SECURITY DEFINER` | `search_path=""` | `corporate_private.support_case_messages`, `corporate_private.support_cases` | `corporate_private.support_case_messages`, `corporate_private.support_cases` | Checks corporate permission; execute: authenticated |
| `public` | `corporate_operations_report` | `p_company uuid` | `record` | `SECURITY DEFINER` | `search_path=""` | `corporate_private.device_identities`, `corporate_private.enrollment_reservations`, `public.corporate_asset_assignments`, `public.corporate_assets`, `public.corporate_branches` | — | Checks corporate permission; execute: authenticated |
| `public` | `corporate_people` | `p_company uuid, p_query text, p_status text, p_after text, p_unit uuid` | `record` | `SECURITY DEFINER` | `search_path=""` | `corporate_private.memberships`, `public.corporate_departments`, `public.corporate_employees` | — | Checks corporate permission; execute: authenticated |
| `public` | `corporate_platform_companies` | `p_after uuid` | `record` | `SECURITY DEFINER` | `search_path=""` | `corporate_private.companies`, `public.shops` | — | Caller / invoker RLS; execute: authenticated |
| `public` | `corporate_platform_overview` | `(none)` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `corporate_private.companies`, `corporate_private.company_applications`, `corporate_private.device_identities`, `corporate_private.enrollment_reservations`, `corporate_private.license_allocations` | — | Caller / invoker RLS; execute: authenticated |
| `public` | `corporate_publish_consent_version` | `p_shop uuid, p_title text, p_body text` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `public.corporate_consent_versions`, `public.members` | `public.corporate_consent_versions` | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `public` | `corporate_publish_device_policy` | `p_company uuid, p_disable_screen_capture boolean, p_disable_camera boolean` | `integer` | `SECURITY DEFINER` | `search_path=""` | `corporate_private.companies`, `corporate_private.policy_versions`, `corporate_private.workspace_activity` | `corporate_private.policy_versions`, `corporate_private.workspace_activity` | Checks corporate permission; execute: authenticated |
| `public` | `corporate_publish_disclosure` | `p_company uuid, p_title text, p_body text` | `uuid` | `SECURITY DEFINER` | `search_path=""` | `corporate_private.companies`, `corporate_private.disclosures` | `corporate_private.disclosures` | Checks corporate permission; execute: authenticated |
| `public` | `corporate_recent_activity` | `p_company uuid` | `record` | `SECURITY DEFINER` | `search_path=""` | `corporate_private.workspace_activity` | — | Checks corporate permission; execute: authenticated |
| `public` | `corporate_registration_documents` | `(none)` | `record` | `SECURITY DEFINER` | `search_path=""` | `corporate_private.registration_documents` | — | Caller / invoker RLS; execute: authenticated |
| `public` | `corporate_reply_support_case` | `p_company uuid, p_case uuid, p_body text, p_platform boolean, p_resolve boolean` | `void` | `SECURITY DEFINER` | `search_path=""` | `corporate_private.support_case_messages`, `corporate_private.support_cases`, `corporate_private.workspace_activity` | `corporate_private.support_case_messages`, `corporate_private.support_cases`, `corporate_private.workspace_activity` | Checks corporate permission; execute: authenticated |
| `public` | `corporate_report_archive` | `p_company uuid, p_before timestamp with time zone` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `corporate_private.fleet_reports`, `corporate_private.report_schedules` | — | Checks corporate permission; execute: authenticated |
| `public` | `corporate_report_recovery_incident` | `p_shop uuid, p_loan uuid, p_incident_type text, p_reason text, p_recovery_message text, p_support_contact text` | `uuid` | `SECURITY DEFINER` | `search_path=""` | `public.agreements`, `public.corporate_recovery_incidents`, `public.members` | `public.corporate_recovery_incidents` | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `public` | `corporate_request_managed_app` | `p_shop uuid, p_package_name text, p_display_name text, p_action_type text` | `uuid` | `SECURITY DEFINER` | `search_path=""` | `public.corporate_managed_apps`, `public.members` | `public.corporate_managed_apps` | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `public` | `corporate_request_managed_app_intent` | `p_company uuid, p_package text, p_action text` | `void` | `SECURITY DEFINER` | `search_path=""` | `corporate_private.managed_app_intents`, `corporate_private.workspace_activity` | `corporate_private.managed_app_intents`, `corporate_private.workspace_activity` | Checks corporate permission; execute: authenticated |
| `public` | `corporate_request_seats` | `p_company uuid, p_seats integer, p_reason text` | `uuid` | `SECURITY DEFINER` | `search_path=""` | `corporate_private.seat_requests`, `corporate_private.workspace_activity` | `corporate_private.seat_requests`, `corporate_private.workspace_activity` | Checks corporate permission; execute: authenticated |
| `public` | `corporate_reserve_asset_enrollment` | `p_company uuid, p_asset uuid` | `uuid` | `SECURITY DEFINER` | `search_path=""` | `corporate_private.companies`, `corporate_private.device_identities`, `corporate_private.enrollment_reservations`, `corporate_private.license_allocations`, `public.corporate_assets` | `corporate_private.enrollment_reservations` | Checks corporate permission; execute: authenticated |
| `public` | `corporate_resolve_recovery_incident` | `p_shop uuid, p_incident_id uuid, p_resolution_note text` | `void` | `SECURITY DEFINER` | `search_path=""` | `public.corporate_recovery_incidents`, `public.members` | `public.corporate_recovery_incidents` | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `public` | `corporate_return_device` | `p_shop uuid, p_loan uuid, p_note text` | `void` | `SECURITY DEFINER` | `search_path=""` | `public.agreements`, `public.corporate_device_assignments`, `public.members` | `public.agreements`, `public.corporate_device_assignments` | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `public` | `corporate_review_company_application` | `p_application uuid, p_state text, p_reason text` | `uuid` | `SECURITY DEFINER` | `search_path=""` | `corporate_private.company_application_details` | — | Caller / invoker RLS; execute: authenticated |
| `public` | `corporate_review_seats` | `p_company uuid, p_request uuid, p_decision text, p_response text` | `void` | `SECURITY DEFINER` | `search_path=""` | `corporate_private.seat_requests`, `corporate_private.workspace_activity` | `corporate_private.seat_requests`, `corporate_private.workspace_activity` | Caller / invoker RLS; execute: authenticated |
| `public` | `corporate_saas_asset_history` | `p_company uuid, p_asset uuid` | `record` | `SECURITY DEFINER` | `search_path=""` | `public.corporate_asset_assignments`, `public.corporate_employees` | — | Checks corporate permission; execute: authenticated |
| `public` | `corporate_save_branding` | `p_company uuid, p_logo_path text, p_accent_color text` | `void` | `SECURITY DEFINER` | `search_path=""` | `public.corporate_company_settings`, `storage.objects` | `public.corporate_company_settings` | Checks corporate permission; execute: authenticated |
| `public` | `corporate_save_employee` | `p_company uuid, p_employee uuid, p_name text, p_employee_code text` | `uuid` | `SECURITY DEFINER` | `search_path=""` | `public.corporate_employees` | `public.corporate_employees` | Checks corporate permission; execute: authenticated |
| `public` | `corporate_save_onboarding` | `p_company uuid, p_step text, p_complete boolean` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `corporate_private.companies`, `corporate_private.onboarding_progress` | `corporate_private.onboarding_progress` | Checks corporate permission; execute: authenticated |
| `public` | `corporate_save_profile` | `p_company uuid, p_employee uuid, p_name text, p_employee_code text, p_unit uuid, p_title text, p_email text, p_phone text` | `uuid` | `SECURITY DEFINER` | `search_path=""` | `public.corporate_employees` | `public.corporate_employees` | Caller / invoker RLS; execute: authenticated |
| `public` | `corporate_save_support` | `p_company uuid, p_support_phone text, p_return_message text` | `void` | `SECURITY DEFINER` | `search_path=""` | `public.corporate_company_settings` | `public.corporate_company_settings` | Checks corporate permission; execute: authenticated |
| `public` | `corporate_schedule_reports` | `p_company uuid, p_cadence text` | `void` | `SECURITY DEFINER` | `search_path=""` | `corporate_private.report_schedules`, `corporate_private.workspace_activity` | `corporate_private.report_schedules`, `corporate_private.workspace_activity` | Checks corporate permission; execute: authenticated |
| `public` | `corporate_search_employees` | `p_company uuid, p_query text, p_after text, p_status text` | `record` | `SECURITY DEFINER` | `search_path=""` | `public.corporate_employees` | — | Checks corporate permission; execute: authenticated |
| `public` | `corporate_seat_requests` | `p_company uuid` | `record` | `SECURITY DEFINER` | `search_path=""` | `corporate_private.seat_requests`, `public.shops` | — | Checks corporate permission; execute: authenticated |
| `public` | `corporate_set_company_admin_state` | `p_company uuid, p_state text, p_reason text` | `void` | `SECURITY DEFINER` | `search_path=""` | `corporate_private.companies`, `corporate_private.company_admin_state_events`, `corporate_private.workspace_activity`, `public.shops` | `corporate_private.companies`, `corporate_private.company_admin_state_events`, `corporate_private.workspace_activity` | Caller / invoker RLS; execute: authenticated |
| `public` | `corporate_set_directory_scope` | `p_company uuid, p_member uuid, p_branch uuid, p_department uuid` | `void` | `SECURITY DEFINER` | `search_path=""` | `corporate_private.memberships`, `corporate_private.workspace_activity` | `corporate_private.memberships`, `corporate_private.workspace_activity` | Checks corporate permission; execute: authenticated |
| `public` | `corporate_set_employee_active` | `p_shop uuid, p_id uuid, p_active boolean` | `void` | `SECURITY DEFINER` | `search_path=""` | `public.corporate_employees`, `public.members` | `public.corporate_employees` | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `public` | `corporate_submit_application` | `p_legal_name text, p_display_name text, p_requested_seats integer, p_application uuid` | `uuid` | `SECURITY DEFINER` | `search_path=""` | `auth.users`, `corporate_private.application_events`, `corporate_private.company_applications` | `corporate_private.application_events`, `corporate_private.company_applications` | Requires AAL2 MFA; execute: restricted |
| `public` | `corporate_submit_verified_company` | `p_legal_name text, p_display_name text, p_requested_seats integer, p_application uuid, p_details jsonb, p_company_owned boolean` | `uuid` | `SECURITY DEFINER` | `search_path=""` | `corporate_private.registration_acceptances`, `public.corporate_registration_documents` | `corporate_private.registration_acceptances` | Caller / invoker RLS; execute: authenticated |
| `public` | `corporate_support_cases` | `p_company uuid, p_platform boolean` | `record` | `SECURITY DEFINER` | `search_path=""` | `corporate_private.support_cases` | — | Checks corporate permission; execute: authenticated |
| `public` | `corporate_support_messages` | `p_company uuid, p_case uuid, p_platform boolean` | `record` | `SECURITY DEFINER` | `search_path=""` | `corporate_private.support_case_messages` | — | Checks corporate permission; execute: authenticated |
| `public` | `corporate_update_allocation` | `p_company uuid, p_id uuid, p_revision integer, p_seats integer, p_extend integer, p_reason text` | `void` | `SECURITY DEFINER` | `search_path=""` | `corporate_private.companies`, `corporate_private.device_identities`, `corporate_private.enrollment_reservations`, `corporate_private.license_allocations`, `corporate_private.license_changes`, `corporate_private.workspace_activity` | `corporate_private.license_allocations`, `corporate_private.license_changes`, `corporate_private.workspace_activity` | Caller / invoker RLS; execute: authenticated |
| `public` | `corporate_upsert_employee` | `p_shop uuid, p_id uuid, p_name text, p_employee_code text, p_department text, p_phone text` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `public.agreements`, `public.corporate_device_assignments`, `public.corporate_employees`, `public.members` | `public.agreements`, `public.corporate_employees` | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `public` | `corporate_upsert_policy` | `p_shop uuid, p_loan uuid, p_policy jsonb` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `public.corporate_device_policies`, `public.members` | `public.corporate_device_policies` | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `public` | `corporate_upsert_settings` | `p_shop uuid, p_company_name text, p_logo_path text, p_address text, p_support_phone text, p_return_message text, p_lock_screen_fields jsonb` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `public.corporate_company_settings`, `public.members` | `public.corporate_company_settings` | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `public` | `corporate_workspace_context` | `p_company uuid` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | — | — | Checks corporate permission; execute: authenticated |
| `public` | `corporate_workspace_notices` | `p_company uuid` | `record` | `SECURITY DEFINER` | `search_path=""` | `corporate_private.device_identities`, `corporate_private.enrollment_reservations`, `corporate_private.license_allocations`, `corporate_private.support_cases` | — | Checks corporate permission; execute: authenticated |
| `public` | `corporate_workspace_summary` | `p_company uuid` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `corporate_private.device_identities`, `corporate_private.enrollment_reservations`, `public.corporate_asset_assignments`, `public.corporate_assets`, `public.corporate_employees` | — | Checks corporate permission; execute: authenticated |
| `public` | `create_guarantor` | `p_shop uuid, p_name text, p_phone text, p_relation text, p_consent boolean` | `uuid` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: authenticated |
| `public` | `customer_device_policy` | `(none)` | `jsonb` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: authenticated |
| `public` | `customer_document` | `p_agreement uuid, p_reference text` | `jsonb` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: authenticated |
| `public` | `customer_open_dispute` | `p_agreement uuid, p_reason text` | `uuid` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: authenticated |
| `public` | `customer_statement` | `(none)` | `jsonb` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: authenticated |
| `public` | `data_management_summary` | `p_shop uuid` | `jsonb` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: authenticated |
| `public` | `device_ack_command` | `p_agreement uuid, p_command_id uuid, p_status text, p_failed_reason text, p_enrollment_token text` | `void` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: anon/authenticated |
| `public` | `device_control_overview` | `p_shop uuid` | `jsonb` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: authenticated |
| `public` | `device_poll_commands` | `p_agreement uuid, p_enrollment_token text` | `jsonb` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: anon/authenticated |
| `public` | `device_push` | `p_agreement uuid, p_enrollment_token text, p_token text, p_ack uuid` | `void` | `SECURITY DEFINER` | `search_path=""` | `emilock_private.assert_device_caller`, `emilock_private.device_enrollment_tokens`, `emilock_private.push_jobs`, `emilock_private.push_tokens` | `emilock_private.push_jobs`, `emilock_private.push_tokens` | Caller / invoker RLS; execute: anon/authenticated |
| `public` | `device_report_health_by_token` | `p_agreement uuid, p_enrollment_token text, p_health jsonb` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `emilock_private.assert_device_caller`, `public.corporate_device_health_history` | `public.corporate_device_health_history` | Caller / invoker RLS; execute: anon/authenticated |
| `public` | `device_report_location` | `p_agreement uuid, p_lat double precision, p_lng double precision, p_accuracy_m real, p_source text, p_enrollment_token text` | `void` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: anon/authenticated |
| `public` | `device_send_heartbeat` | `p_agreement uuid, p_applied_state text, p_app_version text, p_battery_pct integer, p_network_type text, p_enrollment_token text` | `void` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: anon/authenticated |
| `public` | `device_sla_report` | `p_shop uuid` | `jsonb` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: authenticated |
| `public` | `device_void_release_eligible` | `p_agreement uuid, p_command_id uuid, p_enrollment_token text` | `boolean` | `SECURITY DEFINER` | `search_path=""` | `emilock_private.release_receipts`, `emilock_private.verify_device_caller`, `public.agreements`, `public.device_commands`, `public.device_control_commands`, `public.entries` | — | Device token auth; execute: anon/authenticated |
| `public` | `enroll_device` | `p_shop uuid, p_branch text, p_request uuid, p_name text, p_phone text, p_serial text, p_model text, p_metadata jsonb, p_consent boolean` | `jsonb` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: authenticated |
| `public` | `exchange_enrollment_token` | `p_agreement uuid, p_pairing_token text` | `jsonb` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: anon/authenticated |
| `public` | `export_compliance_audit` | `p_shop uuid` | `jsonb` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: authenticated |
| `public` | `fg_add_safe_zone` | `p_family uuid, p_name text, p_zone_type text, p_lat double precision, p_lng double precision, p_radius_m integer, p_notify_arrival boolean, p_notify_departure boolean` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `public.fg_safe_zones` | `public.fg_safe_zones` | Checks Family Guard role; execute: authenticated |
| `public` | `fg_add_schedule` | `p_family uuid, p_name text, p_profile_type text, p_start_time text, p_end_time text, p_priority integer` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `public.fg_schedule_profiles` | `public.fg_schedule_profiles` | Checks Family Guard role; execute: authenticated |
| `public` | `fg_add_web_rule` | `p_family uuid, p_rule_type text, p_target text` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `public.fg_web_safety_rules` | `public.fg_web_safety_rules` | Checks Family Guard role; execute: authenticated |
| `public` | `fg_archive_member` | `p_family uuid, p_member uuid, p_archive boolean` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `public.fg_members` | `public.fg_members` | Checks Family Guard role; execute: authenticated |
| `public` | `fg_create_family` | `p_name text, p_guardian_name text` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `public.fg_families`, `public.fg_members` | `public.fg_families`, `public.fg_members` | Caller / invoker RLS; execute: authenticated |
| `public` | `fg_device_ack_command` | `p_device_token text, p_command_id uuid, p_state text, p_detail text` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `fg_private.fg_device_tokens`, `public.fg_device_commands`, `public.fg_devices`, `public.fg_members`, `public.fg_policies` | `fg_private.fg_device_tokens`, `public.fg_device_commands`, `public.fg_devices`, `public.fg_members`, `public.fg_policies` | FG device token auth; execute: anon/authenticated |
| `public` | `fg_device_poll_commands` | `p_device_token text` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `public.fg_device_commands`, `public.fg_members`, `public.fg_policies` | `public.fg_device_commands` | FG device token auth; execute: anon/authenticated |
| `public` | `fg_device_report_location` | `p_device_token text, p_lat double precision, p_lng double precision, p_accuracy_m double precision, p_place_label text, p_source text` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `public.fg_location_shares`, `public.fg_members` | `public.fg_location_shares` | FG device token auth; execute: anon/authenticated |
| `public` | `fg_device_report_status` | `p_device_token text, p_battery_pct integer, p_charging boolean, p_connection text, p_app_version text, p_capabilities jsonb` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `public.fg_devices` | `public.fg_devices` | FG device token auth; execute: anon/authenticated |
| `public` | `fg_device_request_time` | `p_device_token text, p_requested_minutes integer, p_app_label text, p_reason text` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `public.fg_time_requests` | `public.fg_time_requests` | FG device token auth; execute: anon/authenticated |
| `public` | `fg_device_trigger_sos` | `p_device_token text, p_note text, p_lat double precision, p_lng double precision, p_accuracy_m double precision` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `public.fg_sos_events` | `public.fg_sos_events` | FG device token auth; execute: anon/authenticated |
| `public` | `fg_family_snapshot` | `p_family uuid` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `public.fg_audit_logs`, `public.fg_device_commands`, `public.fg_devices`, `public.fg_families`, `public.fg_location_shares`, `public.fg_members` | — | Checks Family Guard role; execute: authenticated |
| `public` | `fg_guardian_trigger_sos` | `p_family uuid, p_member_id uuid, p_note text` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `public.fg_sos_events` | `public.fg_sos_events` | Checks Family Guard role; execute: authenticated |
| `public` | `fg_issue_command` | `p_family uuid, p_device uuid, p_command_type text, p_reason text` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `public.fg_device_commands`, `public.fg_devices` | `public.fg_device_commands`, `public.fg_devices` | Checks Family Guard role; execute: authenticated |
| `public` | `fg_issue_invitation` | `p_family uuid, p_display_name text, p_role text, p_age_group text, p_token_sha256 text, p_expires_hours integer` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `fg_private.fg_invitations`, `public.fg_members` | `fg_private.fg_invitations`, `public.fg_members` | Checks Family Guard role; execute: authenticated |
| `public` | `fg_record_manual_location` | `p_family uuid, p_member_id uuid, p_lat double precision, p_lng double precision, p_accuracy_m double precision, p_place_label text` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `auth.uid`, `public.fg_location_shares`, `public.fg_members` | `public.fg_location_shares`, `public.fg_members` | Checks Family Guard role; execute: authenticated |
| `public` | `fg_redeem_invitation` | `p_token text, p_device_token_sha256 text, p_device_name text, p_manufacturer text, p_model text, p_android_version text, p_sdk_level integer, p_masked_identifier text, p_capabilities jsonb` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `fg_private.fg_device_tokens`, `fg_private.fg_invitations`, `public.fg_devices`, `public.fg_policies` | `fg_private.fg_device_tokens`, `fg_private.fg_invitations`, `public.fg_devices`, `public.fg_policies` | Caller / invoker RLS; execute: anon/authenticated |
| `public` | `fg_resolve_sos` | `p_family uuid, p_sos_id uuid` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `public.fg_sos_events` | `public.fg_sos_events` | Checks Family Guard role; execute: authenticated |
| `public` | `fg_resolve_time_request` | `p_family uuid, p_request_id uuid, p_status text` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `public.fg_policies`, `public.fg_time_requests` | `public.fg_policies`, `public.fg_time_requests` | Checks Family Guard role; execute: authenticated |
| `public` | `fg_revoke_invitation` | `p_family uuid, p_invitation_id uuid` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `fg_private.fg_invitations` | `fg_private.fg_invitations` | Checks Family Guard role; execute: authenticated |
| `public` | `fg_set_member_location_sharing` | `p_family uuid, p_member_id uuid, p_enabled boolean` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `auth.uid`, `public.fg_members` | `public.fg_members` | Checks Family Guard role; execute: authenticated |
| `public` | `fg_set_my_location_sharing` | `p_family uuid, p_enabled boolean` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `public.fg_members` | `public.fg_members` | Caller / invoker RLS; execute: authenticated |
| `public` | `fg_toggle_schedule` | `p_family uuid, p_schedule_id uuid, p_enabled boolean` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `public.fg_schedule_profiles` | `public.fg_schedule_profiles` | Checks Family Guard role; execute: authenticated |
| `public` | `fg_toggle_web_rule` | `p_family uuid, p_rule_id uuid, p_enabled boolean` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `public.fg_web_safety_rules` | `public.fg_web_safety_rules` | Checks Family Guard role; execute: authenticated |
| `public` | `fg_unlink_device` | `p_family uuid, p_device_id uuid` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `public.fg_devices` | `public.fg_devices` | Checks Family Guard role; execute: authenticated |
| `public` | `fg_update_policy` | `p_family uuid, p_device uuid, p_daily_limit_minutes integer, p_bedtime_enabled boolean, p_school_mode_enabled boolean, p_safe_browsing_enabled boolean, p_install_approval_required boolean` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `public.fg_devices`, `public.fg_members`, `public.fg_policies` | `public.fg_policies` | Checks Family Guard role; execute: authenticated |
| `public` | `fg_update_retention` | `p_family uuid, p_location_days integer, p_activity_days integer` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `public.fg_families` | `public.fg_families` | Checks Family Guard role; execute: authenticated |
| `public` | `fg_update_safe_zone` | `p_family uuid, p_zone_id uuid, p_field text, p_value boolean` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `public.fg_safe_zones` | `public.fg_safe_zones` | Checks Family Guard role; execute: authenticated |
| `public` | `finish_push` | `p_id uuid, p_claim uuid, p_result text` | `void` | `SECURITY DEFINER` | `search_path=""` | `emilock_private.push_jobs`, `emilock_private.push_tokens` | `emilock_private.push_jobs`, `emilock_private.push_tokens` | Caller / invoker RLS; execute: restricted |
| `public` | `get_shop_manual_control_mode` | `p_shop uuid` | `boolean` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: authenticated |
| `public` | `guarantor_dashboard` | `(none)` | `jsonb` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: authenticated |
| `public` | `guarantor_overview` | `p_shop uuid` | `jsonb` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: authenticated |
| `public` | `integration_targets` | `p_shop uuid, p_firebase text, p_merchant text` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `emilock_private.integration_targets`, `public.members` | `emilock_private.integration_targets` | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `public` | `invite_customer` | `p_shop uuid, p_customer uuid, p_email text` | `void` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: authenticated |
| `public` | `invite_guarantor` | `p_shop uuid, p_guarantor uuid, p_email text` | `void` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: authenticated |
| `public` | `is_platform_admin` | `(none)` | `boolean` | `SECURITY DEFINER` | `search_path=""` | `emilock_private.platform_admins` | — | Checks platform_admins; execute: authenticated |
| `public` | `is_within_ist_contact_window` | `p_ts timestamp with time zone` | `boolean` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: authenticated |
| `public` | `issue_corporate_remote_wipe` | `p_shop uuid, p_loan uuid, p_confirm_asset_id text, p_reason text` | `uuid` | `SECURITY DEFINER` | `search_path=""` | `public.agreements`, `public.device_control_commands`, `public.members`, `public.shops` | `public.device_control_commands` | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `public` | `issue_device_control_command` | `p_shop uuid, p_loan uuid, p_action text, p_reason text` | `uuid` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: authenticated |
| `public` | `issue_device_enrollment_token` | `p_shop uuid, p_loan uuid` | `text` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: authenticated |
| `public` | `issue_qr_session` | `p_shop uuid, p_loan uuid, p_qr_kind text, p_ttl_minutes integer` | `jsonb` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: authenticated |
| `public` | `link_agreement_guarantor` | `p_shop uuid, p_loan uuid, p_guarantor uuid` | `void` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: authenticated |
| `public` | `link_customer` | `p_shop uuid, p_customer uuid, p_email text, p_account uuid` | `void` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: authenticated |
| `public` | `list_device_compatibility` | `p_shop uuid, p_manufacturer text, p_status text, p_search text, p_limit integer, p_offset integer` | `jsonb` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: authenticated |
| `public` | `list_registered_devices_overview` | `p_shop uuid, p_search text, p_status text, p_limit integer, p_offset integer` | `jsonb` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: authenticated |
| `public` | `log_change` | `(none)` | `trigger` | `SECURITY DEFINER` | `search_path=""` | `public.audit_events` | `public.audit_events` | Caller / invoker RLS; execute: restricted |
| `public` | `lookup_customer_by_phone` | `p_shop uuid, p_phone text` | `jsonb` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: authenticated |
| `public` | `lookup_device_enrollment` | `p_shop uuid, p_reference uuid` | `jsonb` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: authenticated |
| `public` | `manage_borrower_link` | `p_shop uuid, p_loan uuid, p_revoke boolean` | `text` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: authenticated |
| `public` | `my_branches` | `(none)` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `emilock_private.branch_staff`, `public.shops` | — | Requires AAL2 MFA; execute: authenticated |
| `public` | `operations_summary` | `p_shop uuid, p_branch text` | `jsonb` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: authenticated |
| `public` | `payment_link_console` | `p_shop uuid, p_loan uuid, p_amount bigint, p_id uuid` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `emilock_private.loan_compliance_snapshot`, `emilock_private.payment_links`, `public.agreements`, `public.members` | `emilock_private.payment_links` | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `public` | `post_cash` | `p_shop uuid, p_loan uuid, p_amount bigint, p_ref text` | `uuid` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: authenticated |
| `public` | `post_payment` | `p_shop uuid, p_loan uuid, p_amount bigint, p_ref text, p_mode text` | `uuid` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: authenticated |
| `public` | `push_console` | `p_shop uuid, p_request uuid` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `emilock_private.device_enrollment_tokens`, `emilock_private.push_jobs`, `emilock_private.push_tokens`, `emilock_private.release_receipts`, `public.agreements`, `public.members` | `emilock_private.push_jobs` | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `public` | `queue_automated_reminder` | `p_shop uuid, p_loan uuid, p_channel text, p_note text` | `uuid` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: authenticated |
| `public` | `read_borrower_link` | `p_agreement uuid, p_access_code text` | `jsonb` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: anon/authenticated |
| `public` | `reconcile_payment_link` | `p_shop uuid, p_id uuid, p_provider text, p_event text, p_state text, p_amount bigint, p_payment text` | `text` | `SECURITY DEFINER` | `search_path=""` | `emilock_private.loan_compliance_snapshot`, `emilock_private.payment_links`, `public.agreements`, `public.entries` | `emilock_private.payment_links`, `public.entries` | Caller / invoker RLS; execute: restricted |
| `public` | `record_device_handover` | `p_shop uuid, p_loan uuid, p_box_sealed boolean, p_imei_matched boolean, p_kfs_explained boolean, p_dpc_disclosed boolean, p_signer_name text` | `uuid` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: authenticated |
| `public` | `record_device_notice` | `p_shop uuid, p_loan uuid, p_notice_type text, p_channel text, p_note text` | `uuid` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: authenticated |
| `public` | `record_device_return` | `p_shop uuid, p_device uuid, p_reason text` | `void` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: authenticated |
| `public` | `record_kyc_document` | `p_shop uuid, p_customer uuid, p_object_path text, p_doc_type text, p_mime_type text, p_size_bytes bigint, p_sha256_hex text` | `uuid` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: authenticated |
| `public` | `redeem_customer_qr_link` | `p_code text` | `jsonb` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: authenticated |
| `public` | `register_device_inventory` | `p_shop uuid, p_brand text, p_model text, p_serial text, p_imei1 text, p_imei2 text, p_branch text, p_purchase_price bigint, p_down_payment bigint` | `uuid` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: authenticated |
| `public` | `renew_device_credential` | `p_agreement uuid, p_enrollment_token text` | `jsonb` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: anon/authenticated |
| `public` | `report_device_dpc_status` | `p_agreement uuid, p_enrollment_mode text, p_applied_tier text, p_app_version text, p_completed_command uuid` | `void` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: restricted |
| `public` | `report_restoration` | `p_loan uuid, p_enrollment_token text, p_expires bigint` | `void` | `SECURITY DEFINER` | `search_path=""` | `emilock_private.assert_device_caller`, `emilock_private.device_enrollment_tokens`, `emilock_private.restorations` | `emilock_private.restorations` | Caller / invoker RLS; execute: anon/authenticated |
| `public` | `restoration_console` | `p_shop uuid, p_loan uuid, p_reason text` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `emilock_private.device_enrollment_tokens`, `emilock_private.release_receipts`, `emilock_private.restorations`, `public.device_heartbeats`, `public.members` | `emilock_private.restorations` | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `public` | `retail_snapshot` | `p_shop uuid` | `jsonb` | `SECURITY INVOKER` | `search_path=""` | `public.agreements`, `public.cases`, `public.customers`, `public.devices`, `public.entries`, `public.installments` | — | Checks public.members; execute: authenticated |
| `public` | `return_console` | `p_shop uuid, p_action text, p_data jsonb` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `a.customer`, `a.device`, `emilock_private.device_enrollment_tokens`, `emilock_private.loan_compliance_snapshot`, `emilock_private.release_receipts`, `emilock_private.return_cases` | `emilock_private.return_cases`, `emilock_private.till_events`, `emilock_private.tills`, `public.agreements`, `public.devices` | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `public` | `review_kyc_document` | `p_shop uuid, p_doc_id uuid, p_status text, p_note text` | `void` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: authenticated |
| `public` | `revoke_device_enrollment_token` | `p_shop uuid, p_loan uuid, p_reason text` | `void` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: authenticated |
| `public` | `sale_security_incidents` | `p_shop uuid, p_loan uuid, p_kind text, p_reason text` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `emilock_private.security_incidents`, `public.agreements`, `public.members` | `emilock_private.security_incidents` | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `public` | `schedule` | `price bigint, deposit bigint, fee bigint, bps integer, months integer, method text, first_due date` | `record` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: authenticated |
| `public` | `security_incident_index` | `p_shop uuid, p_kind text, p_sale uuid, p_offset integer` | `jsonb` | `SECURITY DEFINER` | `search_path=""` | `emilock_private.security_incidents`, `public.members` | — | Requires AAL2 MFA; Checks public.members; execute: authenticated |
| `public` | `set_inventory_integration` | `p_shop uuid, p_enabled boolean` | `boolean` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: authenticated |
| `public` | `set_qa_fixture_mode` | `p_shop uuid, p_loan uuid, p_enabled boolean, p_simulated_dpd integer` | `jsonb` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: authenticated |
| `public` | `set_shop_manual_control_mode` | `p_shop uuid, p_manual_mode boolean` | `boolean` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: authenticated |
| `public` | `set_staff` | `p_shop uuid, p_account uuid, p_role text` | `void` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: authenticated |
| `public` | `staff_list` | `p_shop uuid` | `record` | `SECURITY INVOKER` | `search_path=""` | `emilock_private.staff_list` | — | Caller / invoker RLS; execute: authenticated |
| `public` | `unlink_agreement_guarantor` | `p_shop uuid, p_loan uuid` | `void` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: authenticated |
| `public` | `unlink_customer` | `p_shop uuid, p_customer uuid` | `void` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: authenticated |
| `public` | `unlink_guarantor_account` | `p_shop uuid, p_guarantor uuid` | `void` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: authenticated |
| `public` | `update_agreement_enrollment_status` | `p_shop uuid, p_loan uuid, p_status text, p_note text` | `void` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: authenticated |
| `public` | `update_shop_compliance` | `p_shop uuid, p_gro_name text, p_gro_email text, p_gro_phone text, p_upi_vpa text, p_late_fee_bps integer` | `void` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: authenticated |
| `public` | `update_shop_provisioning` | `p_shop uuid, p_apk_download_url text, p_apk_sha256 text, p_api_base_url text` | `void` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: authenticated |
| `public` | `update_shop_support` | `p_shop uuid, p_shop_address text, p_shop_phone text, p_shop_maps_url text` | `void` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: authenticated |
| `public` | `upsert_device_compatibility` | `p_shop uuid, p_manufacturer text, p_model text, p_android_version text, p_firmware_version text, p_app_version text, p_capabilities jsonb, p_authorization_status text, p_enrollment_validation text, p_emergency_access_validation text, p_offline_recovery_validation text, p_safe_restoration_validation text, p_permanent_release_validation text, p_known_limitations text, p_test_evidence text, p_last_tested_at date` | `jsonb` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: authenticated |
| `public` | `validate_and_consume_qr_session` | `p_shop uuid, p_qr_kind text, p_code text` | `jsonb` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: authenticated |
| `public` | `void_wrong_sale` | `p_shop uuid, p_loan uuid, p_reason text` | `void` | `SECURITY INVOKER` | `search_path=""` | — | — | Caller / invoker RLS; execute: authenticated |

### 7.2 Edge Functions (Supabase Deno Runtime — 4 Functions)

| Edge Function | Entrypoint | Trigger / Caller | Tables / RPCs Accessed | Purpose & Security Boundary |
|---|---|---|---|---|
| `integration-health` | `supabase/functions/integration-health/index.ts` | Admin Web Integrations panel (`STAFF_ORIGIN` CORS check) | `public.integration_targets()`, Supabase `/auth/v1/settings`, Firebase OAuth, Razorpay read | Verifies live Firebase project ID, FCM OAuth token, Razorpay sandbox credentials, and Auth reachability |
| `push-dispatch` | `supabase/functions/push-dispatch/index.ts` | Webhook / worker caller authenticated with `x-dispatch-secret` SHA-256 | `public.claim_push()`, `public.finish_push()` -> `emilock_private.push_jobs`, `emilock_private.push_tokens` | Drains up to 8 queued FCM high-priority `wake: sync` notifications per run |
| `razorpay-sandbox` | `supabase/functions/razorpay-sandbox/index.ts` | Admin Web & Razorpay webhooks (gated by `ENABLE_RAZORPAY_SANDBOX=true`) | `public.payment_link_console()`, `public.reconcile_payment_link()` -> `emilock_private.payment_links`, `public.entries` | Creates test payment links and verifies HMAC-SHA256 webhooks before crediting EMI accounts |
| `sign-restore-code` | `supabase/functions/sign-restore-code/index.ts` | Admin Web AAL2 Owner (`STAFF_ORIGIN` + Bearer JWT) | `public.restoration_console()` -> `emilock_private.restorations` | Verifies owner AAL2 authority via RPC then signs 10-min offline Ed25519 unlock payload with `RESTORE_SIGNING_PRIVATE_KEY` |

---

## 8. Complete Triggers and Scheduled Jobs

### 8.1 Database Triggers (76 Non-Internal Triggers)

| Schema | Table | Trigger | Definition | Function Executed | Purpose |
|---|---|---|---|---|---|
| `corporate_private` | `disclosures` | `corporate_activity_disclosures` | `AFTER INSERT` | `corporate_private.audit_workspace_activity()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `corporate_private` | `license_allocations` | `corporate_activity_allocations` | `AFTER INSERT` | `corporate_private.audit_workspace_activity()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `corporate_private` | `memberships` | `clear_directory_scope` | `BEFORE UPDATE` | `corporate_private.clear_directory_scope()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `emilock_private` | `branch_staff` | `guard_branch_scope` | `BEFORE INSERT OR UPDATE` | `emilock_private.guard_staff_scope()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `emilock_private` | `cash_closes` | `notify_workspace` | `AFTER INSERT OR DELETE OR UPDATE` | `emilock_private.signal_workspace()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `emilock_private` | `customer_accounts` | `guard_active_link` | `BEFORE INSERT OR UPDATE` | `emilock_private.guard_active_record()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `emilock_private` | `device_enrollment_tokens` | `reject_released_enrollment` | `BEFORE INSERT OR UPDATE` | `emilock_private.reject_released_enrollment()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `emilock_private` | `device_enrollment_tokens` | `retire_push_token` | `AFTER DELETE OR UPDATE OF token_sha256` | `emilock_private.push_event()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `emilock_private` | `device_enrollment_tokens` | `retired_device_token` | `BEFORE INSERT OR UPDATE` | `emilock_private.prevent_retired_assignment()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `emilock_private` | `payment_links` | `link_change` | `AFTER INSERT OR UPDATE` | `emilock_private.signal_workspace()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `emilock_private` | `push_jobs` | `dispatch_inserted_push` | `AFTER INSERT` | `emilock_private.enqueue_push_dispatch()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `emilock_private` | `push_jobs` | `push_changed` | `AFTER INSERT OR UPDATE` | `emilock_private.signal_workspace()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `emilock_private` | `return_cases` | `signal_returns` | `AFTER INSERT OR UPDATE` | `emilock_private.signal_workspace()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `emilock_private` | `security_incidents` | `signal_security_incident` | `AFTER INSERT` | `emilock_private.signal_workspace()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `emilock_private` | `tills` | `notify_workspace` | `AFTER INSERT OR DELETE OR UPDATE` | `emilock_private.signal_workspace()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `public` | `agreements` | `activate` | `AFTER INSERT` | `public.activate()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `public` | `agreements` | `guard_active_sale` | `BEFORE INSERT` | `emilock_private.guard_active_record()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `public` | `agreements` | `log_change` | `AFTER INSERT OR DELETE OR UPDATE` | `public.log_change()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `public` | `agreements` | `notify_workspace` | `AFTER INSERT OR DELETE OR UPDATE` | `emilock_private.signal_workspace()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `public` | `agreements` | `zz_issue_agreement` | `AFTER INSERT` | `emilock_private.issue_document()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `public` | `cases` | `lock_disputed_agreement` | `BEFORE INSERT OR UPDATE OF resolution` | `emilock_private.lock_disputed_agreement()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `public` | `cases` | `log_change` | `AFTER INSERT OR DELETE OR UPDATE` | `public.log_change()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `public` | `cases` | `notify_workspace` | `AFTER INSERT OR DELETE OR UPDATE` | `emilock_private.signal_workspace()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `public` | `cases` | `push_dispute` | `AFTER INSERT OR UPDATE` | `emilock_private.push_event()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `public` | `cases` | `zz_auto_restore_on_dispute` | `AFTER INSERT` | `emilock_private.auto_restore_on_dispute()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `public` | `compliance_audit_logs` | `zz_immutable_compliance_audit` | `BEFORE DELETE OR UPDATE` | `emilock_private.prevent_mutation()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `public` | `corporate_asset_assignments` | `corporate_activity_assignments` | `AFTER INSERT OR UPDATE` | `corporate_private.audit_workspace_activity()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `public` | `corporate_assets` | `corporate_activity_assets` | `AFTER INSERT OR UPDATE` | `corporate_private.audit_workspace_activity()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `public` | `corporate_branches` | `corporate_activity_branches` | `AFTER INSERT OR UPDATE` | `corporate_private.audit_workspace_activity()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `public` | `corporate_company_settings` | `corporate_activity_settings` | `AFTER INSERT OR UPDATE` | `corporate_private.audit_workspace_activity()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `public` | `corporate_departments` | `corporate_activity_departments` | `AFTER INSERT OR UPDATE` | `corporate_private.audit_workspace_activity()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `public` | `corporate_employees` | `corporate_activity_employees` | `AFTER INSERT OR UPDATE` | `corporate_private.audit_workspace_activity()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `public` | `corporate_teams` | `corporate_activity_teams` | `AFTER INSERT OR UPDATE` | `corporate_private.audit_workspace_activity()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `public` | `customers` | `log_change` | `AFTER INSERT OR DELETE OR UPDATE` | `public.log_change()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `public` | `customers` | `notify_workspace` | `AFTER INSERT OR DELETE OR UPDATE` | `emilock_private.signal_workspace()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `public` | `device_commands` | `notify_workspace` | `AFTER INSERT OR DELETE OR UPDATE` | `emilock_private.signal_workspace()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `public` | `device_commands` | `push_command` | `AFTER INSERT` | `emilock_private.push_event()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `public` | `device_compatibility_registry` | `zz_compute_compatibility_status` | `BEFORE INSERT OR UPDATE` | `emilock_private.compute_compatibility_status()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `public` | `device_control_commands` | `guard_assistance_request` | `BEFORE INSERT` | `emilock_private.guard_assistance_request()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `public` | `device_control_commands` | `log_change` | `AFTER INSERT OR DELETE OR UPDATE` | `public.log_change()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `public` | `device_control_commands` | `notify_workspace` | `AFTER INSERT OR DELETE OR UPDATE` | `emilock_private.signal_workspace()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `public` | `device_control_commands` | `retire_control_delivery` | `AFTER UPDATE` | `emilock_private.retire_control_delivery()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `public` | `device_control_commands` | `retired_device_command` | `BEFORE INSERT` | `emilock_private.prevent_retired_assignment()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `public` | `device_control_commands` | `zz_mirror_control_command` | `AFTER INSERT` | `emilock_private.mirror_control_command()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `public` | `device_control_notices` | `log_change` | `AFTER INSERT OR DELETE OR UPDATE` | `public.log_change()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `public` | `device_control_notices` | `notify_workspace` | `AFTER INSERT OR DELETE OR UPDATE` | `emilock_private.signal_workspace()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `public` | `device_heartbeats` | `notify_workspace` | `AFTER INSERT OR DELETE OR UPDATE` | `emilock_private.signal_workspace()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `public` | `device_locations` | `reject_background_location` | `BEFORE INSERT` | `emilock_private.reject_background_location()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `public` | `devices` | `log_change` | `AFTER INSERT OR DELETE OR UPDATE` | `public.log_change()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `public` | `devices` | `notify_workspace` | `AFTER INSERT OR DELETE OR UPDATE` | `emilock_private.signal_workspace()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `public` | `entries` | `cancel_unsettled_release` | `AFTER INSERT` | `emilock_private.cancel_unsettled_release()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `public` | `entries` | `check_entry` | `BEFORE INSERT` | `public.check_entry()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `public` | `entries` | `log_change` | `AFTER INSERT OR DELETE OR UPDATE` | `public.log_change()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `public` | `entries` | `notify_workspace` | `AFTER INSERT OR DELETE OR UPDATE` | `emilock_private.signal_workspace()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `public` | `entries` | `push_payment` | `AFTER INSERT` | `emilock_private.push_event()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `public` | `entries` | `record_till_entry` | `AFTER INSERT` | `emilock_private.record_till_entry()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `public` | `entries` | `zz_auto_restore_on_payment` | `AFTER INSERT` | `emilock_private.auto_restore_on_payment()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `public` | `entries` | `zz_enforce_collection_hold` | `BEFORE INSERT` | `emilock_private.enforce_collection_hold()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `public` | `entries` | `zz_issue_receipt` | `AFTER INSERT` | `emilock_private.issue_document()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `public` | `financial_documents` | `zz_immutable_financial_documents` | `BEFORE DELETE OR UPDATE` | `emilock_private.prevent_mutation()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `public` | `guarantors` | `log_change` | `AFTER INSERT OR DELETE OR UPDATE` | `public.log_change()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `public` | `members` | `guard_member_scope` | `BEFORE INSERT OR UPDATE` | `emilock_private.guard_staff_scope()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `public` | `members` | `log_change` | `AFTER INSERT OR DELETE OR UPDATE` | `public.log_change()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `public` | `members` | `notify_workspace` | `AFTER INSERT OR DELETE OR UPDATE` | `emilock_private.signal_workspace()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `public` | `shops` | `zz_guard_shop_management_mode` | `BEFORE INSERT OR UPDATE OF management_mode` | `emilock_private.guard_shop_management_mode()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `storage` | `buckets` | `enforce_bucket_name_length_trigger` | `BEFORE INSERT OR UPDATE OF name` | `storage.enforce_bucket_name_length()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `storage` | `buckets` | `enforce_versioning_status_transition` | `BEFORE UPDATE OF versioning_status` | `storage.enforce_versioning_status_transition()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `storage` | `buckets` | `protect_active_lifecycle_states` | `BEFORE DELETE` | `storage.protect_active_lifecycle_states()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `storage` | `buckets` | `protect_bucket_control_insert` | `BEFORE INSERT` | `storage.protect_bucket_control_columns()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `storage` | `buckets` | `protect_bucket_control_update` | `BEFORE UPDATE OF lifecycle_configuration, lifecycle_configuration_generation` | `storage.protect_bucket_control_columns()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `storage` | `buckets` | `protect_bucket_control_update_role` | `AFTER UPDATE OF lifecycle_configuration, lifecycle_configuration_generation` | `storage.enforce_bucket_lifecycle_service_role()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `storage` | `buckets` | `protect_buckets_delete` | `BEFORE DELETE` | `storage.protect_delete()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `storage` | `buckets` | `wake_lifecycle_on_policy_write` | `AFTER INSERT OR UPDATE OF lifecycle_configuration_generation` | `storage.wake_lifecycle_state()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `storage` | `buckets` | `wake_lifecycle_on_versioning_enable` | `AFTER UPDATE OF versioning_status` | `storage.wake_lifecycle_state()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `storage` | `objects` | `protect_objects_delete` | `BEFORE DELETE` | `storage.protect_delete()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |
| `storage` | `objects` | `update_objects_updated_at` | `BEFORE UPDATE` | `storage.update_updated_at_column()` | Automates audit, state guards, push enqueueing, schedule activation, or realtime signals |

### 8.2 Scheduled `pg_cron` Jobs (2 Active Jobs)

| Job ID | Job Name | Schedule | Database | Active | Command Executed | Purpose |
|---:|---|---|---|---|---|---|
| 1 | `emiguard-push-drain` | `* * * * *` | `postgres` | `true` | `select emilock_private.run_push_worker() where exists(select 1 from emilock_private.push_jobs where state in ('waiting','sending') and next_attempt<=now())` | Background automation |
| 2 | `safety-guard-report-scheduler` | `*/15 * * * *` | `postgres` | `true` | `select corporate_private.generate_fleet_reports()` | Background automation |

---

## 9. Complete Security and RLS Policies

### 9.1 Security Architecture Summary by Actor
- **Platform Super Admin:** Stored in `emilock_private.platform_admins`; verified by `public.is_platform_admin()` and `corporate_private.is_platform_reviewer()` (requires `aal2`). Authorized to review company applications, suspend/reactivate companies, change `shops.management_mode`, and allocate seat quotas.
- **Company Owner / Shop Owner:** Stored in `public.members(role='owner')` and `corporate_private.memberships(role='company_owner')`. Mutating RPCs strictly check `auth.jwt()->>'aal' = 'aal2'`.
- **Cashier / Clerk / Corporate Roles:** Staff roles (`cashier`, `clerk`) are restricted by `guard_staff_scope`, `branch_staff`, and explicit RPC role checks. Corporate SaaS uses 7 fine-grained roles via `corporate_private.role_permissions` (48 permission mappings).
- **Device Users (Customers) & Guarantors:** Isolated via `emilock_private.customer_accounts` / `guarantor_accounts` and `customer_statement()` / `guarantor_dashboard()` (zero direct table access to other customers' rows). Enrolled Android handsets use opaque SHA-256 hashed credentials (`device_enrollment_tokens`) verified by `verify_device_caller()`.
- **Private Schemas (`emilock_private`, `corporate_private`, `fg_private`):** Every single one of the **52 private tables** has `rowsecurity = true`, **0 policies**, and **`REVOKE ALL` from `public, anon, authenticated`** — enforcing strict deny-by-default unless accessed through audited `SECURITY DEFINER` RPCs.

### 9.2 Complete RLS Policy Inventory (71 Policies across `public` & `storage`)

| Schema | Table | Policy Name | Permissive | Command | Roles | USING Condition | WITH CHECK Condition |
|---|---|---|---|---|---|---|---|
| `public` | `access_signals` | `own_access_signal` | PERMISSIVE | SELECT | `{authenticated}` | `((actor = ( SELECT auth.uid() AS uid)) AND (( SELECT (auth.jwt() ->> 'aal'::text)) = 'aal2'::text))` | `—` |
| `public` | `agreement_guarantors` | `read_agreement_guarantors` | PERMISSIVE | SELECT | `{authenticated}` | `(shop IN ( SELECT members.shop    FROM members   WHERE (members.role = ANY (ARRAY['owner'::text, 'cashier'::text]))))` | `—` |
| `public` | `agreements` | `own` | PERMISSIVE | INSERT | `{authenticated}` | `—` | `(shop IN ( SELECT members.shop    FROM members   WHERE (members.role = 'owner'::text)))` |
| `public` | `agreements` | `visible` | PERMISSIVE | SELECT | `{authenticated}` | `(shop IN ( SELECT members.shop    FROM members   WHERE ((members.role = ANY (ARRAY['owner'::text, 'cashier'::text])) OR ('agreements'::text = 'devices'::text))))` | `—` |
| `public` | `audit_events` | `owner_read` | PERMISSIVE | SELECT | `{authenticated}` | `(shop IN ( SELECT members.shop    FROM members   WHERE (members.role = 'owner'::text)))` | `—` |
| `public` | `cases` | `own` | PERMISSIVE | INSERT | `{authenticated}` | `—` | `(shop IN ( SELECT members.shop    FROM members   WHERE (members.role = 'owner'::text)))` |
| `public` | `cases` | `resolve` | PERMISSIVE | UPDATE | `{authenticated}` | `((resolution IS NULL) AND (shop IN ( SELECT members.shop    FROM members   WHERE (members.role = 'owner'::text))))` | `((resolution IS NOT NULL) AND (shop IN ( SELECT members.shop    FROM members   WHERE (members.role = 'owner'::text))))` |
| `public` | `cases` | `visible` | PERMISSIVE | SELECT | `{authenticated}` | `(shop IN ( SELECT members.shop    FROM members   WHERE ((members.role = ANY (ARRAY['owner'::text, 'cashier'::text])) OR ('cases'::text = 'devices'::text))))` | `—` |
| `public` | `compliance_audit_logs` | `owner_read_compliance_audit` | PERMISSIVE | SELECT | `{authenticated}` | `(shop IN ( SELECT members.shop    FROM members   WHERE (members.role = 'owner'::text)))` | `—` |
| `public` | `corporate_asset_assignments` | `corporate_asset_assignment_read` | PERMISSIVE | SELECT | `{authenticated}` | `(corporate_private.has_company_permission(company_id, 'asset.read'::text) OR corporate_private.has_company_permission(company_id, 'employee.read'::text))` | `—` |
| `public` | `corporate_assets` | `corporate_asset_read` | PERMISSIVE | SELECT | `{authenticated}` | `corporate_private.has_company_permission(company_id, 'asset.read'::text)` | `—` |
| `public` | `corporate_branches` | `corporate_branch_read` | PERMISSIVE | SELECT | `{authenticated}` | `corporate_private.has_company_permission(company_id, 'organization.read'::text)` | `—` |
| `public` | `corporate_company_settings` | `read_corporate_settings` | PERMISSIVE | SELECT | `{authenticated}` | `(EXISTS ( SELECT 1    FROM members m   WHERE ((m.shop = corporate_company_settings.shop) AND (m.actor = auth.uid()) AND (m.role = ANY (ARRAY['owner'::text, 'cashier'::text])))))` | `—` |
| `public` | `corporate_consent_acceptances` | `read_corporate_consent_acceptances` | PERMISSIVE | SELECT | `{authenticated}` | `(EXISTS ( SELECT 1    FROM members m   WHERE ((m.shop = corporate_consent_acceptances.shop) AND (m.actor = auth.uid()) AND (m.role = ANY (ARRAY['owner'::text, 'cashier'::text])))))` | `—` |
| `public` | `corporate_consent_versions` | `read_corporate_consent_versions` | PERMISSIVE | SELECT | `{authenticated}` | `(EXISTS ( SELECT 1    FROM members m   WHERE ((m.shop = corporate_consent_versions.shop) AND (m.actor = auth.uid()) AND (m.role = ANY (ARRAY['owner'::text, 'cashier'::text])))))` | `—` |
| `public` | `corporate_departments` | `corporate_department_read` | PERMISSIVE | SELECT | `{authenticated}` | `corporate_private.has_company_permission(company_id, 'organization.read'::text)` | `—` |
| `public` | `corporate_device_assignments` | `read_corporate_assignments` | PERMISSIVE | SELECT | `{authenticated}` | `(EXISTS ( SELECT 1    FROM members m   WHERE ((m.shop = corporate_device_assignments.shop) AND (m.actor = auth.uid()) AND (m.role = ANY (ARRAY['owner'::text, 'cashier'::text])))))` | `—` |
| `public` | `corporate_device_health_history` | `read_corporate_health_history` | PERMISSIVE | SELECT | `{authenticated}` | `(EXISTS ( SELECT 1    FROM members m   WHERE ((m.shop = corporate_device_health_history.shop) AND (m.actor = auth.uid()) AND (m.role = ANY (ARRAY['owner'::text, 'cashier'::text])))))` | `—` |
| `public` | `corporate_device_policies` | `read_corporate_policies` | PERMISSIVE | SELECT | `{authenticated}` | `(EXISTS ( SELECT 1    FROM members m   WHERE ((m.shop = corporate_device_policies.shop) AND (m.actor = auth.uid()) AND (m.role = ANY (ARRAY['owner'::text, 'cashier'::text])))))` | `—` |
| `public` | `corporate_employees` | `read_corporate_employees` | PERMISSIVE | SELECT | `{authenticated}` | `(EXISTS ( SELECT 1    FROM members m   WHERE ((m.shop = corporate_employees.shop) AND (m.actor = auth.uid()) AND (m.role = ANY (ARRAY['owner'::text, 'cashier'::text])))))` | `—` |
| `public` | `corporate_employees` | `saas_directory_boundary` | RESTRICTIVE | SELECT | `{authenticated}` | `(NOT corporate_private.is_saas_company(shop))` | `—` |
| `public` | `corporate_managed_apps` | `read_corporate_managed_apps` | PERMISSIVE | SELECT | `{authenticated}` | `(EXISTS ( SELECT 1    FROM members m   WHERE ((m.shop = corporate_managed_apps.shop) AND (m.actor = auth.uid()) AND (m.role = ANY (ARRAY['owner'::text, 'cashier'::text])))))` | `—` |
| `public` | `corporate_policy_versions` | `read_corporate_policy_versions` | PERMISSIVE | SELECT | `{authenticated}` | `(EXISTS ( SELECT 1    FROM members m   WHERE ((m.shop = corporate_policy_versions.shop) AND (m.actor = auth.uid()) AND (m.role = ANY (ARRAY['owner'::text, 'cashier'::text])))))` | `—` |
| `public` | `corporate_recovery_incidents` | `read_corporate_recovery_incidents` | PERMISSIVE | SELECT | `{authenticated}` | `(EXISTS ( SELECT 1    FROM members m   WHERE ((m.shop = corporate_recovery_incidents.shop) AND (m.actor = auth.uid()) AND (m.role = ANY (ARRAY['owner'::text, 'cashier'::text])))))` | `—` |
| `public` | `corporate_teams` | `corporate_team_read` | PERMISSIVE | SELECT | `{authenticated}` | `corporate_private.has_company_permission(company_id, 'organization.read'::text)` | `—` |
| `public` | `customers` | `own` | PERMISSIVE | INSERT | `{authenticated}` | `—` | `(shop IN ( SELECT members.shop    FROM members   WHERE (members.role = 'owner'::text)))` |
| `public` | `customers` | `visible` | PERMISSIVE | SELECT | `{authenticated}` | `(shop IN ( SELECT members.shop    FROM members   WHERE ((members.role = ANY (ARRAY['owner'::text, 'cashier'::text])) OR ('customers'::text = 'devices'::text))))` | `—` |
| `public` | `device_commands` | `read_device_commands_v2` | PERMISSIVE | SELECT | `{authenticated}` | `(shop IN ( SELECT members.shop    FROM members   WHERE (members.role = ANY (ARRAY['owner'::text, 'cashier'::text]))))` | `—` |
| `public` | `device_compatibility_registry` | `read_compat_registry` | PERMISSIVE | SELECT | `{authenticated}` | `(shop IN ( SELECT members.shop    FROM members   WHERE (members.role = ANY (ARRAY['owner'::text, 'cashier'::text]))))` | `—` |
| `public` | `device_control_commands` | `read_device_commands` | PERMISSIVE | SELECT | `{authenticated}` | `(shop IN ( SELECT members.shop    FROM members   WHERE (members.role = ANY (ARRAY['owner'::text, 'cashier'::text]))))` | `—` |
| `public` | `device_control_notices` | `read_device_notices` | PERMISSIVE | SELECT | `{authenticated}` | `(shop IN ( SELECT members.shop    FROM members   WHERE (members.role = ANY (ARRAY['owner'::text, 'cashier'::text]))))` | `—` |
| `public` | `device_handovers` | `read_handovers` | PERMISSIVE | SELECT | `{authenticated}` | `(shop IN ( SELECT members.shop    FROM members   WHERE (members.role = ANY (ARRAY['owner'::text, 'cashier'::text]))))` | `—` |
| `public` | `device_heartbeats` | `read_device_heartbeats` | PERMISSIVE | SELECT | `{authenticated}` | `(shop IN ( SELECT members.shop    FROM members   WHERE (members.role = ANY (ARRAY['owner'::text, 'cashier'::text]))))` | `—` |
| `public` | `device_locations` | `device_locations_read_staff` | PERMISSIVE | SELECT | `{authenticated}` | `((( SELECT (auth.jwt() ->> 'aal'::text)) = 'aal2'::text) AND (EXISTS ( SELECT 1    FROM members m   WHERE ((m.shop = device_locations.shop) AND (m.actor = ( SELECT auth.uid() AS uid)) AND (m.role = ANY (ARRAY['owner'::text, 'cashier'::text]))))))` | `—` |
| `public` | `device_management_status` | `read_device_status` | PERMISSIVE | SELECT | `{authenticated}` | `(shop IN ( SELECT members.shop    FROM members   WHERE (members.role = ANY (ARRAY['owner'::text, 'cashier'::text]))))` | `—` |
| `public` | `device_sla_events` | `read_device_sla` | PERMISSIVE | SELECT | `{authenticated}` | `(shop IN ( SELECT members.shop    FROM members   WHERE (members.role = ANY (ARRAY['owner'::text, 'cashier'::text]))))` | `—` |
| `public` | `devices` | `configured_branch` | RESTRICTIVE | INSERT | `{authenticated}` | `—` | `(EXISTS ( SELECT 1    FROM shops s   WHERE ((s.id = devices.shop) AND (devices.branch = ANY (s.branches)))))` |
| `public` | `devices` | `own` | PERMISSIVE | INSERT | `{authenticated}` | `—` | `(shop IN ( SELECT members.shop    FROM members   WHERE (members.role = ANY (ARRAY['owner'::text, 'clerk'::text]))))` |
| `public` | `devices` | `visible` | PERMISSIVE | SELECT | `{authenticated}` | `(shop IN ( SELECT members.shop    FROM members   WHERE ((members.role = ANY (ARRAY['owner'::text, 'cashier'::text])) OR ('devices'::text = 'devices'::text))))` | `—` |
| `public` | `entries` | `own` | PERMISSIVE | INSERT | `{authenticated}` | `—` | `((shop IN ( SELECT members.shop    FROM members   WHERE (members.role = 'owner'::text))) OR ((undo IS NULL) AND (shop IN ( SELECT members.shop    FROM members   WHERE (members.role = 'cashier'::text)))))` |
| `public` | `entries` | `visible` | PERMISSIVE | SELECT | `{authenticated}` | `(shop IN ( SELECT members.shop    FROM members   WHERE ((members.role = ANY (ARRAY['owner'::text, 'cashier'::text])) OR ('entries'::text = 'devices'::text))))` | `—` |
| `public` | `fg_audit_logs` | `fg_audit_read` | PERMISSIVE | SELECT | `{authenticated}` | `fg_private.is_family_guardian(family_id)` | `—` |
| `public` | `fg_device_commands` | `fg_commands_read` | PERMISSIVE | SELECT | `{authenticated}` | `fg_private.is_family_member(family_id)` | `—` |
| `public` | `fg_devices` | `fg_devices_read` | PERMISSIVE | SELECT | `{authenticated}` | `fg_private.is_family_member(family_id)` | `—` |
| `public` | `fg_families` | `fg_families_read` | PERMISSIVE | SELECT | `{authenticated}` | `fg_private.is_family_member(id)` | `—` |
| `public` | `fg_location_shares` | `fg_location_read` | PERMISSIVE | SELECT | `{authenticated}` | `(fg_private.is_family_guardian(family_id) OR (member_id IN ( SELECT fg_members.id    FROM fg_members   WHERE ((fg_members.family_id = fg_location_shares.family_id) AND (fg_members.actor = auth.uid())))))` | `—` |
| `public` | `fg_members` | `fg_members_read` | PERMISSIVE | SELECT | `{authenticated}` | `fg_private.is_family_member(family_id)` | `—` |
| `public` | `fg_policies` | `fg_policies_read` | PERMISSIVE | SELECT | `{authenticated}` | `fg_private.is_family_member(family_id)` | `—` |
| `public` | `fg_safe_zones` | `fg_safe_zones_read` | PERMISSIVE | SELECT | `{authenticated}` | `fg_private.is_family_member(family_id)` | `—` |
| `public` | `fg_schedule_profiles` | `fg_schedules_read` | PERMISSIVE | SELECT | `{authenticated}` | `fg_private.is_family_member(family_id)` | `—` |
| `public` | `fg_sos_events` | `fg_sos_read` | PERMISSIVE | SELECT | `{authenticated}` | `fg_private.is_family_member(family_id)` | `—` |
| `public` | `fg_time_requests` | `fg_time_req_read` | PERMISSIVE | SELECT | `{authenticated}` | `fg_private.is_family_member(family_id)` | `—` |
| `public` | `fg_trusted_contacts` | `fg_trusted_read` | PERMISSIVE | SELECT | `{authenticated}` | `fg_private.is_family_member(family_id)` | `—` |
| `public` | `fg_web_safety_rules` | `fg_web_rules_read` | PERMISSIVE | SELECT | `{authenticated}` | `fg_private.is_family_member(family_id)` | `—` |
| `public` | `financial_documents` | `read_documents` | PERMISSIVE | SELECT | `{authenticated}` | `(shop IN ( SELECT members.shop    FROM members   WHERE (members.role = ANY (ARRAY['owner'::text, 'cashier'::text]))))` | `—` |
| `public` | `guarantors` | `read_guarantors` | PERMISSIVE | SELECT | `{authenticated}` | `(shop IN ( SELECT members.shop    FROM members   WHERE (members.role = ANY (ARRAY['owner'::text, 'cashier'::text]))))` | `—` |
| `public` | `installments` | `visible` | PERMISSIVE | SELECT | `{authenticated}` | `(shop IN ( SELECT members.shop    FROM members   WHERE ((members.role = ANY (ARRAY['owner'::text, 'cashier'::text])) OR ('installments'::text = 'devices'::text))))` | `—` |
| `public` | `kyc_documents` | `owner_read_kyc_docs` | PERMISSIVE | SELECT | `{authenticated}` | `(shop IN ( SELECT members.shop    FROM members   WHERE (members.role = 'owner'::text)))` | `—` |
| `public` | `members` | `self` | PERMISSIVE | SELECT | `{authenticated}` | `((actor = ( SELECT auth.uid() AS uid)) AND ((( SELECT auth.jwt() AS jwt) ->> 'aal'::text) = 'aal2'::text))` | `—` |
| `public` | `shops` | `visible` | PERMISSIVE | SELECT | `{authenticated}` | `(id IN ( SELECT members.shop    FROM members))` | `—` |
| `public` | `workspace_signals` | `permitted_signal` | PERMISSIVE | SELECT | `{authenticated}` | `(EXISTS ( SELECT 1    FROM members m   WHERE ((m.shop = workspace_signals.shop) AND (m.actor = ( SELECT auth.uid() AS uid)) AND ((m.role = 'owner'::text) OR ((m.role = 'cashier'::text) AND (workspace_signals.topic <> 'staff'::text)) OR ((m.role = 'clerk'::text) AND (workspace_signals.topic = 'inventory'::text))))))` | `—` |
| `storage` | `objects` | `corporate_branding_media_delete` | PERMISSIVE | DELETE | `{authenticated}` | `((bucket_id = 'corporate-private-media'::text) AND corporate_private.has_company_permission(corporate_private.branding_company(name), 'settings.manage'::text))` | `—` |
| `storage` | `objects` | `corporate_branding_media_insert` | PERMISSIVE | INSERT | `{authenticated}` | `—` | `((bucket_id = 'corporate-private-media'::text) AND corporate_private.has_company_permission(corporate_private.branding_company(name), 'settings.manage'::text))` |
| `storage` | `objects` | `corporate_branding_media_read` | PERMISSIVE | SELECT | `{authenticated}` | `((bucket_id = 'corporate-private-media'::text) AND corporate_private.has_company_permission(corporate_private.branding_company(name), 'organization.read'::text))` | `—` |
| `storage` | `objects` | `corporate_branding_media_update` | PERMISSIVE | UPDATE | `{authenticated}` | `((bucket_id = 'corporate-private-media'::text) AND corporate_private.has_company_permission(corporate_private.branding_company(name), 'settings.manage'::text))` | `((bucket_id = 'corporate-private-media'::text) AND corporate_private.has_company_permission(corporate_private.branding_company(name), 'settings.manage'::text))` |
| `storage` | `objects` | `corporate_media_delete` | PERMISSIVE | DELETE | `{authenticated}` | `((bucket_id = 'corporate-media'::text) AND ((auth.jwt() ->> 'aal'::text) = 'aal2'::text) AND (EXISTS ( SELECT 1    FROM members m   WHERE (((m.shop)::text = split_part(objects.name, '/'::text, 1)) AND (m.actor = auth.uid()) AND (m.role = 'owner'::text)))))` | `—` |
| `storage` | `objects` | `corporate_media_read` | PERMISSIVE | SELECT | `{authenticated}` | `((bucket_id = 'corporate-media'::text) AND ((auth.jwt() ->> 'aal'::text) = 'aal2'::text) AND (EXISTS ( SELECT 1    FROM members m   WHERE (((m.shop)::text = split_part(objects.name, '/'::text, 1)) AND (m.actor = auth.uid()) AND (m.role = ANY (ARRAY['owner'::text, 'cashier'::text]))))))` | `—` |
| `storage` | `objects` | `corporate_media_write` | PERMISSIVE | INSERT | `{authenticated}` | `—` | `((bucket_id = 'corporate-media'::text) AND ((auth.jwt() ->> 'aal'::text) = 'aal2'::text) AND (EXISTS ( SELECT 1    FROM members m   WHERE (((m.shop)::text = split_part(objects.name, '/'::text, 1)) AND (m.actor = auth.uid()) AND (m.role = 'owner'::text)))))` |
| `storage` | `objects` | `corporate_private_media_read` | PERMISSIVE | SELECT | `{authenticated}` | `((bucket_id = 'corporate-private-media'::text) AND corporate_private.has_company_permission( CASE     WHEN (split_part(name, '/'::text, 1) ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'::text) THEN (split_part(name, '/'::text, 1))::uuid     ELSE NULL::uuid END, 'media.read'::text))` | `—` |
| `storage` | `objects` | `kyc_insert` | PERMISSIVE | INSERT | `{authenticated}` | `—` | `((bucket_id = 'kyc-private'::text) AND can_access_kyc(name))` |
| `storage` | `objects` | `kyc_read` | PERMISSIVE | SELECT | `{authenticated}` | `((bucket_id = 'kyc-private'::text) AND can_access_kyc(name))` | `—` |

### 9.3 Column-Level Privileges Summary (598 Column Grants)
- Column-level `SELECT` revocations protect raw PII: on `public.customers`, `phone` is revoked from `authenticated` (only `shop, id, name, phone_tail, consent_at, email, address, notes, archived_at` granted); on `public.devices`, raw `serial, imei1, imei2` are revoked from `authenticated` (masked `*_tail` granted); on `public.guarantors`, raw `phone` is revoked from `authenticated`.

### 9.4 Observational Security Notes (Non-Mutating Audit)
1. **Historical Core Policy Expression:** On `customers`, `agreements`, `installments`, `entries`, `cases`, the `visible` `SELECT` policy retains the legacy `OR ('<table>' = 'devices')` clause from parameterized loop generation in `20261220160209_core.sql`. While harmless (always false except on `devices`), `20261220160211_staff_access.sql` relies on `public.members` having its own `self` RLS policy (`actor = auth.uid() AND aal = 'aal2'`) so inner `SELECT shop FROM members` filters cleanly per caller.
2. **Service-Role Edge Authentication:** `push-dispatch` uses shared `x-dispatch-secret` SHA-256 verification and `razorpay-sandbox` validates Razorpay HMAC signatures; keep secret rotation active.
3. **Two `device_* ` Notification/Control Tables:** Retaining both `device_control_commands` and `device_commands` doubles trigger/audit volume on device lock/unlock actions.

---

## 10. Complete Storage Architecture

| Bucket ID | Public? | Size Limit | Allowed MIME Types | Created At | Related Database Objects | Access Policies |
|---|---|---|---|---|---|---|
| `corporate-media` | `false` | Default | Unrestricted by bucket | `2026-12-24 11:59:43.077315+00` | `public.corporate_company_settings.logo_path` | `corporate_media_delete`, `corporate_media_read`, `corporate_media_write` |
| `corporate-private-media` | `false` | Default | Unrestricted by bucket | `2026-12-25 03:37:26.505268+00` | `corporate_private.registration_documents.object_path`, `corporate_private.companies` | `corporate_branding_media_delete`, `corporate_branding_media_insert`, `corporate_branding_media_read`, `corporate_branding_media_update`, `corporate_private_media_read` |
| `kyc-private` | `false` | 52,42,880 bytes (5 MB) | application/pdf,image/jpeg,image/png | `2026-12-21 17:59:19.931104+00` | `public.kyc_documents.object_path`, `public.customers` | `kyc_insert`, `kyc_read` |

---

## 11. Complete Indexes, Constraints, Sequences and Enums

### 11.1 Constraints Summary (573 Total Across App Schemas)
- **PRIMARY KEY (`p`):** 105
- **FOREIGN KEY (`f`):** 166
- **UNIQUE (`u`):** 61
- **CHECK (`c`):** 241

### 11.2 Non-Primary-Key Indexes (201 Indexes; 306 Total Including PKs)

| Schema | Table | Index Name | Unique? | Definition |
|---|---|---|---|---|
| `corporate_private` | `app_observations` | `app_observations_package` | NO | `CREATE INDEX app_observations_package ON corporate_private.app_observations USING btree (company_id, package_name, observed_at DESC)` |
| `corporate_private` | `application_events` | `corporate_application_events_actor_idx` | NO | `CREATE INDEX corporate_application_events_actor_idx ON corporate_private.application_events USING btree (actor_id)` |
| `corporate_private` | `application_events` | `corporate_application_events_application_idx` | NO | `CREATE INDEX corporate_application_events_application_idx ON corporate_private.application_events USING btree (application_id, recorded_at)` |
| `corporate_private` | `company_admin_state_events` | `corporate_company_state_events_actor_idx` | NO | `CREATE INDEX corporate_company_state_events_actor_idx ON corporate_private.company_admin_state_events USING btree (actor_id)` |
| `corporate_private` | `company_admin_state_events` | `corporate_company_state_events_company_idx` | NO | `CREATE INDEX corporate_company_state_events_company_idx ON corporate_private.company_admin_state_events USING btree (company_id, occurred_at DESC)` |
| `corporate_private` | `company_applications` | `company_applications_company_id_key` | YES | `CREATE UNIQUE INDEX company_applications_company_id_key ON corporate_private.company_applications USING btree (company_id)` |
| `corporate_private` | `company_applications` | `corporate_applications_applicant_idx` | NO | `CREATE INDEX corporate_applications_applicant_idx ON corporate_private.company_applications USING btree (applicant_id)` |
| `corporate_private` | `company_applications` | `corporate_applications_one_open` | YES | `CREATE UNIQUE INDEX corporate_applications_one_open ON corporate_private.company_applications USING btree (applicant_id) WHERE (state = ANY (ARRAY['submitted'::text, 'under_review'::text, 'additional_information_required'::text]))` |
| `corporate_private` | `company_applications` | `corporate_applications_review_order_idx` | NO | `CREATE INDEX corporate_applications_review_order_idx ON corporate_private.company_applications USING btree (submitted_at DESC, id DESC)` |
| `corporate_private` | `company_invitations` | `company_invitations_company_id_email_key` | YES | `CREATE UNIQUE INDEX company_invitations_company_id_email_key ON corporate_private.company_invitations USING btree (company_id, email)` |
| `corporate_private` | `company_invitations` | `corporate_invites_email_idx` | NO | `CREATE INDEX corporate_invites_email_idx ON corporate_private.company_invitations USING btree (email)` |
| `corporate_private` | `company_invitations` | `corporate_invites_issuer_idx` | NO | `CREATE INDEX corporate_invites_issuer_idx ON corporate_private.company_invitations USING btree (issued_by)` |
| `corporate_private` | `device_identities` | `corporate_device_one_active_identity` | YES | `CREATE UNIQUE INDEX corporate_device_one_active_identity ON corporate_private.device_identities USING btree (company_id, asset_id) WHERE (revoked_at IS NULL)` |
| `corporate_private` | `device_identities` | `device_identities_company_id_id_key` | YES | `CREATE UNIQUE INDEX device_identities_company_id_id_key ON corporate_private.device_identities USING btree (company_id, id)` |
| `corporate_private` | `device_identities` | `device_identities_company_id_provider_device_reference_key` | YES | `CREATE UNIQUE INDEX device_identities_company_id_provider_device_reference_key ON corporate_private.device_identities USING btree (company_id, provider_device_reference)` |
| `corporate_private` | `device_identities` | `device_identities_credential_digest_key` | YES | `CREATE UNIQUE INDEX device_identities_credential_digest_key ON corporate_private.device_identities USING btree (credential_digest)` |
| `corporate_private` | `device_policy_receipts` | `corporate_receipt_policy_idx` | NO | `CREATE INDEX corporate_receipt_policy_idx ON corporate_private.device_policy_receipts USING btree (company_id, policy_id)` |
| `corporate_private` | `disclosure_acknowledgements` | `corporate_ack_device_identity_idx` | NO | `CREATE INDEX corporate_ack_device_identity_idx ON corporate_private.disclosure_acknowledgements USING btree (company_id, device_identity_id)` |
| `corporate_private` | `disclosure_acknowledgements` | `corporate_ack_disclosure_idx` | NO | `CREATE INDEX corporate_ack_disclosure_idx ON corporate_private.disclosure_acknowledgements USING btree (company_id, disclosure_id)` |
| `corporate_private` | `disclosures` | `corporate_disclosure_publisher_idx` | NO | `CREATE INDEX corporate_disclosure_publisher_idx ON corporate_private.disclosures USING btree (published_by)` |
| `corporate_private` | `disclosures` | `disclosures_company_id_version_key` | YES | `CREATE UNIQUE INDEX disclosures_company_id_version_key ON corporate_private.disclosures USING btree (company_id, version)` |
| `corporate_private` | `enrollment_reservations` | `corporate_enrollment_reservations_actor_idx` | NO | `CREATE INDEX corporate_enrollment_reservations_actor_idx ON corporate_private.enrollment_reservations USING btree (requested_by)` |
| `corporate_private` | `enrollment_reservations` | `corporate_enrollment_reservations_expiry_idx` | NO | `CREATE INDEX corporate_enrollment_reservations_expiry_idx ON corporate_private.enrollment_reservations USING btree (company_id, expires_at)` |
| `corporate_private` | `enrollment_reservations` | `enrollment_reservations_id_key` | YES | `CREATE UNIQUE INDEX enrollment_reservations_id_key ON corporate_private.enrollment_reservations USING btree (id)` |
| `corporate_private` | `license_allocations` | `corporate_license_allocated_by_idx` | NO | `CREATE INDEX corporate_license_allocated_by_idx ON corporate_private.license_allocations USING btree (allocated_by)` |
| `corporate_private` | `license_allocations` | `corporate_license_company_expiry_idx` | NO | `CREATE INDEX corporate_license_company_expiry_idx ON corporate_private.license_allocations USING btree (company_id, expires_at)` |
| `corporate_private` | `license_changes` | `license_changes_history` | NO | `CREATE INDEX license_changes_history ON corporate_private.license_changes USING btree (allocation_id, changed_at DESC)` |
| `corporate_private` | `managed_app_intents` | `corporate_managed_app_intent_actor_idx` | NO | `CREATE INDEX corporate_managed_app_intent_actor_idx ON corporate_private.managed_app_intents USING btree (requested_by)` |
| `corporate_private` | `memberships` | `corporate_memberships_actor_idx` | NO | `CREATE INDEX corporate_memberships_actor_idx ON corporate_private.memberships USING btree (actor_id, company_id)` |
| `corporate_private` | `policy_versions` | `corporate_policy_publisher_idx` | NO | `CREATE INDEX corporate_policy_publisher_idx ON corporate_private.policy_versions USING btree (published_by)` |
| `corporate_private` | `policy_versions` | `policy_versions_company_id_version_key` | YES | `CREATE UNIQUE INDEX policy_versions_company_id_version_key ON corporate_private.policy_versions USING btree (company_id, version)` |
| `corporate_private` | `registration_acceptances` | `registration_acceptance_history` | NO | `CREATE INDEX registration_acceptance_history ON corporate_private.registration_acceptances USING btree (application_id, accepted_at DESC)` |
| `corporate_private` | `report_schedules` | `corporate_report_due` | NO | `CREATE INDEX corporate_report_due ON corporate_private.report_schedules USING btree (next_run) WHERE (next_run IS NOT NULL)` |
| `corporate_private` | `seat_requests` | `corporate_pending_seats` | YES | `CREATE UNIQUE INDEX corporate_pending_seats ON corporate_private.seat_requests USING btree (company_id) WHERE (state = 'pending'::text)` |
| `corporate_private` | `seat_requests` | `corporate_seat_requests_history` | NO | `CREATE INDEX corporate_seat_requests_history ON corporate_private.seat_requests USING btree (company_id, created_at DESC)` |
| `corporate_private` | `support_case_messages` | `corporate_support_messages_actor_idx` | NO | `CREATE INDEX corporate_support_messages_actor_idx ON corporate_private.support_case_messages USING btree (actor_id)` |
| `corporate_private` | `support_cases` | `corporate_support_cases_actor_idx` | NO | `CREATE INDEX corporate_support_cases_actor_idx ON corporate_private.support_cases USING btree (created_by)` |
| `corporate_private` | `support_cases` | `corporate_support_cases_updated_idx` | NO | `CREATE INDEX corporate_support_cases_updated_idx ON corporate_private.support_cases USING btree (updated_at DESC)` |
| `corporate_private` | `workspace_activity` | `corporate_workspace_activity_page_idx` | NO | `CREATE INDEX corporate_workspace_activity_page_idx ON corporate_private.workspace_activity USING btree (company_id, occurred_at DESC, id DESC)` |
| `emilock_private` | `borrower_links` | `borrower_links_digest_key` | YES | `CREATE UNIQUE INDEX borrower_links_digest_key ON emilock_private.borrower_links USING btree (digest)` |
| `emilock_private` | `branch_staff` | `scoped_actor` | NO | `CREATE INDEX scoped_actor ON emilock_private.branch_staff USING btree (actor, shop)` |
| `emilock_private` | `cash_closes` | `cash_closes_shop_business_day_revision_key` | YES | `CREATE UNIQUE INDEX cash_closes_shop_business_day_revision_key ON emilock_private.cash_closes USING btree (shop, business_day, revision)` |
| `emilock_private` | `customer_access_invites` | `customer_access_invites_shop_email_key` | YES | `CREATE UNIQUE INDEX customer_access_invites_shop_email_key ON emilock_private.customer_access_invites USING btree (shop, email)` |
| `emilock_private` | `customer_accounts` | `customer_accounts_account_idx` | NO | `CREATE INDEX customer_accounts_account_idx ON emilock_private.customer_accounts USING btree (account)` |
| `emilock_private` | `customer_accounts` | `customer_accounts_shop_account_key` | YES | `CREATE UNIQUE INDEX customer_accounts_shop_account_key ON emilock_private.customer_accounts USING btree (shop, account)` |
| `emilock_private` | `device_enrollment_tokens` | `device_enrollment_tokens_device_key` | YES | `CREATE UNIQUE INDEX device_enrollment_tokens_device_key ON emilock_private.device_enrollment_tokens USING btree (device)` |
| `emilock_private` | `device_enrollment_tokens` | `device_enrollment_tokens_loan_key` | YES | `CREATE UNIQUE INDEX device_enrollment_tokens_loan_key ON emilock_private.device_enrollment_tokens USING btree (loan)` |
| `emilock_private` | `device_enrollment_tokens` | `device_enrollment_tokens_pairing_token_sha256_key` | YES | `CREATE UNIQUE INDEX device_enrollment_tokens_pairing_token_sha256_key ON emilock_private.device_enrollment_tokens USING btree (pairing_token_sha256)` |
| `emilock_private` | `device_enrollment_tokens` | `device_enrollment_tokens_shop_device_idx` | NO | `CREATE INDEX device_enrollment_tokens_shop_device_idx ON emilock_private.device_enrollment_tokens USING btree (shop, device)` |
| `emilock_private` | `device_enrollment_tokens` | `device_enrollment_tokens_shop_loan_idx` | NO | `CREATE INDEX device_enrollment_tokens_shop_loan_idx ON emilock_private.device_enrollment_tokens USING btree (shop, loan)` |
| `emilock_private` | `device_enrollment_tokens` | `device_enrollment_tokens_token_sha256_key` | YES | `CREATE UNIQUE INDEX device_enrollment_tokens_token_sha256_key ON emilock_private.device_enrollment_tokens USING btree (token_sha256)` |
| `emilock_private` | `device_enrollments` | `device_enrollments_device_key` | YES | `CREATE UNIQUE INDEX device_enrollments_device_key ON emilock_private.device_enrollments USING btree (device)` |
| `emilock_private` | `device_enrollments` | `device_enrollments_shop_customer_idx` | NO | `CREATE INDEX device_enrollments_shop_customer_idx ON emilock_private.device_enrollments USING btree (shop, customer)` |
| `emilock_private` | `device_enrollments` | `device_enrollments_shop_device_idx` | NO | `CREATE INDEX device_enrollments_shop_device_idx ON emilock_private.device_enrollments USING btree (shop, device)` |
| `emilock_private` | `enrollment_qr_sessions` | `enrollment_qr_sessions_code_sha256_key` | YES | `CREATE UNIQUE INDEX enrollment_qr_sessions_code_sha256_key ON emilock_private.enrollment_qr_sessions USING btree (code_sha256)` |
| `emilock_private` | `enrollment_qr_sessions` | `enrollment_qr_sessions_lookup_idx` | NO | `CREATE INDEX enrollment_qr_sessions_lookup_idx ON emilock_private.enrollment_qr_sessions USING btree (shop, loan, qr_kind, status)` |
| `emilock_private` | `enrollment_qr_sessions` | `enrollment_qr_sessions_shop_customer_idx` | NO | `CREATE INDEX enrollment_qr_sessions_shop_customer_idx ON emilock_private.enrollment_qr_sessions USING btree (shop, customer)` |
| `emilock_private` | `enrollment_qr_sessions` | `enrollment_qr_sessions_shop_device_idx` | NO | `CREATE INDEX enrollment_qr_sessions_shop_device_idx ON emilock_private.enrollment_qr_sessions USING btree (shop, device)` |
| `emilock_private` | `guarantor_access_invites` | `guarantor_access_invites_shop_email_key` | YES | `CREATE UNIQUE INDEX guarantor_access_invites_shop_email_key ON emilock_private.guarantor_access_invites USING btree (shop, email)` |
| `emilock_private` | `guarantor_accounts` | `guarantor_accounts_account_idx` | NO | `CREATE INDEX guarantor_accounts_account_idx ON emilock_private.guarantor_accounts USING btree (account)` |
| `emilock_private` | `guarantor_accounts` | `guarantor_accounts_shop_account_key` | YES | `CREATE UNIQUE INDEX guarantor_accounts_shop_account_key ON emilock_private.guarantor_accounts USING btree (shop, account)` |
| `emilock_private` | `payment_links` | `one_open_link` | YES | `CREATE UNIQUE INDEX one_open_link ON emilock_private.payment_links USING btree (shop, loan) WHERE (status = ANY (ARRAY['creating'::text, 'issued'::text, 'review'::text]))` |
| `emilock_private` | `payment_links` | `payment_link_shop` | NO | `CREATE INDEX payment_link_shop ON emilock_private.payment_links USING btree (shop, opened DESC)` |
| `emilock_private` | `payment_links` | `payment_links_entry_id_key` | YES | `CREATE UNIQUE INDEX payment_links_entry_id_key ON emilock_private.payment_links USING btree (entry_id)` |
| `emilock_private` | `payment_links` | `payment_links_event_id_key` | YES | `CREATE UNIQUE INDEX payment_links_event_id_key ON emilock_private.payment_links USING btree (event_id)` |
| `emilock_private` | `payment_links` | `payment_links_payment_id_key` | YES | `CREATE UNIQUE INDEX payment_links_payment_id_key ON emilock_private.payment_links USING btree (payment_id)` |
| `emilock_private` | `payment_links` | `payment_links_provider_id_key` | YES | `CREATE UNIQUE INDEX payment_links_provider_id_key ON emilock_private.payment_links USING btree (provider_id)` |
| `emilock_private` | `pending_owners` | `pending_owners_email_key` | YES | `CREATE UNIQUE INDEX pending_owners_email_key ON emilock_private.pending_owners USING btree (email)` |
| `emilock_private` | `push_jobs` | `loan_push` | NO | `CREATE INDEX loan_push ON emilock_private.push_jobs USING btree (loan, state)` |
| `emilock_private` | `push_jobs` | `pending_push` | NO | `CREATE INDEX pending_push ON emilock_private.push_jobs USING btree (next_attempt) WHERE (state = ANY (ARRAY['waiting'::text, 'sending'::text]))` |
| `emilock_private` | `push_jobs` | `push_jobs_shop_loan_idx` | NO | `CREATE INDEX push_jobs_shop_loan_idx ON emilock_private.push_jobs USING btree (shop, loan)` |
| `emilock_private` | `push_jobs` | `recent_push` | NO | `CREATE INDEX recent_push ON emilock_private.push_jobs USING btree (shop, requested DESC)` |
| `emilock_private` | `release_receipts` | `management_receipt_loan` | NO | `CREATE INDEX management_receipt_loan ON emilock_private.release_receipts USING btree (loan)` |
| `emilock_private` | `restorations` | `restoration_history` | NO | `CREATE INDEX restoration_history ON emilock_private.restorations USING btree (shop, loan, issued_at DESC)` |
| `emilock_private` | `restorations` | `restorations_loan_expires_key` | YES | `CREATE UNIQUE INDEX restorations_loan_expires_key ON emilock_private.restorations USING btree (loan, expires)` |
| `emilock_private` | `return_cases` | `one_return_per_sale` | YES | `CREATE UNIQUE INDEX one_return_per_sale ON emilock_private.return_cases USING btree (loan) WHERE (state <> 'rejected'::text)` |
| `emilock_private` | `return_cases` | `return_cases_shop_loan_idx` | NO | `CREATE INDEX return_cases_shop_loan_idx ON emilock_private.return_cases USING btree (shop, loan)` |
| `emilock_private` | `return_cases` | `return_cases_shop_payout_ref_key` | YES | `CREATE UNIQUE INDEX return_cases_shop_payout_ref_key ON emilock_private.return_cases USING btree (shop, payout_ref)` |
| `emilock_private` | `return_cases` | `return_cases_shop_replacement_idx` | NO | `CREATE INDEX return_cases_shop_replacement_idx ON emilock_private.return_cases USING btree (shop, replacement)` |
| `emilock_private` | `return_cases` | `return_history` | NO | `CREATE INDEX return_history ON emilock_private.return_cases USING btree (shop, opened DESC)` |
| `emilock_private` | `security_incidents` | `security_incidents_sale` | NO | `CREATE INDEX security_incidents_sale ON emilock_private.security_incidents USING btree (shop, loan, created_at DESC)` |
| `emilock_private` | `security_incidents` | `security_incidents_shop_kind_time_idx` | NO | `CREATE INDEX security_incidents_shop_kind_time_idx ON emilock_private.security_incidents USING btree (shop, kind, created_at DESC)` |
| `emilock_private` | `till_events` | `till_events_entry_id_key` | YES | `CREATE UNIQUE INDEX till_events_entry_id_key ON emilock_private.till_events USING btree (entry_id)` |
| `emilock_private` | `tills` | `one_open_till` | YES | `CREATE UNIQUE INDEX one_open_till ON emilock_private.tills USING btree (shop, operator) WHERE (state = 'open'::text)` |
| `emilock_private` | `tills` | `till_branch` | NO | `CREATE INDEX till_branch ON emilock_private.tills USING btree (shop, branch, opened DESC)` |
| `fg_private` | `fg_device_tokens` | `fg_device_tokens_family_device_idx` | NO | `CREATE INDEX fg_device_tokens_family_device_idx ON fg_private.fg_device_tokens USING btree (family_id, device_id)` |
| `fg_private` | `fg_device_tokens` | `fg_device_tokens_token_sha256_key` | YES | `CREATE UNIQUE INDEX fg_device_tokens_token_sha256_key ON fg_private.fg_device_tokens USING btree (token_sha256)` |
| `fg_private` | `fg_invitations` | `fg_invitations_family_member_idx` | NO | `CREATE INDEX fg_invitations_family_member_idx ON fg_private.fg_invitations USING btree (family_id, member_id)` |
| `fg_private` | `fg_invitations` | `fg_invitations_token_sha256_key` | YES | `CREATE UNIQUE INDEX fg_invitations_token_sha256_key ON fg_private.fg_invitations USING btree (token_sha256)` |
| `public` | `access_signals` | `access_signals_shop_idx` | NO | `CREATE INDEX access_signals_shop_idx ON public.access_signals USING btree (shop)` |
| `public` | `agreement_guarantors` | `agreement_guarantors_by_guarantor` | NO | `CREATE INDEX agreement_guarantors_by_guarantor ON public.agreement_guarantors USING btree (shop, guarantor)` |
| `public` | `agreements` | `agreements_active_device_uniq` | YES | `CREATE UNIQUE INDEX agreements_active_device_uniq ON public.agreements USING btree (device) WHERE ((voided_at IS NULL) AND (return_closed_at IS NULL))` |
| `public` | `agreements` | `agreements_by_shop` | NO | `CREATE INDEX agreements_by_shop ON public.agreements USING btree (shop, accepted_at)` |
| `public` | `agreements` | `agreements_customer` | NO | `CREATE INDEX agreements_customer ON public.agreements USING btree (shop, customer)` |
| `public` | `agreements` | `agreements_device` | NO | `CREATE INDEX agreements_device ON public.agreements USING btree (shop, device)` |
| `public` | `agreements` | `agreements_shop_enrollment_ref_uniq` | YES | `CREATE UNIQUE INDEX agreements_shop_enrollment_ref_uniq ON public.agreements USING btree (shop, enrollment_reference) WHERE (enrollment_reference IS NOT NULL)` |
| `public` | `agreements` | `agreements_shop_enrollment_status_idx` | NO | `CREATE INDEX agreements_shop_enrollment_status_idx ON public.agreements USING btree (shop, enrollment_status)` |
| `public` | `agreements` | `agreements_shop_id_key` | YES | `CREATE UNIQUE INDEX agreements_shop_id_key ON public.agreements USING btree (shop, id)` |
| `public` | `agreements` | `agreements_shop_voided_idx` | NO | `CREATE INDEX agreements_shop_voided_idx ON public.agreements USING btree (shop, voided_at)` |
| `public` | `audit_events` | `audit_by_shop` | NO | `CREATE INDEX audit_by_shop ON public.audit_events USING btree (shop, recorded_at)` |
| `public` | `cases` | `cases_by_shop` | NO | `CREATE INDEX cases_by_shop ON public.cases USING btree (shop, opened)` |
| `public` | `cases` | `cases_loan` | NO | `CREATE INDEX cases_loan ON public.cases USING btree (shop, loan)` |
| `public` | `compliance_audit_logs` | `compliance_audit_by_shop` | NO | `CREATE INDEX compliance_audit_by_shop ON public.compliance_audit_logs USING btree (shop, seq DESC)` |
| `public` | `compliance_audit_logs` | `compliance_audit_logs_seq_key` | YES | `CREATE UNIQUE INDEX compliance_audit_logs_seq_key ON public.compliance_audit_logs USING btree (seq)` |
| `public` | `corporate_asset_assignments` | `corporate_asset_history` | NO | `CREATE INDEX corporate_asset_history ON public.corporate_asset_assignments USING btree (company_id, asset_id, assigned_at DESC)` |
| `public` | `corporate_asset_assignments` | `corporate_asset_one_assignment` | YES | `CREATE UNIQUE INDEX corporate_asset_one_assignment ON public.corporate_asset_assignments USING btree (company_id, asset_id) WHERE (returned_at IS NULL)` |
| `public` | `corporate_asset_assignments` | `corporate_assignments_asset_history_idx` | NO | `CREATE INDEX corporate_assignments_asset_history_idx ON public.corporate_asset_assignments USING btree (company_id, asset_id, assigned_at DESC)` |
| `public` | `corporate_asset_assignments` | `corporate_assignments_employee_history_idx` | NO | `CREATE INDEX corporate_assignments_employee_history_idx ON public.corporate_asset_assignments USING btree (company_id, employee_id, assigned_at DESC)` |
| `public` | `corporate_assets` | `corporate_assets_branch_idx` | NO | `CREATE INDEX corporate_assets_branch_idx ON public.corporate_assets USING btree (company_id, branch_id)` |
| `public` | `corporate_assets` | `corporate_assets_company_id_asset_tag_key` | YES | `CREATE UNIQUE INDEX corporate_assets_company_id_asset_tag_key ON public.corporate_assets USING btree (company_id, asset_tag)` |
| `public` | `corporate_branches` | `corporate_branches_company_id_name_key` | YES | `CREATE UNIQUE INDEX corporate_branches_company_id_name_key ON public.corporate_branches USING btree (company_id, name)` |
| `public` | `corporate_consent_acceptances` | `corporate_consent_acceptances_emp_idx` | NO | `CREATE INDEX corporate_consent_acceptances_emp_idx ON public.corporate_consent_acceptances USING btree (shop, employee_id)` |
| `public` | `corporate_consent_acceptances` | `corporate_consent_acceptances_loan_idx` | NO | `CREATE INDEX corporate_consent_acceptances_loan_idx ON public.corporate_consent_acceptances USING btree (shop, loan, accepted_at DESC)` |
| `public` | `corporate_consent_versions` | `corporate_consent_versions_shop_version_key` | YES | `CREATE UNIQUE INDEX corporate_consent_versions_shop_version_key ON public.corporate_consent_versions USING btree (shop, version)` |
| `public` | `corporate_departments` | `corporate_departments_company_id_branch_id_name_key` | YES | `CREATE UNIQUE INDEX corporate_departments_company_id_branch_id_name_key ON public.corporate_departments USING btree (company_id, branch_id, name)` |
| `public` | `corporate_device_assignments` | `corporate_assignments_employee_idx` | NO | `CREATE INDEX corporate_assignments_employee_idx ON public.corporate_device_assignments USING btree (shop, employee_id, assigned_at DESC)` |
| `public` | `corporate_device_assignments` | `corporate_assignments_shop_device_idx` | NO | `CREATE INDEX corporate_assignments_shop_device_idx ON public.corporate_device_assignments USING btree (shop, device)` |
| `public` | `corporate_device_assignments` | `corporate_assignments_shop_loan_idx` | NO | `CREATE INDEX corporate_assignments_shop_loan_idx ON public.corporate_device_assignments USING btree (shop, loan, assigned_at DESC)` |
| `public` | `corporate_device_health_history` | `corporate_health_shop_device_idx` | NO | `CREATE INDEX corporate_health_shop_device_idx ON public.corporate_device_health_history USING btree (shop, device)` |
| `public` | `corporate_device_health_history` | `corporate_health_shop_loan_time_idx` | NO | `CREATE INDEX corporate_health_shop_loan_time_idx ON public.corporate_device_health_history USING btree (shop, loan, recorded_at DESC)` |
| `public` | `corporate_device_policies` | `corporate_device_policies_default_idx` | YES | `CREATE UNIQUE INDEX corporate_device_policies_default_idx ON public.corporate_device_policies USING btree (shop) WHERE (loan IS NULL)` |
| `public` | `corporate_device_policies` | `corporate_device_policies_loan_idx` | YES | `CREATE UNIQUE INDEX corporate_device_policies_loan_idx ON public.corporate_device_policies USING btree (shop, loan) WHERE (loan IS NOT NULL)` |
| `public` | `corporate_employees` | `corporate_employees_shop_active_idx` | NO | `CREATE INDEX corporate_employees_shop_active_idx ON public.corporate_employees USING btree (shop, active, name)` |
| `public` | `corporate_employees` | `corporate_employees_shop_employee_code_key` | YES | `CREATE UNIQUE INDEX corporate_employees_shop_employee_code_key ON public.corporate_employees USING btree (shop, employee_code)` |
| `public` | `corporate_employees` | `corporate_employees_shop_id_key` | YES | `CREATE UNIQUE INDEX corporate_employees_shop_id_key ON public.corporate_employees USING btree (shop, id)` |
| `public` | `corporate_employees` | `corporate_unit_people` | NO | `CREATE INDEX corporate_unit_people ON public.corporate_employees USING btree (shop, unit_id, employee_code)` |
| `public` | `corporate_employees` | `corporate_work_email` | YES | `CREATE UNIQUE INDEX corporate_work_email ON public.corporate_employees USING btree (shop, lower(work_email)) WHERE (active AND (work_email IS NOT NULL))` |
| `public` | `corporate_managed_apps` | `corporate_managed_apps_shop_idx` | NO | `CREATE INDEX corporate_managed_apps_shop_idx ON public.corporate_managed_apps USING btree (shop, requested_at DESC)` |
| `public` | `corporate_policy_versions` | `corporate_policy_versions_shop_idx` | NO | `CREATE INDEX corporate_policy_versions_shop_idx ON public.corporate_policy_versions USING btree (shop, scope, version DESC)` |
| `public` | `corporate_policy_versions` | `corporate_policy_versions_shop_loan_idx` | NO | `CREATE INDEX corporate_policy_versions_shop_loan_idx ON public.corporate_policy_versions USING btree (shop, loan)` |
| `public` | `corporate_recovery_incidents` | `corporate_recovery_shop_device_idx` | NO | `CREATE INDEX corporate_recovery_shop_device_idx ON public.corporate_recovery_incidents USING btree (shop, device)` |
| `public` | `corporate_recovery_incidents` | `corporate_recovery_shop_loan_idx` | NO | `CREATE INDEX corporate_recovery_shop_loan_idx ON public.corporate_recovery_incidents USING btree (shop, loan, reported_at DESC)` |
| `public` | `corporate_teams` | `corporate_teams_company_id_department_id_name_key` | YES | `CREATE UNIQUE INDEX corporate_teams_company_id_department_id_name_key ON public.corporate_teams USING btree (company_id, department_id, name)` |
| `public` | `customers` | `customers_shop_archived_idx` | NO | `CREATE INDEX customers_shop_archived_idx ON public.customers USING btree (shop, archived_at)` |
| `public` | `customers` | `customers_shop_id_key` | YES | `CREATE UNIQUE INDEX customers_shop_id_key ON public.customers USING btree (shop, id)` |
| `public` | `customers` | `customers_shop_phone_key` | YES | `CREATE UNIQUE INDEX customers_shop_phone_key ON public.customers USING btree (shop, phone)` |
| `public` | `device_commands` | `device_commands_idempotency_key_key` | YES | `CREATE UNIQUE INDEX device_commands_idempotency_key_key ON public.device_commands USING btree (idempotency_key)` |
| `public` | `device_commands` | `device_commands_queue_idx` | NO | `CREATE INDEX device_commands_queue_idx ON public.device_commands USING btree (shop, loan, seq DESC)` |
| `public` | `device_commands` | `device_commands_seq_key` | YES | `CREATE UNIQUE INDEX device_commands_seq_key ON public.device_commands USING btree (seq)` |
| `public` | `device_commands` | `device_commands_shop_device_idx` | NO | `CREATE INDEX device_commands_shop_device_idx ON public.device_commands USING btree (shop, device)` |
| `public` | `device_commands` | `device_pending_by_shop` | NO | `CREATE INDEX device_pending_by_shop ON public.device_commands USING btree (shop, loan, status) WHERE (status = ANY (ARRAY['QUEUED'::text, 'DELIVERED'::text, 'FAILED'::text]))` |
| `public` | `device_compatibility_registry` | `compat_registry_shop_mfg_idx` | NO | `CREATE INDEX compat_registry_shop_mfg_idx ON public.device_compatibility_registry USING btree (shop, manufacturer, overall_status)` |
| `public` | `device_compatibility_registry` | `device_compatibility_registry_shop_lower_model_idx` | NO | `CREATE INDEX device_compatibility_registry_shop_lower_model_idx ON public.device_compatibility_registry USING btree (shop, lower(model))` |
| `public` | `device_compatibility_registry` | `device_compatibility_registry_shop_manufacturer_model_andro_key` | YES | `CREATE UNIQUE INDEX device_compatibility_registry_shop_manufacturer_model_andro_key ON public.device_compatibility_registry USING btree (shop, manufacturer, model, android_version)` |
| `public` | `device_control_commands` | `device_commands_by_loan` | NO | `CREATE INDEX device_commands_by_loan ON public.device_control_commands USING btree (shop, loan, seq DESC)` |
| `public` | `device_control_commands` | `device_control_commands_seq_key` | YES | `CREATE UNIQUE INDEX device_control_commands_seq_key ON public.device_control_commands USING btree (seq)` |
| `public` | `device_control_commands` | `device_control_commands_shop_device_idx` | NO | `CREATE INDEX device_control_commands_shop_device_idx ON public.device_control_commands USING btree (shop, device)` |
| `public` | `device_control_commands` | `device_control_commands_shop_status_action_idx` | NO | `CREATE INDEX device_control_commands_shop_status_action_idx ON public.device_control_commands USING btree (shop, status, action)` |
| `public` | `device_control_notices` | `device_control_notices_lookup_idx` | NO | `CREATE INDEX device_control_notices_lookup_idx ON public.device_control_notices USING btree (shop, loan, notice_type, sent_at)` |
| `public` | `device_control_notices` | `device_notices_by_loan` | NO | `CREATE INDEX device_notices_by_loan ON public.device_control_notices USING btree (shop, loan, sent_at DESC)` |
| `public` | `device_handovers` | `device_handovers_loan_key` | YES | `CREATE UNIQUE INDEX device_handovers_loan_key ON public.device_handovers USING btree (loan)` |
| `public` | `device_handovers` | `device_handovers_shop_device_idx` | NO | `CREATE INDEX device_handovers_shop_device_idx ON public.device_handovers USING btree (shop, device)` |
| `public` | `device_handovers` | `device_handovers_shop_loan_idx` | NO | `CREATE INDEX device_handovers_shop_loan_idx ON public.device_handovers USING btree (shop, loan)` |
| `public` | `device_heartbeats` | `device_heartbeats_loan_idx` | NO | `CREATE INDEX device_heartbeats_loan_idx ON public.device_heartbeats USING btree (shop, loan, recorded_at DESC)` |
| `public` | `device_heartbeats` | `device_heartbeats_shop_device_time_idx` | NO | `CREATE INDEX device_heartbeats_shop_device_time_idx ON public.device_heartbeats USING btree (shop, device, recorded_at DESC)` |
| `public` | `device_locations` | `device_locations_device_idx` | NO | `CREATE INDEX device_locations_device_idx ON public.device_locations USING btree (device)` |
| `public` | `device_locations` | `device_locations_loan_idx` | NO | `CREATE INDEX device_locations_loan_idx ON public.device_locations USING btree (loan)` |
| `public` | `device_locations` | `device_locations_shop_loan_time_idx` | NO | `CREATE INDEX device_locations_shop_loan_time_idx ON public.device_locations USING btree (shop, loan, recorded_at DESC)` |
| `public` | `device_management_status` | `device_management_status_loan_key` | YES | `CREATE UNIQUE INDEX device_management_status_loan_key ON public.device_management_status USING btree (loan)` |
| `public` | `device_management_status` | `device_management_status_shop_device_idx` | NO | `CREATE INDEX device_management_status_shop_device_idx ON public.device_management_status USING btree (shop, device)` |
| `public` | `device_management_status` | `device_management_status_shop_loan_idx` | NO | `CREATE INDEX device_management_status_shop_loan_idx ON public.device_management_status USING btree (shop, loan)` |
| `public` | `device_sla_events` | `device_sla_events_command_id_key` | YES | `CREATE UNIQUE INDEX device_sla_events_command_id_key ON public.device_sla_events USING btree (command_id)` |
| `public` | `device_sla_events` | `device_sla_loan_idx` | NO | `CREATE INDEX device_sla_loan_idx ON public.device_sla_events USING btree (shop, loan, unlock_queued_at DESC)` |
| `public` | `devices` | `devices_shop_archived_sold_idx` | NO | `CREATE INDEX devices_shop_archived_sold_idx ON public.devices USING btree (shop, archived_at, sold)` |
| `public` | `devices` | `devices_shop_id_key` | YES | `CREATE UNIQUE INDEX devices_shop_id_key ON public.devices USING btree (shop, id)` |
| `public` | `devices` | `devices_shop_imei1_uniq` | YES | `CREATE UNIQUE INDEX devices_shop_imei1_uniq ON public.devices USING btree (shop, imei1) WHERE (imei1 IS NOT NULL)` |
| `public` | `devices` | `devices_shop_imei2_uniq` | YES | `CREATE UNIQUE INDEX devices_shop_imei2_uniq ON public.devices USING btree (shop, imei2) WHERE (imei2 IS NOT NULL)` |
| `public` | `devices` | `devices_shop_serial_key` | YES | `CREATE UNIQUE INDEX devices_shop_serial_key ON public.devices USING btree (shop, serial)` |
| `public` | `devices` | `scoped_inventory` | NO | `CREATE INDEX scoped_inventory ON public.devices USING btree (shop, branch, id)` |
| `public` | `entries` | `entries_by_loan` | NO | `CREATE INDEX entries_by_loan ON public.entries USING btree (loan, posted)` |
| `public` | `entries` | `entries_loan` | NO | `CREATE INDEX entries_loan ON public.entries USING btree (shop, loan)` |
| `public` | `entries` | `entries_shop_posted` | NO | `CREATE INDEX entries_shop_posted ON public.entries USING btree (shop, posted)` |
| `public` | `entries` | `entries_shop_ref_key` | YES | `CREATE UNIQUE INDEX entries_shop_ref_key ON public.entries USING btree (shop, ref)` |
| `public` | `entries` | `entries_undo_key` | YES | `CREATE UNIQUE INDEX entries_undo_key ON public.entries USING btree (undo)` |
| `public` | `fg_audit_logs` | `fg_audit_family_idx` | NO | `CREATE INDEX fg_audit_family_idx ON public.fg_audit_logs USING btree (family_id, created_at DESC)` |
| `public` | `fg_device_commands` | `fg_commands_device_idx` | NO | `CREATE INDEX fg_commands_device_idx ON public.fg_device_commands USING btree (family_id, device_id, seq DESC)` |
| `public` | `fg_device_commands` | `fg_device_commands_idempotency_key_key` | YES | `CREATE UNIQUE INDEX fg_device_commands_idempotency_key_key ON public.fg_device_commands USING btree (idempotency_key)` |
| `public` | `fg_device_commands` | `fg_device_commands_seq_key` | YES | `CREATE UNIQUE INDEX fg_device_commands_seq_key ON public.fg_device_commands USING btree (seq)` |
| `public` | `fg_devices` | `fg_devices_family_id_id_key` | YES | `CREATE UNIQUE INDEX fg_devices_family_id_id_key ON public.fg_devices USING btree (family_id, id)` |
| `public` | `fg_devices` | `fg_devices_family_idx` | NO | `CREATE INDEX fg_devices_family_idx ON public.fg_devices USING btree (family_id, member_id)` |
| `public` | `fg_location_shares` | `fg_location_member_idx` | NO | `CREATE INDEX fg_location_member_idx ON public.fg_location_shares USING btree (family_id, member_id, recorded_at DESC)` |
| `public` | `fg_members` | `fg_members_actor_idx` | NO | `CREATE INDEX fg_members_actor_idx ON public.fg_members USING btree (actor) WHERE (actor IS NOT NULL)` |
| `public` | `fg_members` | `fg_members_family_id_id_key` | YES | `CREATE UNIQUE INDEX fg_members_family_id_id_key ON public.fg_members USING btree (family_id, id)` |
| `public` | `fg_members` | `fg_members_family_idx` | NO | `CREATE INDEX fg_members_family_idx ON public.fg_members USING btree (family_id, archived_at)` |
| `public` | `fg_policies` | `fg_policies_device_id_key` | YES | `CREATE UNIQUE INDEX fg_policies_device_id_key ON public.fg_policies USING btree (device_id)` |
| `public` | `fg_policies` | `fg_policies_family_device_idx` | NO | `CREATE INDEX fg_policies_family_device_idx ON public.fg_policies USING btree (family_id, device_id)` |
| `public` | `fg_safe_zones` | `fg_safe_zones_family_idx` | NO | `CREATE INDEX fg_safe_zones_family_idx ON public.fg_safe_zones USING btree (family_id)` |
| `public` | `fg_schedule_profiles` | `fg_schedule_profiles_family_idx` | NO | `CREATE INDEX fg_schedule_profiles_family_idx ON public.fg_schedule_profiles USING btree (family_id)` |
| `public` | `fg_sos_events` | `fg_sos_events_family_member_idx` | NO | `CREATE INDEX fg_sos_events_family_member_idx ON public.fg_sos_events USING btree (family_id, member_id)` |
| `public` | `fg_time_requests` | `fg_time_requests_family_device_idx` | NO | `CREATE INDEX fg_time_requests_family_device_idx ON public.fg_time_requests USING btree (family_id, device_id)` |
| `public` | `fg_time_requests` | `fg_time_requests_family_member_idx` | NO | `CREATE INDEX fg_time_requests_family_member_idx ON public.fg_time_requests USING btree (family_id, member_id)` |
| `public` | `fg_trusted_contacts` | `fg_trusted_contacts_family_idx` | NO | `CREATE INDEX fg_trusted_contacts_family_idx ON public.fg_trusted_contacts USING btree (family_id)` |
| `public` | `fg_web_safety_rules` | `fg_web_safety_rules_family_idx` | NO | `CREATE INDEX fg_web_safety_rules_family_idx ON public.fg_web_safety_rules USING btree (family_id)` |
| `public` | `financial_documents` | `financial_documents_shop_kind_source_id_key` | YES | `CREATE UNIQUE INDEX financial_documents_shop_kind_source_id_key ON public.financial_documents USING btree (shop, kind, source_id)` |
| `public` | `guarantors` | `guarantors_shop_id_key` | YES | `CREATE UNIQUE INDEX guarantors_shop_id_key ON public.guarantors USING btree (shop, id)` |
| `public` | `guarantors` | `guarantors_shop_phone_key` | YES | `CREATE UNIQUE INDEX guarantors_shop_phone_key ON public.guarantors USING btree (shop, phone)` |
| `public` | `installments` | `by_due` | NO | `CREATE INDEX by_due ON public.installments USING btree (shop, due)` |
| `public` | `installments` | `installments_loan` | NO | `CREATE INDEX installments_loan ON public.installments USING btree (shop, loan)` |
| `public` | `kyc_documents` | `kyc_docs_by_customer` | NO | `CREATE INDEX kyc_docs_by_customer ON public.kyc_documents USING btree (shop, customer, uploaded_at DESC)` |
| `public` | `kyc_documents` | `kyc_documents_object_path_key` | YES | `CREATE UNIQUE INDEX kyc_documents_object_path_key ON public.kyc_documents USING btree (object_path)` |
| `public` | `members` | `members_by_actor` | NO | `CREATE INDEX members_by_actor ON public.members USING btree (actor, shop)` |

### 11.3 Sequences (6) & Database Enums (13)

**Sequences:**
| Schema | Sequence | Data Type | Start | Increment | Max Value | Purpose |
|---|---|---|---:|---:|---:|---|
| `cron` | `jobid_seq` | `bigint` | 1 | 1 | 9223372036854775807 | Monotonic ordering / ID generation |
| `cron` | `runid_seq` | `bigint` | 1 | 1 | 9223372036854775807 | Monotonic ordering / ID generation |
| `public` | `compliance_audit_logs_seq_seq` | `bigint` | 1 | 1 | 9223372036854775807 | Monotonic ordering / ID generation |
| `public` | `device_commands_seq_seq` | `bigint` | 1 | 1 | 9223372036854775807 | Monotonic ordering / ID generation |
| `public` | `device_control_commands_seq_seq` | `bigint` | 1 | 1 | 9223372036854775807 | Monotonic ordering / ID generation |
| `public` | `fg_device_commands_seq_seq` | `bigint` | 1 | 1 | 9223372036854775807 | Monotonic ordering / ID generation |

**Enums (Platform Schemas Only; Application Schemas Use TEXT + CHECK):**
| Schema | Enum Name | Enum Values |
|---|---|---|
| `auth` | `aal_level` | `{aal1,aal2,aal3}` |
| `auth` | `code_challenge_method` | `{s256,plain}` |
| `auth` | `factor_status` | `{unverified,verified}` |
| `auth` | `factor_type` | `{totp,webauthn,phone,recovery_code}` |
| `auth` | `oauth_authorization_status` | `{pending,approved,denied,expired}` |
| `auth` | `oauth_client_type` | `{public,confidential}` |
| `auth` | `oauth_registration_type` | `{dynamic,manual}` |
| `auth` | `oauth_response_type` | `{code}` |
| `auth` | `one_time_token_type` | `{confirmation_token,reauthentication_token,recovery_token,email_change_token_new,email_change_token_current,phone_change_token}` |
| `net` | `request_status` | `{PENDING,SUCCESS,ERROR}` |
| `realtime` | `action` | `{INSERT,UPDATE,DELETE,TRUNCATE,ERROR}` |
| `realtime` | `equality_op` | `{eq,neq,lt,lte,gt,gte,in,like,ilike,is,match,imatch,isdistinct}` |
| `storage` | `buckettype` | `{STANDARD,ANALYTICS,VECTOR}` |

---

## 12. Application-to-Database Dependency Mapping

Scanned repository clients (**Admin Web** `admin-web/src/`, **Customer Web** `customer-web/`, **Edge Functions** `supabase/functions/`, **Android Customer/Safety/Family App** `android-app/src/`, **Android Admin App** `android-admin/src/`). *(Note: the untracked `backend/` directory is a standalone MongoDB/Express prototype/mirror and does NOT connect to Supabase PostgreSQL.)*

| Application | File Path | Line | Target Object | Operation |
|---|---|---:|---|---|
| Admin Web | `admin-web/src/app/hooks/usePlatformAdmin.ts` | 24 | `public.is_platform_admin()` | RPC |
| Admin Web | `admin-web/src/modules/auth/pages/auth.tsx` | 158 | `public.claim_owner()` | RPC |
| Admin Web | `admin-web/src/modules/auth/pages/auth.tsx` | 162 | `public.my_branches()` | RPC |
| Admin Web | `admin-web/src/modules/auth/pages/auth.tsx` | 175 | `public.claim_guarantor_access()` | RPC |
| Admin Web | `admin-web/src/modules/auth/pages/auth.tsx` | 176 | `public.guarantor_dashboard()` | RPC |
| Admin Web | `admin-web/src/modules/branches/pages/branches.tsx` | 304 | `public.branch_workspace()` | RPC |
| Admin Web | `admin-web/src/modules/branches/pages/branches.tsx` | 331 | `public.branch_workspace()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-applications.tsx` | 119 | `public.corporate_list_applications()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-applications.tsx` | 167 | `public.corporate_application_verification()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-applications.tsx` | 248 | `public.corporate_submit_verified_company()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-applications.tsx` | 303 | `public.corporate_allocate_licenses()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-applications.tsx` | 304 | `public.corporate_allocate_term()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-applications.tsx` | 333 | `public.corporate_review_company_application()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-applications.tsx` | 392 | `public.corporate_list_workspaces()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-applications.tsx` | 407 | `public.corporate_accept_invitation()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-applications.tsx` | 436 | `public.corporate_workspace_context()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-applications.tsx` | 501 | `public.corporate_company_support()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-applications.tsx` | 502 | `public.corporate_recent_activity()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-applications.tsx` | 519 | `public.corporate_save_support()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-applications.tsx` | 573 | `public.corporate_search_employees()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-applications.tsx` | 587 | `public.corporate_inventory_page()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-applications.tsx` | 611 | `public.corporate_create_asset()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-applications.tsx` | 635 | `public.corporate_asset_policy_status()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-applications.tsx` | 644 | `public.corporate_reserve_asset_enrollment()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-applications.tsx` | 645 | `public.corporate_change_asset_assignment()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-applications.tsx` | 737 | `public.corporate_branches` | SELECT |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-applications.tsx` | 738 | `public.corporate_departments` | SELECT |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-applications.tsx` | 739 | `public.corporate_people()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-applications.tsx` | 797 | `public.corporate_save_profile()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-applications.tsx` | 812 | `public.corporate_set_directory_scope()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-applications.tsx` | 831 | `public.corporate_create_unit()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-applications.tsx` | 882 | `public.corporate_import_employees()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-applications.tsx` | 900 | `public.corporate_offboard_batch()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-applications.tsx` | 924 | `public.corporate_offboard_employee()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-applications.tsx` | 935 | `public.corporate_publish_disclosure()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-applications.tsx` | 971 | `public.corporate_agreement_receipt()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-applications.tsx` | 972 | `public.corporate_registration_documents()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-branding.tsx` | 30 | `public.corporate_company_branding()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-branding.tsx` | 67 | `public.corporate_save_branding()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-management.tsx` | 21 | `public.corporate_management_requests()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-management.tsx` | 36 | `public.corporate_publish_device_policy()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-management.tsx` | 39 | `public.corporate_request_managed_app_intent()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-management.tsx` | 43 | `public.corporate_management_requests()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-mdm.tsx` | 195 | `public.corporate_list_employees()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-mdm.tsx` | 205 | `public.corporate_assignment_history()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-mdm.tsx` | 215 | `public.corporate_list_managed_apps()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-mdm.tsx` | 225 | `public.corporate_company_settings` | SELECT |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-mdm.tsx` | 226 | `public.corporate_device_policies` | SELECT |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-mdm.tsx` | 295 | `public.corporate_upsert_employee()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-mdm.tsx` | 319 | `public.corporate_set_employee_active()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-mdm.tsx` | 339 | `public.corporate_assign_device()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-mdm.tsx` | 362 | `public.corporate_return_device()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-mdm.tsx` | 399 | `public.issue_corporate_remote_wipe()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-mdm.tsx` | 424 | `public.corporate_request_managed_app()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-mdm.tsx` | 794 | `public.corporate_upsert_policy()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-mdm.tsx` | 857 | `public.corporate_upsert_settings()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-mdm.tsx` | 924 | `public.corporate_publish_consent_version()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-onboarding-wizard.tsx` | 70 | `public.shops` | SELECT |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-onboarding-wizard.tsx` | 192 | `public.corporate_upsert_employee()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-onboarding-wizard.tsx` | 226 | `public.complete_new_sale()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-onboarding-wizard.tsx` | 267 | `public.corporate_assign_device()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-platform.tsx` | 28 | `public.corporate_platform_overview()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-platform.tsx` | 29 | `public.corporate_platform_companies()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-platform.tsx` | 49 | `public.corporate_set_company_admin_state()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-platform.tsx` | 67 | `public.corporate_allocate_licenses()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-reports.tsx` | 22 | `public.corporate_allocation_page()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-reports.tsx` | 39 | `public.corporate_update_allocation()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-reports.tsx` | 75 | `public.corporate_compliance_page()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-reports.tsx` | 118 | `public.corporate_saas_asset_history()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-reports.tsx` | 147 | `public.corporate_report_archive()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-reports.tsx` | 164 | `public.corporate_schedule_reports()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-reports.tsx` | 203 | `public.corporate_seat_requests()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-reports.tsx` | 220 | `public.corporate_request_seats()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-reports.tsx` | 241 | `public.corporate_review_seats()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-setup.tsx` | 59 | `public.corporate_onboarding()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-setup.tsx` | 60 | `public.corporate_workspace_notices()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-setup.tsx` | 73 | `public.corporate_list_company_members()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-setup.tsx` | 90 | `public.corporate_save_onboarding()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-setup.tsx` | 106 | `public.corporate_operations_report()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-setup.tsx` | 138 | `public.corporate_invite_member()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-setup.tsx` | 163 | `public.corporate_change_company_member()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-support-cases.tsx` | 21 | `public.corporate_support_cases()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-support-cases.tsx` | 31 | `public.corporate_support_messages()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-support-cases.tsx` | 49 | `public.corporate_reply_support_case()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-support-cases.tsx` | 52 | `public.corporate_open_support_case()` | RPC |
| Admin Web | `admin-web/src/modules/corporate/pages/corporate-support-cases.tsx` | 108 | `public.corporate_case_diagnostics()` | RPC |
| Admin Web | `admin-web/src/modules/devices/pages/device-financing.tsx` | 1375 | `public.corporate_report_recovery_incident()` | RPC |
| Admin Web | `admin-web/src/modules/devices/pages/device-financing.tsx` | 1405 | `public.corporate_recovery_incidents` | SELECT |
| Admin Web | `admin-web/src/modules/devices/pages/device-financing.tsx` | 1417 | `public.corporate_resolve_recovery_incident()` | RPC |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 57 | `public.members` | SELECT |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 97 | `public.schedule()` | RPC |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 103 | `public.cases` | SELECT |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 114 | `public.post_cash()` | RPC |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 136 | `public.integration_targets()` | RPC |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 152 | `public.branch_admin()` | RPC |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 157 | `public.security_incident_index()` | RPC |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 165 | `public.sale_security_incidents()` | RPC |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 173 | `public.return_console()` | RPC |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 178 | `public.push_console()` | RPC |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 183 | `public.operations_summary()` | RPC |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 199 | `public.archive_records()` | RPC |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 205 | `public.manage_borrower_link()` | RPC |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 210 | `public.cash_shift()` | RPC |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 215 | `public.cash_close()` | RPC |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 220 | `public.lookup_device_enrollment()` | RPC |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 230 | `public.unlink_customer()` | RPC |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 240 | `public.invite_customer()` | RPC |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 279 | `public.record_kyc_document()` | RPC |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 302 | `public.financial_documents` | SELECT |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 312 | `public.record_kyc_document()` | RPC |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 325 | `public.kyc_documents` | SELECT |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 334 | `public.review_kyc_document()` | RPC |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 346 | `public.shops` | SELECT |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 366 | `public.shops` | SELECT |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 387 | `public.shops` | SELECT |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 407 | `public.update_shop_compliance()` | RPC |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 418 | `public.update_shop_provisioning()` | RPC |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 427 | `public.update_shop_support()` | RPC |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 436 | `public.register_device_inventory()` | RPC |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 451 | `public.record_device_handover()` | RPC |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 464 | `public.record_device_return()` | RPC |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 472 | `public.post_payment()` | RPC |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 487 | `public.staff_list()` | RPC |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 494 | `public.set_staff()` | RPC |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 507 | `public.guarantor_overview()` | RPC |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 514 | `public.create_guarantor()` | RPC |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 525 | `public.link_agreement_guarantor()` | RPC |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 533 | `public.unlink_agreement_guarantor()` | RPC |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 540 | `public.invite_guarantor()` | RPC |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 548 | `public.unlink_guarantor_account()` | RPC |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 560 | `public.lookup_customer_by_phone()` | RPC |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 569 | `public.check_device_identifiers()` | RPC |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 581 | `public.complete_new_sale()` | RPC |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 620 | `public.update_agreement_enrollment_status()` | RPC |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 634 | `public.void_wrong_sale()` | RPC |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 645 | `public.cancel_agreement()` | RPC |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 657 | `public.archive_agreement()` | RPC |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 837 | `public.data_management_summary()` | RPC |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 844 | `public.set_inventory_integration()` | RPC |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 857 | `public.restoration_console()` | RPC |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 862 | `public.device_commands` | SELECT |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 870 | `public.device_control_overview()` | RPC |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 877 | `public.device_sla_report()` | RPC |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 885 | `public.export_compliance_audit()` | RPC |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 893 | `public.issue_device_enrollment_token()` | RPC |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 901 | `public.queue_automated_reminder()` | RPC |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 909 | `public.record_device_notice()` | RPC |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 923 | `public.issue_device_control_command()` | RPC |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 936 | `public.complete_device_control_command()` | RPC |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 943 | `public.get_shop_manual_control_mode()` | RPC |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 951 | `public.set_shop_manual_control_mode()` | RPC |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 958 | `public.set_qa_fixture_mode()` | RPC |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 973 | `public.list_device_compatibility()` | RPC |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 985 | `public.upsert_device_compatibility()` | RPC |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 1012 | `public.list_registered_devices_overview()` | RPC |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 1025 | `public.issue_qr_session()` | RPC |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 1047 | `public.validate_and_consume_qr_session()` | RPC |
| Admin Web | `admin-web/src/shared/lib/hosted.ts` | 1064 | `public.retail_snapshot()` | RPC |
| Customer Web | `customer-web/portal.tsx` | 136 | `public.read_borrower_link()` | RPC |
| Edge Functions | `supabase/functions/integration-health/handler.ts` | 33 | `public.integration_targets()` | RPC |
| Edge Functions | `supabase/functions/integration-health/handler_test.ts` | 20 | `public.integration_targets()` | RPC |
| Edge Functions | `supabase/functions/push-dispatch/index.ts` | 47 | `public.finish_push()` | RPC |
| Edge Functions | `supabase/functions/razorpay-sandbox/index.ts` | 67 | `public.reconcile_payment_link()` | RPC |
| Edge Functions | `supabase/functions/razorpay-sandbox/index.ts` | 84 | `public.payment_link_console()` | RPC |
| Edge Functions | `supabase/functions/razorpay-sandbox/index.ts` | 100 | `public.attach_payment_link()` | RPC |
| Edge Functions | `supabase/functions/razorpay-sandbox/index.ts` | 117 | `public.attach_payment_link()` | RPC |
| Edge Functions | `supabase/functions/sign-restore-code/index.ts` | 44 | `public.restoration_console()` | RPC |
| Android Customer/Safety/Family App | `android-app/src/androidTest/java/in/emiguard/portal/PortalSmokeRunner.kt` | 34 | `public.redeem_customer_qr_link()` | RPC |
| Android Customer/Safety/Family App | `android-app/src/androidTest/java/in/emiguard/portal/PortalSmokeRunner.kt` | 39 | `public.customer_statement()` | RPC |
| Android Customer/Safety/Family App | `android-app/src/main/java/in/emiguard/portal/DeviceSyncJobService.kt` | 188 | `public.device_report_health_by_token()` | RPC |
| Android Customer/Safety/Family App | `android-app/src/main/java/in/emiguard/portal/EnrollmentState.kt` | 120 | `public.schedule()` | RPC |
| Android Customer/Safety/Family App | `android-app/src/main/java/in/emiguard/portal/familyguard/FamilyGuardRepository.kt` | 58 | `public.fg_redeem_invitation()` | RPC |
| Android Customer/Safety/Family App | `android-app/src/main/java/in/emiguard/portal/familyguard/FamilyGuardRepository.kt` | 79 | `public.fg_device_report_status()` | RPC |
| Android Customer/Safety/Family App | `android-app/src/main/java/in/emiguard/portal/familyguard/FamilyGuardRepository.kt` | 97 | `public.fg_device_report_location()` | RPC |
| Android Customer/Safety/Family App | `android-app/src/main/java/in/emiguard/portal/familyguard/FamilyGuardRepository.kt` | 108 | `public.fg_device_poll_commands()` | RPC |
| Android Customer/Safety/Family App | `android-app/src/main/java/in/emiguard/portal/familyguard/FamilyGuardRepository.kt` | 118 | `public.fg_device_ack_command()` | RPC |
| Android Customer/Safety/Family App | `android-app/src/main/java/in/emiguard/portal/familyguard/FamilyGuardRepository.kt` | 132 | `public.fg_device_request_time()` | RPC |
| Android Customer/Safety/Family App | `android-app/src/main/java/in/emiguard/portal/familyguard/FamilyGuardRepository.kt` | 147 | `public.fg_device_trigger_sos()` | RPC |
| Android Customer/Safety/Family App | `android-app/src/main/java/in/emiguard/portal/PortalRepository.kt` | 92 | `public.redeem_customer_qr_link()` | RPC |
| Android Customer/Safety/Family App | `android-app/src/main/java/in/emiguard/portal/PortalRepository.kt` | 105 | `public.customer_statement()` | RPC |
| Android Customer/Safety/Family App | `android-app/src/main/java/in/emiguard/portal/PortalRepository.kt` | 110 | `public.claim_customer_access()` | RPC |
| Android Customer/Safety/Family App | `android-app/src/main/java/in/emiguard/portal/PortalRepository.kt` | 116 | `public.customer_open_dispute()` | RPC |
| Android Customer/Safety/Family App | `android-app/src/main/java/in/emiguard/portal/PortalRepository.kt` | 136 | `public.device_send_heartbeat()` | RPC |
| Android Customer/Safety/Family App | `android-app/src/main/java/in/emiguard/portal/PortalRepository.kt` | 138 | `public.device_send_heartbeat()` | RPC |
| Android Customer/Safety/Family App | `android-app/src/main/java/in/emiguard/portal/PortalRepository.kt` | 150 | `public.device_poll_commands()` | RPC |
| Android Customer/Safety/Family App | `android-app/src/main/java/in/emiguard/portal/PortalRepository.kt` | 152 | `public.device_poll_commands()` | RPC |
| Android Customer/Safety/Family App | `android-app/src/main/java/in/emiguard/portal/PortalRepository.kt` | 163 | `public.device_void_release_eligible()` | RPC |
| Android Customer/Safety/Family App | `android-app/src/main/java/in/emiguard/portal/PortalRepository.kt` | 181 | `public.device_ack_command()` | RPC |
| Android Customer/Safety/Family App | `android-app/src/main/java/in/emiguard/portal/PortalRepository.kt` | 183 | `public.device_ack_command()` | RPC |
| Android Customer/Safety/Family App | `android-app/src/main/java/in/emiguard/portal/PortalRepository.kt` | 190 | `public.report_restoration()` | RPC |
| Android Customer/Safety/Family App | `android-app/src/main/java/in/emiguard/portal/PortalRepository.kt` | 209 | `public.device_report_location()` | RPC |
| Android Customer/Safety/Family App | `android-app/src/main/java/in/emiguard/portal/PortalRepository.kt` | 218 | `public.device_push()` | RPC |
| Android Customer/Safety/Family App | `android-app/src/main/java/in/emiguard/portal/PortalRepository.kt` | 229 | `public.borrower_status_by_token()` | RPC |
| Android Customer/Safety/Family App | `android-app/src/main/java/in/emiguard/portal/PortalRepository.kt` | 240 | `public.exchange_enrollment_token()` | RPC |
| Android Customer/Safety/Family App | `android-app/src/main/java/in/emiguard/portal/PortalRepository.kt` | 251 | `public.renew_device_credential()` | RPC |
| Android Customer/Safety/Family App | `android-app/src/main/java/in/emiguard/portal/PortalRepository.kt` | 256 | `public.customer_device_policy()` | RPC |
| Android Customer/Safety/Family App | `android-app/src/main/java/in/emiguard/portal/PortalRepository.kt` | 316 | `public.members` | SELECT |
| Android Customer/Safety/Family App | `android-app/src/main/java/in/emiguard/portal/PortalRepository.kt` | 329 | `public.customer_document()` | RPC |
| Android Customer/Safety/Family App | `android-app/src/main/java/in/emiguard/portal/RetailSetup.kt` | 163 | `public.enroll_device()` | RPC |
| Android Customer/Safety/Family App | `android-app/src/main/java/in/emiguard/portal/ui/EmiCustomerApp.kt` | 683 | `public.schedule()` | RPC |
| Android Admin App | `android-admin/src/main/java/in/emiguard/admin/AdminApi.kt` | 77 | `public.members` | SELECT |
| Android Admin App | `android-admin/src/main/java/in/emiguard/admin/AdminApi.kt` | 85 | `public.my_branches()` | RPC |
| Android Admin App | `android-admin/src/main/java/in/emiguard/admin/AdminApi.kt` | 93 | `public.retail_snapshot()` | RPC |
| Android Admin App | `android-admin/src/main/java/in/emiguard/admin/AdminApi.kt` | 95 | `public.branch_workspace()` | RPC |
| Android Admin App | `android-admin/src/main/java/in/emiguard/admin/AdminApi.kt` | 102 | `public.post_cash()` | RPC |
| Android Admin App | `android-admin/src/main/java/in/emiguard/admin/AdminApi.kt` | 104 | `public.branch_workspace()` | RPC |
| Android Admin App | `android-admin/src/main/java/in/emiguard/admin/AdminApi.kt` | 111 | `public.schedule()` | RPC |
| Android Admin App | `android-admin/src/main/java/in/emiguard/admin/AdminApi.kt` | 117 | `public.complete_new_sale()` | RPC |
| Android Admin App | `android-admin/src/main/java/in/emiguard/admin/AdminApi.kt` | 120 | `public.customers` | SELECT |
| Android Admin App | `android-admin/src/main/java/in/emiguard/admin/AdminApi.kt` | 124 | `public.archive_records()` | RPC |
| Android Admin App | `android-admin/src/main/java/in/emiguard/admin/AdminApi.kt` | 131 | `public.admin_device_release()` | RPC |
| Android Admin App | `android-admin/src/main/java/in/emiguard/admin/AdminApi.kt` | 136 | `public.staff_list()` | RPC |
| Android Admin App | `android-admin/src/main/java/in/emiguard/admin/AdminApi.kt` | 142 | `public.device_heartbeats` | SELECT |
| Android Admin App | `android-admin/src/main/java/in/emiguard/admin/AdminApi.kt` | 151 | `public.device_commands` | SELECT |

---

## 13. Complete Business Workflow Mapping (Verified Live Behavior)

1. **Company Registration:** Authenticated user with verified email & `aal2` MFA submits application via `#/apply` -> `corporate_submit_verified_company()` -> `corporate_private.company_applications` + `company_application_details` + `registration_documents` (`corporate-private-media` bucket) + `registration_acceptances`.
2. **Company Approval & Provisioning:** Platform Super Admin (`emilock_private.platform_admins`) reviews in UI -> `corporate_review_company_application()` atomically inserts `public.shops` (`management_mode = 'corporate_mdm'`), `corporate_private.companies`, `corporate_private.memberships` (`company_owner`), `public.members` (`owner` for legacy RLS bridge), and initial `corporate_private.license_allocations`.
3. **Employee / Staff Registration:** Retail staff via `pending_owners` / `set_staff()` -> `public.members` & `emilock_private.branch_staff`; Corporate employees via `corporate_upsert_employee()` / `corporate_save_profile()` -> `public.corporate_employees` + `corporate_branches` / `corporate_departments` / `corporate_teams`.
4. **Customer / Device User Registration:** Retail customer created standalone (`INSERT INTO customers` or `upsert_customer_profile` locally) or inline during `complete_new_sale()`; raw 10-digit `phone` stored in `public.customers` (readable only via masked `phone_tail` or lookup RPCs).
5. **Device Registration & Optional Inventory:** Pre-stock devices inserted via `register_device_inventory()` -> `public.devices`; or unlisted devices created inline during `complete_new_sale(p_device_source='ad_hoc_sale')`. Shop-level toggle `public.shops.inventory_integration_enabled` controls void-stock restoration and UI optionality.
6. **Device Enrollment & Pairing:** Android QR / token provisioning runs `issue_device_enrollment_token()` (creates 7-day hashed pairing credential in `emilock_private.device_enrollment_tokens`) -> Android `DeviceSyncJobService` exchanges it via `exchange_enrollment_token()` for a 90-day credential -> heartbeats (`device_send_heartbeat`), health (`device_report_health_by_token`), command poll/ack (`device_poll_commands`, `device_ack_command`).
7. **Guarantor Registration (Live vs Local Split):** Live DB uses separate `public.guarantors` + `public.agreement_guarantors` (0 live rows) via `create_guarantor()` and `link_agreement_guarantor()`. **Note:** Local unapplied migration `20261224010500` adds `public.sale_guarantors` linking `public.customers` directly.
8. **Cash Sales vs. EMI Sales & Financing:** On **live DB**, EVERY sale in `public.agreements` requires financing terms (`months >= 1`, `schedule()`, `installments`, KFS `financial_documents`); **standalone Cash sales without `agreements` do not exist on live DB yet** (addressed only in unapplied local migration `20261224010500`).
9. **Payments, Reversals & Refunds:** Staff post payments via `post_cash()` / `post_payment()` or Razorpay webhook (`reconcile_payment_link()`) -> append-only `public.entries` + `zz_issue_receipt` -> `public.financial_documents`. Reversals require `owner` + `aal2` + negative reversal row with `undo` FK. Full device return/refunds run via `return_console()` -> `emilock_private.return_cases`.
10. **Device Licensing & Quotas:** Corporate seat allocations tracked in `corporate_private.license_allocations` + `license_changes`; enrollments reserve 1 seat via `corporate_private.enrollment_reservations` via `corporate_reserve_asset_enrollment()` before binding `corporate_private.device_identities`.
11. **Audit History:** Dual retail audit logs (`public.audit_events` via generic trigger + immutable `public.compliance_audit_logs` with sequence) plus corporate activity feed (`corporate_private.workspace_activity`) and Family Guard audit (`public.fg_audit_logs`).

---

## 14. Database Dependency and Complexity Analysis (Observational Only)

### 14.1 Duplicate & Overlapping Business Entities Observed
1. **Dual Device Command Queues:** `public.device_control_commands` (89 est. rows) and `public.device_commands` (89 est. rows) mirror each other via trigger `zz_mirror_control_command`.
2. **Duplicate Person Registries:** `public.guarantors` duplicates customer attributes alongside `public.customers` (currently 0 rows live).
3. **Hybrid Corporate vs. Legacy Shop Bridge:** Safety Guard has `corporate_private.companies` (authoritative) + `corporate_private.memberships` + `public.corporate_assets` alongside `public.shops` + `public.members` + `public.agreements` + `public.corporate_employees`.
4. **Parallel Audit Tables:** `public.audit_events` (269 rows), `public.compliance_audit_logs` (191 rows), `corporate_private.workspace_activity` (2 rows), `corporate_private.application_events` (3 rows), and `public.fg_audit_logs` (0 rows).
5. **Duplicate Cash / Receipt Ledgers:** `public.entries` vs. `emilock_private.till_events` (intentionally separated for bank/loan balance vs. drawer cash reconciliation).

### 14.2 Schema Status Report (Live Database `zemqoiraiiuchmfukirf` vs. Repository `supabase/migrations/`)
- **Live Applied Migrations:** **95** entries in `supabase_migrations.schema_migrations` (`20261220160209_core` through `20261225...` including `salesteam_canonical_retail`, `salesteam_canonical_retail_functions`, `salesteam_canonical_retail_rpcs`, and `ecosystem_simplification_and_reliability`).
- **Local Repo Migration Files:** **93** sequential migration files in `supabase/migrations/` (`20261224000100`..`20261224010600`).
- **Live Clean-Slate Baseline (Verified Post-Reset):** All test shops, customers, devices, agreements, sales, corporate tenants, corporate applications, and non-super-admin test accounts were cleanly wiped inside an atomic transaction while preserving seed catalogs (`corporate_private.role_permissions` = 48, `corporate_private.registration_documents` = 7), storage buckets (`kyc-private`, `corporate-media`, `corporate-private-media` = 3, 0 objects), and the single authorized Platform Super Admin (`msms5476@gmail.com` with verified TOTP MFA in `auth.users` and `emilock_private.platform_admins`).
- **Migration Timestamp Note (Migrations 44–95):** Live `supabase_migrations.schema_migrations` recorded Supabase MCP application timestamps whereas local Git filenames carry deterministic sequential versions (`20261224001400`–`20261224010600`). Do not run blind `supabase db push` without timestamp reconciliation first.

---

## 15. Documentation Completeness Verification

| Object Type | Discovered (Live DB) | Documented in This File | Missing | Coverage | Notes |
|---|---:|---:|---:|---|---|
| Non-System Schemas | 14 | 14 | 0 | 100.0% | 4 application + 10 Supabase/extension infrastructure schemas |
| Application Tables | 105 | 105 | 0 | 100.0% | `public` (53), `emilock_private` (22), `corporate_private` (28), `fg_private` (2) |
| Infrastructure Tables | 53 | 53 | 0 | 100.0% | Summarized in Section 3.5 |
| Columns (App Tables) | 933 | 933 | 0 | 100.0% | Every column of all 105 application tables included |
| Foreign Keys | 166 | 166 | 0 | 100.0% | Full cardinality, ON DELETE/ON UPDATE documented |
| Cross-Schema Connections | 61 FKs + 7 functional/infra links | 61 FKs + 7 links | 0 | 100.0% | Cross-schema FKs, RPC boundaries, storage RLS, pg_cron |
| App Functions & RPCs | 335 | 335 | 0 | 100.0% | Full list with overloaded signatures & table access analysis |
| Edge Functions | 4 | 4 | 0 | 100.0% | Inspected directly from `supabase/functions/` |
| Non-Internal Triggers | 76 | 76 | 0 | 100.0% | `public`, `emilock_private`, `corporate_private`, `storage` |
| Scheduled Cron Jobs | 2 | 2 | 0 | 100.0% | Verified from `cron.job` |
| Views | 3 DB-wide (0 app) | 3 | 0 | 100.0% | `extensions` (2) & `vault` (1); 0 application views |
| Indexes (App Schemas) | 306 | 306 | 0 | 100.0% | 105 PK + 201 secondary/unique/partial indexes |
| Constraints (App Schemas) | 573 | 573 | 0 | 100.0% | PK (105), FK (166), Unique (61), Check (241) |
| RLS Policies (`public` + `storage`) | 71 | 71 | 0 | 100.0% | Plus all 52 deny-by-default private tables documented |
| Storage Buckets | 3 | 3 | 0 | 100.0% | `kyc-private`, `corporate-media`, `corporate-private-media` |
| Enum Types | 13 DB-wide (0 app) | 13 | 0 | 100.0% | All 13 infra enums listed; 0 app enums |

---

## 16. Ecosystem Simplification, P0 Corporate Reliability and Reconciliation Plan (`010500`–`010600`)

> [!NOTE]
> Sections **1–15** document the historical schema structure before `010500`–`010600` were applied. **Section 16** documents the additive migrations `20261224010500_salesteam_canonical_retail.sql` and `20261224010600_ecosystem_simplification_and_reliability.sql` (now **applied live** to `zemqoiraiiuchmfukirf`, bringing total applied migrations to **95**), Android reliability fixes (`android-app`), and Admin Web consolidations + standalone `#/super-admin` portal (`admin-web`).

### 16.1 P0 Corporate Android Reliability Root-Cause Findings & Fixes

1. **Commands delayed until the Android app was manually opened:**
   - **Root Cause:** `SyncWakeService` (`FirebaseMessagingService`) only called `DeviceSyncJobService.wake()`, scheduling standard `JobScheduler` jobs without `setExpedited(true)`. Under Android Doze / App Standby / OEM battery managers, `JobScheduler` batches background work indefinitely until foreground launch. In addition, `CustomerActivity` Lock Task used `LOCK_TASK_FEATURE_NONE` paired with a single-package whitelist (`arrayOf(packageName)`), preventing emergency dialer launches cleanly during active Lock Task, and background `startActivity` lacked explicit recovery state persistence across reboots.
   - **Fix Applied:**
     - `SyncWakeService.onMessageReceived` now executes `DeviceSyncJobService.runSyncPass(this, delivery)` immediately inside FCM's high-priority wake worker thread (`9_000L` ms timeout under a shared `Mutex`), falling back to `DeviceSyncJobService.wake(..., delivery)` with `setExpedited(true)` on Android 12+ (`API 31+`) when needed.
     - `DeviceSyncJobService` enables `FirebaseMessaging.getInstance().isAutoInitEnabled = true` programmatically when `BuildConfig.PUSH_CONFIGURED == true`.
     - `CustomerActivity.onResume` and `BootCompletedReceiver` synchronize `recovery_active` and Lock Task using `DeviceControlManager.essentialPackages(this)` so **Emergency Call (`112 / 100 / 108`)** stays permitted and launchable while full/lost-device Lock Task is enforced.

2. **False `ACKED` status for `RING_PHONE` & `LOCATE_DEVICE`:**
   - **Root Cause:**
     - `DeviceRingManager.start()` previously returned `Unit` even when blocked by disabled notifications, 1-minute cooldown, or asynchronous `MediaPlayer.prepareAsync()` errors, yet `DeviceSyncJobService` immediately sent `ACKED`.
     - `LOCATE_DEVICE` previously popped a notification and immediately sent `ACKED ("Customer consent notification shown")` without checking location permission/providers or recording any coordinates. Furthermore, `emilock_private.guard_assistance_request` rejected ring/locate if `device_heartbeats` was >30 min old.
   - **Fix Applied:**
     - `DeviceRingManager.start(context, onVerified)` returns explicit `RingStartOutcome` (`STARTED`, `ALREADY_RINGING`, `COOLDOWN_ACTIVE`, `BLOCKED_NOTIFICATIONS`, `PREPARE_FAILED`) and invokes `onVerified(true, ...)` only after `MediaPlayer.isPlaying` is confirmed.
     - `DeviceSyncJobService` checks location permission & GPS/Network provider state: when missing/disabled it reports `UNSUPPORTED` or `FAILED` instead of `ACKED`. When permitted on `corporate_mdm` builds, it stores `pending_locate_cmd_id`, transitions the command to `EXECUTING`, notifies & launches foreground recovery (`CustomerActivity.fulfillPendingCorporateLocateIfPermitted()`), and transitions to `VERIFIED` only after `PortalRepository.reportLocation()` succeeds (respecting Android's foreground location security boundary with zero `ACCESS_BACKGROUND_LOCATION`).
     - `emilock_private.guard_assistance_request` (`010600`) allows `corporate_mdm` ring/locate queueing even when offline (enforcing explicit 15-minute command expiration rather than crashing at insert time).

### 16.2 Authoritative Command Lifecycle State Machine (`010600`)

`public.device_commands` gains additive columns `lifecycle_state`, `expires_at`, `executing_at`, `executed_at`, `verified_at`, `verification_detail`, `capability_required`, and `requested_by`, synchronized via trigger `device_commands_lifecycle_sync`:

```
REQUESTED ─▶ AUTHORIZED ─▶ QUEUED ─▶ DELIVERED ─▶ EXECUTING ─▶ EXECUTED ─▶ VERIFIED
                              │          │           │
                              ├──(expires_at <= now)─┴──▶ EXPIRED
                              ├──(OS/perm missing)──────▶ UNSUPPORTED
                              ├──(OS check failed)──────▶ FAILED
                              ├──(stale/superseded)─────▶ CANCELLED
                              └──(offline threshold)────▶ DEVICE_OFFLINE
```

- **Device State Endpoint:** `public.device_report_command_state(p_agreement, p_command_id, p_lifecycle_state, p_detail, p_enrollment_token)` (backward-compatible with `device_ack_command`).
- **Admin Web Separation (`sale-utils.ts`, `command-history.tsx`, `CorporateAssetDetailsPanel.tsx`):** Displays exact `COMMAND_STATUS_LABELS` so *Queued/Delivered* is never presented as OS-verified execution.

### 16.3 Capability Readiness, Device Availability & Product Boundaries

| Object / Component | Purpose | Access & Security Boundary |
|---|---|---|
| `public.device_capabilities` | Stores verified OS capabilities per `(shop, loan)` (`device_owner_active`, `lock_task_permitted`, `wipe_supported`, `ring_notifications_enabled`, `ring_alarm_channel_ready`, `location_permission_granted`, `location_gps_enabled`, `location_network_enabled`, `fcm_token_registered`, `background_sync_ready`, `battery_optimization_exempt`, `amapi_linked`) | `SELECT` restricted to shop `owner`/`cashier`; updated via device-token RPC `public.device_report_capabilities_by_token` |
| `public.corporate_asset_details` | Unified single-call asset profile (header, availability `online`/`stale`/`offline`, telemetry, capabilities checklist, latest location freshness/audit, recovery incidents, assignment history, command lifecycle, audit log) | `SECURITY DEFINER`, verifies `public.members` shop membership |
| `corporate_private.product_entitlements` | Per-company flags (`salesteam_enabled`, `safety_guard_enabled`, `family_guard_deferred = true`) | Private table; mutated only by Platform Super Admin + `aal2` MFA via `public.corporate_set_product_access` |
| **Family Guard Deferral** | All `fg_private.*` (2) and `public.fg_*` (10) tables/functions/triggers remain preserved and untouched; UI/release workflows defer Family Guard from active scope | Non-destructive preservation (`family_guard_deferred = true`) |
| **Google AMAPI / Managed Google Play** | Silent enterprise app installs and Play-managed EMM lost-mode require external EMM Service Account / Enterprise binding (`amapi_linked = false` on standalone DPC APK builds) | Honestly labeled `Provider Auth Required` in Admin Web UI |

### 16.4 Naming Standardization & Modular UI Consolidation

- **Device User Standardization:** User-facing Admin Web labels for customers/recipients across sidebar navigation (`constants.ts`), mobile nav (`MobileBottomNav.tsx`), tables (`RecordTables.tsx`, `SalesCollectionsPage.tsx`, `WorkersPage.tsx`), dashboard metrics (`portfolio-pulse.tsx`), agreement view (`AgreementHero.tsx`, `AgreementCustomerTab.tsx`), and wizard (`new-sale-wizard.tsx`) now use **Device User / Device Users** while retaining internal `customers` schema compatibility.
- **Unified Corporate Asset Details:** Implemented in `admin-web/src/modules/corporate/components/CorporateAssetDetailsPanel.tsx` and mounted inside `corporate-mdm.tsx`.
- **Dedicated Single-Email Super Admin Portal (`#/super-admin`):** Restricted strictly to `msms5476@gmail.com` (`SUPER_ADMIN_EMAIL`) + `emilock_private.platform_admins` + `aal2` MFA across `auth.tsx`, `usePlatformAdmin.ts`, and `PlatformSuperAdminPage.tsx`, booting cleanly into **Overview & Companies**, **Registration Requests**, **Key & Seat Requests**, and **Platform Support** even on a clean database with `0` companies or shops.
- **Theft Mode Emergency & Privacy Fix:** `TheftModeScreen.kt` updated so `Emergency Call (112 / 100 / 108)`, `Asset ID:`, `Safety Guard`, and lost-device instructions render consistently without exposing employee PII or payment demands.

### 16.5 Safe Migration History Note (`010500`–`010600` Applied Live)

Live Supabase (`zemqoiraiiuchmfukirf`) now holds **95** applied entries in `supabase_migrations.schema_migrations` (`113` application tables = `105` baseline + `6` in `010500` + `2` in `010600`; `358` application functions), alongside the clean-slate test-data reset keeping only `msms5476@gmail.com`. Because MCP-applied entries use wall-clock timestamps (`20261224`–`20261225...`) while Git filenames use sequential versions (`20261224001400`–`20261224010600`), keep reconciling timestamps in metadata if using `supabase db push` in future CI/staging pipelines.

### 16.6 Physical-Device OEM QA Matrix (15 Conditions × 9 OEMs — Pending Hardware Execution)

> [!WARNING]
> **Physical Hardware Testing Required:** Local automated verification covers TypeScript, PGlite SQL/RLS/command-lifecycle tests, secret scanning, and Gradle APK compilation/lint/unit tests. **No physical Android phones or OEM ROMs were executed in this environment** — every cell below must be verified on real target hardware before production rollout.

| Condition \ OEM | Pixel (AOSP) | Samsung OneUI | Xiaomi MIUI / HyperOS | Realme UI | Oppo ColorOS | Vivo Funtouch | OnePlus OxygenOS | Motorola MyUX | Nokia / Android One |
|---|---|---|---|---|---|---|---|---|---|
| 1. QR Device Owner provisioning (factory reset) | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW |
| 2. Token exchange (`pairing_qr -> enrolled_device`) | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW |
| 3. FCM high-priority wake with app force-closed | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW |
| 4. Doze / Idle Screen-Off Push Execution (< 30s) | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW |
| 5. Reboot Persistence (`BOOT_COMPLETED`) | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW |
| 6. Partial Lock (user app suspension verified) | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW |
| 7. Full Kiosk Lock (`startLockTask` active) | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW |
| 8. Lost / Theft Mode (`TheftModeScreen`) + No PII | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW |
| 9. Emergency Dialer (`112 / 100 / 108`) while locked | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW |
| 10. Ring Phone (alarm playback verified + Stop) | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW |
| 11. Supported On-Demand Location (`corporate_mdm`) | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW |
| 12. Remote Unlock & Lock Task exit (< 1m) | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW |
| 13. Offline Recovery Code (`Ed25519` / HMAC) | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW |
| 14. Permanent Release (`clearDeviceOwnerApp`) | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW |
| 15. Remote Factory Wipe (`wipeData(0)` on test phone) | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW | Pending HW |

## 17. Safety Guard functional integration and controlled QA

Sections 1–16 preserve the previous catalog and implementation record. Use this section for the integration branch, current verification evidence and QA instructions. The clean integration baseline was `main` at `90298d9`. The earlier automated-release branch was already an ancestor of that commit. The integration branch adds `20261224010700_safety_guard_foreground_recovery.sql` to the 93 local migrations present at baseline.

### 17.1 Database reconciliation and product boundaries

- A read-only query confirmed 95 applied migration versions, 113 application tables, 358 application functions, 78 RLS policies across the application schemas and Storage, and 84 non-internal triggers in those schemas. The table counts are 60 in `public`, 22 in `emilock_private`, 29 in `corporate_private` and 2 in `fg_private`. PostgREST returned 60 exposed relations and 221 RPC paths. It confirmed `corporate_asset_details`, `device_report_command_state` and the lifecycle and capability columns.
- The branch has 94 migration files. The new migration adds two functions under `emilock_private`, one device RPC under `public`, the location-evidence trigger and a corporate command expiry job where `pg_cron` is configured. It replaces the command poll, state reporting, location guard and asset details functions. It uses the existing command, control, location and audit tables. The new RPC was absent from the hosted API at inspection.
- Reconcile the hosted migration versions and definitions against the deterministic files before applying this migration to staging. Compare `supabase_migrations.schema_migrations` and `pg_get_functiondef`, RLS policies, triggers and cron jobs through authorized SQL access. Match definitions and dependencies before recording any metadata repairs. A clean embedded replay exercises the repository migrations independently of hosted version alignment.
- Supabase CLI identified the accessible hosted project as production. The separately configured Safety Guard staging project denied catalog access with HTTP 403. Production listed active `emiguard-push-drain` and report jobs. The dispatch endpoint and secret were present in Vault, with zero registered push tokens and zero queued push jobs in the preceding 24 hours. This observation covers configuration presence and job state. A staging handset is required to establish delivery.
- `corporate_private.companies` and `corporate_private.memberships` govern the standalone SaaS workspace. Legacy shop-backed provisioning and recovery continue to use `public.shops`, `public.members`, `public.agreements`, `public.devices` and the shop-backed assignment tables. The migration preserves both paths. The bridge from SaaS asset reservations and permissions to the legacy recovery details page still needs end-to-end acceptance. Corporate recovery coordinates in the asset details RPC follow the owner/cashier read boundary. The command request RPC retains owner and AAL2 checks. Device uploads require an active enrollment credential for the exact shop, agreement and device.
- SalesTeam uses the canonical retail operations introduced in `010500` alongside legacy compatibility objects. Device Users, guarantor relationships, sales, payment and reversal records, optional inventory and company asset assignments remain distinct. The tracked MongoDB/Express project in `backend/` is a separate prototype. The managed portal uses Supabase PostgreSQL and its Edge Functions.

### 17.2 Enrollment, synchronization and command states

1. A corporate asset registration establishes the company and device record. QR generation pins an approved, HTTPS-downloadable APK by its URL-safe, unpadded SHA-256 package checksum. The admin component and APK application ID must agree. Treat the QR and its enrollment credential as sensitive.
2. Android setup provisions the Device Owner on a supported company-owned handset. The single-use QR credential is exchanged for an enrolled-device credential. The handset checks owner status locally, reports authenticated communication and reports capabilities. A token, package install or check-in alone leaves recovery verification pending.
3. Firebase time-sensitive wakes schedule an expedited network job on Android 12 and later, using the priority delivered by Firebase. An ordinary network job takes over if expedited scheduling is unavailable. The receiver schedules the work within the FCM callback. The periodic job and post-unlock boot handling provide additional check-ins. Network loss, force-stop, idle limits, token failure, OEM restrictions and first unlock after reboot can delay communication. Job scheduling and FCM acceptance provide delivery diagnostics. Authenticated device polling and OS evidence determine command state.
4. Owner authorization queues the command. Device polling records `DELIVERED`. An authenticated `EXECUTING` transition requires a live, unsuperseded command before Android acts. `EXECUTED` records an accepted action with unconfirmed results. `VERIFIED` records the available device evidence. Terminal and alternative states include `EXPIRED`, `FAILED`, `CANCELLED`, `UNSUPPORTED`, `DEVICE_OFFLINE` and `USER_INTERACTION_REQUIRED`. The portal projects expiry even if there is no device poll. The hosted job can persist expired corporate commands in bounded batches.
5. Corporate location opens a visible notification and waits for explicit local approval. The handset checks the pending command before requesting a fix with foreground permission. The batch RPC validates the exact request and stores the capture timestamp, accuracy, provider and requester together with the acknowledgment in one transaction. Cancelled and expired requests reject new fixes. Duplicate submissions keep one location receipt. Earlier coordinates are labeled as last known. Existing explicit manual sharing retains its consent requirement.
6. Ring uses the existing visible notification, local Stop control, cooldown and automatic timeout. The Android receipt distinguishes confirmed media-player playback from blocked or failed attempts. Audibility and survival across idle or screen-lock conditions require hardware evidence. A permitted Lock Task package is capability evidence. The worker records `EXECUTED` when it cannot confirm active Lock Task.

Official platform references are available in [FCM Android message priority](https://firebase.google.com/docs/cloud-messaging/android-message-priority), [Android JobScheduler](https://developer.android.com/reference/android/app/job/JobScheduler), [Android foreground service restrictions](https://developer.android.com/develop/background-work/services/fgs/restrictions-bg-start) and [DevicePolicyManager provisioning constants](https://developer.android.com/reference/android/app/admin/DevicePolicyManager).

### 17.3 Functionality and verification inventory

All physical checks in this table are `BLOCKED_PHYSICAL_QA`. Feature status applies to the stated scope. Local SQL or Kotlin results never qualify as physical device evidence.

| Feature | Status | Portal, backend and database path | Android and authorization | Evidence, deployment and remaining work |
|---|---|---|---|---|
| QR and enrolled credential exchange | VERIFIED_AUTOMATED | Existing QR generator, APK metadata, QR session and token exchange RPCs | Setup Wizard / DPC receiver on supported fully managed devices; authorized company procurement and enrollment | Encoding, enrollment and revocation fixture tests. Approved artifact, setup and signing continuity need staging hardware. |
| First-use readiness | PARTIALLY_IMPLEMENTED | Registration, asset details and capability snapshot | Corporate screen shows registration, owner state, communication, permissions and push configuration | Formal disclosure linkage, company logo, background test receipts and end-to-end readiness gating need staging acceptance. |
| FCM, periodic and reboot communication | IMPLEMENTED_UNVERIFIED | Push jobs/tokens, Edge worker, heartbeat and capability RPCs | App client settings, `SyncWakeService`, `DeviceSyncJobService`, `BootCompletedReceiver`; active enrolled credential | Local build and wake payload tests. Server sender, real delivery, locked boot and OEM timing need evidence. |
| Device status and command history | VERIFIED_AUTOMATED | Shop-scoped asset details, canonical command receipts and stage timestamps | Authenticated device polling and reports | PGlite coverage for cross-shop access, lifecycle and expiry. Branch-only UI changes awaiting staged browser and device acceptance. |
| Ring, Stop Ring and local timeout | IMPLEMENTED_UNVERIFIED | AAL2 owner command, `device_control_commands` and device receipts | `DeviceRingManager` notification, media player and local Stop; Android notification control remains in force | SQL authorization and Kotlin timing rules covered. Physical audibility, duplicates, locked screen and disabled notifications pending. |
| Recovery location | VERIFIED_AUTOMATED | AAL2 owner request, scoped asset panel and atomic `device_submit_recovery_location` | Corporate Device Owner, unlocked foreground approval and location permission | SQL tests cover waiting, evidence, exact command, idempotent receipt, expiry and cross-shop read denial. Real GPS and tenant operator workflow pending. |
| Unattended background location | NOT_IMPLEMENTED | No corporate background collection path in this release candidate | Existing foreground permission flow requires local approval | No physical test required for this feature. Validate that a request does not read location before approval. |
| Immediate commands to powered-off or disconnected devices | UNSUPPORTED_BY_ANDROID | Portal keeps a deadline and expires pending commands | A device with no connection cannot receive a network command | Confirm expiry and reconnection behavior on staging hardware. |
| Screen lock, partial/full restriction and lost mode | IMPLEMENTED_UNVERIFIED | Existing owner recovery and incident controls and policy state | `DeviceControlManager`, `DevicePolicyEngine`, `TheftModeScreen`; qualifying company enrollment and approved flags | Policy unit tests and SQL fixtures. Real restrictions are disabled in Corporate QA. Validate Android support, emergency access and actual Lock Task separately on approved hardware. |
| Restore and authorized management release | IMPLEMENTED_UNVERIFIED | Existing AAL2 commands and release receipts | `SecureDpcStore`, `DevicePolicyEngine`, `DeviceControlManager`; verified owner removal before release acknowledgment | Local release and credential revocation coverage. Hardware restore and ownership release pending. |
| Remote factory wipe | BLOCKED_EXTERNAL | Existing restricted owner workflow and confirmation | Corporate Device Owner and enabled restrictions | Disabled in Corporate QA. Separate authorization and isolated spare handset required. |
| Managed Google Play and provider lost mode | BLOCKED_EXTERNAL | Provider-related state and capabilities | Standalone DPC; external EMM binding needed for those provider features | No provider connection established by this integration. |
| Company setup, activation, branding, staff, quotas, assignments, suspension | PARTIALLY_IMPLEMENTED | SaaS pages, private company/membership/quota tables and permission-gated RPCs | Provisioning requires company/asset association | SQL tests cover selected platform admin, tenant and quota boundaries. Full staged signup, MFA, invitations, suspension and cross-product entitlement checks remain. |
| SalesTeam registration, cash/EMI, installments, payments, receipts, guarantors, reversals, refunds, returns and inventory | VERIFIED_AUTOMATED | SalesTeam portal, canonical retail RPCs and compatibility structures | SalesTeam authorization and ledger/RLS checks; corporate restrictions are separate | Embedded tests cover selected lifecycle, arithmetic, finance and role boundaries. The full hosted/browser workflow is tracked separately below. |

### 17.4 Evidence and acceptance metrics

Record one row per authorized test run with artifact SHA-256, commit, device model, Android API, OEM build, provisioning method, network and screen state, command ID, requester role, request/delivery/execution/verification timestamps and result. Capture command IDs and display-safe errors. Remove credentials, employee identifiers and coordinates from shared logs.

Measure enrollment completions / attempts, device-confirmed push wakes / attempted wakes, command delivery and verification latency, last-communication age, audible ring successes / eligible requests, authorized fix successes / eligible requests, recovery successes / attempts and total failed or expired commands / issued commands. Compute median and p95 per OEM and condition from observed timestamps. Keep offline and denied-permission cases visible as separate cohorts. There are no hardware measurements for this branch yet.

### 17.5 Physical QA checklist

**Status: BLOCKED_PHYSICAL_QA.** Execute on dedicated, authorized company-owned test hardware. Include Google Pixel, Samsung One UI, Xiaomi MIUI and HyperOS, Realme UI, Oppo ColorOS, Vivo Funtouch OS, OnePlus OxygenOS, Motorola, Infinix and Tecno. Record exact OS versions and keep each result scoped to the device tested.

1. Confirm the spare device can be reset with owner approval. Prepare the emergency dialer, local restore path and an independent way to reach IT before any restrictive test. Use only an approved signed staging artifact and its matching provisioning checksum. Verify new and expired QR behavior, tenant and asset assignment, APK install, Device Owner state, disclosures and the first authenticated check-in.
2. Send a status refresh and a ring while the UI is visible, after dismissing the UI, with the screen off and locked, and after natural idle. Repeat on Wi-Fi and mobile data. Check offline expiry and network recovery. Reboot, unlock once, and test again without launching the UI. Record force-stop separately and test how the portal represents the missing response.
3. Verify audible alarm playback, the notification, local and remote Stop, timeout, cooldown and duplicate behavior. Repeat with notifications disabled, with an expired command, and with the device offline. Record actual sound independently of the portal receipt.
4. Request a recovery fix as an AAL2 owner. Confirm the screen shows waiting and actual expiry. Approve an unlocked foreground share. Verify capture time, accuracy, requester and command ID. Repeat after denying permission, disabling services, withholding approval, disconnecting and expiring a request. Check that historical data is labeled as last known.
5. On separately approved builds, exercise supported standard screen lock, partial/full app restriction and lost mode. Confirm the actual OS state and verify emergency and IT support paths without placing a real emergency call. Exercise local and remote restoration and then permanent management release. Confirm new management requests are refused after release. Use a separate sacrificial device for any authorized wipe test.
6. Repeat cross-tenant tests using two staging companies. Verify device, device-user, employee, sale, payment, location, command and document isolation, then verify company suspension and device quota handling. Run representative SalesTeam cash, EMI, guarantor, reversal, refund, return and reconciliation flows on staging fixtures.

### 17.6 Corporate QA release configuration

- `corporateQaRelease` is a signed build type using the existing `corporate_mdm` configuration profile. Application ID `in.emiguard.portal`, candidate `0.24.0-corporate-qa`, version code `25`. Keep `EMIGUARD_ENABLE_REAL_RESTRICTIONS=false` for this QA package. Verify device-owner QR support by Android version and OEM during physical testing. Use the APK for QR provisioning and retain the AAB as a build artifact.
- Configure the GitHub `safety-guard-staging` environment with variables `EMIGUARD_STAGING_BACKEND_URL`, `EMIGUARD_STAGING_PUBLISHABLE_KEY`, `EMIGUARD_PRODUCTION_ORIGIN`, `EMIGUARD_STAGING_FIREBASE_APP_ID`, `EMIGUARD_STAGING_FIREBASE_API_KEY`, `EMIGUARD_STAGING_FIREBASE_PROJECT_ID`, `EMIGUARD_STAGING_FIREBASE_SENDER_ID`, `EMIGUARD_PRODUCTION_FIREBASE_PROJECT_ID` and `EMIGUARD_APK_SIGNER_SHA256`. Use the established authorized signing key, supplied as base64 file bytes in `EMIGUARD_KEYSTORE` with `EMIGUARD_STORE_PASSWORD`, `EMIGUARD_KEY_ALIAS` and `EMIGUARD_KEY_PASSWORD` as environment secrets. Compare the signer digest with an independently approved release record.
- Register `in.emiguard.portal` in the staging Firebase project. The Android app ID, sender ID, project ID and Firebase client API key are client configuration, typically supplied by the matching local `android-app/google-services.json` or the four Android environment settings. Keep Firebase service-account credentials, Supabase service-role credentials and signing keys server-side. Place `FIREBASE_SERVICE_ACCOUNT` and `PUSH_DISPATCH_SHA256` in the staging Supabase Edge Function environment. Use the matching Vault endpoint and dispatch secret, then verify the existing `emiguard-push-drain` job and the token/error lifecycle. The server credential must authorize FCM for the same project as the APK.
- The QA workflow produces the Android package, verified hashes and a matching portal build artifact. Publish a GitHub QA prerelease only after the validation gates and confirm the anonymous APK download works for Android Setup Wizard. Deploy the portal to an authorized staging host. Set QR APK metadata only for the staging company and compare the downloaded bytes against the provisioning checksum. Keep production Pages and its APK URL untouched during QA.
- The existing GitHub release `mdm-20261225-103` targets baseline `90298d9`. Its APK was accessible and verified as `in.emiguard.portal`, `0.20.0` (20), debuggable and signed by an Android Debug certificate. The download SHA-256 matched the GitHub asset digest `446db7ed8736126268e59b83f909c619a461a37bcd287f0dcd867236dff909d1`. The associated workflow failed in the combined release publication and Supabase metadata step. Keep that historical artifact out of the QA QR configuration. The updated workflows require signed builds and emit a raw provisioning checksum file.

### 17.7 Local evidence and release blockers

| Check | Result |
|---|---|
| Root Node suite and embedded PostgreSQL replay | 143 passed, 0 failed, 0 skipped. Includes command expiry, exact-request location receipts, scoped location reads and SalesTeam regressions. |
| Android Kotlin, Debug APK and lint | `testDebugUnitTest assembleDebug lintDebug` passed for the corporate profile with real restrictions disabled. 54 Kotlin tests passed, 0 failed, 0 skipped. |
| Supabase Edge integration health | One Deno test passed for the authorized provider probe and secret-safe output. |
| Portal validation | TypeScript, token validation, secret scanning, formatting, root dependency audit and the Vite demo build passed locally. |
| Playwright browser suites | Both suites passed locally. The demo covers the SalesTeam agreement dialog at 360px, payment reversal and disputes. The hosted-auth fixture uses simulated authentication and HTTP with real PostgreSQL migration replay, owner and clerk flows and revocation. |
| Standalone backend prototype | TypeScript build, device command model validation and dependency audit passed after upgrading to Mongoose 9.13.6 and locking dependencies. A live MongoDB instance was unavailable for runtime tests. |
| Signed APK/AAB | `assembleCorporateQaRelease bundleCorporateQaRelease` stopped at the authorized signing-key check. Version `0.24.0-corporate-qa` (25) is the configured candidate. |
| Staging deployment and QR | HTTP 403 on the staging catalog. The first GitHub QA run stopped with a missing staging backend URL or publishable key. Stage Firebase worker delivery and staging hosting remain unverified. The new migration is branch-only and production QR metadata retains its prior configuration. |
| Physical tests and performance | No ADB devices attached. All hardware rows are `BLOCKED_PHYSICAL_QA`. |

The internal debug artifact is `dist-android/SafetyGuard-Corporate-Local-Debug.apk`, `in.emiguard.portal` version `0.20.0` (20), signed by the local Android Debug certificate, with `PUSH_CONFIGURED=true` and real restrictions disabled. It uses the local production-project configuration for compilation and package verification. Keep it out of staged provisioning. Its SHA-256 is `303b0b329d20979ea6569e0d0e79f4ffcae8fc729a9fee970ec4ab9c9327727f`. Its provisioning-format checksum is `MDsLMp0gl56mVp4NDnn0_8ro_HKan-6XDsSrnJMncn8`.

---

## 18. Unified Authentication, User Roles, Organization Access and Routing (`010800`)

> [!IMPORTANT]
> Migration `supabase/migrations/20261224010800_unified_auth_and_access_context.sql` and the Platform Owner assignment (`platform_owner`) remain **UNAPPLIED to live production `zemqoiraiiuchmfukirf`** (`BLOCKED_AWAITING_EXPLICIT_APPROVAL` under the Section 2 safety gate). All Section 18 tests were verified locally on `fix/unified-auth-role-routing` using embedded PostgreSQL (PGlite) and Vite/TypeScript builds.

### 18.1 Root Causes Resolved
1. **Fragmented Auth & Routing Loops:** `bootstrap.tsx` checked `window.location.hash === "#/apply"` once on load outside `<Auth>`, `App.tsx` ran duplicate `usePlatformAdmin` RPCs (`getUser` + `is_platform_admin`) separate from `auth.tsx`, and newly added routes (`#/super-admin`, `#/pending-approval`, `#/onboarding`, `#/select-organization`, `#/access-denied`, `#/reports`, etc.) lacked a centralized route parser/resolver synchronized across refresh and `hashchange`.
2. **Hardcoded Client Email Check:** Client-side checks (`SUPER_ADMIN_EMAIL`) compared email strings instead of relying purely on backend role state. Removed completely from `constants.ts`, `usePlatformAdmin.ts`, `PlatformSuperAdminPage.tsx`, and `auth.tsx`.
3. **Missing Canonical Profile, `platform_role`, & Canonical Retail/Employee Roles:** Added `public.user_profiles`, extended `emilock_private.platform_admins` (`platform_owner` | `platform_admin`, `is_active`, `granted_by`, `revoked_at`, `corporate_private.platform_admin_audit`), extended `corporate_private.memberships` & `company_invitations` for `'sales_employee'` and `'accountant'`, and added single-source `public.get_my_access_context(p_organization_id uuid default null)`.

### 18.2 Existing-to-Proposed Schema & Role Mapping (`010800`)

| Legacy / Existing Object | Consolidated Canonical Role / Behavior | Notes |
|---|---|---|
| `auth.users` | Single Identity UUID (`user_id`) | Unchanged auth source across SalesTeam & Safety Guard |
| *(New)* `public.user_profiles` | Canonical User Profile (`id`, `full_name`, `email`, `phone`, `avatar_url`, `status`) | Self-update via `update_my_user_profile()`; `zz_guard_user_profile_protected_fields` blocks self-promotion/unsuspension |
| `emilock_private.platform_admins` | `platform_role` (`platform_owner` \| `platform_admin`), `is_active`, `revoked_at`, audit log `platform_admin_audit` | Platform Owner row checked at `aal2` via `is_platform_owner()` / `is_platform_admin()` / `is_platform_reviewer()` |
| `corporate_private.memberships` (`company_owner`, `company_admin`, `it_admin`, `hr_manager`, `asset_manager`, `sales_employee`, `accountant`, `auditor`, `viewer`) + `public.members` (`owner`, `cashier`, `clerk`) | `company_owner` (`owner`->`company_owner`), `company_admin` (`it_admin`/`hr_manager` mapped with exact scoped permissions preserved), `asset_manager` (`clerk`->`asset_manager`), `sales_employee`, `accountant` (`cashier`->`accountant`), `viewer` (`auditor`->`viewer`) | Resolves exact `permissions` from `corporate_private.role_permissions` without elevating privileges |

### 18.3 Centralized Access Context (`public.get_my_access_context`)
- Derives `auth.uid()` and `auth.jwt()->>'aal'` exclusively from session claims (never accepts a target `p_user_id`).
- If `account_status = 'suspended'` -> withholds roles/orgs/permissions and returns `default_route: '/access-denied'`.
- If `mfa_verified = false` (`aal1`) -> withholds `is_platform_owner`, `is_super_admin`, `organizations`, and `permissions`, returning `default_route: '/mfa'`.
- At `aal2`, resolves `platform_role`, active `organizations` with `product_entitlements`, effective `permissions`, `pending_application`, and deterministic `default_route` matching: `/super-admin` -> `/select-organization` -> `/dashboard` (`company_owner` / `company_admin`) -> `/workspace` -> `/pending-approval` -> `/onboarding`.

### 18.4 Unified Frontend Auth & GitHub Pages Hash Routing
- **AuthProvider (`admin-web/src/modules/auth/AuthContext.tsx`)**: Exports `AuthProvider`, `useAuth`, `usePermissions`, `useOrganization`, `ProtectedRoute`, `PlatformRoute`, and `OrganizationRoute`. Fetches `get_my_access_context()` once per session/org switch/focus revalidation.
- **Route Resolver (`admin-web/src/modules/auth/routeResolver.ts`)**: Uses hash URLs (`#/super-admin`, `#/dashboard`, `#/workspace`, `#/sales`, `#/workers`, `#/payments`, `#/reports`, `#/settings`, `#/onboarding`, `#/pending-approval`, `#/select-organization`, `#/apply`, `#/agreement/<id>`) fully compatible with Vite `--base=/EMI/` on GitHub Pages refresh.
- **Dynamic Sidebar (`admin-web/src/shell/AppSidebar.tsx`)**: Driven from `NAV_ITEMS` + `isNavItemAllowed()` backed by `AuthProvider` (`accessContext`).
- **Automated Verification (`tests/unified-auth-routing.test.ts`, `tests/corporate-mdm.test.ts`)**: Covers all 21 Section 21 role, MFA, suspension, revocation, direct-URL denial, storage-tampering resistance, onboarding approval, and multi-tenant isolation scenarios in PGlite + TypeScript.

### 18.5 Pending Production Operations (`BLOCKED_AWAITING_EXPLICIT_APPROVAL`)
1. Apply additive migration `supabase/migrations/20261224010800_unified_auth_and_access_context.sql` to live Supabase `zemqoiraiiuchmfukirf`.
2. Promote the verified UUID `21da8cec-0373-4504-952a-485166082bdc` (`msms5476@gmail.com`) inside `emilock_private.platform_admins` to `platform_role = 'platform_owner'`.
3. Merge `fix/unified-auth-role-routing` into `main` and deploy updated GitHub Pages bundle (`manishsing-dev.github.io/EMI/`).

