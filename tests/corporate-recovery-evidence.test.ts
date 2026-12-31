import assert from "node:assert/strict";
import { test } from "node:test";
import { recoveryEvidence, resetVerificationSummary } from "../admin-web/src/modules/corporate/lib/recovery-evidence.ts";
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
