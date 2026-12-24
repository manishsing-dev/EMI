# Archived `family_guard` Migrations (Isolated from EMI)

These three migration files collided on timestamp prefixes (`20261223001300`, `20261223001400`, `20261223001500`) with EMI migrations inside `supabase/migrations/`:

- `20261223001300_family_guard_platform.sql` (collided with `20261223001300_admin_device_release.sql`)
- `20261223001400_family_guard_phase2_sync.sql` (collided with `20261223001400_audit_p0_hardening.sql`)
- `20261223001500_family_guard_phase3_live_ops.sql` (collided with `20261223001500_incident_device_assistance_guard.sql`)

**Zero bytes were deleted, renamed, or altered.** Before applying any migrations to a live Supabase project, run a read-only check against `supabase_migrations.schema_migrations` (`SELECT version, name FROM supabase_migrations.schema_migrations ORDER BY version;`) to confirm these `family_guard` files were not previously applied to the EMI production database.
