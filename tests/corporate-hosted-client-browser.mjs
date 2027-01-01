import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { createServer } from "vite";
import { chromium } from "playwright";

if (readdirSync(process.cwd()).some(name => name.startsWith(".env") && name !== ".env.example")) {
  throw Error("Hosted client QA requires a clean checkout without configured .env files.");
}
const origin = "http://127.0.0.1:18520", api = "http://127.0.0.1:18521";
const company = "10000000-0000-4000-8000-000000000001";
Object.assign(process.env, {
  VITE_EMIGUARD_API_URL: api,
  VITE_EMIGUARD_API_PUBLIC_KEY: "sb_publishable_synthetic_fixture",
});
delete process.env.VITE_SUPABASE_URL;
delete process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const server = await createServer({ configFile: false, mode: "test", server: { host: "127.0.0.1", port: 18520, strictPort: true } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ headless: true, ...(process.env.EMI_CHROMIUM_PATH ? { executablePath: process.env.EMI_CHROMIUM_PATH } : {}), args: ["--no-sandbox"] });
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 }, serviceWorkers: "block" });
  const reads = [], unexpected = [], errors = [], duplicateWarnings = [];
  const metrics = { registered_companies: 1, active_companies: 1, suspended_companies: 0, pending_applications: 0, allocated_seats: 2, enrolled_devices: 0, reserved_seats: 0, upcoming_expirations: 0 };
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", msg => { if (/Multiple GoTrueClient instances/i.test(msg.text())) duplicateWarnings.push(msg.text()); });
  await page.route("**/*", async route => {
    const req = route.request(), url = new URL(req.url());
    if (url.origin === origin) return route.continue();
    const op = url.pathname.split("/").at(-1);
    if (url.origin !== api || !["shops", "corporate_compliance_page", "corporate_platform_overview", "corporate_platform_companies"].includes(op)) { unexpected.push(req.url()); return route.abort(); }
    const headers = { "access-control-allow-origin": origin, "access-control-allow-methods": "GET, POST, OPTIONS", "access-control-allow-headers": "*" };
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    if ((op === "shops" && req.method() !== "GET") || (op !== "shops" && req.method() !== "POST")) { unexpected.push(req.method()); return route.abort(); }
    reads.push(op);
    const data = op === "shops" ? { apk_download_url: "", apk_sha256: "", api_base_url: "" } : op === "corporate_platform_overview" ? metrics : op === "corporate_platform_companies" ? [{ company_id: company, name: "Synthetic company", state: "active" }] : [];
    return route.fulfill({ status: 200, headers, json: data });
  });
  const shopResponse = page.waitForResponse(res => res.url().includes("/rest/v1/shops") && res.request().method() === "GET");
  await page.goto(origin+"/tests/fixtures/hosted-client/");
  await page.getByLabel("Render and client identity").waitFor();
  assert.equal(await page.getByLabel("Render and client identity").textContent(), "0:true");
  const count = name => reads.filter(v => v === name).length;
  await page.waitForFunction(() => !!document.querySelector("input[placeholder='e.g. Asha Verma']"));
  await shopResponse;
  await page.getByLabel("Full name").fill("Synthetic employee");
  await page.getByLabel("Employee code").fill("TEST-1");
  await page.getByRole("button", { name: "Re-render parent" }).click();
  await page.waitForTimeout(400);
  assert.equal(await page.getByLabel("Render and client identity").textContent(), "1:true");
  assert.equal(count("shops"), 1, "Wizard input edits and parent renders must not refetch shop provisioning");
  await page.getByRole("button", { name: "Company", exact: true }).click();
  await page.getByText("Compliance report", { exact: true }).click();
  await page.getByText("No matching assets", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Re-render parent" }).click();
  await page.waitForTimeout(350);
  assert.equal(count("corporate_compliance_page"), 1, "Company wrapper must keep compliance request identity stable");
  await page.getByRole("button", { name: "Refresh report" }).click();
  await page.getByText("No matching assets", { exact: true }).waitFor();
  assert.equal(count("corporate_compliance_page"), 2, "Explicit report refresh still reads fresh data");
  await page.getByRole("button", { name: "Platform", exact: true }).click();
  await page.getByRole("button", { name: "Manage company Synthetic company", exact: true }).waitFor();
  await page.getByRole("button", { name: "Re-render parent" }).click();
  await page.waitForTimeout(350);
  assert.equal(count("corporate_platform_overview"), 1);
  assert.equal(count("corporate_platform_companies"), 1);
  await page.getByRole("button", { name: "Refresh platform data" }).click();
  await page.getByRole("button", { name: "Manage company Synthetic company", exact: true }).waitFor();
  assert.equal(count("corporate_platform_overview"), 2);
  assert.equal(count("corporate_platform_companies"), 2);
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await page.getByLabel("Render and client identity").textContent(), "3:true");
  assert.deepEqual(unexpected, []); assert.deepEqual(errors, []); assert.deepEqual(duplicateWarnings, []);
  console.log("PASS one actual hosted client across all rerenders; 1 wizard read, 2 compliance and 2 platform refreshes, no duplicate auth clients, no writes/external traffic");
} finally { await browser?.close(); await server.close(); }
