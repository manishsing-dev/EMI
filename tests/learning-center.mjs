import { createServer } from "vite";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";

const server = await createServer({
  mode: "demo",
  server: { host: "127.0.0.1", port: 5201 },
});
await server.listen();
const browser = await chromium.launch({ channel: "msedge" });

try {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.setDefaultTimeout(25000);

  await page.goto(server.resolvedUrls.local[0]);
  await page.getByRole("button", { name: "Learning Center", exact: true }).click();
  await page.getByText("TRAINING MODE — No real customer, payment or device data will be changed.").waitFor();

  // Check zero horizontal overflow at all 7 required viewports
  for (const width of [1920, 1440, 1280, 1024, 768, 390, 360]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(120);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow <= 2, `Horizontal overflow at ${width}px: ${overflow}px`);
    if (width === 1440 || width === 390) {
      await page.screenshot({ path: `docs/training/learning-center-${width}.png`, fullPage: true });
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });

  // Verify EMI Calculator default math (₹20,000, ₹5,000 down, 12% flat, 6 mo)
  await page.getByRole("button", { name: /Calculator/ }).first().click();
  await page.getByText("₹15,000").first().waitFor();
  await page.getByText("₹2,650").first().waitFor();
  await page.getByText("₹900").first().waitFor();
  await page.getByText("₹15,900").first().waitFor();

  // Verify QR Guide renders SVG & switches scenario
  await page.getByRole("button", { name: /QR Flows/ }).first().click();
  await page.locator("svg.qr-svg").waitFor();
  await page.getByRole("button", { name: "Already-used QR" }).click();
  await page.getByText(/23505/).waitFor();

  // Verify Payment Simulator live sync & duplicate ref block
  await page.getByRole("button", { name: /Payments/ }).first().click();
  await page.getByRole("button", { name: "Record payment" }).click();
  await page.getByText("₹13,250").first().waitFor();
  await page.getByRole("textbox", { name: "Reference ID" }).fill("TRN-1001");
  await page.getByRole("button", { name: "Record payment" }).click();
  await page.getByText(/Duplicate reference/).waitFor();

  // Verify Troubleshooting search
  await page.getByRole("button", { name: /Troubleshoot/ }).first().click();
  await page.getByText(/13\/13/).waitFor();

  // Verify Guided Tour opens and closes with Escape
  await page.getByRole("button", { name: "Show me how" }).click();
  await page.locator(".tour-popover").waitFor();
  await page.keyboard.press("Escape");
  assert.equal(await page.locator(".tour-popover").count(), 0);

  assert.equal(errors.length, 0, `Console/page errors: ${errors.join("; ")}`);

  // Verify standalone offline HTML file works directly via file://
  const offline = await browser.newPage();
  const offlineErrors = [];
  offline.on("pageerror", (e) => offlineErrors.push(e.message));
  const fileUrl = pathToFileURL(path.resolve("docs/training/EMIGuard-Interactive-User-Guide.html")).href;
  await offline.setViewportSize({ width: 1440, height: 900 });
  await offline.goto(fileUrl);
  await offline.getByText(/TRAINING MODE/).waitFor();
  await offline.screenshot({ path: "docs/training/standalone-offline-1440.png", fullPage: false });
  await offline.getByRole("button", { name: "2. EMI Calculator" }).click();
  await offline.getByText("₹2,650").first().waitFor();
  assert.equal(offlineErrors.length, 0, `Offline HTML errors: ${offlineErrors.join("; ")}`);
  await offline.close();

  console.log("Learning Center multi-viewport (7 widths) + standalone offline HTML tests PASSED");
} finally {
  await browser.close();
  await server.close();
}
