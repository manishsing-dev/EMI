# EMIGuard Full Integration Report

## Summary

This checkout is on `qa/feature-activation`. The requested `qa/full-integration`
branch is already checked out in a separate worktree; it was left untouched.
Changes in this report are made in the current checkout.

The application already contains the customer/admin web clients, Android
customer/admin modules, Supabase RPCs and migrations, Firebase messaging hooks,
device-management flows, and staging/production restriction profiles. This
change set fixes the Family Guard migration ordering and FK-index gaps, makes
web build profiles fail closed on backend-origin mismatch, and adds QA build
and prerelease automation. It does not claim external services or physical
device behavior were exercised locally.

## Implemented and verification status

| Area | Implementation in repository | Verification in this checkout |
| --- | --- | --- |
| Customer registration, account linking, recovery, dashboard | Customer web and Android clients use Supabase auth/RPC integration | Migration/auth tests pass; live OTP/email delivery was not exercised |
| Smartphone registration, QR generation/scanning, financing, EMI calculation | Enrollment QR, device credential lifecycle, sale RPCs, finance functions, and Android scan flows | PGlite and QR tests pass, including payment, enrollment, replay, and isolation cases |
| Payment synchronization, heartbeat, device status, and FCM wake | Ledger/RPC sync, heartbeat, push delivery, and Android sync services | Payment, heartbeat, push authorization, and retry tests pass; live FCM delivery was not exercised |
| Ring/stop ring, customer-consented location, unlock, permanent release | Existing gated command and consent RPCs plus Android handlers | Consent, eligibility, revocation, command, unlock/release, and audit tests pass; no real device command was sent |
| Admin/customer dashboards and inventory | Existing web and Android screens backed by Supabase data access | TypeScript, unit/migration tests, production-profile web build, and both web preview entrypoints pass |
| Staging restriction profile | `config/device-restriction-config.json` keeps staging controls on and production defaults off; QA workflow sets `EMIGUARD_PROFILE=staging` and `EMIGUARD_ANDROID_ENV=staging` | Generated flag consistency test passes; Device Owner provisioning and all authorization/consent/eligibility gates remain unchanged |
| Family Guard | Active platform, phase 2, and phase 3 migrations now use unique versions; a fourth additive migration covers missing FK indexes | Family Guard isolation/consent/release tests and full active-migration FK/RLS checks pass |

“Pass” above refers to automated tests/builds in this environment, not to a
hosted Supabase deployment, Firebase delivery, or a physical-device run.

## Changed files

- `.github/workflows/qa-auto-release.yml` — QA Android/web verification,
  packaging, checksums, upload, and GitHub prerelease.
- `.github/workflows/ci.yml` — deterministic non-production web build fixtures.
- `.github/workflows/staging-apk.yml` — real staging configuration required;
  removes placeholder backend/key builds and validates Firebase/backend inputs.
- `.github/workflows/static.yml` — requires explicit backend/origin config and
  lets Vite reject production/staging crossover before publishing Pages.
- `scripts/build-admin-android.mjs` — staging admin builds now run unit tests
  and Android Lint before assembling.
- `vite.config.ts`, `tests/check-env.mjs`, `.env.example`, `package.json` —
  profile/origin validation and explicit staging build requirements.
- `supabase/migrations/20261224002300_family_guard_platform.sql`,
  `20261224002400_family_guard_phase2_sync.sql`,
  `20261224002500_family_guard_phase3_live_ops.sql` — timestamp-collision-free
  active copies of the three archived Family Guard migrations. Their SQL bytes
  match the archived source files.
- `supabase/migrations/20261224002600_family_guard_fk_indexes.sql` — adds
  leading-column indexes for previously unindexed Family Guard foreign keys.
- `tests/family-guard.test.ts`, `tests/family-guard-phase2.test.ts`,
  `tests/family-guard-phase3.test.ts` — assert the active migration versions,
  RLS coverage, and FK-index coverage.
- `tests/vite-config.test.ts` — staging/production origin and local-dev cases.
- `supabase/migrations_archive/family_guard/README.md`,
  `FEATURE_FLAG_COMMAND_REFERENCE.md` — migration history and environment
  configuration documentation.
- `FULL_INTEGRATION_REPORT.md` — this report.

## SQL migration and database verification

The three archived Family Guard SQL files remain unchanged. The new active
versions are additive; the FK-index migration neither disables RLS nor drops
triggers. All active migrations were applied to isolated PGlite databases by
the test suite. **No hosted database migration was applied.** Compare hosted
migration history and obtain the normal database approval before applying.

The all-migrations FK audit initially found missing Family Guard indexes. The
fourth migration addresses them; the regression test now asserts that the
active migrations leave no unindexed foreign keys.

Run these read-only queries in the Supabase SQL editor with an authorized
database role. They do not apply migrations or mutate records.

### Migration history

```sql
select version, name
from supabase_migrations.schema_migrations
order by version;
```

### Database health and migration head

```sql
select
  now() as checked_at,
  current_database() as database_name,
  (select count(*) from supabase_migrations.schema_migrations) as applied_migrations,
  (select max(version) from supabase_migrations.schema_migrations) as latest_migration,
  (select count(*) from pg_stat_activity where datname = current_database()) as connections;
```

### Foreign keys missing a valid covering index

An empty result means every foreign key in the application schemas has a valid
index whose leading columns cover the FK columns.

```sql
with fk_cols as (
  select
    n.nspname as schema_name,
    t.relname as table_name,
    c.conname,
    c.conrelid,
    c.conkey
  from pg_constraint c
  join pg_class t on t.oid = c.conrelid
  join pg_namespace n on n.oid = t.relnamespace
  where c.contype = 'f'
    and n.nspname in ('public', 'emilock_private', 'fg_private')
)
select schema_name, table_name, conname
from fk_cols fk
where not exists (
  select 1
  from pg_index i
  where i.indrelid = fk.conrelid
    and i.indisvalid
    and (string_to_array(i.indkey::text, ' ')::int2[])[1:array_length(fk.conkey, 1)] = fk.conkey
)
order by schema_name, table_name, conname;
```

### RLS and client table grants

This returns each table's RLS state, policy count, and whether `PUBLIC`,
`anon`, or `authenticated` has a direct table grant. Private schemas are
intentionally accessed through guarded RPCs rather than direct client grants.

```sql
select
  n.nspname as schema_name,
  c.relname as table_name,
  c.relrowsecurity as rls_enabled,
  count(p.policyname) as policy_count,
  exists (
    select 1
    from information_schema.role_table_grants g
    where g.table_schema = n.nspname
      and g.table_name = c.relname
      and g.grantee in ('PUBLIC', 'anon', 'authenticated')
  ) as has_client_table_grants
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
left join pg_policies p
  on p.schemaname = n.nspname
 and p.tablename = c.relname
where c.relkind = 'r'
  and n.nspname in ('public', 'emilock_private', 'fg_private')
group by n.nspname, c.relname, c.relrowsecurity
order by n.nspname, c.relname;
```

### Enrollment validation

Replace the optional filter with an agreement UUID when investigating one
enrollment. The query does not expose the token hash or raw credential.

```sql
select
  a.shop,
  a.id as agreement_id,
  a.device,
  a.enrollment_status,
  t.expires_at,
  case
    when exists (
      select 1 from emilock_private.release_receipts r where r.loan = a.id
    ) then 'released'
    when t.loan is null then 'missing_credential'
    when t.revoked_at is not null then 'revoked'
    when t.expires_at <= now() then 'expired'
    else 'active'
  end as credential_state
from public.agreements a
left join emilock_private.device_enrollment_tokens t
  on (t.shop, t.loan) = (a.shop, a.id)
where a.id = '<AGREEMENT_UUID>'::uuid;
```

### Payment synchronization / ledger balance

`entries.amount` is signed in paise; reversals are negative entries. The
subqueries avoid multiplying installment rows by payment rows.

```sql
with totals as (
  select
    a.shop,
    a.id as agreement_id,
    coalesce((
      select sum(i.amount)
      from public.installments i
      where (i.shop, i.loan) = (a.shop, a.id)
    ), 0) as scheduled_paise,
    coalesce((
      select sum(e.amount)
      from public.entries e
      where (e.shop, e.loan) = (a.shop, a.id)
    ), 0) as net_paid_paise
  from public.agreements a
  where a.id = '<AGREEMENT_UUID>'::uuid
)
select *,
  scheduled_paise - net_paid_paise as outstanding_paise
from totals;
```

### Device command and audit history

```sql
select
  id, seq, shop, loan, device, command_type, status,
  queued_at, delivered_at, acked_at, failed_reason
from public.device_commands
where loan = '<AGREEMENT_UUID>'::uuid
order by seq desc;
```

```sql
select
  seq, shop, loan, actor, actor_role, event_type,
  from_state, to_state, details, recorded_at
from public.compliance_audit_logs
where loan = '<AGREEMENT_UUID>'::uuid
order by seq desc;
```

## CI and release automation

The new `qa-auto-release.yml` runs on pushes to `qa/full-integration` and
workflow dispatch on that branch. It checks backend connectivity and distinct
staging/production origins; validates the staging Firebase app identity; runs
secret/design-token/type/format/feature-flag checks and the full test suite;
builds/lints/tests the Customer Android app and Admin Android staging variant;
builds both web entrypoints; verifies output files; calculates SHA-256 checksums;
uploads an Actions artifact; and only then creates a prerelease titled
**“QA / TEST BUILD — NOT COMMERCIAL PRODUCTION.”** It never deploys to devices
or publishes signing credentials.

Configured output locations:

- Actions artifact: `EMIGuard-QA-<run_number>`; retained 30 days.
- Release attachments: `EMIGuard-Customer-QA.apk`,
  `EMIGuard-Admin-QA.apk`, `EMIGuard-Web-QA.tar.gz`, and `SHA256SUMS`.
- Web bundle contents: `dist/index.html` (Admin) and
  `dist/customer-web/index.html` (Customer).

No GitHub Actions run or prerelease was created from this checkout. The current
branch is `qa/feature-activation`; the automation is deliberately scoped to
`qa/full-integration`.

## Test and build results

- `npm test`: **116 passed, 0 failed**. Includes PGlite migration/authorization/
  payment tests, Family Guard phase 2/3, RLS/index checks, security checks, and
  Vite profile validation.
- `npm run lint`: **passed**. Secret scan clean; design-token audit has zero
  violations; TypeScript and configured formatting checks pass.
- Web production build with isolated staging backend/origin fixtures:
  **passed**; Admin and Customer HTML bundles emitted.
- Web production-profile build with isolated CI backend fixtures:
  **passed**.
- Web preview smoke test: Admin `/` and Customer `/customer-web/` both returned
  HTML with asset references.
- GitHub Actions YAML: parsed with Prettier's YAML parser; `git diff --check`
  passed.
- Android local build/tests/Lint: **not run successfully**. The Codespace has
  Java 25 and no Android SDK; the repository wrapper uses Gradle 8.13 and
  failed during build-script analysis with `Unsupported class file major
  version 69`. Hosted workflows pin Java 17 and set up the Android SDK, but
  those Android jobs have not yet run.
- Supabase/Firebase live connectivity and physical-device tests: **not run**;
  staging credentials and devices are not configured in this checkout.

The Vite bundler emits upstream `lucide-react` `"use client"` directive
warnings; the build completes successfully.

## External blockers / required configuration

1. Configure GitHub variables or secrets for
   `EMIGUARD_STAGING_BACKEND_URL`,
   `EMIGUARD_STAGING_PUBLISHABLE_KEY`, and `EMIGUARD_PRODUCTION_ORIGIN`.
2. Configure staging Firebase variables
   `EMIGUARD_FIREBASE_APP_ID`, `EMIGUARD_FIREBASE_API_KEY`,
   `EMIGUARD_FIREBASE_PROJECT_ID`, and `EMIGUARD_FIREBASE_SENDER_ID`.
3. Push the verified changes to `qa/full-integration` after integrating this
   checkout's commit; that is the only branch that triggers automatic
   prerelease creation.
4. Use authorized Device Owner test hardware and provider authorization for
   physical enrollment/restriction tests. Consent, financial eligibility,
   emergency access, unlock, and permanent-release guards remain mandatory.
5. Review hosted Supabase migration history and obtain explicit deployment
   approval before applying any SQL.

Until those conditions are met, the automation is configured but no QA APK,
GitHub prerelease, hosted database change, live push, or device action is
claimed as completed.
