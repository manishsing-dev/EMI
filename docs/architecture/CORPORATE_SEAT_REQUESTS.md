# Seat request review: scoped read and recovery

The existing `corporate_seat_requests` RPC remains the authority. Company
administration sees at most 50 recent requests for its own company; the
platform reviewer receives at most 50 pending requests across companies.
The UI does not infer full history from this bounded result. The database
continues to enforce one pending request per company and require independent
platform review; no role, permission, purchase, or allocation logic changes.

The dedicated SeatRequests component binds each read to the client, company,
open state and retry revision. Closing or switching context hides previous
results and drafts; obsolete reads are aborted. Malformed, oversized,
duplicate, foreign-company and inconsistent platform/history rows fail closed.
The UI distinguishes an unavailable response from an authorized empty response
and provides retry. Forms validate the existing seat/response constraints and
are hidden while a change is being confirmed; uncertain results trigger a fresh
read rather than optimistic approval. A stale form cannot initiate a change.

Local acceptance: synthetic parser/form tests, isolated Chromium company and
platform fixtures (no mutation requests), actual migrated disposable PGlite
company and platform read boundaries, existing suite, typecheck and demo build.
No production company, paid seat, live device, actual request or review changed.
