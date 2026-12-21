import assert from "node:assert/strict";
import { chromium } from "playwright";
import { existsSync } from "node:fs";
import "./check-env.mjs";

const endpoint = process.env.VITE_SUPABASE_URL.replace(/\/$/, "");
const apikey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
assert.equal(
  new URL(endpoint).origin,
  "https://zemqoiraiiuchmfukirf.supabase.co",
  "Live checks must target EmiLock staging",
);
const auth = await fetch(endpoint + "/auth/v1/settings", {
  headers: { apikey },
});
assert.equal(auth.status, 200);
const settings = await auth.json();
assert.ok(settings.external.email);
assert.equal(settings.mailer_autoconfirm, false);
console.log("Hosted email Auth responds and requires confirmation");
const calls = [
  ["shops?select=id", "GET"],
  ["members?select=role", "GET"],
  ["customers?select=id", "GET"],
  ["entries?select=id", "GET"],
  ["financial_documents?select=id&limit=1", "GET"],
  ["rpc/retail_snapshot", "POST", { p_shop: crypto.randomUUID() }],
  ["rpc/staff_list", "POST", { p_shop: crypto.randomUUID() }],
  ["rpc/claim_owner", "POST", {}],
  [
    "rpc/post_cash",
    "POST",
    {
      p_shop: crypto.randomUUID(),
      p_loan: crypto.randomUUID(),
      p_amount: 1,
      p_ref: "ANON-CHECK",
    },
  ],
];
for (const [route, method, body] of calls) {
  const res = await fetch(endpoint + "/rest/v1/" + route, {
    headers: { apikey, "content-type": "application/json" },
    method,
    body: body ? JSON.stringify(body) : undefined,
  });
  const result = await res.json();
  if (result.code === "PGRST205" && route.startsWith("financial_documents?")) {
    throw new Error(
      "EmiLock staging does not expose financial_documents. Check migration 20261220161000 and the PostgREST schema cache.",
    );
  }
  assert.ok(
    [401, 403].includes(res.status) && result.code === "42501",
    route +
      " should reject unauthenticated requests, got " +
      res.status +
      " " +
      result.code,
  );
}
console.log(
  "Anonymous requests denied on " + calls.length + " database endpoints",
);
const brave =
  "C:/Program Files/BraveSoftware/Brave-Browser/Application/brave.exe";
const browser = await chromium.launch(
  existsSync(brave) ? { executablePath: brave } : { channel: "msedge" },
);
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.name));
  await page.goto("http://localhost:3000/");
  await page
    .getByLabel("Work email")
    .fill("staging-smoke-" + crypto.randomUUID() + "@example.invalid");
  await page.getByLabel("Password", { exact: true }).fill(crypto.randomUUID());
  const response = page.waitForResponse((res) =>
    res.url().startsWith(endpoint + "/auth/v1/token?"),
  );
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  const res = await response;
  assert.equal(res.status(), 400);
  assert.equal((await res.json()).code, "invalid_credentials");
  await page.getByRole("alert").waitFor();
  assert.equal(await page.locator(".shop").count(), 0);
  await page.getByText("Create staff account").click();
  await page.getByText("Send verification email").waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "Live login rejected fictional credentials, dashboard stayed closed, signup form available",
  );
} finally {
  await browser.close();
}
