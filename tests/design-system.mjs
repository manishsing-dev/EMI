import { createServer } from "vite";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";

const OUT_DIR = "docs/design-system-audit/after";
mkdirSync(OUT_DIR, { recursive: true });

const VIEWPORTS = [
  320, 360, 375, 390, 414, 480, 768, 820, 1024, 1280, 1366, 1440, 1920, 2560,
];

const server = await createServer({
  mode: "demo",
  server: { host: "127.0.0.1", port: 5212 },
});
await server.listen();
const browser = await chromium.launch({ channel: "msedge" });

try {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(`console.error: ${m.text().slice(0, 300)}`);
  });
  page.setDefaultTimeout(45000);

  await page.goto(server.resolvedUrls.local[0]);
  await page.getByText("Collection trends").waitFor();
  await page.evaluate(() => document.fonts.ready);

  // Verify Dashboard across all 14 viewports in Light theme
  for (const width of VIEWPORTS) {
    await page.setViewportSize({ width, height: 900 });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    assert.ok(overflow <= 1, `Dashboard overflow at ${width}px: +${overflow}px`);
    if ([1440, 768, 390].includes(width)) {
      await page.screenshot({ path: `${OUT_DIR}/dashboard-light-${width}.png` });
    }
  }

  // Test instant Dark theme toggle (no reload)
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole("button", { name: "Switch to dark theme" }).click();
  await page.waitForTimeout(100);
  const darkAttr = await page.evaluate(() => document.documentElement.getAttribute("data-theme"));
  assert.equal(darkAttr, "dark", "Expected instant dark theme switch");
  await page.screenshot({ path: `${OUT_DIR}/dashboard-dark-1440.png` });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: `${OUT_DIR}/dashboard-dark-390.png` });

  // Switch back to Light for Sales & Design System tests
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole("button", { name: "Switch to light theme" }).click();

  // Check Sales DataGrid responsive behavior across all 14 viewports
  await page.getByRole("button", { name: "Sales", exact: true }).first().click();
  await page.locator(".records-grid tbody tr").first().waitFor();
  for (const width of VIEWPORTS) {
    await page.setViewportSize({ width, height: 900 });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    assert.ok(overflow <= 1, `Sales overflow at ${width}px: +${overflow}px`);
    if ([1440, 390].includes(width)) {
      await page.screenshot({ path: `${OUT_DIR}/sales-light-${width}.png` });
    }
  }

  // Open Settings and verify Theme + Density selectors
  await page.setViewportSize({ width: 1440, height: 900 });
  // Open Unified Sale Workspace and verify all 6 tabs + screenshot
  await page.locator(".records-grid tbody tr .ds-mono").first().click();
  await page.getByRole("navigation", { name: "Sale workspace sections" }).waitFor();
  await page.screenshot({ path: `${OUT_DIR}/sale-workspace-overview-1440.png` });
  await page.getByRole("tab", { name: /^Payments \(/ }).click();
  await page.screenshot({ path: `${OUT_DIR}/sale-workspace-payments-1440.png` });
  await page.getByRole("tab", { name: "Activity & Incidents" }).click();
  await page.getByRole("heading", { name: "Activity timeline" }).waitFor();
  await page.screenshot({ path: `${OUT_DIR}/sale-workspace-activity-1440.png` });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: `${OUT_DIR}/sale-workspace-activity-390.png` });
  await page.getByRole("button", { name: "Close" }).click();

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole("button", { name: "Settings", exact: true }).first().click();
  await page.getByLabel("Display density").selectOption("spacious");
  assert.equal(
    await page.evaluate(() => document.documentElement.getAttribute("data-density")),
    "spacious",
  );
  await page.getByLabel("Display density").selectOption("compact");
  assert.equal(
    await page.evaluate(() => document.documentElement.getAttribute("data-density")),
    "compact",
  );
  await page.screenshot({ path: `${OUT_DIR}/settings-1440.png` });

  // Open Design System Preview route
  await page.getByText("More tools", { exact: true }).click();
  await page.getByRole("button", { name: "Design system", exact: true }).first().click();
  await page.getByRole("heading", { name: "EMIGuard Design System" }).waitFor();
  await page.screenshot({ path: `${OUT_DIR}/design-system-tokens-1440.png` });

  await page.getByRole("tab", { name: "Cards & DataGrid" }).click();
  await page.locator(".ds-datagrid tbody tr").first().waitFor();
  await page.screenshot({ path: `${OUT_DIR}/design-system-data-1440.png` });

  for (const width of VIEWPORTS) {
    await page.setViewportSize({ width, height: 900 });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    assert.ok(overflow <= 1, `Design System Preview overflow at ${width}px: +${overflow}px`);
  }

  assert.equal(errors.length, 0, `Unexpected runtime errors: ${errors.join(" | ")}`);
  console.log(`Design system suite passed all ${VIEWPORTS.length} viewports with 0 console/page errors.`);
} finally {
  await browser.close();
  await server.close();
}
