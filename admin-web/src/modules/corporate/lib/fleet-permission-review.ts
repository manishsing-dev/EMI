import type { SupabaseClient } from "@supabase/supabase-js";
import type { CapabilityReport } from "./permission-evidence";
import { projectFleetResetTest, type RecoveryEvidence } from "./recovery-evidence";

// Explicit projection: never retrieve coordinates, employee details or a full capability matrix.
const fields = "shop,loan,verified_at,device_owner_active,lock_task_permitted,wipe_supported,ring_notifications_enabled,ring_alarm_channel_ready,location_permission_granted,location_gps_enabled,location_network_enabled,fcm_token_registered,background_sync_ready,battery_optimization_exempt,amapi_linked";
export type CorporatePermissionReview = { capabilities: CapabilityReport; capError: boolean; recovery: RecoveryEvidence | null; recoveryError: boolean };
export type LoadCorporatePermissionReview = (loan: string, signal: AbortSignal) => Promise<CorporatePermissionReview>;

/** Existing tenant-scoped read-only API. Bound to the authenticated workspace, not a UI-supplied shop. */
export async function loadCorporatePermissionReview(client: SupabaseClient, shop: string, loan: string, signal: AbortSignal): Promise<CorporatePermissionReview> {
  const responses = await Promise.allSettled([
    client.from("device_capabilities").select(fields).eq("shop", shop).eq("loan", loan).abortSignal(signal).maybeSingle(),
    client.rpc("corporate_enterprise_recovery_status", { p_shop: shop, p_loan: loan }).abortSignal(signal),
  ]);
  signal.throwIfAborted();
  const cap = responses[0].status === "fulfilled" ? responses[0].value : null;
  const reset = responses[1].status === "fulfilled" ? responses[1].value : null;
  const matching = cap?.data && cap.data.shop === shop && cap.data.loan === loan;
  const capError = !cap || Boolean(cap.error) || Boolean(cap.data && !matching);
  // Return only allowed readiness fields, even if a compatibility server sends extra data.
  const capabilities = !capError && matching ? Object.fromEntries(fields.split(",").filter(k=>k!=="shop"&&k!=="loan").map(k=>[k,(cap.data as Record<string, unknown>)[k]])) : null;
  const raw = reset?.data;
  const recovery: RecoveryEvidence | null = raw && !reset?.error ? {
    fresh: raw.fresh, evidence_at: raw.evidence_at, assignment_eligible: raw.assignment_eligible,
    frp_reported: raw.frp_reported, latest_reset_test: projectFleetResetTest(raw.latest_reset_test), capability_inspector: raw.capability_inspector ? {
      sdk_int: raw.capability_inspector.sdk_int, gms_available: raw.capability_inspector.gms_available,
      efrp_prerequisites_present: raw.capability_inspector.efrp_prerequisites_present,
    } : null,
    probe_status: raw.probe_status ? {frp_policy_active: raw.probe_status.frp_policy_active} : null,
  } : null;
  return {capabilities,capError,recovery,recoveryError:!reset||Boolean(reset.error)||!recovery};
}
