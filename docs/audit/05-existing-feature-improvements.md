# 05 — Existing Feature Improvements

Actionable, file-referenced improvements for existing features (excludes already-complete items unless high-value).

## 1. Security, Reliability & Data Integrity Improvements

| Feature | Current Implementation | Weakness | Proposed Improvement | Expected Benefit | Affected Files |
| --- | --- | --- | --- | --- | --- |
| Void & Release Lifecycle | `void_wrong_sale` (#39) + `device_ack_command` (#36) | Voided loans reject `RELEASE_DEVICE` ACK; device freed prematurely | Allow `RELEASE_DEVICE` ACK when `voided_at IS NOT NULL`; keep `sold = true` until ACK; check open `return_cases` | Eliminates permanently orphaned handsets & double-selling | `20261223000900`, `20261223001200`, new migration |
| Live Location (`LOCATE_DEVICE`) | `DeviceLocationHelper.kt`, `20261223001000` | No consent, disclosure, notification, retention, or policy gate | Add explicit customer opt-in table + disclosure dialog + active notification + 30-day purge cron + `REVOKE ALL` | Legal/DPDP compliance and honest privacy copy | `DeviceSyncJobService.kt`, `CustomerActivity.kt`, new migration, `README.md`, `SECURITY.md`, `strings.xml` |
| Return Refunds | `return_console` (#32), `check_entry` (#33) | Checks `refund <= a.price` instead of `net_paid`; no ledger reversal; payments allowed post-return | Cap `refund <= net_paid`; post reversal entry; add `return_closed_at IS NULL` check in `check_entry`; display device model/serial instead of UUID | Prevents over-refunds & broken ledger reconciliation | `returns.tsx`, new migration |
| CSV Exports | `main.tsx:1430`, `device-financing.tsx:582` | Raw CSV escaping vulnerable to spreadsheet formula injection (`=`, `+`, `-`, `@`) | Reuse `csvCell()` from `admin-web/src/design-system/utilities/format.ts` | Closes CSV injection vector | `main.tsx`, `device-financing.tsx` |
| KYC Uploads | `hosted.ts:271-279`, `documents.tsx` | Ignores `record_kyc_document` error; hardcoded review notes; 100-file cap | Handle RPC error with Storage cleanup rollback; add reviewer note input; paginate `listKycMeta()` & storage listing | Zero orphaned KYC files; better audit trail | `hosted.ts`, `documents.tsx` |
| Cash Shifts | `record_till_entry()` (#25) | Silently skips cash entries if operator has no open till | Surface warning or block cash collection when till shift is closed (configurable) | Eliminates un-reconciled cash variance | `20261222220000`, `shifts.tsx` |
| Release Wizard | `release-wizard.tsx` | `refreshReleaseStatus()` unwired; "5-stage" mismatch; stale `JobScheduler` after release | Wire Refresh button on Stage 5; fix labels to "6-stage"; cancel `JOB_ID=202609` and delete Keystore keys on release | Smooth, deterministic release confirmation | `release-wizard.tsx`, `main.tsx`, `device-financing.tsx`, `DeviceSyncJobService.kt` |
| Android Ring | `DeviceRingManager.kt` | Leaves `STREAM_ALARM` boosted ≥85%; calls `MediaPlayer.prepare()` on UI thread; no DPD/consent gate | Save/restore original volume; run `prepare()` asynchronously; require documented authorization reason | Better UX, zero ANR risk, policy clarity | `DeviceRingManager.kt`, `20261223000900` |
| Staff Activity Timer | `auth.tsx:236-239` | Writes `localStorage` on every `pointerdown` / `keydown` unthrottled | Throttle writes to once per 30s; skip `claim_owner` on routine 60s re-checks | Lower main-thread churn & fewer RPCs | `auth.tsx` |
| `sw.js` Offline Shell | `public/sw.js` | Caches every same-origin 200 forever; always falls back to admin `index.html` | Add route-aware fallback (`/customer-web/` → `customer-web/index.html`) + cache pruning | Reliable offline behavior for both portals | `public/sw.js` |

## 2. Architecture, Performance & Maintainability Improvements

1. **Unify Design Tokens:** Reconcile drift between `design-system/tokens/*.json` and `admin-web/src/design-system/` (`--p-blue-700`, light `info`, dark `accentBright`), import generated tokens directly or verify JSON-vs-CSS parity in `scripts/check-design-tokens.mjs`, and add `lint:tokens` to CI.
2. **Modularize `main.tsx` (2,843 lines) & `device-financing.tsx` (1,603 lines):** Extract Agreement Details modal, Collections, Disputes, Reports, and Settings tabs into focused modules, and remove repeated `compliance.loadShop()` calls.
3. **Introduce lightweight query caching & request deduplication:** Avoid re-fetching `retail_snapshot` unnecessarily on modal close/tab focus when no Realtime signal arrived.
4. **Consolidate duplicate helpers:** Merge `money`/`date` in `charts.tsx`, `mask`/`initials` in `main.tsx`, and CSV escaping in `portfolio-pulse.tsx` into `admin-web/src/design-system/utilities/format.ts`.
5. **Add missing DB indexes for filtering/scale** (see Report 08) and replace monolithic `retail_snapshot` with paginated server queries before exceeding ~2k–3k agreements.
6. **Add proper repository hygiene:** Add `typecheck`, `format:check` (Prettier already installed!), remove `public/assets/aistudio/`, clean 51 root `.log` files, fix `scripts/staging-bundle.mjs`, and harden `scripts/build-android.{ps1,sh}` with `clean` or exact output selection + `apksigner verify` + Base64URL checksum on Windows.
