/** Uses actual CorporateAssetDetailsPanel and browser, with an isolated mocked HTTP API.
 * No real organization, authentication, command RPC, or external network is contacted. */
import assert from "node:assert/strict";
import { createServer } from "vite";
import { chromium } from "playwright";

const fakeOrigin = "http://127.0.0.1:18491";
process.env.VITE_EMIGUARD_API_URL = fakeOrigin;
process.env.VITE_EMIGUARD_API_PUBLIC_KEY = "sb_publishable_synthetic_fixture";
delete process.env.VITE_SUPABASE_URL;
delete process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const server = await createServer({ configFile: false, mode: "test", server: { host: "127.0.0.1", port: 18492, strictPort: true } });
await server.listen();
const browser = await chromium.launch({ headless: true, ...(process.env.EMI_CHROMIUM_PATH ? { executablePath: process.env.EMI_CHROMIUM_PATH } : {}), args: ["--no-sandbox"] });
const origin = "http://127.0.0.1:18492";
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
  let state = "fresh";
  const methods = [], errors = [];
  page.on("pageerror", err => errors.push(err.message));
  await page.route("**/*", async route => {
    const req = route.request();
    if (req.url().startsWith(origin + "/")) return route.continue();
    if (req.url() !== fakeOrigin + "/rest/v1/rpc/corporate_asset_details") return route.abort();
    const headers = { "access-control-allow-origin": origin, "access-control-allow-methods": "POST, OPTIONS", "access-control-allow-headers": "*" };
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    assert.equal(req.method(), "POST");
    assert.deepEqual(req.postDataJSON(), {p_shop:"fixture-company",p_loan:"fixture-asset"});
    methods.push(req.url());
    if (state === "error") return route.fulfill({ status: 503, headers, json: { message: "fixture offline" } });
    const time = Date.now();
    const data = {
      loan_id:"fixture-asset", asset_ref:"FIXTURE", company_name:"Synthetic Company", branch:"Test", management_mode:"corporate_mdm",
      enrollment_status:"enrolled", release_status: state==="released" ? "confirmed" : null, latest_push:null,
      device_user:{ customer_id:"fixture-user",name:"Test Employee",phone_tail:"0000",employee_code:null,department:null},
      device:{brand:"Fixture",model:"Test Phone",serial_tail:"0000",imei1_tail:null,imei2_tail:null,condition:null,lifecycle_status:null,ram_gb:null,storage_gb:null,color:null},
      availability:{status:"online",last_communication_at:new Date(time-500).toISOString(),applied_state:"managed",battery_pct:90,network_type:"fixture",app_version:"test"},
      latest_health:null, latest_location:null, recovery_incidents:[], assignments:[], commands:[], audit_history:[],
      capabilities:{verified_at:new Date(time-(state==="stale" ? 31*60000 : 1000)).toISOString(),device_owner_active:true,location_permission_granted:false,ring_notifications_enabled:true,ring_alarm_channel_ready:true,fcm_token_registered:true,background_sync_ready:"false"}
    };
    return route.fulfill({status:200,headers,json:data});
  });
  await page.goto(origin + "/tests/fixtures/permission-center/");
  await page.getByRole("tab", { name:"Permissions & policy" }).click();
  const center = page.getByRole("region", {name:"Permissions & policy evidence"});
  await center.getByText("Recent report",{exact:true}).waitFor();
  assert.equal(await center.getByText("Reported active",{exact:true}).count(),1);
  assert.equal(await center.getByText("Reported not granted",{exact:true}).count(),1);
  assert.equal(await center.getByText("Not reported",{exact:true}).count(),9);
  assert.equal(await center.getByRole("button").count(),0);
  for (const width of [1200,375]) {
    await page.setViewportSize({width,height:900});
    assert.equal(await center.evaluate(el => el.scrollWidth <= el.clientWidth + 1), true);
    if (process.env.EMI_PERMISSION_SCREENSHOT && width === 1200) await center.screenshot({path:process.env.EMI_PERMISSION_SCREENSHOT});
  }
  state = "stale";
  await page.getByRole("button", {name:"Refresh",exact:true}).click();
  await center.getByText("The capability report is older than 30 minutes.",{exact:false}).waitFor();
  assert.equal(await center.getByText("Reported active",{exact:true}).count(),0);
  state = "fresh";
  await page.getByRole("button", {name:"Refresh",exact:true}).click();
  await center.getByText("Recent report",{exact:true}).waitFor();
  state = "error";
  await page.getByRole("button", {name:"Refresh",exact:true}).click();
  await center.getByText("Refresh failed.",{exact:false}).waitFor();
  assert.equal(await center.getByText("Reported active",{exact:true}).count(),0);
  state = "released";
  await page.getByRole("button", {name:"Refresh",exact:true}).click();
  await center.getByText("This assignment is released.",{exact:false}).waitFor();
  assert.equal(await center.getByText("Reported active",{exact:true}).count(),0);
  assert.ok(methods.length >= 5);
  assert.deepEqual(errors,[]);
  console.log("Permission center Chromium: integrated asset tabs, fresh/stale/failed/released, 375px/1200px, no command buttons, isolated synthetic HTTP only.");
} finally {
  await browser.close();
  await server.close();
}
