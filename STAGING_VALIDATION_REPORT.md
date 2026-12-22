# EMIGuard Staging Validation Report (`EMIA-011`, `EMIA-023`)

## Isolated Blank-DB Validation (Completed in PGlite)
Executed by [tests/acceptance.test.ts](file:///d:/Project%20Repos/EMI/tests/acceptance.test.ts) on a **zero-seed blank PostgreSQL database**:
- Applied all **17 migrations** in strict version order with **0 errors**.
- Verified `complete_new_sale` overload count: **1** in `emilock_private` (`pronargs = 29`) and **1** in `public` (`pronargs = 29`) — **zero `42725` ambiguity**.
- Verified full **§11 Business Acceptance Scenario**:
  - Product price ₹20,000, down payment ₹5,000, financed principal ₹15,000, 12% flat annual, 6 months → 6 installments of **₹2,650**, total **₹15,900** (interest **₹900**).
  - Double-selling inventory blocked (`23505`).
  - ₹100 partial payment → balance **₹15,800**; duplicate ref idempotent; overpayment rejected.
  - Reversal without reason rejected; reversal with reason → balance **₹15,900**, both entries retained in ledger & `audit_events`.
  - Full ₹15,900 repayment → balance **₹0**, state **`UNLOCK_PENDING`**, `RELEASE_DEVICE` queued → device ACK `ACKED` → state **`RELEASED_COMPLETED`**.
  - Cross-tenant owner snapshot blocked (`42501`).

## Live Supabase Staging (`zemqoiraiiuchmfukirf`) Status
- **Not applied automatically by agent** (requires owner execution in SQL Editor).
- If encountering `42725` (caused by running #16 before #15), run the overload cleanup snippet in [SUPABASE_MIGRATION_GUIDE.md](file:///d:/Project%20Repos/EMI/SUPABASE_MIGRATION_GUIDE.md), then apply **#15 → #16 → #17** and run `notify pgrst, 'reload schema';`.
