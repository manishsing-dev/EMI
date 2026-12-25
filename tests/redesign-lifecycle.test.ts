import test from "node:test";
import assert from "node:assert/strict";
import {
  COMMAND_STATUS_LABELS,
  MANUAL_ENROLLMENT_STATUS_OPTIONS,
  computeFinancialBreakdown,
  deriveEnrollmentLifecycle,
  maskCredential,
  normalizeCommandStatus,
} from "../admin-web/src/shared/lib/sale-utils.ts";

test("manual enrollment status options never allow forging verified state", () => {
  const values = MANUAL_ENROLLMENT_STATUS_OPTIONS.map((o) => o.value as string);
  assert.ok(!values.includes("verified"));
  assert.ok(values.includes("pending_scan"));
  assert.ok(values.includes("qr_generated"));
  assert.ok(values.includes("device_enrolled"));
  assert.ok(values.includes("failed_or_skipped_with_reason"));
});

test("deriveEnrollmentLifecycle covers all 9 authoritative states cleanly", () => {
  const now = Date.parse("2026-12-23T12:00:00Z");

  assert.equal(
    deriveEnrollmentLifecycle({ enrollmentStatus: "pending_scan", nowMs: now }).key,
    "not_enrolled",
  );
  assert.equal(
    deriveEnrollmentLifecycle({ enrollmentStatus: "qr_generated", hasActiveToken: false, nowMs: now }).key,
    "invitation_issued",
  );
  assert.equal(
    deriveEnrollmentLifecycle({ enrollmentStatus: "qr_generated", hasActiveToken: true, tokenExpiresAt: "2026-12-30T00:00:00Z", nowMs: now }).key,
    "awaiting_activation",
  );
  assert.equal(
    deriveEnrollmentLifecycle({ enrollmentStatus: "qr_generated", hasActiveToken: true, tokenExpiresAt: "2026-12-01T00:00:00Z", nowMs: now }).key,
    "invitation_expired",
  );
  assert.equal(
    deriveEnrollmentLifecycle({ enrollmentStatus: "device_enrolled", hasHeartbeat: true, nowMs: now }).key,
    "activation_in_progress",
  );
  assert.equal(
    deriveEnrollmentLifecycle({ enrollmentStatus: "device_enrolled", hasHeartbeat: false, nowMs: now }).key,
    "verification_pending",
  );
  assert.equal(
    deriveEnrollmentLifecycle({ enrollmentStatus: "verified", hasHeartbeat: false, nowMs: now }).key,
    "verification_pending",
  );
  assert.equal(
    deriveEnrollmentLifecycle({ enrollmentStatus: "verified", hasHeartbeat: true, nowMs: now }).key,
    "verified",
  );
  assert.equal(
    deriveEnrollmentLifecycle({ enrollmentStatus: "failed_or_skipped_with_reason", nowMs: now }).key,
    "enrollment_failed",
  );
  assert.equal(
    deriveEnrollmentLifecycle({ enrollmentStatus: "verified", complianceState: "RELEASED_COMPLETED", nowMs: now }).key,
    "released",
  );
  const closedReturn = { enrollmentStatus: "pending_scan", returnClosedAt: "2026-12-23T00:00:00Z" };
  assert.equal(deriveEnrollmentLifecycle(closedReturn).key, "not_enrolled");
});

test("maskCredential hides prefix and preserves only tail", () => {
  assert.equal(maskCredential("EMIGUARD-SECRET-1234", 4), "••••••••••••1234");
  assert.equal(maskCredential("", 4), "—");
  assert.equal(maskCredential("12", 4), "••");
});

test("normalizeCommandStatus separates queued from confirmed outcomes", () => {
  assert.equal(normalizeCommandStatus("queued"), "requested");
  assert.equal(normalizeCommandStatus("pending"), "pending");
  assert.equal(normalizeCommandStatus("pending", { hasAck: true }), "acknowledged");
  assert.equal(normalizeCommandStatus("pending", { expired: true }), "expired");
  assert.equal(normalizeCommandStatus("completed"), "completed");
  assert.equal(normalizeCommandStatus("failed"), "failed");
  assert.equal(normalizeCommandStatus("cancelled"), "cancelled");
  assert.equal(COMMAND_STATUS_LABELS.completed, "Completed");
});

test("computeFinancialBreakdown keeps integer paise precision and separates components", () => {
  const b = computeFinancialBreakdown({
    price: 2000000,
    deposit: 500000,
    fee: 50000,
    total: 1650000,
    paid: 550000,
    balance: 1100000,
    late: 275000,
    due: 0,
  });
  assert.equal(b.financedPrincipal, 1500000);
  assert.equal(b.interestTotal, 100000);
  assert.equal(b.outstanding, 1100000);
  assert.equal(b.progressPct, 33);
});
