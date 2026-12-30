import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createServer} from "vite";
import {chromium} from "playwright";
const origin="http://127.0.0.1:18498", fake="http://127.0.0.1:18499";
process.env.VITE_EMIGUARD_API_URL=fake;
process.env.VITE_EMIGUARD_API_PUBLIC_KEY="sb_publishable_synthetic_fixture";
delete process.env.VITE_SUPABASE_URL;delete process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const server=await createServer({configFile:false,mode:"test",server:{host:"127.0.0.1",port:18498,strictPort:true}});
await server.listen();
const browser=await chromium.launch({headless:true,...(process.env.EMI_CHROMIUM_PATH?{executablePath:process.env.EMI_CHROMIUM_PATH}:{}),args:["--no-sandbox"]});
try {
  const page=await browser.newPage({viewport:{width:1200,height:900},acceptDownloads:true,serviceWorkers:"block"});
  const calls=[],unexpected=[],errors=[]; let delay=0,mode="normal";
  page.on("pageerror",e=>errors.push(e.message));
  await page.route("**/*",async route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.origin===origin)return route.continue();
    if(url.origin!==fake||url.pathname!=="/rest/v1/rpc/corporate_compliance_page"){unexpected.push(req.url());return route.abort();}
    const headers={"access-control-allow-origin":origin,"access-control-allow-methods":"POST, OPTIONS","access-control-allow-headers":"*"};
    if(req.method()==="OPTIONS")return route.fulfill({status:204,headers});
    assert.equal(req.method(),"POST");
    const args=req.postDataJSON();calls.push(args);
    const {p_company,p_after,p_exceptions}=args;
    const selectedMode=mode, selectedDelay=delay;
    if(selectedDelay)await new Promise(r=>setTimeout(r,selectedDelay));
    const row=n=>({asset_tag:p_company+"-"+String(n).padStart(3,"0"),device_name:n===1?"=FORMULA":p_company+" phone "+n,
      enrollment:"bound",policy_version:1,provider_status:"applied",observed_at:null,notice_version:1,acknowledgement:"acknowledged",
      private_field:"NEVER EXPORT"});
    let body=p_exceptions?[]:Array.from({length:p_after?3:51},(_,i)=>row(i+(p_after?51:1)));
    if(selectedMode==="malformed")body=[row(1),row(1)];
    try {await route.fulfill({status:selectedMode==="denied"?403:200,headers,json:selectedMode==="denied"?{message:"denied"}:body})} catch { /* Aborted obsolete request. */ }
  });
  await page.goto(origin+"/tests/fixtures/compliance-report/");
  const report=page.locator("#company-compliance"), open=()=>report.locator("summary").click();
  const exportButton=report.getByRole("button",{name:"Export CSV (current page)"});
  const status=report.getByRole("status");
  assert.equal(calls.length,0);
  await open(); await report.getByText("fixture-A-001",{exact:true}).waitFor();
  assert.equal(await report.getByRole("row").count(),51);
  assert.match(await status.textContent(),/50 assets on this page/);
  const downloadPromise=page.waitForEvent("download");await exportButton.click();
  const download=await downloadPromise;const csv=await readFile(await download.path(),"utf8");
  assert.equal(csv.split("\r\n").length,51);
  assert.match(csv,/"'=FORMULA"/);assert.doesNotMatch(csv,/fixture-A-051|NEVER EXPORT/);
  await report.getByRole("button",{name:"Next page"}).click();
  await report.getByText("fixture-A-051",{exact:true}).waitFor();
  assert.match(await status.textContent(),/Page 2/);
  assert.equal(calls.at(-1).p_after,"fixture-A-050");
  await report.getByRole("button",{name:"Previous page"}).click();
  await report.getByText("fixture-A-001",{exact:true}).waitFor();
  delay=500;await report.getByRole("checkbox",{name:"Only exceptions"}).check();
  assert.equal(await exportButton.count(),0);assert.equal(await report.getByText("fixture-A-001",{exact:true}).count(),0);
  await report.getByText("No matching assets",{exact:true}).waitFor();
  delay=0;await report.getByRole("checkbox",{name:"Only exceptions"}).uncheck();
  await report.getByText("fixture-A-001",{exact:true}).waitFor();
  delay=600;await report.getByRole("button",{name:"Refresh report"}).click();
  assert.equal(await exportButton.count(),0);
  await page.getByRole("button",{name:"Company B",exact:true}).click();
  delay=0;await open();await report.getByText("fixture-B-001",{exact:true}).waitFor();
  await page.waitForTimeout(700);
  assert.equal(await report.getByText("fixture-A-001",{exact:true}).count(),0);
  mode="denied";await page.getByRole("button",{name:"New revision"}).click();
  await report.getByText("Report unavailable.",{exact:false}).waitFor();
  assert.equal(await exportButton.count(),0);
  mode="malformed";await report.getByRole("button",{name:"Refresh report"}).click();
  await report.getByText("Report unavailable.",{exact:false}).waitFor();
  assert.equal(await exportButton.count(),0);
  mode="normal";await report.getByRole("button",{name:"Refresh report"}).click();
  await report.getByText("fixture-B-001",{exact:true}).waitFor();
  await open();assert.equal(await exportButton.count(),0);
  await page.setViewportSize({width:375,height:850});await open();
  await report.getByText("fixture-B-001",{exact:true}).waitFor();
  assert.equal(await report.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
  assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
  console.log("Compliance report: exact page export, safe CSV, pagination, filters, stale/scope rejection, denied/malformed recovery and mobile.");
}finally{await browser.close();await server.close();}
