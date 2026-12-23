import { defineConfig, loadEnv } from "vite";
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_SUPABASE_");
  if (mode !== "demo") {
    const url = env.VITE_SUPABASE_URL,
      key = env.VITE_SUPABASE_PUBLISHABLE_KEY;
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
