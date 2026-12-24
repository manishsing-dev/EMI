# Prioritized implementation roadmap

Phase 0 ends with an approval checkpoint. Deployment and live data changes require separate authorization. After plan approval use `feat/safety-guard-multi-tenant-saas` and small reviewable changes against main while retaining legacy.

| Phase | Priority and scope | Required acceptance evidence |
|---|---|---|
| 0 | Audit, baseline and proposed architecture | Ten documents, documented gaps and explicit plan approval |
| 1 | Tenant identity, RLS, role, storage and migration safety | Catalog reconciliation, backup restore drill, cross-tenant staging gate and counts |
| 2 | Platform control plane and safe admin lifecycle | Role/step-up tests, real usage totals and support-grant audit |
| 3 | Registration and approvals | Verified email/MFA, all review states, idempotent approval and no self-approval |
| 4 | Licenses and enrollment lifecycle | Concurrent quota, token lifecycle and authorized provisioning contract tests |
| 5 | Guided company setup | Resume, back navigation, invited role scopes and realistic empty states |
| 6 | Company workspace and organizational units | Verified totals, bounded queries and hierarchy constraints |
| 7 | Employee and asset lifecycle | Finance-independent asset, validation/export scopes, assignment revocation and handover |
| 8 | Android corporate companion | Signed upgrade, authorized onboarding, offline/reboot and public display verification |
| 9 | Versioned consent, policy and supported management | Assignment-specific consent, wired policy verification, auditable commands and recovery |
| 10 | Shared design system | Light/dark, keyboard, screen reader and all eight viewport checks |
| 11 | Performance and isolation hardening | Before/after metrics, direct API/Storage/RPC and role regression gates |
| 12 | Staging and readiness | Approved signed build, end-to-end staged and physical tests, rollback rehearsal and production decision |

The UI and accessibility work starts with the first new route. Release fixtures use A with 100 seats, B with 50 and C pending. Stage test runs cover verification/MFA, approval, license concurrency, enrollment, acknowledgements, assignment/return/reassignment, offboarding, suspension/reactivation, session expiration, API and media isolation, roles, audit, responsiveness, theme, recovery and release. Run corporate and legacy build/unit checks, hosted migration/Edge integration, and physical tests only on authorized company-owned devices.

## External dependencies and decisions

- Verified read-only catalog and deployment history access to identify the serving project and resolve migration drift. Isolated staging and verified backup/restore are prerequisites for schema work.
- Approved Android management provider/enterprise, credentials and quota for the target ownership model. Managed Play and website policy depend on provider support. Validate companion versus provider DPC ownership on the bench before committing a rollout.
- Stable APK signing certificate/key in the release secret store, provisionable HTTPS APK, verified checksum, FCM wakeup credentials, offline recovery public key and server-only signer. Physical QA spans representative factory-reset devices and tested upgrades.
- Protected GitHub CI environment, one publishing workflow, auditable production promotion, verified main SHA and release authorization.
- Approved corporate terms/disclosure, company verification rules, offboarding/privacy policy and access to test identities. Staging validates the exact document versions and acknowledgement needed for rollout.

At implementation closeout deliver architecture/ERD and migration/RLS references, role and feature matrices, desktop/mobile screenshots, platform/company/employee guides, enrollment/license guides, web and Android build/deploy steps, test and hardware evidence, security/limits/dependency reports, rollback and readiness decision.
