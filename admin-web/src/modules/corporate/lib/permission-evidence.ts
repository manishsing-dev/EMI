/** Read-only device evidence. A heartbeat, policy request or missing field is
 * never an acknowledgement of a permission or current OS state. */
export const CAPABILITY_MAX_AGE_MS = 30 * 60 * 1000;
export type EvidenceState = "reported" | "not_reported" | "attention" | "unverified" | "historical";
export type PermissionCategory = "company" | "employee" | "connectivity";
export type PermissionEvidenceRow = { id: string; label: string; category: PermissionCategory; state: EvidenceState; status: string; detail: string };
export type CapabilityReport = Record<string, unknown> | null | undefined;

export type Freshness = "released" | "refresh_failed" | "unknown" | "fresh" | "stale";
export function reportFreshness(report: CapabilityReport, now = Date.now(), released = false, refreshFailed = false): Freshness {
  if (released) return "released";
  if (refreshFailed) return "refresh_failed";
  const verified = typeof report?.verified_at === "string" ? Date.parse(report.verified_at) : NaN;
  if (!Number.isFinite(verified) || verified > now || !Number.isFinite(now)) return "unknown";
  return now - verified <= CAPABILITY_MAX_AGE_MS ? "fresh" : "stale";
}

export function buildPermissionEvidence(report: CapabilityReport, options: { now?: number; released?: boolean; refreshFailed?: boolean } = {}) {
  const freshness = reportFreshness(report, options.now, options.released, options.refreshFailed);
  const read = (key: string): boolean | undefined => typeof report?.[key] === "boolean" ? report[key] as boolean : undefined;
  const rows: PermissionEvidenceRow[] = [];
  function add(id: string, label: string, category: PermissionCategory, value: boolean | undefined, yes: string, no: string, detail: string) {
    const current = freshness === "fresh";
    const state: EvidenceState = !current ? (value === undefined ? "not_reported" : "historical") : value === undefined ? "not_reported" : value ? "reported" : "attention";
    rows.push({ id, label, category, state, status: value === undefined ? "Not reported" : current ? value ? yes : no : "Historical evidence only", detail });
  }
  function all(...keys: string[]) {
    const values = keys.map(read);
    return values.includes(false) ? false : values.every(v => v === true) ? true : undefined;
  }
  function either(...keys: string[]) {
    const values = keys.map(read);
    return values.includes(true) ? true : values.every(v => v === false) ? false : undefined;
  }
  add("owner", "Device Owner enrollment", "company", read("device_owner_active"), "Reported active", "Reported inactive", "Company-owned Android management; not proof of resistance to a physical reset.");
  add("lock", "Full Lock Task", "company", read("lock_task_permitted"), "OS permits", "Not permitted", "Permission is not confirmation that a command ran.");
  add("wipe", "Factory wipe capability", "company", read("wipe_supported"), "Capability reported", "Not supported", "Separate authorization and hardware acceptance are required.");
  add("managed_play", "Managed Google Play / AMAPI", "company", read("amapi_linked"), "Connection reported", "Not linked", "Managed applications require an authorized provider connection.");
  add("camera", "Camera restriction", "company", undefined, "", "", "Not included in this capability report. Review the separately approved company policy and OS evidence.");
  add("notification", "Lost-device alert notifications", "employee", all("ring_notifications_enabled", "ring_alarm_channel_ready"), "Reported available", "Setup attention", "Notification/channel evidence only; check command history for actual playback.");
  add("location", "On-demand recovery location permission", "employee", read("location_permission_granted"), "Reported granted", "Reported not granted", "Permission status only. Recovery still requires authorized purpose and device-user approval.");
  add("provider", "Location services", "employee", either("location_gps_enabled", "location_network_enabled"), "Provider reported enabled", "Providers reported disabled", "A provider being enabled is not consent or proof of a location fix.");
  add("media", "Photos and media access", "employee", undefined, "", "", "No media permission evidence is reported here; use the Android app's own system permission settings.");
  add("notice", "Employee notice and consent", "employee", undefined, "", "", "Check the current assignment and notice record. Device permission evidence does not establish consent.");
  add("push", "Push wake", "connectivity", read("fcm_token_registered"), "Token reported registered", "Token unavailable", "Token registration does not prove message delivery.");
  add("sync", "Background sync readiness", "connectivity", read("background_sync_ready"), "Reported ready", "Setup attention", "Readiness does not prove a successful background sync.");
  add("battery", "Battery optimization exemption", "connectivity", read("battery_optimization_exempt"), "Reported exempt", "Not exempt", "Device OS settings may affect background delivery.");
  return { freshness, rows };
}
