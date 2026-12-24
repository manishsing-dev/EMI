import assert from "node:assert/strict";
import { chromium } from "playwright";
import { createServer } from "vite";

// Static public-route checks only. The authenticated staging suite verifies real API authorization.
process.env.VITE_EMIGUARD_PROFILE = "corporate_mdm";
process.env.VITE_SUPABASE_URL = "https://browser-fixture.example.invalid";
process.env.VITE_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_browser_fixture";
const server = await createServer({
  configFile: "vite.config.ts",
  server: { host: "127.0.0.1", port: 5297, strictPort: true, watch: null, hmr: false },
});
await server.listen();
let browser;
try {
  browser = await chromium.launch({ channel: process.env.SAFETY_GUARD_BROWSER_CHANNEL ?? "chrome" });
  const page = await browser.newPage();
  const origin = server.resolvedUrls.local[0];
  await page.goto(`${origin}?company=apply`);
  await page.getByRole("heading", { name: "Register your company" }).waitFor();
  await page.getByRole("button", { name: "Create a company administrator account" }).click();
  assert.ok(await page.getByLabel("Confirm password").isVisible());
  for (const colorScheme of ["light", "dark"]) {
    await page.emulateMedia({ colorScheme });
    await page.getByRole("combobox", {name:/Appearance/}).selectOption(colorScheme);
    await page.locator('html[data-theme="'+colorScheme+'"]').waitFor();
    for (const width of [1920, 1440, 1280, 1024, 768, 430, 390, 360]) {
      await page.setViewportSize({ width, height: 900 });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      assert.ok(await page.getByLabel("Work email").isVisible());
    }
  }
  await page.goto(`${origin}?company=review`);
  await page.getByRole("heading", { name: "Company application review" }).waitFor();
  assert.equal(await page.getByRole("button", { name: "Save decision" }).count(), 0);
  await page.goto(`${origin}?company=workspace`);
  await page.getByRole("heading", { name: "Company workspace" }).waitFor();
  assert.equal(await page.getByRole("button", { name: "Add asset" }).count(), 0);
  console.log("Corporate public routes passed in Chrome at eight viewport widths in light and dark modes.");
} finally {
  await browser?.close();
  await server.close();
}
