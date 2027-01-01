import assert from "node:assert/strict";
import {createServer} from "vite";
import {chromium} from "playwright";
const origin="http://127.0.0.1:18510",api="http://127.0.0.1:18511";
process.env.VITE_EMIGUARD_API_URL=api;process.env.VITE_EMIGUARD_API_PUBLIC_KEY="sb_publishable_synthetic_fixture";
delete process.env.VITE_SUPABASE_URL;delete process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const server=await createServer({configFile:false,mode:"test",server:{host:"127.0.0.1",port:18510,strictPort:true}});await server.listen();
const browser=await chromium.launch({headless:true,...(process.env.EMI_CHROMIUM_PATH?{executablePath:process.env.EMI_CHROMIUM_PATH}:{}),args:["--no-sandbox"]});
try{
 const page=await browser.newPage({viewport:{width:1200,height:900},serviceWorkers:"block",acceptDownloads:true});
 let mode="ok",delay=0;const reads=[],unexpected=[],errors=[];
 page.on("pageerror",e=>errors.push(e.message));
 await page.route("**/*",async route=>{
  const req=route.request(),url=new URL(req.url());if(url.origin===origin)return route.continue();
  if(url.origin!==api||!url.pathname.endsWith("/rpc/corporate_report_archive")){unexpected.push(url.href);return route.abort();}
  const headers={"access-control-allow-origin":origin,"access-control-allow-methods":"POST, OPTIONS","access-control-allow-headers":"*","content-type":"application/json"};
  if(req.method()==="OPTIONS")return route.fulfill({status:204,headers});
  if(req.method()!=="POST"){unexpected.push(req.method());return route.abort();}
  const payload=req.postDataJSON();reads.push(payload);const current=mode,wait=delay;
  const count=payload.p_company.endsWith("1")?31:1,base=payload.p_before?Date.parse(payload.p_before)-86400000:Date.parse("2026-12-30T00:00:00Z");
  const metrics={assets:payload.p_company.endsWith("1")?111:222,assigned:20,bound:10,reserved:0,seats:300,expired_credentials:1,private:"NO-PROJECTION"};
  const reports=Array.from({length:payload.p_before?2:count},(_,i)=>({generated_at:new Date(base-i*86400000).toISOString(),metrics}));
  const data={schedule:{cadence:"daily",next_run:"2026-12-31T00:00:00Z"},reports:current==="empty"?[]:current==="malformed"?[{...reports[0],metrics:{...metrics,assets:-1}}]:current==="large"?new Array(32).fill(reports[0]):reports};
  if(wait)await new Promise(resolve=>setTimeout(resolve,wait));
  try{await route.fulfill({status:current==="denied"?403:200,headers,json:current==="denied"?{message:"Denied"}:data});}catch{}
 });
 await page.goto(origin+"/tests/fixtures/fleet-archive/");await page.getByText("Scheduled fleet reports",{exact:true}).waitFor();assert.equal(reads.length,0);
 await page.getByText("Scheduled fleet reports",{exact:true}).click();await page.getByText("30 snapshots",{exact:true}).waitFor();assert.equal(await page.getByRole("button",{name:"Save schedule"}).count(),1);
 assert.equal(await page.getByText("NO-PROJECTION",{exact:false}).count(),0);
 delay=600;await page.getByRole("button",{name:"Older reports"}).click();assert.equal(await page.getByRole("button",{name:"Export CSV"}).count(),0);
 await page.getByRole("button",{name:"Company B"}).click();delay=0;assert.equal(await page.getByText("111",{exact:true}).count(),0);
 await page.getByText("Scheduled fleet reports",{exact:true}).click();await page.getByText("222",{exact:true}).waitFor();
 await page.waitForTimeout(700);assert.equal(await page.getByText("111",{exact:true}).count(),0);assert.equal(reads.at(-1).p_before,null);
 const download=page.waitForEvent("download");await page.getByRole("button",{name:"Export CSV"}).click();const file=await download;assert.equal(file.suggestedFilename(),"safety-guard-fleet-history.csv");
 for(const failure of ["denied","malformed","large"]){
  mode=failure;await page.getByText("Scheduled fleet reports",{exact:true}).click();await page.getByText("Scheduled fleet reports",{exact:true}).click();await page.getByText(/Fleet reports unavailable/).waitFor();assert.equal(await page.getByRole("button",{name:"Export CSV"}).count(),0);assert.equal(await page.getByRole("button",{name:"Save schedule"}).count(),0);
  mode="ok";await page.getByRole("button",{name:"Retry reports"}).click();await page.getByText("222",{exact:true}).waitFor();
 }
 mode="empty";await page.getByText("Scheduled fleet reports",{exact:true}).click();await page.getByText("Scheduled fleet reports",{exact:true}).click();await page.getByText("No saved reports on this page",{exact:true}).waitFor();
 await page.getByRole("button",{name:"Toggle management"}).click();mode="ok";await page.setViewportSize({width:375,height:812});await page.getByText("Scheduled fleet reports",{exact:true}).click();await page.getByText("222",{exact:true}).waitFor();assert.equal(await page.getByRole("button",{name:"Save schedule"}).count(),0);
 assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
 console.log("PASS fleet archive scoped reads, pagination, safe stale-state suppression, CSV, failed/invalid/empty states, retry and desktop/mobile permissions. Read calls:",reads.length);
}finally{await browser.close();await server.close();}
