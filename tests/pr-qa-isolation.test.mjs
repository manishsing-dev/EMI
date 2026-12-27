import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { assertFixtureEnv, assertNoViteEnvFiles, FIXTURE_ENV, verifyArtifact } from "../scripts/check-pr-qa-env.mjs";
import { resolveBackendConfig } from "../admin-web/src/shared/lib/backend-config.ts";

test("isolated PR configuration resolves both matching API aliases", () => {
  assert.doesNotThrow(() => assertFixtureEnv(FIXTURE_ENV));
  assert.deepEqual(resolveBackendConfig(FIXTURE_ENV), {
    origin: FIXTURE_ENV.VITE_EMIGUARD_API_URL,
    publicKey: FIXTURE_ENV.VITE_EMIGUARD_API_PUBLIC_KEY,
  });
});
test("rejects missing settings, other origins, production mode, extra Vite values and overrides", () => {
  for (const name of Object.keys(FIXTURE_ENV)) {
    const env = {...FIXTURE_ENV, [name]:""};
    assert.throws(() => assertFixtureEnv(env), /fixture setting/);
  }
  for (const override of [
    {VITE_EMIGUARD_API_URL:"https://other.invalid"},
    {VITE_SUPABASE_URL:"https://other.invalid"},
    {VITE_EMIGUARD_API_PUBLIC_KEY:"sb_publishable_OTHER"},
    {VITE_EMIGUARD_PROFILE:"production"},
    {VITE_EXTRA_BACKEND:"https://other.invalid"},
    {EMIGUARD_ALLOW_UNCONFIGURED_BUILD:"true"},
  ]) assert.throws(() => assertFixtureEnv({...FIXTURE_ENV,...override}));
});
test("existing backend resolver rejects alias conflicts and partial config", () => {
  assert.throws(() => resolveBackendConfig({...FIXTURE_ENV,VITE_SUPABASE_URL:"https://other.invalid"}));
  assert.throws(() => resolveBackendConfig({...FIXTURE_ENV,VITE_EMIGUARD_API_PUBLIC_KEY:""}));
});
test("existing staging config validation rejects production origin equality and profile mismatch", () => {
  function check(overrides = {}) {
    return spawnSync(process.execPath, ["tests/check-env.mjs","--staging"], {
      encoding:"utf8",
      env:{...FIXTURE_ENV,...overrides},
    });
  }
  assert.equal(check().status,0);
  assert.notEqual(check({VITE_EMIGUARD_PRODUCTION_URL:FIXTURE_ENV.VITE_SUPABASE_URL}).status,0);
  assert.notEqual(check({VITE_EMIGUARD_PROFILE:"production"}).status,0);
});
test("artifact verification requires compile-time fixture markers and adds explicit warning", () => {
  const dir = mkdtempSync(join(tmpdir(),"emi-qa-artifact-"));
  try {
    mkdirSync(join(dir,"assets"));
    const bundle = join(dir,"assets","app.js");
    writeFileSync(bundle,"console.log('no markers');");
    assert.throws(() => verifyArtifact(dir), /fixture API marker/);
    writeFileSync(bundle, JSON.stringify([FIXTURE_ENV.VITE_EMIGUARD_API_URL,FIXTURE_ENV.VITE_EMIGUARD_API_PUBLIC_KEY]));
    verifyArtifact(dir);
    assert.match(readFileSync(join(dir,"QA-ARTIFACT-NOTICE.txt"),"utf8"), /DO NOT DEPLOY/);
  } finally {rmSync(dir,{recursive:true,force:true});}
});

test("rejects any build-time dotenv files rather than reading their contents", () => {
  const dir = mkdtempSync(join(tmpdir(),"emi-qa-env-"));
  try {
    assert.doesNotThrow(() => assertNoViteEnvFiles(dir));
    for (const name of [".env", ".env.local", ".env.production", ".env.production.local"]) {
      const file = join(dir,name);
      writeFileSync(file,"VITE_UNEXPECTED=fixture");
      assert.throws(() => assertNoViteEnvFiles(dir), /Unexpected Vite env file/);
      rmSync(file);
    }
  } finally {rmSync(dir,{recursive:true,force:true});}
});
