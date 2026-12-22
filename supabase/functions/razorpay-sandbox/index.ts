import { paymentRequest, verifiedEvent } from "./provider.ts";
const env = (name: string) => Deno.env.get(name) || "";
const shop = env("RAZORPAY_SHOP_ID");
const service = env("SUPABASE_SERVICE_ROLE_KEY");
const origin = env("STAFF_ORIGIN");
const cors = {
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Headers":
    "authorization,apikey,content-type,x-client-info",
  "Access-Control-Allow-Methods": "POST,OPTIONS",
};
const reply = (result: unknown, status = 200) =>
  Response.json(result, { status, headers: cors });
async function rpc(name: string, body: unknown, authorization?: string) {
  const key = authorization ? env("SUPABASE_ANON_KEY") : service;
  const response = await fetch(env("SUPABASE_URL") + "/rest/v1/rpc/" + name, {
    method: "POST",
    signal: AbortSignal.timeout(10000),
    headers: {
      apikey: key,
      Authorization: authorization || "Bearer " + key,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw Error("RPC failed");
  return response.status === 204 ? null : response.json();
}
Deno.serve(async (req) => {
  if (env("ENABLE_RAZORPAY_SANDBOX") !== "true") return reply({error:"Disabled"}, 403);
  const isWebhook = new URL(req.url).pathname.endsWith("/webhook");
  if (!isWebhook && (!origin || req.headers.get("origin") !== origin))
    return reply({}, 403);
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return reply({}, 405);
  const key = env("RAZORPAY_TEST_KEY_ID");
  const secret = env("RAZORPAY_TEST_KEY_SECRET");
  const merchant = env("RAZORPAY_TEST_ACCOUNT_ID");
  const hook = env("RAZORPAY_TEST_WEBHOOK_SECRET");
  if (
    !shop ||
    !key.startsWith("rzp_test_") ||
    !secret ||
    !merchant ||
    !hook ||
    env("EMIGUARD_ENV") !== "sandbox"
  )
    return reply({ error: "Sandbox disabled" }, 503);
  if (isWebhook) {
    const event = req.headers.get("x-razorpay-event-id");
    if (!event) return reply({}, 400);
    let args;
    try {
      const bytes = new Uint8Array(await req.arrayBuffer());
      if (bytes.length > 262144) return reply({}, 413);
      args = verifiedEvent(
        bytes,
        hook,
        req.headers.get("x-razorpay-signature") || "",
        merchant,
      );
    } catch {
      return reply({}, 400);
    }
    if (!args) return reply({ ignored: true });
    try {
      await rpc("reconcile_payment_link", {
        p_shop: shop,
        p_event: event,
        ...args,
      });
      return reply({ received: true });
    } catch {
      return reply({}, 503);
    }
  }
  const auth = req.headers.get("authorization");
  if (!auth?.startsWith("Bearer ")) return reply({}, 401);
  try {
    const { id, amount, loan, shop: requestedShop } = await req.json();
    if (requestedShop !== shop || !loan || !id) return reply({}, 403);
    const payload = paymentRequest(id, amount);
    const order = await rpc(
      "payment_link_console",
      { p_shop: shop, p_loan: loan, p_amount: amount, p_id: id },
      auth,
    );
    if (!order.fresh) return reply({ status: order.status });
    const response = await fetch("https://api.razorpay.com/v1/payment_links", {
      method: "POST",
      signal: AbortSignal.timeout(15000),
      headers: {
        Authorization: "Basic " + btoa(key + ":" + secret),
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      if ([400, 401, 403, 422].includes(response.status))
        await rpc("attach_payment_link", {
          p_shop: shop,
          p_id: id,
          p_provider: null,
          p_url: null,
        });
      return reply({}, 502);
    }
    const link = await response.json();
    if (
      link.reference_id !== id ||
      link.amount !== amount ||
      link.currency !== "INR" ||
      !link.id ||
      !link.short_url
    )
      return reply({}, 502);
    await rpc("attach_payment_link", {
      p_shop: shop,
      p_id: id,
      p_provider: link.id,
      p_url: link.short_url,
    });
    return reply({ status: "issued" });
  } catch {
    return reply({ error: "Verify order status before retrying" }, 409);
  }
});
