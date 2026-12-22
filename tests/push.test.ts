import { test } from "node:test";
import assert from "node:assert/strict";
import { deliver } from "../supabase/functions/push-dispatch/delivery.ts";
test("HTTP v1 sends only opaque wake hints and distinguishes provider results", async () => {
  const job = {
    id: crypto.randomUUID(),
    claim: crypto.randomUUID(),
    token: "fixture-registration",
  };
  const calls: RequestInit[] = [];
  const send =
    (status: number, body: object): typeof fetch =>
    async (_url, options) => {
      calls.push(options!);
      return Response.json(body, { status });
    };
  const run = (status: number, body: object = {}) =>
    deliver(job, "fixture-project", "access", send(status, body));
  assert.equal(
    await run(200, { name: "projects/fixture/messages/1" }),
    "ACCEPTED",
  );
  const data = JSON.parse(String(calls[0].body)).message;
  assert.deepEqual(data.data, { wake: "sync", delivery: job.id });
  assert.equal(data.notification, undefined);
  assert.equal(
    await run(404, { error: { details: [{ errorCode: "UNREGISTERED" }] } }),
    "UNREGISTERED",
  );
  assert.equal(await run(404), "REJECTED");
  assert.equal(await run(503), "RETRY");
  assert.equal(await run(429), "RETRY");
  assert.equal(await run(403), "CONFIG");
});
