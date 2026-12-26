# EMIGuard Admin Android

Native Kotlin and Jetpack Compose application for staff. The independent Gradle project uses the customer project's checked-in Gradle wrapper and has its own application IDs, session storage and signing inputs.

## Build and install

Use Node 24, JDK 17 and Android SDK 36. Run these commands from the repository root.

```sh
node scripts/build-admin-android.mjs debug
node scripts/build-admin-android.mjs staging
node scripts/build-admin-android.mjs release
```

Each successful command writes the corresponding package, checksum and report to `dist-android/admin/<variant>/`. The debug build also runs Android unit tests and lint. Set the following environment variables before starting the corresponding build.

| Variant | Application ID | Backend inputs | Signing |
| --- | --- | --- | --- |
| Debug | `in.emiguard.admin.dev` | `EMIGUARD_ADMIN_DEVELOPMENT_URL` and `EMIGUARD_ADMIN_DEVELOPMENT_KEY`, or the ignored root `.env.local` | Android debug key |
| Staging | `in.emiguard.admin.staging` | `EMIGUARD_ADMIN_STAGING_URL` and `EMIGUARD_ADMIN_STAGING_KEY` | Android debug key |
| Release | `in.emiguard.admin` | `EMIGUARD_ADMIN_PRODUCTION_URL` and `EMIGUARD_ADMIN_PRODUCTION_KEY` | `EMIGUARD_ADMIN_KEYSTORE`, `EMIGUARD_ADMIN_STORE_PASSWORD`, `EMIGUARD_ADMIN_KEY_ALIAS` and `EMIGUARD_ADMIN_KEY_PASSWORD` |

The backend URL must be an HTTPS origin. The APK configuration uses only the Supabase publishable key. Install the debug APK on an API 26+ device with `adb install -r dist-android/admin/debug/EMIGuard-Admin-debug.apk`. Staff should complete account activation and TOTP enrollment through the management website. Then sign in using the same staff email, password and authenticator. Existing customer installations use a separate package.

## Release notes

The initial release includes a shop and branch workspace selector, portfolio overview, agreement search and combined filters, cash collection with the existing ledger reference, stored repayment schedules, customer search and creation, customer archive and restore, stocked-device agreement creation, masked device records, command history, a derived task centre, daily net collections and a read-only staff directory.

The portfolio refreshes on demand and after supported writes. Data stays in memory during the session. The last successful synchronization time remains visible if a refresh fails. The app uses the website for account recovery and initial TOTP enrollment.

The device release screen uses a new additive database function. Deploy the migration through the authorized database release process to enable it in a hosted environment. It returns existing pending requests on retry and uses the device receipt as confirmation. The app currently supports settled agreements through this workflow. Cancellation, void, return and replacement decisions remain in the website workflows.

The [feature parity matrix](FEATURE_PARITY.md) tracks implementation and gaps for each baseline feature. The [integration and verification report](INTEGRATION.md) documents the backend contracts and test evidence.

## Native UI and correctness refresh

The native workspace now has role-scoped overview, customers, sales, stock, payments and settings/report views, agreement summary/installment/receipt/device-history and separate owner invitation panels, explicit inventory selection and server identity preflight, confirmation of the returned finance schedule, and accessible native sheets. For shop members only, the cash/UPI/bank receipt methods use the existing correct ledger RPC; branch collection remains cash only. Device history and release status report what the server confirms. Unsupported live commands are not presented as successful. Debug CI uses a fixture backend; it is not a configured production APK. See the root FEATURE_PARITY.md for tested scope and outstanding advanced native modules.

The More section additionally exposes owner-only management of verified staff roles, the authorized dispute register and owner-only case write workflows, and shop-level loaded ledger export to a user-selected CSV file. These pathways follow the existing backend role and RLS checks; confirm the applicable staged deployment has the required migrations before real use.

### Connected QA (owner testing only)
The CI fixture debug APK is intentionally offline and cannot authenticate a real staff account. The connected QA artifact from a push on the established gpt branch uses the same public app URL and publishable configuration as the web deployment. Before building CI checks the anonymous authentication settings endpoint without a staff login or database write. Run `node scripts/build-admin-android.mjs connectedQa` locally with `EMIGUARD_ADMIN_CONNECTED_QA_URL` and `EMIGUARD_ADMIN_CONNECTED_QA_KEY`. It uses a separate `in.emiguard.admin.qa` application ID, version 0.3.2, non-debuggable manifest, the CI test signing key and explicit QA label. This is not the production signed release; avoid executing real operational actions when testing. If CI generates a different test signing key, install the QA package cleanly (not the customer or production admin app). No service-role key or signing secret enters the APK.

## Production artifact workflow
The production artifact workflow runs independently from the connected QA path, using the approved distinct `EMIGUARD_PRODUCTION_ORIGIN`, only a production publishable key, and existing separate admin signing credentials stored in GitHub Actions secrets. The existing customer signing credentials are used only by the customer job. It refuses documented staging/CI origins, checks anonymous endpoint reachability, builds non-debuggable release APK/AAB, runs release tests and lint, verifies package/signature and records checksums. It uploads artifacts only; no Play rollout, GitHub Release, database migration, or device change is performed. A passing build does not establish authenticated phone QA, full native feature parity, or legal/commercial release approval.
