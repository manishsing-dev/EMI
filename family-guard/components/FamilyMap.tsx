import { useState } from "react";
import { Crosshair, Minus, Plus } from "lucide-react";
import type { FamilyMember, LocationSnapshot, SafeZone } from "../types";
import { classifyLocationFreshness } from "../state";

interface FamilyMapProps {
  members: FamilyMember[];
  locations: LocationSnapshot[];
  safeZones: SafeZone[];
  selectedMemberId: string | null;
  showTrail: boolean;
  onSelectMember: (memberId: string) => void;
}

export function FamilyMap({
  members,
  locations,
  safeZones,
  selectedMemberId,
  showTrail,
  onSelectMember,
}: FamilyMapProps) {
  const [zoom, setZoom] = useState(1);

  const visibleMembers = members.filter((m) => m.locationSharingEnabled);
  const locByMember = new Map(locations.map((l) => [l.memberId, l]));

  const viewW = 100 / zoom;
  const viewH = 62.5 / zoom;
  const vx = (100 - viewW) / 2;
  const vy = (62.5 - viewH) / 2;

  return (
    <div>
      <div className="fg-map-wrap" role="region" aria-label="Interactive family safety map">
        <svg
          className="fg-map-svg"
          viewBox={`${vx} ${vy} ${viewW} ${viewH}`}
          preserveAspectRatio="xMidYMid slice"
        >
          {/* Subtle architectural road/grid canvas (no external tile failures) */}
          <rect x="0" y="0" width="100" height="62.5" fill="var(--fg-surface-muted)" />
          <g stroke="var(--fg-border)" strokeWidth="0.35">
            {[10, 20, 30, 40, 50, 60, 70, 80, 90].map((x) => (
              <line key={`vx-${x}`} x1={x} y1={0} x2={x} y2={62.5} />
            ))}
            {[10, 20, 30, 40, 50].map((y) => (
              <line key={`hy-${y}`} x1={0} y1={y} x2={100} y2={y} />
            ))}
          </g>
          {/* Arterial avenues */}
          <g stroke="var(--fg-surface)" strokeWidth="1.6" strokeLinecap="round" fill="none" opacity="0.85">
            <path d="M 0 38 Q 28 34 52 30 T 100 22" />
            <path d="M 18 0 Q 32 28 40 62.5" />
            <path d="M 64 0 Q 67 30 74 62.5" />
            <path d="M 0 18 L 100 44" />
          </g>
          <g stroke="var(--fg-surface)" strokeWidth="0.9" strokeLinecap="round" fill="none" opacity="0.65">
            <path d="M 10 52 Q 44 45 90 50" />
            <path d="M 48 4 L 46 60" />
          </g>

          {/* Safe Zones */}
          {safeZones
            .filter((z) => z.enabled)
            .map((zone) => {
              const r = Math.max(4.5, Math.min(11, zone.radiusM / 32));
              const zy = zone.y * 0.625;
              return (
                <g key={zone.id}>
                  <circle
                    cx={zone.x}
                    cy={zy}
                    r={r}
                    fill="var(--fg-gold-soft)"
                    stroke="var(--fg-gold)"
                    strokeWidth="0.35"
                    strokeDasharray="1.2 1"
                  />
                  <text
                    x={zone.x}
                    y={zy + r + 2.4}
                    textAnchor="middle"
                    fontSize="2.1"
                    fontWeight="600"
                    fill="var(--fg-ink-secondary)"
                  >
                    {zone.name}
                  </text>
                </g>
              );
            })}

          {/* Optional Location Trail for selected member */}
          {showTrail &&
            visibleMembers.map((m) => {
              const loc = locByMember.get(m.id);
              if (!loc?.trail || loc.trail.length < 2) return null;
              if (selectedMemberId && selectedMemberId !== m.id) return null;
              const pts = loc.trail.map((p) => `${p.x},${p.y * 0.625}`).join(" ");
              return (
                <polyline
                  key={`trail-${m.id}`}
                  points={pts}
                  fill="none"
                  stroke="var(--fg-gold)"
                  strokeWidth="0.55"
                  strokeDasharray="1.4 0.9"
                  strokeLinecap="round"
                />
              );
            })}

          {/* Member Pins */}
          {visibleMembers.map((m) => {
            const loc = locByMember.get(m.id);
            if (!loc) return null;
            const freshness = classifyLocationFreshness(m, loc);
            const isSelected = selectedMemberId === m.id;
            const siblings = visibleMembers.filter((other) => {
              const ol = locByMember.get(other.id);
              return ol && Math.abs(ol.x - loc.x) < 4 && Math.abs(ol.y - loc.y) < 4;
            });
            const siblingIdx = siblings.findIndex((s) => s.id === m.id);
            const offsetX = siblings.length > 1 ? (siblingIdx - (siblings.length - 1) / 2) * 7.6 : 0;
            const px = loc.x + offsetX;
            const cy = loc.y * 0.625;
            const pinColor =
              freshness.state === "live"
                ? m.role === "child"
                  ? "var(--fg-gold-solid)"
                  : "var(--fg-ink)"
                : "var(--fg-warn)";
            const accR = Math.max(2.6, Math.min(5.5, loc.accuracyM / 7));

            return (
              <g
                key={m.id}
                style={{ cursor: "pointer" }}
                onClick={() => onSelectMember(m.id)}
              >
                <circle
                  cx={px}
                  cy={cy}
                  r={accR}
                  fill={freshness.state === "live" ? "var(--fg-ok-soft)" : "var(--fg-warn-soft)"}
                  stroke={freshness.state === "live" ? "var(--fg-ok)" : "var(--fg-warn)"}
                  strokeWidth="0.18"
                />
                <circle
                  cx={px}
                  cy={cy}
                  r={isSelected ? 3.2 : 2.5}
                  fill={pinColor}
                  stroke="var(--fg-surface)"
                  strokeWidth="0.55"
                />
                <text
                  x={px}
                  y={cy + 0.85}
                  textAnchor="middle"
                  fontSize="1.85"
                  fontWeight="700"
                  fill={m.role === "child" && freshness.state === "live" ? "#0b0c0e" : "var(--fg-surface)"}
                >
                  {m.initials}
                </text>
              </g>
            );
          })}
        </svg>

        <div className="fg-map-controls">
          <button
            type="button"
            className="fg-btn fg-btn-sm"
            aria-label="Zoom in map"
            onClick={() => setZoom((z) => Math.min(1.8, Number((z + 0.25).toFixed(2))))}
          >
            <Plus size={14} />
          </button>
          <button
            type="button"
            className="fg-btn fg-btn-sm"
            aria-label="Zoom out map"
            onClick={() => setZoom((z) => Math.max(1, Number((z - 0.25).toFixed(2))))}
          >
            <Minus size={14} />
          </button>
          <button
            type="button"
            className="fg-btn fg-btn-sm"
            aria-label="Reset map view"
            onClick={() => setZoom(1)}
          >
            <Crosshair size={14} />
          </button>
        </div>
      </div>

      <div className="fg-map-legend">
        <span>Gold pin: Supervised child (live)</span>
        <span>·</span>
        <span>Dark pin: Adult member (voluntary live)</span>
        <span>·</span>
        <span>Amber ring: Stale location</span>
        <span>·</span>
        <span>Dashed circle: Safe zone</span>
      </div>
    </div>
  );
}
