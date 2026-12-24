const {
  VITE_SUPABASE_URL: url,
  VITE_SUPABASE_PUBLISHABLE_KEY: key,
  VITE_EMIGUARD_PROFILE: profile = "production",
  VITE_EMIGUARD_PRODUCTION_URL: productionUrl,
} = process.env;
if (!url || !key?.startsWith("sb_publishable_")) {
  throw Error("Missing HTTPS Supabase URL or publishable key");
}

const backend = new URL(url);
if (
  backend.protocol !== "https:" ||
  backend.username ||
  backend.password ||
  backend.pathname !== "/" ||
  backend.search ||
  backend.hash
) {
  throw Error("Supabase URL must be an HTTPS project origin.");
}
if (!["production", "staging"].includes(profile)) {
  throw Error("VITE_EMIGUARD_PROFILE must be production or staging.");
}
if (process.argv.includes("--staging") && profile !== "staging") {
  throw Error("Staging builds require VITE_EMIGUARD_PROFILE=staging.");
}
if (!productionUrl) {
  throw Error("Configured builds require VITE_EMIGUARD_PRODUCTION_URL.");
}
{
  const production = new URL(productionUrl);
  if (
    production.protocol !== "https:" ||
    production.username ||
    production.password ||
    production.pathname !== "/" ||
    production.search ||
    production.hash
  ) {
    throw Error("Production backend must be an HTTPS project origin.");
  }
  if (
    (profile === "staging" && backend.origin === production.origin) ||
    (profile === "production" && backend.origin !== production.origin)
  ) {
    throw Error(`${profile} backend does not match its configured origin.`);
  }
}
