# EMIGuard Development Progress

- **Baseline (`daae6f3`):** 4-step New Sale wizard, ad-hoc devices, returning customer lookup, QR SVG encoder (v1–v10).
- **Phase 1 Stabilization (`c86163f` → `b1070a0` → merged to `main` at `be44b06`):**
  - Persisted QR enrollment + shop provisioning defaults + anonymous token-backed DPC sync (Migration #16).
  - Shop support address, phone & HTTPS Maps link (Migration #17).
  - DPC safety hardening (`applyPlanVerified`, deferred release ACK, central `evaluateCommandPlan`, `ENABLE_REAL_RESTRICTIONS=false` default, per-execution `activeJob`, sync error persistence).
  - Live `customer-web` borrower portal, role-gated `workspace.sales`, dead-code cleanup, JUnit test suite, and CI workflow.
- **Phase 2 Final Stabilization (`dev/final-stabilization-phase-2`):**
  - Android Keystore AES-256-GCM credential storage (`SecureDpcStore.kt`) with legacy plaintext migration & tamper-safe tests (`EMIA-009`).
  - URL hash-fragment borrower link + immediate address-bar scrubbing in `customer-web/portal.tsx` (`EMIA-014`, security §9).
  - Clean blank-DB 17-migration + zero-`42725` + full §11 business acceptance test (`tests/acceptance.test.ts`).
  - CI extended to `main` pushes + Android `lintDebug`.
  - Complete release/QA documentation (`ANDROID_DEVICE_QA_MATRIX.md`, `STAGING_VALIDATION_REPORT.md`, `RELEASE_CHECKLIST.md`, `ISSUE_RESOLUTION_LOG.md`, updated `PRODUCTION_READINESS.md`).
