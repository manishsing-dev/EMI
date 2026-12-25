import { useCallback, useEffect, useId, useState } from "react";
import { RefreshCw } from "lucide-react";
import { Badge, Button, DataGrid, ErrorState, LoadingIndicator, Tabs, TabPanel } from "../../../design-system";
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
  branch: string | null;
  management_mode: string;
  enrollment_status: string;
  release_status: string | null;
  latest_push: { state: string; requested: string; synced_at: string | null; error_code: string | null } | null;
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
    command_id: string | null;
    requested_by: string | null;
  } | null;
  recovery_incidents: Array<Record<string, any>>;
  assignments: Array<Record<string, any>>;
  commands: Array<{
    id: string;
    status: string;
    lifecycle_state: string | null;
    command_type: string;
    requested_by: string | null;
    queued_at: string;
    delivered_at: string | null;
    executed_at: string | null;
    verified_at: string | null;
    expires_at: string | null;
    failed_reason: string | null;
    verification_detail: string | null;
  }>;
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
  owner,
}: {
  shop: string;
  loanId: string;
  revision?: number;
  owner: boolean;
}) {
  const client = connect();
  const tabsId = useId();
  const [data, setData] = useState<AssetDetailsData | null>(null);
  const [tab, setTab] = useState<AssetTab>("overview");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [recoveryAction, setRecoveryAction] = useState("ring_phone");
  const [reason, setReason] = useState("");
  const [commandBusy, setCommandBusy] = useState(false);
  const [feedback, setFeedback] = useState("");

  const load = useCallback(async (signal?: AbortSignal) => {
    if (!client || !shop || !loanId) return;
    if (!signal) setLoading(true);
    try {
      const request = client.rpc("corporate_asset_details", {
        p_shop: shop,
        p_loan: loanId,
      });
      const { data: res, error: rpcErr } = await (signal ? request.abortSignal(signal) : request);
      if (signal?.aborted) return;
      if (rpcErr) throw rpcErr;
      setData(res as AssetDetailsData);
      setError("");
    } catch (err) {
      if (!signal?.aborted) setError(err instanceof Error ? err.message : "Could not refresh asset details.");
    } finally {
      setLoading(false);
    }
  }, [client, shop, loanId]);

  useEffect(() => {
    const controller = new AbortController();
    let pending = false;
    async function refresh() {
      if (pending || document.visibilityState === "hidden") return;
      pending = true;
      try {
        await load(controller.signal);
      } finally {
        pending = false;
      }
    }
    void refresh();
    const timer = window.setInterval(() => void refresh(), 15_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [load, revision]);

  if (!client) return null;
  if (!data) return error
    ? <ErrorState title="Asset details unavailable" description={error} onRetry={() => void load()} />
    : <LoadingIndicator label="Loading asset details…" />;

  const avail = deriveDeviceAvailability(data.availability.last_communication_at);
  const openIncident = data.recovery_incidents.find((r) => r.status === "open");
  const caps = data.capabilities;
  const released = data.release_status === "confirmed";
  const push = data.latest_push;
  const recentLocate = data.commands.find((command) => command.command_type === "LOCATE_DEVICE");
  const locateStatus = recentLocate && normalizeCommandStatus(recentLocate.status, { lifecycleState: recentLocate.lifecycle_state });
  const location = data.latest_location;
  const matchesCurrentRequest = location && recentLocate && location.command_id === recentLocate.id && locateStatus === "verified" && location.is_fresh;
  const capabilityRows: Array<[string, string, string]> = caps
    ? [
        ["Device Owner enrollment", caps.device_owner_active ? "Reported active" : "Inactive", "Reported by the device"],
        ["Full Lock Task", caps.lock_task_permitted ? "Permitted by Android" : "Permission unconfirmed", "Check command history for execution"],
        ["Remote factory wipe", caps.wipe_supported ? "Device capability reported" : "Unavailable", "Requires separate authorization and hardware acceptance"],
        ["Lost-device alert ring", caps.ring_notifications_enabled && caps.ring_alarm_channel_ready ? "Notifications available" : "Notification access required", "Check command history for playback"],
        ["On-demand recovery location", caps.location_permission_granted ? (caps.location_gps_enabled || caps.location_network_enabled ? "Provider enabled" : "Location services disabled") : "Permission required", "Requires device user approval"],
        ["Push wake", caps.fcm_token_registered ? "Device token registered" : "Token unavailable", "Confirm delivery with a background device check"],
        ["Managed Google Play / AMAPI", caps.amapi_linked ? "Connection reported" : "Provider authorization required", "Managed app installs require an EMM link"],
      ]
    : [["Device capabilities", "Awaiting device report", "Enroll the device and wait for its first check-in"]];

  async function requestRecovery(sync = false) {
    if (!client || commandBusy || !owner || released) return;
    setCommandBusy(true);
    setFeedback("");
    try {
      const result = sync
        ? await client.rpc("push_console", { p_shop: shop, p_request: loanId })
        : await client.rpc("issue_device_control_command", { p_shop: shop, p_loan: loanId, p_action: recoveryAction, p_reason: reason.trim() });
      if (result.error) {
        setFeedback(result.error.code === "42501" ? "An authorized company owner with MFA is required." : result.error.message);
        return;
      }
      setFeedback(sync ? "Device check-in requested. Waiting for a response." : "Command queued. Waiting for the device.");
      if (!sync) {
        setReason("");
        setTab(recoveryAction === "locate_device" ? "location" : "commands");
      }
      await load();
    } catch {
      setFeedback("Could not confirm the request. Refresh status before retrying.");
    } finally {
      setCommandBusy(false);
    }
  }

  return (
    <section className="mdm-card asset-recovery-panel" aria-label="Corporate asset details">
      <div className="mdm-card-head">
        <div>
          <h3>
            {data.device.brand ? `${data.device.brand} ` : ""}{data.device.model} ({data.asset_ref})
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
      {error && <div className="mdm-banner is-error" role="status">{error} Last received details are shown.</div>}
      {owner && !released && (
        <form className="asset-recovery-form" onSubmit={(event) => { event.preventDefault(); void requestRecovery(); }}>
          <div className="asset-recovery-fields">
            <label className="mdm-field">Recovery action
              <select value={recoveryAction} onChange={(event) => setRecoveryAction(event.target.value)}>
                <option value="ring_phone">Ring device</option>
                <option value="stop_ring">Stop ring</option>
                <option value="locate_device">Request location</option>
                <option value="restore_access">Restore access</option>
              </select>
            </label>
            <label className="mdm-field">Recovery reason
              <input value={reason} onChange={(event) => setReason(event.target.value)} minLength={3} maxLength={500} required />
            </label>
          </div>
          <div className="asset-recovery-actions">
            <Button type="submit" variant="brand" disabled={commandBusy || reason.trim().length < 3}>Request recovery</Button>
            <Button variant="outline" disabled={commandBusy || !caps?.fcm_token_registered} onClick={() => void requestRecovery(true)}>Request device check-in</Button>
          </div>
        </form>
      )}
      {feedback && <p role="status">{feedback}</p>}

      <Tabs<AssetTab> id={tabsId} active={tab} onChange={setTab} label="Asset detail tabs" variant="underline" className="asset-recovery-tabs"
        items={[
          { key: "overview", label: "Overview" },
          { key: "location", label: "Location" },
          { key: "device", label: "Device health" },
          { key: "assignments", label: "Assignments", count: data.assignments.length },
          { key: "capabilities", label: "Capabilities" },
          { key: "commands", label: "Commands", count: data.commands.length },
          { key: "audit", label: "Audit", count: data.audit_history.length },
        ]}
      />

      <TabPanel tabsId={tabsId} tabKey={tab} active>


      {tab === "overview" && (
        <div className="mdm-details-grid">
          <div className="mdm-detail-item"><span>Availability</span><strong>{avail.label}</strong></div>
          <div className="mdm-detail-item"><span>Company / Branch</span><strong>{data.company_name} · {data.branch || "Unassigned"}</strong></div>
          <div className="mdm-detail-item"><span>Enrollment</span><strong>{data.enrollment_status.replaceAll("_", " ")}</strong></div>
          <div className="mdm-detail-item"><span>Reported management state</span><strong>{data.availability.applied_state || "Unconfirmed"}</strong></div>
          <div className="mdm-detail-item"><span>Last Communication</span><strong>{data.availability.last_communication_at ? formatDateTimeIST(data.availability.last_communication_at) : "Never"}</strong></div>
          {push && <div className="mdm-detail-item"><span>Latest push attempt</span><strong>{push.synced_at ? "Device checked in" : push.state.replaceAll("_", " ")}{push.error_code && ` · ${push.error_code}`} · {formatDateTimeIST(push.requested)}</strong></div>}
          <div className="mdm-detail-item"><span>Battery / Network</span><strong>{data.availability.battery_pct ?? "—"}% · {data.availability.network_type || "unknown"}</strong></div>
          <div className="mdm-detail-item"><span>Serial / IMEI</span><strong>••••{data.device.serial_tail}{data.device.imei1_tail ? ` / ••••${data.device.imei1_tail}` : ""}</strong></div>
          <div className="mdm-detail-item"><span>Active Recovery</span><strong>{openIncident ? `${openIncident.incident_type.toUpperCase()} (${formatDateTimeIST(openIncident.reported_at)})` : "None"}</strong></div>
        </div>
      )}

      {tab === "location" && (
        <div className="mdm-stack">
          {recentLocate && locateStatus && <p role="status">
            {COMMAND_STATUS_LABELS[locateStatus]}
            {recentLocate.failed_reason && ` · ${recentLocate.failed_reason}`}
            {recentLocate.verification_detail && !recentLocate.failed_reason && ` · ${recentLocate.verification_detail}`}
            {recentLocate.expires_at && ["queued", "delivered", "executing", "user_interaction_required"].includes(locateStatus) && ` · Expires ${formatDateTimeIST(recentLocate.expires_at)}`}
          </p>}
          {location ? (
            <div className="mdm-details-grid">
              <div className="mdm-detail-item"><span>Coordinates</span><strong>{location.lat.toFixed(5)}, {location.lng.toFixed(5)}</strong></div>
              <div className="mdm-detail-item"><span>Freshness</span><strong>{matchesCurrentRequest ? "Current request received" : "Last known location"} · {Math.floor(location.age_seconds / 60)}m old</strong></div>
              <div className="mdm-detail-item"><span>Accuracy / Source</span><strong>{location.accuracy_m === null ? "Accuracy unavailable" : `±${Math.round(location.accuracy_m)}m`} · {location.source}</strong></div>
              <div className="mdm-detail-item"><span>Recorded</span><strong>{formatDateTimeIST(location.recorded_at)}</strong></div>
              <div className="mdm-detail-item"><span>Purpose / Audit</span><strong>{location.recovery_purpose || "Recovery check"}</strong></div>
              <a className="outline asset-map-link" href={`https://maps.google.com/?q=${location.lat},${location.lng}`} target="_blank" rel="noopener noreferrer">Open in Google Maps</a>
              {location.requested_by && <div className="mdm-detail-item"><span>Requester account ID</span><strong>{location.requested_by}</strong></div>}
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
        <DataGrid
          name="Asset commands"
          items={data.commands.map((command) => ({
            ...command,
            displayStatus: normalizeCommandStatus(command.status, { lifecycleState: command.lifecycle_state }),
          }))}
          emptyTitle="No commands recorded"
          emptyDescription="Recovery and management requests for this asset will appear here."
          columns={[
            { label: "Command", value: (command) => command.command_type.replaceAll("_", " ") },
            {
              label: "Status",
              value: (command) => COMMAND_STATUS_LABELS[command.displayStatus],
              render: (command) => (
                <Badge tone={command.displayStatus === "verified" ? "success" : ["failed", "expired"].includes(command.displayStatus) ? "danger" : "neutral"}>
                  {COMMAND_STATUS_LABELS[command.displayStatus]}
                </Badge>
              ),
            },
            { label: "Queued", value: (command) => command.queued_at, render: (command) => formatDateTimeIST(command.queued_at) },
            { label: "Delivered", value: (command) => command.delivered_at ?? "", render: (command) => formatDateTimeIST(command.delivered_at) },
            { label: "Executed", value: (command) => command.executed_at ?? "", render: (command) => formatDateTimeIST(command.executed_at) },
            { label: "Verified", value: (command) => command.verified_at ?? "", render: (command) => formatDateTimeIST(command.verified_at) },
            { label: "Detail", value: (command) => command.failed_reason || (command.displayStatus === "expired" ? "Device did not complete the request before expiry" : command.verification_detail) || "—" },
            { label: "Requester account ID", value: (command) => command.requested_by || "—" },
          ]}
        />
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
      </TabPanel>
    </section>
  );
}
