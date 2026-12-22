import assert from "node:assert/strict";
Deno.test("Only the configured MFA owner can probe providers, with no secret output", async () => {
  const config = {
    STAFF_ORIGIN: "https://staff.invalid",
    INTEGRATION_SHOP_ID: "shop",
    SUPABASE_URL: "https://db.invalid",
    SUPABASE_ANON_KEY: "example",
    FIREBASE_SERVICE_ACCOUNT: "",
    RAZORPAY_TEST_KEY_ID: "", ENABLE_RAZORPAY_SANDBOX:"false",
  };
  const backup = new Map(Object.keys(config).map((k) => [k, Deno.env.get(k)]));
  const original = globalThis.fetch;
  try {
    for (const [k, v] of Object.entries(config)) Deno.env.set(k, v);
    const { health } = await import("./handler.ts");
    const calls: string[] = [];
    globalThis.fetch = async (input, init) => {
      const path = new URL(String(input)).pathname;
      calls.push(path);
      if (path === "/rest/v1/rpc/integration_targets") {
        if (
          new Headers(init?.headers).get("authorization") !== "Bearer owner"
        ) return new Response(null, { status: 403 });
        return Response.json({ firebase: "example", merchant: "acc_123456" });
      }
      assert.equal(path, "/auth/v1/settings");
      assert.equal(new Headers(init?.headers).has("authorization"), false);
      return Response.json({
        external: { phone: false, email: true },
        sensitive: "never-display",
      });
    };
    const send = (shop: string, token: string) =>
      health(
        new Request("https://db.invalid", {
          method: "POST",
          headers: {
            origin: config.STAFF_ORIGIN,
            authorization: "Bearer " + token,
          },
          body: JSON.stringify({ shop }),
        }),
      );
    assert.equal((await send("other", "owner")).status, 403);
    assert.equal(calls.length, 0);
    assert.equal((await send("shop", "cashier")).status, 403);
    assert.equal(calls.length, 1);
    const res = await send("shop", "owner");
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.match(data.firebase, /missing/);
    assert.equal(data.merchant, "Disabled");
    assert.match(data.auth, /Email enabled.*Phone disabled/);
    assert(!JSON.stringify(data).includes("never-display"));
    assert.equal(calls.length, 3);
  } finally {
    globalThis.fetch = original;
    for (const [key, value] of backup) {
      value === undefined ? Deno.env.delete(key) : Deno.env.set(key, value);
    }
  }
});
