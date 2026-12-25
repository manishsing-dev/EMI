import { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { connect } from "../../../shared/lib/hosted";
import { formatDateTimeIST } from "../../../design-system/utilities/format";
import {
  COMMAND_STATUS_LABELS,
  deriveDeviceAvailability,
  normalizeCommandStatus,
} from "../../../shared/lib/sale-utils";

type AssetDetailsData = {
  loan_id: string;
  asset_ref: string;
  company_name: string;
  management_mode: string;
  enrollment_status: string;
  device_user: {
    customer_id: string;
    name: string;
    phone_tail: string;
    employee_code: string | null;
    department: string | null;
  };
  device: {
    brand: string | null;
    model: string;
    serial_tail: string;
    imei1_tail: string | null;
    imei2_tail: string | null;
    condition: string | null;
    lifecycle_status: string | null;
    ram_gb: number | null;
    storage_gb: number | null;
    color: string | null;
  };
  availability: {
    status: "online" | "stale" | "offline";
    last_communication_at: string | null;
    applied_state: string | null;
    battery_pct: number | null;
    network_type: string | null;
    app_version: string | null;
  };
  latest_health: Record<string, any> | null;
  capabilities: Record<string, any> | null;
  latest_location: {
    lat: number;
    lng: number;
    accuracy_m: number | null;
    source: string;
    recorded_at: string;
    age_seconds: number;
    is_fresh: boolean;
    recovery_purpose: string | null;
  } | null;
  recovery_incidents: Array<Record<string, any>>;
  assignments: Array<Record<string, any>>;
  commands: Array<Record<string, any>>;
  audit_history: Array<Record<string, any>>;
};

type AssetTab =
  | "overview"
  | "location"
  | "device"
  | "assignments"
  | "capabilities"
  | "commands"
  | "audit";

export function CorporateAssetDetailsPanel({
  shop,
  loanId,
  revision,
}: {
  shop: string;
  loanId: string;
  revision?: number;
}) {
  const client = connect();
  const [data, setData] = useState<AssetDetailsData | null>(null);
  const [tab, setTab] = useState<AssetTab>("overview");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!client || !shop || !loanId) return;
    setLoading(true);
    setError("");
    try {
      const { data: res, error: rpcErr } = await client.rpc("corporate_asset_details", {
        p_shop: shop,
        p_loan: loanId,
      });
      if (rpcErr) throw rpcErr;
      setData(res as AssetDetailsData);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load asset details.");
    } finally {
      setLoading(false);
    }
  }, [client, shop, loanId]);

  useEffect(() => {
    void load();
  }, [load, revision]);

  if (!client) return null;
  if (error) return <div className="mdm-banner is-error">{error}</div>;
  if (!data) return <p className="empty">{loading ? "Loading unified asset profile…" : "Select an asset."}</p>;

  const avail = deriveDeviceAvailability(data.availability.last_communication_at);
  const openIncident = data.recovery_incidents.find((r) => r.status === "open");
  const caps = data.capabilities;
  const capabilityRows: Array<[string, string, string]> = caps
    ? [
        ["Device Owner enrollment", caps.device_owner_active ? "Verified" : "Unsupported", "Core lock/wipe/protection authority"],
        ["Full Lock Task", caps.lock_task_permitted ? "Verified" : caps.device_owner_active ? "Available (Untested)" : "Unsupported", "Emergency dialer preserved"],
        ["Remote Factory Wipe", caps.wipe_supported ? "Verified" : "Unsupported", "Corporate-MDM Device Owner only"],
        ["Lost-Device Alert Ring", caps.ring_notifications_enabled && caps.ring_alarm_channel_ready ? "Verified" : "Permission Required", "Requires alarm & notification channel"],
        ["On-Demand Recovery Location", caps.location_permission_granted ? (caps.location_gps_enabled || caps.location_network_enabled ? "Verified" : "Failed") : "Permission Required", "Foreground/recovery-authorized fix only"],
        ["Push Wake & Background Sync", caps.fcm_token_registered && caps.background_sync_ready ? "Verified" : caps.fcm_token_registered ? "Available (Untested)" : "Failed", "FCM registration + battery exemption"],
        ["Managed Google Play / AMAPI", caps.amapi_linked ? "Verified" : "Provider Auth Required", "Silent app install/uninstall requires EMM link"],
      ]
    : [["OS Capability Probe", "Available (Untested)", "Awaiting first device health & capability check-in"]];

  return (
    <div className="mdm-card" style={{ padding: 16 }}>
      <div className="mdm-card-head">
        <div>
          <h3>
            Unified Asset · {data.device.brand ? `${data.device.brand} ` : ""}{data.device.model} ({data.asset_ref})
          </h3>
          <small>
            Device User: <strong>{data.device_user.name}</strong>
            {data.device_user.employee_code ? ` (${data.device_user.employee_code})` : ""} ·{" "}
            <span className={`mdm-pill`}>Status: {avail.label}</span>
            {openIncident && " · LOST/THEFT MODE ACTIVE"}
          </small>
        </div>
        <button type="button" className="mdm-btn" disabled={loading} onClick={() => void load()}>
          <RefreshCw size={14} /> Refresh
        </button>
      </div>

      <nav className="mdm-nav" aria-label="Asset detail tabs" style={{ marginTop: 10 }}>
        {(
          [
            ["overview", "Overview"],
            ["location", "Location & Recovery"],
            ["device", "Device Health"],
            ["assignments", `Assignments (${data.assignments.length})`],
            ["capabilities", "Capabilities"],
            ["commands", `Commands (${data.commands.length})`],
            ["audit", `Audit (${data.audit_history.length})`],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            className={`mdm-nav-btn${tab === k ? " is-active" : ""}`}
            onClick={() => setTab(k)}
          >
            {label}
          </button>
        ))}
      </nav>

      {tab === "overview" && (
        <div className="mdm-details-grid">
          <div className="mdm-detail-item"><span>Availability</span><strong>{avail.label}</strong></div>
          <div className="mdm-detail-item"><span>Confirmed OS State</span><strong>{data.availability.applied_state || "Unconfirmed"}</strong></div>
          <div className="mdm-detail-item"><span>Last Communication</span><strong>{data.availability.last_communication_at ? formatDateTimeIST(data.availability.last_communication_at) : "Never"}</strong></div>
          <div className="mdm-detail-item"><span>Battery / Network</span><strong>{data.availability.battery_pct ?? "—"}% · {data.availability.network_type || "unknown"}</strong></div>
          <div className="mdm-detail-item"><span>Serial / IMEI</span><strong>••••{data.device.serial_tail}{data.device.imei1_tail ? ` / ••••${data.device.imei1_tail}` : ""}</strong></div>
          <div className="mdm-detail-item"><span>Active Recovery</span><strong>{openIncident ? `${openIncident.incident_type.toUpperCase()} (${formatDateTimeIST(openIncident.reported_at)})` : "None"}</strong></div>
        </div>
      )}

      {tab === "location" && (
        <div className="mdm-stack">
          {data.latest_location ? (
            <div className="mdm-details-grid">
              <div className="mdm-detail-item"><span>Coordinates</span><strong>{data.latest_location.lat.toFixed(5)}, {data.latest_location.lng.toFixed(5)}</strong></div>
              <div className="mdm-detail-item"><span>Freshness</span><strong>{data.latest_location.is_fresh ? "Fresh (< 5m)" : `Stale (${Math.round(data.latest_location.age_seconds / 60)}m old)`}</strong></div>
              <div className="mdm-detail-item"><span>Accuracy / Source</span><strong>±{Math.round(data.latest_location.accuracy_m ?? 0)}m · {data.latest_location.source}</strong></div>
              <div className="mdm-detail-item"><span>Recorded</span><strong>{formatDateTimeIST(data.latest_location.recorded_at)}</strong></div>
              <div className="mdm-detail-item"><span>Purpose / Audit</span><strong>{data.latest_location.recovery_purpose || "Recovery check"}</strong></div>
            </div>
          ) : (
            <p className="location-empty-note">No recovery or opt-in location reported yet for this asset.</p>
          )}
        </div>
      )}

      {tab === "device" && (
        data.latest_health ? (
          <div className="mdm-details-grid">
            <div className="mdm-detail-item"><span>Hardware</span><strong>{data.latest_health.manufacturer} {data.latest_health.model}</strong></div>
            <div className="mdm-detail-item"><span>Android / Patch</span><strong>{data.latest_health.android_version} · {data.latest_health.security_patch || "—"}</strong></div>
            <div className="mdm-detail-item"><span>Screen Lock</span><strong>{data.latest_health.screen_lock_compliant ? "Compliant" : "Action required"}</strong></div>
            <div className="mdm-detail-item"><span>Encryption</span><strong>{data.latest_health.encryption_compliant ? "Encrypted" : "Unverified"}</strong></div>
            <div className="mdm-detail-item"><span>Storage Free</span><strong>{data.latest_health.storage_available_mb ?? "—"} / {data.latest_health.storage_total_mb ?? "—"} MB</strong></div>
            <div className="mdm-detail-item"><span>App Version</span><strong>{data.availability.app_version || "—"}</strong></div>
          </div>
        ) : (
          <p className="location-empty-note">Awaiting device health telemetry snapshot.</p>
        )
      )}

      {tab === "assignments" && (
        <div className="mdm-table-wrap">
          <table className="mdm-table">
            <thead><tr><th>Device User</th><th>Code</th><th>Department</th><th>Assigned</th><th>Returned</th><th>Note</th></tr></thead>
            <tbody>
              {data.assignments.map((a) => (
                <tr key={a.id}>
                  <td><strong>{a.employee_name}</strong></td>
                  <td>{a.employee_code}</td>
                  <td>{a.department || "—"}</td>
                  <td>{formatDateTimeIST(a.assigned_at)}</td>
                  <td>{a.returned_at ? formatDateTimeIST(a.returned_at) : "Active"}</td>
                  <td>{a.note || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === "capabilities" && (
        <div className="mdm-table-wrap">
          <table className="mdm-table">
            <thead><tr><th>Capability</th><th>Status</th><th>Detail</th></tr></thead>
            <tbody>
              {capabilityRows.map(([name, status, note]) => (
                <tr key={name}>
                  <td><strong>{name}</strong></td>
                  <td><span className="mdm-pill">{status}</span></td>
                  <td>{note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === "commands" && (
        <div className="mdm-table-wrap">
          <table className="mdm-table">
            <thead><tr><th>Command</th><th>Lifecycle State</th><th>Queued</th><th>Verified / Detail</th></tr></thead>
            <tbody>
              {data.commands.map((c) => {
                const norm = normalizeCommandStatus(c.status, { lifecycleState: c.lifecycle_state });
                return (
                  <tr key={c.id}>
                    <td><strong>{String(c.command_type).replaceAll("_", " ")}</strong></td>
                    <td><span className="mdm-pill">{COMMAND_STATUS_LABELS[norm]}</span></td>
                    <td>{formatDateTimeIST(c.queued_at)}</td>
                    <td>{c.failed_reason || c.verification_detail || (c.verified_at ? formatDateTimeIST(c.verified_at) : "Pending")}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {tab === "audit" && (
        <div className="mdm-table-wrap">
          <table className="mdm-table">
            <thead><tr><th>Action</th><th>Role</th><th>Transition</th><th>Time</th></tr></thead>
            <tbody>
              {data.audit_history.map((a) => (
                <tr key={a.id}>
                  <td><strong>{a.action}</strong></td>
                  <td>{a.actor_role}</td>
                  <td>{a.from_state || "—"} → {a.to_state || "—"}</td>
                  <td>{formatDateTimeIST(a.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
