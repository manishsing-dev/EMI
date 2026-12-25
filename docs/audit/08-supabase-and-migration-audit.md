# 08 — Supabase and Migration Audit

**Configured Staging Project:** `zemqoiraiiuchmfukirf.supabase.co`  
**Total Checked-In Migrations:** **39** (`20261220160209_core.sql` → `20261223001200_void_inventory_and_data_management.sql`)  
**Database Objects:** **46 tables** (`25 public`, `21 emilock_private`), **0 views**, **1 storage bucket** (`kyc-private`, private, 5 MB, PDF/JPG/PNG), **2 Realtime tables** (`workspace_signals`, `access_signals`), **35 triggers** (plus loop-created `log_change` ×6 and `notify_workspace` ×12).

## 1. Live Staging Probe Results (Read-Only, Publishable Key Only)

Executed `2026-12-23` using `node --env-file=.env.local` (zero mutations, zero secrets printed):

| Endpoint / Check | HTTP / Code | Interpretation |
| --- | --- | --- |
| `/auth/v1/settings` | `200` | **`Email enabled: true` · `Phone enabled: false`** (`check-hosted-readiness.mjs` exits `1`) |
| `workspace_signals` / `access_signals` | `401 / 42501` | Anonymous access denied (expected) |
| `return_console` (`#32` — `000500`) | `401 / 42501` | Endpoint exists; rejects anonymous execution |
| `branch_admin`, `my_branches`, `branch_workspace` (`#33` — `000600`) | `401 / 42501` | Endpoint exists; rejects anonymous execution |
| `integration_targets` (`#34` — `000700`) | `401 / 42501` | Endpoint exists; rejects anonymous execution |
| **`security_incident_index` (`#35` — `000800`)** | **`404 / PGRST202`** | **Exact signature missing from staging API** |
| **`sale_security_incidents` (`#35` — `000800`)** | **`404 / PGRST202`** | **Exact signature missing from staging API** |
| `device_report_location` (`#37` — `001000`) | `401 / 42501` | Endpoint exists (`verify_device_caller` raises `42501`) |
| `update_agreement_enrollment_status` (`#38` — `001100`) | `401 / 42501` | Endpoint exists; rejects anonymous execution |
| `device_control_overview` (`#37` — `001000`) | `401 / 42501` | Endpoint exists; rejects anonymous execution |
| `void_wrong_sale` (`#22`/`#39`) | `401 / 42501` | Endpoint exists (version `#22` vs `#39` requires admin access) |
| **`set_inventory_integration` (`#39` — `001200`)** | **`404 / PGRST202`** | **Exact signature missing from staging API** |
| **`cancel_agreement` (`#39` — `001200`)** | **`404 / PGRST202`** | **Exact signature missing from staging API** |
| **`archive_agreement` (`#39` — `001200`)** | **`404 / PGRST202`** | **Exact signature missing from staging API** |
| **`data_management_summary` (`#39` — `001200`)** | **`404 / PGRST202`** | **Exact signature missing from staging API** |

### Root Cause Analysis of Reported HTTP 404 Errors

1. **Out-of-order / selective migration application:** Migrations `000500`, `000600`, `000700`, `001000`, and `001100` respond `401 / 42501` (live in PostgREST schema cache), while **`000800_security_incidents.sql`** and **`001200_void_inventory_and_data_management.sql`** respond **`404 / PGRST202`**.
2. **Signature match verified:** `admin-web/src/shared/lib/hosted.ts:156` calls `security_incident_index({ p_shop, p_kind, p_sale, p_offset })`, which matches `20261223000800_security_incidents.sql:44` exactly. `data_management_summary(p_shop uuid)` matches `20261223001200_void_inventory_and_data_management.sql:384` (though no frontend caller invokes it yet!).
3. **Administrative limitation:** No database connection string, service-role credential, Supabase Management API token, or `supabase_migrations.schema_migrations` read access is configured in this workspace. A public publishable key cannot distinguish an unapplied migration from an un-reloaded PostgREST schema cache or confirm backup existence. **No hosted migration was applied during this audit.**

## 2. Critical SQL Defects & Regressions in Checked-In Migrations

| Severity | Migration / Lines | Issue |
| --- | --- | --- |
| **P0** | `#39:161-194` vs `#36:260-261` | `void_wrong_sale` keeps `device_enrollment_tokens` alive for enrolled device release, but `device_ack_command` rejects `voided_at IS NOT NULL` (`Agreement unavailable`). |
| **P0** | `#39:197-202` | `void_wrong_sale` sets `devices.sold = false` even while `v_has_enrollment and not v_release_confirmed`, enabling resale of an enrolled handset. |
| **P0** | `#36` (`device_ack_command`) | Silently overwrote `#24` (`20261222210000_verified_release.sql`) and **removed the hard block rejecting `PARTIAL_RESTRICT`/`FULL_RESTRICT` ACKs**. |
| **P0** | `#12/#13/#14/#37/#39` | **5 `SECURITY DEFINER` RPCs lack `(auth.jwt()->>'aal') = 'aal2'`:** `device_control_overview`, `device_sla_report`, `export_compliance_audit`, `guarantor_overview`, `data_management_summary`. |
| **P0** | `#37` (`public.device_locations`) | Lacks `REVOKE ALL FROM public, anon, authenticated`, uses `ON DELETE CASCADE`, lacks consent/retention, and wraps `device_report_location` in double `SECURITY DEFINER`. |
| **P1** | `#33` (`check_entry`) | Checks `voided_at IS NULL` but **not `return_closed_at IS NULL`** (direct payments can post to return-closed loans). |
| **P1** | `#32:41` (`return_console`) | Validates `refund <= a.price` instead of `<= net_paid`; till refund event doesn't post a ledger reversal. |
| **P1** | `#39` (`cancel_agreement`, `archive_agreement`) | `cancel_agreement` doesn't cancel pending restriction commands or block payments; `archive_agreement` doesn't check `release_receipts`; `retail_snapshot` doesn't exclude `archived_at`/`cancelled_at`/`return_closed_at`. |
| **P1** | `#38:42-59` | `update_agreement_enrollment_status` checks `device_heartbeats` instead of `release_receipts` and accepts any stale heartbeat to mark `'verified'`. |
| **P2** | `#13:957-961` (`device_sla_report`) | Integer division `((a.price - a.deposit) / 100)::int` truncates paise. |
| **P2** | `#25` (`record_till_entry`) | Silently skips cash entries when operator has no open till. |
| **P2** | `#35` (`sale_security_incidents`) | Missing `compliance_audit_logs` write, `p_kind` allowlist check, and `p_offset` upper bound. |
| **P2** | `#33:69` (`branch_admin`) | Writes raw `p_data` (including PII/actor info) into `compliance_audit_logs.details`. |

## 3. Unwired SQL RPCs & Edge Functions

- **Dead / Unwired RPCs in `admin-web/`:** `set_inventory_integration`, `cancel_agreement`, `archive_agreement`, `data_management_summary`, `payment_link_console`, `read_borrower_link` (used by `customer-web/portal.tsx`), `link_customer` (superseded), `report_device_dpc_status` (revoked in `#24`).
- **Edge Functions:**
  - `integration-health` — only Edge Function with unit tests (`handler_test.ts`). Single-shop `INTEGRATION_SHOP_ID`.
  - `push-dispatch` — **no unit tests**. `timingSafeEqual` SHA-256 secret auth; sends opaque FCM wake hints.
  - `razorpay-sandbox` — **no unit tests**, disabled by default. Stuck `'creating'` lock on 5xx/timeout; `OPTIONS` preflight after sandbox guard.
- **Unrevoked `emilock_private` helpers** (while `USAGE` on `emilock_private` is granted to `anon`/`authenticated`): `normalize_indian_mobile`, `retire_control_delivery`, `reject_released_enrollment`, `cancel_unsettled_release`, `record_till_entry`, `guard_active_record`, `push_event`, `prevent_retired_assignment`, `branch_permissions`, `guard_staff_scope`, `enqueue_push_dispatch`.

## 4. Missing Performance Indexes

1. `public.device_control_commands(shop, status, action)`
2. `public.device_heartbeats(shop, device, recorded_at desc)`
3. `public.device_compatibility_registry(shop, lower(model))`
4. `public.agreements(shop, voided_at)` & `public.agreements(shop, enrollment_status)`
5. `public.device_control_notices(shop, loan, notice_type, sent_at)`
6. `public.customers(shop, archived_at)` & `public.devices(shop, archived_at, sold)`
7. `emilock_private.security_incidents(shop, kind, created_at desc)`

## 5. Safe Migration Rollout Notes (Once Authorized)

1. Obtain admin DB access and take + restore-test a staging backup.
2. Query `supabase_migrations.schema_migrations` to confirm exact applied history (`000800` and `001200` status).
3. Author a **corrective migration (`001300`)** fixing: `#36` `device_ack_command` regression + voided-agreement release ACK, `devices.sold` hold until ACK, 5 missing AAL2 checks, `public.device_locations` `REVOKE ALL` + consent/retention, `check_entry` `return_closed_at`, `return_console` refund cap, `cancel_agreement` / `archive_agreement` guards, unrevoked `emilock_private` helpers, and missing indexes.
4. Never apply Family Guard migrations. Never drop/truncate business data.
