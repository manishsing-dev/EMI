import { checkActionMenu, checkDirectoryControls, checkSalesControls, checkWorkspaceControls } from "./ui-controls.mjs";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium } from "playwright";
import { build, preview } from "vite";
import { SUPER_ADMIN_EMAIL } from "../admin-web/src/shell/constants.ts";

const widths = [
  320, 360, 375, 390, 414, 480, 768, 1024, 1280, 1440, 1920, 2560,
];
const captureWidths = new Set([360, 390, 768, 1440]);
const outputDir = process.env.EMIGUARD_UI_SCREENSHOTS;
if (outputDir) mkdirSync(outputDir, { recursive: true });

const fixtureOrigin = "https://emiguard-ui-fixture.invalid";
// This is synthetic QA. Never read a configured local environment or let its
// backend variables leak into either build. The hosted fixture uses only an
// intercepted .invalid origin, not the CI or production database.
if (readdirSync(process.cwd()).some(name => name.startsWith(".env") && name !== ".env.example")) {
  throw new Error("Responsive checks require a clean checkout without configured .env files.");
}
for (const key of Object.keys(process.env)) {
  if (/^(VITE_|SUPABASE_|EMIGUARD_)/i.test(key) && key !== "EMIGUARD_UI_SCREENSHOTS") {
    delete process.env[key];
  }
}
Object.assign(process.env, {
  VITE_EMIGUARD_API_URL: fixtureOrigin,
  VITE_EMIGUARD_API_PUBLIC_KEY: "sb_publishable_ui_fixture",
  VITE_EMIGUARD_PRODUCTION_URL: fixtureOrigin,
  VITE_EMIGUARD_PROFILE: "production",
});

const outputRoot = mkdtempSync(join(tmpdir(), "emiguard-responsive-"));
let hosted, demo, browser, closing;
let stage = "initialization";
const unexpectedOrigins = new Set();
const timeoutMs = 10 * 60_000;
function progress(label) {
  stage = label;
  console.log(`[responsive] ${label}`);
}
function closeFixtures() {
  return closing ??= (async () => {
    const results = await Promise.allSettled([
      browser?.close(),
      hosted?.close(),
      demo?.close(),
    ]);
    await rm(outputRoot, { recursive: true, force: true });
    const failures = results.filter(result => result.status === "rejected");
    if (failures.length) throw new AggregateError(failures.map(result => result.reason), "Responsive fixture teardown failed.");
  })();
}
// Last-resort protection for startup, an unresponsive renderer, or a close
// operation that never completes. The CI step also has an external deadline.
const watchdog = setTimeout(() => {
  console.error(`[responsive] timed out after ${timeoutMs / 60_000} minutes during ${stage}`);
  process.exitCode = 1;
  const forceExit = setTimeout(() => process.exit(1), 10_000);
  void closeFixtures().catch(error => console.error(error)).finally(() => {
    clearTimeout(forceExit);
    process.exit(1);
  });
}, timeoutMs);

async function buildFixture(mode) {
  const outDir = join(outputRoot, mode);
  progress(`build ${mode} fixture`);
  // Use production bundles instead of two dev dependency optimizers. This
  // removes dev-mode re-optimization/reloads from the layout test.
  await build({
    mode,
    // The existing responsive suite also covers the dev-only design-system
    // route. Preserve that route only in the disposable bundled demo fixture.
    ...(mode === "demo" ? {define: {"import.meta.env.DEV": "true"}} : {}),
    build: {outDir, emptyOutDir: true, reportCompressedSize: false},
    logLevel: "warn",
  });
  progress(`serve ${mode} fixture on loopback`);
  return preview({
    mode,
    build: {outDir},
    preview: {host: "127.0.0.1", port: 0, strictPort: true, open: false},
  });
}
async function newFixturePage(browser, theme) {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    colorScheme: theme,
    serviceWorkers: "block",
  });
  page.setDefaultTimeout(30_000);
  page.setDefaultNavigationTimeout(60_000);
  const origins = new Set([hosted, demo].map(server => new URL(server.resolvedUrls.local[0]).origin));
  // The route-specific synthetic auth handlers below are installed after this
  // catch-all. Nothing outside the two local preview servers may reach the net.
  await page.route("**/*", (route) => {
    const origin = new URL(route.request().url()).origin;
    if (origins.has(origin)) return route.continue();
    unexpectedOrigins.add(origin);
    return route.abort();
  });
  return page;
}
let checks = 0;

async function openHostedFixture(browser, theme, surface) {
  const platform = surface === "platform";
  const page = await newFixturePage(browser, theme);
  const user = {
    id: "10000000-0000-4000-8000-000000000001",
    email: platform ? SUPER_ADMIN_EMAIL : "owner@example.invalid",
    factors: [
      { id: "fixture-factor", factor_type: "totp", status: "verified" },
    ],
  };
  const expires_at = Math.floor(Date.now() / 1000) + 3600;
  const encode = (value) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  const session = {
    access_token: [
      encode({ typ: "JWT", alg: "HS256" }),
      encode({ sub: user.id, aal: "aal2", exp: expires_at }),
      encode("ux-fixture"),
    ].join("."),
    user,
    expires_at,
    expires_in: 3600,
    refresh_token: "ux-fixture",
    token_type: "bearer",
  };
  await page.addInitScript((data) => {
    localStorage.setItem("theme", "system");
    localStorage.setItem("emiguard-staff", JSON.stringify(data));
  }, session);
  await page.route(`${fixtureOrigin}/**`, (route) => {
    const name = new URL(route.request().url()).pathname.split("/").at(-1);
    const responses = {
      user,
      claim_owner: null,
      is_platform_admin: platform,
      guarantor_dashboard: [
        {
          shop_name: "Fixture Store",
          loans: [
            {
              loan: "demo-agreement",
              customer_name: "Example Device User",
              model: "Pixel 8",
              serial_tail: "1234",
              branch: "Main",
              total: 12000,
              paid: 5000,
              balance: 7000,
              next_due: "2026-12-01",
              last_payment_date: "2026-11-01",
              status: "Overdue",
              dpd: 24,
            },
          ],
        },
      ],
      corporate_platform_companies: [
        { company_id: "10000000-0000-4000-8000-000000000011", name: "Example Electronics", state: "active" },
        { company_id: "10000000-0000-4000-8000-000000000012", name: "Example Retail", state: "suspended" },
      ],
      corporate_platform_overview: {
        registered_companies: 2,
        active_companies: 1,
        suspended_companies: 1,
        pending_applications: 0,
        allocated_seats: 200,
        enrolled_devices: 35,
        reserved_seats: 0,
        upcoming_expirations: 0,
      },
    };
    return route.fulfill({
      json: Object.hasOwn(responses, name) ? responses[name] : [],
    });
  });
  const hash = platform
    ? "#/super-admin"
    : surface === "application"
      ? "#/apply"
      : "";
  await page.goto(`${hosted.resolvedUrls.local[0]}${hash}`, {
    waitUntil: "domcontentloaded",
  });
  return page;
}

async function checkMobileTools(page, theme) {
  const shot = async (name) => {
    if (outputDir) await page.screenshot({
      path: resolve(outputDir, `after-${name}-390-${theme}.png`),
      animations: "disabled",
    });
  };
  const tools = page.getByRole("button", {name: "Workspace options"});
  await page.setViewportSize({width: 320, height: 740});
  const toolbar = page.locator(".workspace-toolbar");
  await toolbar.getByRole("button", {name: "Navigation", exact: true}).waitFor();
  assert.equal(await toolbar.locator(".workspace-nav-toggle").count(), 1, "Only one navigation control");
  assert.equal(await toolbar.getByRole("button", {name: "Navigation", exact: true}).count(), 1);
  await tools.click();
  const branch = page.getByLabel("Branch", {exact: true});
  const appearance = page.getByLabel("Theme", {exact: true});
  for (const width of [320, 390, 768]) {
    await page.setViewportSize({width, height: 820});
    const a = await branch.boundingBox();
    const b = await appearance.boundingBox();
    assert.ok(a && b && a.width > 0 && b.width > 0);
    assert.ok(a.x + a.width <= b.x || a.y + a.height <= b.y);
    if (width === 390) await shot("workspace-options");
  }
  await tools.focus();
  await page.keyboard.press("Escape");
  assert.equal(await tools.getAttribute("aria-expanded"), "false", "Workspace options close with Escape from the trigger");
  assert.ok(await tools.evaluate((el) => document.activeElement === el));
  await page.setViewportSize({width: 390, height: 820});
  const search = page.getByRole("searchbox", {name:"Search inventory"});
  await search.fill("no-such-device");
  await page.getByText("No devices found").waitFor();
  await shot("empty-inventory");
  await search.clear();
  await page.getByRole("button", {name: "Assigned", exact:true}).click();
  await page.locator(".inv-compact-shell .worker-card").first().waitFor();
  const inventoryCard = page.locator(".inventory-device-card").first();
  const inventoryWidths = await inventoryCard.evaluate(el => ({
    card: el.getBoundingClientRect().width,
    button: el.querySelector("button").getBoundingClientRect().width,
    panel: el.querySelector(".inventory-device-panel").getBoundingClientRect().width,
  }));
  assert.ok(inventoryWidths.button >= inventoryWidths.card - 4, "Inventory card button fills the full row");
  assert.ok(inventoryWidths.panel >= inventoryWidths.card - 16, "Inventory inner panel fills the full row");
  const trigger = page.getByRole("button", {name: "Filters", exact:true});
  await trigger.click();
  const panel = page.getByRole("dialog", {name:"Inventory filters"});
  await panel.getByLabel("Sort devices").selectOption("az");
  await panel.getByLabel("Branch").selectOption({index:1});
  await shot("inventory-sheet");
  await page.setViewportSize({width: 740, height: 360});
  assert.ok(await panel.evaluate(el => el.scrollWidth <= innerWidth && el.scrollHeight <= innerHeight));
  await page.keyboard.press("Escape");
  await panel.waitFor({state:"hidden"});
  assert.ok(await trigger.evaluate(el => document.activeElement === el));
  await page.getByRole("button", {name:"Clear filters", exact:true}).click();
  await page.setViewportSize({width:1440, height:900});
}

async function checkView(page, name, theme) {
  progress(`view ${name} / ${theme} (${checks} checks completed)`);
  for (const width of widths) {
    stage = `view ${name} / ${theme} at ${width}px`;
    await page.setViewportSize({ width, height: width < 500 ? 820 : 900 });
    await page.waitForFunction(() => document.fonts.status === "loaded", undefined, {timeout: 15_000});
    const layout = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth - innerWidth,
      theme: document.documentElement.dataset.theme,
      headerOverflow: (() => {
        if (document.querySelector("dialog[open]")) return 0;
        const header = document.querySelector(".workspace-shell main > header");
        if (!header) return 0;
        const bottom = header.getBoundingClientRect().bottom;
        return Math.max(
          0,
          ...Array.from(
            header.children,
            (child) => child.getBoundingClientRect().bottom - bottom,
          ),
        );
      })(),
      dialogOverflow: (() => {
        const dialog = document.querySelector("dialog[open]");
        return dialog ? dialog.scrollWidth - dialog.clientWidth : 0;
      })(),
    }));
    assert.equal(layout.theme, theme, `${name} theme at ${width}px`);
    assert.ok(
      layout.overflow <= 1,
      `${name} overflows ${width}px in ${theme} by ${layout.overflow}px`,
    );
    assert.ok(
      layout.headerOverflow <= 1,
      `${name} header controls extend beyond their container at ${width}px`,
    );
    assert.ok(
      layout.dialogOverflow <= 1,
      `${name} dialog overflows at ${width}px`,
    );
    if (outputDir && captureWidths.has(width)) {
      await page.screenshot({
        path: resolve(outputDir, `after-${name}-${width}-${theme}.png`),
        animations: "disabled",
      });
    }
    checks++;
  }
}

try {
  hosted = await buildFixture("ui-test");
  demo = await buildFixture("demo");
  progress("launch browser");
  browser = await chromium.launch(
    process.env.TEST_BROWSER_PATH
      ? { executablePath: process.env.TEST_BROWSER_PATH, timeout: 30_000 }
      : { channel: "msedge", timeout: 30_000 },
  );
  for (const theme of ["light", "dark"]) {
    progress(`start ${theme} theme`);
    const page = await newFixturePage(browser, theme);
    await page.addInitScript(() => {
      if (!localStorage.getItem("theme"))
        localStorage.setItem("theme", "system");
    });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route(`${fixtureOrigin}/**`, (route) =>
      route.fulfill({ status: 401, json: { message: "Fixture access only" } }),
    );

    await page.goto(`${hosted.resolvedUrls.local[0]}#/apply`, {
      waitUntil: "domcontentloaded",
    });
    await page
      .getByRole("heading", { name: "Register your company" })
      .waitFor();
    await page.getByRole("button", { name: "Sign in", exact: true }).waitFor();
    await checkView(page, "registration", theme);
    await page
      .getByRole("button", { name: "Create a company administrator account" })
      .click();
    await page.getByLabel("Confirm password").waitFor();
    await checkView(page, "company-account", theme);
    await page.getByLabel("Work email").fill("tester@example.invalid");
    await page
      .getByLabel("Password", { exact: true })
      .fill("fictional-password");
    await page.getByLabel("Confirm password").fill("different-password");
    await page
      .getByRole("button", { name: "Create account", exact: true })
      .click();
    await page
      .getByRole("alert")
      .getByText("The passwords must match.")
      .waitFor();
    const otherTheme = theme === "light" ? "dark" : "light";
    await page.getByLabel("Appearance").selectOption(otherTheme);
    await page.reload({ waitUntil: "domcontentloaded" });
    assert.equal(await page.getByLabel("Appearance").inputValue(), otherTheme);
    await page.getByLabel("Appearance").selectOption("system");

    await page.goto(hosted.resolvedUrls.local[0], {
      waitUntil: "domcontentloaded",
    });
    await page.getByRole("heading", { name: "Staff sign in" }).waitFor();
    await checkView(page, "staff", theme);
    await page.getByRole("button", { name: "Forgot password?" }).click();
    await page.getByRole("heading", { name: "Reset password" }).waitFor();
    await checkView(page, "reset", theme);

    await page.goto(`${demo.resolvedUrls.local[0]}customer-web/`, {
      waitUntil: "domcontentloaded",
    });
    await page.getByLabel("Appearance").waitFor();
    await checkView(page, "borrower-portal", theme);

    await page.goto(demo.resolvedUrls.local[0], {
      waitUntil: "domcontentloaded",
    });
    await page.locator(".dashboard-page").waitFor();
    await checkView(page, "dashboard", theme);
    const portfolioSummary = page.getByRole("region",{name:"Portfolio metrics",exact:true});
    assert.equal(await portfolioSummary.getByRole("button").count(),3,"Overview exposes only three nonduplicative metrics");
    await page.getByRole("button",{name:/View insights/}).click();
    await page.getByRole("tabpanel",{name:"Insights",exact:true}).waitFor();
    assert.equal(await page.getByRole("region",{name:"Portfolio metrics",exact:true}).getByRole("button").count(),6,"All metrics remain available under Insights");
    await page.getByRole("tab",{name:"Overview",exact:true}).click();
    if (theme === "light") {
      for (const mode of ["ocean", "editorial", "system"]) {
        await page.getByLabel("Theme", { exact: true }).selectOption(mode);
        await page.reload({ waitUntil: "domcontentloaded" });
        await page.locator(".dashboard-page").waitFor();
        assert.equal(await page.getByLabel("Theme", {exact:true}).inputValue(), mode);
        await checkView(page, "dashboard-" + mode, mode === "system" ? theme : mode);
      }
    }
    if (theme === "light") {
      progress("workspace controls / light");
      await checkWorkspaceControls(page);
    }
    await page.setViewportSize({width:390,height:820});
    const homeSale = page.getByRole("button",{name:"New sale",exact:true});
    assert.equal(await homeSale.evaluate(el => getComputedStyle(el).position),"fixed");
    const [homeSaleBox,homeDock] = await Promise.all([homeSale.boundingBox(),page.getByRole("navigation",{name:"Quick navigation"}).boundingBox()]);
    assert.ok(homeSaleBox && homeDock && homeSaleBox.y + homeSaleBox.height <= homeDock.y,"Dashboard new sale floats above navigation");
    await page.getByRole("tab",{name:"Device controls",exact:true}).click();
    const deviceSelect=page.getByLabel("Select a device",{exact:true});
    await deviceSelect.waitFor();
    const deviceAction=page.getByRole("button",{name:"Device actions",exact:true});
    await deviceAction.waitFor();
    await deviceAction.click();
    const actionSheet=page.getByRole("dialog",{name:"Device actions",exact:true});
    await actionSheet.waitFor();
    assert.ok(await actionSheet.getByRole("button",{name:"Partial lock",exact:true}).isVisible());
    await actionSheet.getByRole("button",{name:"Close",exact:true}).click();
    await actionSheet.waitFor({state:"hidden"});
    await page.getByRole("tab",{name:"Overview",exact:true}).click();
    await page.setViewportSize({width:1440,height:900});
    const nav = page.getByRole("navigation", {
      name: "Primary navigation",
      exact: true,
    });
    for (const [label, id] of [["Disputes", 5], ["Compatibility", 10], ["Learning Center", 11], ["Design system", 16]]) {
      progress(`navigate ${label} / ${theme}`);
      const tools = nav.locator("details.secondary-nav");
      if (!(await tools.evaluate(el => el.open))) await tools.locator("summary").click();
      await nav.getByRole("button", { name: label, exact: true }).click();
      await page.locator(`[data-page="${id}"]`).waitFor();
      await checkView(page, label.toLowerCase().replaceAll(" ", "-"), theme);
      if (label === "Design system") {
        progress(`action menu / ${theme}`);
        await checkActionMenu(page);
      }
    }
    for (const [label, name, selector] of [
      ["Device Users", "device-users", '[data-page="1"]'],
      ["Sales", "sales", '[data-page="3"]'],
      ["Inventory", "inventory", '[data-page="2"]'],
      ["Payments", "payments", '[data-page="4"]'],
      ["Reports", "reports", '[data-page="6"]'],
      ["All Devices", "devices", '[data-page="8"]'],
      ["Settings", "settings", '[data-page="7"]'],
    ]) {
      progress(`navigate ${label} / ${theme}`);
      await nav.getByRole("button", { name: label, exact: true }).click();
      await page.locator(selector).waitFor();
      await checkView(page, name, theme);
      if (name === "device-users") {
        progress(`directory controls / ${theme}`);
        await checkDirectoryControls(page);
      }
      if (name === "sales") {
        progress(`sales controls / ${theme}`);
        await checkSalesControls(page);
      }
      if (name === "devices") {
        await page.setViewportSize({width:390,height:820});
        const deviceTabs = page.getByRole("tablist",{name:"Device workspace sections"});
        await deviceTabs.getByRole("tab",{name:"Fleet",exact:true}).waitFor();
        assert.ok(await page.getByRole("region",{name:"Device fleet summary"}).isVisible());
        assert.equal(await page.locator(".financing-qr-panel").count(),0);
        assert.ok(await page.getByRole("button",{name:/^Manage .* for /}).first().isVisible());
        await deviceTabs.getByRole("tab",{name:"Provisioning",exact:true}).click();
        await page.locator(".financing-qr-panel").waitFor();
        assert.equal(await page.locator(".fleet-mobile-list").count(),0);
        await deviceTabs.getByRole("tab",{name:"Compliance",exact:true}).click();
        await page.locator(".financing-rules").waitFor();
        assert.equal(await page.locator(".financing-qr-panel").count(),0);
        await deviceTabs.getByRole("tab",{name:"Fleet",exact:true}).click();
        await page.setViewportSize({width:1440,height:900});
      }
      if (name === "inventory") await checkMobileTools(page, theme);
      if (name === "settings") {
        await page.setViewportSize({width:390,height:820});
        const settingsNav = page.getByRole("navigation",{name:"Settings menu"});
        for (const label of ["Company","Branding","Team","Data management","Compliance","Support"]) {
          const item = settingsNav.getByRole("button",{name:label,exact:true});
          if (await item.count()) {
            await item.click();
            await page.locator(".settings-content > *").first().waitFor();
            assert.equal(await page.evaluate(() => document.documentElement.scrollWidth),390);
          }
        }
        await settingsNav.getByRole("button",{name:"Company",exact:true}).click();
        await page.setViewportSize({width:1440,height:900});
      }
      if (name === "payments") {
        await page.setViewportSize({width:390, height:820});
        const paymentTabs = page.getByRole("tablist",{name:"Payment sections"});
        await paymentTabs.getByRole("tab",{name:"Collect",exact:true}).waitFor();
        const hero = page.getByRole("region",{name:"Payments summary",exact:true});
        assert.ok((await hero.boundingBox()).height >= 100, "Payment summary retains natural height");
        assert.equal(await page.getByRole("tabpanel",{name:"History",exact:true}).count(),0);
        const paymentAction = page.getByRole("button",{name:"Record payment",exact:true});
        assert.equal(await paymentAction.evaluate(el=>getComputedStyle(el).position),"fixed");
        await paymentTabs.getByRole("tab",{name:"History",exact:true}).click();
        const historyPanel=page.getByRole("tabpanel",{name:"History",exact:true});
        await historyPanel.waitFor();
        assert.equal(await page.getByRole("tabpanel",{name:"Collect",exact:true}).count(),0);
        await paymentTabs.getByRole("tab",{name:"Collect",exact:true}).click();
        const trigger = page.locator(".status-filter-trigger");
        await trigger.click();
        const sheet = page.getByRole("dialog", {name:"Payment status"});
        await sheet.getByRole("button", {name:/^Overdue/}).waitFor();
        if (outputDir) await page.screenshot({
          path:resolve(outputDir, `after-payment-sheet-390-${theme}.png`),
          animations:"disabled",
        });
        await sheet.getByRole("button", {name:/^Overdue/}).click();
        await sheet.waitFor({state:"hidden"});
        assert.equal((await trigger.innerText()).trim(), "Overdue");
        await page.setViewportSize({width:1440, height:900});
      }
    }
    await nav.getByRole("button", { name: "Sales", exact: true }).click();
    await page.getByRole("button", { name: "New sale", exact: true }).click();
    const wizard = page.getByRole("dialog");
    await wizard.waitFor();
    await checkView(page, "sale-wizard", theme);
    await page.setViewportSize({width:390,height:450});
    await wizard.locator("[name=lookupPhone]").focus();
    assert.ok(await wizard.evaluate(el => el.getBoundingClientRect().bottom <= innerHeight + 1));
    await page.keyboard.press("Escape");
    await wizard.waitFor({ state: "hidden" });
    await page.setViewportSize({width:1440, height:900});
    await nav.getByRole("button", { name: "All Devices", exact: true }).click();
    await page
      .getByRole("button", { name: "Manage", exact: true })
      .first()
      .click();
    await page
      .getByRole("button", { name: "View agreement", exact: true })
      .first()
      .click();
    const agreement = page.getByRole("dialog");
    const agreementTabs = agreement.getByRole("tablist", {
      name: "Agreement sections",
    });
    const deviceTab = agreementTabs.getByRole("tab", {
      name: "Device actions",
      exact: true,
    });
    await deviceTab.click();
    await agreement
      .getByRole("tabpanel", { name: "Device actions", exact: true })
      .waitFor();
    await checkView(page, "agreement-device", theme);
    assert.equal(await agreement.locator("#sale-enrollment").count(),0);
    await agreementTabs.getByRole("tab", {name:"Enrollment QR",exact:true}).click();
    await agreement.getByRole("tabpanel", {name:"Enrollment QR",exact:true}).waitFor();
    assert.equal(await agreement.locator("#sale-device").count(),0);
    await agreement.locator("#sale-enrollment").waitFor();
    await checkView(page,"agreement-enrollment",theme);
    await page.setViewportSize({width:390,height:820});
    await agreementTabs.getByRole("tab",{name:"Device User",exact:true}).click();
    await agreement.getByRole("tabpanel",{name:"Device User",exact:true}).waitFor();
    assert.ok(await agreement.locator(".agreement-user-identity").isVisible());
    const profileRows = await agreement.locator(".agreement-customer-verification .terms-grid").evaluate(el => getComputedStyle(el).gridTemplateColumns);
    assert.equal(profileRows.split(" ").length,1,"Device user details align as single-column rows");
    assert.ok(await agreement.evaluate(el => el.scrollTop <= 1),"Switching agreement tabs resets content scroll");
    await checkView(page,"agreement-user",theme);
    await deviceTab.focus();
    await page.keyboard.press("Home");
    await agreement
      .getByRole("tabpanel", { name: "Overview", exact: true })
      .waitFor();
    await checkView(page, "agreement", theme);
    const agreementStatus = agreement.locator(".agreement-status-disclosure");
    await agreementStatus.locator("summary").click();
    assert.ok(await agreement.getByRole("region",{name:"Agreement metrics"}).isVisible());
    await agreementStatus.locator("summary").click();
    assert.ok(!await agreement.getByRole("region",{name:"Agreement metrics"}).isVisible());
    await agreementTabs.getByRole("tab", { name: /Payments/ }).click();
    await agreement.getByRole("tabpanel", { name: /Payments/ }).waitFor();
    await checkView(page, "agreement-payments", theme);
    const saleId = new URL(page.url()).hash.split("/").at(-1);
    assert.ok(saleId);
    if (theme === "light") {
      await page.goto(`${demo.resolvedUrls.local[0]}?sale=${saleId}&tab=payments`);
      await agreement.getByRole("tabpanel", {name:/Payments/}).waitFor();
      await page.goBack();
      await page.locator(".workspace-page").waitFor();
      assert.equal(new URL(page.url()).searchParams.get("sale"), null);
      await page.goForward();
      await agreement.getByRole("tabpanel", {name:/Payments/}).waitFor();
    }
    await agreement
      .getByRole("button", { name: "Close", exact: true })
      .first()
      .click();
    await agreement.waitFor({ state: "hidden" });
    await page.setViewportSize({ width: 360, height: 820 });
    await page.getByRole("button", { name: "Navigation", exact: true }).click();
    await nav.getByRole("button", { name: "Sales", exact: true }).waitFor();
    await page.keyboard.press("Escape");
    await page
      .getByRole("navigation", { name: "Quick navigation" })
      .getByRole("button", { name: "Sales", exact: true })
      .click();
    await page.locator('[data-page="3"]').waitFor();
    assert.deepEqual(errors, []);
    await page.close();

    const application = await openHostedFixture(browser, theme, "application");
    await application
      .getByRole("heading", { name: "Company application", exact: true })
      .waitFor();
    await checkView(application, "company-application", theme);
    await application.close();

    const platform = await openHostedFixture(browser, theme, "platform");
    await platform
      .getByRole("heading", { name: "Platform overview", exact: true })
      .waitFor();
    await checkView(platform, "super-admin", theme);
    await platform.setViewportSize({width:390,height:820});
    const manage = platform.getByRole("button", {name:"Manage company Example Electronics"});
    await manage.waitFor();
    assert.equal(await platform.getByRole("button", {name:"Allocate seats",exact:true}).count(),0, "Management forms hidden until requested");
    await manage.click();
    const companyDialog=platform.getByRole("dialog",{name:"Manage Example Electronics"});
    await companyDialog.waitFor();
    await companyDialog.getByRole("heading",{name:"License allocation",exact:true}).waitFor();
    await companyDialog.getByRole("heading",{name:"Product access",exact:true}).waitFor();
    await companyDialog.getByRole("heading",{name:"Company access",exact:true}).waitFor();
    await companyDialog.getByRole("button",{name:"Close",exact:true}).click();
    await companyDialog.waitFor({state:"hidden"});
    await platform.setViewportSize({width:1440,height:900});
    for (const [label, name] of [
      ["Registration Requests", "platform-applications"],
      ["Key & Seat Requests", "platform-licenses"],
      ["Platform Support", "platform-support"],
    ]) {
      await platform.getByRole("tab", { name: label, exact: true }).click();
      await platform
        .getByRole("tabpanel", { name: label, exact: true })
        .waitFor();
      await checkView(platform, name, theme);
    }
    await platform.close();
    const guarantor = await openHostedFixture(browser, theme, "guarantor");
    await guarantor
      .getByRole("heading", { name: "Guarantor dashboard", exact: true })
      .waitFor();
    await guarantor.getByText("Example Device User", { exact: true }).waitFor();
    await checkView(guarantor, "guarantor-portal", theme);
    await guarantor
      .getByRole("button", { name: "Completed (0)", exact: true })
      .click();
    await guarantor
      .getByText("No linked devices match this filter", { exact: true })
      .waitFor();
    await guarantor.close();
  }
  assert.deepEqual([...unexpectedOrigins], [], "Responsive fixture attempted an external request");
  console.log(`${checks} responsive route, theme and viewport checks passed`);
} catch (error) {
  console.error(`[responsive] failed during ${stage}`);
  throw error;
} finally {
  progress("close browser and loopback fixture servers");
  try {
    await closeFixtures();
  } finally {
    clearTimeout(watchdog);
  }
}
