import { useEffect, useState } from "react";
import { Lock, LockKeyhole, Unlock, Trash2, QrCode, Users, Smartphone, Package, RefreshCw } from "lucide-react";
import type { DeviceControlAction, DeviceFinancingRow, Workspace } from "./model";
import { connect } from "./hosted";
import { formatDateTimeIST } from "./design-system/utilities/format";
import { QrCodeSvg } from "./qr-code";

type Employee = {
  id: string;
  name: string;
  employee_code: string;
  department: string;
  phone: string;
  active: boolean;
  created_at: string;
  updated_at: string;
};

type Assignment = {
  id: string;
  loan: string;
  device: string;
  employee_id: string;
  employee_name: string;
  employee_code: string;
  department: string;
  employee_phone: string;
  assigned_at: string;
  returned_at: string | null;
  note: string;
};

type ManagedAppReq = {
  id: string;
  package_name: string;
  display_name: string;
  action_type: "install" | "remove";
  status: string;
  requested_at: string;
};

function confirmedLockLabel(row: DeviceFinancingRow): string {
  const state = row.latest_heartbeat?.applied_state || "";
  if (!state) return "Unconfirmed (no check-in yet)";
  if (state === "FULL_RESTRICTED") return "Full kiosk lock (confirmed by phone)";
  if (state === "PARTIAL_RESTRICTED") return "Partial lock (confirmed by phone)";
  if (state === "ACTIVE_UNRESTRICTED") return "Unlocked (confirmed by phone)";
  if (state === "RELEASED_COMPLETED") return "Released (confirmed by phone)";
  if (state.startsWith("SIMULATED")) return "Simulated only (no OS lock)";
  if (state.includes("FAILED")) return `Failed on phone (${state})`;
  return state;
}

export function CorporateMdmConsole({
  workspace,
  rows,
  onReload,
}: {
  workspace: Workspace;
  rows: DeviceFinancingRow[];
  onReload: () => Promise<void>;
}) {
  const owner = workspace.role === "owner";
  const client = connect();
  const [tab, setTab] = useState<"devices" | "employees" | "apps" | "settings" | "controls" | "consent">("devices");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");

  const [employees, setEmployees] = useState<Employee[]>([]);
  const [empSearch, setEmpSearch] = useState("");
  const [editingEmp, setEditingEmp] = useState<Partial<Employee>>({
    name: "",
    employee_code: "",
    department: "",
    phone: "",
  });

  const [selectedLoan, setSelectedLoan] = useState("");
  const [assignEmpId, setAssignEmpId] = useState("");
  const [assignNote, setAssignNote] = useState("");
  const [history, setHistory] = useState<Assignment[]>([]);
  const [qrToken, setQrToken] = useState<Record<string, string>>({});

  const [wipeOpen, setWipeOpen] = useState(false);
  const [wipeConfirmId, setWipeConfirmId] = useState("");
  const [wipeReason, setWipeReason] = useState("");

  const [apps, setApps] = useState<ManagedAppReq[]>([]);
  const [appPkg, setAppPkg] = useState("");
  const [appName, setAppName] = useState("");
  const [appAction, setAppAction] = useState<"install" | "remove">("install");

  const [companyName, setCompanyName] = useState("");
  const [supportPhone, setSupportPhone] = useState("");
  const [companyAddress, setCompanyAddress] = useState("");
  const [returnMessage, setReturnMessage] = useState("If found, please return to the company IT department.");
  const [lockFields, setLockFields] = useState<Record<string, boolean>>({
    show_company_name: true,
    show_logo: true,
    show_employee_name: true,
    show_employee_code: true,
    show_department: true,
    show_device_model: true,
    show_serial_tail: true,
    show_asset_id: true,
    show_support_phone: true,
    show_return_message: true,
    show_home_address: false,
    show_personal_mobile: false,
  });

  const [policyFlags, setPolicyFlags] = useState<Record<string, boolean>>({
    camera_disabled: false,
    screenshots_disabled: false,
    usb_file_transfer_disabled: false,
    external_storage_disabled: false,
    bluetooth_sharing_disabled: false,
    printing_disabled: false,
    unknown_sources_disabled: true,
    hotspot_disabled: false,
    wifi_config_disabled: false,
    factory_reset_disabled: true,
    safe_boot_disabled: true,
    debugging_features_disabled: true,
    add_user_disabled: true,
    modify_accounts_disabled: false,
  });
  const [policyMinPwd, setPolicyMinPwd] = useState(6);

  const [consentTitle, setConsentTitle] = useState("Company Phone Acceptable Use & Device Management");
  const [consentBody, setConsentBody] = useState(
    "This device is company-owned. IT may apply restrictions, lock, unlock, release, or remotely wipe it. Personal contacts, SMS, call logs, photos, and background location are not monitored. Contact IT support for questions.",
  );

  const selected = rows.find((r) => r.loan === selectedLoan) || rows[0] || null;

  async function loadEmployees(search = empSearch) {
    if (!client) return;
    const { data, error: err } = await client.rpc("corporate_list_employees", {
      p_shop: workspace.shop,
      p_search: search || null,
    });
    if (err) throw err;
    setEmployees((data as Employee[]) ?? []);
  }

  async function loadHistory(loanId?: string) {
    if (!client) return;
    const { data, error: err } = await client.rpc("corporate_assignment_history", {
      p_shop: workspace.shop,
      p_loan: loanId || null,
    });
    if (err) throw err;
    setHistory((data as Assignment[]) ?? []);
  }

  async function loadApps() {
    if (!client) return;
    const { data, error: err } = await client.rpc("corporate_list_managed_apps", {
      p_shop: workspace.shop,
    });
    if (err) throw err;
    setApps((data as ManagedAppReq[]) ?? []);
  }

  async function refreshAll() {
    setError("");
    try {
      await onReload();
      if (client) {
        await Promise.all([
          loadEmployees().catch(() => {}),
          loadHistory(selected?.loan).catch(() => {}),
          loadApps().catch(() => {}),
        ]);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to refresh company assets.");
    }
  }

  useEffect(() => {
    void refreshAll();
  }, [workspace.shop, selected?.loan]);

  async function runDeviceCommand(action: DeviceControlAction, reason: string) {
    if (!selected || !workspace.deviceFinancing) return;
    setBusy(true);
    setError("");
    setFeedback("");
    try {
      await workspace.deviceFinancing.issueCommand(selected.loan, action, reason);
      await onReload();
      setFeedback("Command queued. Status changes only after the phone confirms execution.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Command failed.");
    } finally {
      setBusy(false);
    }
  }

  async function saveEmployee() {
    if (!client || !editingEmp.name?.trim() || !editingEmp.employee_code?.trim()) {
      setError("Employee name and employee code are required.");
      return;
    }
    setBusy(true);
    setError("");
    setFeedback("");
    try {
      const { error: err } = await client.rpc("corporate_upsert_employee", {
        p_shop: workspace.shop,
        p_id: editingEmp.id || null,
        p_name: editingEmp.name.trim(),
        p_employee_code: editingEmp.employee_code.trim(),
        p_department: editingEmp.department?.trim() || "",
        p_phone: editingEmp.phone?.trim() || "",
      });
      if (err) throw err;
      setEditingEmp({ name: "", employee_code: "", department: "", phone: "" });
      await loadEmployees();
      setFeedback("Employee saved. Assigned phones refresh on next sync.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save employee.");
    } finally {
      setBusy(false);
    }
  }

  async function toggleEmployeeActive(emp: Employee) {
    if (!client) return;
    setBusy(true);
    setError("");
    try {
      const { error: err } = await client.rpc("corporate_set_employee_active", {
        p_shop: workspace.shop,
        p_id: emp.id,
        p_active: !emp.active,
      });
      if (err) throw err;
      await loadEmployees();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not update employee status.");
    } finally {
      setBusy(false);
    }
  }

  async function assignDevice() {
    if (!client || !selected || !assignEmpId) return;
    setBusy(true);
    setError("");
    setFeedback("");
    try {
      const { error: err } = await client.rpc("corporate_assign_device", {
        p_shop: workspace.shop,
        p_loan: selected.loan,
        p_employee_id: assignEmpId,
        p_note: assignNote.trim(),
      });
      if (err) throw err;
      setAssignNote("");
      await Promise.all([onReload(), loadHistory(selected.loan)]);
      setFeedback("Device assigned to employee. Assignment history logged.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Assignment failed.");
    } finally {
      setBusy(false);
    }
  }

  async function returnDevice() {
    if (!client || !selected) return;
    setBusy(true);
    setError("");
    setFeedback("");
    try {
      const { error: err } = await client.rpc("corporate_return_device", {
        p_shop: workspace.shop,
        p_loan: selected.loan,
        p_note: assignNote.trim() || "Returned to company inventory",
      });
      if (err) throw err;
      setAssignNote("");
      await Promise.all([onReload(), loadHistory(selected.loan)]);
      setFeedback("Device marked returned.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Return failed.");
    } finally {
      setBusy(false);
    }
  }

  async function issueQr() {
    if (!selected || !workspace.deviceFinancing) return;
    setBusy(true);
    setError("");
    try {
      const tok = await workspace.deviceFinancing.issueEnrollmentToken(selected.loan);
      setQrToken((prev) => ({ ...prev, [selected.loan]: tok }));
      setFeedback("Single-use enrollment QR generated. Scan on the employee's company phone.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to generate enrollment QR.");
    } finally {
      setBusy(false);
    }
  }

  async function submitRemoteWipe() {
    if (!client || !selected) return;
    setBusy(true);
    setError("");
    setFeedback("");
    try {
      const { error: err } = await client.rpc("issue_corporate_remote_wipe", {
        p_shop: workspace.shop,
        p_loan: selected.loan,
        p_confirm_asset_id: wipeConfirmId.trim(),
        p_reason: wipeReason.trim(),
      });
      if (err) throw err;
      setWipeOpen(false);
      setWipeConfirmId("");
      setWipeReason("");
      await onReload();
      setFeedback("Remote wipe command queued and audited. Phone will erase when it next checks in.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Remote wipe rejected.");
    } finally {
      setBusy(false);
    }
  }

  async function requestManagedApp() {
    if (!client || !appPkg.trim() || !appName.trim()) return;
    setBusy(true);
    setError("");
    setFeedback("");
    try {
      const { error: err } = await client.rpc("corporate_request_managed_app", {
        p_shop: workspace.shop,
        p_package_name: appPkg.trim(),
        p_display_name: appName.trim(),
        p_action_type: appAction,
      });
      if (err) throw err;
      setAppPkg("");
      setAppName("");
      await loadApps();
      setFeedback("App request recorded (status: awaiting Google Enterprise binding).");
    } catch (e) {
      setError(e instanceof Error ? e.message : "App request failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="financing-center">
      <section className="financing-hero">
        <div>
          <h2>Safety Guard — Company Asset Console</h2>
          <p>Manage company-owned sales devices, employee assignments, enrollment QR codes, and Device Owner controls.</p>
        </div>
        <button type="button" className="outline" disabled={busy} onClick={() => void refreshAll()}>
          <RefreshCw size={15} /> Refresh
        </button>
      </section>

      <div className="financing-hero-actions">
        <button type="button" className={tab === "devices" ? "primary" : "outline"} onClick={() => setTab("devices")}>
          <Smartphone size={15} /> Assets ({rows.length})
        </button>
        <button type="button" className={tab === "employees" ? "primary" : "outline"} onClick={() => setTab("employees")}>
          <Users size={15} /> Employees ({employees.length})
        </button>
        <button type="button" className={tab === "controls" ? "primary" : "outline"} onClick={() => setTab("controls")}>
          <Lock size={15} /> Controls
        </button>
        <button type="button" className={tab === "settings" ? "primary" : "outline"} onClick={() => setTab("settings")}>
          Branding &amp; Lock Screen
        </button>
        <button type="button" className={tab === "consent" ? "primary" : "outline"} onClick={() => setTab("consent")}>
          Consent
        </button>
        <button type="button" className={tab === "apps" ? "primary" : "outline"} onClick={() => setTab("apps")}>
          <Package size={15} /> Managed Apps
        </button>
      </div>

      {error && <div className="financing-alert" role="alert">{error}</div>}
      {feedback && <div className="financing-notice" role="status">{feedback}</div>}

      {tab === "devices" && (
        <section className="panel">
          <div className="fields">
            <label>
              Select company asset
              <select value={selected?.loan || ""} onChange={(e) => setSelectedLoan(e.target.value)}>
                {rows.map((r) => (
                  <option key={r.loan} value={r.loan}>
                    {r.model} (••••{r.serial_tail}) — {r.customer_name} [{r.loan.slice(0, 8).toUpperCase()}]
                  </option>
                ))}
              </select>
            </label>
          </div>

          {selected && (
            <>
              <div className="compact-status-grid">
                <div><span>Asset ID</span><strong>{selected.loan.slice(0, 8).toUpperCase()}</strong></div>
                <div><span>Device</span><strong>{selected.brand ? `${selected.brand} ` : ""}{selected.model} (••••{selected.serial_tail})</strong></div>
                <div><span>Assigned employee</span><strong>{selected.customer_name}</strong></div>
                <div><span>Last sync</span><strong>{selected.latest_heartbeat ? formatDateTimeIST(selected.latest_heartbeat.recorded_at) : "Never synced"}</strong></div>
                <div><span>Requested lock state</span><strong>{selected.active_tier}</strong></div>
                <div><span>Confirmed by phone</span><strong>{confirmedLockLabel(selected)}</strong></div>
              </div>

              {owner && (
                <div className="quick-control-actions">
                  <button type="button" className="outline" disabled={busy} onClick={() => void runDeviceCommand("request_partial_restriction", "Company partial lock")}>
                    <Lock size={15} /> Partial lock
                  </button>
                  <button type="button" className="outline" disabled={busy} onClick={() => void runDeviceCommand("request_full_restriction", "Company full kiosk lock")}>
                    <LockKeyhole size={15} /> Full kiosk lock
                  </button>
                  <button type="button" className="primary" disabled={busy} onClick={() => void runDeviceCommand("restore_access", "Company admin unlock")}>
                    <Unlock size={15} /> Unlock
                  </button>
                  <button type="button" className="outline" disabled={busy} onClick={() => void runDeviceCommand("release_permanently", "Company asset release")}>
                    Release asset
                  </button>
                  <button type="button" className="outline" disabled={busy} onClick={() => setWipeOpen((v) => !v)}>
                    <Trash2 size={15} /> Remote wipe
                  </button>
                  <button type="button" className="primary" disabled={busy} onClick={() => void issueQr()}>
                    <QrCode size={15} /> Enrollment QR
                  </button>
                </div>
              )}

              {wipeOpen && owner && (
                <div className="financing-alert" role="alertdialog" aria-label="Confirm remote wipe">
                  <p><strong>Confirm remote factory wipe</strong> — Type asset ID <code>{selected.loan.slice(0, 8).toUpperCase()}</code> to confirm:</p>
                  <div className="fields">
                    <label>
                      Confirm asset ID
                      <input value={wipeConfirmId} onChange={(e) => setWipeConfirmId(e.target.value)} placeholder={selected.loan.slice(0, 8).toUpperCase()} />
                    </label>
                    <label>
                      Reason (required for audit log)
                      <input value={wipeReason} onChange={(e) => setWipeReason(e.target.value)} placeholder="e.g. Lost field sales handset" />
                    </label>
                  </div>
                  <div className="financing-hero-actions">
                    <button type="button" className="primary" disabled={busy || !wipeConfirmId.trim() || wipeReason.trim().length < 5} onClick={() => void submitRemoteWipe()}>
                      Queue remote wipe
                    </button>
                    <button type="button" className="outline" onClick={() => setWipeOpen(false)}>Cancel</button>
                  </div>
                </div>
              )}

              {qrToken[selected.loan] && (
                <div className="qr-box">
                  <QrCodeSvg
                    value={JSON.stringify({ agreement_id: selected.loan, enrollment_token: qrToken[selected.loan] })}
                    size={200}
                    label="Single-use company device enrollment QR"
                  />
                  <small>Single-use enrollment QR for asset {selected.loan.slice(0, 8).toUpperCase()}. No employee password needed.</small>
                </div>
              )}

              {owner && (
                <div className="financing-card">
                  <h3>Assign / Reassign / Return Asset</h3>
                  <div className="fields">
                    <label>
                      Employee
                      <select value={assignEmpId} onChange={(e) => setAssignEmpId(e.target.value)}>
                        <option value="">Select active employee…</option>
                        {employees.filter((e) => e.active).map((e) => (
                          <option key={e.id} value={e.id}>{e.name} ({e.employee_code}) · {e.department || "General"}</option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Assignment note
                      <input value={assignNote} onChange={(e) => setAssignNote(e.target.value)} placeholder="e.g. Issued for field sales route" />
                    </label>
                  </div>
                  <div className="financing-hero-actions">
                    <button type="button" className="primary" disabled={busy || !assignEmpId} onClick={() => void assignDevice()}>Assign / Reassign</button>
                    <button type="button" className="outline" disabled={busy} onClick={() => void returnDevice()}>Mark returned</button>
                  </div>
                </div>
              )}

              <div className="financing-card">
                <h3>Assignment History ({history.length})</h3>
                {history.length ? (
                  <ul className="financing-log">
                    {history.map((h) => (
                      <li key={h.id}>
                        <strong>{h.employee_name} ({h.employee_code})</strong> · {h.department || "General"} · Assigned {formatDateTimeIST(h.assigned_at)}
                        {h.returned_at ? ` · Returned ${formatDateTimeIST(h.returned_at)}` : " · Active"}
                        {h.note ? <small>{h.note}</small> : null}
                      </li>
                    ))}
                  </ul>
                ) : <p className="location-empty-note">No assignment history recorded yet.</p>}
              </div>
            </>
          )}
        </section>
      )}

      {tab === "employees" && (
        <section className="panel">
          <div className="fields">
            <label>
              Search employees
              <input value={empSearch} onChange={(e) => { setEmpSearch(e.target.value); void loadEmployees(e.target.value); }} placeholder="Name, code, department, or phone" />
            </label>
          </div>
          {owner && (
            <div className="financing-card">
              <h3>{editingEmp.id ? "Edit Employee" : "Add Employee"}</h3>
              <div className="fields">
                <label>Full name<input value={editingEmp.name || ""} onChange={(e) => setEditingEmp({ ...editingEmp, name: e.target.value })} /></label>
                <label>Employee code<input value={editingEmp.employee_code || ""} onChange={(e) => setEditingEmp({ ...editingEmp, employee_code: e.target.value })} placeholder="EMP-101" /></label>
                <label>Department<input value={editingEmp.department || ""} onChange={(e) => setEditingEmp({ ...editingEmp, department: e.target.value })} placeholder="Field Sales" /></label>
                <label>Phone<input value={editingEmp.phone || ""} onChange={(e) => setEditingEmp({ ...editingEmp, phone: e.target.value })} placeholder="+91…" /></label>
              </div>
              <div className="financing-hero-actions">
                <button type="button" className="primary" disabled={busy} onClick={() => void saveEmployee()}>Save employee</button>
                {editingEmp.id && <button type="button" className="outline" onClick={() => setEditingEmp({ name: "", employee_code: "", department: "", phone: "" })}>Cancel edit</button>}
              </div>
            </div>
          )}
          <div className="scroll">
            <table>
              <thead>
                <tr><th>Name</th><th>Code</th><th>Department</th><th>Phone</th><th>Status</th><th>Action</th></tr>
              </thead>
              <tbody>
                {employees.map((e) => (
                  <tr key={e.id}>
                    <td>{e.name}</td>
                    <td>{e.employee_code}</td>
                    <td>{e.department || "—"}</td>
                    <td>{e.phone || "—"}</td>
                    <td>{e.active ? "Active" : "Inactive"}</td>
                    <td>
                      {owner && (
                        <div className="financing-hero-actions">
                          <button type="button" className="outline" onClick={() => setEditingEmp(e)}>Edit</button>
                          <button type="button" className="outline" onClick={() => void toggleEmployeeActive(e)}>
                            {e.active ? "Deactivate" : "Activate"}
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === "apps" && (
        <section className="panel">
          <h3>Managed Google Play App Requests</h3>
          <p className="location-empty-note">
            Silent app install/remove requires binding this organization to <strong>Managed Google Play / Android Management API</strong>. Requests submitted here are queued as <code>awaiting_google_enterprise</code> — see <code>docs/corporate-mdm.md</code> for setup steps.
          </p>
          {owner && (
            <div className="fields">
              <label>Package name<input value={appPkg} onChange={(e) => setAppPkg(e.target.value)} placeholder="com.example.salesapp" /></label>
              <label>Display name<input value={appName} onChange={(e) => setAppName(e.target.value)} placeholder="Company Sales App" /></label>
              <label>
                Action
                <select value={appAction} onChange={(e) => setAppAction(e.target.value as "install" | "remove")}>
                  <option value="install">Install</option>
                  <option value="remove">Remove</option>
                </select>
              </label>
              <button type="button" className="primary" disabled={busy || !appPkg.trim() || !appName.trim()} onClick={() => void requestManagedApp()}>Queue request</button>
            </div>
          )}
          <div className="scroll">
            <table>
              <thead><tr><th>App</th><th>Package</th><th>Action</th><th>Status</th><th>Requested</th></tr></thead>
              <tbody>
                {apps.map((a) => (
                  <tr key={a.id}>
                    <td>{a.display_name}</td>
                    <td><code>{a.package_name}</code></td>
                    <td>{a.action_type}</td>
                    <td>{a.status}</td>
                    <td>{formatDateTimeIST(a.requested_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === "settings" && (
        <section className="panel">
          <h3>Company Branding &amp; Lock Screen Visibility</h3>
          <div className="fields">
            <label>Company name<input value={companyName} onChange={(e) => setCompanyName(e.target.value)} placeholder="Your Company Pvt Ltd" /></label>
            <label>IT support number<input value={supportPhone} onChange={(e) => setSupportPhone(e.target.value)} placeholder="+91…" /></label>
            <label>Company address<input value={companyAddress} onChange={(e) => setCompanyAddress(e.target.value)} placeholder="Head office address" /></label>
            <label>Return message<input value={returnMessage} onChange={(e) => setReturnMessage(e.target.value)} /></label>
          </div>
          <h4>Lock screen field toggles (home address &amp; personal mobile hidden by default)</h4>
          <div className="compact-status-grid">
            {Object.entries(lockFields).map(([k, val]) => (
              <label key={k} className="check">
                <input
                  type="checkbox"
                  checked={val}
                  onChange={(e) => setLockFields((prev) => ({ ...prev, [k]: e.target.checked }))}
                />
                {k.replace(/^show_/, "").replaceAll("_", " ")}
              </label>
            ))}
          </div>
          <div className="financing-card">
            <h4>Lock Screen Preview</h4>
            {lockFields.show_company_name && <p><strong>{companyName || "Company Name"}</strong></p>}
            {lockFields.show_employee_name && <p>Employee: {selected?.customer_name || "Asha Verma"}</p>}
            {lockFields.show_employee_code && <p>Employee ID: EMP-101</p>}
            {lockFields.show_department && <p>Department: Field Sales</p>}
            {lockFields.show_device_model && <p>Device: {selected?.model || "Android Handset"}</p>}
            {lockFields.show_serial_tail && <p>Serial: ••••{selected?.serial_tail || "0000"}</p>}
            {lockFields.show_asset_id && <p>Asset ID: {selected?.loan.slice(0, 8).toUpperCase() || "ASSET001"}</p>}
            {lockFields.show_support_phone && <p>Support: {supportPhone || "+91 00000 00000"}</p>}
            {lockFields.show_return_message && <p><small>{returnMessage}</small></p>}
            {lockFields.show_home_address && <p><small>Home Address: (shown only when enabled)</small></p>}
            {lockFields.show_personal_mobile && <p><small>Personal Mobile: (shown only when enabled)</small></p>}
          </div>
          {owner && (
            <button
              type="button"
              className="primary"
              disabled={busy || !client}
              onClick={async () => {
                if (!client) return;
                setBusy(true); setError(""); setFeedback("");
                try {
                  const { error: err } = await client.rpc("corporate_upsert_settings", {
                    p_shop: workspace.shop,
                    p_company_name: companyName,
                    p_logo_path: null,
                    p_address: companyAddress,
                    p_support_phone: supportPhone,
                    p_return_message: returnMessage,
                    p_lock_screen_fields: lockFields,
                  });
                  if (err) throw err;
                  setFeedback("Company settings & lock screen toggles saved.");
                } catch (e) {
                  setError(e instanceof Error ? e.message : "Failed to save settings.");
                } finally { setBusy(false); }
              }}
            >
              Save settings
            </button>
          )}
        </section>
      )}

      {tab === "controls" && (
        <section className="panel">
          <h3>Device Owner Policy Controls (Company Default)</h3>
          <div className="compact-status-grid">
            {Object.entries(policyFlags).map(([k, val]) => (
              <label key={k} className="check">
                <input
                  type="checkbox"
                  checked={val}
                  onChange={(e) => setPolicyFlags((prev) => ({ ...prev, [k]: e.target.checked }))}
                />
                {k.replaceAll("_", " ")}
              </label>
            ))}
          </div>
          <label>
            Minimum password length (4–16)
            <input type="number" min={4} max={16} value={policyMinPwd} onChange={(e) => setPolicyMinPwd(Number(e.target.value))} />
          </label>
          <p className="location-empty-note">Website restrictions require Managed Google Play or a VPN/proxy policy (marked unsupported on standalone DevicePolicyManager).</p>
          {owner && (
            <button
              type="button"
              className="primary"
              disabled={busy || !client}
              onClick={async () => {
                if (!client) return;
                setBusy(true); setError(""); setFeedback("");
                try {
                  const { error: err } = await client.rpc("corporate_upsert_policy", {
                    p_shop: workspace.shop,
                    p_loan: null,
                    p_policy: { ...policyFlags, password_min_length: policyMinPwd },
                  });
                  if (err) throw err;
                  setFeedback("Company default policy saved.");
                } catch (e) {
                  setError(e instanceof Error ? e.message : "Failed to save policy.");
                } finally { setBusy(false); }
              }}
            >
              Save company policy
            </button>
          )}
        </section>
      )}

      {tab === "consent" && (
        <section className="panel">
          <h3>Versioned Company Phone Consent</h3>
          <div className="fields">
            <label>Title<input value={consentTitle} onChange={(e) => setConsentTitle(e.target.value)} /></label>
            <label>Consent text<textarea rows={5} value={consentBody} onChange={(e) => setConsentBody(e.target.value)} /></label>
          </div>
          {owner && (
            <button
              type="button"
              className="primary"
              disabled={busy || !client || !consentTitle.trim() || !consentBody.trim()}
              onClick={async () => {
                if (!client) return;
                setBusy(true); setError(""); setFeedback("");
                try {
                  const { error: err } = await client.rpc("corporate_publish_consent_version", {
                    p_shop: workspace.shop,
                    p_title: consentTitle.trim(),
                    p_body: consentBody.trim(),
                  });
                  if (err) throw err;
                  setFeedback("New consent version published. Assigned phones will prompt again.");
                } catch (e) {
                  setError(e instanceof Error ? e.message : "Failed to publish consent version.");
                } finally { setBusy(false); }
              }}
            >
              Publish new consent version
            </button>
          )}
        </section>
      )}
    </div>
  );
}
