import assert from "node:assert/strict";
import { test } from "node:test";
import { buildPermissionEvidence as build, CAPABILITY_MAX_AGE_MS as max, reportFreshness } from "../admin-web/src/modules/corporate/lib/permission-evidence.ts";
const now = Date.parse("2026-12-29T10:00:00Z");
const timestamp = new Date(now - 1000).toISOString();
const report = { verified_at: timestamp, device_owner_active: true, location_permission_granted: false, location_gps_enabled: true, ring_notifications_enabled: true, ring_alarm_channel_ready: false, fcm_token_registered: true, background_sync_ready: "false" };
test("fresh evidence distinguishes exact booleans, granted, denied and missing", () => {
  const result = build(report, { now });
  const row = (id: string) => result.rows.find(r => r.id === id)!;
  assert.equal(result.freshness, "fresh");
  assert.equal(row("owner").state, "reported");
  assert.equal(row("location").state, "attention");
  assert.equal(row("provider").state, "reported");
  assert.equal(row("notification").state, "attention");
  assert.equal(row("sync").state, "not_reported");
  assert.equal(row("media").state, "not_reported");
  assert.equal(row("notice").state, "not_reported");
  assert.equal(row("camera").state, "not_reported");
});
test("expired, absent, invalid and future timestamps cannot verify any current permission", () => {
  for (const verified_at of [undefined, "invalid", new Date(now + 1).toISOString(), new Date(now - max - 1).toISOString()]) {
    const result = build({ ...report, verified_at }, { now });
    assert.notEqual(result.freshness, "fresh");
    assert.ok(result.rows.every(r => ["historical", "not_reported"].includes(r.state)));
    assert.ok(result.rows.every(r => !r.status.includes("granted")));
  }
  assert.equal(reportFreshness({ verified_at: new Date(now - max).toISOString() }, now), "fresh");
  assert.equal(build(null, { now }).rows.every(r => r.state === "not_reported"), true);
});
test("release and failed refresh never promote prior evidence to current", () => {
  for (const options of [{ released: true }, { refreshFailed: true }]) {
    const result = build(report, { now, ...options });
    assert.ok(result.rows.every(r => r.state === "historical" || r.state === "not_reported"));
  }
});
test("incomplete compound checks cannot claim ready; a known disabled condition is attention", () => {
  const row = (r: object, id: string) => build({ ...r, verified_at: timestamp }, { now }).rows.find(row => row.id === id)!;
  assert.equal(row({ ring_notifications_enabled: true }, "notification").state, "not_reported");
  assert.equal(row({ ring_notifications_enabled: false }, "notification").state, "attention");
  assert.equal(row({ location_gps_enabled: false }, "provider").state, "not_reported");
  assert.equal(row({ location_gps_enabled: false, location_network_enabled: false }, "provider").state, "attention");
});
