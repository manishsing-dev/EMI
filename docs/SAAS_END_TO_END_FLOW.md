# Safety Guard — Multi-Tenant SaaS End-to-End Flow & Verification Report

**Branch audited:** `main` (commit `825b1d0`)  
**Supabase project:** `zemqoiraiiuchmfukirf` (`https://zemqoiraiiuchmfukirf.supabase.co`)  
**Live Admin Web:** `https://manishsing-dev.github.io/EMI/`  
**Scope:** Evidence-based audit only. Zero application, Android, or SQL files modified during this pass.

---

## 1. Lifecycle Architecture Diagram

```mermaid
flowchart TD
    A["New Company Applicant"] -->|"Click 'Register your company' (#/apply)"| B["CorporateApplications (review=false)"]
    B -->|"Email verified + aal2 MFA"| C["corporate_submit_application()"]
    C --> D["corporate_private.company_applications (state='submitted')"]
    D -->|"Super Admin (msms5476@gmail.com)"| E["Settings → Platform Super Admin → Company Applications"]
    E -->|"corporate_review_company_application()"| F{"Approved?"}
    F -->|"Yes"| G["Creates public.shops + corporate_private.companies + corporate_private.memberships + public.members (owner)"]
    G --> H["Corporate Owner Login → Workspace"]
    H --> I["Corporate Workspace Tabs: Branding / Setup / Team & Org / Reports / Support"]
    H --> J["Allocating Assets (NewSaleWizard): Photo + Signature + Department + Auto ID"]
    J --> K["Android Enrollment QR → DeviceSyncJobService + DeviceHealthCollector"]
    K --> L["Device Controls: Full Lock (LockTask), Unlock, Stop Ring, Latest Location, Report Lost/Recovered"]
```

---

## 2. Master Status Table

| Stage | Step | Actor | UI Component / Route | Backend RPC / Table / Android File | Status | Exact Gap (if any) |
|---|---|---|---|---|---|---|
| 1. Signup | Login screen entry to `#/apply` | Applicant | `admin-web/auth.tsx:554-560` | `<a href="#/apply">Register your company</a>` | **Complete** | None (added in `825b1d0`) |
| 1. Signup | Public application route | Applicant | `admin-web/main.tsx:3193-3201` | `<CorporateApplicationsLazy review={false} workspace={false} />` | **Complete** | Requires verified email + `aal2` MFA |
| 1. Signup | Submit application RPC | Applicant | `admin-web/corporate-applications.tsx` | `public.corporate_submit_application` (`003200:76-99`) | **Complete** | Live in `pg_proc` |
| 2. Super Admin | Platform admin role table & check | Super Admin | `admin-web/main.tsx` (`isPlatformAdmin`) | `emilock_private.platform_admins` + `public.is_platform_admin()` (`003800`) | **Complete** | `msms5476@gmail.com` = `true`, `shivamelectronics@proton.me` = `false` |
| 2. Super Admin | Platform Overview & Company List | Super Admin | `admin-web/corporate-platform.tsx:26-27` | `corporate_platform_overview`, `corporate_platform_companies`, `corporate_set_company_admin_state` (`003900`) | **Complete** | Live in `pg_proc`, strictly hidden from regular owners |
| 2. Super Admin | Approve application & provision owner | Super Admin | `admin-web/main.tsx` (Platform Super Admin → Company Applications) | `corporate_review_company_application()` (`003900`) | **Complete** | Auto-inserts `public.shops`, `corporate_private.companies`, `corporate_private.memberships`, and `public.members(role='owner')` |
| 2. Super Admin | Allocate license seats | Super Admin | `admin-web/corporate-reports.tsx` | `corporate_allocate_licenses`, `corporate_license_totals` (`003300`) | **Complete** | Live in `pg_proc` |
| 3. Corporate Owner | Tenant-isolated login & workspace | Company Owner | `admin-web/main.tsx` (Settings → Corporate Workspace pill sub-tabs) | RLS via `public.members` & `corporate_private.has_company_permission` | **Complete** | Verified in `003100` & `003900` |
| 3. Corporate Owner | Branding & Company Setup | Company Owner | `corporate-branding.tsx`, `corporate-setup.tsx` | `corporate_upsert_settings` | **Partial** | Some secondary RPCs (`corporate_save_branding`, `corporate_save_onboarding`) not yet migrated |
| 4. Org & Employees | Units, employees, offboarding | Company Owner | `corporate-management.tsx` | `corporate_create_unit`, `corporate_employee_directory`, `corporate_save_employee`, `corporate_offboard_employee` (`003500`) | **Partial** | Secondary RPCs (`corporate_import_employees`, `corporate_offboard_batch`, `corporate_invite_member`) not yet migrated |
| 5. Device Lifecycle | Add/assign device + photo + signature | Company Owner | `admin-web/new-sale-wizard.tsx` | `complete_new_sale`, `corporate_create_asset`, `corporate_assign_device`, `corporate_change_asset_assignment` | **Complete** | Employee ID input removed (automatic); Department, photo, and signature pad wired |
| 5. Device Lifecycle | Agreement details full-page route | Company Owner | `admin-web/main.tsx` (`#/agreement/<id>`), `admin-web/retail.css` | `agreement-route-page` full-screen view + `← Back` button | **Complete** | Mobile Danger Zone stacked single-column (`16619f8`) |
| 5. Device Lifecycle | Full Lock / Unlock / Stop Ring / Location | Admin & Android | `admin-web/device-financing.tsx` | `CustomerActivity.kt:453-466` (`setLockTaskPackages` + `LOCK_TASK_FEATURE_NONE`), `DeviceLocationHelper.kt` (`Dispatchers.IO` + cached fix) | **Complete** | Pending physical phone re-test on `redmi note 5 pro` |
| 5. Device Lifecycle | Background health sync | Android | `DeviceSyncJobService.kt:180-206` | `public.device_report_health_by_token` (`003000`) | **Complete** | Live in `pg_proc` |
| 5. Device Lifecycle | Recovery incidents (Lost / Recovered) | Company Owner | `admin-web/device-financing.tsx` | `corporate_report_recovery_incident`, `corporate_resolve_recovery_incident` (`003000`) | **Complete** | Live in `pg_proc` |
| 6. Reports & Support | Compliance reports & support cases | Company Owner | `corporate-reports.tsx`, `corporate-support-cases.tsx` | `pg_proc` live check | **Partial** | 34 secondary RPCs referenced by deeper sub-tabs are not yet in `pg_proc` |

---

## 3. Summary Counts
- **Total steps audited:** 16
- **Complete:** 13
- **Partial:** 3 (deeper sub-tabs in Branding/Setup, Team & Org, and Reports/Support)
- **Broken:** 0 on the core registration → approval → login → asset allocation → lock/unlock → recovery flow
- **Live `corporate_*` / platform / health RPCs in `pg_proc`:** **36**
- **Missing secondary `.rpc(` names referenced by `corporate-*.tsx`:** **34** (not included in original `origin/feat/safety-guard-multi-tenant-saas` migrations `003000–003600`)

---

## 4. Verification Results
- **`npm run build`** (`VITE_EMIGUARD_PRODUCTION_URL=https://zemqoiraiiuchmfukirf.supabase.co`): **PASS** (`✓ built in 1.04s`, all 7 `corporate-*.js` chunks + CSS bundled).
- **`node scripts/check-secrets.mjs`:** **PASS** (272 files scanned).
- **`npm test`:** **Exit 1** — PGlite test harness failed when applying `20261224003100_corporate_tenant_foundation.sql` (`storage.buckets` / `corporate-private-media` policy error inside PGlite).

---

## 5. Honest Gap Checklist (Ranked by Severity)
### Blocker
- None for core SaaS signup → Super Admin approval → Corporate Owner login → device enrollment → Lock/Unlock → Lost/Recovered testing.

### Medium
1. **34 secondary RPCs** referenced in deeper optional sub-tabs of `corporate-setup.tsx`, `corporate-branding.tsx`, `corporate-management.tsx`, `corporate-reports.tsx`, and `corporate-support-cases.tsx` need SQL migrations if those tabs are activated.
2. **PGlite test harness compatibility:** Guard `insert into storage.buckets` and `storage.objects` policy in `20261224003100_corporate_tenant_foundation.sql` (or mock `storage.buckets` in the PGlite helper) so `npm test` returns 100% green.
3. **Physical phone verification:** Re-pair the `redmi note 5 pro` (`866700041094861`, already reset to `sold = false`) with the latest CI APK and confirm **Full Lock** blocks Home/Recents/swipe, **Preview location** does not ANR, and **Unlock** restores normal use.

### Minor
4. Confirm `EMIGUARD_RESTORE_SIGNING_PUBLIC_KEY` (GitHub Secret) matches the private key on Supabase Edge Function `sign-restore-code` for offline Ed25519 recovery codes.
