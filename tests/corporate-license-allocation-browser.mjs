import assert from "node:assert/strict";
import {createServer} from "vite";
import {chromium} from "playwright";
const origin="http://127.0.0.1:18512",api="http://127.0.0.1:18513";
process.env.VITE_EMIGUARD_API_URL=api;process.env.VITE_EMIGUARD_API_PUBLIC_KEY="sb_publishable_synthetic_fixture";
delete process.env.VITE_SUPABASE_URL;delete process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const server=await createServer({configFile:false,mode:"test",server:{host:"127.0.0.1",port:18512,strictPort:true}});await server.listen();
const browser=await chromium.launch({headless:true,...(process.env.EMI_CHROMIUM_PATH?{executablePath:process.env.EMI_CHROMIUM_PATH}:{}),args:["--no-sandbox"]});
try{
 const page=await browser.newPage({viewport:{width:1200,height:900},serviceWorkers:"block"});
 let mode="ok",delay=0;const reads=[],errors=[],unexpected=[];
 page.on("pageerror",e=>errors.push(e.message));
 await page.route("**/*",async route=>{
  const req=route.request(),url=new URL(req.url());if(url.origin===origin)return route.continue();
  if(url.origin!==api||!url.pathname.endsWith("/rpc/corporate_allocation_page")){unexpected.push(url.href);return route.abort();}
  const headers={"access-control-allow-origin":origin,"access-control-allow-methods":"POST, OPTIONS","access-control-allow-headers":"*","content-type":"application/json"};
  if(req.method()==="OPTIONS")return route.fulfill({status:204,headers});
  if(req.method()!=="POST"){unexpected.push(req.method());return route.abort();}
  const payload=req.postDataJSON();reads.push(payload);const current=mode,wait=delay,which=payload.p_company.at(-1),count=which==="1"?21:1;
  const start=payload.p_after?22:1;
  const rows=Array.from({length:payload.p_after?2:count},(_,i)=>({id:"20000000-0000-4000-8000-"+String(i+start).padStart(12,"0"),term:"annual",seats:which==="1"?111:222,revision:1,expires_at:"2027-12-30T00:00:00Z",reason:"Synthetic company "+which+" allocation",private:"OMIT"}));
  const data=current==="empty"?[]:current==="malformed"?[{...rows[0],seats:100001}]:current==="large"?new Array(22).fill(rows[0]):rows;
  if(wait)await new Promise(resolve=>setTimeout(resolve,wait));
  try{await route.fulfill({status:current==="denied"?403:200,headers,json:current==="denied"?{message:"Denied"}:data});}catch{}
 });
 await page.goto(origin+"/tests/fixtures/license-allocation/");
 await page.getByText("Renew or adjust licenses",{exact:true}).waitFor();assert.equal(reads.length,0);
 await page.getByText("Renew or adjust licenses",{exact:true}).click();await page.getByText("111 seats · annual",{exact:true}).first().waitFor();assert.equal(await page.getByRole("button",{name:"Apply change"}).count(),20);
 assert.equal(await page.getByText("OMIT",{exact:true}).count(),0);
 await page.getByLabel("Change justification").first().fill("Synthetic unsaved draft");
 delay=500;await page.getByRole("button",{name:"Next allocations"}).click();assert.equal(await page.getByRole("button",{name:"Apply change"}).count(),0);
 await page.getByRole("button",{name:"Company B"}).click();delay=0;await page.getByText("Renew or adjust licenses",{exact:true}).click();await page.getByText("222 seats · annual",{exact:true}).waitFor();
 await page.waitForTimeout(600);assert.equal(await page.getByText("111 seats · annual",{exact:true}).count(),0);assert.equal(await page.getByLabel("Change justification").inputValue(),"");assert.equal(reads.at(-1).p_after,null);
 for(const fail of ["denied","malformed","large"]){
  mode=fail;await page.getByText("Renew or adjust licenses",{exact:true}).click();await page.getByText("Renew or adjust licenses",{exact:true}).click();await page.getByText(/Allocations unavailable/).waitFor();assert.equal(await page.getByRole("button",{name:"Apply change"}).count(),0);
  mode="ok";await page.getByRole("button",{name:"Retry allocations"}).click();await page.getByText("222 seats · annual",{exact:true}).waitFor();
 }
 mode="empty";await page.getByText("Renew or adjust licenses",{exact:true}).click();await page.getByText("Renew or adjust licenses",{exact:true}).click();await page.getByText("No allocations on this page.",{exact:true}).waitFor();
 await page.setViewportSize({width:375,height:812});await page.getByRole("button",{name:"Toggle reviewer access"}).click();assert.equal(await page.getByRole("button",{name:"Apply change"}).count(),0);
 assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);console.log("PASS bounded license page scoped to company/cursor, stale draft suppression, failed/invalid/empty recovery and reviewer removal; read calls",reads.length);
}finally{await browser.close();await server.close();}
