import {test} from "node:test";
import assert from "node:assert/strict";
import {parseCompanyBranding,isCompanyLogoPath,isScopedBrandingPreview,BRANDING_BUCKET} from "../admin-web/src/modules/corporate/lib/company-branding.ts";
const a="10000000-0000-4000-8000-000000000001",b="10000000-0000-4000-8000-000000000002";
const path=a+"/branding/logo.png",foreign=b+"/branding/logo.png",origin="https://api.fixture.invalid";
test("company branding validates exact private path, hex accent, missing vs malformed and projection",()=>{
 assert.deepEqual(parseCompanyBranding(a,[]),{logo_path:null,accent_color:null});
 assert.deepEqual(parseCompanyBranding(a,[{logo_path:path,accent_color:"#123aBc",private_note:"never display"}]),{logo_path:path,accent_color:"#123aBc"});
 assert.throws(()=>parseCompanyBranding(a,null));
 assert.throws(()=>parseCompanyBranding(a,[{},{}]));
 assert.throws(()=>parseCompanyBranding(a,[{logo_path:foreign,accent_color:null}]));
 assert.throws(()=>parseCompanyBranding(a,[{logo_path:path,accent_color:"url(https://x.invalid/)"}]));
 assert.equal(isCompanyLogoPath(a,a+"/branding/../branding/logo.png"),false);
 assert.equal(isCompanyLogoPath(a,a+"/branding/logo.svg"),false);
});
test("logo preview is restricted to exact configured-origin private image path",()=>{
 const signed=origin+"/storage/v1/object/sign/"+BRANDING_BUCKET+"/"+path+"?token=synthetic";
 assert.equal(isScopedBrandingPreview(origin,a,path,signed),true);
 assert.equal(isScopedBrandingPreview(origin,a,path,signed.replace(origin,"https://other.invalid")),false);
 assert.equal(isScopedBrandingPreview(origin,a,path,signed.replace(path,foreign)),false);
 assert.equal(isScopedBrandingPreview(origin,a,path,signed.split("?")[0]),false);
 assert.equal(isScopedBrandingPreview(origin,a,path,signed+"&token=duplicate"),false);
});
