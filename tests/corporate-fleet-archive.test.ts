import {test} from "node:test";
import assert from "node:assert/strict";
import {parseFleetArchive} from "../admin-web/src/modules/corporate/lib/fleet-archive.ts";
const now="2026-12-30T08:00:00Z",earlier="2026-12-29T08:00:00Z";
const metrics={assets:100,assigned:40,bound:30,reserved:10,seats:120,expired_credentials:2};
const item={generated_at:now,metrics};
test("fleet archive bounds page, projection, chronology and schedule, distinguishes valid empty data",()=>{
 assert.deepEqual(parseFleetArchive({schedule:null,reports:[]},null),{schedule:null,reports:[]});
 assert.deepEqual(parseFleetArchive({schedule:{cadence:"daily",next_run:now,secret:true},reports:[{...item,private:"omit",metrics:{...metrics,private:7}}]},null),{schedule:{cadence:"daily",next_run:now},reports:[item]});
 assert.deepEqual(parseFleetArchive({schedule:{cadence:"off",next_run:null},reports:[{...item,generated_at:earlier}]},now).reports[0].metrics,metrics);
 for(const bad of [null,{}, {schedule:null,reports:new Array(32).fill(item)},{schedule:null,reports:[item,item]},{schedule:null,reports:[{...item,metrics:{...metrics,assigned:-1}}]},{schedule:null,reports:[{...item,metrics:{...metrics,assets:1.4}}]},{schedule:{cadence:"off",next_run:now},reports:[]}])assert.throws(()=>parseFleetArchive(bad,null));
 assert.throws(()=>parseFleetArchive({schedule:null,reports:[item]},now));
 assert.equal(parseFleetArchive({schedule:null,reports:[{...item,generated_at:"2026-12-30T08:00:00.123456Z"},{...item,generated_at:"2026-12-30T08:00:00.123455+00:00"}]},null).reports.length,2);
});
