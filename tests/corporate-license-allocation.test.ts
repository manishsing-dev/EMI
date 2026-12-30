import {test} from "node:test";
import assert from "node:assert/strict";
import {parseAllocationPage,parseAllocationChange} from "../admin-web/src/modules/corporate/lib/license-allocation.ts";
const id="10000000-0000-4000-8000-000000000001";
const row={id,term:"annual" as const,seats:100,revision:1,reason:"Synthetic allocation",expires_at:"2027-12-30T00:00:00Z"};
test("allocation reads are bounded, projected and ordered by verified cursor",()=>{
 assert.deepEqual(parseAllocationPage([{...row,private:"omit"}],null),[row]);
 assert.deepEqual(parseAllocationPage([],null),[]);
 for(const bad of [null,[row,row],new Array(22).fill(row),[{...row,term:"unknown"}],[{...row,revision:0}],[{...row,seats:100001}],[{...row,expires_at:"bad"}]])assert.throws(()=>parseAllocationPage(bad,null));
 assert.throws(()=>parseAllocationPage([row],id));
});
test("license changes validate numeric seat, allowed renewal and justification without expanding scope",()=>{
 const f=new FormData();f.set("count","110");f.set("months","0");f.set("explanation","  Synthetic change  ");
 assert.deepEqual(parseAllocationChange(f,row),{seats:110,extend:0,reason:"Synthetic change"});
 f.set("count","100");assert.throws(()=>parseAllocationChange(f,row));f.set("months","1");assert.equal(parseAllocationChange(f,row).extend,1);
 f.set("months","7");assert.throws(()=>parseAllocationChange(f,row));f.set("months","1");f.set("count","1e3");assert.throws(()=>parseAllocationChange(f,row));
});
