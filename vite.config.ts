import { defineConfig, loadEnv } from "vite";
export default defineConfig(({ mode, command }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_");
  if (mode !== "demo") {
    const url = env.VITE_SUPABASE_URL,
      key = env.VITE_SUPABASE_PUBLISHABLE_KEY;
    const profile = env.VITE_EMIGUARD_PROFILE || "production";
    const productionUrl = env.VITE_EMIGUARD_PRODUCTION_URL;
    if (mode === "safety-guard-staging" && (profile !== "corporate_mdm" ||
        url !== "https://xyynsnfibnyesekavpdt.supabase.co" || !key?.startsWith("sb_publishable_"))) {
      throw Error("Safety Guard staging requires its isolated corporate origin and publishable key.");
    }
    const requireConfigured = command === "build" && process.env.EMIGUARD_ALLOW_UNCONFIGURED_BUILD !== "true";
    if (!["production", "staging", "corporate_mdm"].includes(profile)) {
      throw Error("VITE_EMIGUARD_PROFILE must be production, staging, or corporate_mdm.");
    }
    if (requireConfigured && (!url || !key)) {
      throw Error("Production builds require VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY.");
    }
    if (url || key) {
      if (!key?.startsWith("sb_publishable_") || !url)
        throw Error("Use a Supabase URL and publishable key only.");
      const endpoint = new URL(url);
      if (
        endpoint.username ||
        endpoint.password ||
        endpoint.pathname !== "/" ||
        endpoint.search ||
        endpoint.hash ||
        (endpoint.protocol !== "https:" &&
          !["localhost", "127.0.0.1"].includes(endpoint.hostname))
      )
        throw Error("Invalid Supabase project URL.");
      if (command === "build" || profile === "staging") {
        if (!productionUrl) {
          throw Error("Configured builds require VITE_EMIGUARD_PRODUCTION_URL.");
        }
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
          (profile === "staging" && endpoint.origin === production.origin) ||
          (profile === "production" && endpoint.origin !== production.origin)
        ) {
          throw Error(`${profile} backend does not match its configured origin.`);
        }
      }
    }
  }
  return {
    server: {
      host: "0.0.0.0",
      port: 3000,
      allowedHosts: true,
    },
    optimizeDeps: { exclude: ["@electric-sql/pglite"] },
    build: {
      target: "esnext",
      rollupOptions: { input: ["index.html", "customer-web/index.html"] },
    },
  };
});
