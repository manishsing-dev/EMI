# EMIGuard — Complete Supabase Migration & Permission Audit

**Audit Date:** 2026-12-24  
**Repository:** `https://github.com/manishsing-dev/EMI.git`  
**Local Workspace:** `D:\Project Repos\EMI`  
**Git Branch:** `main` (`1c1df2a Merge pull request #2 from manishsing-dev/qa/feature-activation`)  
**Note on Worktree:** No separate `qa/full-integration` worktree is present locally; `623eef4 Complete QA integration and release pipeline` and PR #2 (`qa/feature-activation`) are already merged into `main`.

---

## 1. Environment & Supabase Project Verification

| Item | Actual Verified Value |
| --- | --- |
| **Target Supabase Project** | **`zemqoiraiiuchmfukirf`** (`EmiLock`) |
| **Environment** | **STAGING** (Mumbai, `ap-south-1`, per `STAGING_MIGRATION_REPORT.md`) |
| **PostgreSQL Version** | `17.12.0.010` (`ga`) |
| **Project Status** | `ACTIVE_HEALTHY` |
| **Organization ID** | `wxpzjwozbrhmcdqvcqwp` |
| **Other Project (UNTOUCHED)** | `gnojncipluesigzwonch` (`shivamelectronics@proton.me's Project`, `ap-south-1`, PG `17.12.0.002`) |
| **Access Method** | Supabase MCP (`list_projects`, `list_migrations`, `apply_migration`, `execute_sql`, `get_advisors`, `list_edge_functions`) |
| **Supabase CLI (`v3.7.0`)** | Not authenticated inside sandbox (`AccessTokenRequiredError`); `supabase migration list` defaulted to unreachable local stack (`127.0.0.1:54322`) |

> **Production Safety:** No production database was modified. Only the documented staging project (`zemqoiraiiuchmfukirf` / `EmiLock`) received migrations.

---

## 2. Migration Audit Summary

| Category | Count | Status |
| --- | --- | --- |
| Local active migrations (`supabase/migrations/*.sql`) | **53** | All accounted for |
| Remote applied before audit | **49** | `20261220160209_core` through `20261224072129_qa_fixture_mode` |
| **Pending applied during this audit** | **4** | `family_guard_platform`, `family_guard_phase2_sync`, `family_guard_phase3_live_ops`, `family_guard_fk_indexes` |
| **Remote applied after audit** | **53** | All 53 local migration names present remotely |
| Failed migrations | **0** | All 4 applied migrations returned `{"success":true}` |
| Missing migrations (in remote, absent locally) | **0** | None |
| Duplicate local migration versions | **0** | None |
| **Version timestamp drift (same name, different version)** | **10** | 6 prior + 4 applied via MCP `apply_migration` (see below) |
| Archived migrations (`supabase/migrations_archive/family_guard/`) | **3** | Historical collision backups — **NOT applied** |
| Disabled SQL drafts (`supabase/*.sql.disabled`) | **1** | Identical copy of active `20261223001800_enable_device_restrictions.sql` — **NOT applied** |

---

## 3. Applied Staging Migrations (This Audit)

All 4 pending migrations were inspected before execution and verified to be **strictly additive** (new `fg_private` schema, 15 `fg_*` tables, RLS enabled, locked `search_path = ''`, explicit `REVOKE`/`GRANT`, covering FK indexes; zero destructive DDL, zero modifications to existing EMI tables, triggers, or policies):

| Order | Local File | Remote Version Applied | Remote Name | Result |
| --- | --- | --- | --- | --- |
| 50 | `20261224002300_family_guard_platform.sql` | `20261224103836` | `family_guard_platform` | **APPLIED (`{"success":true}`)** |
| 51 | `20261224002400_family_guard_phase2_sync.sql` | `20261224103902` | `family_guard_phase2_sync` | **APPLIED (`{"success":true}`)** |
| 52 | `20261224002500_family_guard_phase3_live_ops.sql` | `20261224103922` | `family_guard_phase3_live_ops` | **APPLIED (`{"success":true}`)** |
| 53 | `20261224002600_family_guard_fk_indexes.sql` | `20261224103929` | `family_guard_fk_indexes` | **APPLIED (`{"success":true}`)** |

Post-apply verification confirmed:
- **15** Family Guard tables created (`13` in `public.fg_*` + `2` in `fg_private.*`), all with `relrowsecurity = true`.
- **38** Family Guard indexes present across `public.fg_*` and `fg_private.*`.

---

## 4. Full Migration History & Version Drift

Migrations #1–#43 (`20261220160209_core` through `20261223001600_confirm_invitation_owner`) match **exact version + name** between local and remote.

The following **10** migrations match by **name** and SQL content, but carry UTC `apply_migration` timestamps remotely instead of the local filename prefix:

| # | Local Version | Remote Version | Name | Origin of Drift |
| --- | --- | --- | --- | --- |
| 44 | `20261223001700` | `20261224061715` | `void_release_eligibility` | Prior MCP apply |
| 45 | `20261223001800` | `20261224061902` | `enable_device_restrictions` | Prior MCP apply |
| 46 | `20261223001900` | `20261224061931` | `enrollment_credential_lifecycle` | Prior MCP apply |
| 47 | `20261223002000` | `20261224062036` | `security_hardening_and_indexes` | Prior MCP apply |
| 48 | `20261224002100` | `20261224062047` | `ring_and_location_requests` | Prior MCP apply |
| 49 | `20261224002200` | `20261224072129` | `qa_fixture_mode` | Prior MCP apply |
| 50 | `20261224002300` | `20261224103836` | `family_guard_platform` | This audit (MCP apply) |
| 51 | `20261224002400` | `20261224103902` | `family_guard_phase2_sync` | This audit (MCP apply) |
| 52 | `20261224002500` | `20261224103922` | `family_guard_phase3_live_ops` | This audit (MCP apply) |
| 53 | `20261224002600` | `20261224103929` | `family_guard_fk_indexes` | This audit (MCP apply) |

> **Action Needed:** If you later run `npx supabase db push` via the CLI with a classic token, first align `supabase_migrations.schema_migrations.version` (or rename local files) for #44–#53 so CLI doesn't attempt to re-run already-applied migrations.

---

## 5. Archived & Disabled SQL Files (NOT Applied)

| File | Reason Not Applied |
| --- | --- |
| `supabase/migrations_archive/family_guard/20261223001300_family_guard_platform.sql` | Archived copy; version collided with `admin_device_release` |
| `supabase/migrations_archive/family_guard/20261223001400_family_guard_phase2_sync.sql` | Archived copy; version collided with `audit_p0_hardening` |
| `supabase/migrations_archive/family_guard/20261223001500_family_guard_phase3_live_ops.sql` | Archived copy; version collided with `incident_device_assistance_guard` |
| `supabase/20261223001700_enable_device_restrictions.sql.disabled` | Disabled draft; `Compare-Object` confirmed **0 diff** vs active `20261223001800_enable_device_restrictions.sql` |

---

## 6. Row Level Security (RLS) Status

Verified live on `zemqoiraiiuchmfukirf`:
- **61 / 61** application tables have **`relrowsecurity = true`** (`100%` coverage).
  - `public` (EMI): **25** tables, RLS enabled, **1–3 policies each**.
  - `public` (Family Guard `fg_*`): **13** tables, RLS enabled, **1 policy each**.
  - `emilock_private`: **21** tables, RLS enabled, **0 policies** (intentional deny-all for Data API clients).
  - `fg_private`: **2** tables (`fg_device_tokens`, `fg_invitations`), RLS enabled, **0 policies** (intentional deny-all).
- `relforcerowsecurity = false` across all 61 tables (standard for Supabase; `postgres`/`service_role` bypass RLS for admin/migrations).

---

## 7. Database Permissions & Schema Usage

| Control Area | Verified Live State | Status |
| --- | --- | --- |
| `anon` table privileges (`public`, `emilock_private`, `fg_private`) | **ZERO** grants on any table | **RESTRICTED (PASS)** |
| `authenticated` direct `UPDATE` / `DELETE` on `public` tables | **ZERO** grants on any table | **RESTRICTED (PASS)** |
| `authenticated` table-level `SELECT` on `public` | Granted on 35 non-PII tables (22 EMI + 13 `fg_*`) | **ENABLED (RLS-scoped)** |
| `public.customers` column-level grants | `anon`: none; `authenticated`: `INSERT, SELECT` (10 cols) | **RESTRICTED (PASS)** |
| `public.devices` column-level grants | `anon`: none; `authenticated`: `INSERT, SELECT` (19 cols; raw IMEI/serial withheld) | **RESTRICTED (PASS)** |
| `public.guarantors` column-level grants | `anon`: none; `authenticated`: `SELECT` (8 cols) | **RESTRICTED (PASS)** |
| Schema `USAGE` on `emilock_private` | `anon`: `true`, `authenticated`: `true` (required for RLS helper evaluation) | **ENABLED** |
| **Schema `USAGE` on `fg_private`** | **`anon`: `false`, `authenticated`: `false`** | **MISCONFIGURED (WARN)** |
| Public schema functions | **125** total (`49` `SECURITY DEFINER`, `18` `anon` EXEC, `117` `authenticated` EXEC) | **AUDITED** |

> **Misconfiguration Detected (`fg_private` schema USAGE):**  
> `20261224002300_family_guard_platform.sql` revoked all privileges on schema `fg_private` from `authenticated`, so direct `SELECT` queries against `public.fg_*` tables as `authenticated` will fail with `permission denied for schema fg_private` when RLS policies invoke `fg_private.is_family_member()` / `fg_private.is_family_guardian()`. Note that `public.fg_family_snapshot(uuid)` works because it is `SECURITY DEFINER`.

---

## 8. Security & Integrity Trigger Status

**54 triggers** verified active on `zemqoiraiiuchmfukirf`:
- **Device & Enrollment Guards:** `reject_released_enrollment`, `retire_push_token`, `retired_device_token`, `retired_device_command`, `guard_assistance_request`, `retire_control_delivery`, `zz_mirror_control_command`
- **Financial & Ledger Guards:** `guard_active_sale`, `check_entry`, `zz_enforce_collection_hold`, `cancel_unsettled_release`, `record_till_entry`, `zz_issue_agreement`, `zz_issue_receipt`, `zz_immutable_financial_documents`
- **Dispute & Auto-Restore:** `lock_disputed_agreement`, `zz_auto_restore_on_dispute`, `zz_auto_restore_on_payment`
- **Location Consent:** `reject_background_location` (`BEFORE INSERT` on `public.device_locations`)
- **Audit & Workspace Signals:** `log_change`, `zz_immutable_compliance_audit`, `notify_workspace`, `push_command`, `push_payment`, `push_dispute`, `dispatch_inserted_push`, `signal_returns`, `signal_security_incident`
- **Staff & Account Scoping:** `guard_branch_scope`, `guard_member_scope`, `guard_active_link`

---

## 9. Supabase Extensions & Edge Functions

### Extensions Installed
| Extension | Schema | Version |
| --- | --- | --- |
| `pg_cron` | `pg_catalog` | `1.6.4` |
| `pg_net` | `public` *(advisor WARN)* | `0.20.4` |
| `pgcrypto` | `extensions` | `1.3` |
| `supabase_vault` | `vault` | `0.3.2` |
| `uuid-ossp` | `extensions` | `1.1` |

### Deployed Edge Functions (`zemqoiraiiuchmfukirf`)
| Slug | Status | Version | `verify_jwt` |
| --- | --- | --- | --- |
| `integration-health` | `ACTIVE` | `3` | `true` |
| `razorpay-sandbox` | `ACTIVE` | `2` | `true` |
| `push-dispatch` | `ACTIVE` | `4` | `false` |
| **`sign-restore-code`** | **NOT DEPLOYED** | — | — |

---

## 10. Backend Feature Availability Matrix

| Feature | DB / Backend Config | Permissions | Current Status | Missing Dependencies / Blockers | Backend Verification |
| --- | --- | --- | --- | --- | --- |
| Customer registration | `public.customers` + RPCs | Column-level `INSERT, SELECT` (`authenticated`), RLS | **ENABLED** | `.env.local` for live web client | Verified (PGlite + live schema) |
| Smartphone registration | `public.devices` + RPCs | Column-level `INSERT, SELECT`, non-PII | **ENABLED** | Android handset for real IMEI | Verified |
| Financing agreements | `public.agreements`, `installments`, `entries` | RPC-only writes, `guard_active_sale`, `check_entry` | **ENABLED** | None | Verified |
| QR invitations | `emilock_private.enrollment_qr_sessions` | Owner AAL2 RPCs; RLS deny-all | **ENABLED** | Live web/Android session | Verified |
| QR redemption | `validate_and_consume_qr_session`, `fg_redeem_invitation` | Single-use hashed token | **ENABLED** | Camera scan on handset | Verified |
| Account linking | `emilock_private.customer_accounts` | `guard_active_link` trigger | **ENABLED** | Live Auth OTP flow | Verified |
| Device enrollment | `device_enrollment_tokens`, `device_enrollments` | `reject_released_enrollment` trigger | **ENABLED** | Signed DPC / OEM provisioning for real locks | Verified |
| Device heartbeat | `public.device_heartbeats` | Enrollment token auth | **ENABLED** | Live Android client | Verified |
| FCM wake | `emilock_private.push_jobs` + `push-dispatch` EF | `dispatch_inserted_push` trigger, `pg_net` | **ENABLED** | `google-services.json` & FCM credentials | Schema + EF deployed |
| Partial Lock eligibility | `device_control_commands` + `enable_device_restrictions` | Staging flag `true`, prod flag `false` (fail-closed) | **RESTRICTED** | Real Android DPC / DLC approval | Backend guards verified |
| Full Lock eligibility | Same as Partial Lock | Staging flag `true`, prod flag `false` | **RESTRICTED** | Real Android DPC / DLC approval | Backend guards verified |
| Unlock | `zz_auto_restore_on_payment` / `zz_auto_restore_on_dispute` | Automatic + owner RPC | **ENABLED** | Physical handset ACK | Verified |
| Permanent Release | `admin_device_release`, `device_void_release_eligible` | Owner AAL2 / device token | **ENABLED** | Physical handset release confirm | Verified |
| Ring / Stop Ring | `device_control_commands` + `ring_and_location_requests` | `authenticated` via RPC | **ENABLED** | Live Android handset | Verified |
| Foreground-consented Location | `device_locations` + `reject_background_location` | AAL2 + foreground-only trigger | **ENABLED** | Android foreground permission | Verified |
| Payment synchronization | `entries`, `payment_links`, `razorpay-sandbox` EF | Idempotent ref, reversal owner-only | **ENABLED** | Live Razorpay keys for real checkout | Verified |
| Inventory integration | `devices` + `void_inventory_and_data_management` | Owner AAL2 | **ENABLED** | None | Verified |
| Phone OTP | `20261222170000_phone_otp_customer_auth.sql` | Auth-managed | **ENABLED_NOT_VERIFIED** | SMS provider configured in Supabase Auth | Schema applied |
| Restore-code signing | `offline_restore` table + `sign-restore-code` EF | Edge Function secret | **DISABLED / MISSING** | **Deploy `sign-restore-code` EF + signing key** | Schema only |
| Family Guard (Phases 1–3) | `fg_private` + 13 `public.fg_*` tables + 38 indexes | `SECURITY DEFINER` RPCs; `fg_private` USAGE missing | **ENABLED (RPC-only)** | Grant `USAGE` on `fg_private` + `EXECUTE` on 2 helper funcs | All 3 test suites PASS |

---

## 11. Security Advisor Findings (`get_advisors`)

| Lint | Level | Count | Assessment |
| --- | --- | --- | --- |
| `rls_enabled_no_policy` | `INFO` | 23 | Intentional deny-all on 21 `emilock_private.*` + 2 `fg_private.*` tables |
| `extension_in_public` | `WARN` | 1 | `pg_net` installed in `public` schema |
| `anon_security_definer_function_executable` | `WARN` | 10 | 3 EMI + 7 Family Guard cryptographic device-token RPCs (by design) |
| `authenticated_security_definer_function_executable` | `WARN` | 42 | RPC-only write architecture (by design; internal auth checks enforced) |
| `auth_leaked_password_protection` | `WARN` | 1 | HaveIBeenPwned check is disabled in Supabase Auth settings |

---

## 12. Automated Verification Test Results

Executed locally on Windows (Node.js):

| Test File | Result | Duration |
| --- | --- | --- |
| `tests/security-hardening.test.ts` | **PASS (8/8)** | `2770ms` |
| `tests/capability-guards.test.ts` | **PASS (3/3)** | `149ms` |
| `tests/manual-device-control.test.ts` | **PASS (1/1)** | `2691ms` |
| `tests/family-guard.test.ts` | **PASS (2/2)** | `2512ms` |
| `tests/family-guard-phase2.test.ts` | **PASS (1/1)** | `2593ms` |
| `tests/family-guard-phase3.test.ts` | **PASS (1/1)** | `2593ms` |

**Total: 16/16 tests PASSED, 0 failed.**

---

## 13. Recommended Next Actions

1. **Deploy `sign-restore-code` Edge Function** to staging (`zemqoiraiiuchmfukirf`) and configure its signing secret to enable offline restore-code signing.
2. **Fix `fg_private` schema `USAGE` for `authenticated`:** Add a small additive migration granting `USAGE` on `fg_private` and `EXECUTE` only on `fg_private.is_family_member(uuid)` and `fg_private.is_family_guardian(uuid)` (keep `fg_private.fg_invitations`, `fg_private.fg_device_tokens`, `write_audit`, and `authenticate_device` completely revoked) so direct RLS-scoped `SELECT` queries against `public.fg_*` succeed.
3. **Reconcile migration version drift (#44–#53)** before running CLI-based `supabase db push` in CI/CD.
4. **Enable Leaked Password Protection** in Supabase Dashboard → Authentication → Settings (resolves `auth_leaked_password_protection` advisor warning).
5. **Relocate `pg_net` extension** out of `public` schema when convenient (resolves `extension_in_public` advisor warning).
6. **Complete physical Android handset QA** before flipping any production device-restriction flag from `false` to `true`.
