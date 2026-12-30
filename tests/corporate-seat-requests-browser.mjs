import assert from "node:assert/strict";
import {createServer} from "vite";
import {chromium} from "playwright";
const origin="http://127.0.0.1:18514",api="http://127.0.0.1:18515";
process.env.VITE_EMIGUARD_API_URL=api;process.env.VITE_EMIGUARD_API_PUBLIC_KEY="sb_publishable_synthetic_fixture";
delete process.env.VITE_SUPABASE_URL;delete process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const server=await createServer({configFile:false,mode:"test",server:{host:"127.0.0.1",port:18514,strictPort:true}});await server.listen();
const browser=await chromium.launch({headless:true,...(process.env.EMI_CHROMIUM_PATH?{executablePath:process.env.EMI_CHROMIUM_PATH}:{}),args:["--no-sandbox"]});
try {
 const page=await browser.newPage({viewport:{width:1200,height:900},serviceWorkers:"block"});
 let mode="ok",delay=0;const reads=[],unexpected=[],errors=[];
 page.on("pageerror",e=>errors.push(e.message));
 await page.route("**/*",async route=>{
  const req=route.request(),url=new URL(req.url());if(url.origin===origin)return route.continue();
  if(url.origin!==api||!url.pathname.endsWith("/rpc/corporate_seat_requests")){unexpected.push(url.href);return route.abort();}
  const headers={"access-control-allow-origin":origin,"access-control-allow-methods":"POST, OPTIONS","access-control-allow-headers":"*","content-type":"application/json"};
  if(req.method()==="OPTIONS")return route.fulfill({status:204,headers});
  if(req.method()!=="POST"){unexpected.push(req.method());return route.abort();}
  const {p_company}=req.postDataJSON();reads.push(p_company);
  const company=p_company??"10000000-0000-4000-8000-000000000001",which=company.at(-1),current=mode,wait=delay;
  const row={id:"20000000-0000-4000-8000-000000000001",company_id:company,company_name:"Synthetic company "+which,seats:20,reason:"Synthetic request "+which,state:p_company?"approved":"pending",response:p_company?"Synthetic review":null,private:"OMIT"};
  const data=current==="empty"?[]:current==="foreign"?[{...row,company_id:"30000000-0000-4000-8000-000000000001"}]:current==="large"?new Array(51).fill(row):[row];
  if(wait)await new Promise(resolve=>setTimeout(resolve,wait));
  try{await route.fulfill({status:current==="denied"?403:200,headers,json:current==="denied"?{message:"Denied"}:data});}catch{}
 });
 await page.goto(origin+"/tests/fixtures/seat-requests/");
 const summary=page.getByText("Request additional seats",{exact:true});
 await summary.waitFor();assert.equal(reads.length,0);await summary.click();
 await page.getByText("Synthetic request 1",{exact:true}).waitFor();
 await page.getByLabel("Request reason").fill("Synthetic unsaved draft");
 delay=500;await summary.click();await summary.click();
 await page.getByRole("button",{name:"Company B"}).click();delay=0;await summary.click();
 await page.getByText("Synthetic request 2",{exact:true}).waitFor();
 await page.waitForTimeout(600);assert.equal(await page.getByText("Synthetic request 1",{exact:true}).count(),0);assert.equal(await page.getByLabel("Request reason").inputValue(),"");
 for(const fail of ["foreign","large","denied"]){
  mode=fail;await summary.click();await summary.click();await page.getByText(/Seat requests unavailable/).waitFor();
  assert.equal(await page.getByRole("button",{name:"Submit request"}).count(),0);
  mode="ok";await page.getByRole("button",{name:"Retry seat requests"}).click();await page.getByText("Synthetic request 2",{exact:true}).waitFor();
 }
 mode="empty";await summary.click();await summary.click();await page.getByText("No seat requests",{exact:true}).waitFor();await page.getByRole("button",{name:"Submit request"}).waitFor();
 mode="ok";await page.getByRole("button",{name:"Platform review"}).click();await page.getByText("Pending seat requests",{exact:true}).waitFor();await page.getByText("Synthetic request 1",{exact:true}).waitFor();await page.getByRole("button",{name:"Save decision"}).waitFor();
 assert.equal(await page.getByText("OMIT",{exact:true}).count(),0);
 await page.setViewportSize({width:375,height:812});await page.getByRole("button",{name:"Toggle access"}).click();assert.equal(await page.getByRole("button",{name:"Save decision"}).count(),0);
 assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);console.log("PASS scoped seat request projection, draft isolation, retry and reviewer removal; read calls",reads.length);
} finally {await browser.close();await server.close();}
