# EMIGuard 0.17 staging candidate

## Verification checklist

- [x] Work on the original EMIGuard main branch.
- [x] Replay all 39 checked-in SQL migrations against disposable PostgreSQL, including the acceptance scenario.
- [x] Run the web production build.
- [x] Verify agreement QR redemption, verified identity checks and tenant isolation locally.
- [ ] Compare live migration history and storage policies using authorized staging database access.
- [ ] Verify a staging backup and validate restoration before changing hosted schema.
- [ ] Run signed-in staging acceptance tests and verify a physical Android release.

## Staging migration evidence

| Migration | Observable staging evidence | Status |
| --- | --- | --- |
| 20261223000500 | Anonymous return RPC probe received 401 / 42501 | Return endpoint present. Migration-history entry unverified. |
| 20261223000800 | Incident index probe received 404 / PGRST202 | Endpoint unavailable. Check migration history and API schema cache. |
| 20261223001200 | Data management summary probe received 404 / PGRST202 | Endpoint unavailable. Check migration history and API schema cache. |
| 20261223001300 and 20261223001400 | Outside the authorized migration scope | Excluded. |

The public client credential cannot inspect migration history, verify backups or apply SQL. No hosted migration or data write was attempted. A 404 cannot distinguish an unapplied migration from an unavailable RPC in the API schema cache.

## Release notes

- Add a single-use customer agreement QR and a post-sign-in Android scanner.
- Default local Android builds to simulated restriction behavior.
- Stop the PowerShell artifact export if Gradle fails.
- Generate Unix checksums for the artifacts produced by the requested build mode.
- Replace brittle migration counts with checks for required migration files.

## Android build and compatibility

Use the Gradle wrapper through scripts/build-android.ps1 on Windows or scripts/build-android.sh on Linux and macOS. The release build requires explicit production backend configuration and signing credentials. Do not use the debug certificate for production distribution.

| Device or environment | Verified capabilities |
| --- | --- |
| JVM Android tests | Application logic only |
| Redmi Note 5 Pro | Device not visible in ADB. Camera, enrollment, release and management removal unverified. |
| Other manufacturers | Physical compatibility unverified. Provider and OS support must be checked per device. |
