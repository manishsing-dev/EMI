# 06 — New Feature Recommendations

Independently discovered product opportunities grounded in real retail mobile-financing operations, financial controls, and compliance needs.

## P1 / P2 High-Value Operational Features

1. **Unified Agreement Action Centre** *(P1 — UX & Safety)*
   - **Problem:** Actions like `Release device`, `Void`, `Cancel`, `Return`, and `Archive` are duplicated across 3 tabs/sections inside the dense 6-tab Agreement Details modal.
   - **Value:** Single state-aware Action Centre showing only legal next actions, exact blockers (balance, disputes, pending release ACK), and audit-logged reasons.

2. **Server-Side Paginated Search & Saved Filter Views** *(P2 — Scalability)*
   - **Problem:** `retail_snapshot` loads entire shop data in memory; staff lack saved queues like *"Overdue 30+ DPD, Online, Main Branch"*.
   - **Value:** Eliminates payload-limit (`54000`) crashes and speeds up daily collection workflows with live facet counts.

3. **Automated Daily Reconciliation & Anomaly Detection** *(P2 — Financial Accuracy)*
   - **Problem:** Reconciling cash shifts, bank/UPI refs, reversals, refunds, and pending releases is manual.
   - **Value:** Automated end-of-day variance digest flagging duplicate refs, unmatched UPI receipts, refunds without reversals, and stale pending releases.

4. **Collection Agent Queue & Promise-to-Pay (PTP) Tracking** *(P2 — Revenue)*
   - **Problem:** No workflow to assign overdue accounts to `collection_agent` branch staff or record customer payment promises.
   - **Value:** Improves recovery rates while enforcing the 8 AM–7 PM IST contact window and dispute holds automatically.

5. **In-App Failed-Operation Recovery & Schema Health Console** *(P2 — Reliability)*
   - **Problem:** Staging RPC `404 / PGRST202`, failed push dispatches, un-ACKed releases, and stuck `creating` payment links require developer log inspection.
   - **Value:** Gives owners/admins a single health dashboard showing pending migrations, failed jobs, retry controls, and backup freshness.

6. **Early Settlement / Foreclosure Quote Engine** *(P2 — Customer Trust)*
   - **Problem:** Customers paying off a 12-month loan in month 4 lack an auditable foreclosure quote with optional interest rebate.
   - **Value:** Standard lending expectation; reduces disputes and accelerates cash collection.

7. **Configurable Notification Templates & Omnichannel Reminders** *(P2 — Collection Efficiency)*
   - **Problem:** Reminders today require manual notices or raw FCM wake pings.
   - **Value:** Approved English/Hindi/Gujarati templates for due-3-days, due-today, overdue, payment-received, enrollment-expiring, and release-confirmed alerts with dedupe & opt-out controls.

8. **Digital Agreement Signing & Automated Receipt Delivery** *(P2 — Compliance & UX)*
   - **Problem:** Customers rely on printed/manual handover copies and ASCII-only PDFs.
   - **Value:** Timestamped OTP/e-sign consent bound to KFS SHA-256 hash plus Unicode (EN/HI/GU) receipt PDF delivery.

## P3 / P4 Strategic & Future Opportunities

9. **UPI Dynamic QR & Webhook Reconciliation (Provider-Agnostic)** *(P3 — Automation)* — Once merchant onboarding completes, reconcile payment links automatically with idempotent signed webhooks.
10. **Duplicate Customer Risk Scoring (Fuzzy Name + Phone + Secondary Contact + Document Hash)** *(P3 — Risk)* — Complements exact phone normalization using SHA-256 KYC hash matching (no raw PII exposure).
11. **Multi-Branch Performance & Aging Comparison Dashboard** *(P3 — Management)* — Branch-by-branch collection %, 0–30 / 31–60 / 61–90 / 90+ DPD aging buckets, and staff efficiency metrics.
12. **Maker-Checker Approval Engine for High-Risk Actions** *(P3 — Governance)* — Configurable dual-approval rules for voiding agreements, late-fee waivers, large refunds, and eligible record deletions.
13. **Accounting Export Integration (Tally / Zoho Books / GST Summary CSV)** *(P4 — Finance)* — Standardized journal export separating principal, interest, processing fee, and refunds.
14. **Full Multi-Tenant Integration Credentials & White-Label Shop Support** *(P4 — Scale)* — Replace single-shop `INTEGRATION_SHOP_ID` / `RAZORPAY_SHOP_ID` env vars so multiple shops run independently on one deployment.
15. **Customer Self-Service Support Tickets & Accessibility Mode** *(P3 — CX)* — Structured ticket thread with SLA timer, high-contrast/font-scale toggle, and complete Hindi/Gujarati coverage.
