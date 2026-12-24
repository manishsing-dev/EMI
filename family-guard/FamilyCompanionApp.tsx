import { useEffect, useState, type FormEvent } from "react";
import { ArrowLeft, PhoneCall, Shield, ShieldAlert } from "lucide-react";
import { formatMinutes, loadStore, ROLE_LABELS, saveStore } from "./state";
import type { FamilyGuardStore } from "./types";
import { Switch } from "./components/Switch";
import "./family-guard.css";

export function FamilyCompanionApp() {
  const [store, setStore] = useState<FamilyGuardStore>(() => loadStore());
  const devices = store.devices.filter((d) => !d.unlinkedAt);
  const [deviceId, setDeviceId] = useState(
    devices.find((d) => d.managementModel === "supervised_child")?.id ?? devices[0]?.id ?? "",
  );
  const [appLabel, setAppLabel] = useState("YouTube");
  const [extraMins, setExtraMins] = useState(20);
  const [reason, setReason] = useState("");
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    saveStore(store);
  }, [store]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(t);
  }, [toast]);

  const device = devices.find((d) => d.id === deviceId) ?? devices[0];
  const member = device ? store.members.find((m) => m.id === device.memberId) : undefined;
  const policy = device ? store.policies[device.id] : undefined;
  const isChild = member?.role === "child";
  const remaining = policy ? Math.max(0, policy.dailyLimitMinutes - (device?.usedMinutesToday ?? 0)) : 0;
  const activeSchedules = store.schedules.filter(
    (s) => s.familyId === device?.familyId && s.enabled,
  );

  function submitRequest(e: FormEvent) {
    e.preventDefault();
    if (!device || !member) return;
    const now = new Date().toISOString();
    setStore((prev) => ({
      ...prev,
      timeRequests: [
        {
          id: `tr-${Date.now()}`,
          familyId: device.familyId,
          memberId: member.id,
          deviceId: device.id,
          requestedMinutes: extraMins,
          appLabel,
          reason: reason.trim() || "Requesting additional time",
          status: "pending",
          createdAt: now,
        },
        ...prev.timeRequests,
      ],
      notifications: [
        {
          id: `n-${Date.now()}`,
          familyId: device.familyId,
          category: "requests",
          title: `${member.displayName} requested +${extraMins} min on ${appLabel}`,
          body: reason.trim() || "Sent from Family Guard Companion.",
          severity: "warning",
          timestamp: now,
          read: false,
          dedupeKey: `comp-${Date.now()}`,
        },
        ...prev.notifications,
      ],
    }));
    setReason("");
    setToast(`Sent +${extraMins} min request to your guardian`);
  }

  function sendSos() {
    if (!device || !member) return;
    const now = new Date().toISOString();
    setStore((prev) => ({
      ...prev,
      sosEvents: [
        {
          id: `sos-${Date.now()}`,
          familyId: device.familyId,
          memberId: member.id,
          deviceId: device.id,
          status: "active",
          note: "Emergency SOS pressed in Family Guard Companion",
          placeLabel: prev.locations.find((l) => l.memberId === member.id)?.placeLabel ?? "Location unavailable",
          triggeredAt: now,
        },
        ...prev.sosEvents,
      ],
    }));
    setToast("Emergency SOS alert sent to family guardians");
  }

  function toggleMyLocation(enabled: boolean) {
    if (!member) return;
    setStore((prev) => ({
      ...prev,
      members: prev.members.map((m) =>
        m.id === member.id
          ? {
              ...m,
              locationSharingEnabled: enabled,
              locationConsentLabel: enabled ? "Voluntary · On" : "Paused by member",
            }
          : m,
      ),
    }));
    setToast(enabled ? "Location sharing turned on" : "Location sharing paused");
  }

  return (
    <div className="fg-companion-shell">
      <div className="fg-companion-container">
        <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div className="fg-brand-mark" aria-hidden="true">
              <Shield size={16} />
            </div>
            <div>
              <strong style={{ fontSize: 16 }}>Family Guard Companion</strong>
              <div className="fg-subtext">Transparent family safety &amp; device schedule view</div>
            </div>
          </div>
          <a href="../" className="fg-btn fg-btn-sm" style={{ textDecoration: "none" }}>
            <ArrowLeft size={14} /> Parent view
          </a>
        </header>

        <section className="fg-panel fg-panel-tight">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            <div>
              <div className="fg-row-title">{device?.deviceName ?? "No device selected"}</div>
              <div className="fg-subtext">{member?.displayName} · {member ? ROLE_LABELS[member.role] : ""}</div>
            </div>
            <select
              className="fg-select"
              value={deviceId}
              onChange={(e) => setDeviceId(e.target.value)}
              aria-label="Preview companion device"
            >
              {devices.map((d) => (
                <option key={d.id} value={d.id}>{d.deviceName}</option>
              ))}
            </select>
          </div>
        </section>

        {device?.supportSessionActive && (
          <div className="fg-banner gold">
            <strong>Visible support session is active</strong>
            <span className="fg-subtext">An authorized guardian is currently viewing device status.</span>
          </div>
        )}

        {/* Emergency SOS — always reachable */}
        <section className="fg-panel">
          <div className="fg-panel-head">
            <div>
              <h2>Emergency safety</h2>
              <p className="fg-subtext">Calling emergency services and family guardians always stays available.</p>
            </div>
          </div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button type="button" className="fg-btn fg-btn-danger-solid" onClick={sendSos}>
              <ShieldAlert size={16} /> Send Family SOS
            </button>
            <a className="fg-btn" href="tel:112" style={{ textDecoration: "none" }}>
              <PhoneCall size={14} /> Call 112
            </a>
            <a className="fg-btn" href="tel:100" style={{ textDecoration: "none" }}>
              Call 100
            </a>
            <a className="fg-btn" href="tel:108" style={{ textDecoration: "none" }}>
              Call 108
            </a>
          </div>
        </section>

        {/* Child Screen Time & Request Extra Time */}
        {isChild && policy && (
          <section className="fg-panel">
            <div className="fg-panel-head">
              <div>
                <h3>Today&apos;s screen time &amp; active schedules</h3>
                <p className="fg-subtext">
                  <strong className="fg-tabular">{formatMinutes(remaining)}</strong> remaining of{" "}
                  <strong className="fg-tabular">{formatMinutes(policy.dailyLimitMinutes)}</strong>
                </p>
              </div>
              <span className="fg-state-text fg-state-gold fg-tabular">
                {formatMinutes(device.usedMinutesToday)} used
              </span>
            </div>
            <div className="fg-progress" style={{ marginBottom: 14 }}>
              <div
                className="fg-progress-fill"
                style={{
                  width: `${Math.min(100, Math.round((device.usedMinutesToday / Math.max(1, policy.dailyLimitMinutes)) * 100))}%`,
                }}
              />
            </div>

            <div className="fg-meta" style={{ marginBottom: 16 }}>
              <span>Active schedules:</span>
              {activeSchedules.map((s) => (
                <span key={s.id} style={{ color: "var(--fg-ink)" }}>
                  {s.name} ({s.startTime}–{s.endTime})
                </span>
              ))}
            </div>

            <form onSubmit={submitRequest} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <strong style={{ fontSize: 13.5 }}>Need extra time?</strong>
              <div className="fg-toolbar">
                <select className="fg-select" value={appLabel} onChange={(e) => setAppLabel(e.target.value)} aria-label="App name">
                  <option>YouTube</option>
                  <option>Minecraft</option>
                  <option>Instagram</option>
                  <option>Roblox</option>
                  <option>Browser</option>
                </select>
                <select className="fg-select" value={extraMins} onChange={(e) => setExtraMins(Number(e.target.value))} aria-label="Minutes requested">
                  <option value={15}>+15 min</option>
                  <option value={20}>+20 min</option>
                  <option value={30}>+30 min</option>
                  <option value={60}>+60 min</option>
                </select>
                <input
                  type="text"
                  className="fg-input fg-search"
                  placeholder="Short reason for your parent"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
                <button type="submit" className="fg-btn fg-btn-gold">Send request</button>
              </div>
            </form>
          </section>
        )}

        {/* Transparent Location Sharing & Privacy Notice */}
        <section className="fg-panel">
          <div className="fg-panel-head">
            <div>
              <h3>Location sharing &amp; privacy</h3>
              <p className="fg-subtext">
                {isChild
                  ? "Your family shares location only for safety and safe-zone alerts. Family Guard never reads your private photos, messages, or microphone."
                  : "As an adult member, location sharing is completely voluntary and you can pause it at any time."}
              </p>
            </div>
            {!isChild && member && (
              <Switch
                checked={member.locationSharingEnabled}
                onChange={toggleMyLocation}
                label="Toggle my location sharing"
              />
            )}
          </div>
          <div className="fg-meta">
            <span>Status: <strong>{member?.locationSharingEnabled ? "Sharing active (visible)" : "Paused"}</strong></span>
            <span aria-hidden="true">·</span>
            <span>Companion app presence is always visible</span>
          </div>
        </section>
      </div>

      {toast && (
        <div className="fg-toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </div>
  );
}
