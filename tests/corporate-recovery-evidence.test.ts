import assert from "node:assert/strict";
import { test } from "node:test";
import { fleetResetRecordSummary, projectFleetResetTest, recoveryEvidence, resetVerificationSummary } from "../admin-web/src/modules/corporate/lib/recovery-evidence.ts";
const now = Date.parse("2026-12-29T17:00:00Z");
const status = { fresh: true, evidence_at: new Date(now - 1000).toISOString(), assignment_eligible: true, frp_reported: true, capability_inspector: { sdk_int: 30, gms_available: true, efrp_prerequisites_present: true }, probe_status: {frp_policy_active:"ACTIVE"} };
test("recent matching corporate evidence is a reported policy, not post-reset proof", () => {
  assert.deepEqual(recoveryEvidence(status, {now}), {current:true,supported:true,label:"Policy reported (reset untested)"});
});
test("failed fetch, release, missing/future/old timestamps and server stale never verify", () => {
  for (const evidence_at of [null,"bad",new Date(now+1).toISOString(),new Date(now-30*60*1000-1).toISOString()]) {
    assert.equal(recoveryEvidence({...status,evidence_at},{now}).supported,false);
  }
  for (const options of [{failed:true},{released:true}]) assert.equal(recoveryEvidence(status,{now,...options}).current,false);
  assert.equal(recoveryEvidence({...status,fresh:false},{now}).supported,false);
  assert.equal(recoveryEvidence(null,{now}).supported,false);
});
test("unsupported, unknown, malformed, or ineligible evidence cannot enable recovery preparation", () => {
  for (const changes of [{sdk_int:29},{sdk_int:"34"},{gms_available:false},{efrp_prerequisites_present:"true"},{sdk_int:30.5}]) {
    assert.equal(recoveryEvidence({...status,capability_inspector:{...status.capability_inspector,...changes}},{now}).supported,false);
  }
  for (const frp_policy_active of ["UNVERIFIED","UNAVAILABLE",undefined]) assert.equal(recoveryEvidence({...status,probe_status:{frp_policy_active}},{now}).supported,false);
  assert.equal(recoveryEvidence({...status,assignment_eligible:false},{now}).supported,false);
});
test("recovery readiness is independent of brand and never implies hardware acceptance", () => {
  for (const manufacturer of ["Samsung","Google","Motorola","OnePlus","OPPO","realme","vivo","iQOO","Nothing","Xiaomi","Redmi","POCO","Infinix","Tecno","Unknown OEM"]) {
    const capability_inspector = {...status.capability_inspector, manufacturer};
    assert.equal(recoveryEvidence({...status,capability_inspector},{now}).supported,true,manufacturer);
    assert.equal(recoveryEvidence({...status,capability_inspector:{...capability_inspector,gms_available:false}},{now}).supported,false,manufacturer);
  }
});
test("hardware reset verification requires a matching untrusted reset pass", () => {
  assert.equal(resetVerificationSummary(null).verified, false);
  assert.equal(resetVerificationSummary({ outcome: "passed", reset_method: "settings_reset", matches_revision: true }).verified, false);
  assert.equal(resetVerificationSummary({ outcome: "passed", reset_method: "recovery_menu", matches_revision: false }).verified, false);
  assert.equal(resetVerificationSummary({ outcome: "failed", reset_method: "recovery_menu", matches_revision: true }).verified, false);
  assert.equal(resetVerificationSummary({ outcome: "passed", reset_method: "recovery_menu", matches_revision: true }, { released: true }).verified, false);
  assert.deepEqual(
    resetVerificationSummary({ outcome: "passed", reset_method: "recovery_menu", untrusted_reset: true, matches_revision: true }),
    { verified: true, tone: "success", label: "Hardware reset verified" },
  );
  assert.equal(
    resetVerificationSummary({ outcome: "passed", reset_method: "fastboot_wipe", matches_revision: true }).verified,
    true,
  );
});

const latest = { outcome: "passed", matches_revision: true, reset_method: "recovery_menu", untrusted_reset: true, tested_at: new Date(now - 10_000).toISOString() };
test("fleet reset projection retains only bounded result fields; unknown differs from no record", () => {
  assert.deepEqual(projectFleetResetTest({ ...latest, id: "private", policy_revision: "private", notes: "private notes", device_model: "private", android_version: "private", tested_by: "private" }), latest);
  assert.equal(projectFleetResetTest(null), null);
  for (const bad of [undefined, [], "passed", {...latest, outcome:"unknown"}, {...latest, matches_revision:"true"}, {...latest, tested_at:"bad"}, {...latest, reset_method:"unknown"}, {...latest, untrusted_reset:false}, {...latest, reset_method:"settings_reset"}]) {
    assert.equal(projectFleetResetTest(bad), undefined);
  }
});
test("fleet reset summary never treats a recorded pass as independently verified hardware", () => {
  const current = {...status,latest_reset_test:latest};
  assert.equal(fleetResetRecordSummary(current,{now}).label,"Recorded physical reset pass (matching revision)");
  assert.equal(fleetResetRecordSummary({...current,fresh:false},{now}).label,"Recorded pass — current readiness unverified");
  assert.equal(fleetResetRecordSummary({...current,frp_reported:false},{now}).label,"Recorded pass — current readiness unverified");
  assert.equal(fleetResetRecordSummary({...current,assignment_eligible:false},{now}).label,"Recorded pass — current readiness unverified");
  assert.equal(fleetResetRecordSummary({...status,latest_reset_test:{...latest,matches_revision:false}},{now}).label,"Prior revision passed — retest current policy");
  assert.equal(fleetResetRecordSummary({...status,latest_reset_test:{...latest,reset_method:"settings_reset",untrusted_reset:false}},{now}).label,"Recorded settings reset only");
  assert.equal(fleetResetRecordSummary({...status,latest_reset_test:{...latest,reset_method:"other",untrusted_reset:false}},{now}).label,"Recorded pass — reset method not verified");
  assert.equal(fleetResetRecordSummary({...status,latest_reset_test:{...latest,outcome:"failed"}},{now}).tone,"danger");
  assert.equal(fleetResetRecordSummary({...status,latest_reset_test:null},{now}).label,"No reset test recorded");
  for (const result of [fleetResetRecordSummary(current,{now,failed:true}),fleetResetRecordSummary(status,{now}),fleetResetRecordSummary({...status,latest_reset_test:{...latest,tested_at:new Date(now+1).toISOString()}},{now})]) {
    assert.equal(result.label,"Reset test record unavailable");
    assert.equal(result.testedAt,null);
  }
  assert.equal(fleetResetRecordSummary(current,{now,released:true}).label,"Not applicable (released)");
});
