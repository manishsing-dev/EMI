# 09 — Security and Data Integrity Audit

No secrets, tokens, or private customer records were printed or accessed during this audit.

## 1. Tracked Secret Scan & Git Hygiene

- **Zero real secrets detected** across tracked source files (`admin-web/`, `customer-web/`, `android-app/src/`, `scripts/`, `supabase/`).
- `.env.local` and `android-app/google-services.json` are properly gitignored and untracked.
- **Hygiene gap:** `.gitignore` does not explicitly ignore `firebase-adminsdk*.json`, `*service-account*.json`, `*.bak`, or `dist-*/`.
- **Production exposure:** `public/assets/aistudio/` contains **4 tracked Chrome screenshots (~1.95 MB)** copied verbatim into `dist/assets/aistudio/` during builds.

## 2. Vulnerability & Risk Register

| ID | Severity | Area | Finding | Location | Remediation |
| --- | :---: | --- | --- | --- | --- |
| `S-01` | **P0** | Android AuthZ | Customer-accessible `DeviceDiagnostics()` runs `applyPlanVerified(..., simulatedOnly = false)` directly, bypassing `ENABLE_REAL_RESTRICTIONS`, `DevicePolicyEngine`, 30/60 DPD, hold, and balance checks | `CustomerActivity.kt:854-910` | Remove/gate behind policy engine; disable direct real locks in customer UI |
| `S-02` | **P0** | Privacy / DPDP | `LOCATE_DEVICE` collects GPS/network coordinates with no consent flag, disclosure dialog, notification, retention purge, or DPD/hold gate; contradicts KFS, `README.md`, `SECURITY.md`, HI/GU strings | `DeviceSyncJobService.kt:138-150`, `20261223001000` | Gate behind opt-in consent + prominent notice + 30-day purge + doc/KFS alignment |
| `S-03` | **P0** | Auth / MFA | **5 `SECURITY DEFINER` RPCs omit AAL2 check** (`device_control_overview`, `device_sla_report`, `export_compliance_audit`, `guarantor_overview`, `data_management_summary`) | `#12`, `#13`, `#14`, `#37`, `#39` | Add `if (auth.jwt()->>'aal') is distinct from 'aal2' then raise 'Forbidden' ...` |
| `S-04` | **P0** | Release Safety | `#36` removed `#24`'s hard block rejecting `PARTIAL_RESTRICT`/`FULL_RESTRICT` ACKs before commercial onboarding | `20261223000900` | Restore `#24` hard block immediately |
| `S-05` | **P0** | Data Integrity | `void_wrong_sale` (#39) + `device_ack_command` (#36) deadlock orphans enrolled devices; `devices.sold=false` cleared before release ACK | `20261223001200:161-202`, `20261223000900:260` | Allow `RELEASE_DEVICE` ACK on voided agreements; hold `sold=true` until ACK |
| `S-06` | **P0** | Prod Config | Missing/malformed Supabase env vars cause silent PGlite `Metro Mobiles` demo fallback in prod web builds | `admin-web/main.tsx:2803-2807`, `vite.config.ts:4-17` | Fail closed to setup error in prod mode |
| `S-07` | **P1** | CSV Injection | Ledger export & audit CSV export do not sanitize leading `=`, `+`, `-`, `@` | `main.tsx:1430`, `device-financing.tsx:582` | Reuse `csvCell()` from `design-system/utilities/format.ts` |
| `S-08` | **P1** | DB Grants | `public.device_locations` lacks `REVOKE ALL`; 11 `emilock_private` helpers lack explicit `REVOKE EXECUTE` while `USAGE` granted to `anon`/`authenticated`; redundant double `SECURITY DEFINER` on `device_report_location` | `#37`, `#4`, `#16`, `install-push-worker.sql` | Revoke public/anon/authenticated defaults explicitly |
| `S-09` | **P1** | Financial Integrity | `check_entry` omits `return_closed_at IS NULL`; `return_console` caps refund at `a.price` not `net_paid` and skips ledger reversal | `#32:41`, `#33` | Tighten SQL checks + post reversal atomically |
| `S-10` | **P1** | Enrollment Integrity | `NewSaleWizard` dropdown & `canTransitionEnrollment` allow manual `'verified'`; fake client-side UUID token fallbacks in 4 places | `new-sale-wizard.tsx:1401`, `sale-utils.ts:255`, `main.tsx:1954,2331`, `device-financing.tsx:530,549` | Remove manual `'verified'` and fake UUID fallbacks |
| `S-11` | **P1** | Storage Integrity | `hosted.ts:271-279` ignores `{ error }` on `record_kyc_document` RPC (orphan Storage files) | `admin-web/src/shared/lib/hosted.ts:271-279` | Check `{ error }` and delete uploaded object on failure |
| `S-12` | **P1** | Android Release | No R8/ProGuard; `preReleaseBuild` does not reject `emiguard-staging` Firebase `google-services.json`; no certificate pinning | `android-app/build.gradle:28-31,96-109` | Enable R8 + block staging Firebase + add `network_security_config.xml` |
| `S-13` | **P2** | URL Validation | `customer-web/portal.tsx:311` renders `live.shop_maps_url` `<a href>` without `https://` scheme check | `customer-web/portal.tsx:311` | Validate `https:` URL before rendering |
| `S-14` | **P2** | Audit Completeness | `prevent_mutation()` attached only to `financial_documents` & `compliance_audit_logs`; `sale_security_incidents` skips `compliance_audit_logs`; `branch_admin:69` writes raw `p_data` | `#13`, `#33`, `#35` | Extend immutable triggers and sanitize audit payloads |
| `S-15` | **P2** | `ON DELETE CASCADE` | `public.device_locations` cascades deletes from `shops`, `agreements`, `devices` (inconsistent with other telemetry/audit tables) | `20261223001000:35-37` | Switch to `RESTRICT` or explicit purge RPC |
| `S-16` | **P2** | `configure-staging-push.ps1` | Writes Firebase private key JSON to temp file without ACL restriction | `scripts/configure-staging-push.ps1:25-30` | Use restrictive file ACL or stdin piping |

## 3. Data Deletion & Safety Check

- **Release does NOT delete agreement/financial records:** Confirmed in SQL (`release_receipts`, `clearDeviceOwnerApp()` only removes device admin state). However, Android `clear().apply()` should also cancel `JOB_ID=202609` and delete Keystore keys cleanly.
- **Voiding does NOT delete ledger/agreement rows:** Soft-void via `voided_at` preserves all financial history. (Fix `device_ack_command` deadlock and premature `sold=false`.)
- **Disabling inventory toggle does NOT delete stock:** Confirmed in `#39`, though the UI toggle is currently localStorage-only and unwired.
- **No unsafe bulk/hard-delete RPCs exist** for customers, devices, agreements, or payments — safe by default!
- **Cross-Cutting Positives:** Zero `dangerouslySetInnerHTML`/`innerHTML`/`eval`; zero `Log.*` PII leaks in Android; zero `WebView`; `allowBackup="false"`, `usesCleartextTraffic="false"`, `FLAG_IMMUTABLE` `PendingIntent`s; `android-app` `SecureDpcStore` uses AES-256-GCM via `AndroidKeyStore`.
