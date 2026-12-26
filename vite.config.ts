import { defineConfig, loadEnv } from "vite";
import { resolveBackendConfig } from "./admin-web/src/shared/lib/backend-config.ts";
export default defineConfig(({ mode, command }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_");
  if (mode !== "demo") {
    const config = resolveBackendConfig(env);
    const url = config?.origin;
    const key = config?.publicKey;
    const profile = env.VITE_EMIGUARD_PROFILE || "production";
    const productionUrl = env.VITE_EMIGUARD_PRODUCTION_URL;
    const requireConfigured = command === "build" && process.env.EMIGUARD_ALLOW_UNCONFIGURED_BUILD !== "true";
    if (!["production", "staging", "corporate_mdm"].includes(profile)) {
      throw Error("VITE_EMIGUARD_PROFILE must be production, staging, or corporate_mdm.");
    }
    if (requireConfigured && (!url || !key)) {
      throw Error("Production builds require VITE_EMIGUARD_API_URL and VITE_EMIGUARD_API_PUBLIC_KEY (legacy Supabase aliases are supported).");
    }
    if (url || key) {
      if (!key?.startsWith("sb_publishable_") || !url)
        throw Error("Use an API origin and public client key only.");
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
        throw Error("Invalid API origin.");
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
          throw Error("Production backend must be an HTTPS origin.");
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
