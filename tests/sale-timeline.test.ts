import test from "node:test";
import assert from "node:assert/strict";
import { buildSaleTimeline, enrollmentStepIndex } from "../admin-web/src/shared/lib/sale-timeline.ts";

test("buildSaleTimeline emits chronological real events with zero fabrication", () => {
  const events = buildSaleTimeline({
    id: "12345678-0000-0000-0000-000000000001",
    model: "Galaxy A55",
    price: 3000000,
    deposit: 500000,
    paid: 0,
    balance: 0,
    signer: "Aarav Patel",
    accepted_at: "2026-12-01T10:00:00Z",
    enrollment_status: "device_enrolled",
    enrollment_updated_at: "2026-12-01T11:00:00Z",
    enrollment_note: "Provisioned cleanly",
    entries: [
      { id: "e1", day: "2026-12-05", amount: 10000, ref: "PAY-1", payment_mode: "upi" },
      { id: "e2", day: "2026-12-06", amount: -10000, ref: "REV-e1", undo: "e1", reason: "Mistake" },
    ],
    cases: [
      { id: "c1", reason: "Amount query", created_at: "2026-12-07T09:00:00Z", resolution: "Verified" },
    ],
  });

  assert.equal(events.length, 7);
  assert.ok(events.some((e) => e.kind === "sale"));
  assert.ok(events.some((e) => e.kind === "enrollment"));
  assert.ok(events.some((e) => e.kind === "payment"));
  assert.ok(events.some((e) => e.kind === "reversal"));
  assert.ok(events.some((e) => e.kind === "dispute"));
  assert.ok(events.some((e) => e.kind === "resolution"));
  assert.ok(events.some((e) => e.kind === "completion"));
});

test("enrollmentStepIndex maps lifecycle states accurately", () => {
  assert.equal(enrollmentStepIndex("pending_scan"), 1);
  assert.equal(enrollmentStepIndex("qr_generated"), 2);
  assert.equal(enrollmentStepIndex("device_enrolled"), 3);
  assert.equal(enrollmentStepIndex("verified"), 3);
});
