import { createServer } from "vite";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
mkdirSync("docs", { recursive: true });
if (process.env.AGREEMENT_PREVIEW) mkdirSync("docs/sales-refactor", { recursive: true });
const server = await createServer({
  mode: "demo",
  server: { watch: null, hmr: false, host: "127.0.0.1", port: 5199 },
});
await server.listen();
const browser = await chromium.launch(
  process.env.TEST_BROWSER_PATH
    ? { executablePath: process.env.TEST_BROWSER_PATH }
    : { channel: "msedge" },
);
try {
  const page = await browser.newPage();
  page.on("pageerror", (e) => console.log(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") console.log(m.text().slice(0, 400));
  });
  page.setDefaultTimeout(45000);
  await page.goto(server.resolvedUrls.local[0], { waitUntil: "domcontentloaded" });
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).first().click();
  await page.locator(".dashboard-page").waitFor();
  await page.evaluate(() => {
    window.location.hash = "#/platform-admin";
  });
  await page.waitForFunction(() => window.location.hash !== "#/platform-admin");
  assert.equal(await page.locator(".platform-admin-route").count(), 0);
  await page.getByRole("tab", { name: "Insights" }).click();
  assert.equal(new URL(page.url()).searchParams.get("dashboard"), "insights");
  await page.getByRole("group", { name: "Insights filters" }).waitFor();
  assert.equal(await page.locator(".dashboard-insights-filters select").count(), 1);
  await page.getByLabel("Chart period").selectOption("7");
  await page.getByRole("tab", { name: "Overview" }).click();
  assert.equal(new URL(page.url()).searchParams.get("dashboard"), null);
  await page.getByRole("tab", { name: "Insights" }).click();
  assert.equal(await page.getByLabel("Chart period").inputValue(), "7");
  await page.getByRole("tab", { name: "Overview" }).click();
  await click("All Devices");
  await page.getByRole("heading", { name: "Device control centre" }).waitFor();
  await page.getByText("Local simulation", { exact: true }).waitFor();
  assert.equal(await page.getByRole("button", { name: "Restrict device" }).count(), 0);
  await page.getByRole("button", { name: "Manage" }).first().click();
  await page.getByText(/Commercial device restrictions are unavailable/).first().waitFor();
  assert.equal(await page.getByRole("button", { name: "Partial lock", exact: true }).isDisabled(), true);
  assert.equal(await page.getByRole("button", { name: "Ring phone", exact: true }).isDisabled(), true);
  assert.equal(await page.getByRole("button", { name: "Live location", exact: true }).isDisabled(), true);
  await page.getByRole("button", { name: "View agreement" }).first().click();
  await page.getByRole("dialog").getByRole("tablist", { name: "Agreement sections" }).getByRole("tab", { name: "Enrollment QR", exact: true }).click();
  await page.getByRole("dialog").locator("#sale-enrollment").waitFor();
  await click("Close");
  await page.setViewportSize({ width: 390, height: 940 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  await page.setViewportSize({ width: 1440, height: 940 });
  await click("Overview");
  await page.getByRole("region", { name: "Portfolio balance summary" }).getByRole("button", { name: /^This month/ }).click();
  await page
    .getByRole("heading", { name: "Money received · This month" })
    .waitFor();
  await click("Show all dates");
  await page
    .getByRole("heading", { name: "Money received", exact: true })
    .waitFor();
  await click("Overview");
  await page.evaluate(() => document.fonts.ready);
  for (const width of [360, 390, 768, 1024, 1920, 1440]) {
    await page.setViewportSize({ width, height: 940 });
    if (process.env.SAVE_SCREENSHOTS) await page.screenshot({ path: "docs/dashboard-" + width + ".png", fullPage:true });
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth),
      width,
    );
  }
  await click("New sale");
  const form = page.locator("dialog");
  await form.waitFor();
  for (const width of [360,390,768,1024,1440,1920]) {
    await page.setViewportSize({width,height:800});
    assert.ok(await form.evaluate(el=>el.scrollWidth<=el.clientWidth+1 && el.getBoundingClientRect().bottom<=innerHeight+1));
    assert.equal(await page.evaluate(()=>getComputedStyle(document.body).overflowY),"hidden");
  }
  await page.keyboard.press("Escape");
  await form.waitFor({state:"hidden"});
  await page.setViewportSize({width:1440,height:940});
  await click("New sale");
  // Step 1: New customer entry (unlisted device ad-hoc flow tested too!)
  await form.locator("[name=lookupPhone]").fill("+91 98111 22334");
  await form.getByText(/No returning record/).waitFor();
  await form.locator("[name=customerName]").fill("Wizard QA Buyer");
  await form.getByRole("checkbox").check();
  await form.getByRole("button", { name: "Next: Device" }).click();
  // Step 2: Unlisted device (ad-hoc sale) with IMEI/serial parse
  await form.getByRole("button", { name: /Unlisted device/ }).click();
  await form.locator("[name=scanPayload]").fill("brand:Samsung;model:Galaxy A55;sn:ADHOCQA99;imei1:490154203237518");
  await form.getByRole("button", { name: "Parse" }).click();
  await form.getByText("Luhn checksum valid").waitFor();
  await form.getByRole("button", { name: "Next: Enrollment QR" }).click();
  // Step 3: Clean enrollment step (real activation QR opens after save; internal draft ref optional)
  await form.getByText("Optional: internal pre-save reference code").click();
  await form.locator("svg.qr-svg").waitFor();
  await form.getByRole("button", { name: "Next: Review & Save" }).click();
  // Step 4: Review & atomic activation
  await page.getByText(/₹20,900/).waitFor();
  await form.locator("[name=signer]").fill("Wizard QA Buyer");
  for (const x of await form.getByRole("checkbox").all()) await x.check();
  await click("Activate agreement");
  await form.locator(".agreement-balance").filter({hasText:"₹15,900"}).waitFor();
  const originalSize = page.viewportSize();
  for (const width of [360,390,768,1024,1440,1920]) {
    await page.setViewportSize({width,height:840});
    const modal = page.locator("dialog[open]");
    const dimensions = await modal.evaluate((el) => ({
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
      overflow: Array.from(el.querySelectorAll("*"))
        .filter((child) => child.getBoundingClientRect().right > el.getBoundingClientRect().right + 1)
        .slice(0, 8).map((child) => child.getAttribute("class") || child.tagName),
    }));
    assert.ok(dimensions.scrollWidth <= dimensions.clientWidth + 1,
      `Agreement overflow at ${width}px: ${JSON.stringify(dimensions)}`);
    if (process.env.AGREEMENT_PREVIEW && [390,1440].includes(width))
      await modal.screenshot({path:"docs/sales-refactor/after-agreement-"+width+".png"});
  }
  if (originalSize) await page.setViewportSize(originalSize);
  await form.getByRole("tab", { name: "Overview" }).click();
  const download = page.waitForEvent("download");
  await form.getByRole("tab", {name:"Actions",exact:true}).click();
  await form.getByRole("button", {name:/Export statement/}).click();
  const statement = JSON.parse(
    readFileSync(await (await download).path(), "utf8"),
  );
  assert.equal(
    statement.schedule.reduce((s, x) => s + x.amount, 0),
    1590000,
  );
  assert.equal(statement.phone, undefined);
  assert.equal(statement.serial, undefined);
  const portal = await browser.newPage();
  await portal.goto(server.resolvedUrls.local[0] + "customer-web/");
  await portal.locator("input").setInputFiles({
    name: "demo.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(statement)),
  });
  await portal.getByText("₹15,900", { exact: true }).waitFor({ timeout: 8000 });
  await portal.close();
  await click("Close");
  await page
    .getByRole("textbox", { name: "Search records" })
    .fill(statement.agreement);
  await click("Collect");
  await form.locator("[name=amount]").fill("100");
  await form.locator("[name=ref]").fill("test-123");
  await form.getByRole("checkbox").check();
  await click("Post payment");
  await click("Reverse payment");
  await form.locator("[name=reason]").fill("Test reversal");
  await form.getByRole("checkbox").check();
  await click("Reverse payment");
  await form.getByRole("tab", { name: "EMI & Payments", exact:true }).click();
  await form.getByRole("tab", {name:"History", exact:true}).click();
  await form.getByText("REV-", { exact: false }).first().waitFor();
  await form.getByRole("tab", { name: "Overview" }).click();
  await form.getByRole("tab", {name:"Actions",exact:true}).click();
  await form.getByRole("button",{name:/Open dispute/}).click();
  await form.locator("[name=reason]").fill("Test case");
  await form.getByRole("checkbox").check();
  await form.getByRole("button", { name: "Open dispute" }).click();
  await form.getByRole("tab", {name:"Overview",exact:true}).click();
  await form.getByText("Dispute hold active", {exact:true}).waitFor();
  await page.reload();
  await page.locator(".dashboard-page").waitFor();
  await page.getByText("More tools", {exact:true}).click();
  await click("Disputes");
  await page.getByText("Test case").waitFor();
  // Keep an older balance unpaid and place the next installment on today.
  await page.evaluate(async () => {
    const { db } = await import("/admin-web/src/modules/data/lib/db.ts");
    await db.exec(`
      reset role;
      update installments
      set due = current_date - (2 - seq)
      where seq in (1, 2) and loan = (
        select loan from cases where reason = 'Test case'
      );
      set role authenticated;
    `);
  });
  await page.reload();
  await page.getByRole("button", { name: /^Due today ₹/ }).click();
  const dueRow = page.getByRole("row").filter({ hasText: /Overdue.*Hold/ });
  await dueRow.getByText("₹2,650", { exact: true }).waitFor();
  assert.equal(
    await dueRow.getByRole("button", { name: "Collect" }).count(),
    0,
  );
  await dueRow.getByRole("button", { name: "View" }).click();
  await form.getByRole("tab", {name:"Actions",exact:true}).click();
  await form.getByRole("button",{name:/Release device/}).first().click();
  await form.getByRole("heading",{name:/Agreement review/}).waitFor();
  assert.equal(await form.getByRole("button", {name:/Choose reason/}).isDisabled(), true);
  await form.getByRole("tablist", { name: "Agreement sections" }).getByRole("tab", { name: "Enrollment QR", exact: true }).click();
  await form.locator("#sale-enrollment").waitFor();
  await form.getByRole("tab", {name:"Device actions",exact:true}).click();
  assert.equal(await form.locator("#sale-enrollment").count(),0);
  const device = form.locator(".financing-detail");
  await device.waitFor({timeout:10000});
  assert.match(await form.locator(".agreement-device").innerText(), /Galaxy A55/i);
  assert.match(await form.locator(".agreement-kicker").innerText(), /Wizard QA Buyer/i);
  if (process.env.AGREEMENT_PREVIEW) {
    for (const width of [390,1440]) {
      await page.setViewportSize({width,height:900});
      const panel = form.locator(".financing-detail");
      await panel.getByText("Reason / audit note", {exact:true}).scrollIntoViewIfNeeded({timeout:5000});
      await page.screenshot({path:"docs/sales-refactor/device-controls-"+width+".png"});
    }
  }
  console.log("Browser scenarios passed");
} finally {
  await browser.close();
  await server.close();
}
