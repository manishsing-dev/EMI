import assert from "node:assert/strict";
import {createServer} from "vite";
import {chromium} from "playwright";
const origin="http://127.0.0.1:18506",api="http://127.0.0.1:18507";
const a="10000000-0000-4000-8000-000000000001",b="10000000-0000-4000-8000-000000000002";
const date="2026-12-30T00:00:00Z";
process.env.VITE_EMIGUARD_API_URL=api;process.env.VITE_EMIGUARD_API_PUBLIC_KEY="sb_publishable_synthetic_fixture";
delete process.env.VITE_SUPABASE_URL;delete process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const server=await createServer({configFile:false,mode:"test",server:{host:"127.0.0.1",port:18506,strictPort:true}});
await server.listen();
const browser=await chromium.launch({headless:true,...(process.env.EMI_CHROMIUM_PATH?{executablePath:process.env.EMI_CHROMIUM_PATH}:{}),args:["--no-sandbox"]});
try{
 const page=await browser.newPage({viewport:{width:1200,height:900},acceptDownloads:true,serviceWorkers:"block"});
 const reads=[],unexpected=[],errors=[],downloads=[];let mode="ok",delay=0,reportGate=null,releaseReport;
 page.on("pageerror",e=>errors.push(e.message));page.on("download",d=>downloads.push(d));
 await page.route("**/*",async route=>{
  const req=route.request(),url=new URL(req.url());
  if(url.origin===origin)return route.continue();
  const rpc=url.pathname.split("/").at(-1),allowed=["corporate_onboarding","corporate_workspace_notices","corporate_list_company_members","corporate_operations_report"];
  if(url.origin!==api||!allowed.includes(rpc)){unexpected.push(req.url());return route.abort();}
  const headers={"access-control-allow-origin":origin,"access-control-allow-methods":"POST, OPTIONS","access-control-allow-headers":"*"};
  if(req.method()==="OPTIONS")return route.fulfill({status:204,headers});
  const {p_company:company}=req.postDataJSON();reads.push({rpc,company});const tag=company===a?"a":"b";
  const current=mode,wait=delay;
  if(rpc==="corporate_operations_report"&&reportGate)await reportGate;
  const progress={step:"profile",completed_at:null,membership_manage:true,profile:false,organization:false,people:false,assets:false,disclosure:false};
  let data=rpc==="corporate_onboarding"?progress:rpc==="corporate_workspace_notices"?[{kind:"support_open",item_count:tag==="a"?2:3,earliest:date}]:
    rpc==="corporate_list_company_members"?[{actor_id:"20000000-0000-4000-8000-000000000001",email:tag+"@fixture.invalid",role:"company_owner",revoked:false}]:
    [{asset_tag:"=FIXTURE",device_name:tag+" device",branch_name:"HQ",assigned:false,enrollment_state:"inventory"}];
  if(current==="malformed"&&rpc==="corporate_list_company_members")data=[{...data[0],role:"platform"}];
  if(current==="empty"&&rpc==="corporate_workspace_notices")data=[];
  if(wait)await new Promise(r=>setTimeout(r,wait));
  try{await route.fulfill({status:current==="denied"?403:200,headers,json:current==="denied"?{message:"Denied"}:data});}catch{/* Obsolete read */}
 });
 await page.goto(origin+"/tests/fixtures/company-setup/");
 await page.getByText("a@fixture.invalid",{exact:true}).waitFor();
 await page.getByText("Open support cases (2)",{exact:true}).waitFor();
 const invite=page.getByLabel("Work email");
 await invite.fill("draft@fixture.invalid");
 reportGate=new Promise(resolve=>{releaseReport=resolve;});
 const reportRequest=page.waitForRequest(req=>req.url().endsWith("/rpc/corporate_operations_report")&&req.method()==="POST");
 await page.getByRole("button",{name:/Export inventory CSV/}).click();await reportRequest;
 await page.getByRole("button",{name:"Company B",exact:true}).click();
 assert.equal(await page.getByText("a@fixture.invalid",{exact:true}).count(),0);
 await page.getByText("b@fixture.invalid",{exact:true}).waitFor();
 assert.equal(await page.getByLabel("Work email").inputValue(),"");
 await page.getByText("Open support cases (3)",{exact:true}).waitFor();
 releaseReport();await page.waitForTimeout(600);assert.equal(downloads.length,0,"obsolete company report must not download");
 delay=500;await page.getByRole("button",{name:"Refresh setup"}).click();
 assert.equal(await page.getByText("b@fixture.invalid",{exact:true}).count(),0);
 await page.getByRole("button",{name:"Company A",exact:true}).click();delay=0;
 await page.getByText("a@fixture.invalid",{exact:true}).waitFor();await page.waitForTimeout(600);
 assert.equal(await page.getByText("b@fixture.invalid",{exact:true}).count(),0);
 mode="denied";await page.getByRole("button",{name:"Refresh setup"}).click();
 await page.getByText(/Company setup unavailable/).waitFor();
 await page.getByText(/Operational notices unavailable/).waitFor();
 assert.equal(await page.getByRole("button",{name:"Create invitation link"}).count(),0);
 assert.equal(await page.getByRole("button",{name:/Export inventory CSV/}).count(),0);
 mode="malformed";await page.getByRole("button",{name:"Refresh setup"}).click();
 await page.getByText(/Company member directory unavailable/).waitFor();
 assert.equal(await page.getByRole("button",{name:"Create invitation link"}).count(),0);
 mode="empty";await page.getByRole("button",{name:"Refresh setup"}).click();
 await page.getByText("No current operational notices.",{exact:true}).waitFor();
 await page.getByText("a@fixture.invalid",{exact:true}).waitFor();
 mode="ok";await page.getByRole("button",{name:"Toggle manage role"}).click();
 await page.getByText("Open support cases (2)",{exact:true}).waitFor();
 assert.equal(await page.getByText("a@fixture.invalid",{exact:true}).count(),0);
 assert.equal(await page.getByRole("button",{name:"Create invitation link"}).count(),0);
 await page.setViewportSize({width:375,height:844});
 assert.equal(await page.locator(".corp-card").evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
 assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
 console.log("PASS setup scope, directory/notice retries, draft reset, delayed CSV suppressed, role change, mobile; "+reads.length+" isolated reads and no writes");
}finally{await browser.close();await server.close();}
