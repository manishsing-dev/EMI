import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("P0-01: admin-web never blindly logs out on RPC 42501 without checking session revocation", () => {
  const mainTsx = readFileSync("admin-web/src/app/hooks/useRealtimeSync.ts", "utf8");
  assert.doesNotMatch(mainTsx, /if\(\(err as \{code\?:string\}\)\?\.code==="42501"\)\{signOut\?\.\(\);return;\}/);
  assert.match(mainTsx, /isSessionRevoked/);

  const branchesTsx = readFileSync("admin-web/src/modules/branches/pages/branches.tsx", "utf8");
  assert.doesNotMatch(branchesTsx, /if \(error\.code === "42501"\) logout\(\);/);
  assert.match(branchesTsx, /auth\.getUser\(\)/);

  const hostedTs = readFileSync("admin-web/src/shared/lib/hosted.ts", "utf8");
  assert.match(hostedTs, /async isSessionRevoked\(\)/);
});

test("P0-02: DeviceSyncJobService auto-exchanges pairing_qr credentials into enrolled_device credentials", () => {
  const syncKt = readFileSync("android-app/src/main/java/in/emiguard/portal/DeviceSyncJobService.kt", "utf8");
  assert.match(syncKt, /shouldExchangePairingToken\(credentialKind\)/);
  assert.match(syncKt, /repo\.exchangeEnrollmentToken\(loanId, activeToken\)/);
  assert.match(syncKt, /saveEnrolledAgreement\(loanId, promoted\)/);
  assert.match(syncKt, /putString\("credential_kind", credentialKind\)/);
});

test("P1-04 & P1-05: Admin device diagnostics show eligibility, disputes, credential state and friendly errors", () => {
  const df = readFileSync("admin-web/src/modules/devices/pages/device-financing.tsx", "utf8");
  for (const label of [
    "Provider authorization",
    "Enforcement mode",
    "Balance / DPD",
    "Notice eligibility",
    "Dispute status",
    "Credential status",
    "Restriction availability",
    "Last heartbeat / sync",
  ]) {
    assert.ok(df.includes(label), `Missing diagnostic label: ${label}`);
  }
  for (const phrase of [
    "Session expired",
    "Enrollment credential expired",
    "Enrollment credential was revoked",
    "Permission denied",
    "Capability unavailable",
    "Eligibility conditions not satisfied",
    "Synchronization failed",
  ]) {
    assert.ok(df.includes(phrase), `Missing friendly error message: ${phrase}`);
  }
});
