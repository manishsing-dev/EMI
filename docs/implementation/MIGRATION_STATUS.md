# Migration Status Report

**Total Ordered EMIGuard Migrations:** **40** (`20261220160209_core.sql` → `20261223001400_audit_p0_hardening.sql`)  
**New Migration Added:** `supabase/migrations/20261223001400_audit_p0_hardening.sql` (strictly additive / `CREATE OR REPLACE`, preserves all business records & existing signatures, Family Guard excluded).

## Local PGlite Replay
- Clean blank DB applies all **40** migrations cleanly with zero `42725` overload ambiguity.
- `npm test`: **75/75 PASS** (`0` failed, `0` skipped).

## Forward-Only Staging Bundle
- Regenerated using repaired `scripts/staging-bundle.mjs --from=20261223000800`:
  - `supabase/.temp/rollback.txt` & `supabase/.temp/commit.txt`
  - Includes 7 migrations: `000800`, `000900`, `001000`, `001100`, `001200`, `001300`, `001400`.
- **No hosted migration was executed** because no administrative DB connection string, service-role credential, or Management API token is configured in this workspace.

## Live Staging Post-Deployment Verification (`2026-12-23`, Read-Only Probe)
Applied `supabase/.temp/apply-missing-4.sql` (`000800`, `001200`, `001300`, `001400`, skipping already-applied `000900`/`001000`/`001100`/`001500` and backfilling `schema_migrations` to **42** total).

All **10/10** probed staging RPCs now respond **`401 / 42501`** (live in PostgREST schema cache, anonymous access denied — **zero `404 / PGRST202` errors**):
- `security_incident_index` — `401 / 42501` (was `404`)
- `sale_security_incidents` — `401 / 42501` (was `404`)
- `set_inventory_integration` — `401 / 42501` (was `404`)
- `cancel_agreement` — `401 / 42501` (was `404`)
- `archive_agreement` — `401 / 42501` (was `404`)
- `data_management_summary` — `401 / 42501` (was `404`)
- `admin_device_release` — `401 / 42501` (new)
- `device_control_overview` — `401 / 42501`
- `device_report_location` — `401 / 42501`
- `return_console` — `401 / 42501`
