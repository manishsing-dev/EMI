import "./compatibility-workspace.scss";
import { useEffect, useState, type FormEvent } from "react";
import { RefreshCw, Smartphone } from "lucide-react";
import type {
  CompatibilityRow,
  CompatibilityValidation,
  RegisteredDeviceOverviewRow,
  Workspace,
} from "../../../shared/types/model";

export const TARGET_MANUFACTURERS = [
  "Samsung",
  "Google Pixel",
  "Motorola",
  "OnePlus",
  "Oppo",
  "Realme",
  "Vivo",
  "iQOO",
  "Nothing",
  "Xiaomi",
  "Redmi",
  "POCO",
  "Infinix",
  "Tecno",
] as const;

const STATUS_BADGE: Record<CompatibilityRow["overall_status"], string> = {
  fully_compatible: "st-released",
  partial: "st-active",
  simulated_only: "st-reminder",
  untested: "st-reminder",
  unsupported: "st-restricted",
};

const VALIDATION_OPTS: CompatibilityValidation[] = ["untested", "pass", "fail", "blocked"];

export function DeviceCompatibility({ workspace }: { workspace: Workspace }) {
  const api = workspace.compatibility;
  const owner = workspace.role === "owner";
  const [items, setItems] = useState<CompatibilityRow[]>([]);
  const [total, setTotal] = useState(0);
  const [mfgFilter, setMfgFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [search, setSearch] = useState("");
  const [offset, setOffset] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [devItems, setDevItems] = useState<RegisteredDeviceOverviewRow[]>([]);
  const [devTotal, setDevTotal] = useState(0);
  const [devSearch, setDevSearch] = useState("");
  const [devOffset, setDevOffset] = useState(0);

  // Add/Update form state
  const [manufacturer, setManufacturer] = useState<string>("Samsung");
  const [model, setModel] = useState("");
  const [androidVersion, setAndroidVersion] = useState("15");
  const [firmwareVersion, setFirmwareVersion] = useState("");
  const [authorizationStatus, setAuthorizationStatus] =
    useState<CompatibilityRow["authorization_status"]>("unverified_not_authorized");
  const [enrollmentVal, setEnrollmentVal] = useState<CompatibilityValidation>("untested");
  const [emergencyVal, setEmergencyVal] = useState<CompatibilityValidation>("untested");
  const [offlineVal, setOfflineVal] = useState<CompatibilityValidation>("untested");
  const [restoreVal, setRestoreVal] = useState<CompatibilityValidation>("untested");
  const [releaseVal, setReleaseVal] = useState<CompatibilityValidation>("untested");
  const [limitations, setLimitations] = useState("");
  const [evidence, setEvidence] = useState("");
  const [testedDate, setTestedDate] = useState("");
  const limit = 12;

  async function load(nextOffset = offset) {
    if (!api) {
      // Unverified baseline reference list in local demo mode (never claims pass!)
      const baseline: CompatibilityRow[] = TARGET_MANUFACTURERS.map((oem, i) => ({
        id: `ref-${i}`,
        manufacturer: oem,
        model: "Reference profile",
        android_version: "14–16",
        firmware_version: "",
        app_version: "0.9-staging",
        capabilities: {},
        authorization_status: "simulated_only" as const,
        enrollment_validation: "untested" as const,
        emergency_access_validation: "untested" as const,
        offline_recovery_validation: "untested" as const,
        safe_restoration_validation: "untested" as const,
        permanent_release_validation: "untested" as const,
        overall_status: "untested" as const,
        known_limitations: "Physical hardware QA and official financing authorization pending.",
        test_evidence: "",
        last_tested_at: null,
      })).filter(
        (r) =>
          (!mfgFilter || r.manufacturer === mfgFilter) &&
          (!statusFilter || r.overall_status === statusFilter) &&
          (!search.trim() ||
            `${r.manufacturer} ${r.model} ${r.android_version}`
              .toLowerCase()
              .includes(search.trim().toLowerCase())),
      );
      setTotal(baseline.length);
      setItems(baseline.slice(nextOffset, nextOffset + limit));
      return;
    }
    setBusy(true);
    setError("");
    try {
      const res = await api.list({
        manufacturer: mfgFilter,
        status: statusFilter,
        search,
        limit,
        offset: nextOffset,
      });
      setItems(res.items);
      setTotal(res.total);
    } catch (err) {
      setError(
        err && typeof err === "object" && "message" in err
          ? String((err as { message: unknown }).message)
          : "Unable to load compatibility registry.",
      );
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    setOffset(0);
    void load(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, workspace.shop, mfgFilter, statusFilter]);

  async function loadDevices(nextOffset = devOffset) {
    if (!workspace.deviceRegistry) {
      setDevItems([]);
      setDevTotal(0);
      return;
    }
    try {
      const res = await workspace.deviceRegistry.listOverview({
        search: devSearch,
        limit: 12,
        offset: nextOffset,
      });
      setDevItems(res.items);
      setDevTotal(res.total);
    } catch {
      // Non-fatal if Migration #19 not yet applied on live staging
    }
  }

  useEffect(() => {
    setDevOffset(0);
    void loadDevices(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspace.deviceRegistry, workspace.shop]);

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!api) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const saved = await api.upsert({
        manufacturer,
        model: model.trim(),
        androidVersion: androidVersion.trim(),
        firmwareVersion: firmwareVersion.trim(),
        appVersion: "0.9-staging",
        authorizationStatus,
        enrollmentValidation: enrollmentVal,
        emergencyAccessValidation: emergencyVal,
        offlineRecoveryValidation: offlineVal,
        safeRestorationValidation: restoreVal,
        permanentReleaseValidation: releaseVal,
        knownLimitations: limitations.trim(),
        testEvidence: evidence.trim(),
        lastTestedAt: testedDate || null,
      });
      setNotice(`Saved ${saved.manufacturer} ${saved.model} · Status: ${saved.overall_status}`);
      setShowForm(false);
      await load(0);
    } catch (err) {
      setError(
        err && typeof err === "object" && "message" in err
          ? String((err as { message: unknown }).message)
          : "Could not save compatibility entry.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="financing-center compatibility-workspace">
      <section className="financing-hero">
        <div>
          <h2>Universal Android Compatibility Registry</h2>
          <p>
            Tracks all 14 target manufacturers across Android 14–16+. Untested or unauthorized
            devices can never be marked fully compatible.
          </p>
        </div>
        <div className="financing-hero-actions">
          {owner && api && (
            <button
              type="button"
              className="primary"
              onClick={() => setShowForm((v) => !v)}
            >
              <Smartphone size={15} />
              {showForm ? "Close form" : "Record device test"}
            </button>
          )}
          <button
            type="button"
            className="outline"
            disabled={busy}
            onClick={() => void load(offset)}
          >
            <RefreshCw size={15} />
            Refresh
          </button>
        </div>
      </section>

      {error && <div className="financing-alert" role="alert">{error}</div>}
      {notice && <div className="financing-notice" role="status">{notice}</div>}

      {showForm && owner && api && (
        <section className="panel">
          <h3>Log / Update Device Compatibility Result</h3>
          <form className="staff" onSubmit={(e) => void save(e)}>
            <div className="fields">
              <label>
                Manufacturer
                <select value={manufacturer} onChange={(e) => setManufacturer(e.target.value)}>
                  {TARGET_MANUFACTURERS.map((oem) => (
                    <option key={oem} value={oem}>{oem}</option>
                  ))}
                  <option value="Other">Other</option>
                </select>
              </label>
              <label>
                Model *
                <input required maxLength={120} value={model} onChange={(e) => setModel(e.target.value)} placeholder="e.g. Galaxy A55 5G" />
              </label>
              <label>
                Android version *
                <input required maxLength={40} value={androidVersion} onChange={(e) => setAndroidVersion(e.target.value)} placeholder="e.g. 15" />
              </label>
              <label>
                Firmware / build
                <input maxLength={120} value={firmwareVersion} onChange={(e) => setFirmwareVersion(e.target.value)} placeholder="e.g. AP3A.240905.015" />
              </label>
              <label>
                Authorization status
                <select
                  value={authorizationStatus}
                  onChange={(e) =>
                    setAuthorizationStatus(e.target.value as CompatibilityRow["authorization_status"])
                  }
                >
                  <option value="unverified_not_authorized">Unverified / Not authorized</option>
                  <option value="simulated_only">Simulated only</option>
                  <option value="authorized_test_only">Authorized lab test only</option>
                  <option value="authorized_pilot">Authorized pilot (documented)</option>
                </select>
              </label>
              <label>
                Last tested date
                <input type="date" value={testedDate} onChange={(e) => setTestedDate(e.target.value)} />
              </label>
              <label>
                Enrollment
                <select value={enrollmentVal} onChange={(e) => setEnrollmentVal(e.target.value as CompatibilityValidation)}>
                  {VALIDATION_OPTS.map((v) => <option key={v} value={v}>{v}</option>)}
                </select>
              </label>
              <label>
                Emergency access (112/SMS)
                <select value={emergencyVal} onChange={(e) => setEmergencyVal(e.target.value as CompatibilityValidation)}>
                  {VALIDATION_OPTS.map((v) => <option key={v} value={v}>{v}</option>)}
                </select>
              </label>
              <label>
                Offline recovery (72h)
                <select value={offlineVal} onChange={(e) => setOfflineVal(e.target.value as CompatibilityValidation)}>
                  {VALIDATION_OPTS.map((v) => <option key={v} value={v}>{v}</option>)}
                </select>
              </label>
              <label>
                Safe restoration
                <select value={restoreVal} onChange={(e) => setRestoreVal(e.target.value as CompatibilityValidation)}>
                  {VALIDATION_OPTS.map((v) => <option key={v} value={v}>{v}</option>)}
                </select>
              </label>
              <label>
                Permanent release
                <select value={releaseVal} onChange={(e) => setReleaseVal(e.target.value as CompatibilityValidation)}>
                  {VALIDATION_OPTS.map((v) => <option key={v} value={v}>{v}</option>)}
                </select>
              </label>
            </div>
            <label>
              Known limitations
              <input maxLength={1000} value={limitations} onChange={(e) => setLimitations(e.target.value)} placeholder="Battery saver, OEM permissions, etc." />
            </label>
            <label>
              Physical test evidence (required for fully_compatible)
              <input maxLength={2000} value={evidence} onChange={(e) => setEvidence(e.target.value)} placeholder="Test ID, logs, device build, QA reviewer" />
            </label>
            <button className="primary" disabled={busy}>Save compatibility record</button>
          </form>
        </section>
      )}

      <section className="panel">
        <div className="row pad compatibility-toolbar">
          <div className="filter-pills">
            <select aria-label="Filter manufacturer" value={mfgFilter} onChange={(e) => setMfgFilter(e.target.value)}>
              <option value="">All manufacturers (14)</option>
              {TARGET_MANUFACTURERS.map((oem) => (
                <option key={oem} value={oem}>{oem}</option>
              ))}
            </select>
            <select aria-label="Filter compatibility status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="">All statuses</option>
              <option value="untested">Untested</option>
              <option value="simulated_only">Simulated only</option>
              <option value="partial">Partial</option>
              <option value="fully_compatible">Fully compatible</option>
              <option value="unsupported">Unsupported</option>
            </select>
          </div>
          <div className="wizard-inline-input">
            <input
              aria-label="Search compatibility records"
              placeholder="Search model or Android version..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <button type="button" className="outline" onClick={() => { setOffset(0); void load(0); }}>
              Search
            </button>
          </div>
        </div>
        <div className="scroll compatibility-table">
          <table>
            <thead>
              <tr>
                <th>Manufacturer / Model</th>
                <th>Android</th>
                <th>Auth</th>
                <th>Enroll</th>
                <th>Emergency</th>
                <th>Offline</th>
                <th>Restore</th>
                <th>Release</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {items.map((r) => (
                <tr key={r.id}>
                  <td>
                    <strong>{r.manufacturer}</strong>
                    <small>{r.model}</small>
                  </td>
                  <td data-label="Android">{r.android_version}</td>
                  <td data-label="Authorization"><small>{r.authorization_status}</small></td>
                  <td data-label="Enrollment">{r.enrollment_validation}</td>
                  <td data-label="Emergency">{r.emergency_access_validation}</td>
                  <td data-label="Offline">{r.offline_recovery_validation}</td>
                  <td data-label="Restore">{r.safe_restoration_validation}</td>
                  <td data-label="Release">{r.permanent_release_validation}</td>
                  <td data-label="Status">
                    <span className={`financing-state-pill ${STATUS_BADGE[r.overall_status]}`}>
                      {r.overall_status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!items.length && <p className="empty">No compatibility records match this filter.</p>}
        </div>
        <div className="financing-more">
          <small>
            Showing {items.length ? offset + 1 : 0}–{Math.min(offset + limit, total)} of {total}
          </small>
          <div className="financing-hero-actions">
            <button
              type="button"
              className="outline"
              disabled={offset === 0 || busy}
              onClick={() => {
                const prev = Math.max(0, offset - limit);
                setOffset(prev);
                void load(prev);
              }}
            >
              Previous
            </button>
            <button
              type="button"
              className="outline"
              disabled={offset + limit >= total || busy}
              onClick={() => {
                const next = offset + limit;
                setOffset(next);
                void load(next);
              }}
            >
              Next
            </button>
          </div>
        </div>
      </section>

      {workspace.deviceRegistry && (
        <section className="panel">
          <div className="row pad compatibility-toolbar">
            <div>
              <h3>Registered Devices — Requested vs. Verified State</h3>
              <small>
                Simulated operations and unauthorized commercial financing are explicitly labeled.
                A QR scan alone never counts as verified Android management enrollment.
              </small>
            </div>
            <div className="wizard-inline-input">
              <input
                aria-label="Search registered devices"
                placeholder="Search customer, model, serial..."
                value={devSearch}
                onChange={(e) => setDevSearch(e.target.value)}
              />
              <button type="button" className="outline" onClick={() => { setDevOffset(0); void loadDevices(0); }}>
                Search
              </button>
            </div>
          </div>
          <div className="scroll compatibility-table">
            <table>
              <thead>
                <tr>
                  <th>Device</th>
                  <th>Customer / Branch</th>
                  <th>Provider</th>
                  <th>Requested State</th>
                  <th>Verified Device State</th>
                  <th>Last Seen</th>
                  <th>QR Sessions</th>
                </tr>
              </thead>
              <tbody>
                {devItems.map((d) => (
                  <tr key={d.device_id}>
                    <td>
                      <strong>{[d.brand, d.model].filter(Boolean).join(" ")}</strong>
                      <small>•••• {d.serial_tail} · {d.inventory_source}</small>
                    </td>
                    <td data-label="Customer / branch">
                      <strong>{d.customer_name || "Unassigned"}</strong>
                      <small>{d.branch}</small>
                    </td>
                    <td data-label="Provider"><small>{d.selected_provider}</small></td>
                    <td data-label="Requested state"><span className="financing-state-pill st-active">{d.requested_state}</span></td>
                    <td data-label="Verified state">
                      {d.verified_device_state ? (
                        <span className="financing-state-pill st-released">{d.verified_device_state}</span>
                      ) : (
                        <small>No heartbeat yet</small>
                      )}
                    </td>
                    <td data-label="Last seen">
                      <small>
                        {d.last_communication_at
                          ? new Date(d.last_communication_at).toLocaleString("en-IN")
                          : "—"}
                      </small>
                    </td>
                    <td data-label="QR sessions">{d.active_qr_sessions}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!devItems.length && (
              <p className="empty">No registered devices found (apply Migration #19 on live staging if missing).</p>
            )}
          </div>
          <div className="financing-more">
            <small>
              Showing {devItems.length ? devOffset + 1 : 0}–{Math.min(devOffset + 12, devTotal)} of {devTotal}
            </small>
            <div className="financing-hero-actions">
              <button
                type="button"
                className="outline"
                disabled={devOffset === 0}
                onClick={() => { const p = Math.max(0, devOffset - 12); setDevOffset(p); void loadDevices(p); }}
              >
                Previous
              </button>
              <button
                type="button"
                className="outline"
                disabled={devOffset + 12 >= devTotal}
                onClick={() => { const n = devOffset + 12; setDevOffset(n); void loadDevices(n); }}
              >
                Next
              </button>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
