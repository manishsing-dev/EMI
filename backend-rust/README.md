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
