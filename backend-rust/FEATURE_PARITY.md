# Feature parity and PostgreSQL migration plan

This is a first verified build candidate. A compatibility route preserving an API does not establish independent reproduction or live QA.

| Existing module / behaviour | Preservation boundary | Independent production acceptance |
| --- | --- | --- |
| Account sign-in, email/password, reset, MFA, refresh, claims | Auth provider adapter; no custom password database | New provider, valid issuer/JWKS, login, refresh, MFA, revocation, verified identity IDs |
| Retail dashboard and customer/account overview | Existing retail_snapshot/borrower functions, typed snapshot endpoint | Authorized shop/branch, denied foreign tenant, consistent pagination |
| Inventory, IMEI/serial dedup, sale and POS | Existing SQL migrations and RPCs | Transactional inventory reservation, duplicate prevents sale, wrong-sale void |
| Money, revenue, installments, receipts, payment reversal, cash sale and dispute | Exact integer paise and existing SQL RPCs, typed cash endpoint | Reconcile totals, idempotency/retry, role/MFA and concurrent writes |
| Device enrollment, pairing, sync, recovery, command lifecycle and release | Enrolled-device token + existing PostgreSQL RPCs; no change in permissions | Android real-device QA and approved corporate policy guard; no new EMI restrictions |
| Corporate asset and employee directory, company policies, enterprise FRP, notices, device capability and offline review | Existing opt-in corporate SQL and Android; compatibility data path | Company-only role controls, verified employee notice, approval, disable and release |
| KYC, private docs, signatures and receipts | Storage adapter and existing ownership policies | Object migration, hashes, signed URL origin, cross-tenant denies |
| Admin roles, super-admin, company approval, branches, export, audit | Existing authorized RPC contract | Role revocation, audit immutability, cross-shop/cross-branch tests |
| Customer/guarantor and Family Guard | Existing Auth and scoped RPCs | Borrower/guarantor/account identity & consent; no public exposure |
| FCM, payment gateway, restore signing and integration health | Existing edge handler adapter, auth/signatures unchanged | Server-only keys, provider authorization, delivery/reconciliation and recovery |
| Live updates | Compatible realtime WebSocket relay | Real subscriptions, reconnect/backoff, tenant filtering, protocol match |

## Phases

1. **Compatibility first:** deploy the Rust adapter behind an isolated API origin, verify current contract tests and explicit tenant/role checks end to end. Use existing data adapter rather than breaking the apps. Local HTTP/WS and PostgreSQL role/readiness tests run on CI fixtures only; they do not exercise real business writes.
2. **PostgreSQL portability:** provision supported PostgreSQL, private network, encryption, backups, RLS, compatible identity/storage/realtime/data services; apply canonical migrations to an empty isolated target without fixture records. Reconcile extensions, Auth user identities, JWT issuer/audience, signed URLs, FCM and server integrations. Separate readiness/authenticator roles; no service-role credential in a client. Restore tests and operational controls before real data.
3. **Native service growth:** optional typed Rust snapshot/cash routes execute audited canonical SQL transactions under verified role and transaction-local claims. Extend module by module after explicit parity tests; no direct authentication or business-rule reimplementation shortcuts. Keep compatibility routes during migration. Add worker/outbox consumers only after retry/idempotency/locking and audit tests against actual PostgreSQL.
4. **Release:** verify 8,000-device target independently from concurrent sessions, run representative steady and burst load tests with synthetic isolated fixtures, test failover/backup restoration, then authorize production origin cutover. Never copy or overwrite development data, signing secrets or customer tokens without an explicit plan.

## Native module inventory checkpoint

The catalog contains 223 client-granted named Rust RPC wrappers across 11 domain modules; 300 prepared SQL argument variants passed against the no-seed migrated PGlite schema. Actual authorization, transaction-local role/claims, raw JSON binding, anonymous enrolled-device token checks and cross-tenant rejections are tested through representative real PostgreSQL CI fixtures. This is not an execution claim for every live financial or remote-device command. Four internal provider-worker RPCs remain service-only, not exposed to client dispatch. The generated catalog is also a versioned API inventory and migration compatibility test. Direct table filtering/relations and standalone Auth, storage, provider workers and realtime server are still adapter boundaries, not dummy Rust endpoints.

The 17 concrete client table schemas and actual authenticated column grants are catalogued from the same no-seed migration chain; a Rust-native structured query endpoint implements bounded selection, RLS-scoped filters, and deterministic key ordering. Tests verify private columns and SQL injection-shaped filter values fail closed or are bound as data. Generic writes and PostgREST relationship embeddings are kept on the compatible adapter until explicit contracts and tests are added.

CI now additionally provisions a second disposable PostgreSQL database in the PostgreSQL 17 service, applies the full no-seed canonical migration chain with minimal compatibility auth/storage stubs, and checks function signatures, role grants, private-column permissions, RLS and zero business/active policy rows. This tests genuine PostgreSQL SQL compatibility, but is not a deployed independent Auth/storage/realtime/cron stack or actual financial/device production QA.
