import assert from "node:assert/strict";
import {createServer} from "vite";
import {chromium} from "playwright";
const origin="http://127.0.0.1:18516",api="http://127.0.0.1:18517";
process.env.VITE_EMIGUARD_API_URL=api;process.env.VITE_EMIGUARD_API_PUBLIC_KEY="sb_publishable_synthetic_fixture";
delete process.env.VITE_SUPABASE_URL;delete process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const server=await createServer({configFile:false,mode:"test",server:{host:"127.0.0.1",port:18516,strictPort:true}});await server.listen();
const browser=await chromium.launch({headless:true,...(process.env.EMI_CHROMIUM_PATH?{executablePath:process.env.EMI_CHROMIUM_PATH}:{}),args:["--no-sandbox"]});
try{
 const page=await browser.newPage({viewport:{width:1200,height:900},serviceWorkers:"block"});
 let mode="ok",delay=0,scope="initial";const reads=[],unexpected=[],errors=[];
 const id=n=>"10000000-0000-4000-8000-"+String(n).padStart(12,"0");
 const row=(n,s)=>({company_id:id(n),name:s+" company "+n,state:"active",secret:"OMIT"});
 const metrics={registered_companies:55,active_companies:52,suspended_companies:1,pending_applications:2,allocated_seats:150,enrolled_devices:30,reserved_seats:4,upcoming_expirations:2,secret:"OMIT"};
 page.on("pageerror",e=>errors.push(e.message));
 await page.route("**/*",async route=>{
  const req=route.request(),url=new URL(req.url());if(url.origin===origin)return route.continue();
  const op=url.pathname.split("/").at(-1);
  if(url.origin!==api||!["corporate_platform_overview","corporate_platform_companies"].includes(op)){unexpected.push(url.href);return route.abort();}
  const headers={"access-control-allow-origin":origin,"access-control-allow-methods":"POST, OPTIONS","access-control-allow-headers":"*","content-type":"application/json"};
  if(req.method()==="OPTIONS")return route.fulfill({status:204,headers});
  if(req.method()!=="POST"){unexpected.push(req.method());return route.abort();}
  const cursor=(req.postDataJSON()??{}).p_after??null,current=mode,s=scope,wait=delay;reads.push({op,cursor});
  let data=op.endsWith("overview")?(current==="metric"?{...metrics,allocated_seats:"150"}:metrics):
    current==="empty"?[]:current==="large"?Array.from({length:51},(_,i)=>row(i+1,s)):current==="duplicate"?[row(1,s),row(1,s)]:
    cursor?Array.from({length:5},(_,i)=>row(51+i,s)):Array.from({length:50},(_,i)=>row(i+1,s));
  if(wait)await new Promise(r=>setTimeout(r,wait));
  try{await route.fulfill({status:current==="denied"?403:200,headers,json:current==="denied"?{message:"Denied"}:data});}catch{}
 });
 await page.goto(origin+"/tests/fixtures/platform-overview/");
 const manage=n=>page.getByRole("button",{name:"Manage company "+scope+" company "+n,exact:true});
 await manage(1).waitFor();assert.equal(await page.getByText("50 companies on this page", {exact:true}).count(),1);
 await manage(1).click();await page.getByRole("dialog").waitFor();await page.getByLabel("Access change reason").fill("unsaved synthetic reason");
 await page.keyboard.press("Escape");await page.getByRole("dialog").waitFor({state:"detached"});
 await page.getByRole("button",{name:"Next page",exact:true}).click();await manage(51).waitFor();assert.equal(await manage(1).count(),0);
 await page.getByRole("button",{name:"Previous page"}).click();await manage(1).waitFor();
 delay=500;await page.getByRole("button",{name:"Refresh platform data"}).click();
 await page.getByText("Loading platform overview…").waitFor();assert.equal(await manage(1).count(),0);
 scope="new";delay=0;await page.getByRole("button",{name:"New reviewer revision"}).click();await manage(1).waitFor();
 await page.waitForTimeout(600);assert.equal(await page.getByRole("button",{name:"Manage company initial company 1",exact:true}).count(),0);
 await manage(1).click();assert.equal(await page.getByLabel("Access change reason").inputValue(),"");await page.keyboard.press("Escape");
 for(const fail of ["metric","duplicate","large","denied"]){
  mode=fail;await page.getByRole("button",{name:"Refresh platform data"}).click();await page.getByText("Could not load platform data",{exact:true}).waitFor();assert.equal(await manage(1).count(),0);
  mode="ok";await page.getByRole("button",{name:/Retry/}).click();await manage(1).waitFor();
 }
 mode="empty";await page.getByRole("button",{name:"Refresh platform data"}).click();await page.getByText("No registered companies",{exact:true}).waitFor();
 mode="ok";await page.getByRole("button",{name:"Refresh platform data"}).click();await manage(1).waitFor();
 assert.equal(await page.getByText("OMIT",{exact:true}).count(),0);
 await page.setViewportSize({width:375,height:812});await page.getByRole("button",{name:"Toggle access"}).click();assert.equal(await manage(1).count(),0);
 assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);console.log("PASS platform overview validated pagination, stale revision, error/empty, retry, no writes; reads",reads.length);
}finally{await browser.close();await server.close();}
