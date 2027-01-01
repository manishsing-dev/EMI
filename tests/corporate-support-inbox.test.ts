import assert from "node:assert/strict";
import {test} from "node:test";
import {parseSupportCases,parseSupportMessages,supportCaseKey,SUPPORT_CASE_LIMIT,SUPPORT_MESSAGE_LIMIT} from "../admin-web/src/modules/corporate/lib/support-inbox.ts";
const a="10000000-0000-4000-8000-000000000001",b="10000000-0000-4000-8000-000000000002",id="20000000-0000-4000-8000-000000000001",time="2026-12-30T00:00:00Z";
const ticket={company_id:a,id,subject:"Fixture issue",state:"open",updated_at:time};
const message={author_scope:"company",body:"Fixture message",sent_at:time};
test("support inbox validates limits, scope, status and explicit field projection",()=>{
 assert.deepEqual(parseSupportCases([{...ticket,secret:"never show"}],a,false),[ticket]);
 assert.deepEqual(parseSupportCases([],a,false),[]);
 assert.throws(()=>parseSupportCases([{...ticket,company_id:b}],a,false));
 assert.throws(()=>parseSupportCases([ticket],undefined,false));
 assert.throws(()=>parseSupportCases([ticket,ticket],a,false));
 assert.throws(()=>parseSupportCases([{...ticket,state:"unexpected"}],a,false));
 assert.throws(()=>parseSupportCases([{...ticket,updated_at:"bad"}],a,false));
 assert.throws(()=>parseSupportCases(Array.from({length:SUPPORT_CASE_LIMIT+1},()=>ticket),a,false));
 const [c1,c2]=parseSupportCases([ticket,{...ticket,company_id:b}],undefined,true);
 assert.notEqual(supportCaseKey(c1),supportCaseKey(c2));
});
test("support messages reject malformed or oversized response and omit private fields",()=>{
 assert.deepEqual(parseSupportMessages([{...message,private_note:"never show"}]),[message]);
 assert.deepEqual(parseSupportMessages([]),[]);
 assert.throws(()=>parseSupportMessages(null));
 assert.throws(()=>parseSupportMessages([{...message,author_scope:"unknown"}]));
 assert.throws(()=>parseSupportMessages([{...message,body:"a".repeat(4001)}]));
 assert.throws(()=>parseSupportMessages([{...message,sent_at:"unknown"}]));
 assert.throws(()=>parseSupportMessages(Array.from({length:SUPPORT_MESSAGE_LIMIT+1},()=>message)));
});
