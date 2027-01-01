import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { assertNoPagesDotenv, assertPagesReleaseEnv } from "../scripts/check-pages-release-env.ts";

const production = "https://prod.example.test";
const staging = "https://stage.example.test";
const prod = {
  VITE_EMIGUARD_API_URL: production,
  VITE_EMIGUARD_API_PUBLIC_KEY: "sb_publishable_public_fixture",
  VITE_EMIGUARD_PROFILE: "production",
  VITE_EMIGUARD_PRODUCTION_URL: production,
  EMIGUARD_STAGING_BACKEND_URL: staging,
};
const stage = { ...prod, VITE_EMIGUARD_API_URL: staging, VITE_EMIGUARD_PROFILE: "staging" };

test("Pages release gate requires complete explicit production origin and public key", () => {
  assert.doesNotThrow(() => assertPagesReleaseEnv(prod, "production"));
  assert.doesNotThrow(() => assertPagesReleaseEnv({ ...prod, EMIGUARD_STAGING_BACKEND_URL: "" }, "production"));
  for (const name of ["VITE_EMIGUARD_API_URL", "VITE_EMIGUARD_API_PUBLIC_KEY", "VITE_EMIGUARD_PRODUCTION_URL", "VITE_EMIGUARD_PROFILE"])
    assert.throws(() => assertPagesReleaseEnv({ ...prod, [name]: "" }, "production"));
  assert.throws(() => assertPagesReleaseEnv({ ...prod, VITE_EMIGUARD_API_PUBLIC_KEY: "not-publishable" }, "production"));
  assert.throws(() => assertPagesReleaseEnv({ ...prod, VITE_EMIGUARD_API_PUBLIC_KEY: "", VITE_SUPABASE_PUBLISHABLE_KEY: prod.VITE_EMIGUARD_API_PUBLIC_KEY }, "production"));
  assert.throws(() => assertPagesReleaseEnv({ ...prod, VITE_SUPABASE_URL: staging, VITE_SUPABASE_PUBLISHABLE_KEY: prod.VITE_EMIGUARD_API_PUBLIC_KEY }, "production"));
  assert.throws(() => assertPagesReleaseEnv({ ...prod, EMIGUARD_ALLOW_UNCONFIGURED_BUILD: "true" }, "production"));
});

test("Pages release gate rejects known non-production projects and incorrect or invalid origin markers", () => {
  for (const value of ["https://zemqoiraiiuchmfukirf.supabase.co/", "https://xyynsnfibnyesekavpdt.supabase.co", "https://localhost", "https://127.0.0.2", "https://example.localhost", "https://[::1]", "http://prod.example.test", "https://prod.example.test/path", "https://user:pass@prod.example.test", "https://prod.example.test/?q=1", "https://prod.example.test/?", "https://prod.example.test/#x", "https://prod.example.test/a/.."]) {
    assert.throws(() => assertPagesReleaseEnv({ ...prod, VITE_EMIGUARD_API_URL: value, VITE_EMIGUARD_PRODUCTION_URL: value }, "production"));
  }
  assert.throws(() => assertPagesReleaseEnv({ ...prod, VITE_EMIGUARD_API_URL: staging }, "production"));
  assert.throws(() => assertPagesReleaseEnv({ ...prod, EMIGUARD_STAGING_BACKEND_URL: production + "/" }, "production"));
});

test("staging preview requires designated separate HTTPS staging backend and explicit staging profile", () => {
  assert.doesNotThrow(() => assertPagesReleaseEnv(stage, "staging"));
  for (const override of [
    { EMIGUARD_STAGING_BACKEND_URL: "" }, { VITE_EMIGUARD_API_URL: production },
    { VITE_EMIGUARD_PRODUCTION_URL: staging }, { VITE_EMIGUARD_PROFILE: "production" },
    { VITE_EMIGUARD_API_URL: "https://unrelated.example.test" },
    { VITE_EMIGUARD_API_PUBLIC_KEY: "" }, { VITE_EMIGUARD_PRODUCTION_URL: "https://zemqoiraiiuchmfukirf.supabase.co" },
  ]) assert.throws(() => assertPagesReleaseEnv({ ...stage, ...override }, "staging"));
});

test("Pages preparation rejects dotenv overrides but accepts the example", () => {
  const dir = mkdtempSync(join(tmpdir(), "emi-pages-config-"));
  try {
    writeFileSync(join(dir, ".env.example"), "");
    assert.doesNotThrow(() => assertNoPagesDotenv(dir));
    for (const name of [".env", ".env.local", ".env.production", ".env.staging.local"]) {
      writeFileSync(join(dir, name), "");
      assert.throws(() => assertNoPagesDotenv(dir));
      rmSync(join(dir, name));
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("Pages workflow binds only the explicit profile variables, and staging never reaches deployment", () => {
  const workflow = readFileSync(".github/workflows/static.yml", "utf8");
  const [, startProd] = workflow.split("\n  build_production:\n");
  assert.ok(startProd);
  const [prodJob, startStage] = startProd.split("\n  build_staging_preview:\n");
  assert.ok(startStage);
  const [stageJob, deployJob] = startStage.split("\n  deploy:\n");
  assert.ok(deployJob);
  const prodCondition = "if: ${{ github.ref == 'refs/heads/main' && (github.event_name == 'push' || (github.event_name == 'workflow_dispatch' && !inputs.staging_profile)) }}";
  assert.ok(prodJob.includes(prodCondition));
  assert.ok(deployJob.includes(prodCondition));
  assert.ok(stageJob.includes("if: ${{ github.event_name == 'workflow_dispatch' && inputs.staging_profile }}"));
  assert.match(deployJob, /needs: build_production/);
  assert.match(deployJob, /actions\/deploy-pages@v5/);
  assert.match(prodJob, /actions\/upload-pages-artifact@v3/);
  assert.match(prodJob, /VITE_EMIGUARD_API_URL: \$\{\{ vars\.EMIGUARD_PRODUCTION_ORIGIN \|\| secrets\.EMIGUARD_PRODUCTION_ORIGIN \}\}/);
  assert.match(prodJob, /VITE_EMIGUARD_API_PUBLIC_KEY: \$\{\{ vars\.EMIGUARD_PRODUCTION_PUBLISHABLE_KEY \|\| secrets\.EMIGUARD_PRODUCTION_PUBLISHABLE_KEY \}\}/);
  assert.match(prodJob, /VITE_EMIGUARD_PRODUCTION_URL: \$\{\{ vars\.EMIGUARD_PRODUCTION_ORIGIN \|\| secrets\.EMIGUARD_PRODUCTION_ORIGIN \}\}/);
  assert.match(prodJob, /check-pages-release-env\.ts --production/);
  assert.match(stageJob, /VITE_EMIGUARD_API_URL: \$\{\{ vars\.EMIGUARD_STAGING_BACKEND_URL \|\| secrets\.EMIGUARD_STAGING_BACKEND_URL \}\}/);
  assert.match(stageJob, /VITE_EMIGUARD_API_PUBLIC_KEY: \$\{\{ vars\.EMIGUARD_STAGING_PUBLISHABLE_KEY \|\| secrets\.EMIGUARD_STAGING_PUBLISHABLE_KEY \}\}/);
  assert.match(stageJob, /VITE_EMIGUARD_PRODUCTION_URL: \$\{\{ vars\.EMIGUARD_PRODUCTION_ORIGIN \|\| secrets\.EMIGUARD_PRODUCTION_ORIGIN \}\}/);
  assert.match(stageJob, /EMIGUARD_STAGING_BACKEND_URL: \$\{\{ vars\.EMIGUARD_STAGING_BACKEND_URL \|\| secrets\.EMIGUARD_STAGING_BACKEND_URL \}\}/);
  assert.match(stageJob, /check-pages-release-env\.ts --staging/);
  assert.doesNotMatch(stageJob, /(?:uses: actions\/(?:configure-pages|upload-pages-artifact|deploy-pages)|pages: write|id-token: write|name: github-pages)/);
  assert.match(stageJob, /actions\/upload-artifact@v4/);
  assert.match(stageJob, /EMIGuard-staging-preview-not-for-production/);
  assert.doesNotMatch(workflow, /zemqoiraiiuchmfukirf|xyynsnfibnyesekavpdt|vars\.VITE_SUPABASE_URL|vars\.EMIGUARD_BACKEND_URL|vars\.EMIGUARD_PUBLISHABLE_KEY/);
});
