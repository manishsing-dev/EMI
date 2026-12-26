/** Public API contract configuration. The configured endpoint must currently expose
 * the GoTrue/PostgREST/Realtime/Storage-compatible surface used by our adapter.
 * It need not be hosted by Supabase. A plain PostgreSQL wire endpoint is not an API.
 */
export type BackendEnv = Record<string, string | boolean | undefined>;
export type BackendConfig = Readonly<{ origin: string; publicKey: string }>;

export function resolveBackendConfig(env: BackendEnv): BackendConfig | null {
  const canonical = [env.VITE_EMIGUARD_API_URL, env.VITE_EMIGUARD_API_PUBLIC_KEY];
  const legacy = [env.VITE_SUPABASE_URL, env.VITE_SUPABASE_PUBLISHABLE_KEY];
  const present = (pair: typeof canonical) => pair.some((value) => value !== undefined && value !== "");
  if (!present(canonical) && !present(legacy)) return null;
  const pair = present(canonical) ? canonical : legacy;
  const [rawUrl, publicKey] = pair;
  if (typeof rawUrl !== "string" || typeof publicKey !== "string" ||
      !/^sb_publishable_[A-Za-z0-9_-]+$/.test(publicKey)) throw new Error("Configure a complete API origin and public client key pair.");
  const url = new URL(rawUrl);
  if (url.username || url.password || url.pathname !== "/" || url.search || url.hash ||
      (url.protocol !== "https:" && !(url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname)))) {
    throw new Error("The API must be an HTTPS origin (HTTP is allowed only on loopback for development).");
  }
  if (present(canonical) && present(legacy) &&
      (typeof legacy[0] !== "string" || new URL(legacy[0]).origin !== url.origin || legacy[1] !== publicKey)) {
    throw new Error("Legacy and canonical backend configurations conflict; choose exactly one endpoint.");
  }
  return { origin: url.origin, publicKey };
}

export function configuredBackend(): BackendConfig | null {
  try { return resolveBackendConfig(import.meta.env); } catch { return null; }
}
export function configuredBackendOrigin(): string {
  return configuredBackend()?.origin ?? "";
}
