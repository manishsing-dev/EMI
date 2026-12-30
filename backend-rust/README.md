# EMIGuard Rust + PostgreSQL backend

**Status:** independently buildable backend foundation; current client API is preserved through the compatibility boundary. Native PostgreSQL access is deliberately opt-in for two typed, audited domain operations. This is not a claim that Auth, object storage, push, payment integrations and every database RPC have already been reimplemented in Rust.

## Architecture

Use a **modular monolith** before introducing distributed services. PostgreSQL remains the authoritative store for identity membership, tenants, device/asset lifecycle, audit, inventory, repayments and exact integer-paise financial transactions. Reuse the existing SQL/RLS/functions rather than recreate business rules. Rust uses asynchronous Axum/Tokio, a bounded SQLx pool, bounded HTTP and realtime adapters, and typed domain entry points.

```
Web admin / customer / native Android
                │
          TLS / public ingress
                │
        EMIGuard Rust backend
   ┌────────────┴────────────────┐
   │ existing versioned routes   │ typed domain API
   │ auth / REST / storage / WS   │ (snapshot / cash)
   │ Edge service adapters       │
   └────────────┬────────────────┘
         Auth + PostgREST       validated JWT
    current or self-hosted      PostgreSQL transaction
               └────────────┬───────────┘
                     PostgreSQL / RLS
             canonical SQL migration lineage
```

### Module boundaries

- `config.rs`: explicit origins and deployment environment, safe TLS, bounded connection/concurrency settings; no credentials logged or embedded.
- `http.rs`: fixed-origin compatibility gateway, body limits and load shedding, per-origin CORS, no redirects/retries, explicit header pass-through. Authentication remains authoritative at the upstream service; clients cannot select an upstream or supply a service credential from the gateway.
- `realtime.rs`: bounded authorized-origin WebSocket bridge; forwards Phoenix messages without modifying business data.
- `database.rs`: least-privilege PostgreSQL readiness connection; validates presence of critical existing contracts. No automatic fake data, schema migrations or unrestricted tenant queries.
- `domain.rs`: optional direct PostgreSQL adapter. Verify signed asymmetric JWT against explicitly configured issuer/audience/public JWKS, allow only authenticated role, set claims and ROLE transaction-locally. Snapshot and cash write call the canonical SQL functions; no invented EMI calculations or SQL interpolation. Keep bridge mode until real target parity and identity/revocation tests pass.

### API contract

Existing clients retain these paths and errors:

| Route family | Current implementation |
| --- | --- |
| `/auth/v1/*` | GoTrue/Auth compatible upstream: email/password, recovery, OTP, MFA, refresh, logout |
| `/rest/v1/*` | PostgREST-compatible upstream: direct tables and named RPCs, preserving filters, range, RLS and existing permissions |
| `/storage/v1/*` | Compatible object-storage API, private bucket authorization and existing signed links |
| `/functions/v1/*` | Existing integration handlers: restore signing, push, health, payment webhook signature and idempotency |
| `/realtime/v1/websocket` | WebSocket bridge, fixed upstream |
| `GET /healthz` | Process liveness, no tenant data |
| `GET /readyz` | PostgreSQL connectivity and critical SQL function readiness |
| `GET /api/v1/workspaces/{shop}/snapshot` | Typed workspace snapshot; bridge by default; optional native PostgreSQL adapter |
| `POST /api/v1/workspaces/{shop}/payments/cash` | Typed integer-paise cash posting, existing reference and transactional RPC; bridge by default; optional native PostgreSQL adapter |

Typed payment request: `{"loan":"<UUID>","amount_paise":12345,"reference":"<unique receipt reference>"}`. This is a request schema only, never a seeded payment. Underlying database enforces member roles, MFA, branch scope, loan state, idempotency and ledger accounting. The service will not retry money writes. A timeout is **unverified outcome**; refresh the ledger by reference before retrying.

## Running and deployment

```sh
cd backend-rust
cargo test --locked --all-targets
cargo clippy --locked --all-targets -- -D warnings
cargo build --locked --release
```

Supply environment variables through the deployment secret manager (see `deploy/.env.example`). In production all client traffic must reach the service through HTTPS ingress; configure explicit web origins. Both upstream and PostgreSQL endpoints must be distinct from the existing development project. PostgreSQL TLS uses full certificate verification. `deploy/roles.sql` contains least-privilege operator instructions; set login passwords privately, not in the repo. Set `EMI_DOMAIN_MODE=bridge` initially; direct native mode additionally requires a separate `NOINHERIT` database authenticator login, documented public JWKS, issuer and audience. JWT key rotation must be coordinated; unknown key IDs fail closed. No production secrets are in Git and readiness does not run migrations.

The container runs as a non-root user. Configure a read-only root filesystem, network restrictions for the configured upstream and database hosts, request and connection timeouts, response size/storage quotas, TLS termination, secrets, and rate limiting at your ingress. Existing auth service rate limits remain enabled. Never expose PostgreSQL or service-role keys directly to browsers or Android. Health endpoints are suitable for orchestration, not proof of every service's availability.

## 8,000-device capacity target

Assuming 8,000 enrolled devices (not 8,000 simultaneous requests), one check-in every 5 minutes averages about 27 check-ins/second, before bursts, requests per check-in, staff and realtime sessions. Benchmark both steady and reconnect bursts; do not claim that passing unit tests proves capacity. Use jittered device sync, bounded database pools, read optimization/indexes backed by real EXPLAIN plans, horizontal Rust replicas with stateless auth, and independent object storage. Use a transaction pooler if needed; avoid caching balances, role permissions, or active device commands without versioned invalidation. Establish p95/p99 latency, error budget, DB connections, memory and concurrency baselines before cutover.

The existing SQL migrations remain under `supabase/migrations/`; they require an Auth schema/roles, storage metadata and extensions. Standalone PostgreSQL alone does not provide those services. See the migration and parity checklist. Production remains blocked until an approved separate database, credentials, backups, integrations and real client/handset checks are available.

## Native API catalog (generated from the real SQL chain)

`tools/generate-rpc-catalog.mjs` applies all 98 canonical migrations in a disposable empty PGlite database and extracts **explicit** grants and function signatures. It verifies 300 full/default argument SQL shapes with PREPARE, without executing the functions. `contracts/rpc-catalog.json` contains 227 function signatures; 223 explicit client RPCs have their own named Rust functions under `src/modules/{corporate,customers,devices,family,inventory,payments,sales,staff,compliance,workspace,shared}.rs`. Four service-only functions are excluded from public API dispatch. A source regression confirms all 193 statically referenced app/edge RPC names exist in the catalog.

- `POST /api/v1/{domain}/rpc/{function}` and `POST /api/v1/rpc/{function}`: direct native PostgreSQL execution using verified JWT or explicitly granted anonymous device-token RPC caller. A configured exact **public** client key is mandatory. Input JSON is validated against the compiled function signature. Names/types come ONLY from the generated catalog; values are bound parameters, and optional parameters are omitted/handled by PostgreSQL's own defaults. Native execution sets the authenticated or anonymous role and claims transaction-locally, and returns the actual PostgreSQL result. SQLSTATE errors are safely mapped. No client-selected database role, raw SQL, service-role route, or secret key.
- `EMI_RPC_MODE=bridge` is the safe default. Opt-in `native` intercepts plain JSON POSTs on legacy `/rest/v1/rpc/{function}` when `EMI_DOMAIN_MODE=postgres`; requests relying on PostgREST filtered projection, embedded relations, range, alternate representations or GET must stay on the compatibility route until specifically tested.
- Direct table REST query grammar, full Auth provider, object storage, provider functions and realtime service remain compatibility adapters. They are not claimed to be independently reimplemented. Existing full feature functionality stays routed to the configured authorized compatible services throughout the migration. Native RPC coverage is catalog/SQL-shape verified; representative real PostgreSQL role/caller execution is tested, not every possible live business input.
- Regenerate after changing migrations: `node backend-rust/tools/generate-rpc-catalog.mjs`. The npm regression checks catalog/source coverage; there is no generated dummy business data in runtime.

### Native table queries

`POST /api/v1/data/{table}/query` uses an authenticated JWT and the exact project public client key. The generated `contracts/table-catalog.json` inventories the 17 directly used tables, primary keys, actual column-level grants, and enabled RLS. Requests must explicitly select readable columns; structured comparison/null/in filters are validated on readable columns and bound to PostgreSQL, with stable primary-key pagination, maximum 200 rows, and bounded offset. No wildcard access, private phone/serial filters, raw SQL, arbitrary joins or generic financial table writes.

Example **request structure**, not live data:
```json
{"columns":["id","name"],"filters":[{"column":"name","op":"eq","value":"<name>"}],"order":[{"column":"name","desc":false}],"limit":50,"offset":0}
```

The current native data endpoint returns a JSON row array. Existing direct-table PostgREST relationship embeddings, filters and insert/update contracts stay bridged until each caller is migrated and tested. Financial/role/state mutations continue through named, authorized PostgreSQL RPCs, not a generic table write API.

Additional fixed Rust mutation APIs (when native mode is configured): `POST /api/v1/workspaces/{shop}/customers`, `/inventory/devices`, `/cases`, and `/cases/{case_id}/resolve`. These match the existing direct customer/inventory/dispute operations and execute fixed parameterized SQL under caller RLS. They cannot issue arbitrary table writes; financing, payments, staff changes and remote controls remain on the authorized named SQL RPCs. Provider-family and service-only function structures are explicit in `providers.rs`; GoTrue-compatible Auth, PostgREST compatibility, object storage and edge functions remain service adapters until independent provider parity is validated.

### Company permission-review schema readiness

`/readyz` also verifies the existing corporate reset-readiness status RPC and the exact typed, RLS-enabled capability projection used by the fleet permission review. The probe checks PostgreSQL catalog metadata and required authenticated read/execute privileges while denying anonymous projection/execute access. It does **not** read employee, device or financial rows, apply migrations, or require a readiness-role SELECT grant on business tables. Missing or incomplete contracts keep the service unready rather than reporting a misleading green status. This is schema/ACL readiness only, not a hardware-reset, real tenant, or production provider acceptance claim.

The local gateway fixture tests missing schema/columns, RLS, incompatible data type and scoped grants, and confirms a separate non-privileged readiness login can probe the complete synthetic schema.

Latest local evidence: Rust 1.88.0, locked dependencies, 18/18 Rust tests (including actual disposable PostgreSQL 16.2 and ephemeral RSA/JWKS, not a production database), 160/160 Node regressions including the full PGlite migration/catalog test and frontend projection alignment. The local PostgreSQL run uses synthetic gateway contracts; it is separate from full canonical migration execution on a provisioned independent PostgreSQL service.
