import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

const DOC_PATH = "FEATURE_FLAG_COMMAND_REFERENCE.md";

test("FEATURE_FLAG_COMMAND_REFERENCE.md covers all config JSON keys and EmiguardFeatureFlags properties", () => {
  const doc = readFileSync(DOC_PATH, "utf8");
  const cfg = JSON.parse(readFileSync("config/device-restriction-config.json", "utf8"));

  for (const key of Object.keys(cfg.invariants)) {
    assert.ok(doc.includes(key), `Missing safety invariant in ${DOC_PATH}: ${key}`);
  }
  for (const key of Object.keys(cfg.profiles.staging)) {
    assert.ok(doc.includes(key), `Missing staging flag in ${DOC_PATH}: ${key}`);
  }
  for (const key of Object.keys(cfg.profiles.production)) {
    assert.ok(doc.includes(key), `Missing production flag in ${DOC_PATH}: ${key}`);
  }

  const kt = readFileSync("android-app/src/main/java/in/emiguard/portal/EmiguardFeatureFlags.kt", "utf8");
  const props = [...kt.matchAll(/^\s*(?:const\s+)?val\s+([A-Z0-9_]+)\s*:/gm)].map((m) => m[1]);
  assert.ok(props.length >= 12, "Expected at least 12 properties in EmiguardFeatureFlags.kt");
  for (const prop of props) {
    if (prop === "PROFILE") {
      assert.ok(doc.includes("RESTRICTION_PROFILE") || doc.includes("EMIGUARD_PROFILE"));
      continue;
    }
    assert.ok(doc.includes(prop), `Missing Kotlin flag in ${DOC_PATH}: ${prop}`);
  }
});

test("FEATURE_FLAG_COMMAND_REFERENCE.md covers all env vars in Gradle, Vite, Admin Web, and Edge Functions", () => {
  const doc = readFileSync(DOC_PATH, "utf8");
  const envVars = new Set<string>();

  const appGradle = readFileSync("android-app/build.gradle", "utf8");
  for (const m of appGradle.matchAll(/['"](EMIGUARD_[A-Z0-9_]+)['"]/g)) {
    if (m[1] !== "EMIGUARD_" && m[1] !== "EMIGUARD_FIREBASE_") envVars.add(m[1]);
  }
  for (const k of ["KEYSTORE", "STORE_PASSWORD", "KEY_ALIAS", "KEY_PASSWORD"]) {
    envVars.add(`EMIGUARD_${k}`);
  }
  for (const k of ["APP_ID", "API_KEY", "PROJECT_ID", "SENDER_ID"]) {
    envVars.add(`EMIGUARD_FIREBASE_${k}`);
  }

  const adminGradle = readFileSync("android-admin/build.gradle", "utf8");
  for (const k of ["DEVELOPMENT", "STAGING", "PRODUCTION"]) {
    envVars.add(`EMIGUARD_ADMIN_${k}_URL`);
    envVars.add(`EMIGUARD_ADMIN_${k}_KEY`);
  }
  for (const k of ["KEYSTORE", "STORE_PASSWORD", "KEY_ALIAS", "KEY_PASSWORD"]) {
    envVars.add(`EMIGUARD_ADMIN_${k}`);
  }

  for (const file of ["vite.config.ts", "admin-web/device-financing.tsx", "admin-web/main.tsx"]) {
    const src = readFileSync(file, "utf8");
    for (const m of src.matchAll(/\b((?:VITE|EMIGUARD)_[A-Z0-9_]+)\b/g)) {
      if (m[1] !== "VITE_SUPABASE_") envVars.add(m[1]);
    }
  }

  const fnRoot = "supabase/functions";
  for (const dir of readdirSync(fnRoot, { withFileTypes: true })) {
    if (!dir.isDirectory()) continue;
    for (const candidate of ["index.ts", "handler.ts"]) {
      const full = join(fnRoot, dir.name, candidate);
      if (!existsSync(full)) continue;
      const src = readFileSync(full, "utf8");
      for (const m of src.matchAll(/\benv\(\s*["']([A-Z0-9_]+)["']\s*\)/g)) {
        envVars.add(m[1]);
      }
    }
  }

  const missing = [...envVars].filter((name) => !doc.includes(name)).sort();
  assert.deepEqual(missing, [], `Undocumented env vars missing from ${DOC_PATH}: ${missing.join(", ")}`);
});

test("FEATURE_FLAG_COMMAND_REFERENCE.md cites only existing repository file paths and passes generator check", () => {
  const doc = readFileSync(DOC_PATH, "utf8");
  const rootPrefix = /^(config|scripts|supabase|android-app|android-admin|admin-web|customer-web|family-guard|\.github|tests)\//;
  const backticked = [...doc.matchAll(/`([^`\s]+)`/g)].map((m) => m[1]);
  const missingFiles = new Set<string>();

  const optionalLocalFiles = new Set(["android-app/google-services.json"]);
  for (const token of backticked) {
    if (!rootPrefix.test(token)) continue;
    if (token.includes("*") || token.includes("<") || token.includes(".temp/")) continue;
    const cleaned = token.split(":")[0];
    if (optionalLocalFiles.has(cleaned)) continue;
    if (!existsSync(cleaned)) {
      missingFiles.add(cleaned);
    }
  }
  assert.deepEqual([...missingFiles], [], `Stale/missing paths referenced in ${DOC_PATH}: ${[...missingFiles].join(", ")}`);

  const expectedStatuses = [
    "READY",
    "ENABLED_NOT_VERIFIED",
    "IMPLEMENTATION_INCOMPLETE",
    "EXTERNAL_AUTHORIZATION_REQUIRED",
    "CONFIGURATION_MISSING",
    "DISABLED_BY_DESIGN",
  ];
  for (const status of expectedStatuses) {
    assert.ok(doc.includes(`\`${status}\``), `Missing readiness status enum in ${DOC_PATH}: ${status}`);
  }

  // Ensure prior drifted line reference does not reappear as a current location
  assert.ok(!doc.includes("admin-web/main.tsx:2903-2905") || doc.includes("Prior Doc"));

  // Confirm generated Kotlin & SQL match JSON config
  execFileSync(process.execPath, ["scripts/generate-restriction-flags.mjs", "--check"], { stdio: "pipe" });
});
