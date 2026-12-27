# PR QA and release readiness

PR #21 candidate 054c3ed668983f3511d8d5766f408ace11340740 remains a review candidate.

The new PR-only workflow compiles the real web source against a reserved, non-resolving fixture origin and uploads a clearly marked artifact. It intentionally has no Pages deployment, production variables/secrets, environment, device calls, database migration or application runtime. Its tests check configuration isolation, alias clashes and the expected compiled markers. It is not a substitute for authenticated staging or actual device QA. Do not dispatch the existing Pages workflow with its staging flag: that uses the existing Pages deployment destination.

Other release gates remain:

- Review migration and access contracts independently: current consent provenance, legacy-client compatibility, UI/API readiness meaning, tenant and actor isolation, expiry/revocation and least-privilege roles.
- Run canonical migrations only in an isolated disposable database against synthetic existing-version rows, verify migration outcome, failure/rollback and restoration from synthetic backup. Do not move real customer or employee rows into fixtures.
- Validate compatible Auth/PostgREST/storage and realtime services and actual readiness/role grants with isolated credentials. A bare PostgreSQL instance is not the complete API.
- Obtain authorization and an independent reviewer for any managed spare-device validation; no production users or phones. No unreviewed device state changes.
- Compare exact candidate/shas and review test evidence. Release owner must explicitly approve production schema, backend and frontend ordering and rollback. Do not treat PR artifact creation/green CI as production release approval.

The existing deployment workflow is unchanged. This document sets release readiness criteria; it does not implement or authorize a migration or live device-policy operation.
