import { useState } from "react";
import { Eye, EyeOff, RefreshCw, ShieldCheck, Unlink, X } from "lucide-react";
import type { DeviceCommand, FamilyDevice, FamilyGuardStore } from "../types";
import {
  CAPABILITY_LABELS,
  classifyLocationFreshness,
  COMMAND_STATE_LABELS,
  ENROLLMENT_LABELS,
  formatClock,
  formatMinutes,
  formatRelativeTime,
  ROLE_LABELS,
} from "../state";
import { Avatar } from "./Avatar";

interface DeviceDetailDrawerProps {
  device: FamilyDevice;
  store: FamilyGuardStore;
  onClose: () => void;
  onIssueCommand: (deviceId: string, type: DeviceCommand["commandType"], label: string) => void;
  onOpenControls: () => void;
  onOpenReleaseWizard: (device: FamilyDevice) => void;
}

type DrawerTab =
  | "overview"
  | "health"
  | "location"
  | "policies"
  | "usage"
  | "assistance"
  | "activity"
  | "release";

export function DeviceDetailDrawer({
  device,
  store,
  onClose,
  onIssueCommand,
  onOpenControls,
  onOpenReleaseWizard,
}: DeviceDetailDrawerProps) {
  const [tab, setTab] = useState<DrawerTab>("overview");
  const [revealId, setRevealId] = useState(false);

  const member = store.members.find((m) => m.id === device.memberId);
  const policy = store.policies[device.id];
  const appLimits = store.appLimits.filter((a) => a.deviceId === device.id);
  const location = store.locations.find((l) => l.memberId === device.memberId);
  const freshness = member ? classifyLocationFreshness(member, location) : null;
  const recentCommands = store.commands.filter((c) => c.deviceId === device.id).slice(0, 8);
  const isChild = member?.role === "child";

  return (
    <div
      className="fg-backdrop drawer"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Device profile for ${device.deviceName}`}
    >
      <div className="fg-drawer" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <Avatar
              initials={member?.initials ?? "FG"}
              name={member?.displayName ?? device.deviceName}
              highlight={isChild}
            />
            <div>
              <h2 style={{ margin: 0, fontSize: 18 }}>{device.deviceName}</h2>
              <div className="fg-meta">
                <span>{member?.displayName}</span>
                <span aria-hidden="true">·</span>
                <span>{member ? ROLE_LABELS[member.role] : "Member"}</span>
              </div>
            </div>
          </div>
          <button
            type="button"
            className="fg-btn fg-btn-ghost fg-btn-sm"
            onClick={onClose}
            aria-label="Close device profile"
          >
            <X size={18} />
          </button>
        </div>

        <div className="fg-tabs" role="tablist" aria-label="Device profile sections">
          {(
            [
              ["overview", "Overview"],
              ["health", "Health"],
              ["location", "Location"],
              ["policies", "Policies"],
              ["usage", "Usage"],
              ["assistance", "Assistance"],
              ["activity", "Activity"],
              ["release", "Release"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              className={`fg-tab ${tab === id ? "active" : ""}`}
              onClick={() => setTab(id)}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === "overview" && (
          <div className="fg-list">
            <div className="fg-row">
              <span className="fg-subtext" style={{ margin: 0 }}>Device model</span>
              <strong>{device.manufacturer} {device.model}</strong>
            </div>
            <div className="fg-row">
              <span className="fg-subtext" style={{ margin: 0 }}>Android version</span>
              <span className="fg-tabular">Android {device.androidVersion} (SDK {device.sdkLevel})</span>
            </div>
            <div className="fg-row">
              <span className="fg-subtext" style={{ margin: 0 }}>Masked identifier</span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <span className="fg-mono">
                  {revealId ? `ID-••••-${device.fullIdentifierLast8}` : device.maskedIdentifier}
                </span>
                <button
                  type="button"
                  className="fg-btn fg-btn-ghost fg-btn-sm"
                  style={{ height: 26, padding: "0 6px" }}
                  onClick={() => setRevealId((v) => !v)}
                  aria-label={revealId ? "Mask identifier" : "Reveal last 8 characters"}
                >
                  {revealId ? <EyeOff size={13} /> : <Eye size={13} />}
                </button>
              </span>
            </div>
            <div className="fg-row">
              <span className="fg-subtext" style={{ margin: 0 }}>Enrollment status</span>
              <strong>{ENROLLMENT_LABELS[device.enrollmentStatus]}</strong>
            </div>
            <div className="fg-row">
              <span className="fg-subtext" style={{ margin: 0 }}>Management model</span>
              <span>{device.managementModel === "supervised_child" ? "Supervised child" : "Voluntary companion"}</span>
            </div>
          </div>
        )}

        {tab === "health" && (
          <div className="fg-list">
            <div className="fg-row">
              <span className="fg-subtext" style={{ margin: 0 }}>Battery</span>
              <strong className={`fg-tabular ${device.batteryPct <= 20 ? "fg-state-danger" : ""}`}>
                {device.batteryPct}%{device.batteryCharging ? " · Charging" : ""}
              </strong>
            </div>
            <div className="fg-row">
              <span className="fg-subtext" style={{ margin: 0 }}>Connection</span>
              <span className="fg-state-text">
                {device.connectionStatus === "online" ? "Online" : device.connectionStatus === "stale" ? "Stale sync" : "Offline"}
              </span>
            </div>
            <div className="fg-row">
              <span className="fg-subtext" style={{ margin: 0 }}>Last successful sync</span>
              <span className="fg-tabular">
                {formatRelativeTime(device.lastSyncAt)} · {formatClock(device.lastSyncAt, store.personalization.timeFormat)}
              </span>
            </div>
            <div className="fg-row">
              <span className="fg-subtext" style={{ margin: 0 }}>Verified capabilities</span>
              <span className="fg-subtext" style={{ margin: 0 }}>
                {Object.values(device.capabilities).filter((c) => c === "confirmed" || c === "supported").length} supported
              </span>
            </div>
          </div>
        )}

        {tab === "location" && (
          <div className="fg-list">
            <div className="fg-row">
              <span className="fg-subtext" style={{ margin: 0 }}>Sharing state</span>
              <strong>{freshness?.label ?? "Unavailable"}</strong>
            </div>
            {location && member?.locationSharingEnabled ? (
              <>
                <div className="fg-row">
                  <span className="fg-subtext" style={{ margin: 0 }}>Place</span>
                  <span>{location.placeLabel}</span>
                </div>
                <div className="fg-row">
                  <span className="fg-subtext" style={{ margin: 0 }}>Coordinates</span>
                  <span className="fg-mono">{location.lat.toFixed(4)}, {location.lng.toFixed(4)}</span>
                </div>
                <div className="fg-row">
                  <span className="fg-subtext" style={{ margin: 0 }}>Accuracy</span>
                  <span className="fg-tabular">±{location.accuracyM} m</span>
                </div>
              </>
            ) : (
              <p className="fg-subtext">Location sharing is paused or unavailable. No hidden tracking is active.</p>
            )}
          </div>
        )}

        {tab === "policies" && (
          <div className="fg-list">
            {isChild && policy ? (
              <>
                <div className="fg-row">
                  <span>Daily limit</span>
                  <strong className="fg-tabular">{formatMinutes(policy.dailyLimitMinutes)}</strong>
                </div>
                <div className="fg-row">
                  <span>Bedtime mode</span>
                  <span>{policy.bedtimeEnabled ? "Enabled" : "Off"}</span>
                </div>
                <div className="fg-row">
                  <span>School mode</span>
                  <span>{policy.schoolModeEnabled ? "Enabled" : "Off"}</span>
                </div>
                <div className="fg-row">
                  <span>Safe browsing</span>
                  <span>{policy.safeBrowsingEnabled ? "Enabled" : "Off"}</span>
                </div>
                <div className="fg-row">
                  <span>Sync state (rev {policy.revision})</span>
                  <strong>{COMMAND_STATE_LABELS[policy.syncState]}</strong>
                </div>
                <div style={{ paddingTop: 12 }}>
                  <button type="button" className="fg-btn fg-btn-primary fg-btn-sm" onClick={onOpenControls}>
                    Edit policies
                  </button>
                </div>
              </>
            ) : (
              <p className="fg-subtext">
                Parental controls are never applied to voluntary adult family accounts.
              </p>
            )}
            <div style={{ borderTop: "1px solid var(--fg-border)", paddingTop: 10, marginTop: 8 }}>
              {(
                [
                  ["screenTime", "Screen time"],
                  ["appLimits", "App limits"],
                  ["webSafety", "Web safety"],
                  ["locationSharing", "Location sharing"],
                  ["ringDevice", "Ring device"],
                ] as const
              ).map(([k, lbl]) => (
                <div key={k} className="fg-row" style={{ padding: "6px 0" }}>
                  <span style={{ fontSize: 13 }}>{lbl}</span>
                  <span className="fg-subtext" style={{ margin: 0 }}>{CAPABILITY_LABELS[device.capabilities[k]]}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === "usage" && (
          <div className="fg-list">
            {isChild ? (
              appLimits.length ? (
                appLimits.map((a) => (
                  <div key={a.id} className="fg-row">
                    <div>
                      <div className="fg-row-title">{a.appName}</div>
                      <div className="fg-subtext">{a.category}</div>
                    </div>
                    <span className="fg-tabular">
                      {formatMinutes(a.usedMinutesToday)} / {formatMinutes(a.dailyLimitMinutes)}
                    </span>
                  </div>
                ))
              ) : (
                <p className="fg-subtext">No app usage reports synced from this device yet.</p>
              )
            ) : (
              <p className="fg-subtext">App usage tracking is disabled for adult voluntary accounts.</p>
            )}
          </div>
        )}

        {tab === "assistance" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <button
              type="button"
              className="fg-btn"
              onClick={() => onIssueCommand(device.id, "refresh_status", "Refresh status & battery")}
            >
              <RefreshCw size={15} /> Refresh device status
            </button>
            <button
              type="button"
              className="fg-btn"
              onClick={() =>
                onIssueCommand(
                  device.id,
                  device.ringing ? "stop_ring" : "ring",
                  device.ringing ? "Stop ringing" : "Ring device",
                )
              }
            >
              {device.ringing ? "Stop ringing" : "Ring device"}
            </button>
            <button
              type="button"
              className="fg-btn"
              onClick={() => onIssueCommand(device.id, "restore_normal_access", "Restore normal access")}
            >
              <ShieldCheck size={15} /> Restore normal access
            </button>
          </div>
        )}

        {tab === "activity" && (
          <div className="fg-list">
            {recentCommands.length === 0 ? (
              <p className="fg-subtext">No device commands recorded yet.</p>
            ) : (
              recentCommands.map((c) => (
                <div key={c.id} className="fg-row">
                  <div>
                    <div className="fg-row-title" style={{ fontSize: 13 }}>{c.label}</div>
                    <div className="fg-subtext fg-tabular">{formatRelativeTime(c.requestedAt)}</div>
                  </div>
                  <span className="fg-subtext" style={{ margin: 0 }}>{COMMAND_STATE_LABELS[c.state]}</span>
                </div>
              ))
            )}
          </div>
        )}

        {tab === "release" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <p className="fg-subtext" style={{ margin: 0 }}>
              Use the 8-step release wizard to restore normal access, revoke obsolete credentials, preserve historical
              family records, and allow normal Android app removal.
            </p>
            <button type="button" className="fg-btn fg-btn-danger" onClick={() => onOpenReleaseWizard(device)}>
              <Unlink size={15} /> Open 8-step release wizard
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
