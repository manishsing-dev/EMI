import { test } from "node:test";
import assert from "node:assert/strict";
import config from "../vite.config.ts";

const environmentKeys = [
  "VITE_SUPABASE_URL",
  "VITE_SUPABASE_PUBLISHABLE_KEY",
  "VITE_EMIGUARD_PROFILE",
  "VITE_EMIGUARD_PRODUCTION_URL",
] as const;

const withEnvironment = (
  values: Record<(typeof environmentKeys)[number], string>,
  run: () => void,
) => {
  const previous = Object.fromEntries(
    environmentKeys.map((key) => [key, process.env[key]]),
  );
  try {
    Object.assign(process.env, values);
    run();
  } finally {
    for (const key of environmentKeys) {
      const value = previous[key];
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
};

test("Vite staging builds require distinct staging and production origins", () => {
  const values = {
    VITE_SUPABASE_URL: "https://staging.example.supabase.co",
    VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_ci_fixture",
    VITE_EMIGUARD_PROFILE: "staging",
    VITE_EMIGUARD_PRODUCTION_URL: "https://production.example.supabase.co",
  };
  withEnvironment(values, () => {
    assert.doesNotThrow(() => config({ mode: "staging", command: "build" }));
    process.env.VITE_EMIGUARD_PRODUCTION_URL = values.VITE_SUPABASE_URL;
    assert.throws(
      () => config({ mode: "staging", command: "build" }),
      /staging backend does not match its configured origin/,
    );
  });
});

test("Vite rejects invalid profile values and unsafe production origins", () => {
  const values = {
    VITE_SUPABASE_URL: "https://staging.example.supabase.co",
    VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_ci_fixture",
    VITE_EMIGUARD_PROFILE: "qa",
    VITE_EMIGUARD_PRODUCTION_URL: "https://production.example.supabase.co",
  };
  withEnvironment(values, () => {
    assert.throws(
      () => config({ mode: "staging", command: "build" }),
      /must be production, staging, or corporate_mdm/,
    );
    process.env.VITE_EMIGUARD_PROFILE = "staging";
    process.env.VITE_EMIGUARD_PRODUCTION_URL =
      "https://production.example.supabase.co/private";
    assert.throws(
      () => config({ mode: "staging", command: "build" }),
      /Production backend must be an HTTPS project origin/,
    );
  });
});

test("Vite production builds must target the configured production origin", () => {
  const values = {
    VITE_SUPABASE_URL: "https://production.example.supabase.co",
    VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_ci_fixture",
    VITE_EMIGUARD_PROFILE: "production",
    VITE_EMIGUARD_PRODUCTION_URL: "https://production.example.supabase.co",
  };
  withEnvironment(values, () => {
    assert.doesNotThrow(() => config({ mode: "production", command: "build" }));
    process.env.VITE_SUPABASE_URL = "https://staging.example.supabase.co";
    assert.throws(
      () => config({ mode: "production", command: "build" }),
      /production backend does not match its configured origin/,
    );
  });
});

test("Vite development can use local Supabase without a production origin", () => {
  const values = {
    VITE_SUPABASE_URL: "http://localhost:54321",
    VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_local_fixture",
    VITE_EMIGUARD_PROFILE: "production",
    VITE_EMIGUARD_PRODUCTION_URL: "",
  };
  withEnvironment(values, () => {
    assert.doesNotThrow(() => config({ mode: "development", command: "serve" }));
  });
});

test("Safety Guard staging rejects an unrelated project or a retail build", () => {
  const env = {
    VITE_SUPABASE_URL: "https://xyynsnfibnyesekavpdt.supabase.co",
    VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_ci_fixture",
    VITE_EMIGUARD_PROFILE: "corporate_mdm",
    VITE_EMIGUARD_PRODUCTION_URL: "https://unrelated.example.invalid",
  };
  const build = () => config({ mode: "safety-guard-staging", command: "build" });
  withEnvironment(env, () => assert.doesNotThrow(build));
  withEnvironment({ ...env, VITE_SUPABASE_URL: env.VITE_EMIGUARD_PRODUCTION_URL }, () => assert.throws(build, /isolated corporate/));
  withEnvironment({ ...env, VITE_EMIGUARD_PROFILE: "production" }, () => assert.throws(build, /isolated corporate/));
});
