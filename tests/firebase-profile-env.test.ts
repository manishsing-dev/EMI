import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { assertFirebaseProfileEnv } from "../scripts/validate-firebase-profile-env.ts";

const markers = {
  EMIGUARD_PRODUCTION_FIREBASE_PROJECT_ID: "mock-prod",
  EMIGUARD_PRODUCTION_FIREBASE_SENDER_ID: "123456789012",
  EMIGUARD_STAGING_FIREBASE_PROJECT_ID: "mock-staging",
  EMIGUARD_STAGING_FIREBASE_SENDER_ID: "987654321098",
};
const prod = {
  ...markers,
  EMIGUARD_FIREBASE_PROJECT_ID: markers.EMIGUARD_PRODUCTION_FIREBASE_PROJECT_ID,
  EMIGUARD_FIREBASE_SENDER_ID: markers.EMIGUARD_PRODUCTION_FIREBASE_SENDER_ID,
  EMIGUARD_FIREBASE_APP_ID: `1:${markers.EMIGUARD_PRODUCTION_FIREBASE_SENDER_ID}:android:fakeprod`,
  EMIGUARD_FIREBASE_API_KEY: "fixture-prod-only",
};
const stage = {
  ...markers,
  EMIGUARD_FIREBASE_PROJECT_ID: markers.EMIGUARD_STAGING_FIREBASE_PROJECT_ID,
  EMIGUARD_FIREBASE_SENDER_ID: markers.EMIGUARD_STAGING_FIREBASE_SENDER_ID,
  EMIGUARD_FIREBASE_APP_ID: `1:${markers.EMIGUARD_STAGING_FIREBASE_SENDER_ID}:android:fakestage`,
  EMIGUARD_FIREBASE_API_KEY: "fixture-stage-only",
};

test("only the selected, distinct project and sender IDs may reach a Firebase profile", () => {
  assert.doesNotThrow(() => assertFirebaseProfileEnv(prod, "production"));
  assert.doesNotThrow(() => assertFirebaseProfileEnv(stage, "staging"));
  assert.throws(() => assertFirebaseProfileEnv(prod, "staging"), /match the explicit staging/);
  assert.throws(() => assertFirebaseProfileEnv(stage, "production"), /match the explicit production/);
  for (const [env, profile] of [[prod, "production"], [stage, "staging"]] as const) {
    for (const name of Object.keys(env)) {
      assert.throws(() => assertFirebaseProfileEnv({ ...env, [name]: "" }, profile), /Missing or invalid Firebase configuration/);
    }
    assert.throws(() => assertFirebaseProfileEnv({ ...env, EMIGUARD_STAGING_FIREBASE_PROJECT_ID: markers.EMIGUARD_PRODUCTION_FIREBASE_PROJECT_ID }, profile), /must be distinct/);
    assert.throws(() => assertFirebaseProfileEnv({ ...env, EMIGUARD_STAGING_FIREBASE_SENDER_ID: markers.EMIGUARD_PRODUCTION_FIREBASE_SENDER_ID }, profile), /must be distinct/);
    assert.throws(() => assertFirebaseProfileEnv({ ...env, EMIGUARD_PRODUCTION_FIREBASE_PROJECT_ID: "emiguard-staging" }, profile), /staging cannot be labeled production/);
  }
});

test("Firebase gate rejects mixed tuple, wrong app platform, invalid or blank settings without revealing the value", () => {
  for (const override of [
    { EMIGUARD_FIREBASE_APP_ID: stage.EMIGUARD_FIREBASE_APP_ID },
    { EMIGUARD_FIREBASE_PROJECT_ID: stage.EMIGUARD_FIREBASE_PROJECT_ID },
    { EMIGUARD_FIREBASE_SENDER_ID: stage.EMIGUARD_FIREBASE_SENDER_ID },
    { EMIGUARD_FIREBASE_APP_ID: `1:${markers.EMIGUARD_PRODUCTION_FIREBASE_SENDER_ID}:ios:fixture` },
    { EMIGUARD_FIREBASE_APP_ID: `1:${markers.EMIGUARD_PRODUCTION_FIREBASE_SENDER_ID}:android:` },
    { EMIGUARD_FIREBASE_PROJECT_ID: "bad:project" },
    { EMIGUARD_FIREBASE_SENDER_ID: "not_numeric" },
    { EMIGUARD_FIREBASE_API_KEY: "invalid key value" },
    { EMIGUARD_FIREBASE_API_KEY: "fixture-prod-only\n" },
  ]) {
    assert.throws(() => assertFirebaseProfileEnv({ ...prod, ...override }, "production"), error => {
      assert.ok(error instanceof Error);
      assert.ok(!error.message.includes(Object.values(override)[0]));
      return true;
    });
  }
});

test("production validator enforces customer Firebase markers but leaves native admin signing path independent", () => {
  const origin = "https://production.example.test";
  const base = {
    EMIGUARD_PRODUCTION_ORIGIN: origin,
    EMIGUARD_STAGING_BACKEND_URL: "https://staging.example.test",
    EMIGUARD_BACKEND_URL: origin,
    EMIGUARD_PUBLISHABLE_KEY: "sb_publishable_fixture_prod_public",
    EMIGUARD_KEYSTORE_BASE64_INPUT: "fixture-presence-only",
    EMIGUARD_STORE_PASSWORD: "fixture-not-a-real-password",
    EMIGUARD_KEY_ALIAS: "fixture-alias",
    EMIGUARD_KEY_PASSWORD: "fixture-not-a-real-password",
  };
  const admin = {
    EMIGUARD_PRODUCTION_ORIGIN: origin,
    EMIGUARD_ADMIN_PRODUCTION_URL: origin,
    EMIGUARD_ADMIN_PRODUCTION_KEY: "sb_publishable_fixture_admin_public",
    EMIGUARD_ADMIN_KEYSTORE_BASE64_INPUT: "fixture-presence-only",
    EMIGUARD_ADMIN_STORE_PASSWORD: "fixture-not-a-real-password",
    EMIGUARD_ADMIN_KEY_ALIAS: "fixture-alias",
    EMIGUARD_ADMIN_KEY_PASSWORD: "fixture-not-a-real-password",
  };
  const run = (kind: string, env: Record<string, string>) => spawnSync(process.execPath, ["scripts/validate-android-production-env.mjs", kind], { env, encoding: "utf8" });
  assert.equal(run("customer", { ...base, ...prod }).status, 0);
  assert.notEqual(run("customer", { ...base, ...stage }).status, 0);
  assert.notEqual(run("customer", { ...base, ...prod, EMIGUARD_STAGING_FIREBASE_PROJECT_ID: "" }).status, 0);
  assert.notEqual(run("customer", { ...base, ...prod, EMIGUARD_KEYSTORE_BASE64_INPUT: "" }).status, 0);
  assert.equal(run("admin", admin).status, 0, "Admin is not a Firebase consumer");
  const stagingCli = spawnSync(process.execPath, ["scripts/validate-firebase-profile-env.ts", "staging"], { env: stage, encoding: "utf8" });
  assert.equal(stagingCli.status, 0);
});

const fields = ["APP_ID", "API_KEY", "PROJECT_ID", "SENDER_ID"] as const;
const productionWorkflows = ["android-production-artifacts.yml", "corporate-mdm-release.yml", "safety-guard-production-artifacts.yml"];
const stagingWorkflows = ["qa-auto-release.yml", "safety-guard-corporate-qa.yml", "staging-apk.yml"];
const legacyWorkflows = ["customer-development-qa.yml", "safety-guard-original-development-qa.yml"];
const workflowDir = ".github/workflows";
const source = (file: string) => readFileSync(`${workflowDir}/${file}`, "utf8");
const mapping = (name: string, from: string) => `${name}: \${{ vars.${from} || secrets.${from} }}`;

test("all Firebase workflow consumers are classified and production/staging map profile-specific inputs without generic fallback", () => {
  const consumers = readdirSync(workflowDir).filter(file => /\n\s+EMIGUARD_FIREBASE_(APP_ID|API_KEY|PROJECT_ID|SENDER_ID):/.test(source(file)));
  assert.deepEqual(consumers.sort(), [...productionWorkflows, ...stagingWorkflows, ...legacyWorkflows].sort());
  for (const [profile, files] of [["PRODUCTION", productionWorkflows], ["STAGING", stagingWorkflows]] as const) {
    for (const file of files) {
      const text = source(file);
      for (const field of fields) {
        const name = `EMIGUARD_FIREBASE_${field}`;
        assert.ok(text.includes(mapping(name, `EMIGUARD_${profile}_FIREBASE_${field}`)), `${file}: ${name}`);
        assert.ok(!text.includes(`vars.${name}`) && !text.includes(`secrets.${name}`), `${file}: no generic source`);
      }
      for (const side of ["PRODUCTION", "STAGING"]) {
        for (const field of ["PROJECT_ID", "SENDER_ID"]) {
          const name = `EMIGUARD_${side}_FIREBASE_${field}`;
          assert.ok(text.includes(mapping(name, name)), `${file}: ${name}`);
        }
      }
      assert.ok(text.includes(profile === "PRODUCTION" ? "node scripts/validate-android-production-env.mjs customer" : "node scripts/validate-firebase-profile-env.ts staging"), file);
    }
  }
});

test("original development jobs retain the generic tuple and explicit dev-only guards; admin has no Firebase mapping", () => {
  for (const file of legacyWorkflows) {
    const text = source(file);
    for (const field of fields) {
      const name = `EMIGUARD_FIREBASE_${field}`;
      assert.ok(text.includes(`${name}: \${{ vars.${name} }}`));
    }
    assert.match(text, /test "\$\{EMIGUARD_BACKEND_URL%\/\}" = "https:\/\/zemqoiraiiuchmfukirf\.supabase\.co"/);
    assert.match(text, /EMIGUARD_ENABLE_REAL_RESTRICTIONS: "false"/);
    assert.doesNotMatch(text, /validate-firebase-profile-env/);
  }
  const [, admin] = source("android-production-artifacts.yml").split("\n  admin-production:\n");
  assert.ok(admin);
  assert.doesNotMatch(admin, /FIREBASE_/);
  assert.match(admin, /validate-android-production-env\.mjs admin/);
  assert.doesNotMatch(source("safety-guard-staging.yml"), /EMIGUARD_FIREBASE_/);
});
