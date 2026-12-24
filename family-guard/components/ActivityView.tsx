import { useState } from "react";
import type { FamilyGuardStore, NotificationItem } from "../types";
import { COMMAND_STATE_LABELS, formatClock, formatRelativeTime } from "../state";

interface ActivityViewProps {
  store: FamilyGuardStore;
  onMarkAllRead: () => void;
}

type ActivityTab = "notifications" | "commands" | "requests" | "audit";

export function ActivityView({ store, onMarkAllRead }: ActivityViewProps) {
  const [tab, setTab] = useState<ActivityTab>("notifications");
  const [category, setCategory] = useState<string>("all");

  const famId = store.activeFamilyId;
  const devicesById = new Map(store.devices.map((d) => [d.id, d]));
  const membersById = new Map(store.members.map((m) => [m.id, m]));

  const notifications = store.notifications.filter(
    (n) => n.familyId === famId && (category === "all" || n.category === category),
  );
  const unreadCount = store.notifications.filter((n) => n.familyId === famId && !n.read).length;
  const commands = store.commands.filter((c) => c.familyId === famId);
  const requests = store.timeRequests.filter((r) => r.familyId === famId);
  const auditLogs = store.auditLogs.filter((a) => a.familyId === famId);

  const cmdClass = (state: string) => {
    if (state === "applied" || state === "acknowledged") return "fg-state-ok";
    if (state === "pending" || state === "requested") return "fg-state-warn";
    if (state === "failed" || state === "expired") return "fg-state-danger";
    return "fg-state-muted";
  };

  return (
    <>
      <section className="fg-panel fg-panel-tight">
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <div className="fg-tabs" role="tablist" aria-label="Activity sections">
            {(
              [
                ["notifications", `Notifications${unreadCount ? ` (${unreadCount})` : ""}`],
                ["commands", "Device sync queue"],
                ["requests", "Time requests"],
                ["audit", "Family audit log"],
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

          {tab === "notifications" && unreadCount > 0 && (
            <button type="button" className="fg-btn fg-btn-sm" onClick={onMarkAllRead}>
              Mark all read
            </button>
          )}
        </div>
      </section>

      {tab === "notifications" && (
        <section className="fg-panel">
          <div className="fg-panel-head">
            <div>
              <h3>Notification centre</h3>
              <p className="fg-subtext">Duplicate alerts are grouped automatically to reduce noise.</p>
            </div>
            <select
              className="fg-select"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              aria-label="Filter notifications by category"
            >
              <option value="all">All categories</option>
              <option value="location">Safe zones &amp; location</option>
              <option value="requests">Time requests</option>
              <option value="devices">Battery &amp; connection</option>
              <option value="policies">Policy changes</option>
              <option value="sos">Emergency SOS</option>
            </select>
          </div>
          {notifications.length === 0 ? (
            <div className="fg-empty">No notifications in this category.</div>
          ) : (
            <div className="fg-list">
              {notifications.map((n: NotificationItem) => (
                <div key={n.id} className="fg-row">
                  <div style={{ minWidth: 0 }}>
                    <div className="fg-row-title" style={{ whiteSpace: "normal", fontWeight: n.read ? 500 : 700 }}>
                      {n.title}
                    </div>
                    <div className="fg-meta">
                      <span>{n.body}</span>
                    </div>
                    <div className="fg-meta" style={{ marginTop: 2 }}>
                      <span
                        className={`fg-state-text ${
                          n.severity === "critical"
                            ? "fg-state-danger"
                            : n.severity === "warning"
                              ? "fg-state-warn"
                              : "fg-state-muted"
                        }`}
                      >
                        {n.category.charAt(0).toUpperCase() + n.category.slice(1)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="fg-tabular">{formatRelativeTime(n.timestamp)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="fg-tabular">{formatClock(n.timestamp, store.personalization.timeFormat)}</span>
                      {!n.read && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="fg-state-text fg-state-gold">Unread</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {tab === "commands" && (
        <section className="fg-panel">
          <div className="fg-panel-head">
            <div>
              <h3>Device synchronization queue</h3>
              <p className="fg-subtext">
                Separates requested commands from actual device acknowledgements.
                Restore &amp; release commands always jump to the front.
              </p>
            </div>
          </div>
          <div className="fg-table-wrap">
            <table className="fg-table">
              <thead>
                <tr>
                  <th>Device</th>
                  <th>Action</th>
                  <th>State</th>
                  <th>Requested</th>
                  <th>Confirmed</th>
                </tr>
              </thead>
              <tbody>
                {commands.map((c) => {
                  const dev = devicesById.get(c.deviceId);
                  return (
                    <tr key={c.id}>
                      <td><strong>{dev?.deviceName ?? "Device"}</strong></td>
                      <td>{c.label}</td>
                      <td>
                        <span className={`fg-state-text ${cmdClass(c.state)}`}>
                          {COMMAND_STATE_LABELS[c.state]}
                        </span>
                      </td>
                      <td className="fg-tabular">{formatRelativeTime(c.requestedAt)}</td>
                      <td className="fg-tabular">
                        {c.completedAt
                          ? formatRelativeTime(c.completedAt)
                          : c.acknowledgedAt
                            ? `Ack ${formatRelativeTime(c.acknowledgedAt)}`
                            : "Awaiting device"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === "requests" && (
        <section className="fg-panel">
          <div className="fg-panel-head">
            <h3>Extra time request history</h3>
          </div>
          <div className="fg-list">
            {requests.map((r) => {
              const member = membersById.get(r.memberId);
              return (
                <div key={r.id} className="fg-row">
                  <div>
                    <div className="fg-row-title">
                      {member?.displayName ?? "Child"} · +{r.requestedMinutes}m on {r.appLabel}
                    </div>
                    <div className="fg-subtext">
                      {r.reason} · {formatRelativeTime(r.createdAt)}
                    </div>
                  </div>
                  <span
                    className={`fg-state-text ${
                      r.status === "approved"
                        ? "fg-state-ok"
                        : r.status === "pending"
                          ? "fg-state-warn"
                          : "fg-state-muted"
                    }`}
                  >
                    {r.status.charAt(0).toUpperCase() + r.status.slice(1)}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {tab === "audit" && (
        <section className="fg-panel">
          <div className="fg-panel-head">
            <div>
              <h3>Family audit log</h3>
              <p className="fg-subtext">Append-only record of guardian approvals, policy updates, sharing changes, and device releases.</p>
            </div>
          </div>
          <div className="fg-list">
            {auditLogs.map((a) => (
              <div key={a.id} className="fg-row">
                <div>
                  <div className="fg-row-title">{a.summary}</div>
                  <div className="fg-meta">
                    <span>{a.actorName}</span>
                    <span aria-hidden="true">·</span>
                    <span className="fg-mono">{a.eventType}</span>
                    <span aria-hidden="true">·</span>
                    <span className="fg-tabular">{formatRelativeTime(a.timestamp)}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
