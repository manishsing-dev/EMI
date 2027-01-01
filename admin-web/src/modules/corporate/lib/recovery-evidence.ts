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

/** The fleet drawer deliberately retains only the latest recorded test status.
 * A missing or malformed projection differs from an explicit "no test" (null).
 * The response contains owner-entered evidence, not an observed handset reset.
 */
export function projectFleetResetTest(value: unknown): ResetTestRecord | null | undefined {
  if (value === null) return null;
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const test = value as ResetTestRecord;
  if ((test.outcome !== "passed" && test.outcome !== "failed") ||
      typeof test.matches_revision !== "boolean" ||
      typeof test.reset_method !== "string" ||
      !["recovery_menu", "fastboot_wipe", "settings_reset", "other"].includes(test.reset_method) ||
      typeof test.untrusted_reset !== "boolean" ||
      test.untrusted_reset !== ["recovery_menu", "fastboot_wipe"].includes(test.reset_method) ||
      typeof test.tested_at !== "string" || !Number.isFinite(Date.parse(test.tested_at))) return undefined;
  const { outcome, matches_revision, reset_method, untrusted_reset, tested_at } = test;
  return { outcome, matches_revision, reset_method, untrusted_reset, tested_at };
}

/** Keep manually recorded historical results distinct from fresh OS readiness.
 * Never claim the current device is proven reset-resistant from a record alone.
 */
export function fleetResetRecordSummary(status: RecoveryEvidence | null, options: { failed?: boolean; released?: boolean; now?: number } = {}) {
  const now = options.now ?? Date.now();
  const unknown = { tone: "warning" as const, label: "Reset test record unavailable", testedAt: null };
  if (options.released) return { tone: "neutral" as const, label: "Not applicable (released)", testedAt: null };
  if (options.failed || !status) return unknown;
  const test = projectFleetResetTest(status.latest_reset_test);
  if (test === null) return { tone: "warning" as const, label: "No reset test recorded", testedAt: null };
  if (!test || typeof test.tested_at !== "string" || !Number.isFinite(now) || Date.parse(test.tested_at) > now) return unknown;

  const testedAt = test.tested_at;
  const summary = resetVerificationSummary(test);
  if (test.outcome === "failed") return { tone: summary.tone, label: test.matches_revision ? "Recorded reset test failed" : "Previous revision reset test failed", testedAt };
  if (!test.matches_revision) return { tone: summary.tone, label: "Prior revision passed — retest current policy", testedAt };
  if (!summary.verified) return { tone: "info" as const, label: test.reset_method === "settings_reset" ? "Recorded settings reset only" : "Recorded pass — reset method not verified", testedAt };
  const current = recoveryEvidence(status, options).supported && status.frp_reported === true;
  return current
    ? { tone: "info" as const, label: "Recorded physical reset pass (matching revision)", testedAt }
    : { tone: "warning" as const, label: "Recorded pass — current readiness unverified", testedAt };
}
