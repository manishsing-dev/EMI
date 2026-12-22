import { JWT } from "npm:google-auth-library@9.15.1";
const env = (key: string) => Deno.env.get(key) || "";
const origin = env("STAFF_ORIGIN");
const headers = {
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Headers":
    "authorization,apikey,content-type,x-client-info",
  "Access-Control-Allow-Methods": "POST,OPTIONS",
  "Cache-Control": "no-store",
};
const json = (data: unknown, status = 200) =>
  Response.json(data, { headers, status });
const url = env("SUPABASE_URL");
const apikey = env("SUPABASE_ANON_KEY");
async function check(fn: () => Promise<string>) {
  try {
    return await fn();
  } catch {
    return "Connection failed. Verify credentials and network access.";
  }
}
export async function health(req: Request) {
  if (!origin || req.headers.get("origin") !== origin) {
    return new Response(null, { status: 403 });
  }
  if (req.method === "OPTIONS") return new Response(null, { headers });
  if (req.method !== "POST") return json({}, 405);
  const authorization = req.headers.get("Authorization") || "";
  const { shop } = (await req.json().catch(() => null)) ?? {};
  if (!shop || shop !== env("INTEGRATION_SHOP_ID") || !authorization) {
    return json({}, 403);
  }
  const response = await fetch(url + "/rest/v1/rpc/integration_targets", {
    method: "POST",
    headers: { authorization, apikey, "Content-Type": "application/json" },
    body: JSON.stringify({ p_shop: shop }),
    signal: AbortSignal.timeout(8000),
  }).catch(() => null);
  if (!response?.ok) return json({}, response ? 403 : 503);
  const targets = await response.json();
  const [firebase, merchant, auth] = await Promise.all([
    check(async () => {
      if (
        !env("FIREBASE_SERVICE_ACCOUNT") ||
        (env("PUSH_DISPATCH_SECRET").length < 32 && !/^[a-f0-9]{64}$/.test(env("PUSH_DISPATCH_SHA256")))
      ) {
        return "FCM credentials or worker secret missing";
      }
      const account = JSON.parse(env("FIREBASE_SERVICE_ACCOUNT"));
      if (!targets.firebase || account.project_id !== targets.firebase) {
        return "Verify Firebase project ID";
      }
      const client = new JWT({
        email: account.client_email,
        key: account.private_key,
        scopes: ["https://www.googleapis.com/auth/firebase.messaging"],
      });
      const token = await client.getAccessToken();
      return token.token
        ? "Google OAuth accepted. Device delivery untested."
        : "OAuth unavailable";
    }),
    check(async () => {
      if (env("ENABLE_RAZORPAY_SANDBOX") !== "true") return "Disabled";
      const key = env("RAZORPAY_TEST_KEY_ID"),
        secret = env("RAZORPAY_TEST_KEY_SECRET");
      if (
        env("EMIGUARD_ENV") !== "sandbox" ||
        !key.startsWith("rzp_test_") ||
        !secret ||
        !env("RAZORPAY_TEST_WEBHOOK_SECRET")
      ) {
        return "Sandbox credentials incomplete";
      }
      if (
        shop !== env("RAZORPAY_SHOP_ID") ||
        !targets.merchant ||
        targets.merchant !== env("RAZORPAY_TEST_ACCOUNT_ID")
      ) {
        return "Verify merchant and shop IDs";
      }
      const res = await fetch(
        "https://api.razorpay.com/v1/payment_links?count=1",
        {
          headers: { Authorization: "Basic " + btoa(key + ":" + secret) },
          signal: AbortSignal.timeout(8000),
          redirect: "error",
        },
      );
      await res.body?.cancel();
      return res.ok
        ? "Sandbox read accepted. Webhook untested."
        : "Sandbox read failed (" + res.status + ")";
    }),
    check(async () => {
      const res = await fetch(url + "/auth/v1/settings", {
        headers: { apikey },
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) throw Error();
      const data = await res.json();
      const status = (x: unknown) =>
        x === true ? "enabled" : x === false ? "disabled" : "unknown";
      return (
        "Email " +
        status(data.external?.email) +
        " · Phone " +
        status(data.external?.phone) +
        " · Delivery untested"
      );
    }),
  ]);
  return json({ firebase, merchant, auth });
}
if (import.meta.main) Deno.serve(health);
