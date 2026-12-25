import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { chromium } from "playwright";
import { createServer } from "vite";
import { SUPER_ADMIN_EMAIL } from "../admin-web/src/shell/constants.ts";

const widths = [
  320, 360, 375, 390, 414, 480, 768, 1024, 1280, 1440, 1920, 2560,
];
const captureWidths = new Set([360, 768, 1440]);
const outputDir = process.env.EMIGUARD_UI_SCREENSHOTS;
if (outputDir) mkdirSync(outputDir, { recursive: true });

const fixtureOrigin = "https://emiguard-ui-fixture.invalid";
const serverOptions = { host: "127.0.0.1", port: 0, watch: null, hmr: false };
const hosted = await createServer({
  mode: "ui-test",
  cacheDir: "node_modules/.vite-ui-hosted",
  define: {
    "import.meta.env.VITE_SUPABASE_URL": JSON.stringify(fixtureOrigin),
    "import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY": JSON.stringify(
      "sb_publishable_ui_fixture",
    ),
  },
  server: serverOptions,
});
const demo = await createServer({
  mode: "demo",
  cacheDir: "node_modules/.vite-ui-demo",
  server: serverOptions,
});
await hosted.listen();
await demo.listen();

const browser = await chromium.launch({ channel: "msedge" });
let checks = 0;

async function openHostedFixture(browser, theme, surface) {
  const platform = surface === "platform";
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    colorScheme: theme,
  });
  page.setDefaultNavigationTimeout(90_000);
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
      corporate_platform_overview: {
        registered_companies: 0,
        active_companies: 0,
        suspended_companies: 0,
        pending_applications: 0,
        allocated_seats: 0,
        enrolled_devices: 0,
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

async function checkView(page, name, theme) {
  for (const width of widths) {
    await page.setViewportSize({ width, height: width < 500 ? 820 : 900 });
    await page.evaluate(() => document.fonts.ready);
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
  for (const theme of ["light", "dark"]) {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 900 },
      colorScheme: theme,
    });
    page.setDefaultNavigationTimeout(90_000);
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
    const nav = page.getByRole("navigation", {
      name: "Primary navigation",
      exact: true,
    });
    for (const [label, name, selector] of [
      ["Device Users", "device-users", '[data-page="1"]'],
      ["Sales", "sales", '[data-page="3"]'],
      ["Inventory", "inventory", '[data-page="2"]'],
      ["Payments", "payments", '[data-page="4"]'],
      ["Reports", "reports", '[data-page="6"]'],
      ["All Devices", "devices", '[data-page="8"]'],
      ["Settings", "settings", '[data-page="7"]'],
    ]) {
      await nav.getByRole("button", { name: label, exact: true }).click();
      await page.locator(selector).waitFor();
      await checkView(page, name, theme);
    }
    await nav.getByRole("button", { name: "Sales", exact: true }).click();
    await page.getByRole("button", { name: "New sale", exact: true }).click();
    const wizard = page.getByRole("dialog");
    await wizard.waitFor();
    await checkView(page, "sale-wizard", theme);
    await page.keyboard.press("Escape");
    await wizard.waitFor({ state: "hidden" });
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
      name: "Device",
      exact: true,
    });
    await deviceTab.click();
    await agreement
      .getByRole("tabpanel", { name: "Device", exact: true })
      .waitFor();
    await checkView(page, "agreement-device", theme);
    await deviceTab.focus();
    await page.keyboard.press("Home");
    await agreement
      .getByRole("tabpanel", { name: "Overview", exact: true })
      .waitFor();
    await checkView(page, "agreement", theme);
    await agreementTabs.getByRole("tab", { name: /Payments/ }).click();
    await agreement.getByRole("tabpanel", { name: /Payments/ }).waitFor();
    await checkView(page, "agreement-payments", theme);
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
  console.log(`${checks} responsive route, theme and viewport checks passed`);
} finally {
  await browser.close();
  await Promise.all([hosted.close(), demo.close()]);
}
