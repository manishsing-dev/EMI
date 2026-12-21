# EMIGuard

The default staff app uses Supabase Auth and PostgreSQL. The local staging build connects to EmiLock in Mumbai. [Open the app](http://localhost:3000/) or follow the [setup and verification guide](docs/SUPABASE.md). Hosted SQL and unauthenticated API checks passed. Owner enrollment and successful live MFA still need verification. [Preview staff sign-in](docs/staff-login.png).

## Local demo

This is a fictional, single-browser workspace. Use only synthetic data. It has no live provider, online payments or device control. Local storage can be read or edited by the browser owner. The owner identity and PostgreSQL auth shim are fixtures, never production authentication.

## Try it

Use Node 24. Run `npm ci` once, then `npm run demo`. Visit the printed URL in one tab. Keep the same origin to retain your data. PGlite seeds a shop, two branches, customers, inventory and agreements on first use. Clearing site data erases local changes.

1. Use Customers and Inventory to add fictional records, or use existing ones.
2. Choose New sale. Review the sample ₹20,000 price, ₹5,000 down, 12% flat rate and six months. Expect six installments of ₹2,650 and ₹20,900 total including the deposit. Fees are split across the schedule. Interest is charged on price less deposit. The last installment absorbs rounding.
3. Type the displayed name and confirm the simulated acceptance and handover. Print a copy or export the demo JSON statement. Typed names and browser printing are demo features.
4. In Collections, record a partial cash installment with a unique reference. View the receipt and reverse it with a reason if needed. Cash goes to the earliest unpaid installment. Collection totals exclude down payments. The report shows down payments separately.
5. Click a customer name in Agreements to review their schedule, open a dispute, or record a resolution. The staff interface pauses new collections while a dispute is open. The hosted hold migration also enforces the pause in PostgreSQL.
6. Open `/customer-web/` on the same server or use the Android viewer. Select the exported file. Statements are unverified snapshots. Export a fresh copy after a payment. Closing a statement does not remove its file.

## Development

- `npm test` runs SQL tests with local PostgreSQL via PGlite. The tests substitute demo roles and auth.uid().
- `npm run build` type-checks and bundles both web entry points. Vite may report third-party bundler warnings for PGlite and Lucide.
- `node tests/browser.mjs` runs an isolated Edge session with Playwright against Vite and writes dashboard screenshots to docs.
- Open android-app in Android Studio or run `gradle assembleDebug` there with Gradle 8.13, JDK 17 and Android SDK 36. Output is build/outputs/apk/debug/EMIGuard-debug.apk. No Gradle wrapper is included.
- The demo loads only the original core SQL migration. The Supabase staff app requires all migrations. Never run the demo bootstrap or seed on Supabase.

## Requirements review

| ID | Implemented locally | Remaining before launch |
| --- | --- | --- |
| R01 | Supabase login and recovery, TOTP, shop selection, owner provisioning script, staff management, role policies and write audit | Hosted verification, branch authorization, customer isolation, denial auditing and real multi-session tests |
| R02 | Name, masked phone, contact consent timestamp | Private photo and document workflow, verification, purpose versioning, retention |
| R03 | Serial-based stock, one assignment per device | IMEI and dual SIM checks, barcode, protected identifiers, returns and handover evidence |
| R04 | Flat and reducing quote, schedule trigger, typed demo acceptance and print | Saved drafts, server-approved deposits, frozen quote evidence, private signed PDFs, disclosures |
| R05 | Cash references, balance check, append-only entries, compensating reversals, derived allocations and printable receipts | Persistent allocation records, approval separation, actual concurrent transaction tests, gateway webhooks, reconciliation and immutable documents |
| R06 | Offline Android and browser statement viewers, retailer dispute workflow | Customer login, sync, customer dispute submission, checkout, support, privacy controls and localization |
| R07–08 | Simulation labels only, no device effects | Provider simulator events, timeout and release workflows, written eligibility, lender, privacy, legal and store reviews |
| R09–10 | Branch totals, chart, CSV ledger | Date filters, opt-in notifications, platform operations, subscriptions and branding |

See [desktop](docs/dashboard-1440.png), [tablet](docs/dashboard-768.png) and [phone](docs/dashboard-390.png). The prototype is not ready for real customer records, funds or deployment.

