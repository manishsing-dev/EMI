import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

test("DeviceSetupScreen includes centralized checklist and required honest states", () => {
  const path = "android-app/src/main/java/in/emiguard/portal/ui/DeviceSetupScreen.kt";
  assert.ok(existsSync(path));
  const kt = readFileSync(path, "utf8") + readFileSync("android-app/src/main/java/in/emiguard/portal/ui/PermissionReadiness.kt", "utf8");
  for (const needle of [
    "Device Setup & Permissions",
    "Granted",
    "Managed by organization",
    "Action required",
    "Optional",
    "Not granted",
    "Not requested",
    "Unverified",
    "Last check is outdated",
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
    "FleetAegis · Asset Recovery",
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

test("employee setup reads permission evidence and preserves the opt-in boundary", () => {
  const kt = readFileSync("android-app/src/main/java/in/emiguard/portal/ui/DeviceSetupScreen.kt", "utf8");
  for (const needed of ["requestedPermissions", "permissionReadiness(", "notificationReadiness(", "Company notice & consent", "This permission is not consent", "Manage in settings", "ACTION_APPLICATION_DETAILS_SETTINGS"]) {
    assert.ok(kt.includes(needed), needed);
  }
  for (const disallowed of ["setPermissionGrantState", "ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS", "requestPermissions(", "getLastKnownLocation", "AudioRecord("]) {
    assert.ok(!kt.includes(disallowed), disallowed);
  }
  const manifest = readFileSync("android-app/src/main/AndroidManifest.xml", "utf8");
  for (const disallowed of ["android.permission.RECORD_AUDIO", "android.permission.READ_MEDIA_", "android.permission.READ_EXTERNAL_STORAGE", "android.permission.MANAGE_EXTERNAL_STORAGE", "android.permission.ACCESS_BACKGROUND_LOCATION"]) {
    assert.ok(!manifest.includes(disallowed), disallowed);
  }
});
