# EMIGuard Financial Engine Validation Report (`FIN-01`, `EMI-04–08`)

## Canonical Test Scenario (Verified Automatically in `tests/acceptance.test.ts`)
- **Customer:** Fictional (`Rahul Demo` / `QA Buyer`)
- **Device:** Samsung Galaxy A55
- **Selling Price:** ₹20,000.00 (`2,000,000` paise)
- **Down Payment:** ₹5,000.00 (`500,000` paise)
- **Financed Principal:** ₹15,000.00 (`1,500,000` paise)
- **Annual Flat Interest:** 12% (`1200` bps) · **Tenure:** 6 months · **Fees:** ₹0

| Metric | Expected | Actual (`tests/acceptance.test.ts` + `learning-data.ts`) | Status |
| --- | --- | --- | --- |
| Total Interest | ₹900.00 | **₹900.00** | **PASS** |
| Total Financed Repayment | ₹15,900.00 | **₹15,900.00** | **PASS** |
| Monthly Installment | ₹2,650.00 | **₹2,650.00** | **PASS** |
| Total Customer Payable (incl. down) | ₹20,900.00 | **₹20,900.00** | **PASS** |
| ₹100 Partial Payment | ₹15,800.00 balance | **₹15,800.00** | **PASS** |
| Duplicate Reference Retry | Idempotent (1 posting) | **1 posting** | **PASS** |
| Overpayment Attempt | Rejected | **Rejected** | **PASS** |
| Reversal without Reason | Rejected | **Rejected** | **PASS** |
| Reversal with Reason | ₹15,900.00 balance (both entries retained) | **₹15,900.00** | **PASS** |
| Full Repayment (₹15,900) | ₹0 balance → `UNLOCK_PENDING` → ACK → `RELEASED_COMPLETED` | **Verified** | **PASS** |

All monetary values are stored as integer **paise** inside PostgreSQL (zero floating-point drift).
