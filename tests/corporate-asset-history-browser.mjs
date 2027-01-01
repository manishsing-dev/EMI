import assert from "node:assert/strict";
import {createServer} from "vite";
import {chromium} from "playwright";
const origin="http://127.0.0.1:18508",api="http://127.0.0.1:18509";
process.env.VITE_EMIGUARD_API_URL=api;process.env.VITE_EMIGUARD_API_PUBLIC_KEY="sb_publishable_synthetic_fixture";
delete process.env.VITE_SUPABASE_URL;delete process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const server=await createServer({configFile:false,mode:"test",server:{host:"127.0.0.1",port:18508,strictPort:true}});await server.listen();
const browser=await chromium.launch({headless:true,...(process.env.EMI_CHROMIUM_PATH?{executablePath:process.env.EMI_CHROMIUM_PATH}:{}),args:["--no-sandbox"]});
try{
 const page=await browser.newPage({viewport:{width:1200,height:900},serviceWorkers:"block"});
 const reads=[],errors=[],unexpected=[];let mode="ok",delay=0;
 page.on("pageerror",e=>errors.push(e.message));
 await page.route("**/*",async route=>{
  const req=route.request(),url=new URL(req.url());if(url.origin===origin)return route.continue();
  if(url.origin!==api||!url.pathname.endsWith("/rpc/corporate_saas_asset_history")){unexpected.push(url.href);return route.abort();}
  const headers={"access-control-allow-origin":origin,"access-control-allow-methods":"POST, OPTIONS","access-control-allow-headers":"*","content-type":"application/json"};
  if(req.method()==="OPTIONS")return route.fulfill({status:204,headers});
  if(req.method()!=="POST"){unexpected.push(req.method());return route.abort();}
  const payload=req.postDataJSON();reads.push(payload);
  const current=mode,wait=delay,code="SYNTHETIC-"+payload.p_company.at(-1)+"-"+payload.p_asset.at(-1);
  const valid={employee_code:code,assigned_at:"2026-12-30T08:00:00Z",returned_at:null,hidden:"PRIVATE-FIXTURE"};
  const data=current==="empty"?[]:current==="malformed"?[{...valid,assigned_at:"bad"}]:current==="large"?new Array(51).fill(valid):[valid];
  if(wait)await new Promise(resolve=>setTimeout(resolve,wait));
  try{await route.fulfill({status:current==="denied"?403:200,headers,json:current==="denied"?{message:"Denied"}:data});}catch{}
 });
 await page.goto(origin+"/tests/fixtures/asset-history/");
 await page.getByText("Recent assignments",{exact:true}).waitFor();assert.equal(reads.length,0);
 await page.getByText("Recent assignments",{exact:true}).click();
 await page.getByText("SYNTHETIC-1-1",{exact:true}).waitFor();
 assert.equal(await page.getByText("PRIVATE-FIXTURE",{exact:false}).count(),0);
 delay=500;await page.getByRole("button",{name:"Refresh revision"}).click();
 assert.equal(await page.getByText("SYNTHETIC-1-1",{exact:true}).count(),0);
 await page.getByRole("button",{name:"Company B"}).click();delay=0;
 await page.getByText("SYNTHETIC-2-1",{exact:true}).waitFor();
 await page.waitForTimeout(600);assert.equal(await page.getByText("SYNTHETIC-1-1",{exact:true}).count(),0);
 await page.getByRole("button",{name:"Asset 2"}).click();await page.getByText("SYNTHETIC-2-2",{exact:true}).waitFor();
 for(const failure of ["denied","malformed","large"]){
  mode=failure;await page.getByRole("button",{name:"Refresh revision"}).click();
  await page.getByText(/Assignment history unavailable/).waitFor();assert.equal(await page.getByText("SYNTHETIC-2-2",{exact:true}).count(),0);
  mode="ok";await page.getByRole("button",{name:"Retry history"}).click();await page.getByText("SYNTHETIC-2-2",{exact:true}).waitFor();
 }
 mode="empty";await page.getByRole("button",{name:"Refresh revision"}).click();await page.getByText("No assignments.",{exact:true}).waitFor();
 mode="ok";await page.getByText("Recent assignments",{exact:true}).click();
 // Native details hides content before the asynchronous toggle event unmounts React's report.
 const emptyHistory=page.getByText("No assignments.",{exact:true});
 assert.equal(await emptyHistory.isVisible(),false);
 await emptyHistory.waitFor({state:"detached"});
 const count=reads.length;await page.waitForTimeout(150);assert.equal(reads.length,count);
 await page.setViewportSize({width:375,height:812});await page.getByText("Recent assignments",{exact:true}).click();await page.getByText("SYNTHETIC-2-2",{exact:true}).waitFor();
 await page.getByRole("button",{name:"Toggle authorization"}).click();assert.equal(await page.getByText("SYNTHETIC-2-2",{exact:true}).count(),0);
 assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
 console.log("PASS scoped read-only assignment history, delayed company/asset switch, denied/malformed/oversized response, retry, empty, closed and unauthorized states on desktop/mobile. Reads:",reads.length);
}finally{await browser.close();await server.close()}
