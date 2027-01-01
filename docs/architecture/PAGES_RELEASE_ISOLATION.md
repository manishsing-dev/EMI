# Fail-closed GitHub Pages build configuration

The Pages workflow accepts only explicitly declared profile-specific configuration. It no longer falls back to a legacy web URL or known development project. The guard is offline, validates HTTPS origins and public-key type, refuses dotenv/build overrides, and rejects known development/staging project identities as the production origin. It cannot prove that a publishable key belongs to an origin without a separate authorized hosted integration check.

## Production Pages

A push to `main` or a manual dispatch from `main` with `staging_profile=false` requires repository variables or secrets named `EMIGUARD_PRODUCTION_ORIGIN` and `EMIGUARD_PRODUCTION_PUBLISHABLE_KEY`. The selected API origin must equal that explicit production marker. If `EMIGUARD_STAGING_BACKEND_URL` is configured, it must be distinct. Legacy/generic variable names no longer substitute for these settings, so a missing configuration fails before dependency installation instead of publishing a build against development. Production build/upload and deploy have separate permissions, and no deployment can run for the staging choice.

## Isolated staging preview

Manual dispatch with `staging_profile=true` requires `EMIGUARD_STAGING_BACKEND_URL` and `EMIGUARD_STAGING_PUBLISHABLE_KEY`, plus the explicit distinct `EMIGUARD_PRODUCTION_ORIGIN` marker. It creates an ordinary short-retention `EMIGuard-staging-preview-not-for-production` artifact with a warning file, not a Pages artifact. There is no Pages configuration/deploy step in this job. Staging must be reviewed only on a separate authorized staging environment or local host; never unpack it on production Pages. The PR fixture artifact workflow remains unchanged.

These are source guards and do not modify any GitHub settings, provider project, or deployed website. Actual production/staging configuration, backup/recovery, authorized account testing, and deployment approval remain separate release gates. For offline negative tests run `node --test tests/pages-release-guard.test.ts`.
