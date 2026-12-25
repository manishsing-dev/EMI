import { useState, type FormEvent } from "react";
import { Check, Copy, X } from "lucide-react";
import { QrCodeSvg } from "../../admin-web/src/shared/components/qr-code";
import type { AgeGroup, FamilyInvitation } from "../types";

interface EnrollmentWizardProps {
  familyName: string;
  onClose: () => void;
  onIssueInvitation: (payload: {
    displayName: string;
    intendedRole: "guardian" | "adult" | "child";
    ageGroup: AgeGroup;
    referenceCode: string;
    pairingUrl: string;
  }) => FamilyInvitation;
}

export function EnrollmentWizard({ familyName, onClose, onIssueInvitation }: EnrollmentWizardProps) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [displayName, setDisplayName] = useState("");
  const [role, setRole] = useState<"guardian" | "adult" | "child">("child");
  const [ageGroup, setAgeGroup] = useState<AgeGroup>("teen_13_17");
  const [consentChecked, setConsentChecked] = useState(false);
  const [invitation, setInvitation] = useState<FamilyInvitation | null>(null);
  const [copied, setCopied] = useState(false);

  function handleNext(e: FormEvent) {
    e.preventDefault();
    if (!displayName.trim()) return;
    setStep(2);
  }

  function handleGenerate() {
    if (!consentChecked) return;
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    const hex = Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    const ref = `FG-${hex.slice(0, 4).toUpperCase()}-${hex.slice(4, 8).toUpperCase()}`;
    const pairingOrigin =
      typeof window !== "undefined" && window.location.origin.startsWith("http")
        ? `${window.location.origin}/customer-web/`
        : "https://familyguard.app/pair";
    const url = `${pairingOrigin}?token=${encodeURIComponent(hex)}&ref=${encodeURIComponent(ref)}`;
    const inv = onIssueInvitation({
      displayName: displayName.trim(),
      intendedRole: role,
      ageGroup: role === "child" ? ageGroup : "adult",
      referenceCode: ref,
      pairingUrl: url,
    });
    setInvitation(inv);
    setStep(3);
  }

  async function copyLink() {
    if (!invitation) return;
    try {
      await navigator.clipboard.writeText(invitation.pairingUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // clipboard blocked in sandbox
    }
  }

  return (
    <div className="fg-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="Invite member and enroll device">
      <div className="fg-modal" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 18 }}>Invite &amp; enroll device</h2>
            <div className="fg-subtext">{familyName} · Step {step} of 3</div>
          </div>
          <button type="button" className="fg-btn fg-btn-ghost fg-btn-sm" onClick={onClose} aria-label="Close enrollment wizard">
            <X size={18} />
          </button>
        </div>

        {step === 1 && (
          <form onSubmit={handleNext} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div className="fg-field">
              <label htmlFor="fg-inv-name">Member or device name</label>
              <input
                id="fg-inv-name"
                type="text"
                className="fg-input"
                placeholder="e.g. Meera's Study Tablet"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                required
              />
            </div>

            <div className="fg-field">
              <label htmlFor="fg-inv-role">Account type</label>
              <select
                id="fg-inv-role"
                className="fg-select"
                value={role}
                onChange={(e) => setRole(e.target.value as "guardian" | "adult" | "child")}
              >
                <option value="child">Supervised child account (age-appropriate safety controls)</option>
                <option value="adult">Adult family member (voluntary location sharing only)</option>
                <option value="guardian">Authorized guardian (can manage family safety)</option>
              </select>
            </div>

            {role === "child" && (
              <div className="fg-field">
                <label htmlFor="fg-inv-age">Age group</label>
                <select
                  id="fg-inv-age"
                  className="fg-select"
                  value={ageGroup}
                  onChange={(e) => setAgeGroup(e.target.value as AgeGroup)}
                >
                  <option value="under_13">Under 13 (higher guidance &amp; approval defaults)</option>
                  <option value="teen_13_17">Teen 13–17 (balanced schedules &amp; transparency)</option>
                </select>
              </div>
            )}

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 6 }}>
              <button type="button" className="fg-btn" onClick={onClose}>Cancel</button>
              <button type="submit" className="fg-btn fg-btn-primary">Continue</button>
            </div>
          </form>
        )}

        {step === 2 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div className="fg-banner gold">
              <div>
                <strong>Transparent permission &amp; privacy notice</strong>
                <div className="fg-subtext" style={{ marginTop: 4 }}>
                  {role === "child"
                    ? "The companion app stays visibly installed on the child's device, shows active schedules clearly, preserves emergency calls (112/100/108), and never reads private photos, messages, or microphone feeds."
                    : "Adult members join voluntarily, control their own location-sharing toggle, and never receive child screen-time limits or app blocking policies."}
                </div>
              </div>
            </div>

            <div className="fg-list">
              <div className="fg-row">
                <span>Single-use expiring QR &amp; link</span>
                <span className="fg-subtext" style={{ margin: 0 }}>Expires in 24 hours</span>
              </div>
              <div className="fg-row">
                <span>Technical verification required</span>
                <span className="fg-subtext" style={{ margin: 0 }}>Cannot be manually marked verified</span>
              </div>
              <div className="fg-row">
                <span>Token security</span>
                <span className="fg-subtext" style={{ margin: 0 }}>SHA-256 hashed server-side</span>
              </div>
            </div>

            <label style={{ display: "flex", alignItems: "flex-start", gap: 10, fontSize: 13, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={consentChecked}
                onChange={(e) => setConsentChecked(e.target.checked)}
                style={{ marginTop: 3 }}
              />
              <span>
                I confirm guardian authorization and age-appropriate consent for <strong>{displayName}</strong>.
              </span>
            </label>

            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, marginTop: 6 }}>
              <button type="button" className="fg-btn" onClick={() => setStep(1)}>Back</button>
              <button
                type="button"
                className="fg-btn fg-btn-gold"
                disabled={!consentChecked}
                onClick={handleGenerate}
              >
                Generate pairing QR
              </button>
            </div>
          </div>
        )}

        {step === 3 && invitation && (
          <div style={{ display: "flex", flexDirection: "column", gap: 14, alignItems: "center" }}>
            <div className="fg-qr-box">
              <QrCodeSvg value={invitation.pairingUrl} size={184} label={`Family Guard pairing QR for ${invitation.displayName}`} />
              <div className="fg-mono" style={{ fontSize: 14, fontWeight: 600 }}>{invitation.referenceCode}</div>
              <span style={{ fontSize: 12, color: "#4a4f59" }}>
                Single-use link · Status: Awaiting device verification
              </span>
            </div>

            <div style={{ width: "100%", display: "flex", gap: 8 }}>
              <input type="text" readOnly value={invitation.pairingUrl} className="fg-input fg-mono" style={{ flex: 1, fontSize: 12 }} />
              <button type="button" className="fg-btn" onClick={copyLink}>
                {copied ? <Check size={14} /> : <Copy size={14} />}
                {copied ? "Copied" : "Copy link"}
              </button>
            </div>

            <p className="fg-subtext" style={{ textAlign: "center", margin: 0 }}>
              Open the Family Guard Companion app on the Android device and scan this QR code. Status moves to
              <strong> Verified</strong> only after the device confirms pairing and capability checks.
            </p>

            <div style={{ display: "flex", justifyContent: "flex-end", width: "100%" }}>
              <button type="button" className="fg-btn fg-btn-primary" onClick={onClose}>Done</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
