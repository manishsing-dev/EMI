import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

test("Safety Guard health, recovery, and policy migration defines RLS and required RPCs", () => {
  const path = "supabase/migrations/20261224003000_safety_guard_health_recovery_compliance.sql";
  assert.ok(existsSync(path));
  const sql = readFileSync(path, "utf8");
  for (const needle of [
    "public.corporate_device_health_history",
    "public.corporate_recovery_incidents",
    "public.corporate_policy_versions",
    "public.device_report_health_by_token",
    "public.corporate_report_recovery_incident",
    "public.corporate_resolve_recovery_incident",
    "enable row level security",
    "aal2",
  ]) {
    assert.ok(sql.includes(needle), `Missing ${needle} in ${path}`);
  }
});

test("DeviceHealthCollector uses public APIs only and has no surveillance permissions", () => {
  const path = "android-app/src/main/java/in/emiguard/portal/DeviceHealthCollector.kt";
  assert.ok(existsSync(path));
  const kt = readFileSync(path, "utf8");
  for (const required of ["BatteryManager", "StatFs", "KeyguardManager", "storageEncryptionStatus", "screen_lock_compliant"]) {
    assert.ok(kt.includes(required), `Missing ${required} in ${path}`);
  }
  for (const forbidden of ["READ_CONTACTS", "READ_SMS", "READ_CALL_LOG", "getLastKnownLocation", "AudioRecord"]) {
    assert.ok(!kt.includes(forbidden), `Forbidden API ${forbidden} in ${path}`);
  }
});

test("ADDITIONAL_FEATURES_TRACKER.md covers all requested feature groups", () => {
  const path = "docs/safety-guard/ADDITIONAL_FEATURES_TRACKER.md";
  assert.ok(existsSync(path));
  const doc = readFileSync(path, "utf8");
  for (const id of ["SEC-01", "DEV-01", "EMP-01", "APP-01", "PER-01", "REC-01", "POL-01", "CMD-01", "CON-01"]) {
    assert.ok(doc.includes(id), `Missing ${id} in ${path}`);
  }
});
