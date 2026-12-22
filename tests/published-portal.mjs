import {chromium} from "playwright";
import {readFileSync,mkdirSync} from "node:fs";
import assert from "node:assert/strict";
const url="https://manishsing-dev.github.io/EMI/";
const expected=readFileSync("dist/index.html","utf8").match(/src="([^"]+.js)"/)[1];
const browser=await chromium.launch({channel:"msedge"});
try{
 mkdirSync("docs/staging",{recursive:true});
 for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:900}});
  const response=await page.goto(url+"?build="+encodeURIComponent(expected));
  assert.equal(response.status(),200);
  assert.ok((await response.text()).includes(expected));
  await page.getByRole("heading",{name:"Staff sign in"}).waitFor({timeout:12000});
  await page.getByLabel("Work email").waitFor();
  await page.getByRole("button",{name:"Sign in",exact:true}).waitFor();
  await page.screenshot({path:"docs/staging/portal-"+width+".png",fullPage:true});
  console.log("Published sign-in verified",width,expected);
  await page.close();
 }
}finally{await browser.close()}
