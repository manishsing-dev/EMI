# Financial Verification Report

## Verified Precision & Controls
- **Monetary Representation:** Integer paise (`bigint`) in PostgreSQL and `parseHundredths()` on web; fixed-precision inputs in `android-admin` (`FinanceTest` 3/3 PASS).
- **Schedule Engine (`public.schedule()`):**
  - Verified 0%, Flat, and Reducing schedules across odd tenures (`3`, `7`, `11`, `18`, `24` months) — every installment `> 0` paise and final installment absorbs exact rounding remainder.
  - Verified leap-year month-end scheduling: `2028-01-31` → `2028-02-29` → `2028-03-31`.
- **SLA Compensation Formula (`device_sla_report`):** Fixed integer paise truncation (`compensation_paise` + `round(.../100.0, 2)`).
- **Payment & Return Integrity (`20261223001400`):**
  - `check_entry` now rejects new payments on `voided_at`, `return_closed_at`, AND `cancelled_at` agreements (reversals remain permitted).
  - `return_console` now caps refund `<= net_paid + deposit` (instead of original sale price `a.price`).
  - `void_wrong_sale` requires `net_paid = 0`, zero open disputes, and zero open `return_cases`.
- **CSV Export Security:** Formula-injection neutralization verified for `=`, `+`, `-`, `@`, quotes, and numbers (`csvCell()`).

## Still Pending (Next Phase)
- Concurrency multi-connection PostgreSQL tests (double payment posting, racing shift closes — PGlite is single-connection).
- Explicit foreclosure/early-settlement rebate quote engine (`FIN-04`).
- Late-fee posting/waiver decision pending legal approval (`FIN-03`).
- Automated daily reconciliation dashboard (`PAY-04` / Part E §30).
