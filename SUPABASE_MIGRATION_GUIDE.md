# Supabase Migration Guide (EmiLock / EMIGuard)

Run pending database migrations in **strict version order** against the Mumbai staging project (`zemqoiraiiuchmfukirf`) or any new production project.

> [!WARNING]
> **Safety first:**
> - Take a database backup before running schema changes on a populated project (**Supabase Dashboard → Database → Backups**).
> - **Never** run `supabase db reset` on staging or production.
> - **Never** run the local browser demo seed (`admin-web/src/modules/data/lib/demo.ts`) on Supabase.
> - Keep real customer documents, funds, and live device actions out of staging.

---

## Step 1 — Check Already-Applied Migrations

Open **Supabase Dashboard → SQL Editor** and run:

```sql
select version, name
from supabase_migrations.schema_migrations
order by version;
```

Compare your output against the **complete ordered list of 21 migrations**:

| # | Version | File | Notes |
| --- | --- | --- | --- |
| 1 | `20261220160209` | `supabase/migrations/20261220160209_core.sql` | Core tables, schedule trigger, RLS |
| 2 | `20261220160211` | `supabase/migrations/20261220160211_staff_access.sql` | Staff roles, AAL2, masked tails, audit |
| 3 | `20261220160214` | `supabase/migrations/20261220160214_staff_management.sql` | Owner staff management RPCs |
| 4 | `20261220160346` | `supabase/migrations/20261220160346_verified_onboarding.sql` | Verified owner invitation onboarding |
| 5 | `20261220161000` | `supabase/migrations/20261220161000_private_records.sql` | `kyc-private` bucket + `financial_documents` |
| 6 | `20261220161100` | `supabase/migrations/20261220161100_cash_payment_retry.sql` | Idempotent `post_cash` RPC |
| 7 | `20261220161200` | `supabase/migrations/20261220161200_dispute_collection_holds.sql` | Dispute collection pause trigger |
| 8 | `20261220161300` | `supabase/migrations/20261220161300_customer_portal.sql` | Linked customer statements |
| 9 | `20261220161400` | `supabase/migrations/20261220161400_retail_enrollment.sql` | Retailer Android enrollment & invites |
| 10 | `20261220161500` | `supabase/migrations/20261220161500_customer_downloads.sql` | Customer agreement & receipt downloads |
| 11 | `20261220161600` | `supabase/migrations/20261220161600_enrollment_lookup.sql` | QR enrollment lookup RPC |
| **12** | **`20261222070000`** | **`supabase/migrations/20261222070000_device_financing_controls.sql`** | **RBI-2026 30/60 DPD rules, notices, 1-hr SLA commands, auto-restore triggers** |
| **13** | **`20261222080000`** | **`supabase/migrations/20261222080000_full_platform_phase1_phase2.sql`** | **GRO/UPI settings, dual-IMEI + handovers/returns, KYC metadata, KFS SHA-256 immutability, payment modes, customer disputes, 8-state machine, 8 AM–7 PM IST guard, `device_commands`, `device_heartbeats`, ₹250/hr SLA report, immutable `compliance_audit_logs`** |
| **14** | **`20261222103000`** | **`supabase/migrations/20261222103000_guarantors.sql`** | **Guarantors registry (masked phone), multi-device linking, verified Guarantor Dashboard invites & read-only RPCs** |
| **15** | **`20261222110000`** | **`supabase/migrations/20261222110000_new_sale_ad_hoc.sql`** | **Inventory-independent atomic New Sale RPC, returning customer mobile lookup, IMEI/serial collision pre-check, enrollment status tracking & updated `retail_snapshot`** |
| **16** | **`20261222120000`** | **`supabase/migrations/20261222120000_enrollment_persistence_and_provisioning.sql`** | **Shop provisioning defaults (`apk_download_url`, `apk_sha256`, `api_base_url`), persisted `enrollment_reference` + token expiry metadata, anonymous token-auth DPC sync grants, and `borrower_status_by_token` RPC** |
| **17** | **`20261222130000`** | **`supabase/migrations/20261222130000_shop_support_and_safety_audit.sql`** | **Shop support address, phone, and HTTPS Google Maps link (`update_shop_support`) exposed in `borrower_status_by_token` (zero background GPS)** |
| **18** | **`20261222140000`** | **`supabase/migrations/20261222140000_device_compatibility_registry.sql`** | **Universal 14-OEM Device Compatibility Registry with `fully_compatible` evidence guard, pagination, and audit log** |
| **19** | **`20261222150000`** | **`supabase/migrations/20261222150000_phase4_qr_enrollment_validation.sql`** | **Single-use expiring QR sessions (`qr_kind` 4-track enum), non-PII device metadata (`android_version`, `firmware_version`, `selected_provider`), and `list_registered_devices_overview` separating requested vs. verified device state** |
| **20** | **`20261222170000`** | **`supabase/migrations/20261222170000_phone_otp_customer_auth.sql`** | **Phone-first customer auth (email completely optional, Supabase Phone OTP via `phone_confirmed_at`, `redeem_customer_qr_link` verifying intended phone/email identity, staff auth strictly separated)** |
| **21** | **`20261222180000`** | **`supabase/migrations/20261222180000_manual_device_control_mode.sql`** | **NEW — Explicit `manual_control_mode` (default `true`) on `public.shops` + honest `completion_source` / `provider_confirmed` flags on `device_control_commands` so admin closure can never impersonate physical confirmation** |

Run **only** the versions missing from `supabase_migrations.schema_migrations` (do not rerun already-applied files).

---

## Step 2 — Apply Missing Migrations

### Option A: Supabase SQL Editor (No CLI Token Required)

For each missing migration **in order** (typically **#12** then **#13**):

1. Open a new SQL query in **Supabase Dashboard → SQL Editor** (`zemqoiraiiuchmfukirf`).
2. Wrap the **entire file contents** between `begin;` and `commit;`, and insert its migration version row right before `commit;`:

   **For #12 (`20261222070000_device_financing_controls.sql`):**
   ```sql
   begin;
   -- Paste full contents of supabase/migrations/20261222070000_device_financing_controls.sql here
   insert into supabase_migrations.schema_migrations(version, name)
   values ('20261222070000', 'device_financing_controls')
   on conflict (version) do nothing;
   commit;
   ```

   **For #13 (`20261222080000_full_platform_phase1_phase2.sql`):**
   ```sql
   begin;
   -- Paste full contents of supabase/migrations/20261222080000_full_platform_phase1_phase2.sql here
   insert into supabase_migrations.schema_migrations(version, name)
   values ('20261222080000', 'full_platform_phase1_phase2')
   on conflict (version) do nothing;
   commit;
   ```

   **For #14 (`20261222103000_guarantors.sql`):**
   ```sql
   begin;
   -- Paste full contents of supabase/migrations/20261222103000_guarantors.sql here
   insert into supabase_migrations.schema_migrations(version, name)
   values ('20261222103000', 'guarantors')
   on conflict (version) do nothing;
   commit;
   ```

   **For #15 (`20261222110000_new_sale_ad_hoc.sql`):**
   ```sql
   begin;
   -- Paste full contents of supabase/migrations/20261222110000_new_sale_ad_hoc.sql here
   insert into supabase_migrations.schema_migrations(version, name)
   values ('20261222110000', 'new_sale_ad_hoc')
   on conflict (version) do nothing;
   commit;
   ```

   **For #16 (`20261222120000_enrollment_persistence_and_provisioning.sql`):**
   ```sql
   begin;
   -- Paste full contents of supabase/migrations/20261222120000_enrollment_persistence_and_provisioning.sql here
   insert into supabase_migrations.schema_migrations(version, name)
   values ('20261222120000', 'enrollment_persistence_and_provisioning')
   on conflict (version) do nothing;
   commit;
   ```

   **For #17 (`20261222130000_shop_support_and_safety_audit.sql`):**
   ```sql
   begin;
   -- Paste full contents of supabase/migrations/20261222130000_shop_support_and_safety_audit.sql here
   insert into supabase_migrations.schema_migrations(version, name)
   values ('20261222130000', 'shop_support_and_safety_audit')
   on conflict (version) do nothing;
   commit;
   ```

   **For #18 (`20261222140000_device_compatibility_registry.sql`):**
   ```sql
   begin;
   -- Paste full contents of supabase/migrations/20261222140000_device_compatibility_registry.sql here
   insert into supabase_migrations.schema_migrations(version, name)
   values ('20261222140000', 'device_compatibility_registry')
   on conflict (version) do nothing;
   commit;
   ```

   **For #19 (`20261222150000_phase4_qr_enrollment_validation.sql`):**
   ```sql
   begin;
   -- Paste full contents of supabase/migrations/20261222150000_phase4_qr_enrollment_validation.sql here
   insert into supabase_migrations.schema_migrations(version, name)
   values ('20261222150000', 'phase4_qr_enrollment_validation')
   on conflict (version) do nothing;
   commit;
   ```

   **For #20 (`20261222170000_phone_otp_customer_auth.sql`):**
   ```sql
   begin;
   -- Paste full contents of supabase/migrations/20261222170000_phone_otp_customer_auth.sql here
   insert into supabase_migrations.schema_migrations(version, name)
   values ('20261222170000', 'phone_otp_customer_auth')
   on conflict (version) do nothing;
   commit;
   ```

   **For #21 (`20261222180000_manual_device_control_mode.sql`):**
   ```sql
   begin;
   -- Paste full contents of supabase/migrations/20261222180000_manual_device_control_mode.sql here
   insert into supabase_migrations.schema_migrations(version, name)
   values ('20261222180000', 'manual_device_control_mode')
   on conflict (version) do nothing;
   commit;
   ```

   **For #22 (`20261222190000_void_wrong_sale.sql`):**
   ```sql
   begin;
   -- Paste full contents of supabase/migrations/20261222190000_void_wrong_sale.sql here
   insert into supabase_migrations.schema_migrations(version, name)
   values ('20261222190000', 'void_wrong_sale')
   on conflict (version) do nothing;
   commit;
   ```

   **Always finish by reloading PostgREST schema cache:**
   ```sql
   notify pgrst, 'reload schema';
   ```

3. If any statement fails, the transaction rolls back automatically — stop and inspect the error before proceeding.
4. Refresh PostgREST's API schema cache after applying:
   ```sql
   notify pgrst, 'reload schema';
   ```

### Option B: Supabase CLI

If you have an authenticated Supabase CLI session:

```powershell
npx supabase login
npx supabase link --project-ref zemqoiraiiuchmfukirf
npx supabase db push --dry-run
npx supabase db push
```

Always review `--dry-run` output before confirming `db push`.

---

## Step 3 — Verify After Migrating

Run this read-only verification query in the SQL Editor:

```sql
-- 1. Confirm all 21 migration versions are recorded
select count(*) as applied_migrations
from supabase_migrations.schema_migrations
where version in (
  '20261220160209','20261220160211','20261220160214','20261220160346',
  '20261220161000','20261220161100','20261220161200','20261220161300',
  '20261220161400','20261220161500','20261220161600',
  '20261222070000','20261222080000','20261222103000',
  '20261222110000','20261222120000','20261222130000',
  '20261222140000','20261222150000','20261222170000',
  '20261222180000'
);

-- 2. Confirm new tables have RLS enabled
select tablename, rowsecurity
from pg_tables
where schemaname = 'public'
  and tablename in (
    'device_control_notices','device_control_commands','device_management_status',
    'device_handovers','kyc_documents','compliance_audit_logs',
    'device_commands','device_heartbeats','device_sla_events',
    'guarantors','agreement_guarantors','device_compatibility_registry'
  )
order by tablename;

-- 2b. Confirm private QR session table has RLS enabled
select schemaname, tablename, rowsecurity
from pg_tables
where schemaname = 'emilock_private'
  and tablename = 'enrollment_qr_sessions';

-- 3. Confirm 8:00 AM - 7:00 PM IST window logic
select
  public.is_within_ist_contact_window('2026-12-22 07:59:00+05:30') as at_0759_expect_false,
  public.is_within_ist_contact_window('2026-12-22 08:00:00+05:30') as at_0800_expect_true,
  public.is_within_ist_contact_window('2026-12-22 18:59:00+05:30') as at_1859_expect_true,
  public.is_within_ist_contact_window('2026-12-22 19:00:00+05:30') as at_1900_expect_false;

-- 4. Confirm raw IMEI columns are unreadable by authenticated Data API roles
select has_column_privilege('authenticated', 'public.devices', 'imei1', 'SELECT') as raw_imei1_expect_false,
       has_column_privilege('authenticated', 'public.devices', 'imei1_tail', 'SELECT') as tail_imei1_expect_true;
```

Expected results:
- `applied_migrations` = `21`
- All 12 `public` tables and `emilock_private.enrollment_qr_sessions` have `rowsecurity = true`
- IST window returns `false`, `true`, `true`, `false`
- `raw_imei1_expect_false = false`, `tail_imei1_expect_true = true`

Then run the local live smoke check (with `npm run preview:staging` running):

```powershell
npm run test:live
```
