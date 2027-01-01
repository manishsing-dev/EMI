import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import {
  PRODUCTION_REF, PRODUCTION_ORIGIN, STAGING_ORIGIN, REPOSITORY, APPLY_CONFIRMATION, FUNCTIONS,
  assertDeployment, localMigrations, pendingMigrations, verifyFunctions, deployBackend,
} from "../scripts/production-backend-release.mjs";
import { requireProductionBackend, APPLY_JOB, VERIFIED_STEP } from "../scripts/require-production-backend.mjs";

const sha = "a".repeat(40);
const env = {
  GITHUB_REF: "refs/heads/main", GITHUB_SHA: sha, GITHUB_REPOSITORY: REPOSITORY,
  GITHUB_EVENT_NAME: "workflow_dispatch", BACKEND_MODE: "plan", BACKEND_PROJECT_REF: PRODUCTION_REF,
  BACKEND_CONFIRMATION: "", EMIGUARD_PRODUCTION_ORIGIN: PRODUCTION_ORIGIN,
  EMIGUARD_STAGING_BACKEND_URL: STAGING_ORIGIN, EMIGUARD_PRODUCTION_PUBLISHABLE_KEY: "sb_publishable_fixture",
  SUPABASE_ACCESS_TOKEN: "fixture-not-real", SUPABASE_DB_PASSWORD: "fixture-not-real", GITHUB_TOKEN: "fixture",
};
const apply = { ...env, BACKEND_MODE: "apply", BACKEND_CONFIRMATION: APPLY_CONFIRMATION };
const local = localMigrations(process.cwd());
const history = local.versions.map(version => ({ version }));
const secrets = ["FIREBASE_SERVICE_ACCOUNT","PUSH_DISPATCH_SHA256","RESTORE_SIGNING_PRIVATE_KEY",
  "STAFF_ORIGIN","EMIGUARD_ENV","INTEGRATION_SHOP_ID"].map(name => ({ name }));
const deployed = FUNCTIONS.map(f => ({ ...f, status: "ACTIVE" }));
const response = (body, status = 200) => Response.json(body, { status });

function fixture({ existing = [], secretRows = secrets, functionRows = deployed, wrongProject = false,
  unhealthy = false, clientStatus = 200, publicRelations = 0, post = true, failCli = "", remoteHistory } = {}) {
  let migrated = existing, functions = [], inspected = 0;
  const calls = [], output = [], http = [];
  const fetch = async (url, opts) => {
    http.push({ url, method: opts.method, body: opts.body });
    if (url === PRODUCTION_ORIGIN + "/auth/v1/settings") return response({}, clientStatus);
    const path = url.replace("https://api.supabase.com/v1/projects/" + PRODUCTION_REF, "");
    if (path === "") return response({ id: wrongProject ? "other" : PRODUCTION_REF, status: unhealthy ? "INACTIVE" : "ACTIVE_HEALTHY" });
    if (path === "/secrets") return response(secretRows);
    if (path === "/functions") return response(functions.length ? functionRows : []);
    if (path === "/database/migrations") return response(remoteHistory ?? migrated);
    if (path === "/database/query/read-only") {
      inspected++;
      if (inspected === 1) return response([{ has_history: existing.length > 0, public_relations: publicRelations }], 201);
      return response([{ without_rls: post ? 0 : 1, shops: true, memberships: true, companies: true, push_jobs: true }], 201);
    }
    throw Error("Unexpected endpoint");
  };
  const cli = args => {
    calls.push(args);
    assert.ok(args.includes("--remote=" + PRODUCTION_REF));
    if (args.join(" ").includes(failCli) && failCli) throw Error("Synthetic CLI failure");
    if (args[0] === "db" && args.includes("--yes")) migrated = history;
    if (args[0] === "functions") functions.push(args[2]);
  };
  return { calls, output, http, deps: { fetch, cli, log: msg => output.push(msg) } };
}

test("deployment guard rejects every other project, branch, repository, event, missing credential and unconfirmed apply before network", async () => {
  for (const overrides of [
    { EMIGUARD_PRODUCTION_ORIGIN: STAGING_ORIGIN }, { EMIGUARD_PRODUCTION_ORIGIN: PRODUCTION_ORIGIN + "/x" },
    { EMIGUARD_STAGING_BACKEND_URL: PRODUCTION_ORIGIN }, { EMIGUARD_STAGING_BACKEND_URL: "" },
    { BACKEND_PROJECT_REF: "zemqoiraiiuchmfukirf" }, { GITHUB_REF: "refs/heads/review" },
    { GITHUB_REPOSITORY: "another/EMI" }, { GITHUB_EVENT_NAME: "push" }, { BACKEND_MODE: "unknown" },
    { SUPABASE_DB_PASSWORD: "" }, { SUPABASE_ACCESS_TOKEN: "" }, { BACKEND_MODE: "apply" },
    { EMIGUARD_PRODUCTION_PUBLISHABLE_KEY: "not-a-publishable-key" },
  ]) {
    const f = fixture();
    await assert.rejects(deployBackend({ ...env, ...overrides }, process.cwd(), f.deps));
    assert.equal(f.http.length, 0); assert.equal(f.calls.length, 0);
  }
  assert.doesNotThrow(() => assertDeployment(apply));
});

test("migration inventory is ordered and refuses unknown, out-of-order or duplicate history", () => {
  assert.ok(local.files.length >= 101);
  assert.equal(pendingMigrations(local, []).length, local.files.length);
  assert.equal(pendingMigrations(local, history.slice(0,-1)).length, 1);
  for (const invalid of [[history[1]], [history[0], history[0]], [{version:"99999999999999"}], [{...history[0],name:"wrong"}], null])
    assert.throws(() => pendingMigrations(local, invalid));
  assert.equal(pendingMigrations(local, history).length, 0);
});

test("fresh production plan is read-only and lists all canonical migration files", async () => {
  const f = fixture();
  await deployBackend(env, process.cwd(), f.deps);
  assert.deepEqual(f.calls, [["db","push","--remote="+PRODUCTION_REF,"--skip-vault","--dry-run"]]);
  assert.ok(f.output[0].includes(local.files.length+" pending"));
  assert.equal(f.output.filter(v => v.endsWith(".sql")).length,local.files.length);
  assert.ok(f.http.every(x => x.method !== "POST" || x.url.endsWith("/database/query/read-only")));
});

test("approved fresh apply verifies migration history and RLS before deploying exactly the required functions", async () => {
  const f = fixture();
  await deployBackend(apply, process.cwd(), f.deps);
  assert.equal(f.calls[1].join(" "), "db push --remote="+PRODUCTION_REF+" --skip-vault --yes");
  assert.deepEqual(f.calls.slice(2).map(c=>c[2]), FUNCTIONS.map(f=>f.slug));
  assert.ok(f.calls.at(-1).includes("--no-verify-jwt"));
  assert.ok(f.calls.slice(2,-1).every(c=>!c.includes("--no-verify-jwt")));
  assert.ok(f.calls.every(c=>!c.includes("--include-seed") && !c.includes("--include-all")));
  const again = fixture({ existing: history });
  await deployBackend(apply, process.cwd(), again.deps);
  assert.equal(again.calls.filter(c=>c[0]==="db" && c.includes("--yes")).length,0);
});

test("rejects untrusted project metadata, missing secret names, broken client key or non-baseline schema", async () => {
  for (const opts of [{wrongProject:true},{unhealthy:true},{clientStatus:401},{secretRows:[]},{publicRelations:3}]) {
    const f=fixture(opts);
    await assert.rejects(deployBackend(apply,process.cwd(),f.deps));
    assert.equal(f.calls.length,0);
  }
});
test("failed migrations/history or RLS check stop function deployments; incorrect function status/JWT stops verified receipt", async () => {
  for (const opts of [{failCli:"--yes"},{post:false},{remoteHistory:[]}]) {
    const f=fixture(opts);
    await assert.rejects(deployBackend(apply,process.cwd(),f.deps));
    assert.ok(f.calls.every(c=>c[0]==="db"));
  }
  for (const rows of [deployed.slice(1), deployed.map(r => ({...r,verify_jwt:true})), [...deployed,{slug:"razorpay-sandbox"}], []])
    assert.throws(()=>verifyFunctions(rows));
  assert.doesNotThrow(()=>verifyFunctions(deployed));
});

const run = { id: 123, run_number: 10, run_attempt: 1, head_sha: sha, head_branch:"main",
  status:"completed",event:"workflow_dispatch",conclusion:"success",display_title:`Production backend apply ${sha}` };
const job = {name:APPLY_JOB, status:"completed",conclusion:"success",head_sha:sha,
  steps:[{name:VERIFIED_STEP,conclusion:"success"}]};
function receipt(runs=[run], jobs=[job]) {
  return async url => url === PRODUCTION_ORIGIN+"/auth/v1/settings" ? response({}) : url.includes("/workflows/") ? response({workflow_runs:runs}) : response({jobs});
}

test("release evidence requires latest successful apply and verification step for this exact revision", async () => {
  await requireProductionBackend(env,receipt());
  for (const r of [
    [], [{...run, head_sha:"b".repeat(40)}], [{...run, display_title:`Production backend plan ${sha}`}],
    [{...run,conclusion:"failure"}], [{...run,run_number:11,status:"in_progress",conclusion:null},run],
  ]) await assert.rejects(requireProductionBackend(env, receipt(r)));
  for (const jobs of [[], [{...job,steps:[]}], [{...job,head_sha:"b".repeat(40)}],
    [{...job,steps:[{name:VERIFIED_STEP,conclusion:"skipped"}]}]])
    await assert.rejects(requireProductionBackend(env,receipt([run],jobs)));
});

test("production workflow is manual, separately protected and gates actual corporate release lanes without gating staging", () => {
  const source = p=>readFileSync(".github/workflows/"+p,"utf8");
  const backend=source("production-backend.yml");
  assert.match(backend,/workflow_dispatch:/);
  assert.doesNotMatch(backend,/\n  push:|pages: write|contents: write|SERVICE_ROLE_KEY/);
  assert.match(backend,/environment: fleet-production-backend/);
  assert.match(backend,/secrets\.FLEET_PRODUCTION_SUPABASE_ACCESS_TOKEN/);
  assert.match(backend,/secrets\.FLEET_PRODUCTION_SUPABASE_DB_PASSWORD/);
  for (const file of ["static.yml","corporate-mdm-release.yml","safety-guard-production-artifacts.yml","android-production-artifacts.yml"])
    assert.match(source(file),/node scripts\/require-production-backend\.mjs/);
  const [,stage]=source("static.yml").split("\n  build_staging_preview:\n");
  assert.doesNotMatch(stage,/require-production-backend/);
});
