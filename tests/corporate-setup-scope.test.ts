import {test} from "node:test";
import assert from "node:assert/strict";
import {parseSetupProgress,parseCompanyNotices,parseCompanyMembers,parseInventoryExport} from "../admin-web/src/modules/corporate/lib/company-setup.ts";
const date="2026-12-30T00:00:00Z", actor="10000000-0000-4000-8000-000000000001";
const progress={step:"profile",completed_at:null,membership_manage:true,profile:false,organization:false,people:false,assets:false,disclosure:false};
test("setup progress and notice parsing distinguishes honest empty values from malformed responses",()=>{
 assert.deepEqual(parseSetupProgress({...progress,ignored:"private"}),progress);
 assert.throws(()=>parseSetupProgress({...progress,membership_manage:"true"}));
 assert.throws(()=>parseSetupProgress({...progress,step:"other"}));
 assert.throws(()=>parseSetupProgress({...progress,completed_at:"bad"}));
 assert.deepEqual(parseCompanyNotices([]),[]);
 assert.deepEqual(parseCompanyNotices([{kind:"support_open",item_count:"2",earliest:date}]),[{kind:"support_open",item_count:2,earliest:date}]);
 assert.throws(()=>parseCompanyNotices([{kind:"unknown",item_count:2,earliest:date}]));
 assert.throws(()=>parseCompanyNotices([{kind:"support_open",item_count:0,earliest:date}]));
 assert.throws(()=>parseCompanyNotices(Array.from({length:2},()=>({kind:"support_open",item_count:2,earliest:date}))));
});
test("member directory preserves existing roles, bounded results and excludes extra fields",()=>{
 const member={actor_id:actor,email:"fixture@aksh.invalid",role:"company_owner",revoked:false};
 assert.deepEqual(parseCompanyMembers([{...member,private_data:"ignore"}]),[member]);
 assert.match(parseCompanyMembers([{...member,email:null}])[0].email,/No email/);
 assert.throws(()=>parseCompanyMembers([member,member]));
 assert.throws(()=>parseCompanyMembers([{...member,role:"platform_owner"}]));
 assert.throws(()=>parseCompanyMembers([{...member,revoked:"false"}]));
 assert.throws(()=>parseCompanyMembers(new Array(101).fill(member)));
});

test("inventory export validates every projected row and rejects ambiguous or oversized datasets",()=>{
 const r={asset_tag:"=fixture",device_name:"Demo",branch_name:null,assigned:false,enrollment_state:"inventory",private:"omit"};
 assert.deepEqual(parseInventoryExport([r]),[["=fixture","Demo",null,false,"inventory"]]);
 assert.throws(()=>parseInventoryExport([r,r]));
 assert.throws(()=>parseInventoryExport([{...r,enrollment_state:"unknown"}]));
 assert.throws(()=>parseInventoryExport(new Array(1001).fill(r)));
});
