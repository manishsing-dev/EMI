import { useMemo, useState, type FormEvent } from "react";
import { BellRing, LocateFixed, RefreshCw, ShieldCheck, Unlink } from "lucide-react";
import type {
  DeviceCommand,
  DevicePolicy,
  FamilyDevice,
  FamilyGuardStore,
  ScheduleProfile,
} from "../types";
import {
  canApplyChildControls,
  CAPABILITY_LABELS,
  COMMAND_STATE_LABELS,
  detectScheduleConflicts,
  formatMinutes,
  formatRelativeTime,
  ROLE_LABELS,
} from "../state";
import { Switch } from "./Switch";

interface ControlsViewProps {
  store: FamilyGuardStore;
  onUpdatePolicy: (deviceId: string, patch: Partial<DevicePolicy>) => void;
  onUpdateAppLimit: (appId: string, patch: { dailyLimitMinutes?: number; approved?: boolean; blockedDuringSchool?: boolean }) => void;
  onToggleSchedule: (scheduleId: string, enabled: boolean) => void;
  onAddSchedule: (schedule: Omit<ScheduleProfile, "id" | "familyId">) => void;
  onToggleWebRule: (ruleId: string, enabled: boolean) => void;
  onAddWebRule: (domain: string) => void;
  onIssueCommand: (deviceId: string, type: DeviceCommand["commandType"], label: string) => void;
  onOpenReleaseWizard: (device: FamilyDevice) => void;
}

type ControlsTab = "screen" | "schedules" | "web" | "capabilities" | "assistance";

export function ControlsView({
  store,
  onUpdatePolicy,
  onUpdateAppLimit,
  onToggleSchedule,
  onAddSchedule,
  onToggleWebRule,
  onAddWebRule,
  onIssueCommand,
  onOpenReleaseWizard,
}: ControlsViewProps) {
  const familyId = store.activeFamilyId;
  const members = store.members.filter((m) => m.familyId === familyId && !m.archivedAt);
  const devices = store.devices.filter((d) => d.familyId === familyId && !d.unlinkedAt);
  const memberById = new Map(members.map((m) => [m.id, m]));

  const [selectedDeviceId, setSelectedDeviceId] = useState<string>(
    devices.find((d) => d.managementModel === "supervised_child")?.id ?? devices[0]?.id ?? "",
  );
  const [tab, setTab] = useState<ControlsTab>("screen");
  const [newDomain, setNewDomain] = useState("");
  const [showAddSchedule, setShowAddSchedule] = useState(false);
  const [schedName, setSchedName] = useState("");
  const [schedStart, setSchedStart] = useState("19:00");
  const [schedEnd, setSchedEnd] = useState("20:30");

  const device = devices.find((d) => d.id === selectedDeviceId) ?? devices[0];
  const member = device ? memberById.get(device.memberId) : undefined;
  const isChildManaged = canApplyChildControls(member);
  const policy = device ? store.policies[device.id] : undefined;
  const appLimits = device ? store.appLimits.filter((a) => a.deviceId === device.id) : [];
  const schedules = store.schedules.filter((s) => s.familyId === familyId);
  const webRules = store.webRules.filter((r) => r.familyId === familyId);
  const scheduleConflicts = useMemo(() => detectScheduleConflicts(schedules), [schedules]);

  if (!device || !member) {
    return (
      <section className="fg-panel">
        <div className="fg-empty">No connected devices in this family yet.</div>
      </section>
    );
  }

  function handleAddDomain(e: FormEvent) {
    e.preventDefault();
    const clean = newDomain.trim().toLowerCase().replace(/^https?:\/\//, "").split("/")[0];
    if (!clean || !clean.includes(".")) return;
    onAddWebRule(clean);
    setNewDomain("");
  }

  function handleCreateSchedule(e: FormEvent) {
    e.preventDefault();
    if (!schedName.trim()) return;
    onAddSchedule({
      name: schedName.trim(),
      type: "custom",
      daysLabel: "Mon–Fri",
      startTime: schedStart,
      endTime: schedEnd,
      priority: 60,
      enabled: true,
      targetMemberIds: members.filter((m) => m.role === "child").map((m) => m.id),
    });
    setSchedName("");
    setShowAddSchedule(false);
  }

  return (
    <>
      {/* Device Picker & Mode Notice */}
      <section className="fg-panel fg-panel-tight">
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <div>
            <div className="fg-meta">
              <strong style={{ color: "var(--fg-ink)", fontSize: 15 }}>{device.deviceName}</strong>
              <span aria-hidden="true">·</span>
              <span>{ROLE_LABELS[member.role]}</span>
              <span aria-hidden="true">·</span>
              <span>{device.connectionStatus === "online" ? "Online" : device.connectionStatus === "stale" ? "Stale sync" : "Offline"}</span>
              <span aria-hidden="true">·</span>
              <span>Last sync {formatRelativeTime(device.lastSyncAt)}</span>
            </div>
            {policy && (
              <div className="fg-subtext">
                Policy revision {policy.revision} · Sync state:{" "}
                <strong className={policy.syncState === "applied" ? "fg-state-ok" : "fg-state-warn"}>
                  {COMMAND_STATE_LABELS[policy.syncState]}
                </strong>
                {policy.lastConfirmedAt ? ` · Confirmed ${formatRelativeTime(policy.lastConfirmedAt)}` : ""}
              </div>
            )}
          </div>
          <select
            className="fg-select"
            value={device.id}
            onChange={(e) => setSelectedDeviceId(e.target.value)}
            aria-label="Choose device to configure"
          >
            {devices.map((d) => {
              const owner = memberById.get(d.memberId);
              return (
                <option key={d.id} value={d.id}>
                  {d.deviceName} ({owner?.role === "child" ? "Child" : "Adult voluntary"})
                </option>
              );
            })}
          </select>
        </div>

        <div className="fg-tabs" style={{ marginTop: 14 }} role="tablist" aria-label="Device control sections">
          {(
            [
              ["screen", "Apps & limits"],
              ["schedules", "Smart schedules"],
              ["web", "Internet safety"],
              ["capabilities", "Capabilities"],
              ["assistance", "Assistance"],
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
      </section>

      {/* Guardrail: Never apply child controls to adult devices */}
      {!isChildManaged && (tab === "screen" || tab === "schedules" || tab === "web") && (
        <section className="fg-panel">
          <div className="fg-banner gold">
            <div>
              <strong>Adult voluntary account — parental controls disabled</strong>
              <p className="fg-subtext" style={{ marginTop: 4 }}>
                Family Guard never applies screen-time limits, app restrictions, or web filtering to adult family members.
                Use the <strong>Assistance</strong> tab for voluntary Find/Ring or device status checks.
              </p>
            </div>
            <button type="button" className="fg-btn fg-btn-sm" onClick={() => setTab("assistance")}>
              Open assistance
            </button>
          </div>
        </section>
      )}

      {/* Tab 1: Apps & Screen Time Limits */}
      {tab === "screen" && isChildManaged && policy && (
        <div className="fg-grid-asymmetric">
          <section className="fg-panel">
            <div className="fg-panel-head">
              <div>
                <h3>Daily screen time limit</h3>
                <p className="fg-subtext">
                  Used today: <strong className="fg-tabular">{formatMinutes(device.usedMinutesToday)}</strong> of{" "}
                  <strong className="fg-tabular">{formatMinutes(policy.dailyLimitMinutes)}</strong>
                </p>
              </div>
              <span className="fg-state-text fg-state-gold fg-tabular">
                {formatMinutes(policy.dailyLimitMinutes)} / day
              </span>
            </div>
            <div className="fg-progress" style={{ marginBottom: 12 }}>
              <div
                className={`fg-progress-fill ${
                  device.usedMinutesToday >= policy.dailyLimitMinutes
                    ? "danger"
                    : device.usedMinutesToday >= policy.dailyLimitMinutes * 0.8
                      ? "warn"
                      : ""
                }`}
                style={{
                  width: `${Math.min(100, Math.round((device.usedMinutesToday / Math.max(1, policy.dailyLimitMinutes)) * 100))}%`,
                }}
              />
            </div>
            <input
              type="range"
              min={30}
              max={480}
              step={15}
              value={policy.dailyLimitMinutes}
              onChange={(e) => onUpdatePolicy(device.id, { dailyLimitMinutes: Number(e.target.value) })}
              className="fg-range"
              aria-label="Daily screen time limit in minutes"
            />
            <div className="fg-meta" style={{ justifyContent: "space-between", marginTop: 4 }}>
              <span>30m</span>
              <span>8h</span>
            </div>

            <div className="fg-list" style={{ marginTop: 18 }}>
              {(
                [
                  ["bedtimeEnabled", "Bedtime mode", "Pause entertainment apps overnight while keeping calls & SOS active."],
                  ["schoolModeEnabled", "School mode", "Allow educational & essential apps during school schedule."],
                  ["studyModeEnabled", "Study mode", "Limit distractions during homework hours."],
                  ["focusModeEnabled", "Focus mode", "Temporary quiet period with emergency access preserved."],
                  ["installApprovalRequired", "App installation approval", "Require guardian review before installing new apps."],
                  ["purchaseApprovalRequired", "Purchase approval", "Require guardian sign-off for in-app purchases."],
                ] as const
              ).map(([key, label, desc]) => (
                <div key={key} className="fg-row">
                  <div>
                    <div className="fg-row-title">{label}</div>
                    <div className="fg-subtext">{desc}</div>
                  </div>
                  <Switch
                    checked={policy[key]}
                    onChange={(next) => onUpdatePolicy(device.id, { [key]: next })}
                    label={label}
                  />
                </div>
              ))}
            </div>
          </section>

          <section className="fg-panel">
            <div className="fg-panel-head">
              <div>
                <h3>Per-app usage limits</h3>
                <p className="fg-subtext">Age-appropriate controls with transparent child feedback.</p>
              </div>
            </div>
            <div className="fg-list">
              {appLimits.map((app) => (
                <div key={app.id} className="fg-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 8 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                    <div>
                      <div className="fg-row-title">{app.appName}</div>
                      <div className="fg-subtext">
                        {app.category} · {formatMinutes(app.usedMinutesToday)} used of {formatMinutes(app.dailyLimitMinutes)}
                      </div>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <select
                        className="fg-select"
                        style={{ height: 30, fontSize: 12 }}
                        value={app.dailyLimitMinutes}
                        onChange={(e) => onUpdateAppLimit(app.id, { dailyLimitMinutes: Number(e.target.value) })}
                        aria-label={`Limit for ${app.appName}`}
                      >
                        {[15, 30, 45, 60, 90, 120].map((m) => (
                          <option key={m} value={m}>{formatMinutes(m)}</option>
                        ))}
                      </select>
                      <Switch
                        checked={app.approved}
                        onChange={(v) => onUpdateAppLimit(app.id, { approved: v })}
                        label={`Allow ${app.appName}`}
                      />
                    </div>
                  </div>
                  <div className="fg-progress">
                    <div
                      className={`fg-progress-fill ${app.usedMinutesToday >= app.dailyLimitMinutes ? "warn" : ""}`}
                      style={{
                        width: `${Math.min(100, Math.round((app.usedMinutesToday / Math.max(1, app.dailyLimitMinutes)) * 100))}%`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* Tab 2: Smart Parental Schedules */}
      {tab === "schedules" && isChildManaged && (
        <section className="fg-panel">
          <div className="fg-panel-head">
            <div>
              <h3>Smart parental schedules</h3>
              <p className="fg-subtext">Reusable routines for school, homework, bedtime, weekends, and holidays.</p>
            </div>
            <button type="button" className="fg-btn fg-btn-sm fg-btn-primary" onClick={() => setShowAddSchedule((v) => !v)}>
              Add schedule
            </button>
          </div>

          {scheduleConflicts.length > 0 && (
            <div className="fg-banner warn" style={{ marginBottom: 14 }}>
              <div>
                <strong>Overlap detected</strong>
                <div className="fg-subtext">{scheduleConflicts.join(" · ")}</div>
              </div>
            </div>
          )}

          {showAddSchedule && (
            <form onSubmit={handleCreateSchedule} className="fg-toolbar" style={{ marginBottom: 16 }}>
              <input
                type="text"
                className="fg-input"
                placeholder="Schedule name (e.g. Music practice)"
                value={schedName}
                onChange={(e) => setSchedName(e.target.value)}
                required
              />
              <input type="time" className="fg-input" value={schedStart} onChange={(e) => setSchedStart(e.target.value)} aria-label="Start time" />
              <input type="time" className="fg-input" value={schedEnd} onChange={(e) => setSchedEnd(e.target.value)} aria-label="End time" />
              <button type="submit" className="fg-btn fg-btn-sm fg-btn-gold">Save</button>
              <button type="button" className="fg-btn fg-btn-sm" onClick={() => setShowAddSchedule(false)}>Cancel</button>
            </form>
          )}

          <div className="fg-list">
            {schedules.map((s) => (
              <div key={s.id} className="fg-row">
                <div>
                  <div className="fg-row-title">{s.name}</div>
                  <div className="fg-meta fg-tabular">
                    <span>{s.daysLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span>{s.startTime} – {s.endTime}</span>
                    <span aria-hidden="true">·</span>
                    <span>Priority {s.priority}</span>
                    <span aria-hidden="true">·</span>
                    <span>Emergency calls always allowed</span>
                  </div>
                </div>
                <Switch
                  checked={s.enabled}
                  onChange={(v) => onToggleSchedule(s.id, v)}
                  label={`Toggle ${s.name}`}
                />
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Tab 3: Internet Safety */}
      {tab === "web" && isChildManaged && policy && (
        <section className="fg-panel">
          <div className="fg-panel-head">
            <div>
              <h3>Internet safety &amp; content filtering</h3>
              <p className="fg-subtext">
                Uses supported platform safe-browsing rules. Never intercepts private messages or passwords.
              </p>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span className="fg-subtext" style={{ margin: 0 }}>Safe browsing</span>
              <Switch
                checked={policy.safeBrowsingEnabled}
                onChange={(v) => onUpdatePolicy(device.id, { safeBrowsingEnabled: v })}
                label="Enable safe browsing"
              />
            </div>
          </div>

          <form onSubmit={handleAddDomain} className="fg-toolbar" style={{ marginBottom: 16 }}>
            <input
              type="text"
              className="fg-input fg-search"
              placeholder="Approve a website domain (e.g. ncert.nic.in)"
              value={newDomain}
              onChange={(e) => setNewDomain(e.target.value)}
            />
            <button type="submit" className="fg-btn fg-btn-sm fg-btn-primary">Approve domain</button>
          </form>

          <div className="fg-list">
            {webRules.map((rule) => (
              <div key={rule.id} className="fg-row">
                <div>
                  <div className="fg-row-title">{rule.label}</div>
                  <div className="fg-subtext fg-mono">
                    {rule.ruleType.replace("_", " ")} · {rule.target}
                  </div>
                </div>
                <Switch
                  checked={rule.enabled}
                  onChange={(v) => onToggleWebRule(rule.id, v)}
                  label={`Toggle rule ${rule.label}`}
                />
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Tab 4: Device Capability & Policy Centre */}
      {tab === "capabilities" && (
        <section className="fg-panel">
          <div className="fg-panel-head">
            <div>
              <h3>Device capability &amp; policy centre</h3>
              <p className="fg-subtext">
                Reflects verified capabilities for {device.manufacturer} {device.model} (Android {device.androidVersion}).
                Emergency calling and essential communications are never disabled.
              </p>
            </div>
          </div>
          <div className="fg-table-wrap">
            <table className="fg-table">
              <thead>
                <tr>
                  <th>Capability</th>
                  <th>Status</th>
                  <th>Privacy boundary</th>
                </tr>
              </thead>
              <tbody>
                {(
                  [
                    ["screenTime", "Screen time limits", "Usage totals only — no keystrokes or screen recording"],
                    ["appLimits", "Per-app usage limits", "App package category totals only"],
                    ["webSafety", "Safe browsing rules", "Domain rules only — no encrypted traffic inspection"],
                    ["cameraPolicy", "Camera availability policy", "Never accesses camera feed or private photos"],
                    ["purchaseApproval", "Purchase approvals", "Store-level approval prompts only"],
                    ["locationSharing", "Permission-based location", "Visible indicator & user-configurable retention"],
                    ["ringDevice", "Ring misplaced device", "Audible alert with explicit stop control"],
                    ["managedApps", "Managed app settings", "Approved app list only — never reads messages"],
                  ] as const
                ).map(([key, label, note]) => {
                  const sup = device.capabilities[key];
                  const cls =
                    sup === "confirmed"
                      ? "fg-state-ok"
                      : sup === "supported"
                        ? "fg-state-gold"
                        : sup === "pending"
                          ? "fg-state-warn"
                          : "fg-state-muted";
                  return (
                    <tr key={key}>
                      <td><strong>{label}</strong></td>
                      <td><span className={`fg-state-text ${cls}`}>{CAPABILITY_LABELS[sup]}</span></td>
                      <td style={{ color: "var(--fg-ink-secondary)" }}>{note}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Tab 5: Device Assistance */}
      {tab === "assistance" && (
        <section className="fg-panel">
          <div className="fg-panel-head">
            <div>
              <h3>Device assistance</h3>
              <p className="fg-subtext">
                Actions stay queued as <strong>Requested</strong> until the Android device confirms completion.
                No covert remote administration.
              </p>
            </div>
          </div>

          <div className="fg-grid-2">
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <button
                type="button"
                className="fg-btn"
                style={{ justifyContent: "flex-start" }}
                onClick={() => onIssueCommand(device.id, "refresh_status", "Refresh battery & sync status")}
              >
                <RefreshCw size={15} /> Refresh device status
              </button>
              <button
                type="button"
                className="fg-btn"
                style={{ justifyContent: "flex-start" }}
                onClick={() => onIssueCommand(device.id, "find_device", "Request authorized current location")}
              >
                <LocateFixed size={15} /> Find misplaced device (authorized)
              </button>
              <button
                type="button"
                className="fg-btn"
                style={{ justifyContent: "flex-start" }}
                onClick={() =>
                  onIssueCommand(
                    device.id,
                    device.ringing ? "stop_ring" : "ring",
                    device.ringing ? "Stop ringing alert" : "Ring device to locate nearby",
                  )
                }
              >
                <BellRing size={15} /> {device.ringing ? "Stop ringing" : "Ring connected device"}
              </button>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <button
                type="button"
                className="fg-btn"
                style={{ justifyContent: "flex-start" }}
                onClick={() =>
                  onIssueCommand(
                    device.id,
                    "restore_normal_access",
                    "Restore normal access (prioritized)",
                  )
                }
              >
                <ShieldCheck size={15} /> Restore normal device access
              </button>
              <button
                type="button"
                className="fg-btn"
                style={{ justifyContent: "flex-start" }}
                onClick={() =>
                  onIssueCommand(
                    device.id,
                    device.supportSessionActive ? "end_support_session" : "start_support_session",
                    device.supportSessionActive
                      ? "End visible support session"
                      : "Request visible, consented support session",
                  )
                }
              >
                <ShieldCheck size={15} />
                {device.supportSessionActive ? "End visible support session" : "Start visible support session"}
              </button>
              <button
                type="button"
                className="fg-btn fg-btn-danger"
                style={{ justifyContent: "flex-start" }}
                onClick={() => onOpenReleaseWizard(device)}
              >
                <Unlink size={15} /> Release &amp; unlink device (8-step wizard)
              </button>
            </div>
          </div>

          <div style={{ marginTop: 18, paddingTop: 14, borderTop: "1px solid var(--fg-border)" }}>
            <div className="fg-meta fg-tabular">
              <span>Battery: <strong>{device.batteryPct}%</strong>{device.batteryCharging ? " (charging)" : ""}</span>
              <span aria-hidden="true">·</span>
              <span>Connection: <strong>{device.connectionStatus}</strong></span>
              <span aria-hidden="true">·</span>
              <span>Android {device.androidVersion} (SDK {device.sdkLevel})</span>
              <span aria-hidden="true">·</span>
              <span>Last confirmed sync: <strong>{formatRelativeTime(device.lastSyncAt)}</strong></span>
            </div>
          </div>
        </section>
      )}
    </>
  );
}
