import { useMemo, useState } from "react";
import { BatteryCharging, ChevronRight, Search, ShieldAlert, UserPlus } from "lucide-react";
import type { FamilyDevice, FamilyGuardStore, TimeRequest } from "../types";
import {
  classifyLocationFreshness,
  ENROLLMENT_LABELS,
  filterFamilyDevices,
  formatMinutes,
  formatRelativeTime,
  ROLE_LABELS,
} from "../state";
import { Avatar } from "./Avatar";

interface HomeViewProps {
  store: FamilyGuardStore;
  onSelectDevice: (device: FamilyDevice) => void;
  onResolveTimeRequest: (req: TimeRequest, status: "approved" | "denied") => void;
  onResolveSos: (sosId: string) => void;
  onOpenInvite: () => void;
  onNavigate: (section: "location" | "controls" | "activity") => void;
}

export function HomeView({
  store,
  onSelectDevice,
  onResolveTimeRequest,
  onResolveSos,
  onOpenInvite,
  onNavigate,
}: HomeViewProps) {
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [roleFilter, setRoleFilter] = useState("all");
  const [enrollmentFilter, setEnrollmentFilter] = useState("all");

  const familyId = store.activeFamilyId;
  const members = useMemo(
    () => store.members.filter((m) => m.familyId === familyId && !m.archivedAt),
    [store.members, familyId],
  );
  const devices = useMemo(
    () => store.devices.filter((d) => d.familyId === familyId && !d.unlinkedAt),
    [store.devices, familyId],
  );
  const memberById = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);
  const locationByMember = useMemo(
    () => new Map(store.locations.map((l) => [l.memberId, l])),
    [store.locations],
  );

  const onlineCount = devices.filter((d) => d.connectionStatus === "online").length;
  const offlineOrStale = devices.length - onlineCount;
  const activePolicies = devices.filter(
    (d) => d.managementModel === "supervised_child" && store.policies[d.id],
  ).length;
  const pendingRequests = store.timeRequests.filter(
    (r) => r.familyId === familyId && r.status === "pending",
  );
  const unreadAlerts = store.notifications.filter(
    (n) => n.familyId === familyId && !n.read,
  );
  const activeSos = store.sosEvents.filter(
    (s) => s.familyId === familyId && s.status === "active",
  );
  const sharingCount = members.filter((m) => m.locationSharingEnabled).length;
  const lowBatteryCount = devices.filter((d) => d.batteryPct <= 20).length;

  const filteredDevices = useMemo(
    () =>
      filterFamilyDevices(devices, members, {
        query,
        status: statusFilter,
        role: roleFilter,
        enrollment: enrollmentFilter,
      }),
    [devices, members, query, statusFilter, roleFilter, enrollmentFilter],
  );

  return (
    <>
      {activeSos.map((sos) => {
        const sender = memberById.get(sos.memberId);
        return (
          <div key={sos.id} className="fg-banner danger" role="alert">
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <ShieldAlert size={20} />
              <div>
                <strong>Emergency SOS active · {sender?.displayName ?? "Family member"}</strong>
                <div className="fg-subtext">
                  {sos.placeLabel} · {sos.note} · {formatRelativeTime(sos.triggeredAt)}
                </div>
              </div>
            </div>
            <div className="fg-row-actions">
              <button type="button" className="fg-btn fg-btn-sm" onClick={() => onNavigate("location")}>
                Open map
              </button>
              <button type="button" className="fg-btn fg-btn-sm fg-btn-danger-solid" onClick={() => onResolveSos(sos.id)}>
                Mark resolved
              </button>
            </div>
          </div>
        );
      })}

      {/* Compact KPI Strip */}
      <section className="fg-kpi-grid" aria-label="Family overview">
        <div className="fg-kpi">
          <span className="fg-kpi-label">Family members</span>
          <span className="fg-kpi-value">{members.length}</span>
          <span className="fg-kpi-meta">{sharingCount} sharing location</span>
        </div>
        <div className="fg-kpi">
          <span className="fg-kpi-label">Connected devices</span>
          <span className="fg-kpi-value">{devices.length}</span>
          <span className="fg-kpi-meta">
            {onlineCount} online · {offlineOrStale} offline/stale
          </span>
        </div>
        <div className="fg-kpi">
          <span className="fg-kpi-label">Active policies</span>
          <span className="fg-kpi-value">{activePolicies}</span>
          <span className="fg-kpi-meta">
            {lowBatteryCount > 0 ? `${lowBatteryCount} low battery` : "Battery levels healthy"}
          </span>
        </div>
        <div className="fg-kpi">
          <span className="fg-kpi-label">Pending requests</span>
          <span className="fg-kpi-value">{pendingRequests.length}</span>
          <span className="fg-kpi-meta">{unreadAlerts.length} unread alerts</span>
        </div>
      </section>

      <div className="fg-grid-asymmetric">
        {/* Searchable Member & Device Roster */}
        <section className="fg-panel">
          <div className="fg-panel-head">
            <div>
              <h2>Family members &amp; devices</h2>
              <p className="fg-subtext">Identifiers are masked by default. Adult accounts stay voluntary.</p>
            </div>
            <button type="button" className="fg-btn fg-btn-sm fg-btn-primary" onClick={onOpenInvite}>
              <UserPlus size={14} /> Invite member
            </button>
          </div>

          <div className="fg-filter-stack">
            <div style={{ position: "relative" }}>
              <Search
                size={15}
                style={{
                  position: "absolute",
                  left: 11,
                  top: "50%",
                  transform: "translateY(-50%)",
                  color: "var(--fg-ink-muted)",
                  pointerEvents: "none",
                }}
              />
              <input
                type="search"
                className="fg-input"
                style={{ width: "100%", paddingLeft: 34 }}
                placeholder="Search member, device model, or masked ID"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Search family members and devices"
              />
            </div>
            <div className="fg-filter-row">
              <select
                className="fg-select"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                aria-label="Filter by device status"
              >
                <option value="all">All status</option>
                <option value="online">Online</option>
                <option value="stale">Stale</option>
                <option value="offline">Offline</option>
              </select>
              <select
                className="fg-select"
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                aria-label="Filter by member type"
              >
                <option value="all">All members</option>
                <option value="child">Supervised child</option>
                <option value="adult">Adult member</option>
                <option value="guardian">Guardian</option>
              </select>
              <select
                className="fg-select"
                value={enrollmentFilter}
                onChange={(e) => setEnrollmentFilter(e.target.value)}
                aria-label="Filter by enrollment status"
              >
                <option value="all">All enrollment</option>
                <option value="enrolled_verified">Verified</option>
                <option value="invitation_pending">Invitation sent</option>
                <option value="release_pending">Release pending</option>
                <option value="released">Released</option>
              </select>
            </div>
          </div>

          {filteredDevices.length === 0 ? (
            <div className="fg-empty">
              <p style={{ margin: 0 }}>
                {devices.length === 0
                  ? "No devices connected yet. Invite a family member to get started."
                  : "No devices match the active search or filters."}
              </p>
              {devices.length === 0 ? (
                <button type="button" className="fg-btn fg-btn-sm fg-btn-gold" onClick={onOpenInvite}>
                  <UserPlus size={14} /> Invite member
                </button>
              ) : (
                <button
                  type="button"
                  className="fg-btn fg-btn-sm"
                  onClick={() => {
                    setQuery("");
                    setStatusFilter("all");
                    setRoleFilter("all");
                    setEnrollmentFilter("all");
                  }}
                >
                  Clear filters
                </button>
              )}
            </div>
          ) : (
            <div className="fg-list">
              {filteredDevices.map((device) => {
                const member = memberById.get(device.memberId);
                if (!member) return null;
                const loc = classifyLocationFreshness(member, locationByMember.get(member.id));
                const policy = store.policies[device.id];
                const connClass =
                  device.connectionStatus === "online"
                    ? "fg-state-ok"
                    : device.connectionStatus === "stale"
                      ? "fg-state-warn"
                      : "fg-state-muted";
                const connLabel =
                  device.connectionStatus === "online"
                    ? "Online"
                    : device.connectionStatus === "stale"
                      ? "Stale sync"
                      : "Offline";
                const batClass = device.batteryPct <= 20 ? "fg-state-danger" : "fg-meta-strong";

                return (
                  <div
                    key={device.id}
                    className="fg-row fg-row-clickable"
                    role="button"
                    tabIndex={0}
                    onClick={() => onSelectDevice(device)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onSelectDevice(device);
                      }
                    }}
                  >
                    <div className="fg-row-lead">
                      <Avatar
                        initials={member.initials}
                        name={member.displayName}
                        photoUrl={member.photoUrl}
                        highlight={member.role === "child"}
                      />
                      <div style={{ minWidth: 0 }}>
                        <div className="fg-row-title">{device.deviceName}</div>
                        <div className="fg-meta">
                          <span>{member.displayName}</span>
                          <span aria-hidden="true">·</span>
                          <span>{ROLE_LABELS[member.role]}</span>
                          <span aria-hidden="true">·</span>
                          <span className="fg-mono">{device.maskedIdentifier}</span>
                        </div>
                        <div className="fg-meta" style={{ marginTop: 2 }}>
                          <span className={`fg-state-text ${connClass}`}>{connLabel}</span>
                          <span aria-hidden="true">·</span>
                          <span className={batClass} style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
                            {device.batteryCharging && <BatteryCharging size={12} />}
                            <span className="fg-tabular">{device.batteryPct}%</span>
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{loc.label}</span>
                          <span aria-hidden="true">·</span>
                          <span>{ENROLLMENT_LABELS[device.enrollmentStatus]}</span>
                        </div>
                      </div>
                    </div>
                    <div className="fg-row-actions">
                      {member.role === "child" && policy && (
                        <span className="fg-meta fg-tabular" style={{ marginRight: 4 }}>
                          {formatMinutes(device.usedMinutesToday)} / {formatMinutes(policy.dailyLimitMinutes)}
                        </span>
                      )}
                      <ChevronRight size={16} color="var(--fg-ink-muted)" />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Right column: Pending requests & Recent alerts */}
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <section className="fg-panel">
            <div className="fg-panel-head">
              <div>
                <h3>Pending time requests</h3>
                <p className="fg-subtext">Approve or decline extra time requests from supervised devices.</p>
              </div>
              <button type="button" className="fg-btn fg-btn-ghost fg-btn-sm" onClick={() => onNavigate("controls")}>
                Controls
              </button>
            </div>
            {pendingRequests.length === 0 ? (
              <p className="fg-subtext" style={{ margin: 0 }}>No pending requests right now.</p>
            ) : (
              <div className="fg-list">
                {pendingRequests.map((req) => {
                  const member = memberById.get(req.memberId);
                  return (
                    <div key={req.id} className="fg-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 10 }}>
                      <div>
                        <div className="fg-row-title">
                          {member?.displayName ?? "Child"} · +{req.requestedMinutes} min on {req.appLabel}
                        </div>
                        <div className="fg-subtext">{req.reason} · {formatRelativeTime(req.createdAt)}</div>
                      </div>
                      <div style={{ display: "flex", gap: 8 }}>
                        <button
                          type="button"
                          className="fg-btn fg-btn-sm fg-btn-gold"
                          onClick={() => onResolveTimeRequest(req, "approved")}
                        >
                          Approve +{req.requestedMinutes}m
                        </button>
                        <button
                          type="button"
                          className="fg-btn fg-btn-sm"
                          onClick={() => onResolveTimeRequest(req, "denied")}
                        >
                          Decline
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="fg-panel">
            <div className="fg-panel-head">
              <h3>Recent alerts</h3>
              <button type="button" className="fg-btn fg-btn-ghost fg-btn-sm" onClick={() => onNavigate("activity")}>
                View all
              </button>
            </div>
            <div className="fg-list">
              {store.notifications
                .filter((n) => n.familyId === familyId)
                .slice(0, 4)
                .map((n) => (
                  <div key={n.id} className="fg-row">
                    <div style={{ minWidth: 0 }}>
                      <div className="fg-row-title" style={{ whiteSpace: "normal" }}>
                        {n.title}
                      </div>
                      <div className="fg-subtext">
                        {n.body} · {formatRelativeTime(n.timestamp)}
                      </div>
                    </div>
                  </div>
                ))}
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
