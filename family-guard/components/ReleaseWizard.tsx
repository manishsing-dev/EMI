import { useState } from "react";
import { CheckCircle2, Download, X } from "lucide-react";
import type { FamilyDevice, FamilyMember, ReleaseRecord } from "../types";
import { buildReleaseReference, ROLE_LABELS, triggerJsonDownload } from "../state";

interface ReleaseWizardProps {
  device: FamilyDevice;
  member?: FamilyMember;
  guardianName: string;
  onClose: () => void;
  onCompleteRelease: (payload: {
    deviceId: string;
    reason: string;
    status: "release_pending" | "released";
    reference: string;
  }) => ReleaseRecord;
}

const STEP_TITLES = [
  "Review device",
  "Verify authorization",
  "Consequences",
  "Restore access",
  "Revoke credentials",
  "Confirm release",
  "Normal app removal",
  "Release record",
];

export function ReleaseWizard({
  device,
  member,
  guardianName,
  onClose,
  onCompleteRelease,
}: ReleaseWizardProps) {
  const [step, setStep] = useState(0);
  const [reason, setReason] = useState("Device reassigned to another family member");
  const [authorized, setAuthorized] = useState(false);
  const [understood, setUnderstood] = useState(false);
  const [record, setRecord] = useState<ReleaseRecord | null>(null);

  const isOnline = device.connectionStatus === "online";
  const releaseRef = buildReleaseReference(device.id);

  function executeRelease() {
    const status: "release_pending" | "released" = isOnline ? "released" : "release_pending";
    const created = onCompleteRelease({
      deviceId: device.id,
      reason,
      status,
      reference: releaseRef,
    });
    setRecord(created);
    setStep(7);
  }

  return (
    <div className="fg-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="Device release wizard">
      <div className="fg-modal" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 18 }}>Release device</h2>
            <div className="fg-subtext">
              Step {step + 1} of 8 · {STEP_TITLES[step]}
            </div>
          </div>
          <button type="button" className="fg-btn fg-btn-ghost fg-btn-sm" onClick={onClose} aria-label="Close release wizard">
            <X size={18} />
          </button>
        </div>

        <div className="fg-stepper" aria-hidden="true">
          {STEP_TITLES.map((t, i) => (
            <div key={t} className={`fg-step-bar ${i < step ? "done" : i === step ? "active" : ""}`} />
          ))}
        </div>

        {step === 0 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div className="fg-list">
              <div className="fg-row"><span>Device</span><strong>{device.deviceName}</strong></div>
              <div className="fg-row"><span>Member</span><strong>{member?.displayName ?? "Family member"} ({member ? ROLE_LABELS[member.role] : "Member"})</strong></div>
              <div className="fg-row"><span>Model</span><span>{device.manufacturer} {device.model} · Android {device.androidVersion}</span></div>
              <div className="fg-row"><span>Connection</span><span className={isOnline ? "fg-state-ok" : "fg-state-warn"}>{isOnline ? "Online — ready for live confirmation" : "Offline — release will queue as pending"}</span></div>
              <div className="fg-row"><span>Release reference</span><span className="fg-mono">{releaseRef}</span></div>
            </div>
            <div className="fg-field">
              <label htmlFor="fg-rel-reason">Reason for release</label>
              <select id="fg-rel-reason" className="fg-select" value={reason} onChange={(e) => setReason(e.target.value)}>
                <option>Device reassigned to another family member</option>
                <option>Child graduated to adult voluntary account</option>
                <option>Replacing old phone or tablet</option>
                <option>Guardian requested voluntary unlink</option>
                <option>Device sent for repair or trade-in</option>
              </select>
            </div>
          </div>
        )}

        {step === 1 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <p style={{ margin: 0 }}>
              Confirm you are acting as an authorized guardian (<strong>{guardianName}</strong>) with authority to remove
              Family Guard management from <strong>{device.deviceName}</strong>.
            </p>
            <label style={{ display: "flex", alignItems: "flex-start", gap: 10, cursor: "pointer" }}>
              <input type="checkbox" checked={authorized} onChange={(e) => setAuthorized(e.target.checked)} style={{ marginTop: 3 }} />
              <span>I verify my guardian authorization and approve releasing this device.</span>
            </label>
          </div>
        )}

        {step === 2 && (
          <div className="fg-list">
            <div className="fg-row"><span>Screen time &amp; app limits</span><span className="fg-subtext" style={{ margin: 0 }}>Removed using supported Android APIs</span></div>
            <div className="fg-row"><span>Location sharing</span><span className="fg-subtext" style={{ margin: 0 }}>Stopped and future collection halted</span></div>
            <div className="fg-row"><span>Enrollment tokens</span><span className="fg-subtext" style={{ margin: 0 }}>Marked obsolete and revoked after confirmation</span></div>
            <div className="fg-row"><span>Historical family records</span><span className="fg-subtext" style={{ margin: 0 }}>Preserved safely for audit &amp; safety</span></div>
            <label style={{ display: "flex", alignItems: "flex-start", gap: 10, cursor: "pointer", paddingTop: 12 }}>
              <input type="checkbox" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} style={{ marginTop: 3 }} />
              <span>I understand these consequences and want to proceed with release.</span>
            </label>
          </div>
        )}

        {step === 3 && (
          <div className="fg-banner gold">
            <div>
              <strong>Restore normal access first</strong>
              <p className="fg-subtext" style={{ marginTop: 4 }}>
                Family Guard prioritizes clearing active bedtime, school, study, and app-limit policies so the device
                immediately returns to standard access before unlinking.
              </p>
            </div>
          </div>
        )}

        {step === 4 && (
          <div className="fg-banner">
            <div>
              <strong>Revoke obsolete credentials &amp; stop background collection</strong>
              <p className="fg-subtext" style={{ marginTop: 4 }}>
                {isOnline
                  ? "Because the device is online, pairing tokens will be revoked immediately after the release command is confirmed."
                  : "Because the device is currently offline, the pairing token stays temporarily active strictly so the device can pull and apply the release command when it reconnects — preventing orphaned apps."}
              </p>
            </div>
          </div>
        )}

        {step === 5 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <p style={{ margin: 0 }}>
              Ready to dispatch <strong>{releaseRef}</strong> to <strong>{device.deviceName}</strong>.
            </p>
            <div className="fg-subtext">
              Status will be recorded honestly as <strong>{isOnline ? "Released (Confirmed)" : "Release pending (awaiting reconnect)"}</strong>.
            </div>
          </div>
        )}

        {step === 6 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <h3 style={{ margin: 0, fontSize: 15 }}>Normal Android app removal</h3>
            <p className="fg-subtext" style={{ margin: 0 }}>
              After release is confirmed, the companion app can be removed normally using Android Settings → Apps →
              Family Guard → Uninstall. No hidden persistence or uninstall blocking remains active.
            </p>
            <div className="fg-banner gold">
              <div className="fg-subtext" style={{ margin: 0 }}>
                If the phone is offline, reconnect to Wi-Fi or mobile data and open Family Guard so it completes release
                and clears management cleanly.
              </div>
            </div>
          </div>
        )}

        {step === 7 && record && (
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <CheckCircle2 size={22} color={record.status === "released" ? "var(--fg-ok)" : "var(--fg-warn)"} />
              <div>
                <strong>
                  {record.status === "released" ? "Release confirmed" : "Release queued (pending device sync)"}
                </strong>
                <div className="fg-subtext fg-mono">{record.reference}</div>
              </div>
            </div>
            <div className="fg-list">
              <div className="fg-row"><span>Device</span><span>{record.deviceName}</span></div>
              <div className="fg-row"><span>Authorized by</span><span>{record.guardianName}</span></div>
              <div className="fg-row"><span>Reason</span><span>{record.reason}</span></div>
              <div className="fg-row"><span>Timestamp</span><span className="fg-tabular">{new Date(record.releasedAt).toLocaleString()}</span></div>
            </div>
            <button
              type="button"
              className="fg-btn"
              onClick={() =>
                triggerJsonDownload(`${record.reference}.json`, JSON.stringify(record, null, 2))
              }
            >
              <Download size={14} /> Download release record
            </button>
          </div>
        )}

        <div style={{ display: "flex", justifyContent: "space-between", gap: 10, paddingTop: 10, borderTop: "1px solid var(--fg-border)" }}>
          {step < 7 ? (
            <>
              <button
                type="button"
                className="fg-btn"
                disabled={step === 0}
                onClick={() => setStep((s) => Math.max(0, s - 1))}
              >
                Back
              </button>
              {step === 6 ? (
                <button type="button" className="fg-btn fg-btn-danger-solid" onClick={executeRelease}>
                  Confirm &amp; release device
                </button>
              ) : (
                <button
                  type="button"
                  className="fg-btn fg-btn-primary"
                  disabled={(step === 1 && !authorized) || (step === 2 && !understood)}
                  onClick={() => setStep((s) => Math.min(6, s + 1))}
                >
                  Continue
                </button>
              )}
            </>
          ) : (
            <button type="button" className="fg-btn fg-btn-primary" style={{ marginLeft: "auto" }} onClick={onClose}>
              Done
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
