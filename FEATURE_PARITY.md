# EMIGuard native app feature parity
Baseline: customer and native admin Android at commit 5db1d94ee286c9d5c1f3fe8bcc44304701152497 (web PR #18 merged). This is a source inventory, not a claim of live verification. Existing [admin 76-feature parity registry](android-admin/FEATURE_PARITY.md) is retained as the fuller web reference; historical native implementation claims are superseded by the observed active routes below. No live records, devices, payments or credentials were changed during Phase 0.

C = android-app/src/main/java/in/emiguard/portal/; A = android-admin/src/main/java/in/emiguard/admin/. I = present in source, unverified in this pass; G = gap; checkboxes mark only verified work.

## Customer screens, actions, roles, states and source

| Surface / role | Existing actions, fields and states to retain | Source / contract / status |
|---|---|---|
| Customer entry/auth | Session restore, email/password, signup, phone OTP availability/send/verify/change, error/loading/retry; verified account access | C CustomerActivity, PortalRepository, SessionCoordinator; Auth JWT and claim_customer_access; I / isolation gap |
| Password recovery | Recovery email, OTP, TOTP if required, reset password and logout; error/retry | C PasswordRecovery, PortalRepository; Auth recover/verify/user/factors/MFA; I |
| Retailer setup / AAL2 owner | Retailer login/TOTP, shop/branch, QR provisioning, input validation, download/retry | C RetailSetup, PortalRepository; members, shops, retailer RPC wrapper; I |
| Managed device activation | Agreement ID, raw/compact/enterprise/manual pairing input, camera activation QR, same-agreement guard, reuse prevention; expired/revoked/released/mismatch/offline/retry/account fallback | C CustomerActivity, EnrollmentState, QrScannerOverlay, SecureDpcStore, CustomerInvitation; exchange_enrollment_token, borrower_status_by_token; I/G |
| Customer Home | Four native destinations Home/Payments/My Device/Support; agreement selector, refresh, notification, due/balance/next EMI, overdue/hold/release, progress, asset details, quick UPI/schedule/history/support, scan/link, no agreement/loading/error/offline/stale, signout | C ui/EmiCustomerApp, EmiComponents, EmiFormat, DevicePresentation; customer_statement, customer_device_policy; I/G empty tabs, adaptive UI |
| Customer Payments | Segmented schedule/history, terms, agreement/receipt download, owner UPI QR/copy/payment intent, verify, manual payment instructions and refresh; no fabricated confirmation | C ui/EmiCustomerApp, EmiComponents, OwnerUpi; customer_document, customer_statement; I |
| Customer My Device | Asset/identity, verified policy, support/privacy, setup and emergency authorization, denied/revoked states | C ui/EmiCustomerApp, DevicePresentation, DeviceSetupScreen; customer_device_policy; I |
| Customer Support | Identity, merchant/GRO contacts, dial/mail, disputes/reports, diagnostics/retry, QR link, notifications/setup, theme, help/tutorial, public wallpaper/lost-device preview, logout | C ui/EmiCustomerApp, CustomerAssistance, ShivamBrand, CustomerActivity; customer_open_dispute; I |
| Permissions/setup | Required enrollment, notifications, validated connectivity, encryption/screen lock, background sync; optional camera/location/battery and corporate background-location status; settings-return/refresh/denied/unavailable | C ui/DeviceSetupScreen, DeviceHealthCollector, CustomerActivity, manifest; I |
| Camera QR scanner | Permission request/denied, Camera2 preview/decode/retry/dismiss, manual agreement code, invalid format; activation separately typed | C ui/QrScannerOverlay, CustomerInvitation, EnrollmentState; redeem_customer_qr_link/exchange_enrollment_token; I/G handset test |
| Corporate device home / employee | Private assignment identity/employee code/department/asset, company address/contact, sync/last confirmation/offline, permissions, recovery/authorized restore, public preview only | C ui/CorporateDeviceHome, CustomerActivity, DeviceSetupScreen; I |
| Consumer restricted view / current policy gates | Due/support/owner UPI QR, copy, verify/retry, emergency numbers and authorized restoration, offline/error; existing flags unchanged | C ui/EmiLockScreen, DevicePolicyEngine, DeviceControlManager, EmiguardFeatureFlags; I/G stale shop/UPI |
| Public corporate recovery | Company/asset/return address/support/emergency; no private employee address, existing recovery/consent | C ui/TheftModeScreen, ShivamBrand, CustomerActivity, DeviceLocationHelper; device_submit_recovery_location; I |
| Device Owner provisioning | Android Enterprise provisioning modes, compliance activity, device-admin receiver, authorized permission/status; existing profile/flags | C GetProvisioningModeActivity, AdminPolicyComplianceActivity, EmiguardDeviceAdminReceiver, manifests; I |
| QA-only spare handset | Hardware QA/test panel and device state, existing profile separation | C ui/QaHardwareHome, HardwareQaPanel; DpcQaIntegrationTest, DeviceCompatibilityTest; I |
| Legacy statement viewer | Existing offline JSON/statement link/import/validation | C MainActivity; I |
| Family Guard (separate feature) | Existing state/reporting and guards, not combined with EMI | C familyguard/FamilyGuardEngine, FamilyGuardRepository, FamilyGuardSyncService; I |
| Background sync / enrolled credential | Boot/wake/retry/backoff, heartbeat, poll, ack/state/restoration, capabilities/health, push, existing consented location, expire/renew/reissue/revoke, 401/403/42501/404 classes; no new policy behavior | C DeviceSyncJobService, SyncWakeService, SecureDpcStore, PortalRepository, FinancingProvider, DevicePolicyEngine, DeviceControlManager; I/G |

## API and access boundaries

| API/function group | Existing authorization and source |
|---|---|
| Auth: settings, password, SMS OTP & verify, signup, recover, refresh, logout, user/factors/challenge/verify, PUT user | Supabase Auth, C PortalRepository + SessionCoordinator + SecureDpcStore; AAL2 for retailer. |
| claim_customer_access, customer_statement, customer_device_policy, customer_document, customer_open_dispute, redeem_customer_qr_link | Customer JWT only; verified contact/ownership and one-use code; 20261223001600_confirm_invitation_owner.sql; C PortalRepository. |
| borrower_status_by_token, exchange_enrollment_token, renew_device_credential | Exact agreement credential, one-use invitation/renewable token, no staff privilege escalation. 20261223001900_enrollment_credential_lifecycle.sql and 20261224010600; C PortalRepository. |
| device_send_heartbeat, device_poll_commands, device_ack_command, device_report_command_state, device_report_location, device_report_health_by_token, device_report_capabilities_by_token, device_push, report_restoration, device_void_release_eligible, device_submit_recovery_location | Existing token/JWT access, command validation and acknowledgements; migration 20261222120000, 20261223001900, 20261224003000, 20261224010600, 20261224010700, 20261226032000; C PortalRepository. |
| Retailer members and existing named RPC wrapper | AAL2 owner; C RetailSetup, PortalRepository. |
| Manifest permissions | Internet, network, boot, wake lock, battery exemption, notifications, camera, coarse/fine location, vibrate; corporate overlay and Device Owner gates preserved. |

Customer test inventory: EmiFormatTest, DevicePresentationTest, DeviceSyncErrorTest, SyncWakeTest, EnrollmentStateTest, CustomerInvitationTest, WebsiteInvitationTest, PortalSessionLifecycleTest, OwnerUpiTest, DeviceCompatibilityTest, DevicePolicyEngineTest, DpcQaIntegrationTest, FamilyGuardEngineTest; androidTest PortalSmokeRunner. SQL tests enrollment-lifecycle.test.ts, phone-auth.test.ts, guarantors.test.ts, access.test.ts, acceptance.test.ts, device-financing.test.ts. Existing tests are evidence in repository, not verified anew or production handset evidence.

## Native admin baseline (customer first; no native admin edits published)

| Active surface / role | Existing actions/fields/states | Evidence / gaps |
|---|---|---|
| Sign-in, MFA, shop/branch selector | Email/password, TOTP factors/challenge, retry, missing config, membership/loading/error/logout | A MainActivity, AdminApi, AdminModel, AdminSession; Auth, members/my_branches |
| WORKSPACE (main route) | Shop/branch header, refresh/logout, overdue/due soon/locked KPIs, search name/phone/model/IMEI, All/Overdue/Due soon/Locked/Offline 48h filters, cards/detail/pay, empty/error/busy | A AdminWorkspaceUi, MainActivity, Workspace, AdminModel; retail_snapshot/branch_workspace read; G false status mapping/role UI |
| Payment sheet | Whole-rupee amount, Cash/UPI/Bank, optional reference, confirm, receipt alert | A AdminForms, MainActivity, AdminModel, AdminApi; post_cash/branch_workspace collect; G all methods posted cash, weak retry ref |
| Device action confirmation | Customer/model/suffix, due/balance, dial, collect, lock/unlock/ring/reminder/theft + reason and confirmation | A AdminWorkspaceUi, AdminForms, MainActivity; device events/checkIn/admin_device_release only; G mislabeled actions/status/release, masked-tail dial |
| NEW_SALE (only other root route) | Customer name/mobile/email; model/IMEI; price/deposit/tenure/monthly; submit/success/return | A AdminSaleWizard, AdminWorkspaceUi, MainActivity, Sale, AdminModel, AdminApi; schedule/complete_new_sale; G masked suffix match+fallback stock, ignored email/IMEI, server quote not reviewed, agreement ID falsely labeled QR |
| Latent native functions | Customer create/archive/restore, staff directory, history/check-in/release, backend pagination | A AdminModel, AdminApi, Workspace; /customers, archive_records, staff_list, device_commands, device_heartbeats, admin_device_release, branch_workspace; G no active UI |
| Web parity missing/incomplete | Dashboard trends/alerts, sales/users/stock lists/detail, filters/pagination, payments/history/receipts/reversal, reports/export, tasks/settings/team/branches, approvals, disputes, enrollment QR, cash close, return/void, data/archiving, corporate/super admin and role-specific operations | original 76-row matrix; existing backend only. Do not present fake capabilities. |

Admin roles: AAL2 staff, owner/cashier/inventory or branch job/permitted scopes. Server RLS appropriate roles stay authoritative, separate encrypted admin session/build ID. FinanceTest and AdminSessionTest cover helper/refresh behavior, not end-to-end routes or finance/device writes. Native admin CI must be added separately; existing Android job verifies customer app.

## Priorities and verification tracker

- [ ] C1 Session isolation across account change, preserving same-session single-flight refresh; regression test.
- [ ] C2 Credential recovery: persist successful exchange before transient status failure, scope assignment/profile caches, never reuse consumed QR or broaden privileges; test loss and reassignment.
- [ ] C3 Statement/policy partial sync, distinguish stale/unknown, preserve only same-account data, rethrow cancellation and last-confirmed vs last-attempt status.
- [ ] C4 Native customer UI: preserve all existing routes/actions/states, readable gradient/compact native design, theme/navigation/accessibility/adaptive spacing/empty states. No public private profile exposure or additional permissions.
- [ ] C5 QR/accessibility/large font/offline/physical device smoke tests; no live QR or device command testing.
- [x] C6 Customer debug APK, unit tests, lint, token lint, build; physical/staging verification stays open.
- [ ] A1 Native admin after customer verification: explicit IDs, verified payment types/amounts/retry, role-gated controls, server schedule review and accurate QR/commands; no change of financial or enrollment rules without approval.
- [ ] A2 Complete supported admin destinations and backend contracts, verify native UI parity against full feature registry; no placeholder data or unimplemented controls labeled functional.
- [ ] A3 Native admin CI unit tests, lint, debug APK, device QA separate. Production signing/distribution requires explicit authorization.

### Customer implementation checkpoint — source changes and local verification

- C1–C3: same-session refresh generation isolation, durable encrypted token/session updates, retained single-use exchange result, validated agreement/balance, scoped assignment display cache, partial statement/policy error handling. Added regression tests for auth replacement, late response and snapshot replacement; Android runner pending.
- C4: native compact/adaptive customer controls, accessible navigation, wrapping labels, 48dp targets, scroll-safe sheets, permission setup and corporate profile cards, honest no-agreement state. Existing System/Light/Dark preserved; added Ocean/Editorial from shared generated tokens. No restriction flags or permissions changed.
- C5: scanner keeps distinct QR parsers/manual path, supported preview size, bounds allocations and decode cadence, rejects wrong customer QR and stale capture callbacks. New size tests pending Android runner. Actual sensor rotation/Redmi scanning still requires physical device QA.
- Local verification: token lint, TypeScript and all 143 JS/DB tests passed. Gradle wrapper download unavailable locally; customer APK/Android compilation/lint/unit tests must pass CI. No physical screenshot, signed production APK, live QR, payment or device-command tests claimed.

### Customer verification checkpoint
Customer commit d628573a44d8937f9db7cf466e63538a2d6d2a32 (PR #19) passed CI 51970411798: web/database tests, customer Android unit tests, lint and debug APK assembly. This verifies compilation/tests, not physical-device UX or live activation. Token generation and local 143 JS/DB tests also passed. C1–C5 source improvements compiled; handset camera, authenticated routing, TalkBack and actual offline/enrollment recovery remain explicit QA gates.

### Native admin implementation checkpoint (CI pending)
- Actual role-aware native sections and selected-record detail tabs; summary, Users/customer create/archive, agreements/sales, inventory register and masked identifiers, payments/history, loaded-record reports, staff list and appearance/workspace selection. Standalone cash sales are read-only; they are not merged into EMI ledger or treated as financed agreements.
- Exact explicit customer and stock IDs; full phone lookup and optional IMEI exact server preflight before quote and create; no masked-suffix assignment or substitute stock; actual schedule and explicit acceptance/signatory, server-created agreement ID accurately labeled.
- Actual cash/UPI/bank shop posting (verified already received only), branch cash-only; exact paise, stable reference and confirmed receipt, no fictitious provider result. Device status and history from enrolled check-in and command entries, settlement release only with returned server eligibility and owner confirmation; no false lock/unlock or unsupported command result.
- Owner Enrollment QR separate from device status; server-issued one-use pairing and customer invitations, local QR generation with same ZXing version as customer app, strict payload validation, ephemeral result and FLAG_SECURE. No real invitations generated in development.
- Canonical token generator outputs admin theme palette; System, Light, Dark, Ocean, Editorial with contrast-aware content colors. New native admin CI job builds the independent debug package through existing script and uploads checksummed APK/test/lint reports.
- Gaps still open: full web parity for advanced reports/export, staff role and branch mutations, disputes/guarantors, manual/ad-hoc and multi-item cash sales, reversals, returns/void, corporate policy actions, super-admin and data management. Do not advertise these as native-complete until an authorized existing backend contract and regression evidence are wired. Real handset and authenticated staging QA remain unverified.

### Native admin follow-up checkpoint
Initial native admin commit 501039ba63ecb4b79849c81373adb21d9edb95ed passed the dedicated admin Android unit-test/lint/debug-assembly job in CI 51971716225, with checksum/report/debug artifact uploaded. Customer Android build also passed. No live account/payment/device operations or physical handset test performed.

The follow-up adds owner-only staff access grant/change/remove through existing verified-account set_staff RPC, authorized loaded-ledger CSV export via Android user-selected save location with spreadsheet formula escaping, and owner-only dispute creation/resolution against actual case records and existing RLS rules (cashiers can view). Added contract tests for exact customer/device matching and correct branch/shop payment RPC routing. These follow-up UI and API paths require their own CI compilation/tests and authenticated staging exercise; no production state was changed. Advanced native gaps remaining: guarantor workflow, multi-item and ad-hoc cash sales, reversals, returns/voids, cash close, branch permission editing, corporate policy/remote controls, super-admin and full data administration. Do not represent these as implemented merely because web routes exist.

### Integrated verification and cash-sale ledger follow-up
CI 51972224012 passed both native test/lint/debug APK jobs and web/database CI for commit 191900ffa55bdb74d115f9a4a6a7000504abc2e9. Debug artifacts are fixture-configured, not production releases.

This follow-up adds actual standalone cash-sale history, exact sale payment collection and owner-only compensating reversal through the existing post_sale_payment RPC using the authorized retail snapshot. No money moves and no existing record is edited or deleted; server ledger, role and uniqueness checks remain authoritative. Client guards reject noncash/financed or closed-return sale records, another sale's receipt, already-reversed entries, unsupported branches and overpayment. Confirmation, stable reference, unknown outcome and refresh behavior are explicit. New contract tests and CI verification are required for this commit. EMI reversal, cash-sale creation/return, cash close, guarantors, branch/corporate/super-admin and full staging/handset QA remain open.

### Admin sign-in connectivity follow-up
CI 51973404775 passed both Android unit/lint/debug APK builds and web/database CI for commit de22951b6123c675759f424eaa4e82c93215e42d. The fixture-configured CI APK cannot connect to an actual shop; it is not the client installer. The separately labeled connected QA build is non-debuggable, uses a distinct application ID and test signing key, receives only the same public app backend origin and publishable key used by the existing web deployment, and checks the read-only public authentication settings endpoint before build. No production signing, release, login or operational write is performed. A connected QA APK may access real shop records once an authorized user signs in; actual operational actions should not be used for testing. Fixture builds now explain configuration unavailability without attempting a login; runtime DNS, server timeout and TLS errors receive distinct instructions. Connected QA and authenticated handset smoke tests must be verified independently.

### Production packaging request
The existing production readiness report documents separate production infrastructure, signing, Firebase and QA gates. These remain enforced. Introduced a dedicated production artifact workflow to attempt both signed APK/AAB builds using protected existing repository configuration; it rejects fixture/staging origins, validates public endpoint reachability without a staff session, requires separate admin signing material, verifies the release manifest/package/signature, and never falls back to debug signing. Customer production version becomes 0.26.0 (version code 26), with production restrictions still disabled. CI preflight and release build results determine if production files can be delivered; this does not remove outstanding staging/account/device compatibility and advanced native parity gates.

### Production backend portability checkpoint

- Canonical API origin/public key configuration now works for the web and both Android local build configurations, with backwards-compatible legacy environment variables. Both web build configurations and the full 147-test regression suite passed with synthetic local fixtures.
- Existing native connected QA compilation, lint and unit tests passed; its endpoint was the explicitly separate staging backend. No live customer/device actions were executed.
- A separately provisioned production environment, its actual migrations and service integrations, permanent admin release signing, production APK/AAB pipeline and real handset validation remain required. No production data or credentials are embedded in the apps. See [PostgreSQL portability](docs/architecture/POSTGRES_PORTABILITY.md).

### Safety Guard company-owned enterprise recovery

- Separate corporate recovery module and CI profile; no retail EMI activation. New per-device preparation and independent owner approval RPCs require AAL2, current corporate assignment, employee notice acceptance, distinct company recovery IDs and explicit ownership confirmation. No initial configuration or account credentials. Device credentials and company scope are independently checked on policy retrieval.
- Authorized corporate-device reconciliation and truthful status reporting, fail-safe unsupported/error states, existing policy removal on permanent release, and a stale/offline review warning; hardware reset is not guaranteed blocked. No live migration, activation or deployment during development verification.
- [Corporate enterprise recovery architecture and handoff](docs/architecture/SAFETY_GUARD_ENTERPRISE_RECOVERY.md). Actual dedicated recovery accounts, independently authorized reviewer, development schema setup, and physical-device recovery/release approval and verification remain deployment prerequisites.

### Multi-brand corporate dynamic policy pass

- Capability inspector and reversible control reconciliation are separated from retail; debug variant cannot activate actual restrictions. Organization defaults or full device override require opt-in, verified employee assignment and notice, and owner MFA. All pre-existing policy rows remain disabled for the new engine. Per-control OS evidence is stored via existing JSON capability API.
- Categorized company controls, unsupported network/OEM/provider actions labelled, and configurable offline review (no automatic tamper conclusion or release). Corporate FRP remains independently approved per assignment and API/GMS-gated.
- Signed original development variant uses only the selected development project with all real controls disabled. Separate corporate production artifacts require approved production origin, signing and Firebase; no debug fallback/publication.
- Physical handset/device-specific tests, recovery accounts and independent approval, real production configuration remain outstanding. See [corporate recovery and supported feature checklist](docs/architecture/SAFETY_GUARD_ENTERPRISE_RECOVERY.md).
