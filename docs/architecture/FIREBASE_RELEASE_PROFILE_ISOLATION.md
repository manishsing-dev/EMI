# Android release Firebase profile isolation

This is a source-only configuration change. It does not change GitHub variables or secrets, deploy a workflow, configure Firebase, modify a database, grant access, or sign an APK. Do not overwrite the existing generic `EMIGUARD_FIREBASE_*` values: original development QA explicitly depends on that separate configuration.

## Explicit client configuration

Set the eight profile-specific repository/environment variables (or secrets with the same names) only after confirming the authorized Firebase projects and their Android app registration:

| Production | Staging |
| --- | --- |
| `EMIGUARD_PRODUCTION_FIREBASE_APP_ID` | `EMIGUARD_STAGING_FIREBASE_APP_ID` |
| `EMIGUARD_PRODUCTION_FIREBASE_API_KEY` | `EMIGUARD_STAGING_FIREBASE_API_KEY` |
| `EMIGUARD_PRODUCTION_FIREBASE_PROJECT_ID` | `EMIGUARD_STAGING_FIREBASE_PROJECT_ID` |
| `EMIGUARD_PRODUCTION_FIREBASE_SENDER_ID` | `EMIGUARD_STAGING_FIREBASE_SENDER_ID` |

Both projects must have different project and sender IDs. The Android app ID must be `1:<selected sender ID>:android:<app identifier>`. The selected workflow maps only its own tuple into the existing four generic **runtime** variable names; no generic repository fallback is accepted. Project and sender markers for both profiles are required, but the other profile's API key and app ID are not supplied to the job. The preflight checks syntax, selected project/sender equality and cross-profile separation offline before backend calls or build/release actions. It cannot prove a Firebase registration, API-key ownership or real push delivery without separately authorized provider/handset testing. Keep Firebase service-account credentials out of Android/client configuration.

## Workflow inventory

- Production: `android-production-artifacts.yml` **customer-production** (retail production restrictions remain disabled), `safety-guard-production-artifacts.yml` (corporate), `corporate-mdm-release.yml` (corporate publishing). All use the existing protected production validator plus profile checks. Native `admin-production` has no Firebase settings and retains the existing signing checks.
- Separate staging integration: `staging-apk.yml`, `qa-auto-release.yml`, and `safety-guard-corporate-qa.yml` select the staging tuple and run the shared offline guard before their existing backend checks. The latter already used stage-prefixed variables; it now shares the same validation.
- Original development QA: `customer-development-qa.yml` and `safety-guard-original-development-qa.yml` intentionally remain unchanged, including original dev endpoint and real-restrictions-disabled guards. `safety-guard-staging.yml` is a legacy debug artifact workflow with no Firebase settings; it remains unconfigured for push. Local Gradle/`google-services.json` and the existing separately scoped staging push setup script were not changed. Direct local release builds still require an independently verified configuration and should not be treated as equivalent to the workflow preflight.

## Remaining release concern (not changed)

The existing `corporate-mdm-release.yml` publish step accepts `EMIGUARD_SHOP_ID` but does not filter its service-role query by it. It iterates **every** company-mode shop and syncs APK metadata, so the blast radius is broader than that variable suggests; side effects may also be partial if one write fails. Device distribution scope, release permissions, signing, and service-role use remain unchanged here. Review and explicitly approve the intended target scope before any release; a targeted dry-run/default-deny distribution policy is a separate decision. No publishing or metadata sync was attempted.

Offline regression: `node --test tests/firebase-profile-env.test.ts` verifies the synthetic tuples, missing/mixed fields, preserved admin signing preflight behavior and all mapped/legacy workflow consumers.
