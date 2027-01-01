import {test} from "node:test";
import assert from "node:assert/strict";
import {parseAssignmentHistory} from "../admin-web/src/modules/corporate/lib/asset-history.ts";
const newest={employee_code:"EMP-001",assigned_at:"2026-12-30T08:00:00Z",returned_at:null};
const older={employee_code:"EMP-002",assigned_at:"2026-12-29T08:00:00Z",returned_at:"2026-12-30T07:00:00Z"};
test("assignment history has bounded explicit projection, valid dates and current/returned semantics",()=>{
 assert.deepEqual(parseAssignmentHistory([{...newest,private:"omit"},older]),[newest,older]);
 assert.deepEqual(parseAssignmentHistory([]),[]);
 assert.equal(parseAssignmentHistory(new Array(50).fill(newest)).length,50);
 for(const value of [null,{},new Array(51).fill(newest),[{...newest,employee_code:""}],[{...newest,employee_code:"a".repeat(41)}],[{...newest,assigned_at:"bad"}],[{...older,returned_at:4}],[{...newest,returned_at:older.assigned_at}],[older,newest]])assert.throws(()=>parseAssignmentHistory(value));
});
