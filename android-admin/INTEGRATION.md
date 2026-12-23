# Admin Android integration and security

## Shared backend

| Workflow | Contract | Authorization and result |
| --- | --- | --- |
| Staff login | Supabase Auth password, verified TOTP challenge/verify and refresh | MFA precedes workspace access. The signed access token and current backend membership gate all requests. |
| Shop and branch selection | `members`, `shops`, `my_branches` | The app scopes the shop and branch based on returned memberships. It never promotes a branch-only account to a shop-wide role. |
| Workspace | `retail_snapshot` or paginated `branch_workspace` | Uses existing tenant RLS and granular branch permissions. The retail endpoint owns its documented capacity limits. |
| Cash | `post_cash` or `branch_workspace(collect)` | The same uppercase receipt reference identifies retries. The ledger validates amount, agreement and caller scope. The app displays a receipt only after the server returns a ledger ID. |
| Customer records | `customers` and `archive_records` | The owner can create or archive/restore eligible records. The backend checks dependencies and records the reason. |
| Agreements | `schedule` and `complete_new_sale` | The schedule is calculated by the backend. The database creates the agreement and schedule transactionally. Existing unique device association prevents duplicate stocked-device sales. |
| Device records | Scoped workspace and selected `device_commands` fields | The response uses masked identifiers. The app requests no location or device management permissions. |
| Permanent release | `admin_device_release` | The migration checks current owner permissions, settlement, dispute status and a usable enrollment. The agreement lock serializes repeat requests. Only a verified receipt produces confirmed status. |
| Staff directory | `staff_list` | Owner-only staff list. Role and branch changes remain in the website. |

Requests use HTTPS and attach only the client publishable key and the active user's access token. Redirects are disabled for authenticated API calls. The refresh credential is encrypted with an Android Keystore-backed AES-GCM key. The app disables Android backups and protects Android screen capture. It clears local session state on sign-out and asks Supabase to revoke the current session. It reports when it cannot confirm server revocation. Financial data and drafts remain in memory, and the client never queues unconfirmed financial writes for background replay.

The release migration adds a function and execution grants. It does not alter business records when applied. A release command is dispatched only on an authorized request. The Android entry point serializes and checks repeat requests. The existing website release entry point retains its prior behavior, so a web request can still supersede an outstanding Android request. Staging deployment and verification must cover concurrent requests from both platforms.

## Verification

- The local web and database suite passed all 68 tests with `node --test --test-concurrency=1 tests/*.test.ts`. Acceptance applies the migration to a clean database, rejects release before settlement, checks retries and verifies receipt-backed status.
- The admin debug build passed all three Android unit tests. Android lint reported zero errors and four warnings about an application icon, backup rules and Kotlin extensions.
- The API 37 emulator installed the debug admin APK, staging admin APK and existing customer APK together. Both admin variants opened their sign-in screen. The debug sign-in accessibility hierarchy was also checked at a 900 × 1200 display override and at 1.6× text size on the phone layout.
- The management website built successfully and all 27 customer Android unit tests passed.
- The staging authentication health endpoint returned HTTP 200. Both exported APK checksums matched their generated manifests.
- Production signing inputs, authenticated synchronization tests and physical-device verification remain pending.

| Required scenario | Current evidence | Outstanding |
| --- | --- | --- |
| A. Website agreement appears in admin | Both clients use the same snapshot contract. Local acceptance creates records and reads them back. | Authenticated website-to-emulator test. |
| B. Admin agreement appears on website | Native stocked-device wizard uses the website transaction and schedule RPCs. Local acceptance covers those database calls. | Submit on staging Android and verify in website. |
| C. Admin cash appears on website and customer app | Native cash uses the shared ledger. Local acceptance covers posting, reversal, balance and borrower state. | Verify a staging cash entry in all three clients. |
| D. Website customer changes appear in admin | The native workspace refresh replaces the snapshot with current server records. | Edit a fictional customer and refresh Android. |
| E. Device release state agrees across clients | Local database test checks pending request reuse, rejection of anonymous admin access, and the confirmed receipt returned to both staff and borrower. | Apply the release migration to authorized staging and verify a managed test device. |
| F. Staff permission change is enforced | Existing database tests cover revocation and branch isolation. The app rechecks permissions through live RPCs. | Change a test staff assignment and exercise the affected native action. |
| G. Inventory integration disabled | Native app reads the existing setting and suppresses inventory and stocked-device agreement creation. | Manual sales require a backend guard against attaching pre-existing stock when integration is disabled. |
| H. Simultaneous admins | The database enforces unique payment references and exclusive device assignment. The new release RPC uses a row lock and returns the existing request on retry. | Run concurrent staging requests through the website and Android, particularly release. |

No hosted migration, payment, business record or remote device operation was executed during local development. The staged APK requires a staff test account with TOTP. Physical verification requires a managed test device and authorized test records.

## Next shared improvements

1. Make all website and Android release requests use the same guarded operation, then test request races and device recovery with an offline device.
2. Enforce inventory integration in the agreement transaction and add explicit manual device registration with no existing-stock assignment.
3. Add paginated server-side reporting with fixed-precision totals and a reconciliation workflow tied to immutable payment evidence.
4. Add assigned tasks and approvals with history based on existing events, then expose them through both clients.
5. Add secure receipt and certificate export, document review and scoped staff push delivery.

