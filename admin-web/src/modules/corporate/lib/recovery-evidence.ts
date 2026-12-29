import { reportFreshness } from "./permission-evidence.ts";

export type RecoveryEvidence = {
  fresh?: unknown;
  evidence_at?: unknown;
  assignment_eligible?: unknown;
  frp_reported?: unknown;
  capability_inspector?: { sdk_int?: unknown; gms_available?: unknown; efrp_prerequisites_present?: unknown } | null;
  probe_status?: Record<string, unknown> | null;
};

/** Readiness is an observation only; never proof of successful post-wipe recovery. */
export function recoveryEvidence(status: RecoveryEvidence | null, options: { failed?: boolean; released?: boolean; now?: number } = {}) {
  const current = status?.fresh === true &&
    reportFreshness({ verified_at: status.evidence_at }, options.now, options.released, options.failed) === "fresh";
  const inspector = status?.capability_inspector;
  const supported = current && status?.assignment_eligible === true &&
    inspector?.efrp_prerequisites_present === true && inspector.gms_available === true &&
    typeof inspector.sdk_int === "number" && Number.isInteger(inspector.sdk_int) && inspector.sdk_int >= 30 &&
    (status.probe_status?.frp_policy_active === "ACTIVE" || status.probe_status?.frp_policy_active === "INACTIVE");
  return {
    current,
    supported,
    label: !current ? "Stale / unverified" : status?.frp_reported === true ? "Policy reported (reset untested)" : "Not reported active",
  };
}
