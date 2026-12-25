# 13 — Master Implementation Prompt (Evidence-Based Remediation)

Use the prompt below for the next implementation session. It contains **only** verified defects, missing wiring, justified improvements, and high-value product additions discovered in the 2026-12-23 audit — excluding already-verified working functionality and strictly excluding Family Guard.

---

```markdown
# EMIGuard P0/P1 Remediation & Production Hardening Implementation

## Strict Scope & Safety Rules
- Work exclusively on the original EMIGuard `main` branch (HEAD `c8f5483` + reviewed v0.18 staged changes).
- Do NOT merge or introduce Family Guard functionality or migrations.
- Do NOT reset the database, delete existing business data, expose secrets, or run destructive production migrations without explicit authorization.
- Keep `BuildConfig.ENABLE_REAL_RESTRICTIONS = false` until official Google Device Lock Controller onboarding (`DEV-02`) and legal signoff (`GOV-01`) are complete.
- Follow existing TypeScript strict mode, integer paise (`bigint` / `parseHundredths()`), Tailwind/design-token conventions, and Android Compose patterns.

## Batch 1 — P0 Critical Security, Privacy & Data-Integrity Fixes (Must Complete First)

1. **Production Demo Fallback & Release Guard (`SYS-01`):**
   - In `admin-web/main.tsx:2803-2807` and `vite.config.ts:4-17`, stop silently falling back to PGlite demo mode (`Metro Mobiles`) when `VITE_SUPABASE_URL` or `VITE_SUPABASE_PUBLISHABLE_KEY` is missing or invalid in non-demo production builds. Fail build or render a blocking setup error.
   - In `android-app/build.gradle:96-109`, make `preReleaseBuild` reject `emiguard-staging` Firebase configuration (`google-services.json` / `EMIGUARD_FIREBASE_PROJECT_ID`).

2. **Android Customer Policy Bypass (`DEV-03`):**
   - In `android-app/src/main/java/in/emiguard/portal/CustomerActivity.kt:854-910` (`DeviceDiagnostics`), remove or strictly disable the un-gated `Partial lock` / `Full lock` / `Unlock` buttons that pass `simulatedOnly = false` directly to `DeviceControlManager.applyPlanVerified`. Never bypass `ENABLE_REAL_RESTRICTIONS`, `DevicePolicyEngine`, 30/60 DPD, dispute hold, or zero-balance rules.

3. **Corrective SQL Migration `20261223001300_audit_p0_hardening.sql` (Additive & Reviewed):**
   - Fix `emilock_private.device_ack_command` regression from `20261223000900`:
     - Restore `20261222210000`'s hard block rejecting `PARTIAL_RESTRICT`/`FULL_RESTRICT` ACKs until a commercial provider is enabled.
     - Allow `RELEASE_DEVICE` ACK when `agreements.voided_at IS NOT NULL` (fixing the deadlock with `void_wrong_sale` in `#39`).
   - Fix `emilock_private.void_wrong_sale`:
     - Do NOT set `devices.sold = false` while `v_has_enrollment AND NOT v_release_confirmed`.
     - Check open `emilock_private.return_cases` before voiding.
   - Add mandatory `(auth.jwt()->>'aal') = 'aal2'` checks to:
     - `emilock_private.device_control_overview(uuid)`
     - `emilock_private.device_sla_report(uuid)`
     - `emilock_private.export_compliance_audit(uuid)`
     - `emilock_private.guarantor_overview(uuid)`
     - `emilock_private.data_management_summary(uuid)`
   - Lock down `public.device_locations` (`REVOKE ALL FROM public, anon, authenticated`, explicit consent/retention columns, change `ON DELETE CASCADE` to `RESTRICT`), remove redundant double `SECURITY DEFINER` on `public.device_report_location`, and revoke public/anon/authenticated execute on the 11 unrevoked `emilock_private` helpers.
   - Fix `check_entry` to enforce `return_closed_at IS NULL`.
   - Fix `return_console` to validate `refund <= net_paid` (not `a.price`) and post a ledger reversal entry on refund completion.
   - Harden `cancel_agreement` (cancel pending restrictions, block future restrictions/payments) and `archive_agreement` (require confirmed release when enrolled).
   - Fix `update_agreement_enrollment_status` (`#38`) to check `emilock_private.release_receipts` instead of only heartbeats, and add missing `compliance_audit_logs` write in `sale_security_incidents` (`#35`) plus `p_kind` allowlist and `p_offset` cap.
   - Fix paise truncation in `device_sla_report` (`#13:957-961`) and sanitize raw `p_data` in `branch_admin:69`.
   - Add the 7 missing performance indexes identified in `docs/audit/08-supabase-and-migration-audit.md`.

4. **Live Location Privacy Alignment (`DEV-05`):**
   - Gate `LOCATE_DEVICE` behind explicit recorded customer opt-in consent, a prominent in-app disclosure dialog, an active notification whenever location is requested, and a 30-day retention purge (or disable behind a default-off feature flag pending legal signoff).
   - Reconcile KFS document text (`issue_document()`), `README.md`, `SECURITY.md`, `ANDROID_BUILD_REPORT.md`, and `values-hi`/`values-gu/strings.xml:97,105` with actual `AndroidManifest.xml` permissions (`CAMERA`, `VIBRATE`, `ACCESS_COARSE_LOCATION`, `ACCESS_FINE_LOCATION`).

5. **Web Security & Silent Data-Loss Quick Fixes (`REP-01`, `CUST-05`, `SYS-07`):**
   - Apply `csvCell()` to ledger export (`admin-web/main.tsx:1430`) and audit CSV export (`admin-web/src/modules/devices/pages/device-financing.tsx:582`).
   - Check `{ error }` returned by `record_kyc_document` in `admin-web/src/shared/lib/hosted.ts:271-279`; remove the uploaded Storage object if the RPC fails.
   - Remove unreferenced `public/assets/aistudio/` screenshots (1.95 MB copied into `dist/`), fix `scripts/staging-bundle.mjs` (remove hardcoded `!== 34`), add `lint:tokens` to `.github/workflows/ci.yml`, clean up root `.log` files, and harden `scripts/build-android.{ps1,sh}` against stale APK exports (add secret scan, Base64URL QR checksum, and `apksigner verify` to `.ps1`).

## Batch 2 — P1 Workflow Completion & Android Reliability

1. **Wire Migration `#39` RPCs & Remove Fake Fallbacks (`AGR-01`, `AGR-02`, `AGR-03`, `AGR-04`, `INV-02`, `DAT-01`):**
   - Wire `set_inventory_integration`, `cancel_agreement`, `archive_agreement`, and `data_management_summary` in `admin-web/src/shared/lib/hosted.ts`, `data-management.tsx`, `void-wizard.tsx`, and `main.tsx` (replacing the stub Cancel button and localStorage-only toggle).
   - Remove fake client-side UUID token generation (`main.tsx:1954-1959, 2331`, `device-financing.tsx:530,549`), fake `void-wizard.tsx:56-60` success, and fake `release-wizard.tsx:166-175` Stage 5 advance.
   - Remove `'verified'` from manual dropdown (`new-sale-wizard.tsx:1401`) and `canTransitionEnrollment` (`sale-utils.ts:255`).

2. **Fix Android Enrollment, Revocation & Release Lifecycle (`ENR-04`, `ENR-05`, `REL-01`):**
   - Fix `PortalRepository.kt:335` so HTTP `401` on enrollment-token calls triggers State D (`REVOKED_OR_EXPIRED`), and make `clearEnrollmentForRecovery()` / `signOut()` wipe plaintext `loan_id`/`applied_state` and cancel `JobScheduler`.
   - Persist `enc_agreement_id_v1` in `EmiguardDeviceAdminReceiver.saveProvisioningExtras`.
   - On confirmed release, cancel periodic `JOB_ID=202609` and delete AndroidKeyStore keys.
   - Wire `refreshReleaseStatus()` (`release-wizard.tsx:136`) to a visible Refresh button on Stage 5 and fix `"5-stage"` labels to `"6-stage"`.
   - Fix `DeviceRingManager.kt` to restore original `STREAM_ALARM` volume and run `MediaPlayer.prepare()` off the UI thread.
   - Fix `DeviceSyncJobService.kt:260` `delivery.hashCode()` JobID collision risk.

3. **Web UX, PDF & Customer Portal Fixes (`CUST-03`, `DOC-01`, `AGR-06`, `AGR-07`, `POR-01`, `POR-02`):**
   - Add standalone customer profile edit in Customers directory; editable KYC review notes; paginate `listKycMeta()` and `storage.list`.
   - Support Unicode (Devanagari/Gujarati) rendering in PDFs (`admin-web/src/shared/lib/pdf.ts`).
   - Show replacement device model/serial instead of raw UUID in `returns.tsx:214`; fix `sale-timeline.ts:55,68` field mismatch (`posted`/`opened`).
   - Validate `https://` scheme on `live.shop_maps_url` in `customer-web/portal.tsx:311`, hide `"Offline demo file (unverified)"` tab in hosted mode, add theme toggle, and fix `public/sw.js` route-aware offline fallback.
   - Remove dev/ADB/`simulated` copy from Android release UI, fix `QrScannerOverlay` TalkBack focus bleed, and localize hardcoded Compose strings into Hindi/Gujarati.
   - Gate `design-system-preview.tsx` (`page 16`) to `import.meta.env.DEV`.
   - Enable R8/ProGuard and add `network_security_config.xml` for Android `release` builds.

## Batch 3 — Automated Verification Suite (Must Pass Before Staging Push)

- Add PGlite integration tests for migration `#39` + new `#40` (`001300`): void-enrolled-device release ACK, `devices.sold` held until ACK, `cancel_agreement`, `archive_agreement`, `set_inventory_integration`, `data_management_summary`, 5 AAL2 denials, `return_closed_at` payment rejection, and refund cap `<= net_paid`.
- Add same-shop **cross-branch isolation** test (Branch A staff vs Branch B records).
- Add financial rounding/leap-year/odd-tenure test matrix.
- Add full PGlite release-ACK + certificate gating test.
- Add Android unit tests for `PortalRepository` HTTP 401 behavior and `EmiguardDeviceAdminReceiver` provisioning extras.
- Verify `npx tsc --noEmit`, `npm run lint:tokens`, `npm test`, `npm run build`, `npm run test:browser`, and Android `testDebugUnitTest assembleDebug lintDebug` all pass.

## Staging Deployment Gate (Requires Separate Authorization)
- Take and restore-test a staging backup (`OPS-02`), inspect `supabase_migrations.schema_migrations`, apply `000800`, `001200`, and `001300` in order, then re-run read-only probes confirming zero `404 / PGRST202` errors and decide whether to enable Phone Auth SMS provider on staging.
```
