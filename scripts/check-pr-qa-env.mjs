// This verifies an intentionally unusable web build, not live staging.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

export const FIXTURE_ENV = Object.freeze({
  VITE_EMIGUARD_API_URL: "https://emiguard-qa.invalid",
  VITE_EMIGUARD_API_PUBLIC_KEY: "sb_publishable_pr_qa_fixture",
  VITE_SUPABASE_URL: "https://emiguard-qa.invalid",
  VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_pr_qa_fixture",
  VITE_EMIGUARD_PROFILE: "staging",
  VITE_EMIGUARD_PRODUCTION_URL: "https://emiguard-never-production.invalid",
});

export function assertFixtureEnv(env) {
  for (const [name, expected] of Object.entries(FIXTURE_ENV)) {
    if (env[name] !== expected) throw new Error(`Unexpected or missing fixture setting: ${name}`);
  }
  for (const name of Object.keys(env)) {
    if (name.startsWith("VITE_") && !Object.hasOwn(FIXTURE_ENV, name)) {
      throw new Error(`Unexpected Vite setting: ${name}`);
    }
  }
  if (env.EMIGUARD_ALLOW_UNCONFIGURED_BUILD !== undefined) {
    throw new Error("Unconfigured build override is forbidden in PR QA");
  }
}

export function assertNoViteEnvFiles(root) {
  for (const name of [".env", ".env.local", ".env.production", ".env.production.local"]) {
    if (existsSync(resolve(root, name))) throw new Error(`Unexpected Vite env file: ${name}`);
  }
}

export function verifyArtifact(root) {
  const content = readdirSync(root, {recursive:true, withFileTypes:true})
    .filter(entry => entry.isFile() && /\.(?:js|mjs|html)$/.test(entry.name))
    .map(entry => readFileSync(resolve(entry.parentPath, entry.name), "utf8"))
    .join("\n");
  if (!content.includes(FIXTURE_ENV.VITE_EMIGUARD_API_URL) ||
      !content.includes(FIXTURE_ENV.VITE_EMIGUARD_API_PUBLIC_KEY)) {
    throw new Error("The compiled artifact is missing its expected fixture API marker");
  }
  // This checks the intended compile-time backend markers, not all outbound
  // network references or runtime behavior; it never runs the compiled app.
  writeFileSync(resolve(root, "QA-ARTIFACT-NOTICE.txt"), [
    "ISOLATED PR BUILD - DO NOT DEPLOY",
    "Backend target: reserved non-resolving .invalid fixture origin.",
    "No live backend configured; no credentials required.",
    "This is compile/evidence QA only, not a live staging or device QA result.",
    "Use the source and a separately authorized, isolated runtime for integration testing.",
    "Checked-out CI SHA (PR merge-ref when applicable): " + (process.env.GITHUB_SHA || "local-uncommitted"),
    "",
  ].join("\n"));
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
  assertFixtureEnv(process.env);
  assertNoViteEnvFiles(process.cwd());
  if (process.argv[2] === "--artifact" && process.argv[3]) {
    verifyArtifact(resolve(process.argv[3]));
  }
  console.log("PASS: isolated PR QA configuration; no live backend");
}
