# EMIGuard Project Status

**Active branch:** `dev/master-continuation-p0` (branched from `main` @ **`7646e0a`**)  
**Backend:** Original Supabase PostgreSQL project (`zemqoiraiiuchmfukirf`, Mumbai) — **NOT** Firebase (`Wanderlust-explore/Ai-Emi-Management`).  
**Migrations live & verified:** **19/19** (`applied_migrations = 19`, `rls_tables_enabled = 13/13`, `complete_new_sale_overloads = 2`, `ist_window = f,t,t,f`, `imei_masking = f,t`).  
**Real consumer financing restrictions:** **DISABLED** (`BuildConfig.ENABLE_REAL_RESTRICTIONS = false`) pending **`EMIA-010`** (Globetek / Trustonic) and **`EMIA-025`** (legal / RBI-2026 review).

## Module Summary
| Module | Implementation Status | Verification Status |
| --- | --- | --- |
| Supabase schema & RLS (19 migrations) | Complete | Live verified on `zemqoiraiiuchmfukirf` (**`EMIA-011` QA Passed**) |
| Admin Web Portal (4-step New Sale, Guarantors, Compatibility, Reports) | Complete | `npm test` **50/50**, `npm run build` **PASS**, `test:browser` **PASS** |
| Learning Center & Offline HTML Guide | Merged (`a45cd47`) | 7-viewport Playwright + offline `file://` **PASS** |
| Customer Web Portal (live hash-fragment link) | Complete | Build + token RPC PGlite tests **PASS** |
| Native Android Customer App (5-tab Material 3 + 16 `Emi*` components) | Merged (`7646e0a`) + Session hardening on `dev/master-continuation-p0` | Pending final `task-1427` count (19 expected) |
| Encrypted Persistent Session + Single-Flight Refresh | Complete (`SessionCoordinator.kt`) | Unit tests in `PortalSessionLifecycleTest.kt` |
| QR Payload Separation (`EMIA-032`, `EMIA-034`) | Complete | `parseQrPayloadKind` + `jsQR` round-trip + `tests/auth.mjs` `"Pending Scan"` **PASS** |
| Physical multi-OEM hardware QA (`EMIA-006/007/021/031`) | Guide & matrix ready | **Open — pending spare hardware / AVD** |
| Official DLC & RBI-2026 legal signoff (`EMIA-010`, `EMIA-025`, `GOV-01`, `DEV-02`) | Provider contract preserved | **Externally Blocked** |
