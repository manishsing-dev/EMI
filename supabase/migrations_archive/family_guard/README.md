# Family Guard Migration History

The original migration files remain here for historical reference. Their original
timestamp prefixes collided with EMI migrations, so the active migrations have
collision-free timestamps and are applied after the existing EMI migrations:

- `supabase/migrations/20261224002300_family_guard_platform.sql`
- `supabase/migrations/20261224002400_family_guard_phase2_sync.sql`
- `supabase/migrations/20261224002500_family_guard_phase3_live_ops.sql`

The copies in this archive are not loaded by Supabase. Before applying migrations
to any hosted project, compare its migration history with the active filenames
and versions; do not apply them without the normal database change approval.
