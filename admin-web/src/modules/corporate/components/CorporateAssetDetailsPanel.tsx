import { useCallback, useEffect, useId, useMemo, useState } from "react";
import { CorporateRecoveryPolicyPanel } from "./CorporateRecoveryPolicyPanel";
import {
  AlertTriangle,
  ExternalLink,
  MapPin,
  Radio,
  RefreshCw,
  ShieldAlert,
  Smartphone,
} from "lucide-react";
import {
  AlertBanner,
  Badge,
  Button,
  DataGrid,
  EmptyState,
  ErrorState,
  LoadingIndicator,
  StatusBadge,
  TabPanel,
  Tabs,
  type Tone,
} from "../../../design-system";
import { formatDateTimeIST } from "../../../design-system/utilities/format";
import { connect } from "../../../shared/lib/hosted";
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
  latest_push: {
    state: string;
    requested: string;
    synced_at: string | null;
    error_code: string | null;
  } | null;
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

function availabilityTone(status: string): Tone {
  if (/online/i.test(status)) return "success";
  if (/stale/i.test(status)) return "warning";
  return "danger";
}

export function CorporateAssetDetailsPanel({
  shop,
  loanId,
  revision,
  owner,
  offlineReviewHours = 48,
}: {
  shop: string;
  loanId: string;
  revision?: number;
  owner: boolean;
  offlineReviewHours?: number;
}) {
  const client = useMemo(() => connect(), []);
  const tabsId = useId();
  const [data, setData] = useState<AssetDetailsData | null>(null);
  const [tab, setTab] = useState<AssetTab>("overview");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [recoveryAction, setRecoveryAction] = useState("ring_phone");
  const [reason, setReason] = useState("");
  const [commandBusy, setCommandBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: Tone; text: string } | null>(
    null,
  );

  const load = useCallback(
    async (signal?: AbortSignal) => {
      if (!client || !shop || !loanId) return;
      if (!signal) setLoading(true);
      try {
        const request = client.rpc("corporate_asset_details", {
          p_shop: shop,
          p_loan: loanId,
        });
        const { data: res, error: rpcErr } = await (signal
          ? request.abortSignal(signal)
          : request);
        if (signal?.aborted) return;
        if (rpcErr) throw rpcErr;
        setData(res as AssetDetailsData);
        setError("");
      } catch (err) {
        if (!signal?.aborted) {
          setError(
            err instanceof Error
              ? err.message
              : "Could not refresh asset details.",
          );
        }
      } finally {
        setLoading(false);
      }
    },
    [client, shop, loanId],
  );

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
  if (!data) {
    return error ? (
      <ErrorState
        title="Asset details unavailable"
        description={error}
        onRetry={() => void load()}
      />
    ) : (
      <section className="mdm-card">
        <LoadingIndicator label="Loading asset details…" />
      </section>
    );
  }

  const avail = deriveDeviceAvailability(data.availability.last_communication_at);
  const openIncident = data.recovery_incidents.find((r) => r.status === "open");
  const caps = data.capabilities;
  const released = data.release_status === "confirmed";
  const push = data.latest_push;
  const recentLocate = data.commands.find(
    (command) => command.command_type === "LOCATE_DEVICE",
  );
  const locateStatus =
    recentLocate &&
    normalizeCommandStatus(recentLocate.status, {
      lifecycleState: recentLocate.lifecycle_state,
    });
  const location = data.latest_location;
  const matchesCurrentRequest =
    location &&
    recentLocate &&
    location.command_id === recentLocate.id &&
    locateStatus === "verified" &&
    location.is_fresh;

  const capabilityRows: Array<[string, string, Tone, string]> = caps
    ? [
      [
        "Device Owner enrollment",
        caps.device_owner_active ? "Reported active" : "Inactive",
        caps.device_owner_active ? "success" : "danger",
        "Reported by the device",
      ],
      [
        "Full Lock Task",
        caps.lock_task_permitted
          ? "Permitted by Android"
          : "Permission unconfirmed",
        caps.lock_task_permitted ? "success" : "warning",
        "Check command history for execution",
      ],
      [
        "Remote factory wipe",
        caps.wipe_supported ? "Device capability reported" : "Unavailable",
        caps.wipe_supported ? "info" : "neutral",
        "Requires separate authorization and hardware acceptance",
      ],
      [
        "Lost-device alert ring",
        caps.ring_notifications_enabled && caps.ring_alarm_channel_ready
          ? "Notifications available"
          : "Notification access required",
        caps.ring_notifications_enabled && caps.ring_alarm_channel_ready
          ? "success"
          : "warning",
        "Check command history for playback",
      ],
      [
        "On-demand recovery location",
        caps.location_permission_granted
          ? caps.location_gps_enabled || caps.location_network_enabled
            ? "Provider enabled"
            : "Location services disabled"
          : "Permission required",
        caps.location_permission_granted &&
          (caps.location_gps_enabled || caps.location_network_enabled)
          ? "success"
          : "warning",
        "Requires device user approval",
      ],
      [
        "Push wake",
        caps.fcm_token_registered
          ? "Device token registered"
          : "Token unavailable",
        caps.fcm_token_registered ? "success" : "warning",
        "Confirm delivery with a background device check",
      ],
      [
        "Managed Google Play / AMAPI",
        caps.amapi_linked
          ? "Connection reported"
          : "Provider authorization required",
        caps.amapi_linked ? "success" : "neutral",
        "Managed app installs require an EMM link",
      ],
    ]
    : [
      [
        "Device capabilities",
        "Awaiting device report",
        "neutral",
        "Enroll the device and wait for its first check-in",
      ],
    ];

  async function requestRecovery(sync = false) {
    if (!client || commandBusy || !owner || released) return;
    setCommandBusy(true);
    setFeedback(null);
    try {
      const result = sync
        ? await client.rpc("push_console", { p_shop: shop, p_request: loanId })
        : await client.rpc("issue_device_control_command", {
          p_shop: shop,
          p_loan: loanId,
          p_action: recoveryAction,
          p_reason: reason.trim(),
        });
      if (result.error) {
        setFeedback({
          tone: "danger",
          text:
            result.error.code === "42501"
              ? "An authorized company owner with MFA is required."
              : result.error.message,
        });
        return;
      }
      setFeedback({
        tone: "success",
        text: sync
          ? "Device check-in requested. Waiting for a response."
          : "Command queued. Waiting for the device.",
      });
      if (!sync) {
        setReason("");
        setTab(recoveryAction === "locate_device" ? "location" : "commands");
      }
      await load();
    } catch {
      setFeedback({
        tone: "danger",
        text: "Could not confirm the request. Refresh status before retrying.",
      });
    } finally {
      setCommandBusy(false);
    }
  }

  return (
    <section
      className="mdm-card asset-recovery-panel"
      aria-label="Corporate asset details"
    >
      <div className="mdm-card-head">
        <div>
          <h3>
            {data.device.brand ? `${data.device.brand} ` : ""}
            {data.device.model}{" "}
            <span className="ds-mono">({data.asset_ref})</span>
          </h3>
          <div className="mdm-card-meta-row">
            <span>
              Device User: <strong>{data.device_user.name}</strong>
              {data.device_user.employee_code
                ? ` (${data.device_user.employee_code})`
                : ""}
            </span>
            <Badge tone={availabilityTone(avail.label)} dot>
              {avail.label}
            </Badge>
            {openIncident && (
              <Badge
                tone="danger"
                icon={<AlertTriangle size={11} aria-hidden="true" />}
              >
                Lost / Theft Mode Active
              </Badge>
            )}
          </div>
        </div>
        <Button
          variant="outline"
          size="sm"
          loading={loading}
          leftIcon={<RefreshCw size={14} />}
          onClick={() => void load()}
        >
          Refresh
        </Button>
      </div>

      {error && (
        <AlertBanner tone="danger">
          {error} Last received details are shown.
        </AlertBanner>
      )}

      {owner && !released && (
        <form
          className="asset-recovery-form mdm-card mdm-card-nested"
          onSubmit={(event) => {
            event.preventDefault();
            void requestRecovery();
          }}
        >
          <div className="asset-recovery-fields">
            <label className="mdm-field">
              Recovery action
              <select
                className="ds-select"
                value={recoveryAction}
                onChange={(event) => setRecoveryAction(event.target.value)}
              >
                <option value="ring_phone">Ring device</option>
                <option value="stop_ring">Stop ring</option>
                <option value="locate_device">Request location</option>
                <option value="restore_access">Restore access</option>
              </select>
            </label>
            <label className="mdm-field">
              Recovery reason
              <input
                className="ds-input"
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                minLength={3}
                maxLength={500}
                placeholder="Audit reason for command"
                required
              />
            </label>
          </div>
          <div className="asset-recovery-actions">
            <Button
              type="submit"
              variant="brand"
              size="sm"
              loading={commandBusy}
              disabled={reason.trim().length < 3}
              leftIcon={<ShieldAlert size={14} />}
            >
              Request recovery
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={commandBusy || !caps?.fcm_token_registered}
              leftIcon={<Radio size={14} />}
              onClick={() => void requestRecovery(true)}
            >
              Request device check-in
            </Button>
          </div>
        </form>
      )}

      {feedback && (
        <AlertBanner tone={feedback.tone}>{feedback.text}</AlertBanner>
      )}

      <Tabs<AssetTab>
        id={tabsId}
        active={tab}
        onChange={setTab}
        label="Asset detail tabs"
        variant="underline"
        className="asset-recovery-tabs"
        items={[
          { key: "overview", label: "Overview" },
          { key: "location", label: "Location" },
          { key: "device", label: "Device health" },
          {
            key: "assignments",
            label: "Assignments",
            count: data.assignments.length,
          },
          { key: "capabilities", label: "Capabilities" },
          { key: "commands", label: "Commands", count: data.commands.length },
          { key: "audit", label: "Audit", count: data.audit_history.length },
        ]}
      />

      <TabPanel tabsId={tabsId} tabKey={tab} active className="mdm-stack">
        {tab === "overview" && (
          <div className="mdm-details-grid">
            <div className="mdm-detail-item">
              <span>Availability</span>
              <strong>{avail.label}</strong>
            </div>
            <div className="mdm-detail-item">
              <span>Company / Branch</span>
              <strong>
                {data.company_name} · {data.branch || "Unassigned"}
              </strong>
            </div>
            <div className="mdm-detail-item">
              <span>Enrollment</span>
              <strong>{data.enrollment_status.replaceAll("_", " ")}</strong>
            </div>
            <div className="mdm-detail-item">
              <span>Reported management state</span>
              <strong>{data.availability.applied_state || "Unconfirmed"}</strong>
            </div>
            <div className="mdm-detail-item">
              <span>Last Communication</span>
              <strong>
                {data.availability.last_communication_at
                  ? formatDateTimeIST(data.availability.last_communication_at)
                  : "Never"}
              </strong>
            </div>
            {push && (
              <div className="mdm-detail-item">
                <span>Latest push attempt</span>
                <strong>
                  {push.synced_at
                    ? "Device checked in"
                    : push.state.replaceAll("_", " ")}
                  {push.error_code && ` · ${push.error_code}`} ·{" "}
                  {formatDateTimeIST(push.requested)}
                </strong>
              </div>
            )}
            <div className="mdm-detail-item">
              <span>Battery / Network</span>
              <strong>
                {data.availability.battery_pct ?? "—"}% ·{" "}
                {data.availability.network_type || "unknown"}
              </strong>
            </div>
            <div className="mdm-detail-item">
              <span>Serial / IMEI</span>
              <strong className="ds-mono">
                ••••{data.device.serial_tail}
                {data.device.imei1_tail
                  ? ` / ••••${data.device.imei1_tail}`
                  : ""}
              </strong>
            </div>
            <div
              className="mdm-detail-item"
              data-tone={openIncident ? "danger" : undefined}
            >
              <span>Active Recovery</span>
              <strong>
                {openIncident
                  ? `${openIncident.incident_type.toUpperCase()} (${formatDateTimeIST(openIncident.reported_at)})`
                  : "None"}
              </strong>
            </div>
          </div>
        )}

        {tab === "location" && (
          <div className="mdm-stack">
            {recentLocate && locateStatus && (
              <AlertBanner
                tone={
                  locateStatus === "verified"
                    ? "success"
                    : ["failed", "expired"].includes(locateStatus)
                      ? "danger"
                      : "info"
                }
              >
                <strong>{COMMAND_STATUS_LABELS[locateStatus]}</strong>
                {recentLocate.failed_reason && ` · ${recentLocate.failed_reason}`}
                {recentLocate.verification_detail &&
                  !recentLocate.failed_reason &&
                  ` · ${recentLocate.verification_detail}`}
                {recentLocate.expires_at &&
                  [
                    "queued",
                    "delivered",
                    "executing",
                    "user_interaction_required",
                  ].includes(locateStatus) &&
                  ` · Expires ${formatDateTimeIST(recentLocate.expires_at)}`}
              </AlertBanner>
            )}
            {location ? (
              <>
                <div className="mdm-details-grid">
                  <div className="mdm-detail-item">
                    <span>Coordinates</span>
                    <strong className="ds-mono">
                      {location.lat.toFixed(5)}, {location.lng.toFixed(5)}
                    </strong>
                  </div>
                  <div
                    className="mdm-detail-item"
                    data-tone={matchesCurrentRequest ? "success" : undefined}
                  >
                    <span>Freshness</span>
                    <strong>
                      {matchesCurrentRequest
                        ? "Current request received"
                        : "Last known location"}{" "}
                      · {Math.floor(location.age_seconds / 60)}m old
                    </strong>
                  </div>
                  <div className="mdm-detail-item">
                    <span>Accuracy / Source</span>
                    <strong>
                      {location.accuracy_m === null
                        ? "Accuracy unavailable"
                        : `±${Math.round(location.accuracy_m)}m`}{" "}
                      · {location.source}
                    </strong>
                  </div>
                  <div className="mdm-detail-item">
                    <span>Recorded</span>
                    <strong>{formatDateTimeIST(location.recorded_at)}</strong>
                  </div>
                  <div className="mdm-detail-item">
                    <span>Purpose / Audit</span>
                    <strong>
                      {location.recovery_purpose || "Recovery check"}
                    </strong>
                  </div>
                  {location.requested_by && (
                    <div className="mdm-detail-item">
                      <span>Requester account ID</span>
                      <strong className="ds-mono">{location.requested_by}</strong>
                    </div>
                  )}
                </div>
                <a
                  className="ds-btn ds-btn-outline ds-btn-sm asset-map-link"
                  href={`https://maps.google.com/?q=${location.lat},${location.lng}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <ExternalLink size={14} aria-hidden="true" />
                  <span>Open in Google Maps</span>
                </a>
              </>
            ) : (
              <EmptyState
                icon={<MapPin size={20} />}
                title="No location reported yet"
                description="No recovery or opt-in location has been reported for this asset."
              />
            )}
          </div>
        )}

        {tab === "device" &&
          (data.latest_health ? (
            <div className="mdm-details-grid">
              <div className="mdm-detail-item">
                <span>Hardware</span>
                <strong>
                  {data.latest_health.manufacturer} {data.latest_health.model}
                </strong>
              </div>
              <div className="mdm-detail-item">
                <span>Android / Patch</span>
                <strong>
                  {data.latest_health.android_version} ·{" "}
                  {data.latest_health.security_patch || "—"}
                </strong>
              </div>
              <div
                className="mdm-detail-item"
                data-tone={
                  data.latest_health.screen_lock_compliant
                    ? "success"
                    : "danger"
                }
              >
                <span>Screen Lock</span>
                <strong>
                  {data.latest_health.screen_lock_compliant
                    ? "Compliant"
                    : "Action required"}
                </strong>
              </div>
              <div
                className="mdm-detail-item"
                data-tone={
                  data.latest_health.encryption_compliant
                    ? "success"
                    : undefined
                }
              >
                <span>Encryption</span>
                <strong>
                  {data.latest_health.encryption_compliant
                    ? "Encrypted"
                    : "Unverified"}
                </strong>
              </div>
              <div className="mdm-detail-item">
                <span>Storage Free</span>
                <strong>
                  {data.latest_health.storage_available_mb ?? "—"} /{" "}
                  {data.latest_health.storage_total_mb ?? "—"} MB
                </strong>
              </div>
              <div className="mdm-detail-item">
                <span>App Version</span>
                <strong className="ds-mono">
                  {data.availability.app_version || "—"}
                </strong>
              </div>
            </div>
          ) : (
            <EmptyState
              icon={<Smartphone size={20} />}
              title="Awaiting device health telemetry"
              description="Hardware, encryption, and storage details appear after the handset's next sync."
            />
          ))}

        {tab === "assignments" &&
          (data.assignments.length === 0 ? (
            <EmptyState
              title="No assignment records"
              description="Employee handover and return history will appear here."
            />
          ) : (
            <div className="mdm-table-wrap">
              <table className="mdm-table">
                <thead>
                  <tr>
                    <th>Device User</th>
                    <th>Code</th>
                    <th>Department</th>
                    <th>Assigned</th>
                    <th>Status</th>
                    <th>Note</th>
                  </tr>
                </thead>
                <tbody>
                  {data.assignments.map((a) => (
                    <tr key={a.id}>
                      <td>
                        <strong>{a.employee_name}</strong>
                      </td>
                      <td>
                        <span className="ds-mono">{a.employee_code}</span>
                      </td>
                      <td>{a.department || "—"}</td>
                      <td className="ds-numeric">
                        {formatDateTimeIST(a.assigned_at)}
                      </td>
                      <td>
                        {a.returned_at ? (
                          <StatusBadge
                            status="Completed"
                            label={`Returned ${formatDateTimeIST(a.returned_at)}`}
                          />
                        ) : (
                          <StatusBadge status="Active" label="Active" />
                        )}
                      </td>
                      <td>{a.note || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}

        {tab === "capabilities" && (
          <>
          {owner && data.management_mode === "corporate_mdm" &&
            <CorporateRecoveryPolicyPanel shop={shop} loanId={loanId} released={released} />}
          {!released && avail.state !== "online" && (
            <AlertBanner tone="warning">{avail.ageMinutes !== null && avail.ageMinutes >= offlineReviewHours * 60
                ? "Offline – manual review due. " : "Management is not currently verified. "}
              A missing heartbeat does not prove a reset or tampering, and does not release this asset.</AlertBanner>
          )}
          <div className="mdm-table-wrap">
            <table className="mdm-table">
              <thead>
                <tr>
                  <th>Capability</th>
                  <th>Status</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {capabilityRows.map(([name, status, tone, note]) => (
                  <tr key={name}>
                    <td>
                      <strong>{name}</strong>
                    </td>
                    <td>
                      <Badge tone={tone} dot>
                        {status}
                      </Badge>
                    </td>
                    <td>{note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}

        {tab === "commands" && (
          <DataGrid
            name="Asset commands"
            items={data.commands.map((command) => ({
              ...command,
              displayStatus: normalizeCommandStatus(command.status, {
                lifecycleState: command.lifecycle_state,
              }),
            }))}
            emptyTitle="No commands recorded"
            emptyDescription="Recovery and management requests for this asset will appear here."
            columns={[
              {
                label: "Command",
                value: (command) => command.command_type.replaceAll("_", " "),
                priority: 1,
              },
              {
                label: "Status",
                value: (command) => COMMAND_STATUS_LABELS[command.displayStatus],
                render: (command) => (
                  <Badge
                    tone={
                      command.displayStatus === "verified"
                        ? "success"
                        : ["failed", "expired"].includes(command.displayStatus)
                          ? "danger"
                          : "info"
                    }
                    dot
                  >
                    {COMMAND_STATUS_LABELS[command.displayStatus]}
                  </Badge>
                ),
                priority: 1,
              },
              {
                label: "Queued",
                value: (command) => command.queued_at,
                render: (command) => formatDateTimeIST(command.queued_at),
                priority: 1,
              },
              {
                label: "Delivered",
                value: (command) => command.delivered_at ?? "",
                render: (command) => formatDateTimeIST(command.delivered_at),
                priority: 2,
              },
              {
                label: "Executed",
                value: (command) => command.executed_at ?? "",
                render: (command) => formatDateTimeIST(command.executed_at),
                priority: 2,
              },
              {
                label: "Verified",
                value: (command) => command.verified_at ?? "",
                render: (command) => formatDateTimeIST(command.verified_at),
                priority: 2,
              },
              {
                label: "Detail",
                value: (command) =>
                  command.failed_reason ||
                  (command.displayStatus === "expired"
                    ? "Device did not complete the request before expiry"
                    : command.verification_detail) ||
                  "—",
                priority: 2,
              },
              {
                label: "Requester",
                value: (command) => command.requested_by || "—",
                render: (command) => (
                  <span className="ds-mono">{command.requested_by || "—"}</span>
                ),
                priority: 3,
              },
            ]}
          />
        )}

        {tab === "audit" &&
          (data.audit_history.length === 0 ? (
            <EmptyState
              title="No audit history recorded"
              description="State transitions and administrative actions appear here."
            />
          ) : (
            <div className="mdm-table-wrap">
              <table className="mdm-table">
                <thead>
                  <tr>
                    <th>Action</th>
                    <th>Role</th>
                    <th>Transition</th>
                    <th>Time</th>
                  </tr>
                </thead>
                <tbody>
                  {data.audit_history.map((a) => (
                    <tr key={a.id}>
                      <td>
                        <strong>{a.action}</strong>
                      </td>
                      <td>
                        <Badge tone="neutral">{a.actor_role}</Badge>
                      </td>
                      <td>
                        {a.from_state || "—"} → {a.to_state || "—"}
                      </td>
                      <td className="ds-numeric">
                        {formatDateTimeIST(a.created_at)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
      </TabPanel>
    </section>
  );
}