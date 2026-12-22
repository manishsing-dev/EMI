# EMIGuard Master Issue Register (Reconciled 2026-12-22)

## Recently Corrected / Implemented in This Continuation Cycle
| Issue ID | Priority | Status | Evidence / Notes |
| --- | --- | --- | --- |
| `EMIA-032` | P0 | **Ready for Retest** | Fixed QR format separation (`parseQrPayloadKind`, `buildCustomerLinkUrl`, `issue_qr_session` wired); `jsQR` round-trip test added in `tests/sale-utils.test.ts` (**50/50 pass**). |
| `EMIA-034` | P1 | **Ready for Retest** | New Sale Step 3 now defaults honestly to `"pending_scan"`, labels internal draft reference clearly, lists 4 separated QR tracks, and removes pre-save compliance claims. `tests/auth.mjs` asserts `"Pending Scan"`. |
| `EMIA-035` | P1 | **Ready for Retest** | Merged to `main` (`a45cd47`): 14-module Learning Center, 20-step simulator, EMI calculator, guided spotlight tours, standalone offline HTML, 7-viewport Playwright suite **PASS**. |
| `EMIA-036` | P1 | **Ready for Retest** | Merged to `main` (`7646e0a`): Design system, 16 reusable `Emi*` components, 5-tab adaptive UI, `en`/`hi`/`gu` strings, `EmiFormatTest` (3/3). Emulator screenshots still pending hardware. |
| `EMIA-001` / `005` / `008` / `009` | P0/P1 | **Ready for Retest** | Extracted pure-Kotlin `SessionCoordinator` with `Mutex` single-flight refresh, AndroidKeyStore AES-256-GCM encrypted session persistence, and auto-wipe on revoke/logout. |
| `EMIA-011` | P0 | **QA Passed** | All **19/19** migrations & 4/4 live security checks verified directly on `zemqoiraiiuchmfukirf`. |

## Key Remaining Open & Blocked Issues
- **Open (Hardware / Live Staging):** `EMIA-006`, `EMIA-007`, `EMIA-021`, `EMIA-023`, `EMIA-031`, `EMIA-033`, `SEC-03` (live email reset), `FIN-01` (daily cash close/approval workflow), `INV-01` (return intake policy), `PAY-01` (online gateway webhook), `OPS-01` (dedicated prod domain), `OPS-02` (backup restore drill & branch RBAC).
- **Blocked (External):** `EMIA-010` / `DEV-02` (Globetek / Trustonic DLC onboarding), `EMIA-025` / `GOV-01` (independent legal & RBI-2026 signoff).
