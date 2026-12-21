# EmiLock staging

The [EmiLock project](https://supabase.com/dashboard/project/zemqoiraiiuchmfukirf) is in Mumbai. Four migrations were previously verified on staging. The fifth migration, `20261220161000_private_records.sql`, exists locally. Staging PostgREST returns `PGRST205` for `financial_documents`. Inspect remote migration history and schema with an authenticated administrator connection to distinguish a missing migration from an API schema issue. Use fictional records for staging QA.

## Run the connected web app

1. Use Node 24 and npm ci. The ignored .env.local on this machine contains the project URL and a publishable key. For another machine, use .env.example and the [project settings](https://supabase.com/dashboard/project/zemqoiraiiuchmfukirf/settings/api-keys). Never use a secret key or a service-role key in a Vite variable.
2. Run `npm run build:staging`, then `npm run preview:staging`. Open [the staff app](http://localhost:3000/) on this machine. Use this exact origin for email callbacks. Production hosting needs a separate project, trusted HTTPS redirects, SMTP, rate limits and a server-side session policy.
3. Choose Create staff account. Enter the invited address and set a private password. Open the verification link in the same browser. Complete authenticator enrollment and verification. Existing verified users can sign in instead.
4. Shivam Electronics has a Main branch. The designated owner can claim the single-use invitation through December 27, 2026 at 16:03 UTC. The server checks the verified account email and AAL2 before assigning membership. No email addresses are compiled into the client. Additional staff need an owner to assign a role under Settings. Open registration alone grants no access to shop records. Review signup restrictions and SMTP before inviting outside accounts.
5. For a new environment only, the operator may use supabase/provision-owner.sql for a preverified owner. Do not rerun it for the existing shop. Never upload the browser demo seed.

## Migration checks

Use supabase/preflight.sql to check a target before work. Read remote migration history and compare version IDs. Back up populated staging before a schema change. Never reset the linked database. If a migration fails, keep access closed while preparing a forward repair or a restore in an isolated project.

Apply the records, cash retry and dispute hold migrations in version order before serving the updated staff build. Open disputes, including existing unresolved disputes, pause new payments. Receipt retries and authorized reversals remain available. Run `npm run test:live` with the staging preview running. The rollback fixture in `tests/staging.sql` checks tenant isolation, KYC path authorization, issued documents, payment retries, holds, reversals and payoff using synthetic JWT claims. Use it only against disposable QA or staging. Verify real owner MFA, file upload and retrieval, concurrent posting and the full sale separately through the connected browser.

## Access boundaries

- Each account signs in with email and password and verifies an authenticator code. The password recovery flow uses PKCE and the originating browser. Only the temporary verifier is shared across tabs. Session tokens use tab storage. The UI signs out after 15 minutes without activity. Enforce separate server-side session limits and short token lifetimes before launch.
- Membership comes from Postgres. The owner manages sales, customer profiles, cash, reversals, disputes and staff. Cashiers can read shop records and add cash entries. Clerks only see inventory and can add stock. Roles currently cover all branches. Shop switching discards the previous dashboard. Membership is checked on focus and every minute. Database policies check access on each request. See [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security).
- The snapshot function runs with caller permissions and returns only identifier suffixes. It fails rather than silently truncating financial totals above 3,000 customers or devices, 20,000 installments, 10,000 cash entries or 2,000 disputes per shop. Replace with paginated reads and server totals before exceeding these limits.
- Successful record changes are audited. The audit does not capture denied requests. Review gateway logging, session revocation, authorization monitoring, retention and restoration before pilot.
- Customer web and Android remain offline demo viewers. No customer Auth, live checkout, device control, private KYC storage or legally signed agreement flow is enabled.

## Evidence and hosted acceptance

Run `npm test` for embedded PostgreSQL with simulated Auth users, roles and JWT claims. Run `npm run test:browser` for the Supabase JS SDK in Edge with intercepted HTTP and simulated authentication. The test applies the migration files in order to a fresh embedded PostgreSQL database, provisions an owner, rejects bad credentials and invalid MFA codes, exercises the recovery callback and checks real database writes under role policies. The separate demo workflow also runs. These tests do not verify email delivery, hosted Auth or PostgREST.

In EmiLock, use two test shops and distinct verified accounts. Test authenticator setup and challenge, reset link delivery and password change, blocked accounts, owner-only staff changes, switching shops, branch selection, direct cross-shop rejection, clerk restrictions, cash receipts, simultaneous payments and membership revocation. Confirm that raw phones and serials are unavailable through the Data API. Check audit rows and logout after each test. Record the project reference, migration versions and results without tokens or personal information.

