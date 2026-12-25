import type { Row } from "../types/model";
import { ENROLLMENT_LABELS, type EnrollmentStatus } from "./sale-utils.ts";

const formatInr = (paise: number) =>
  `₹${(paise / 100).toLocaleString("en-IN", { minimumFractionDigits: paise % 100 ? 2 : 0 })}`;

export type TimelineEvent = {
  id: string;
  at: string;
  kind: "sale" | "payment" | "reversal" | "dispute" | "resolution" | "enrollment" | "completion";
  title: string;
  detail: string;
  actor: string;
  reference?: string;
};

/**
 * Builds a real, chronological activity timeline strictly from persisted agreement events.
 * Zero fabricated or placeholder entries are generated.
 */
export function buildSaleTimeline(loan: Row): TimelineEvent[] {
  const events: TimelineEvent[] = [];

  if (loan.accepted_at) {
    events.push({
      id: `sale-${loan.id}`,
      at: String(loan.accepted_at),
      kind: "sale",
      title: "EMI agreement accepted",
      detail: `${loan.model} · Sale ${formatInr(Number(loan.price || 0))} · Down ${formatInr(Number(loan.deposit || 0))}`,
      actor: String(loan.signer || "Customer"),
      reference: loan.id.slice(0, 8),
    });
  }

  if (loan.enrollment_status && loan.enrollment_status !== "pending_scan") {
    const label =
      ENROLLMENT_LABELS[loan.enrollment_status as EnrollmentStatus] ?? String(loan.enrollment_status);
    events.push({
      id: `enroll-${loan.id}`,
      at: String(loan.enrollment_updated_at || loan.accepted_at || ""),
      kind: "enrollment",
      title: `Enrollment: ${label}`,
      detail: String(loan.enrollment_note || "Recorded enrollment status update"),
      actor: "System / Staff",
      reference: String(loan.enrollment_reference || loan.id.slice(0, 8)),
    });
  }

  for (const entry of (loan.entries || []) as Row[]) {
    const isRev = Boolean(entry.undo) || Number(entry.amount) < 0;
    events.push({
      id: `pay-${entry.id}`,
      at: String(entry.created_at || entry.day || ""),
      kind: isRev ? "reversal" : "payment",
      title: isRev ? "Payment reversed" : "Payment recorded",
      detail: isRev
        ? `${formatInr(Number(entry.amount))} · ${entry.reason || "Authorized reversal"}`
        : `${formatInr(Number(entry.amount))}${entry.payment_mode ? ` · ${String(entry.payment_mode).toUpperCase()}` : ""}`,
      actor: isRev ? "Authorized owner" : "Staff",
      reference: String(entry.ref || entry.id.slice(0, 8)),
    });
  }

  for (const dispute of (loan.cases || []) as Row[]) {
    events.push({
      id: `case-${dispute.id}`,
      at: String(dispute.created_at || dispute.opened_at || loan.accepted_at || ""),
      kind: "dispute",
      title: "Dispute opened",
      detail: String(dispute.reason || "Review hold placed"),
      actor: "Customer / Staff",
      reference: String(dispute.id).slice(0, 8),
    });
    if (dispute.resolution) {
      events.push({
        id: `res-${dispute.id}`,
        at: String(dispute.resolved_at || dispute.created_at || ""),
        kind: "resolution",
        title: "Dispute resolved",
        detail: String(dispute.resolution),
        actor: "Owner",
        reference: String(dispute.id).slice(0, 8),
      });
    }
  }

  if (Number(loan.balance) === 0) {
    const lastPay = [...((loan.entries || []) as Row[])]
      .sort((a, b) => String(b.day).localeCompare(String(a.day)))[0];
    events.push({
      id: `done-${loan.id}`,
      at: String(lastPay?.day || loan.accepted_at || ""),
      kind: "completion",
      title: "Agreement paid in full",
      detail: `Total collected ${formatInr(Number(loan.paid || 0))} · Remaining balance ₹0`,
      actor: "System",
      reference: loan.id.slice(0, 8),
    });
  }

  return events.sort((a, b) => b.at.localeCompare(a.at));
}

export function enrollmentStepIndex(status?: string): number {
  switch (status) {
    case "verified":
    case "device_enrolled":
      return 3;
    case "qr_generated":
      return 2;
    case "failed_or_skipped_with_reason":
      return 1;
    default:
      return 1;
  }
}
