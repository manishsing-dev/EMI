# EmiLock implementation checkpoint

The four pending migrations were applied to EmiLock through the signed-in Supabase SQL Editor. The same transaction ran the rollback-only staging SQL fixture and recorded all four versions. The first authenticated staging sale is the next acceptance gate. The workspace is a source directory without Git metadata.

| Area | Recorded status |
| --- | --- |
| Foundation | Staging Auth responds. Financial documents, customer statement and cash posting routes are exposed and deny anonymous requests. |
| Staff identity | Owner, cashier and clerk flows have local coverage. Real owner MFA, branch authorization, reviewer and platform roles need verification or implementation. |
| Customers and KYC | Customer creation works locally. Private storage migration is present. Live Storage, review, scanning and retention are pending. |
| Inventory | Serial-based stock and sale assignment have local coverage. Master data, additional identifiers and returns are pending. |
| EMI engine | Reference calculation, reducing balance, zero interest and rounding tested locally. |
| Agreements and ledger | Local sale and payment tested. Cash posting now has a retry-safe RPC and exact decimal input. Issued records and cash retry migrations plus the authenticated staging sale are pending. |
| Collections and reporting | Due and overdue queues, disputes, cash reports and CSV exist. The pending hold migration blocks new cash collection while a dispute is open. Staging verification, reconciliation and operational coverage remain open. |
| Customer web and Android | The existing Android module now has a native customer sign-in and statement screen with a configurable Supabase origin. The staff app links and removes verified customer account access. Local SQL checks cover scoped statement reads and access removal. Hosted migration, real login, device installation and financial synchronization still need verification. The customer web viewer remains offline. |
| Later capabilities | Payment provider, notifications, device provider simulator, and platform administration remain open. |

## QA commands

- `npm test` runs unit and embedded PostgreSQL tests.
- `npm run test:browser` exercises browser workflows and reuses the rollback-only staging SQL fixture in embedded PostgreSQL.
- `npm run build:staging` compiles the connected web app.
- `npm run test:live` checks the staging host and fails if the records resource is unavailable. Its browser portion uses the local staging preview.
- `gradle -p android-app assembleDebug` builds the Android debug app with Gradle 8.13 and the Android SDK.

## Resume here

Complete first-owner verification and MFA privately at `http://localhost:3000/`. The dashboard check confirmed one active invitation, no verified invited identity, no owner membership and zero agreements. Then perform the fictional sale, payment retry, reversal, dispute hold and payoff in the browser on project `zemqoiraiiuchmfukirf`. Link a verified test customer and follow [Android installation and QA](ANDROID_INSTALLATION_GUIDE.md). Record observed evidence in the existing Notion tracker.
