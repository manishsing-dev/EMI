import assert from "node:assert/strict";
import { resolve } from "node:path";

const outputDir = process.env.EMIGUARD_UI_SCREENSHOTS;
const desktop = { width: 1440, height: 900 };
const phone = { width: 390, height: 820 };
const focused = (el) => document.activeElement === el;

async function capture(page, name) {
  if (!outputDir) return;
  await page.screenshot({
    path: resolve(outputDir, name + ".png"),
    animations: "disabled",
  });
}

async function checkPicker(select, mobile) {
  await select.click();
  const bounds = await select.evaluate((el) => {
    const options = [...el.options].map((option) => option.getBoundingClientRect());
    return {
      custom: getComputedStyle(el).appearance === "base-select",
      open: el.matches(":open"),
      visible: options.every(({ left, top, right, bottom, height }) =>
        left >= 0 && top >= 0 && right <= innerWidth && bottom <= innerHeight && height > 0),
      minHeight: Math.min(...options.map((o) => o.height)),
      checked: el.querySelectorAll("option:checked").length,
    };
  });
  assert.ok(bounds.custom && bounds.open && bounds.visible, JSON.stringify(bounds));
  assert.equal(bounds.checked, 1);
  assert.ok(bounds.minHeight >= (mobile ? 44 : 32));
}

export async function checkWorkspaceControls(page) {
  const header = page.locator(".workspace-toolbar");
  const theme = header.getByLabel("Theme", { exact: true });
  const branch = header.getByLabel("Branch", { exact: true });
  const tools = header.getByRole("button", { name: "Workspace options" });
  const press = (key) => page.keyboard.press(key);
  for (const viewport of [desktop, phone]) {
    const mobile = viewport === phone;
    await page.setViewportSize(viewport);
    if (mobile) await tools.click();
    for (const mode of ["light", "dark", "ocean", "editorial", "system"]) {
      await theme.selectOption(mode);
      await page.mouse.move(0, 0);
      await page.waitForFunction(() => document.fonts.status === "loaded", undefined, {timeout: 15_000});
      assert.equal(await theme.inputValue(), mode);
      const name = `appearance-${viewport.width}-${mode}`;
      await capture(page, name + "-closed");
      await checkPicker(theme, mobile);
      await capture(page, name + "-open");
      await press("Escape");
      assert.ok(await theme.evaluate(focused));
    }
    await checkPicker(branch, mobile);
    await capture(page, `branch-${viewport.width}`);
    await press("Home");
    await press("ArrowDown");
    await press("Enter");
    assert.equal(await branch.evaluate((el) => el.selectedIndex), 1);
    await branch.selectOption("");
    if (mobile) await tools.click();
  }

  await page.setViewportSize(desktop);
  await theme.focus();
  await press("Space");
  await press("o");
  await press("Enter");
  assert.equal(await theme.inputValue(), "ocean");
  assert.ok(await theme.evaluate(focused));
  await theme.click();
  await page.mouse.click(300, 150);
  assert.ok(await theme.evaluate((el) => !el.matches(":open")));
  await theme.selectOption("system");
  await header.getByRole("button", { name: "Collection alerts" }).click();
  const alerts = page.getByRole("dialog");
  await alerts.waitFor();
  await capture(page, "alerts-1440");
  await press("Escape");
  await alerts.waitFor({ state: "hidden" });
}

export async function checkDirectoryControls(page) {
  for (const width of [320, 360, 768]) {
    await page.setViewportSize({ ...phone, width });
    const tools = page.locator(".directory-tools");
    assert.ok(await tools.evaluate((el) => el.scrollWidth <= el.clientWidth));
    const summary = page.locator(".workers-directory-summary");
    const directory = page.locator(".workers-directory .workers-main");
    if (await summary.count()) {
      const metrics = await summary.boundingBox();
      const records = await directory.boundingBox();
      assert.ok(metrics && records && metrics.y + metrics.height <= records.y, "KPI summary precedes directory");
      const titleRow = page.locator(".directory-page-title");
      assert.equal(await titleRow.locator(".directory-count-pill").count(),1);
      assert.equal(await titleRow.getByRole("group",{name:"Customers view mode"}).count(),1);
      assert.equal(await tools.getByRole("group",{name:"Customers view mode"}).count(),0,"No duplicate view controls below header");
      assert.ok(await summary.locator(".workers-kpi-card").first().evaluate(el =>
        getComputedStyle(el).backgroundColor === "rgba(0, 0, 0, 0)"), "KPI cells stay transparent");
      if (width <= 360) {
        assert.ok(await summary.evaluate(el => el.scrollWidth > el.clientWidth), "KPI rail scrolls horizontally");
        assert.equal(await summary.evaluate(el => getComputedStyle(el).scrollbarWidth), "none");
        const add = page.getByRole("button", {name: "Add Device User", exact: true});
        assert.equal(await add.evaluate(el => getComputedStyle(el).position), "fixed");
        const [addBox, dockBox] = await Promise.all([add.boundingBox(), page.getByRole("navigation", {name:"Quick navigation"}).boundingBox()]);
        assert.ok(addBox && dockBox && addBox.y + addBox.height <= dockBox.y, "Add action floats above dock");
      }
      const cards = directory.locator(".worker-card-rect");
      if (await cards.count()) {
        const first = cards.first();
        assert.ok(await first.evaluate(el => getComputedStyle(el).backgroundImage.includes("linear-gradient")), "Profile card uses a theme-aware gradient");
        assert.equal(await first.locator(".contact-gradient-panel").count(), 1);
        assert.equal(await first.locator(".worker-rect-check").count(), 0, "Selection hidden until requested");
        await directory.getByRole("button", {name: "Select users", exact: true}).click();
        const avatar = await first.locator(".worker-rect-avatar").boundingBox();
        const select = await first.locator(".worker-rect-check").boundingBox();
        assert.ok(avatar && select && avatar.x + avatar.width <= select.x, "Selection never overlays avatar");
        await directory.getByRole("button", {name: "Done", exact: true}).click();
        await first.getByRole("button", {name: /^View profile for/}).click();
        const profile = page.getByRole("dialog", {name: /profile/});
        await profile.waitFor();
        const [heroBox, metricsBox] = await Promise.all([
          profile.locator(".worker-profile-hero").boundingBox(),
          profile.locator(".worker-profile-metrics").boundingBox(),
        ]);
        assert.ok(heroBox && metricsBox && heroBox.y + heroBox.height <= metricsBox.y, "Profile identity does not overlap metrics");
        const profileTabs = profile.getByRole("tablist",{name:"Profile sections"});
        assert.equal(await profileTabs.getByRole("tab").count(),4);
        const allTabBounds = await profileTabs.getByRole("tab").evaluateAll(tabs => tabs.map(tab => ({top:tab.getBoundingClientRect().top,right:tab.getBoundingClientRect().right})));
        assert.ok(allTabBounds.every(box => Math.abs(box.top - allTabBounds[0].top) < 1 && box.right <= page.viewportSize().width), "Profile tabs fit on one row");
        const initialProfileBounds = await profile.boundingBox();
        const initialTabBounds = await profileTabs.boundingBox();
        await profile.getByRole("button",{name:/View paid amounts/}).click();
        await profile.getByRole("heading",{name:"Payment history"}).waitFor();
        await profile.getByRole("button",{name:/View outstanding agreements/}).click();
        await profile.getByRole("heading",{name:"Sales & EMI agreements"}).waitFor();
        if (width <= 640) {
          const [afterProfileBounds, afterTabBounds] = await Promise.all([profile.boundingBox(), profileTabs.boundingBox()]);
          assert.ok(Math.abs(initialProfileBounds.height - afterProfileBounds.height) <= 1, "Profile height remains stable between tabs");
          assert.ok(Math.abs(initialTabBounds.y - afterTabBounds.y) <= 1, "Profile tabs stay in the same spot");
        }
        await profileTabs.getByRole("tab",{name:"Details",exact:true}).click();
        await profile.getByRole("button", {name: "Close profile"}).click();
        await profile.waitFor({state:"hidden"});
        const noAgreement = directory.locator('.worker-card-rect[data-status="No agreement"]');
        if (await noAgreement.count()) {
          assert.equal(await noAgreement.first().locator(".worker-progress-block, .worker-rect-finance").count(), 0);
          assert.equal(await noAgreement.first().getByText("Settled", { exact: true }).count(), 0);
        }
      }
    }
    for (const label of ["Filter by status", "Sort records"]) {
      const select = tools.getByLabel(label);
      const box = await select.boundingBox();
      assert.ok(box && box.x >= 0 && box.x + box.width <= width && box.height >= 44, label);
      await checkPicker(select, true);
      await page.keyboard.press("Escape");
      assert.ok(await select.evaluate(focused));
    }
  }
  await page.setViewportSize(desktop);
}

export async function checkSalesControls(page) {
  const grid = page.locator(".sales-records-grid");
  const columns = grid.getByRole("button", { name: "Columns" });
  const header = page.locator(".workspace-toolbar");
  const trigger = grid.getByRole("button", { name: "Filters", exact: true });
  const sheet = page.getByRole("dialog", { name: "Sales filters" });
  const press = (key) => page.keyboard.press(key);
  await page.setViewportSize(desktop);
  await columns.click();
  await press("Tab");
  assert.ok(await grid.locator(".ds-col-picker-panel input").first().evaluate(focused));
  await capture(page, "columns-1440");
  await press("Escape");
  assert.ok(await columns.evaluate(focused));
  await page.setViewportSize(phone);
  await trigger.click();
  await sheet.waitFor();
  await capture(page, "sales-filters-390");
  const field = sheet.getByLabel("Search field for Sales");
  await field.click();
  await capture(page, "sales-fields-390");
  await press("Escape");
  assert.ok(await sheet.isVisible() && await field.evaluate(focused));
  await sheet.getByRole("button", { name: /^Overdue/ }).click();
  await sheet.getByRole("button", { name: /^Show .*results?/ }).click();
  assert.ok(await trigger.evaluate(focused));
  const search = grid.getByRole("searchbox");
  await search.fill("no-such-agreement");
  await grid.getByText("No matching records").waitFor();
  await capture(page, "sales-empty-390");
  await grid.getByRole("button", { name: "Clear filters" }).click();
  assert.equal(await search.inputValue(), "");
  const saleCard = grid.locator(".compact-record-card").first();
  await saleCard.waitFor();
  assert.ok(await saleCard.evaluate(el => getComputedStyle(el).backgroundImage.includes("linear-gradient")));
  assert.ok(await saleCard.locator(".contact-gradient-balance").getByText("Outstanding", {exact: true}).isVisible());
  assert.ok(await saleCard.locator(".contact-gradient-panel").getByText("Next EMI", {exact: true}).isVisible());
  const add = page.getByRole("button", {name: "New sale", exact: true});
  assert.equal(await add.evaluate(el => getComputedStyle(el).position), "fixed");
  const rail = page.locator(".sales-summary-rail");
  assert.equal(await rail.evaluate(el => getComputedStyle(el).scrollbarWidth), "none");
  await grid.getByRole("button", {name: /^View sale for/}).first().click();
  const agreement = page.getByRole("dialog", {name: "Agreement details"});
  await agreement.waitFor();
  await agreement.getByRole("button", {name: "Close", exact: true}).click();
  await agreement.waitFor({state:"hidden"});
  await page.evaluate(() => document.getElementById("workspace-content").scrollTo(0, 460));
  await page.locator('.workspace-toolbar[data-scrolled="true"]').waitFor();
  assert.equal((await header.boundingBox()).y, 0);
  assert.equal(await page.evaluate(() => window.scrollY), 0, "Mobile document stays fixed");
  const pageTitle = page.locator(".workspace-page > .title");
  assert.ok(Math.abs((await pageTitle.boundingBox()).y - (await header.boundingBox()).height) <= 8, "Page title stays under fixed header");
  await capture(page, "sales-scrolled-390");
  await page.evaluate(() => document.getElementById("workspace-content").scrollTo(0, 0));
  await page.locator('.workspace-toolbar[data-scrolled="false"]').waitFor();
  assert.ok(await header.evaluate((el) => getComputedStyle(el).backgroundColor === "rgba(0, 0, 0, 0)"));
  await page.setViewportSize(desktop);
}

export async function checkActionMenu(page) {
  await page.getByRole("tab", { name: "Cards & DataGrid" }).click();
  const button = page.getByRole("button", { name: "Row actions" }).first();
  await button.press("ArrowDown");
  const menu = page.getByRole("menu", { name: "Row actions" });
  await menu.waitFor();
  await page.waitForFunction(() => document.activeElement?.getAttribute("role") === "menuitem");
  assert.ok(await menu.getByRole("menuitem").first().evaluate(focused));
  await page.keyboard.press("ArrowDown");
  assert.ok(await menu.getByRole("menuitem").last().evaluate(focused));
  const box = await menu.boundingBox();
  assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= page.viewportSize().width);
  assert.ok(box.y + box.height <= page.viewportSize().height);
  await page.keyboard.press("Escape");
  assert.ok(await button.evaluate(focused));
}

// Only the simulated owner has all three views and an initially empty portfolio.
export async function checkOwnerSales(page) {
  const previousSize = page.viewportSize();
  const theme = page.locator('header select[aria-label="Theme"]');
  const previousTheme = await theme.inputValue();
  await theme.selectOption("editorial");
  await page.locator(".sales-records-grid .ds-state-box").waitFor();
  const tabs = page.getByRole("group", { name: "Sales view" });
  for (const width of [1440, 360, 390, 768, 320]) {
    await page.setViewportSize({ width, height: width >= 768 ? 900 : 820 });
    await page.waitForFunction(() => document.fonts.status === "loaded", undefined, {timeout: 15_000});
    await page.locator(width <= 768 ? ".ds-datagrid-grid-view" : ".ds-datagrid-list-view").waitFor();
    const layout = await tabs.evaluate((el) => {
      const box = (selector) => document.querySelector(selector).getBoundingClientRect();
      const title = box(".workspace-page > .title");
      return {
        titleGap: title.top - box(".workspace-toolbar").bottom,
        tabsGap: el.getBoundingClientRect().top - title.bottom,
        tabsFit: el.scrollWidth <= el.clientWidth && [...el.children].every(
          (tab) => tab.scrollWidth <= tab.clientWidth && tab.scrollHeight <= tab.clientHeight),
        overflow: document.documentElement.scrollWidth - innerWidth,
      };
    });
    assert.ok(layout.titleGap >= 0 && layout.titleGap <= 12, JSON.stringify(layout));
    assert.ok(layout.tabsGap >= 8 && layout.tabsGap <= 16, JSON.stringify(layout));
    assert.ok(layout.tabsFit && layout.overflow <= 1, JSON.stringify(layout));
    await capture(page, `sales-${width}`);
  }
  await page.setViewportSize(desktop);
  const incidents = tabs.getByRole("button", { name: "Security incidents" });
  await incidents.press("Enter");
  assert.equal(await incidents.getAttribute("aria-pressed"), "true");
  await page.locator(".security-incident-index").waitFor();
  await capture(page, "incidents");
  for (const width of [320,390]) {
    await page.setViewportSize({width,height:820});
    const status = page.locator(".security-incident-filters").getByLabel("Status",{exact:true});
    const sale = page.locator(".security-incident-filters").getByLabel("Find by sale",{exact:true});
    const [a,b] = await Promise.all([status.boundingBox(),sale.boundingBox()]);
    assert.ok(a && b && Math.abs(a.y-b.y)<=1 && a.x+a.width<=b.x && b.x+b.width<=width && Math.min(a.height,b.height)>=44,"Incident filters stay on one touch-friendly row");
  }
  await page.setViewportSize(desktop);
  await tabs.getByRole("button", { name: "All sales" }).click();
  await theme.selectOption(previousTheme);
  await page.setViewportSize(previousSize);
}
