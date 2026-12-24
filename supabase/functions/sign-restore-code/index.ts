// Server-only Ed25519 signer for short-lived (10-minute) offline unlock tickets.
// Private key lives ONLY in the RESTORE_SIGNING_PRIVATE_KEY Edge Function secret (PKCS#8 base64 PEM/DER).
// The Android app verifies signatures with the matching public key only — never a shared secret.
import { createPrivateKey, sign } from "node:crypto";

const env = (key: string) => Deno.env.get(key) || "";
const origin = env("STAFF_ORIGIN");
const headers = {
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Headers": "authorization,apikey,content-type,x-client-info",
  "Access-Control-Allow-Methods": "POST,OPTIONS",
  "Cache-Control": "no-store",
};

Deno.serve(async (req) => {
  if (!origin || req.headers.get("origin") !== origin) {
    return new Response(null, { status: 403 });
  }
  if (req.method === "OPTIONS") return new Response(null, { headers });
  if (req.method !== "POST") return new Response(null, { status: 405, headers });

  const privateKeyPem = env("RESTORE_SIGNING_PRIVATE_KEY");
  if (!privateKeyPem) {
    return Response.json(
      { error: "Offline Ed25519 signing key not configured on server" },
      { status: 503, headers },
    );
  }

  const auth = req.headers.get("authorization") || "";
  if (!auth.startsWith("Bearer ")) {
    return new Response(null, { status: 401, headers });
  }

  const body = await req.json().catch(() => null);
  const loan = typeof body?.loan === "string" ? body.loan.trim() : "";
  const shop = typeof body?.shop === "string" ? body.shop.trim() : "";
  const reason = typeof body?.reason === "string" ? body.reason.trim() : "";
  if (!loan || !shop || reason.length < 5 || reason.length > 500) {
    return Response.json({ error: "Invalid request" }, { status: 400, headers });
  }

  // Verify caller is an AAL2 owner via existing Supabase RPC before signing anything.
  const verifyRes = await fetch(env("SUPABASE_URL") + "/rest/v1/rpc/restoration_console", {
    method: "POST",
    headers: {
      apikey: env("SUPABASE_ANON_KEY"),
      authorization: auth,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ p_shop: shop, p_loan: loan, p_reason: reason }),
    signal: AbortSignal.timeout(8000),
  }).catch(() => null);

  if (!verifyRes?.ok) {
    return new Response(null, { status: verifyRes ? 403 : 503, headers });
  }
  const issued = await verifyRes.json();
  const expires = Number(issued?.expires);
  if (!Number.isFinite(expires) || expires <= 0) {
    return Response.json({ error: "Unable to issue restoration record" }, { status: 502, headers });
  }

  const message = `EMIGUARD-RESTORE-ED25519:${loan}:${expires}`;
  const key = createPrivateKey(privateKeyPem);
  const signature = sign(null, Buffer.from(message, "utf8"), key).toString("base64url");

  return Response.json(
    {
      format: "ed25519-v1",
      loan,
      expires,
      signature,
    },
    { headers },
  );
});
