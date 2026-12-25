# 03 — Missing Features

Features confirmed absent from the entire codebase (`admin-web/`, `customer-web/`, `android-app/`, and `supabase/`).

## 1. Critical & Operational Gaps

| ID | Feature | Priority | Why Missing Matters |
| --- | --- | --- | --- |
| `DAT-03` | **Automated Backup Verification & Isolated Restore Drill** | **P0** | Only client-side JSON export exists. `REMAINING_BLOCKERS.md` (`OPS-02`) remains open. Without scheduled backups + verified restore drills, data corruption or accidental schema rollback cannot be recovered reliably. |
| `DAT-02` | **Eligible Record Deletion & Retention Policy Engine** | **P2** | `data-management.tsx` only shows `protectedReason` badges; no server retention schedule, dependency dry-run checker, or dual-control deletion workflow exists for expired eligible non-financial/test records. (Note: keeping hard deletes disabled on financial tables is safe by default.) |
| `SYS-06` | **Database Health, Migration Status & Diagnostics Dashboard** | **P2** | Administrators cannot inspect applied vs pending migrations, failed RPCs, or push worker health in-app. Today drift (`000800` & `001200` returning `404 / PGRST202`) is invisible until a user clicks into the failing tab. |

## 2. Business & Financial Workflows

| ID | Feature | Priority | Why Missing Matters |
| --- | --- | --- | --- |
| `AGR-05` | **Draft Agreements, Controlled Edits & Renewals** | **P2** | Staff cannot save an incomplete sale as a draft, issue a formal addendum/reschedule, or link a renewal agreement to a prior settled loan. |
| `FIN-04` | **Early Settlement / Foreclosure Rebate Calculator & Advance Credit Ledger** | **P2** | Customers settling early must pay full remaining balance (including unaccrued flat interest) unless manually reversed; overpayments beyond total balance are rejected rather than held as advance credit. |
| `PAY-04` | **Collection Assignments, Follow-Up History & Promise-to-Pay (PTP)** | **P2** | Collections queue has no agent assignment, no structured call/visit outcome log, and no promise-to-pay date reminders. |
| `INV-03` | **Stock Reservations & Inter-Branch Transfers** | **P3** | Inventory cannot be soft-reserved during negotiation or transferred between branches with an immutable audit trail. |

## 3. Communications, Filtering & Compliance

| ID | Feature | Priority | Why Missing Matters |
| --- | --- | --- | --- |
| `NOT-02` | **Notification Templates, Deduplicated Reminder Scheduler & Customer Preferences** | **P2** | Only a raw `queue_automated_reminder` RPC and manual notice log exist. No SMS/WhatsApp/Email template editor, delivery tracking, dedupe UI, or opt-out preference center. |
| `FLT-01` | **Server-Side Combined Filter RPC & Saved Filter Presets** | **P2** | Only Compatibility (`#18`) and Security Incidents (`#35`) paginate/filter server-side. Sales, Customers, Inventory, Collections, and Devices filter client-side inside a monolithic `retail_snapshot` RPC (hits `54000` payload limit at scale). Missing filter dimensions across modules: manufacturer/model facet, device condition (`new`/`used`/`refurbished`/`replacement`), online/offline/unknown status pill, staff member filter, exact balance/DPD range inputs, saved presets, and filter counts. |
| `DOC-01` | **Unicode / Regional-Script PDF Rendering** | **P1** | `admin-web/src/shared/lib/pdf.ts` strips all non-ASCII characters (`[^\x20-\x7E]` → `" "`), dropping Devanagari (Hindi) and Gujarati customer names and addresses from KFS, Agreement, Receipt, and Release PDFs. |
| — | **Customer Self-Service Support Tickets / Dispute Threading** | **P3** | Customers can raise a single dispute note; there is no two-way ticket conversation, attachment upload, or SLA status timeline. |
| — | **Audit Log On-Screen Viewer** | **P2** | `device-financing.tsx` exports compliance audit logs as CSV/PDF, but there is no searchable, filterable in-app Audit Log screen. |
| — | **ProGuard / R8 Shrinking & Certificate Pinning** | **P2** | `android-app/build.gradle` release build has no `minifyEnabled`, `shrinkResources`, or `network_security_config.xml`. |
| — | **Cross-Branch Isolation Automated Test Suite** | **P1** | Tests verify cross-shop isolation well, but zero tests verify Branch A staff cannot read/mutate Branch B records within the same shop. |
| — | **Concurrency / Multi-Connection DB Tests** | **P2** | PGlite is single-connection; double-payment, simultaneous shift close, and racing QR redemption tests do not exist. |

## 4. Intentionally Excluded / Unsupported (Do Not Build)

- **Covert background GPS tracking or OS security bypasses (`UNSUP-01`).**
- **Unprovisioned consumer-owned device full lock without official Google Device Lock Controller onboarding (`UNSUP-02`).**
- **Family Guard functionality (strictly excluded per project scope).**
