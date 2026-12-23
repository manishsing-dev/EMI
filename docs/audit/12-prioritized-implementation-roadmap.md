# 12 — Prioritized Implementation Roadmap

Phased plan ordered strictly by risk, dependency, and production impact. Effort estimates are engineering person-days (dev + test).

## Phase 0 — Immediate Critical Fixes & Safety Blockers (1–2 Weeks)

*Quick wins first, zero breaking schema resets, strictly original EMIGuard.*

| Step | IDs | Action | Complexity | Effort | Acceptance Criteria |
| --- | --- | --- | --- | ---: | --- |
| 0.1 | `SYS-01` | Remove silent PGlite demo fallback from production web builds (`main.tsx`, `vite.config.ts`); block `emiguard-staging` Firebase in `preReleaseBuild` | Low | 0.5 d | Prod build missing env vars fails/shows setup error; release Gradle rejects staging Firebase |
| 0.2 | `DEV-03` | Remove/gate un-gated `simulatedOnly = false` lock buttons in `CustomerActivity.kt:854-910` | Low | 0.5 d | Customer cannot bypass `ENABLE_REAL_RESTRICTIONS` or `DevicePolicyEngine` |
| 0.3 | `SYS-07` | Delete `public/assets/aistudio/` (1.95 MB), fix `scripts/staging-bundle.mjs`, clean 51 `.log` files, add `lint:tokens` to CI, harden `build-android.{ps1,sh}` | Low | 1.0 d | `dist/` contains zero screenshots; stale APK selection impossible; CI runs token lint |
| 0.4 | `REP-01`, `CUST-05` | Apply `csvCell()` to `main.tsx:1430` & `device-financing.tsx:582`; check `{ error }` on `record_kyc_document` in `hosted.ts:271` with Storage rollback | Low | 1.0 d | Formula payloads neutralized; failed KYC metadata RPC leaves zero orphan Storage files |
| 0.5 | `AGR-02`, `DEV-02`, `DEV-05`, `CUST-06`, `DEV-01`, `DAT-01` | Author corrective migration **`001300`**: allow `RELEASE_DEVICE` ACK on voided agreements; hold `devices.sold=true` until ACK; check open `return_cases`; restore `#24` hard block on `PARTIAL_RESTRICT`/`FULL_RESTRICT` ACKs; add AAL2 to 5 `SECURITY DEFINER` RPCs; `REVOKE ALL` on `device_locations` + unrevoked `emilock_private` helpers; add `return_closed_at IS NULL` in `check_entry`; cap return refund `<= net_paid` + ledger reversal; fix `cancel_agreement` & `archive_agreement` guards; add 7 missing indexes | Medium | 3.0 d | Blank DB + PGlite tests prove all regressions fixed; voided-enrolled-device release ACK succeeds |
| 0.6 | `DEV-05` | Resolve live-location policy: gate `LOCATE_DEVICE` behind explicit recorded customer opt-in + disclosure dialog + active notification + 30-day auto-purge (or temporarily feature-flag off until legal signoff); update `README.md`, `SECURITY.md`, KFS `issue_document()`, and HI/GU `strings.xml` | Medium | 2.0 d | Zero contradiction between manifest, KFS, docs, and UI translations |
| 0.7 | `SEC-01`, `DAT-01`, `AGR-02` | With admin DB access & tested backup (`DAT-03`), audit `schema_migrations`, apply missing `000800`, `001200`, and new `001300` to staging | Medium | 1.5 d | Zero `404 / PGRST202` on staging probes; backup restore drill reconciled |

## Phase 1 — Core Workflow Integrity & Android Fixes (2 Weeks)

| Step | IDs | Action | Effort | Acceptance Criteria |
| --- | --- | --- | ---: | --- |
| 1.1 | `AGR-01`, `ENR-03`, `INV-02`, `AGR-03`, `AGR-04`, `DAT-01` | Remove manual `'verified'` dropdown option & fake UUID/success fallbacks; wire `set_inventory_integration`, `cancel_agreement`, `archive_agreement`, `data_management_summary` RPCs in `admin-web/`; remove localStorage toggle reliance | 3.0 d | Zero fake tokens/successes; all `#39` RPCs wired and tested in PGlite |
| 1.2 | `ENR-04`, `ENR-05`, `REL-01` | Fix Android `PortalRepository.kt:335` 401 handling for State D; wipe plaintext prefs + cancel `JobScheduler` on sign-out/expiry/release + delete Keystore keys; save `enc_agreement_id_v1` in `EmiguardDeviceAdminReceiver`; wire `refreshReleaseStatus()` button; fix `"5-stage"` → `"6-stage"` label | 2.5 d | JUnit + PGlite E2E cover revoked token, factory-reset restore, and release ACK certificate |
| 1.3 | `CUST-03`, `DOC-01`, `STF-02` | Add standalone customer edit profile; Unicode font PDF rendering for EN/HI/GU; add automated same-shop cross-branch isolation tests (Branch A vs Branch B); sanitize `branch_admin` audit `p_data` | 3.0 d | Devanagari/Gujarati names render in PDFs; cross-branch tests pass |
| 1.4 | `POR-02`, `POR-03`, `SYS-07` | Remove dev/ADB/`simulated` strings from Android release UI; localize hardcoded Compose screens to HI/GU; enable R8/ProGuard + `network_security_config.xml`; fix `DeviceRingManager` volume restore + async `prepare()` | 3.0 d | Signed release candidate lint/tests/R8 build clean; zero dev copy in release |
| 1.5 | `AGR-06`, `AGR-07`, `POR-01`, `FIN-01` | Fix `returns.tsx` UUID display & route; fix `sale-timeline.ts` field names; validate `https://` `shop_maps_url` + hide demo tab + fix `sw.js` in `customer-web/`; add financial edge-case tests | 2.0 d | All edge-case unit tests green |

## Phase 2 — Product Strength, Scale & Operational Excellence (3–4 Weeks)

- Unified **Agreement Action Centre** replacing repeated `Release device` triggers.
- **Server-side paginated search RPC + saved filter presets** covering all 31 dimensions (`FLT-01`).
- **Automated Daily Reconciliation** & **In-App Schema/Job Health Console** (`SYS-06`).
- **Early settlement/foreclosure quote** + **late-fee posting/waiver** policy completion (`FIN-03`, `FIN-04`).
- **Collection agent assignments & Promise-to-Pay (PTP)** (`PAY-04`).
- **Notification templates, dedupe & preferences** (`NOT-02`).
- **Draft agreements, controlled addendums & renewals** (`AGR-05`).
- **On-screen searchable Audit Log viewer**, modularize `main.tsx` & `device-financing.tsx`, unify design tokens (`SYS-04`), and bring demo mode PGlite parity (`SYS-05`).

## Phase 3 — External Gates, Hardware QA & Launch (Ongoing)

- Execute `PHYSICAL_DEVICE_QA_GUIDE.md` across target OEM hardware.
- Provision separate production infrastructure (`OPS-01`), SMTP, SMS OTP (if used), and backup automation (`OPS-02`).
- Complete official Google Device Lock Controller onboarding (`DEV-02`) before enabling `ENABLE_REAL_RESTRICTIONS=true`.
- Obtain written Indian legal/RBI-2026/DPDP signoff (`GOV-01`).
- Future (`P3`/`P4`): Razorpay webhook production launch (`PAY-03`), Tally/Zoho GST export, multi-tenant integration credentials, customer support tickets, inter-branch stock transfers (`INV-03`).
