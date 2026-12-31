import { reportFreshness } from "./permission-evidence.ts";

export type ResetTestRecord = {
  id?: unknown;
  policy_revision?: unknown;
  matches_revision?: unknown;
  outcome?: unknown;
  reset_method?: unknown;
  untrusted_reset?: unknown;
  android_version?: unknown;
  device_model?: unknown;
  notes?: unknown;
  tested_at?: unknown;
};

export type RecoveryEvidence = {
  fresh?: unknown;
  evidence_at?: unknown;
  assignment_eligible?: unknown;
  frp_reported?: unknown;
  capability_inspector?: { sdk_int?: unknown; gms_available?: unknown; efrp_prerequisites_present?: unknown } | null;
  probe_status?: Record<string, unknown> | null;
  latest_reset_test?: ResetTestRecord | null;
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

/**
 * Hardware reset verification is distinct from OS policy reporting.
 * Only an untrusted reset (Recovery Mode or fastboot wipe) matching the
 * active policy revision can report hardware-verified status.
 */
export function resetVerificationSummary(test: ResetTestRecord | null | undefined, options: { released?: boolean } = {}) {
  if (options.released) return { verified: false, tone: "neutral" as const, label: "Not applicable (released)" };
  if (!test || typeof test !== "object" || (test.outcome !== "passed" && test.outcome !== "failed")) {
    return { verified: false, tone: "warning" as const, label: "Untested on hardware" };
  }
  const matches = test.matches_revision === true;
  const untrusted = test.untrusted_reset === true || test.reset_method === "recovery_menu" || test.reset_method === "fastboot_wipe";
  if (test.outcome === "failed") {
    return {
      verified: false,
      tone: "danger" as const,
      label: matches ? "Reset test failed" : "Previous revision reset test failed",
    };
  }
  if (!matches) {
    return { verified: false, tone: "warning" as const, label: "Prior revision passed — retest current policy" };
  }
  if (!untrusted) {
    return { verified: false, tone: "info" as const, label: "Settings reset only — test Recovery Mode" };
  }
  return { verified: true, tone: "success" as const, label: "Hardware reset verified" };
}
