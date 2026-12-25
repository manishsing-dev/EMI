import test from "node:test";
import assert from "node:assert/strict";
import {
  FINANCIAL_STATE_LABELS,
  INVENTORY_STATE_LABELS,
  RELEASE_STATE_LABELS,
  deriveFinancialState,
  evaluateVoidEligibility,
} from "../admin-web/src/shared/lib/sale-utils.ts";

test("deriveFinancialState separates financial status cleanly from device and inventory states", () => {
  assert.equal(deriveFinancialState({ archived_at: "2026-12-23T00:00:00Z" }), "archived");
  assert.equal(deriveFinancialState({ voided_at: "2026-12-23T00:00:00Z" }), "voided");
  assert.equal(deriveFinancialState({ cancelled_at: "2026-12-23T00:00:00Z" }), "cancelled");
  assert.equal(deriveFinancialState({ onHold: true, balance: 5000 }), "disputed");
  assert.equal(deriveFinancialState({ balance: 0 }), "settled");
  assert.equal(deriveFinancialState({ balance: 1000, status: "Overdue" }), "overdue");
  assert.equal(deriveFinancialState({ balance: 1000, status: "On track" }), "active");

  assert.equal(FINANCIAL_STATE_LABELS.voided, "Voided");
  assert.equal(RELEASE_STATE_LABELS.pending, "Release pending");
  assert.equal(INVENTORY_STATE_LABELS.available, "Available");
});

test("evaluateVoidEligibility blocks voiding with payments or disputes and flags enrolled device release", () => {
  const unpaidUnenrolled = evaluateVoidEligibility({
    paidTotal: 0,
    openDisputesCount: 0,
    enrollmentStatus: "pending_scan",
  });
  assert.equal(unpaidUnenrolled.eligible, true);
  assert.equal(unpaidUnenrolled.releasePendingRequired, false);

  const unpaidEnrolled = evaluateVoidEligibility({
    paidTotal: 0,
    openDisputesCount: 0,
    enrollmentStatus: "verified",
    releaseConfirmed: false,
  });
  assert.equal(unpaidEnrolled.eligible, true);
  assert.equal(unpaidEnrolled.releasePendingRequired, true);

  const paidBlocked = evaluateVoidEligibility({
    paidTotal: 150000,
    openDisputesCount: 0,
    enrollmentStatus: "pending_scan",
  });
  assert.equal(paidBlocked.eligible, false);
  assert.equal(paidBlocked.hasPayments, true);

  const disputeBlocked = evaluateVoidEligibility({
    paidTotal: 0,
    openDisputesCount: 1,
    enrollmentStatus: "pending_scan",
  });
  assert.equal(disputeBlocked.eligible, false);
  assert.equal(disputeBlocked.hasOpenDisputes, true);

  const alreadyVoided = evaluateVoidEligibility({
    paidTotal: 0,
    openDisputesCount: 0,
    alreadyVoided: true,
  });
  assert.equal(alreadyVoided.eligible, false);
});
