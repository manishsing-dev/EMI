import { createServer } from "vite";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
mkdirSync("docs", { recursive: true });
const server = await createServer({
  mode: "demo",
  server: { host: "127.0.0.1", port: 5202 },
});
await server.listen();
const browser = await chromium.launch({ channel: "msedge" });
try {
  const page = await browser.newPage();
  page.on("pageerror", (e) => console.log(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") console.log(m.text().slice(0, 400));
  });
  page.setDefaultTimeout(45000);
  await page.goto(server.resolvedUrls.local[0]);
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).first().click();
  await page.locator(".dashboard-page").waitFor();

  await page.evaluate(() => document.fonts.ready);
  const snap = async (name, width) => {
    await page.setViewportSize({ width, height: 870 });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    if (process.env.SAVE_SCREENSHOTS)
      await page.screenshot({ path: "docs/" + name + "-" + width + ".png" });
  };
  await snap("overview", 1440);
  await snap("overview", 390);
  await page.getByRole("tab", { name: "Insights" }).click();
  await page.getByRole("heading", { name: "Performance & collections" }).waitFor();
  await snap("dashboard-insights", 1440);
  await snap("dashboard-insights", 390);
  await page.getByRole("tab", { name: "Overview" }).click();
  await page.setViewportSize({ width: 1440, height: 870 });
  await click("Sales");
  await page.locator(".records-grid tbody tr").first().waitFor();
  for (const width of [360, 390, 768, 1024, 1440, 1920]) await snap("sales-workspace", width);
  for (const module of ["Customers", "Inventory"]) {
    await page.setViewportSize({ width: 1440, height: 870 });
    await click(module);
    await page
      .locator(module === "Customers" ? ".directory.list tbody tr" : ".directory.grid tbody tr")
      .first()
      .waitFor();
    for (const width of [1440, 1024, 768, 390, 360]) {
      await snap(module, width);
      assert.ok(
        await page
          .locator(".directory .scroll")
          .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      );
    }
    await page
      .getByLabel("Filter by status")
      .selectOption(module === "Customers" ? "Active" : "Sold");
    await page.getByLabel("Sort records").selectOption("az");
    await click("List view");
    await page.locator(".directory.list").waitFor();
    await click("Grid view");
  }
  await page.setViewportSize({ width: 1440, height: 870 });
  await click("Overview");
  await click("New sale");
  await page.locator("dialog").waitFor();
  await snap("sale", 1440);
  await snap("sale", 390);
  const dialog = page.locator("dialog");
  await dialog.locator("[name=lookupPhone]").fill("9811122334");
  await dialog.getByText(/No returning record/).waitFor();
  await dialog.locator("[name=customerName]").fill("Demo customer");
  await dialog.getByRole("checkbox").check();
  await click("Next: Device");
  await dialog.getByRole("button", { name: /Unlisted device/ }).click();
  for (const width of [360, 390, 768, 1024, 1440, 1920]) {
    await snap("device-entry", width);
    assert.ok(
      await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      "Form overflow at " + width,
    );
  }
  console.log("Retail layouts passed");
} finally {
  await browser.close();
  await server.close();
}
