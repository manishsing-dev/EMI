import { test } from "node:test";
import assert from "node:assert/strict";
import { complianceCsv, parseCompliancePage } from "../admin-web/src/modules/corporate/lib/compliance-report.ts";
const fixture = (n: number) => ({
  asset_tag: "TAG-" + n, device_name: "Synthetic phone",
  enrollment: "bound", policy_version: 1, provider_status: "applied",
  observed_at: "2026-12-30T00:00:00Z", notice_version: 2, acknowledgement: "acknowledged",
  private_field: "not for export",
});
test("compliance page validates RPC shape, rejects ambiguity, and exports only the current page", () => {
  const rows = parseCompliancePage(Array.from({length: 51}, (_, i) => fixture(i)));
  assert.equal(rows.length, 51);
  assert.equal("private_field" in rows[0], false);
  const csv = complianceCsv(rows);
  assert.equal(csv.length, 51);
  assert.equal(csv.at(-1)?.[0], "TAG-49");
  assert.deepEqual(parseCompliancePage([]), []);
  assert.deepEqual(parseCompliancePage([{...fixture(1),policy_version:null,notice_version:null,observed_at:null}])[0].observed_at,null);
  for (const bad of [null, {}, [fixture(1),fixture(1)], Array.from({length:52},(_,i)=>fixture(i)),
    [{...fixture(1),policy_version:"1"}], [{...fixture(1),observed_at:"bad"}], [{...fixture(1),asset_tag:""}],
    [{...fixture(1),notice_version:-1}], [{...fixture(1),acknowledgement:null}]]) {
    assert.throws(() => parseCompliancePage(bad), /Invalid compliance/);
  }
});
