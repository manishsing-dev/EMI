import { JWT } from "npm:google-auth-library@9.15.1";
import { timingSafeEqual } from "node:crypto";
import { deliver } from "./delivery.ts";

const env = (key: string) => Deno.env.get(key) || "";
const encoder = new TextEncoder();
async function rpc(name: string, args: Record<string, string> = {}) {
  const key = env("SUPABASE_SERVICE_ROLE_KEY");
  const response = await fetch(env("SUPABASE_URL") + "/rest/v1/rpc/" + name, {
    method: "POST",
    headers: {
      apikey: key,
      authorization: "Bearer " + key,
      "content-type": "application/json",
    },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw Error("RPC failure");
  return response.status === 204 ? null : response.json();
}

Deno.serve(async (request) => {
  const secret = env("PUSH_DISPATCH_SECRET");
  const supplied = encoder.encode(
    request.headers.get("x-dispatch-secret") || "",
  );
  const expected = encoder.encode(secret);
  if (
    request.method !== "POST" ||
    secret.length < 32 ||
    supplied.length !== expected.length ||
    !timingSafeEqual(supplied, expected)
  )
    return new Response(null, { status: 403 });
  try {
    const account = JSON.parse(env("FIREBASE_SERVICE_ACCOUNT"));
    if (!account.client_email || !account.private_key || !account.project_id)
      return new Response(null, { status: 503 });
    const client = new JWT({
      email: account.client_email,
      key: account.private_key,
      scopes: ["https://www.googleapis.com/auth/firebase.messaging"],
    });
    let count = 0;
    let access = "";
    for (; count < 8; count++) {
      const job = await rpc("claim_push");
      if (!job) break;
      let result = "RETRY";
      try {
        access ||= (await client.getAccessToken()).token || "";
        result = await deliver(job, account.project_id, access);
      } finally {
        await rpc("finish_push", {
          p_id: job.id,
          p_claim: job.claim,
          p_result: result,
        });
      }
    }
    return Response.json({ processed: count });
  } catch {
    return new Response(null, { status: 503 });
  }
});
