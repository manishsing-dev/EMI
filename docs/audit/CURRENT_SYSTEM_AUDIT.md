# Safety Guard Phase 0 audit

**Decision requested:** Approve an additive migration that retains `shops.id` as the company identity, separates corporate assets from financing agreements, and makes tenant isolation a release gate before expanding enrollment.

**Baseline:** Local `main` at `c439b90`. The two existing untracked handoff and migration audit files were read as historical evidence. Scope covered the tracked repository surfaces including the corporate and legacy web routes, both Android Gradle projects, Family Guard, database migrations, Edge Functions, shared tokens, provisioning and CI. The [feature register](FEATURE_STATUS_MATRIX.md), [security register](SECURITY_AND_TENANT_ISOLATION.md) and [UI register](UI_UX_AUDIT.md) carry the finding IDs, evidence and acceptance criteria.

## What the existing system does

- **Admin web:** `admin-web/auth.tsx:109–123` creates a workspace and requests its initial snapshot. `admin-web/main.tsx:844` renders a dedicated corporate header, then passes loan rows to `DeviceFinancing`. That component enters the corporate console at `admin-web/device-financing.tsx:769`, before its factory-reset QR construction. `admin-web/corporate-mdm.tsx` supplies employee, assignment, command request, branding, policy, consent publication and managed app forms.
- **Agent:** `android-app/src/main/java/in/emiguard/portal/` contains provisioning receivers, credential/session restoration, sync, command execution, Compose UI, policy and recovery logic. The corporate presentation still sits in `ui/EmiCustomerApp.kt`. The Android admin app in `android-admin/` has its own session, finance models, tests and build. Treat it as a legacy surface until it has a corporate permission model. `customer-web/` and `family-guard/` are separate product flows.
- **Database:** Review active `supabase/migrations/` in execution order. The core anchors are shops, members, customers, devices and agreements. Corporate migrations 02700–02900 add mode, employees, assignment history, managed app requests, policy/settings, consent and private media. Branch access comes from the branch staff migration, with a different model from the proposed hierarchy. Archived Family Guard migrations and the disabled restriction script are historical. The current deployment's effective grants and migration ledger require a catalog read.
- **Integrations:** `integration-health` provides provider readiness responses. `push-dispatch` uses separate authorization and delivery code, with FCM as wakeup and sync as the source of truth. `sign-restore-code` issues offline recovery material for the existing Android client. `razorpay-sandbox` belongs to the legacy financing path. Managed Google Play currently stops at the app request queue. See `supabase/functions/` and `supabase/config.jsonc`.
- **Release:** Corporate Pages/APK workflow runs on the old feature branch and by manual dispatch. `static.yml` is a separate manual Pages workflow. Main CI and admin Android jobs do not constitute a corporate release. Signing and APK certificate continuity require dedicated verification.

## Company literals and coupling

| Location | Observation |
|---|---|
| `admin-web/main.tsx:848–857`, corporate Android UI, corporate workflow and operations guide | Safety Guard as platform branding is intentional. Company name must come from the active company record. Verify any fallbacks use neutral text or tenant settings. |
| `CORPORATE_MDM_HANDOFF.md` | Records a named seed organization and fixed UUID. That exact UUID did not appear in the application or workflow source paths searched. |
| `.github/workflows/corporate-mdm-release.yml:23–27,103–124` | Hardcoded backend fallback and one configured shop for release metadata. |
| `scripts/configure-staging-push.ps1`, `scripts/check-staging-customer.mjs`, `supabase/prepare-staging-push.sql`, `android-app/build.gradle:241–243` | Same project identifier appears in staging tooling and Android production validation. Confirm environment identity because the handoff also labels that project as the live app backend. |
| `admin-web/auth.tsx`, `main.tsx`, `device-financing.tsx`, `corporate-mdm.tsx` | Corporate bootstrap depends on the existing workspace/snapshot, asset selection depends on a loan ID, and QR uses an agreement ID. Selected device, token and employee state need tenant-scoped lifetime. |
| Migrations 02700–02900, credential lifecycle migration 01900, Android `CustomerActivity.kt`, `FinancingProvider.kt`, `DeviceSyncJobService.kt` | Commands, assignment, policy overrides, device lookup, enrollment, consent and recovery consume agreement/loan IDs or existing credential contracts. Preserve a verified compatibility mapping during migration. |

## Evidence limits

| Check | Phase 0 result |
|---|---|
| `npm test` | 123 passed, 0 failures, including corporate source/contract checks and existing embedded PostgreSQL tests. Corporate static assertions do not demonstrate full hosted tenant isolation. |
| Corporate web build | TypeScript and Vite passed using an inert fixture project origin and publishable-key placeholder, with output in a temporary directory. The local deployment configuration lacked `VITE_EMIGUARD_PRODUCTION_URL`. |
| Web bundle baseline | Build emitted a 466.47 kB retail JS chunk (134.12 kB gzip) and a 147.12 kB retail stylesheet (25.83 kB gzip). These are emitted asset sizes. Authenticated request waterfalls and runtime timings remain unmeasured. |
| Android debug tests and assemble | Gradle wrapper stopped before tasks while trying to download Gradle 8.13, with sandbox network permission denied. No fresh APK or hardware verification. |
| Database baseline | 56 active SQL migration files in the checkout. Hosted migration history and effective schema were not rechecked. |

The SQL repository is the available schema baseline. The historical permission audit reports remote version drift. A fresh authorized catalog, linked environment identification, production data/counts, protected workflow settings, Android hardware outcomes and signing provenance are unverified. The public site was unreachable through the web tool. No active device commands, live tests or hosted database writes were run. See the roadmap for the staging and physical evidence gate.
