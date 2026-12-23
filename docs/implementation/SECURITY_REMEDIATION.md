# Security Remediation Summary

## Fixed & Verified in Source + Tests

| Vulnerability | Remediation | Verification |
| --- | --- | --- |
| Silent prod fallback to PGlite demo (`SYS-01`) | `vite.config.ts` throws on unconfigured non-demo build; `main.tsx` renders blocking setup alert instead of booting demo | `npm run build` PASS |
| Staging Firebase in Android release (`SYS-01`) | `android-app/build.gradle` `preReleaseBuild` rejects `emiguard-staging` project ID | Static check + Gradle config |
| Customer-accessible lock bypass (`DEV-03`) | Removed un-gated `Partial lock`/`Full lock`/`Unlock` (`simulatedOnly=false`) from `DeviceDiagnostics()` | `CustomerActivity.kt` read-only |
| Void/Release ACK deadlock (`AGR-02`) | `20261223001400`: allows `RELEASE_DEVICE` ACK on voided loans with net paid `= 0`, holds `devices.sold = true` until ACK, rejects open `return_cases` | `tests/p0-hardening.test.ts` PASS |
| `#36` restriction ACK regression (`DEV-02`) | Restored `#24` hard block rejecting `PARTIAL_RESTRICT`/`FULL_RESTRICT` ACKs | `npm test` 75/75 PASS |
| 5 `SECURITY DEFINER` RPCs missing AAL2 | Added `(auth.jwt()->>'aal') = 'aal2'` to `device_control_overview`, `device_sla_report`, `export_compliance_audit`, `guarantor_overview`, `data_management_summary` | `tests/p0-hardening.test.ts` PASS |
| Silent/unconsented location (`DEV-05`) | Added `location_consent_at`/`location_consent_by`, enforced opt-in server-side & on Android (`location_sharing_opt_in=false`), `REVOKE ALL` on `device_locations`, `SECURITY INVOKER` wrapper, updated KFS, `SECURITY.md`, HI/GU strings | `tests/p0-hardening.test.ts` PASS |
| CSV formula injection (`REP-01`) | Applied `csvCell()` to ledger and compliance audit CSV exports | `tests/p0-hardening.test.ts` PASS |
| Silent KYC metadata loss (`CUST-05`) | Checked `{ error }` from `record_kyc_document` RPC and deletes newly uploaded Storage object on failure | `tsc --noEmit` + `npm run build` |
| Fake client-side tokens/successes (`AGR-01`, `AGR-02`, `REL-01`) | Removed fake UUID generation & fake void/release confirmations | `admin-web` build PASS |
| Unrevoked private helper triggers | Revoked execute from `public, anon, authenticated` on 8 internal `emilock_private` trigger helpers | `npm test` 75/75 PASS |
| `sale_security_incidents` missing audit + `p_kind` | Added `compliance_audit_logs` write, allowlist validation, and `p_offset <= 10000` cap | `tests/p0-hardening.test.ts` PASS |
| `branch_admin` raw audit payload | Sanitized audit `details` to `branch`, `job`, `target_id_tail` | `npm test` 75/75 PASS |
| `customer-web` URL scheme & demo leak | Validated `https://` on `shop_maps_url`; hid unverified demo tab when Supabase active | `npm run build` PASS |
| Dev preview exposed in prod | Gated `DesignSystemPreview` (`page 16`) strictly to `import.meta.env.DEV` | `npm run build` PASS |
| `sw.js` route fallback | Route-aware fallback (`/customer-web/` → `customer-web/index.html`), bumped to `emiguard-shell-v2` | `public/sw.js` |

## Still Open / Requires External Authorization
- `public/assets/aistudio/` (4 tracked screenshots copied into `dist/` — awaiting owner approval to delete per rule #7).
- Staging migration push (`000800`, `001200`, `001300`, `001400`) after backup + restore drill.
- Android R8/ProGuard keep rules & `network_security_config.xml` evaluation with rotation plan.
- Live SMS/SMTP auth delivery, production Firebase project, Google Device Lock Controller (`DEV-02`), and Indian legal/DPDP counsel signoff (`GOV-01`).
