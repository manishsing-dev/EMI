# EMIGuard Staging Migration Report (`EMIA-011`, `EMIA-023`)

**Target Staging Project:** `zemqoiraiiuchmfukirf` (Supabase Mumbai)  
**Complete Ordered Migrations:** **19** (`20261220160209` through `20261222150000`)  
**Blank-DB PGlite Verification:** **PASS (all 19 migrations, 0 errors, 0 `42725` overloads)**

---

## 1. Migration Status Matrix

| # | Version | File | Blank-DB PGlite | Live Staging (`zemqoiraiiuchmfukirf`) |
| --- | --- | --- | --- | --- |
| 1–14 | `20261220160209` – `20261222103000` | Core through Guarantors | **PASS** | Reported applied |
| 15 | `20261222110000` | `20261222110000_new_sale_ad_hoc.sql` | **PASS** | Confirmed applied by owner |
| 16 | `20261222120000` | `20261222120000_enrollment_persistence_and_provisioning.sql` | **PASS** | Confirmed applied by owner |
| 17 | `20261222130000` | `20261222130000_shop_support_and_safety_audit.sql` | **PASS** | Confirmed applied by owner |
| 18 | `20261222140000` | `20261222140000_device_compatibility_registry.sql` | **PASS** | Confirmed applied by owner |
| **19** | **`20261222150000`** | **`20261222150000_phase4_qr_enrollment_validation.sql`** | **PASS** | **Pending manual apply by owner** |

> **No production or live staging database was modified automatically by the agent.** Apply Migration #19 only after reviewing the SQL file and confirming a current backup exists in Supabase Dashboard → Database → Backups.

---

## 2. Schema & Security Checks (All 19 Migrations)

- **Function overload check (`42725` regression guard):** `tests/acceptance.test.ts` confirms exactly **1** `emilock_private.complete_new_sale` and **1** `public.complete_new_sale` (`pronargs = 29`).
- **RLS & privilege boundaries:**
  - `emilock_private.enrollment_qr_sessions` has RLS enabled and all privileges revoked from `public`, `anon`, and `authenticated`.
  - `public.devices` grants `authenticated` column-level `SELECT` on non-PII `android_version`, `firmware_version`, and `selected_provider` only (raw `imei1`, `imei2`, `serial` remain revoked).
  - `issue_qr_session` and `validate_and_consume_qr_session` enforce `aal2` + `owner` role.
  - `list_registered_devices_overview` enforces `aal2` + `owner`/`cashier` role and strict shop scoping.
- **Data integrity:** `selected_provider` constrained to `('simulated','managed_device_test','official_device_lock_manager','authorized_oem','unsupported')`; `qr_kind` constrained to the 4 distinct tracks; `code_sha256` validated as 64-char lowercase hex and unique.

---

## 3. Isolated §11 Business Acceptance Scenario (`tests/acceptance.test.ts`)

Verified against a clean zero-seed blank PGlite database applying all 19 migrations in order:
- Sale price ₹20,000, down payment ₹5,000, financed principal ₹15,000, 12% flat annual, 6 months → 6 installments of **₹2,650**, total **₹15,900** (interest **₹900**).
- Double-selling inventory blocked (`23505`).
- ₹100 partial payment → outstanding **₹15,800**; duplicate reference idempotent; overpayment rejected.
- Reversal without reason rejected; reversal with reason → outstanding **₹15,900**; both entries preserved in ledger & audit log.
- Full ₹15,900 repayment → balance **₹0**, state **`UNLOCK_PENDING`**, `RELEASE_DEVICE` queued → device ACK `ACKED` → state **`RELEASED_COMPLETED`**.
- Cross-tenant owner snapshot blocked (`42501`).

---

## 4. Safe Apply & Rollback Procedure for Migration #19

1. Confirm backup exists in **Supabase Dashboard → Database → Backups**.
2. Open **SQL Editor** on staging project `zemqoiraiiuchmfukirf`.
3. Wrap the full contents of `supabase/migrations/20261222150000_phase4_qr_enrollment_validation.sql` in `begin; ... insert into supabase_migrations.schema_migrations(version, name) values ('20261222150000', 'phase4_qr_enrollment_validation') on conflict (version) do nothing; commit;`.
4. Run `notify pgrst, 'reload schema';`.
5. Run the verification query in `SUPABASE_MIGRATION_GUIDE.md` Step 3 (expects `applied_migrations = 19`).
6. **Rollback (if ever required on staging before storing sessions):** Drop the 3 new `public`/`emilock_private` functions, drop `emilock_private.enrollment_qr_sessions`, and drop columns `android_version`, `firmware_version`, `selected_provider` from `public.devices` (no existing financial or customer tables are altered destructively).
