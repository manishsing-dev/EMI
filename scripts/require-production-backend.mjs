import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { assertTarget, REPOSITORY, PRODUCTION_ORIGIN } from "./production-backend-release.mjs";

const WORKFLOW = "production-backend.yml";
export const APPLY_JOB = "Apply and verify production backend";
export const VERIFIED_STEP = "Apply and verify production backend";
function requireCheck(ok, message) { if (!ok) throw Error(message); }

export async function requireProductionBackend(env, fetcher = fetch) {
  assertTarget(env);
  requireCheck(env.GITHUB_TOKEN?.trim(), "Missing GitHub read token for backend release evidence.");
  const get = async path => {
    const response = await fetcher(`https://api.github.com/repos/${REPOSITORY}${path}`, {
      headers: { Authorization: `Bearer ${env.GITHUB_TOKEN}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" },
      redirect: "error", signal: AbortSignal.timeout(20000),
    });
    requireCheck(response.ok, `Cannot verify production backend evidence (${response.status}).`);
    return response.json();
  };
  const sha = env.GITHUB_SHA;
  const data = await get(`/actions/workflows/${WORKFLOW}/runs?head_sha=${sha}&branch=main&event=workflow_dispatch&per_page=100`);
  requireCheck(Array.isArray(data.workflow_runs), "Unexpected backend workflow evidence.");
  const matching = data.workflow_runs.filter(r => r.head_sha === sha && r.head_branch === "main" &&
    r.event === "workflow_dispatch" && r.display_title === `Production backend apply ${sha}`).sort((a,b) => b.run_number-a.run_number);
  const run = matching[0];
  requireCheck(run?.status === "completed" && run.conclusion === "success" &&
    Number.isSafeInteger(run.id) && Number.isSafeInteger(run.run_attempt), "Run and approve the production backend apply workflow for this exact main commit first.");
  const verification = await get(`/actions/runs/${run.id}/attempts/${run.run_attempt}/jobs?per_page=100`);
  const job = verification.jobs?.find(j => j.name === APPLY_JOB);
  requireCheck(job?.status === "completed" && job.conclusion === "success" && job.head_sha === sha &&
    job.steps?.some(s => s.name === VERIFIED_STEP && s.conclusion === "success"),
  "The latest apply run lacks a successful database and function verification.");
  const client = await fetcher(`${PRODUCTION_ORIGIN}/auth/v1/settings`, {
    headers: { apikey: env.EMIGUARD_PRODUCTION_PUBLISHABLE_KEY }, redirect: "error", signal: AbortSignal.timeout(15000),
  });
  requireCheck(client.ok, "Production backend no longer accepts the configured client key.");
  await client.body?.cancel();
  console.log(`Production backend verified for this exact revision (workflow run ${run.id}).`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await requireProductionBackend(process.env).catch(e => { console.error(e.message); process.exitCode = 1; });
}
