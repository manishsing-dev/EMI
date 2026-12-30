import assert from "node:assert/strict";
import {createServer} from "vite";
import {chromium} from "playwright";
const origin="http://127.0.0.1:18504",api="http://127.0.0.1:18505";
const a="10000000-0000-4000-8000-000000000001",b="10000000-0000-4000-8000-000000000002";
const bucket="corporate-private-media",logo=c=>c+"/branding/logo.png";
const image=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aXksAAAAASUVORK5CYII=","base64");
process.env.VITE_EMIGUARD_API_URL=api;
process.env.VITE_EMIGUARD_API_PUBLIC_KEY="sb_publishable_synthetic_fixture";
delete process.env.VITE_SUPABASE_URL;delete process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const server=await createServer({configFile:false,mode:"test",server:{host:"127.0.0.1",port:18504,strictPort:true}});
await server.listen();
const browser=await chromium.launch({headless:true,...(process.env.EMI_CHROMIUM_PATH?{executablePath:process.env.EMI_CHROMIUM_PATH}:{}),args:["--no-sandbox"]});
try {
 const page=await browser.newPage({viewport:{width:1200,height:900},serviceWorkers:"block"});
 let mode="ok",signMode="ok",delay=0;
 const signed=[],unexpected=[],errors=[],reads=[];
 page.on("pageerror",e=>errors.push(e.message));
 await page.route("**/*",async route=>{
  const req=route.request(),url=new URL(req.url());
  if(url.origin===origin)return route.continue();
  const headers={"access-control-allow-origin":origin,"access-control-allow-methods":"GET, POST, OPTIONS","access-control-allow-headers":"*"};
  if(url.origin!==api){unexpected.push(url.origin);return route.abort();}
  if(req.method()==="OPTIONS")return route.fulfill({status:204,headers});
  if(url.pathname==="/rest/v1/rpc/corporate_company_branding"&&req.method()==="POST"){
   const {p_company:company}=req.postDataJSON();reads.push(company);const current=mode,wait=delay;
   let data=[{logo_path:logo(company),accent_color:company===a?"#123456":"#654321",extra:"NEVER DISPLAY"}];
   if(current==="malformed")data=[{logo_path:logo(company===a?b:a),accent_color:"#123456"}];
   if(current==="empty")data=[];
   if(wait)await new Promise(r=>setTimeout(r,wait));
   try{return await route.fulfill({status:current==="denied"?403:200,headers,json:current==="denied"?{message:"Denied"}:data});}catch{return;}
  }
  const prefix="/storage/v1/object/sign/"+bucket+"/";
  if(url.pathname.startsWith(prefix)&&req.method()==="POST"){
   const path=url.pathname.slice(prefix.length);signed.push(path);const current=signMode,wait=delay;
   assert.ok([logo(a),logo(b)].includes(path));
   const signedPath=current==="wrong"?logo(path===logo(a)?b:a):path;
   if(wait)await new Promise(r=>setTimeout(r,wait));
   try{return await route.fulfill({status:current==="denied"?403:200,headers,json:current==="denied"?{message:"Denied"}:{signedURL:"/object/sign/"+bucket+"/"+signedPath+"?token=synthetic"}});}catch{return;}
  }
  if(url.pathname.startsWith(prefix)&&req.method()==="GET")return route.fulfill({status:200,headers:{"content-type":"image/png"},body:image});
  unexpected.push(req.method()+" "+url.pathname);return route.abort();
 });
 await page.goto(origin+"/tests/fixtures/company-branding/");
 const card=page.getByRole("heading",{name:"Company branding"});
 await card.waitFor();const img=page.getByRole("img",{name:"Company logo"});
 await img.waitFor();assert.match(await img.getAttribute("src"),new RegExp(a));
 assert.equal(await page.getByLabel("Brand accent color").inputValue(),"#123456");
 await page.getByLabel("Brand accent color").fill("#ffffff");
 delay=500;await page.getByRole("button",{name:"Refresh branding"}).click();
 assert.equal(await img.count(),0);assert.equal(await page.getByRole("button",{name:"Save branding"}).count(),0);
 await page.getByRole("button",{name:"Company B",exact:true}).click();delay=0;
 await img.waitFor();assert.match(await img.getAttribute("src"),new RegExp(b));
 assert.equal(await page.getByLabel("Brand accent color").inputValue(),"#654321");
 await page.waitForTimeout(650);assert.match(await img.getAttribute("src"),new RegExp(b));
 mode="malformed";const prior=signed.length;await page.getByRole("button",{name:"Refresh branding"}).click();
 await page.getByText(/Could not load company branding/).waitFor();
 assert.equal(await img.count(),0);assert.equal(signed.length,prior);
 assert.equal(await page.getByRole("button",{name:"Save branding"}).count(),0);
 mode="denied";await page.getByRole("button",{name:"Retry branding"}).click();await page.getByText(/Could not load company branding/).waitFor();
 mode="ok";signMode="wrong";await page.getByRole("button",{name:"Retry branding"}).click();
 await page.getByText(/Logo preview unavailable or expired/).waitFor();assert.equal(await img.count(),0);
 signMode="ok";await page.getByRole("button",{name:"Refresh branding"}).click();await img.waitFor();
 await page.getByRole("button",{name:"Toggle manage role"}).click();await img.waitFor();
 assert.equal(await page.getByRole("button",{name:"Save branding"}).count(),0);
 await page.setViewportSize({width:375,height:844});
 assert.equal(await page.locator(".corp-card").evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
 assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
 console.log("PASS branding scope, draft reset, foreign metadata and preview rejection, denied retry, permission switch, mobile, "+reads.length+" metadata reads; no mutations");
}finally{await browser.close();await server.close();}
