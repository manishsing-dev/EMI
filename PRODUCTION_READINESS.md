# EMIGuard Production Readiness & Issue Resolution Log

**Branch:** `dev/master-stabilization` (branched from `main` at `c86163f`; **not merged to `main` pending review**).

## Implemented & Code-Verified (Ready for Retest)

| Issue ID | Priority | Status | Summary of Fix |
| --- | --- | --- | --- |
| **EMIA-001** | P0 | Ready for Retest | Token-backed background sync (`PortalRepository.kt`, `DeviceSyncJobService.kt`) works without customer `session?.access` + `anon` schema/RPC grants (#16). |
| **EMIA-002** | P0 | Ready for Retest | `DeviceControlManager.applyPlanVerified()` returns `PolicyApplyResult` verifying OS post-conditions (`isDeviceOwnerApp`, `setPackagesSuspended` failures, `isLockTaskPermitted`, `getLockTaskPackages`). |
| **EMIA-003** | P0 | Ready for Retest | `RELEASE_DEVICE` now applies FIRST, persists `pending_release_ack_cmd_id`, and ACKs `ACKED` **only** after `shouldAckReleaseCompleted()` confirms `!isDeviceOwner`. |
| **EMIA-004** | P0 | Ready for Retest | `DeviceSyncJobService` fetches live `borrowerStatusByToken` state and evaluates every command through central `DevicePolicyEngine.evaluateCommandPlan()` with `BuildConfig.ENABLE_REAL_RESTRICTIONS = false` by default. |
| **EMIA-005** | P1 | Ready for Retest | Replaced permanently-cancelled `SupervisorJob` with per-execution `activeJob` + safe `onStopJob`/`onDestroy` cleanup. |
| **EMIA-008** | P1 | Ready for Retest | Exceptions persisted to `last_bg_sync_error` / `last_bg_sync_at`; `jobFinished(params, needsReschedule)` reschedules transient failures. |
| **EMIA-012** | P1 | Ready for Retest | `SUPABASE_MIGRATION_GUIDE.md` updated through **#17** with full Step 2 snippets & `notify pgrst, 'reload schema';`. |
| **EMIA-013** | P0 | Ready for Retest | Unified scannable `<QrCodeSvg />` (Versions 1–20) inside New Sale Step 3, Agreement details, and Device financing using persisted `enrollment_reference` + shop provisioning defaults. |
| **EMIA-015** | P1 | Ready for Retest | `customer-web/portal.tsx` now defaults to live `borrower_status_by_token` self-service (UPI QR, schedule, receipts, lock badge, shop address/Maps, GRO); offline JSON viewer isolated. |
| **EMIA-016** | P1 | Ready for Retest | Shop UPI payment QR (`upi://pay`) rendered in live borrower portal (manual verification, no gateway). |
| **EMIA-017** | P1 | Ready for Retest | SLA / ₹250/hr copy in `device-financing.tsx` clarified as statutory tracker after manual UPI/cash verification. |
| **EMIA-018** | P1 | Ready for Retest | `workspace.sales` role-gated in `admin-web/hosted.ts` matching Postgres `42501`. |
| **EMIA-019** | P2 | Ready for Retest | Removed dead `submit()` branches, `quote` state, `demo-preview.log`, and `staging-preview.log`. |
| **EMIA-020** | P0 | Ready for Retest | Added `junit:junit:4.13.2` (`testImplementation`) + `DevicePolicyEngineTest.kt` (6 real assertions passing in Gradle). |
| **EMIA-022** | P0 | Ready for Retest | Automated PGlite tests assert `anon` cannot read private tables or call staff RPCs; cross-shop, cashier, and AAL1 denials verified. |
| **EMIA-024** | P2 | Ready for Retest | Migration #17 adds `shop_address`, `shop_phone`, `shop_maps_url` (validated HTTPS) exposed in Settings and `customer-web`. |

## Externally Blocked / Pending Live Verification

| Issue ID | Priority | Status | Blocker / Remaining Action |
| --- | --- | --- | --- |
| **EMIA-006** | P0 | Open | Manufacturer-specific Dialer/SOS/UPI availability requires physical test devices. |
| **EMIA-007** | P0 | Open | 72h dead-man's switch logic is unit-tested in JVM; physical long-duration offline test pending. |
| **EMIA-009** | P1 | Open | `allowBackup="false"` and HTTPS validation enforced; hardware Keystore AES-GCM migration deferred for follow-up. |
| **EMIA-010** | P0 | **Blocked** | Official Android/Google/OEM financing authorization required before enabling `ENABLE_REAL_RESTRICTIONS=true`. |
| **EMIA-011** | P0 | Open | Live Supabase staging (`zemqoiraiiuchmfukirf`) needs Migrations **#15, #16, #17** applied in order (fix `42725` overload if #16 was run before #15). |
| **EMIA-014** | P1 | Open | Token-based borrower view removes forced email/password for viewing status; full account auto-invite remains optional. |
| **EMIA-021** | P0 | Open | No physical Android hardware attached in this session; recovery matrix pending. |
| **EMIA-023** | P1 | Open | Run live staging regression after applying Migrations #14–#17. |
| **EMIA-025** | P0 | **Blocked** | Independent legal review (RBI-2026) and Google financing program approval required before pilot. |
