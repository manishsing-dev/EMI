/** Real DeviceFinancing route component, synthetic workspace and narrowly scoped mocked reads.
 * No mutation or external request permitted. */
import assert from "node:assert/strict";
import {createServer} from "vite";
import {chromium} from "playwright";
const fakeOrigin="http://127.0.0.1:18491", origin="http://127.0.0.1:18492";
process.env.VITE_EMIGUARD_API_URL=fakeOrigin;process.env.VITE_EMIGUARD_API_PUBLIC_KEY="sb_publishable_synthetic_fixture";
delete process.env.VITE_SUPABASE_URL;delete process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const server=await createServer({configFile:false,mode:"test",server:{host:"127.0.0.1",port:18492,strictPort:true}});
await server.listen();
const browser=await chromium.launch({headless:true,...(process.env.EMI_CHROMIUM_PATH?{executablePath:process.env.EMI_CHROMIUM_PATH}:{}),args:["--no-sandbox"]});
try{
  const page=await browser.newPage({viewport:{width:1200,height:900}});
  const calls=[],unexpected=[],errors=[];
  let kind="fresh",delayA=false;
  page.on("pageerror",e=>errors.push(e.message));
  await page.route("**/*",async route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.origin===origin)return route.continue();
    if(url.origin!==fakeOrigin){unexpected.push(req.url());return route.abort();}
    const headers={"access-control-allow-origin":origin,"access-control-allow-methods":"GET, POST, OPTIONS","access-control-allow-headers":"*"};
    if(req.method()==="OPTIONS")return route.fulfill({status:204,headers});
    const respond=(data,status=200)=>route.fulfill({status,headers,json:data});
    if(url.pathname==="/rest/v1/shops"){
      const shop=url.searchParams.get("id")?.replace(/^eq\./,"");
      assert.equal(req.method(),"GET");
      return respond({management_mode:shop==="fixture-retail"?"retail":"corporate_mdm"});
    }
    if(url.pathname==="/rest/v1/device_capabilities"){
      const shop=url.searchParams.get("shop")?.replace(/^eq\./,""),loan=url.searchParams.get("loan")?.replace(/^eq\./,"");
      assert.equal(req.method(),"GET");
      assert.ok(shop==="fixture-company-A"||shop==="fixture-company-B");
      assert.equal(loan,"fixture-loan-1");
      const projection=url.searchParams.get("select");
      assert.ok(projection.includes("verified_at")&&projection.includes("device_owner_active"));
      assert.doesNotMatch(projection,/\*|capability_matrix|location_lat|coordinates|employee/);
      calls.push([shop,"cap"]);
      if(delayA&&shop.endsWith("A"))await new Promise(r=>setTimeout(r,700));
      if(kind==="failure")return respond({message:"Fixture unavailable"},503);
      return respond({shop:kind==="mismatch"?"fixture-company-A":shop,loan,verified_at:new Date(Date.now()-1000).toISOString(),device_owner_active:shop.endsWith("A")});
    }
    if(url.pathname==="/rest/v1/rpc/corporate_enterprise_recovery_status"){
      assert.equal(req.method(),"POST"); const {p_shop,p_loan}=req.postDataJSON();
      assert.ok(p_shop==="fixture-company-A"||p_shop==="fixture-company-B");assert.equal(p_loan,"fixture-loan-1");
      calls.push([p_shop,"reset"]);
      if(delayA&&p_shop.endsWith("A"))await new Promise(r=>setTimeout(r,700));
      if(kind==="failure")return respond({message:"Fixture unavailable"},503);
      return respond({fresh:kind!=="stale",evidence_at:new Date(Date.now()-1000).toISOString(),assignment_eligible:true,frp_reported:p_shop.endsWith("A"),capability_inspector:{sdk_int:34,gms_available:true,efrp_prerequisites_present:true},probe_status:{frp_policy_active:"ACTIVE"},account_id_tails:["DO_NOT_DISPLAY"],...(kind==="missing-record"?{}:{latest_reset_test:kind==="no-record"?null:{
        matches_revision:p_shop.endsWith("A"),outcome:kind==="failed-record"?"failed":"passed",reset_method:"recovery_menu",untrusted_reset:true,tested_at:new Date(Date.now()-3000).toISOString(),
        notes:"PRIVATE_TEST_NOTE",id:"PRIVATE_TEST_ID",policy_revision:"PRIVATE_REVISION",device_model:"PRIVATE_MODEL",android_version:"PRIVATE_ANDROID"
      }})});
    }
    unexpected.push(req.url());return route.abort();
  });
  await page.goto(origin+"/tests/fixtures/permission-center/?fleet");
  const wrap=page.getByRole("region",{name:"Company device permission review"});
  const center=page.getByRole("region",{name:"Permissions & policy evidence"});
  await wrap.getByRole("button",{name:"Review permissions",exact:true}).waitFor();
  assert.equal(calls.length,0,"read only after explicit opening");
  await wrap.getByRole("button",{name:"Review permissions",exact:true}).click();
  await center.getByText("Reported active",{exact:true}).waitFor();
  await wrap.getByText("Policy reported active",{exact:true}).waitFor();
  await wrap.getByText("Recorded physical reset pass (matching revision)",{exact:true}).waitFor();
  for(const privateValue of ["PRIVATE_TEST_NOTE","PRIVATE_TEST_ID","PRIVATE_REVISION","PRIVATE_MODEL","PRIVATE_ANDROID"]){
    assert.equal(await wrap.getByText(privateValue).count(),0);
  }
  kind="stale";
  await wrap.getByRole("button",{name:"Refresh permission report"}).click();
  await wrap.getByText("Recorded pass — current readiness unverified",{exact:true}).waitFor();
  kind="failed-record";
  await wrap.getByRole("button",{name:"Refresh permission report"}).click();
  await wrap.getByText("Recorded reset test failed",{exact:true}).waitFor();
  kind="no-record";
  await wrap.getByRole("button",{name:"Refresh permission report"}).click();
  await wrap.getByText("No reset test recorded",{exact:true}).waitFor();
  kind="missing-record";
  await wrap.getByRole("button",{name:"Refresh permission report"}).click();
  await wrap.getByText("Reset test record unavailable",{exact:true}).waitFor();
  kind="fresh";
  assert.equal(await wrap.getByText("DO_NOT_DISPLAY").count(),0);
  assert.equal(await wrap.getByRole("button",{name:/prepare|approve|disable|wipe|ring/i}).count(),0);
  // Start a slow A refresh, then switch to B. A results must not appear after the switch.
  delayA=true;
  const requested=page.waitForRequest(r=>r.url().includes("device_capabilities")&&r.url().includes("fixture-company-A"));
  await wrap.getByRole("button",{name:"Refresh permission report"}).click();
  await requested;
  await page.getByRole("button",{name:"Company B",exact:true}).click();
  await wrap.getByRole("button",{name:"Review permissions",exact:true}).click();
  await center.getByText("Reported inactive",{exact:true}).waitFor();
  await wrap.getByText("Not reported active",{exact:true}).waitFor();
  await wrap.getByText("Prior revision passed — retest current policy",{exact:true}).waitFor();
  assert.equal(await wrap.getByText("Recorded physical reset pass (matching revision)",{exact:true}).count(),0);
  await page.waitForTimeout(800);
  assert.equal(await center.getByText("Reported active",{exact:true}).count(),0);
  kind="mismatch";
  await wrap.getByRole("button",{name:"Refresh permission report"}).click();
  await center.getByText("Refresh failed.",{exact:false}).waitFor();
  assert.equal(await center.getByText("Reported inactive",{exact:true}).count(),0);
  kind="fresh";
  await wrap.getByRole("button",{name:"Refresh permission report"}).click();
  await center.getByText("Reported inactive",{exact:true}).waitFor();
  assert.equal(await center.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
  kind="failure";
  await wrap.getByRole("button",{name:"Refresh permission report"}).click();
  await center.getByText("Refresh failed.",{exact:false}).waitFor();
  await wrap.getByText("Recovery evidence is unavailable.",{exact:false}).waitFor();
  await wrap.getByText("Reset test record unavailable",{exact:true}).waitFor();
  assert.equal(await center.getByText("Reported inactive",{exact:true}).count(),0);
  const before=calls.length;
  await page.getByRole("button",{name:"Retail",exact:true}).click();
  await wrap.waitFor({state:"detached"});
  await page.waitForTimeout(300);
  assert.equal(calls.length,before);
  await page.getByRole("button",{name:"Company A",exact:true}).click();
  await wrap.waitFor();
  await page.getByRole("button",{name:"Cashier",exact:true}).click();
  await wrap.waitFor({state:"detached"});
  assert.equal(calls.length,before);
  // Fresh mobile route, with its existing device detail bottom sheet.
  delayA=false; kind="fresh";
  await page.setViewportSize({width:375,height:900});
  await page.goto(origin+"/tests/fixtures/permission-center/?fleet");
  await wrap.getByRole("button",{name:"Review permissions",exact:true}).click();
  await center.getByText("Reported active",{exact:true}).waitFor();
  assert.equal(await center.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
  await wrap.getByText("Recorded physical reset pass (matching revision)",{exact:true}).waitFor();
  assert.equal(await wrap.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
  await wrap.getByRole("button",{name:"Close review",exact:true}).click();
  await center.waitFor({state:"detached"});
  assert.deepEqual(unexpected,[]);
  assert.deepEqual(errors,[]);
  console.log("Actual DeviceFinancing route: desktop/mobile opt-in read-only review, changed company and role, limited field projection, recorded reset evidence, denied/stale results; no mutation RPC.");
} finally{await browser.close();await server.close();}
