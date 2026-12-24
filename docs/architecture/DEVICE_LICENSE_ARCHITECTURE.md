# Device license and enrollment architecture

Separate subscription, effective seat grants, reservations, active enrollment, single-use token and renewable device identity. Asset inventory exists before a seat is held. A seat tracks enrollment lifecycle independently of employee assignment, connection, policy and inventory status.

1. Authorized administrator selects a company-owned asset and supported provider mode. In one transaction, lock the company entitlement counter, check its status and effective quota, then create or reuse exactly one active reservation for that asset. Count valid reservations and active enrollments against capacity.
2. Generate an expiring opaque token from a secure RNG, retain its protected verifier and expose the token once through authorized provisioning. Bind it to company, asset, reservation, provider mode and enrollment transaction. Revoke on cancellation or timeout.
3. Exchange/confirm under the same entitlement lock. Recheck expiry, reservation ownership and uniqueness. Atomically consume the token, convert the seat and issue a scoped device identity. Use idempotent confirmation IDs and reconcile provider callbacks and timed-out requests. An expired reservation cannot become a new active seat.
4. Staff can request more seats. Platform approval adds a dated entitlement with audit. Suspension, downgrades and expiry can block new enrollment without modifying already enrolled device controls. Reassignment and ordinary return keep the same seat while management remains active.
5. Verified deprovision returns the seat and retires the device identity. Offline or ambiguous releases remain allocated until reconciled. Retry and cleanup operations are transactional and preserve audit history.

Validate simultaneous last-seat reservations, retry after a lost response, expiry vs exchange, replay, cancellation, cross-company references, duplicate callbacks, renewal and verified release. UI derives used, reserved and available from the same ledger.
