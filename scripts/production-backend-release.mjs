import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

// This is intentionally pinned to the owner's separately provisioned production project.
// Changing the target is a source-review decision, not an arbitrary workflow input.
export const PRODUCTION_REF = "wjjorhzaysbxvjbvjues";
export const PRODUCTION_ORIGIN = `https://${PRODUCTION_REF}.supabase.co`;
export const STAGING_ORIGIN = "https://zemqoiraiiuchmfukirf.supabase.co";
export const REPOSITORY = "manishsing-dev/EMI";
export const APPLY_CONFIRMATION = `APPLY ${PRODUCTION_REF}`;
export const FUNCTIONS = [
  { slug: "integration-health", verify_jwt: true },
  { slug: "sign-restore-code", verify_jwt: true },
  // Existing worker checks the dedicated dispatch secret before making any RPC call.
  { slug: "push-dispatch", verify_jwt: false },
];
const REQUIRED_SECRETS = [
  "FIREBASE_SERVICE_ACCOUNT", "PUSH_DISPATCH_SHA256", "RESTORE_SIGNING_PRIVATE_KEY",
  "STAFF_ORIGIN", "EMIGUARD_ENV", "INTEGRATION_SHOP_ID",
];
function invariant(condition, error) { if (!condition) throw Error(error); }

export function assertTarget(env) {
  const value = (v) => (v ?? "").replace(/\/$/, "");
  invariant(env.GITHUB_REPOSITORY === REPOSITORY && env.GITHUB_REF === "refs/heads/main" &&
    /^[0-9a-f]{40}$/.test(env.GITHUB_SHA ?? ""), "Use the canonical repository and main revision.");
  invariant(value(env.EMIGUARD_PRODUCTION_ORIGIN) === PRODUCTION_ORIGIN &&
    value(env.EMIGUARD_STAGING_BACKEND_URL) === STAGING_ORIGIN, "Production and staging origins do not match the approved separate projects.");
  invariant(/^sb_publishable_[A-Za-z0-9_-]+$/.test(env.EMIGUARD_PRODUCTION_PUBLISHABLE_KEY ?? ""),
    "Configure the production publishable client key.");
}

export function assertDeployment(env) {
  assertTarget(env);
  invariant(env.GITHUB_EVENT_NAME === "workflow_dispatch", "Backend deployment is manual only.");
  invariant(env.BACKEND_MODE === "plan" || env.BACKEND_MODE === "apply", "Select plan or apply.");
  invariant(env.BACKEND_PROJECT_REF === PRODUCTION_REF, "Confirm the exact production project ref.");
  if (env.BACKEND_MODE === "apply") {
    invariant(env.BACKEND_CONFIRMATION === APPLY_CONFIRMATION, "The exact apply confirmation is required.");
  }
  invariant(!!env.SUPABASE_ACCESS_TOKEN?.trim() && !!env.SUPABASE_DB_PASSWORD?.trim(),
    "Configure protected production backend environment secrets.");
}

export function localMigrations(root) {
  const entries = readdirSync(resolve(root, "supabase/migrations"), { withFileTypes: true });
  const files = entries.map(e => {
    invariant(e.isFile() && /^\d{14}_[A-Za-z0-9_]+\.sql$/.test(e.name), "Unexpected migration path.");
    return e.name;
  }).sort();
  const versions = files.map(f => f.slice(0, 14));
  invariant(versions.length >= 101 && new Set(versions).size === versions.length, "Missing or duplicate canonical migrations.");
  return { files, versions };
}

export function pendingMigrations(local, rows) {
  invariant(Array.isArray(rows), "Unexpected migration history format.");
  const sorted = [...rows].sort((a, b) => String(a?.version).localeCompare(String(b?.version)));
  const remote = sorted.map(r => r?.version);
  invariant(remote.every(v => typeof v === "string" && /^\d{14}$/.test(v)) &&
    new Set(remote).size === remote.length && remote.every((v, i) => local.versions[i] === v),
  "Remote migration history is not an exact prefix of the approved source; reconcile manually.");
  invariant(sorted.every((r, i) => r.name == null || r.name === local.files[i].slice(15, -4)),
    "Remote migration names do not match the approved source.");
  return local.files.slice(remote.length);
}

export function verifySecretNames(rows) {
  invariant(Array.isArray(rows), "Unexpected Edge secret inventory.");
  const names = new Set(rows.map(r => r?.name));
  invariant(REQUIRED_SECRETS.every(n => names.has(n)), "Required production Edge secret names missing.");
}

export function verifyFunctions(rows) {
  invariant(Array.isArray(rows), "Unexpected deployed Edge Function inventory.");
  invariant(FUNCTIONS.every(f => rows.some(r => r.slug === f.slug &&
    r.status === "ACTIVE" && r.verify_jwt === f.verify_jwt)), "Missing or unexpected function state/JWT policy.");
  invariant(!rows.some(r => r.slug === "razorpay-sandbox"), "Sandbox payment function must not be present in production.");
}

function metadataQuery(token, fetcher) {
  return async (suffix, body) => {
    const response = await fetcher(`https://api.supabase.com/v1/projects/${PRODUCTION_REF}${suffix}`, {
      method: body ? "POST" : "GET",
      headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}), redirect: "error", signal: AbortSignal.timeout(30000),
    });
    invariant(response.ok, `Production management inspection failed (${response.status}).`);
    try { return await response.json(); } catch { throw Error("Unexpected production management response."); }
  };
}

const PREFLIGHT_SQL = `select pg_catalog.to_regclass('supabase_migrations.schema_migrations') is not null as has_history,
  (select count(*)::int from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace
   where n.nspname='public' and c.relkind in ('r','p','v','m','f')) as public_relations`;
const POSTCHECK_SQL = `select
  (select count(*)::int from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relkind in ('r','p') and not c.relrowsecurity) as without_rls,
  pg_catalog.to_regclass('public.shops') is not null as shops,
  pg_catalog.to_regclass('corporate_private.memberships') is not null as memberships,
  pg_catalog.to_regclass('corporate_private.companies') is not null as companies,
  pg_catalog.to_regclass('emilock_private.push_jobs') is not null as push_jobs`;

function defaultCli(root, args) {
  const child = spawnSync(resolve(root, "node_modules/.bin/supabase"), args, {
    cwd: root, encoding: "utf8", maxBuffer: 32 * 1024 * 1024, timeout: 20 * 60 * 1000,
    env: { ...process.env, SUPABASE_YES: "" },
  });
  // Do not print raw CLI output or errors: may contain SQL or credential diagnostics.
  invariant(!child.error && child.status === 0, `Supabase CLI ${args.slice(0, 2).join(" ")} failed; inspect privately before retrying.`);
}

export async function deployBackend(env, root, deps = {}) {
  assertDeployment(env);
  invariant(!readdirSync(root).some(n => n.startsWith(".env") && n !== ".env.example") &&
    !existsSync(resolve(root, "supabase/.env")) && !existsSync(resolve(root, "supabase/functions/.env")) &&
    !existsSync(resolve(root, "supabase/.temp")), "Use a clean, unlinked checkout without dotenv overrides.");
  const local = localMigrations(root);
  const fetcher = deps.fetch ?? fetch;
  const cli = deps.cli ?? (args => defaultCli(root, args));
  const log = deps.log ?? console.log;
  const api = metadataQuery(env.SUPABASE_ACCESS_TOKEN, fetcher);
  const remote = `--remote=${PRODUCTION_REF}`;
  const verifyClient = await fetcher(`${PRODUCTION_ORIGIN}/auth/v1/settings`, {
    headers: { apikey: env.EMIGUARD_PRODUCTION_PUBLISHABLE_KEY }, redirect: "error", signal: AbortSignal.timeout(15000),
  });
  invariant(verifyClient.ok, "Production publishable key was rejected by the approved project.");
  await verifyClient.body?.cancel();
  const project = await api("");
  invariant(project?.id === PRODUCTION_REF && project.status === "ACTIVE_HEALTHY",
    "Production project identity or health could not be verified.");
  verifySecretNames(await api("/secrets"));
  const beforeFunctions = await api("/functions");
  invariant(Array.isArray(beforeFunctions) && !beforeFunctions.some(r => r.slug === "razorpay-sandbox"), "Unexpected sandbox payment function in production.");
  const meta = await api("/database/query/read-only", { query: PREFLIGHT_SQL });
  invariant(Array.isArray(meta) && meta.length === 1 && typeof meta[0].has_history === "boolean" &&
    Number.isSafeInteger(meta[0].public_relations), "Could not verify database bootstrap state.");
  const history = meta[0].has_history ? await api("/database/migrations") : [];
  const pending = pendingMigrations(local, history);
  invariant(history.length > 0 || meta[0].public_relations === 0, "Nonempty public schema without migration history.");
  log(`Verified production target; ${pending.length} pending of ${local.files.length} canonical migrations.`);
  for (const file of pending) log(file);
  // CLI 3.7.0, pinned in package-lock; skip Vault and seeds explicitly.
  cli(["db", "push", remote, "--skip-vault", "--dry-run"]);
  if (env.BACKEND_MODE === "plan") {
    log("Plan only. No migration apply, function deployment, worker or public release.");
    return;
  }
  if (pending.length) cli(["db", "push", remote, "--skip-vault", "--yes"]);
  invariant(pendingMigrations(local, await api("/database/migrations")).length === 0, "Production migration history incomplete.");
  const result = await api("/database/query/read-only", { query: POSTCHECK_SQL });
  invariant(Array.isArray(result) && result.length === 1 && result[0].without_rls === 0 &&
    ["shops", "memberships", "companies", "push_jobs"].every(k => result[0][k] === true), "Production database postcheck failed.");
  for (const f of FUNCTIONS) {
    cli(["functions", "deploy", f.slug, remote, "--use-api", "--yes", ...(f.verify_jwt ? [] : ["--no-verify-jwt"])]);
  }
  verifyFunctions(await api("/functions"));
  log("Verified canonical migrations and required function metadata. No app, worker schedule or business data was published.");
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await deployBackend(process.env, process.cwd()).catch(e => { console.error(String(e.message)); process.exitCode = 1; });
}
