import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
const base = "android-admin/src/main/java/in/emiguard/admin/";
const read = (path: string) => readFileSync(base + path, "utf8");

test("native corporate presentation is separate from retail and narrowly read-only", () => {
  const main = read("MainActivity.kt");
  assert.match(main, /if \(shop.managementMode == "corporate_mdm"\)[\s\S]*?AdminCorporateWorkspace\([\s\S]*?return[\s\S]*?AdminWorkspace\(/);
  const api = read("AdminApi.kt").split("fun corporateRead(")[1].split("fun cash(")[0];
  assert.match(api, /session.aal2 && shop.canReviewCorporateOverview\(\) && read.scope == shop.scope/);
  assert.deepEqual([...api.matchAll(/rpc\(session, "([^"]+)"/g)].map(m => m[1]),
    ["corporate_inventory_page", "corporate_compliance_page", "corporate_support_cases", "corporate_search_employees", "corporate_recent_activity", "corporate_saas_asset_history"]);
  assert.match(api, /"p_platform" to false/);
  const ui = read("AdminCorporateWorkspace.kt");
  assert.match(ui, /shop.canReviewCorporateOverview\(\) && state.authorizedWorkspace\(\) != null/);
  assert.match(ui, /state.currentCorporatePage/);
  assert.doesNotMatch(ui, /onLock|onWipe|onTrack|onRelease|onAssign|onDelete/);
});
test("native corporate evidence clears and matches exact requests", () => {
  const model = read("AdminModel.kt"), projection = read("CorporateReadPage.kt");
  assert.match(model, /current.selected == shop && current.authorizedWorkspace\(\)\?\.shop == shop/);
  assert.match(read("AdminWorkspaceScope.kt"), /corporatePage = null/);
  assert.match(projection, /corporatePage\?\.takeIf \{ it.request == request \}/);
  assert.doesNotMatch(projection, /row\.text\("work_email"|row\.text\("phone"|row\.text\("subject"|row\.text\("body"/);
  assert.match(projection, /require\(seen.add\(tag\)/);
});

test("history is bound to the authorized assignment page and never a free-form asset", () => {
  const model = read("AdminModel.kt"), projection = read("CorporateReadPage.kt");
  assert.match(model, /check\(state.value.canReadCorporateHistory\(request\)\)/);
  assert.match(projection, /evidence.page.rows.any \{ it.assetId == request.assetId \}/);
  assert.match(read("AdminWorkspaceScope.kt"), /corporateHistory = null/);
  assert.match(read("AdminCorporateWorkspace.kt"), /state.canReadCorporateHistory\(next\)/);
});
