import { useState, type FormEvent } from "react";
import { MapPin, Plus, ShieldAlert } from "lucide-react";
import type { FamilyGuardStore, SafeZone } from "../types";
import { classifyLocationFreshness, formatClock, ROLE_LABELS } from "../state";
import { Avatar } from "./Avatar";
import { FamilyMap } from "./FamilyMap";
import { Switch } from "./Switch";

interface LocationViewProps {
  store: FamilyGuardStore;
  onToggleMemberLocation: (memberId: string, enabled: boolean) => void;
  onToggleSafeZone: (zoneId: string, field: "enabled" | "notifyArrival" | "notifyDeparture", value: boolean) => void;
  onAddSafeZone: (zone: Omit<SafeZone, "id" | "familyId">) => void;
  onTriggerSos: (memberId: string, note: string) => void;
  onUpdateRetention: (days: number) => void;
  onShareCurrentLocation?: (memberId: string, coords: { lat: number; lng: number; accuracyM: number }) => void;
}

export function LocationView({
  store,
  onToggleMemberLocation,
  onToggleSafeZone,
  onAddSafeZone,
  onTriggerSos,
  onUpdateRetention,
  onShareCurrentLocation,
}: LocationViewProps) {
  const family = store.families.find((f) => f.id === store.activeFamilyId);
  const members = store.members.filter((m) => m.familyId === store.activeFamilyId && !m.archivedAt);
  const safeZones = store.safeZones.filter((z) => z.familyId === store.activeFamilyId);
  const trustedContacts = store.trustedContacts.filter((c) => c.familyId === store.activeFamilyId);
  const locByMember = new Map(store.locations.map((l) => [l.memberId, l]));

  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(
    members.find((m) => m.role === "child")?.id ?? null,
  );
  const [showTrail, setShowTrail] = useState(true);
  const [zoneName, setZoneName] = useState("");
  const [zoneType, setZoneType] = useState<SafeZone["zoneType"]>("custom");
  const [zoneRadius, setZoneRadius] = useState(200);
  const [addingZone, setAddingZone] = useState(false);
  const [geoMsg, setGeoMsg] = useState<string | null>(null);

  const selectedMember = selectedMemberId ? members.find((m) => m.id === selectedMemberId) : null;
  const selectedLoc = selectedMember ? locByMember.get(selectedMember.id) : null;

  function shareRealLocation() {
    if (!navigator.geolocation) {
      setGeoMsg("Browser geolocation is unavailable on this device.");
      return;
    }
    const targetId = selectedMember?.id ?? members[0]?.id;
    if (!targetId) return;
    setGeoMsg("Requesting location permission…");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        onShareCurrentLocation?.(targetId, {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracyM: Math.round(pos.coords.accuracy),
        });
        setGeoMsg(`Shared live fix (±${Math.round(pos.coords.accuracy)}m accuracy).`);
      },
      (err) => {
        setGeoMsg(`Location not shared: ${err.message}.`);
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 30_000 },
    );
  }

  function handleCreateZone(e: FormEvent) {
    e.preventDefault();
    if (!zoneName.trim()) return;
    onAddSafeZone({
      name: zoneName.trim(),
      zoneType,
      x: 25 + ((safeZones.length * 19) % 55),
      y: 25 + ((safeZones.length * 21) % 45),
      radiusM: zoneRadius,
      notifyArrival: true,
      notifyDeparture: true,
      enabled: true,
    });
    setZoneName("");
    setAddingZone(false);
  }

  return (
    <>
      <div className="fg-grid-asymmetric">
        <section className="fg-panel">
          <div className="fg-panel-head">
            <div>
              <h2>Family safety map</h2>
              <p className="fg-subtext">
                Permission-based shared locations only. No hidden tracking or OS bypasses.
              </p>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              {onShareCurrentLocation && (
                <button type="button" className="fg-btn fg-btn-sm" onClick={shareRealLocation}>
                  Share my location
                </button>
              )}
              <span className="fg-subtext" style={{ margin: 0 }}>Location trail</span>
              <Switch checked={showTrail} onChange={setShowTrail} label="Toggle location history trail" />
            </div>
          </div>
          {geoMsg && <p className="fg-subtext" style={{ marginBottom: 10 }}>{geoMsg}</p>}

          <FamilyMap
            members={members}
            locations={store.locations}
            safeZones={safeZones}
            selectedMemberId={selectedMemberId}
            showTrail={showTrail}
            onSelectMember={(id) => setSelectedMemberId(id)}
          />

          {selectedMember && (
            <div style={{ marginTop: 14, paddingTop: 14, borderTop: "1px solid var(--fg-border)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
                <div>
                  <strong>{selectedMember.displayName}</strong>
                  <div className="fg-meta">
                    <span>{classifyLocationFreshness(selectedMember, selectedLoc ?? undefined).label}</span>
                    {selectedLoc && selectedMember.locationSharingEnabled && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{selectedLoc.placeLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span className="fg-tabular">±{selectedLoc.accuracyM}m accuracy</span>
                        <span aria-hidden="true">·</span>
                        <span className="fg-tabular">
                          Updated {formatClock(selectedLoc.recordedAt, store.personalization.timeFormat)}
                        </span>
                      </>
                    )}
                  </div>
                </div>
                <div className="fg-row-actions">
                  <span className="fg-subtext" style={{ margin: 0 }}>
                    {selectedMember.locationSharingEnabled ? "Sharing on" : "Paused"}
                  </span>
                  <Switch
                    checked={selectedMember.locationSharingEnabled}
                    onChange={(next) => onToggleMemberLocation(selectedMember.id, next)}
                    label={`Toggle location sharing for ${selectedMember.displayName}`}
                  />
                </div>
              </div>
            </div>
          )}
        </section>

        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          {/* Member Sharing List */}
          <section className="fg-panel">
            <div className="fg-panel-head">
              <h3>Member sharing status</h3>
              <select
                className="fg-select"
                style={{ height: 30, fontSize: 12 }}
                value={family?.locationRetentionDays ?? 14}
                onChange={(e) => onUpdateRetention(Number(e.target.value))}
                aria-label="Location history retention"
              >
                <option value={7}>Keep 7 days</option>
                <option value={14}>Keep 14 days</option>
                <option value={30}>Keep 30 days</option>
              </select>
            </div>
            <div className="fg-list">
              {members.map((m) => {
                const loc = locByMember.get(m.id);
                const fresh = classifyLocationFreshness(m, loc);
                const stateCls =
                  fresh.state === "live"
                    ? "fg-state-ok"
                    : fresh.state === "stale"
                      ? "fg-state-warn"
                      : "fg-state-muted";
                return (
                  <div
                    key={m.id}
                    className="fg-row fg-row-clickable"
                    onClick={() => setSelectedMemberId(m.id)}
                  >
                    <div className="fg-row-lead">
                      <Avatar initials={m.initials} name={m.displayName} highlight={m.role === "child"} />
                      <div style={{ minWidth: 0 }}>
                        <div className="fg-row-title">{m.displayName}</div>
                        <div className="fg-meta">
                          <span className={`fg-state-text ${stateCls}`}>{fresh.label}</span>
                          <span aria-hidden="true">·</span>
                          <span>{ROLE_LABELS[m.role]}</span>
                        </div>
                        {loc && m.locationSharingEnabled && (
                          <div className="fg-subtext">{loc.placeLabel} · ±{loc.accuracyM}m</div>
                        )}
                      </div>
                    </div>
                    <div onClick={(e) => e.stopPropagation()}>
                      <Switch
                        checked={m.locationSharingEnabled}
                        onChange={(next) => onToggleMemberLocation(m.id, next)}
                        label={`Location sharing for ${m.displayName}`}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Emergency SOS & Trusted Contacts */}
          <section className="fg-panel">
            <div className="fg-panel-head">
              <div>
                <h3>Emergency SOS &amp; trusted contacts</h3>
                <p className="fg-subtext">Always reachable even during bedtime or school schedules.</p>
              </div>
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 14 }}>
              <button
                type="button"
                className="fg-btn fg-btn-danger"
                onClick={() =>
                  onTriggerSos(
                    selectedMember?.id ?? members[0]?.id ?? "",
                    "Family safety check-in SOS alert triggered",
                  )
                }
              >
                <ShieldAlert size={15} /> Test family SOS alert
              </button>
              <a className="fg-btn" href="tel:112" style={{ textDecoration: "none" }}>
                Call 112
              </a>
            </div>
            <div className="fg-list">
              {trustedContacts.map((c) => (
                <div key={c.id} className="fg-row">
                  <div>
                    <div className="fg-row-title">{c.name}</div>
                    <div className="fg-subtext">
                      {c.relationship} · •••• {c.phoneTail}
                    </div>
                  </div>
                  {c.isPrimary && <span className="fg-state-text fg-state-gold">Primary</span>}
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>

      {/* Safe Zones / Geofences */}
      <section className="fg-panel">
        <div className="fg-panel-head">
          <div>
            <h3>Safe zones &amp; geofence alerts</h3>
            <p className="fg-subtext">Receive arrival and departure notices when a member shares their location.</p>
          </div>
          <button type="button" className="fg-btn fg-btn-sm fg-btn-primary" onClick={() => setAddingZone((v) => !v)}>
            <Plus size={14} /> Add safe zone
          </button>
        </div>

        {addingZone && (
          <form onSubmit={handleCreateZone} className="fg-toolbar" style={{ marginBottom: 16 }}>
            <input
              type="text"
              className="fg-input"
              placeholder="Zone name (e.g. Swim Club)"
              value={zoneName}
              onChange={(e) => setZoneName(e.target.value)}
              required
            />
            <select
              className="fg-select"
              value={zoneType}
              onChange={(e) => setZoneType(e.target.value as SafeZone["zoneType"])}
            >
              <option value="home">Home</option>
              <option value="school">School</option>
              <option value="activities">Activities</option>
              <option value="custom">Custom</option>
            </select>
            <select
              className="fg-select"
              value={zoneRadius}
              onChange={(e) => setZoneRadius(Number(e.target.value))}
            >
              <option value={100}>100 m radius</option>
              <option value={200}>200 m radius</option>
              <option value={300}>300 m radius</option>
              <option value={500}>500 m radius</option>
            </select>
            <button type="submit" className="fg-btn fg-btn-sm fg-btn-gold">Save zone</button>
            <button type="button" className="fg-btn fg-btn-sm" onClick={() => setAddingZone(false)}>Cancel</button>
          </form>
        )}

        <div className="fg-list">
          {safeZones.map((zone) => (
            <div key={zone.id} className="fg-row">
              <div className="fg-row-lead">
                <MapPin size={18} color={zone.enabled ? "var(--fg-gold)" : "var(--fg-ink-muted)"} />
                <div>
                  <div className="fg-row-title">{zone.name}</div>
                  <div className="fg-subtext">
                    {zone.zoneType.charAt(0).toUpperCase() + zone.zoneType.slice(1)} · {zone.radiusM} m radius
                  </div>
                </div>
              </div>
              <div className="fg-row-actions" style={{ gap: 16 }}>
                <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, color: "var(--fg-ink-secondary)" }}>
                  Arrival
                  <Switch
                    checked={zone.notifyArrival}
                    onChange={(v) => onToggleSafeZone(zone.id, "notifyArrival", v)}
                    label={`Notify arrival at ${zone.name}`}
                  />
                </label>
                <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, color: "var(--fg-ink-secondary)" }}>
                  Departure
                  <Switch
                    checked={zone.notifyDeparture}
                    onChange={(v) => onToggleSafeZone(zone.id, "notifyDeparture", v)}
                    label={`Notify departure from ${zone.name}`}
                  />
                </label>
                <Switch
                  checked={zone.enabled}
                  onChange={(v) => onToggleSafeZone(zone.id, "enabled", v)}
                  label={`Enable ${zone.name} safe zone`}
                />
              </div>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
