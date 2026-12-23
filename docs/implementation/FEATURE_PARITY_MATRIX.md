# Feature Parity Matrix (Web, Customer Android & Native Admin Android)

See [android-admin/FEATURE_PARITY.md](file:///d:/Project%20Repos/EMI/android-admin/FEATURE_PARITY.md) for the full 76-row baseline parity table and [14-feature-registry.json](file:///d:/Project%20Repos/EMI/docs/audit/14-feature-registry.json) for the audit registry.

## Key Status Deltas Achieved in This Remediation

| Feature ID | Before Audit | After Remediation | Notes |
| --- | --- | --- | --- |
| `SYS-01` | BROKEN | **FIXED (Local Verified)** | Web build/boot fail closed without Supabase; Android release rejects `emiguard-staging` Firebase |
| `DEV-03` | BROKEN | **FIXED (Local Verified)** | Customer `DeviceDiagnostics` is read-only (no `simulatedOnly=false` lock bypass) |
| `AGR-02` | BROKEN | **FIXED (SQL/PGlite Verified)** | Void/release ACK deadlock fixed (both `voided_at` and settlement-check guards!); `devices.sold` held until ACK; fake demo success removed |
| `DEV-02` | BLOCKED (Regression) | **BLOCKED (Safety Restored)** | `#24` restriction ACK hard block restored; commercial onboarding still external |
| `DEV-05` | BROKEN | **FIXED (Opt-In Default OFF)** | Server & Android consent gate, `REVOKE ALL`, KFS & HI/GU strings aligned |
| `CUST-06`, `DEV-01`, `REP-01`, `DAT-01` | Missing AAL2 / CSV bug | **FIXED (SQL/Web Verified)** | All 5 `SECURITY DEFINER` RPCs enforce `aal2`; `csvCell()` applied to exports |
| `CUST-05` | BROKEN | **FIXED (Local Verified)** | `record_kyc_document` RPC error checked + Storage cleanup rollback + reviewer note input |
| `INV-02`, `AGR-03`, `AGR-04` | LocalStorage / Backend-only | **WIRED (Needs Staging Deploy)** | Connected to `set_inventory_integration`, `cancel_agreement`, `data_management_summary` |
| `ENR-04`, `ENR-05` | BROKEN / PARTIAL | **FIXED (Local Verified)** | `enc_agreement_id_v1` persisted on provisioning; HTTP 401 triggers State D; cleanup cancels jobs |
| `REL-01` | PARTIAL | **FIXED (UI/SQL Verified)** | Refresh button wired on Stage 5; `"5-stage"` → `"6-stage"`; post-release cancels `JOB_ID` & deletes Keystore keys |
| `SEC-01` | BROKEN (Staging 404) | **HARDENED (Needs Staging Deploy)** | Audit logging + `p_kind` allowlist + offset cap added |
| `POR-01` | Partial | **HARDENED (Local Verified)** | `https://` scheme validation on `shop_maps_url`; demo tab hidden in hosted mode |
| `SYS-07` | PARTIAL | **HARDENED (Local Verified)** | `staging-bundle.mjs`, `build-android.ps1`, CI `lint:tokens`, `sw.js` v2 fixed |
