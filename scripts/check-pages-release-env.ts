import { readdirSync } from "node:fs";
import { resolve } from "node:path";
import { resolveBackendConfig } from "../admin-web/src/shared/lib/backend-config.ts";

type Profile = "production" | "staging";
type Env = Record<string, string | undefined>;

// The old development QA project and the separately documented Safety Guard staging project.
const nonProductionRefs = ["zemqoiraiiuchmfukirf", "xyynsnfibnyesekavpdt"];

function httpsOrigin(value: string | undefined, name: string): URL {
  let url: URL;
  try {
    if (!value || !/^https:\/\/[^/?#\\\s]+\/?$/i.test(value)) throw Error();
    url = new URL(value);
  } catch {
    throw Error(`${name} must be explicitly configured as an HTTPS origin.`);
  }
  const host = url.hostname.replace(/\.$/, "");
  if (url.protocol !== "https:" || url.username || url.password || url.pathname !== "/" || url.search || url.hash ||
      host === "localhost" || host.endsWith(".localhost") || host.startsWith("127.") ||
      ["0.0.0.0", "[::]", "[::1]"].includes(host)) {
    throw Error(`${name} must be an HTTPS hosted origin, without credentials, paths or loopback.`);
  }
  return url;
}

/** Offline release gate: does not contact or authenticate any configured backend. */
export function assertPagesReleaseEnv(env: Env, profile: Profile) {
  if (env.VITE_EMIGUARD_PROFILE !== profile || env.EMIGUARD_ALLOW_UNCONFIGURED_BUILD !== undefined) {
    throw Error(`Pages release requires the explicit ${profile} profile without build overrides.`);
  }
  // Canonical variables must be present; legacy aliases cannot act as fallback.
  if (!env.VITE_EMIGUARD_API_URL || !env.VITE_EMIGUARD_API_PUBLIC_KEY) {
    throw Error("The selected backend origin and publishable key must be explicitly configured.");
  }
  const selected = httpsOrigin(env.VITE_EMIGUARD_API_URL, "Selected backend");
  const production = httpsOrigin(env.VITE_EMIGUARD_PRODUCTION_URL, "Production backend");
  try {
    if (!resolveBackendConfig(env)) throw Error();
  } catch {
    // Never include raw origin or key values in release logs.
    throw Error("Backend configuration is invalid or aliases conflict; use only the selected publishable key.");
  }
  if (nonProductionRefs.some(ref => production.hostname.includes(ref))) {
    throw Error("A known development or staging project cannot be labeled production.");
  }
  // Optional on production-only installs, mandatory for a staging preview.
  const staging = (env.EMIGUARD_STAGING_BACKEND_URL || profile === "staging")
    ? httpsOrigin(env.EMIGUARD_STAGING_BACKEND_URL, "Staging backend")
    : null;
  if (staging?.origin === production.origin) {
    throw Error("Staging and production backends must be distinct.");
  }
  if (profile === "production" && selected.origin !== production.origin) {
    throw Error("Production Pages must target the explicit production backend.");
  }
  if (profile === "staging" && (selected.origin !== staging?.origin || selected.origin === production.origin)) {
    throw Error("Staging preview must target the separate explicit staging backend.");
  }
}

export function assertNoPagesDotenv(root: string) {
  if (readdirSync(root).some(name => name.startsWith(".env") && name !== ".env.example")) {
    throw Error("Unexpected Vite env file; use a clean release checkout with explicit workflow configuration.");
  }
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
  const flag = process.argv[2];
  if (process.argv.length !== 3 || (flag !== "--production" && flag !== "--staging")) {
    throw Error("Use check-pages-release-env.ts --production or --staging.");
  }
  assertNoPagesDotenv(process.cwd());
  assertPagesReleaseEnv(process.env, flag === "--production" ? "production" : "staging");
  console.log("PASS: explicit and separated Pages release configuration (offline validation).");
}
