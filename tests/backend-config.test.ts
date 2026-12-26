import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveBackendConfig } from "../admin-web/src/shared/lib/backend-config.ts";

const key = "sb_publishable_test_fixture";
test("canonical API endpoint may be hosted on a provider-neutral compatible HTTPS domain", () => {
  assert.deepEqual(resolveBackendConfig({ VITE_EMIGUARD_API_URL: "https://api.example.test/",
    VITE_EMIGUARD_API_PUBLIC_KEY: key }), { origin: "https://api.example.test", publicKey: key });
});
test("legacy deployment values remain compatible, including unconfigured/demo", () => {
  assert.deepEqual(resolveBackendConfig({ VITE_SUPABASE_URL: "https://project.supabase.co",
    VITE_SUPABASE_PUBLISHABLE_KEY: key }), { origin: "https://project.supabase.co", publicKey: key });
  assert.equal(resolveBackendConfig({ VITE_EMIGUARD_API_URL: "", VITE_EMIGUARD_API_PUBLIC_KEY: "" }), null);
});
test("never mix a new API origin with a legacy key or conflicting environment", () => {
  assert.throws(() => resolveBackendConfig({ VITE_EMIGUARD_API_URL: "https://new.example.test", VITE_SUPABASE_PUBLISHABLE_KEY: key }));
  assert.throws(() => resolveBackendConfig({ VITE_EMIGUARD_API_URL: "https://new.example.test",
    VITE_EMIGUARD_API_PUBLIC_KEY: key, VITE_SUPABASE_URL: "https://old.example.test", VITE_SUPABASE_PUBLISHABLE_KEY: key }));
  assert.throws(() => resolveBackendConfig({ VITE_EMIGUARD_API_URL: "https://new.example.test",
    VITE_EMIGUARD_API_PUBLIC_KEY: "sb_publishable_different", VITE_SUPABASE_URL: "https://new.example.test", VITE_SUPABASE_PUBLISHABLE_KEY: key }));
});
test("reject nonsecure endpoints, credential-bearing origins, paths and privileged keys", () => {
  for (const url of ["http://host.example.test", "ftp://localhost", "https://a:b@example.test", "https://example.test/path", "https://example.test/?x=1"])
    assert.throws(() => resolveBackendConfig({ VITE_EMIGUARD_API_URL: url, VITE_EMIGUARD_API_PUBLIC_KEY: key }));
  assert.throws(() => resolveBackendConfig({ VITE_EMIGUARD_API_URL: "https://api.example.test", VITE_EMIGUARD_API_PUBLIC_KEY: "not-public" }));
  assert.equal(resolveBackendConfig({ VITE_EMIGUARD_API_URL: "http://localhost:54321", VITE_EMIGUARD_API_PUBLIC_KEY: key })?.origin, "http://localhost:54321");
});
