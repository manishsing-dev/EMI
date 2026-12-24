import { useState, type FormEvent } from "react";
import { Download, ShieldCheck, Smartphone, UserPlus } from "lucide-react";
import type { FamilyDevice, FamilyGuardStore, PersonalizationSettings } from "../types";
import { buildExportPayload, ENROLLMENT_LABELS, ROLE_LABELS, triggerJsonDownload } from "../state";
import { Switch } from "./Switch";

interface SettingsViewProps {
  store: FamilyGuardStore;
  onUpdatePersonalization: (patch: Partial<PersonalizationSettings>) => void;
  onUpdateNotificationPref: (key: keyof PersonalizationSettings["notifications"], value: boolean) => void;
  onOpenInvite: () => void;
  onOpenReleaseWizard: (device: FamilyDevice) => void;
  onCreateFamily: (name: string) => void;
  onSwitchFamily: (familyId: string) => void;
  onArchiveMember: (memberId: string, archive: boolean) => void;
  onUnlinkDevice: (deviceId: string) => void;
  onDeleteEligibleData: () => void;
  onResetDemoWorkspace: () => void;
}

type SettingsTab = "family" | "personalization" | "compatibility" | "data" | "security";

const COMPAT_MATRIX = [
  { version: "Android 15 (SDK 35)", oems: "Pixel, OnePlus, Samsung", supervised: "Supported", voluntary: "Supported", notes: "Foreground location indicator & notification permission enforced." },
  { version: "Android 14 (SDK 34)", oems: "Samsung, Moto, Xiaomi", supervised: "Supported", voluntary: "Supported", notes: "Battery optimization guide needed on select OEM skins." },
  { version: "Android 13 (SDK 33)", oems: "Pixel, Samsung, Realme", supervised: "Supported", voluntary: "Supported", notes: "Runtime POST_NOTIFICATIONS prompt required." },
  { version: "Android 11–12 (SDK 30–32)", oems: "Major OEMs", supervised: "Supported", voluntary: "Supported", notes: "Standard background location flow with explicit OS prompt." },
  { version: "Android 10 & below", oems: "Legacy devices", supervised: "Limited", voluntary: "Supported", notes: "Recommended to upgrade OS for latest safety APIs." },
];

export function SettingsView({
  store,
  onUpdatePersonalization,
  onUpdateNotificationPref,
  onOpenInvite,
  onOpenReleaseWizard,
  onCreateFamily,
  onSwitchFamily,
  onArchiveMember,
  onUnlinkDevice,
  onDeleteEligibleData,
  onResetDemoWorkspace,
}: SettingsViewProps) {
  const [tab, setTab] = useState<SettingsTab>("family");
  const [newFamilyName, setNewFamilyName] = useState("");
  const [confirmCleanup, setConfirmCleanup] = useState(false);

  const activeFamily = store.families.find((f) => f.id === store.activeFamilyId);
  const members = store.members.filter((m) => m.familyId === store.activeFamilyId);
  const devices = store.devices.filter((d) => d.familyId === store.activeFamilyId);
  const archivedCount = members.filter((m) => m.archivedAt).length;
  const releasedCount = devices.filter((d) => d.enrollmentStatus === "released" || d.unlinkedAt).length;

  function handleCreateFamily(e: FormEvent) {
    e.preventDefault();
    if (newFamilyName.trim().length < 2) return;
    onCreateFamily(newFamilyName.trim());
    setNewFamilyName("");
  }

  return (
    <>
      <section className="fg-panel fg-panel-tight">
        <div className="fg-tabs" role="tablist" aria-label="Settings sections">
          {(
            [
              ["family", "Family & enrollment"],
              ["personalization", "Personalization"],
              ["compatibility", "Android matrix"],
              ["data", "Data protection"],
              ["security", "Privacy & security"],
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

      {tab === "family" && (
        <div className="fg-grid-2">
          <section className="fg-panel">
            <div className="fg-panel-head">
              <div>
                <h3>Families</h3>
                <p className="fg-subtext">Multi-family workspaces stay strictly isolated from one another.</p>
              </div>
            </div>
            <div className="fg-list" style={{ marginBottom: 14 }}>
              {store.families.map((f) => (
                <div key={f.id} className="fg-row">
                  <div>
                    <div className="fg-row-title">{f.name}</div>
                    <div className="fg-subtext">
                      {f.timezone} · Location retention {f.locationRetentionDays} days
                    </div>
                  </div>
                  {f.id === store.activeFamilyId ? (
                    <span className="fg-state-text fg-state-gold">Active</span>
                  ) : (
                    <button
                      type="button"
                      className="fg-btn fg-btn-sm"
                      onClick={() => onSwitchFamily(f.id)}
                    >
                      Switch
                    </button>
                  )}
                </div>
              ))}
            </div>
            <form onSubmit={handleCreateFamily} className="fg-toolbar">
              <input
                type="text"
                className="fg-input fg-search"
                placeholder="New family workspace name"
                value={newFamilyName}
                onChange={(e) => setNewFamilyName(e.target.value)}
              />
              <button type="submit" className="fg-btn fg-btn-sm fg-btn-primary">Create family</button>
            </form>
          </section>

          <section className="fg-panel">
            <div className="fg-panel-head">
              <div>
                <h3>Members &amp; invitations</h3>
                <p className="fg-subtext">Separate guardians, voluntary adults, and supervised children.</p>
              </div>
              <button type="button" className="fg-btn fg-btn-sm fg-btn-primary" onClick={onOpenInvite}>
                <UserPlus size={14} /> Invite &amp; enroll
              </button>
            </div>
            <div className="fg-list">
              {members.map((m) => (
                <div key={m.id} className="fg-row">
                  <div>
                    <div className="fg-row-title">
                      {m.displayName} {m.archivedAt ? "(Archived)" : ""}
                    </div>
                    <div className="fg-subtext">
                      {ROLE_LABELS[m.role]} · •••• {m.contactTail}
                    </div>
                  </div>
                  {m.role !== "primary_guardian" && (
                    <button
                      type="button"
                      className="fg-btn fg-btn-sm"
                      onClick={() => onArchiveMember(m.id, !m.archivedAt)}
                    >
                      {m.archivedAt ? "Restore" : "Archive"}
                    </button>
                  )}
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {tab === "personalization" && (
        <div className="fg-grid-2">
          <section className="fg-panel">
            <div className="fg-panel-head">
              <h3>Appearance &amp; accessibility</h3>
            </div>
            <div className="fg-list">
              <div className="fg-row">
                <div>
                  <div className="fg-row-title">Theme</div>
                  <div className="fg-subtext">Light, dark, or match device appearance.</div>
                </div>
                <select
                  className="fg-select"
                  value={store.personalization.theme}
                  onChange={(e) =>
                    onUpdatePersonalization({ theme: e.target.value as PersonalizationSettings["theme"] })
                  }
                  aria-label="Theme preference"
                >
                  <option value="system">System</option>
                  <option value="light">Light</option>
                  <option value="dark">Dark</option>
                </select>
              </div>
              <div className="fg-row">
                <div>
                  <div className="fg-row-title">Time format</div>
                  <div className="fg-subtext">Applied across location updates and schedules.</div>
                </div>
                <select
                  className="fg-select"
                  value={store.personalization.timeFormat}
                  onChange={(e) =>
                    onUpdatePersonalization({ timeFormat: e.target.value as "12h" | "24h" })
                  }
                  aria-label="Time format"
                >
                  <option value="12h">12-hour</option>
                  <option value="24h">24-hour</option>
                </select>
              </div>
              <div className="fg-row">
                <div>
                  <div className="fg-row-title">Language</div>
                  <div className="fg-subtext">Display language preference.</div>
                </div>
                <select
                  className="fg-select"
                  value={store.personalization.language}
                  onChange={(e) =>
                    onUpdatePersonalization({ language: e.target.value as PersonalizationSettings["language"] })
                  }
                  aria-label="Language"
                >
                  <option value="English">English</option>
                  <option value="Hindi">Hindi</option>
                  <option value="Spanish">Spanish</option>
                </select>
              </div>
              <div className="fg-row">
                <div>
                  <div className="fg-row-title">Larger text</div>
                  <div className="fg-subtext">Increases base reading size for comfort.</div>
                </div>
                <Switch
                  checked={store.personalization.largeText}
                  onChange={(v) => onUpdatePersonalization({ largeText: v })}
                  label="Toggle larger text"
                />
              </div>
              <div className="fg-row">
                <div>
                  <div className="fg-row-title">Reduce motion</div>
                  <div className="fg-subtext">Minimizes interface transitions.</div>
                </div>
                <Switch
                  checked={store.personalization.reducedMotion}
                  onChange={(v) => onUpdatePersonalization({ reducedMotion: v })}
                  label="Toggle reduce motion"
                />
              </div>
              <div className="fg-row">
                <div>
                  <div className="fg-row-title">Family wallpaper (child devices only)</div>
                  <div className="fg-subtext">Never changes wallpapers on adult family phones.</div>
                </div>
                <Switch
                  checked={store.personalization.childFamilyWallpaper}
                  onChange={(v) => onUpdatePersonalization({ childFamilyWallpaper: v })}
                  label="Toggle optional family wallpaper for child devices"
                />
              </div>
            </div>
          </section>

          <section className="fg-panel">
            <div className="fg-panel-head">
              <h3>Notification preferences</h3>
            </div>
            <div className="fg-list">
              {(
                [
                  ["safeZoneArrival", "Safe-zone arrival"],
                  ["safeZoneDeparture", "Safe-zone departure"],
                  ["lowBattery", "Low battery warnings"],
                  ["deviceOffline", "Device offline alerts"],
                  ["screenTimeLimit", "Screen-time limit reached"],
                  ["timeRequests", "Additional time requests"],
                  ["enrollmentEvents", "Enrollment updates & failures"],
                  ["policyChanges", "Policy sync confirmations"],
                  ["releaseConfirmation", "Device release confirmations"],
                ] as const
              ).map(([key, label]) => (
                <div key={key} className="fg-row">
                  <span className="fg-row-title">{label}</span>
                  <Switch
                    checked={store.personalization.notifications[key]}
                    onChange={(v) => onUpdateNotificationPref(key, v)}
                    label={label}
                  />
                </div>
              ))}
              <div className="fg-row">
                <div>
                  <div className="fg-row-title">Emergency SOS</div>
                  <div className="fg-subtext">Always active for family safety.</div>
                </div>
                <span className="fg-state-text fg-state-gold">Always on</span>
              </div>
            </div>
          </section>
        </div>
      )}

      {tab === "compatibility" && (
        <section className="fg-panel">
          <div className="fg-panel-head">
            <div>
              <h3>Android compatibility matrix</h3>
              <p className="fg-subtext">Official Android APIs only — unsupported controls are clearly labeled.</p>
            </div>
          </div>
          <div className="fg-table-wrap">
            <table className="fg-table">
              <thead>
                <tr>
                  <th>Android version</th>
                  <th>Tested OEM families</th>
                  <th>Child supervised</th>
                  <th>Adult voluntary</th>
                  <th>Notes</th>
                </tr>
              </thead>
              <tbody>
                {COMPAT_MATRIX.map((row) => (
                  <tr key={row.version}>
                    <td><strong>{row.version}</strong></td>
                    <td>{row.oems}</td>
                    <td>{row.supervised}</td>
                    <td>{row.voluntary}</td>
                    <td style={{ color: "var(--fg-ink-secondary)" }}>{row.notes}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === "data" && (
        <div className="fg-grid-2">
          <section className="fg-panel">
            <div className="fg-panel-head">
              <div>
                <h3>Backup, export &amp; retention</h3>
                <p className="fg-subtext">Updates never delete existing family data automatically.</p>
              </div>
            </div>
            <div className="fg-list">
              <div className="fg-row">
                <div>
                  <div className="fg-row-title">Export family backup (JSON)</div>
                  <div className="fg-subtext">Includes members, devices, policies, safe zones, and audit history.</div>
                </div>
                <button
                  type="button"
                  className="fg-btn fg-btn-sm fg-btn-primary"
                  onClick={() =>
                    triggerJsonDownload(
                      `family-guard-backup-${activeFamily?.id ?? "family"}.json`,
                      buildExportPayload(store),
                    )
                  }
                >
                  <Download size={14} /> Export
                </button>
              </div>
              <div className="fg-row">
                <div>
                  <div className="fg-row-title">Archived members</div>
                  <div className="fg-subtext">{archivedCount} archived · historical SOS &amp; audit logs preserved.</div>
                </div>
                <span className="fg-state-text fg-state-muted fg-tabular">{archivedCount}</span>
              </div>
              <div className="fg-row">
                <div>
                  <div className="fg-row-title">Released / unlinked devices</div>
                  <div className="fg-subtext">{releasedCount} device record(s) eligible for cleanup after review.</div>
                </div>
                <button
                  type="button"
                  className="fg-btn fg-btn-sm"
                  disabled={releasedCount === 0}
                  onClick={() => setConfirmCleanup((v) => !v)}
                >
                  Clean eligible
                </button>
              </div>
              {confirmCleanup && (
                <div className="fg-banner warn">
                  <div>
                    <strong>Confirm eligible cleanup</strong>
                    <div className="fg-subtext">Removes unlinked/released device placeholders only. Active members, SOS logs, and audit history stay protected.</div>
                  </div>
                  <button
                    type="button"
                    className="fg-btn fg-btn-sm fg-btn-danger-solid"
                    onClick={() => {
                      onDeleteEligibleData();
                      setConfirmCleanup(false);
                    }}
                  >
                    Confirm delete
                  </button>
                </div>
              )}
              <div className="fg-row">
                <div>
                  <div className="fg-row-title">Reset local demo preview</div>
                  <div className="fg-subtext">Restores sample Sharma Family data in this browser only.</div>
                </div>
                <button type="button" className="fg-btn fg-btn-sm fg-btn-danger" onClick={onResetDemoWorkspace}>
                  Reset sample data
                </button>
              </div>
            </div>
          </section>

          <section className="fg-panel">
            <div className="fg-panel-head">
              <div>
                <h3>Unlink &amp; release devices</h3>
                <p className="fg-subtext">Always run the 8-step release wizard before removing an enrolled device.</p>
              </div>
            </div>
            <div className="fg-list">
              {devices.map((d) => (
                <div key={d.id} className="fg-row">
                  <div className="fg-row-lead">
                    <Smartphone size={16} color="var(--fg-ink-muted)" />
                    <div>
                      <div className="fg-row-title">{d.deviceName}</div>
                      <div className="fg-subtext">{ENROLLMENT_LABELS[d.enrollmentStatus]}</div>
                    </div>
                  </div>
                  <div className="fg-row-actions">
                    {d.enrollmentStatus === "released" ? (
                      <button
                        type="button"
                        className="fg-btn fg-btn-sm"
                        onClick={() => onUnlinkDevice(d.id)}
                      >
                        Unlink record
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="fg-btn fg-btn-sm fg-btn-danger"
                        onClick={() => onOpenReleaseWizard(d)}
                      >
                        Release wizard
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {tab === "security" && (
        <section className="fg-panel">
          <div className="fg-panel-head">
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <ShieldCheck size={18} color="var(--fg-gold)" />
              <h3>Privacy &amp; security guarantees</h3>
            </div>
          </div>
          <div className="fg-grid-2">
            <div>
              <strong>Strict family data isolation</strong>
              <p className="fg-subtext">
                Supabase schema migration <span className="fg-mono">20261223001300_family_guard_platform.sql</span> applies
                Row-Level Security across every <span className="fg-mono">fg_*</span> table so no family can read another family&apos;s
                members, devices, locations, or activity.
              </p>
            </div>
            <div>
              <strong>Consent-first location &amp; policies</strong>
              <p className="fg-subtext">
                Adult accounts stay voluntary and cannot receive child parental-control policies. Enrollment tokens are
                stored solely as SHA-256 hashes with single-use expiry.
              </p>
            </div>
            <div>
              <strong>No covert surveillance</strong>
              <p className="fg-subtext">
                Family Guard never accesses private photos, messages, passwords, call recordings, or microphone feeds,
                and never hides its companion app presence on Android.
              </p>
            </div>
            <div>
              <strong>Emergency access preserved</strong>
              <p className="fg-subtext">
                Emergency calling (112, 100, 108) and trusted guardian contact always stay available regardless of
                bedtime, school, or focus schedules.
              </p>
            </div>
          </div>
        </section>
      )}
    </>
  );
}
