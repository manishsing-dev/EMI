/** Real component, strictly mocked read-only HTTP; never call prepare/decide RPCs. */
import assert from "node:assert/strict";
import { createServer } from "vite";
import { chromium } from "playwright";
const fakeOrigin = "http://127.0.0.1:18491", origin = "http://127.0.0.1:18492";
process.env.VITE_EMIGUARD_API_URL = fakeOrigin;
process.env.VITE_EMIGUARD_API_PUBLIC_KEY = "sb_publishable_synthetic_fixture";
delete process.env.VITE_SUPABASE_URL;
delete process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const server = await createServer({configFile:false,mode:"test",server:{host:"127.0.0.1",port:18492,strictPort:true}});
await server.listen();
const browser = await chromium.launch({headless:true,...(process.env.EMI_CHROMIUM_PATH?{executablePath:process.env.EMI_CHROMIUM_PATH}:{}),args:["--no-sandbox"]});
try {
  const page = await browser.newPage({viewport:{width:375,height:900}});
  let variant = "active", revision = "fixture-a";
  const unexpected = [], errors = [];
  page.on("pageerror", e=>errors.push(e.message));
  await page.route("**/*", async route=>{
    const req = route.request();
    if (req.url().startsWith(origin+"/")) return route.continue();
    if (req.url() !== fakeOrigin+"/rest/v1/rpc/corporate_enterprise_recovery_status") { unexpected.push(req.url()); return route.abort(); }
    const headers={"access-control-allow-origin":origin,"access-control-allow-methods":"POST, OPTIONS","access-control-allow-headers":"*"};
    if(req.method()==="OPTIONS") return route.fulfill({status:204,headers});
    assert.deepEqual(req.postDataJSON(),{p_shop:"fixture-company",p_loan:"fixture-asset"});
    if (variant==="failure") return route.fulfill({status:503,headers,json:{message:"fixture unavailable"}});
    const payload={state:"pending",revision,can_approve:true,account_id_tails:["1234","5678"],assignment_eligible:true,evidence_at:new Date(Date.now()-(variant==="stale"?31*60000:1000)).toISOString(),fresh:true,frp_reported:true,readiness:"EXISTING_POLICY_REPORTED",result:"POLICY_REPORTED",probe_status:{frp_policy_active:"ACTIVE"},capability_inspector:{manufacturer:"Fixture",model:"Synthetic",sdk_int:variant==="oldSdk"?29:34,gms_available:true,efrp_prerequisites_present:true}};
    return route.fulfill({status:200,headers,json:payload});
  });
  await page.goto(origin+"/tests/fixtures/permission-center/?recovery");
  const panel=page.getByRole("region",{name:"Corporate enterprise recovery policy"});
  const approve=panel.getByRole("button",{name:"Approve per-device policy"});
  const check=panel.getByRole("checkbox",{name:/independently verified/});
  await panel.getByText("Policy reported (reset untested)",{exact:true}).waitFor();
  await check.check();
  assert.equal(await approve.isEnabled(),true);
  const refresh=async (v,rev=revision)=>{
    variant=v; revision=rev;
    const completed=page.waitForResponse(r=>r.url().endsWith("/corporate_enterprise_recovery_status"));
    await page.evaluate(()=>document.dispatchEvent(new Event("visibilitychange")));
    await completed;
  };
  await refresh("failure");
  await panel.getByText("Stale / unverified",{exact:true}).waitFor();
  assert.equal(await approve.isEnabled(),false);
  assert.equal(await check.isChecked(),false);
  await refresh("active");
  await panel.getByText("Policy reported (reset untested)",{exact:true}).waitFor();
  await check.check();
  await refresh("active","fixture-b");
  await page.waitForFunction(()=>![...document.querySelectorAll("input[type=checkbox]")].some(x=>x.checked));
  assert.equal(await approve.isEnabled(),false);
  await refresh("stale");
  await panel.getByText("Stale / unverified",{exact:true}).waitFor();
  assert.equal(await approve.isEnabled(),false);
  await refresh("oldSdk");
  await panel.getByText("Policy reported (reset untested)",{exact:true}).waitFor();
  await check.check();
  assert.equal(await approve.isEnabled(),false);
  assert.equal(await panel.getByRole("button",{name:"Disable recovery policy"}).isEnabled(),true);
  assert.deepEqual(unexpected,[]);
  assert.deepEqual(errors,[]);
  console.log("Recovery panel Chromium: fresh/unverified evidence, failed refresh, revised approval, old SDK rejected, disable available; no mutation RPC.");
} finally { await browser.close(); await server.close(); }
