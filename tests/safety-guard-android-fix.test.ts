import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

test("DeviceSetupScreen includes centralized checklist and required honest states", () => {
  const path = "android-app/src/main/java/in/emiguard/portal/ui/DeviceSetupScreen.kt";
  assert.ok(existsSync(path));
  const kt = readFileSync(path, "utf8");
  for (const needle of [
    "Device Setup & Permissions",
    "Granted",
    "Managed by organization",
    "Action required",
    "Optional",
    "Not configured",
    "Unsupported",
    "Verification failed",
    "Android Enterprise Enrollment",
    "Device Security Compliance",
    "Background Sync Readiness",
    "Location (Lost-Device Recovery)",
  ]) {
    assert.ok(kt.includes(needle), `Missing ${needle} in ${path}`);
  }
});

test("TheftModeScreen preserves emergency access and excludes employee PII or payment demands", () => {
  const path = "android-app/src/main/java/in/emiguard/portal/ui/TheftModeScreen.kt";
  assert.ok(existsSync(path));
  const kt = readFileSync(path, "utf8");
  for (const required of [
    "Safety Guard",
    "Asset ID:",
    "Emergency Call (112 / 100 / 108)",
    "reported lost or stolen",
  ]) {
    assert.ok(kt.includes(required), `Missing ${required} in ${path}`);
  }
  for (const forbidden of ["employeeName", "employeePhoto", "balancePaise", "EMI overdue"]) {
    assert.ok(!kt.includes(forbidden), `Forbidden field ${forbidden} in ${path}`);
  }
});
