import { useEffect, useState } from "react";
import {
  Lock,
  LockKeyhole,
  Unlock,
  Trash2,
  QrCode,
  Users,
  Smartphone,
  Package,
  RefreshCw,
  ShieldCheck,
  FileCheck2,
  Settings2,
} from "lucide-react";
import type { DeviceControlAction, DeviceFinancingRow, Workspace } from "./model";
import { connect } from "./hosted";
import { formatDateTimeIST } from "./design-system/utilities/format";
import { QrCodeSvg } from "./qr-code";
import "./corporate-mdm.css";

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

const POLICY_META: Array<{ key: string; label: string; desc: string }> = [
  { key: "factory_reset_disabled", label: "Block factory reset", desc: "Prevents Settings wipe on managed phones." },
  { key: "safe_boot_disabled", label: "Block safe mode", desc: "Stops bypassing controls via safe boot." },
  { key: "debugging_features_disabled", label: "Block developer options", desc: "Disables USB debugging & ADB access." },
  { key: "unknown_sources_disabled", label: "Block unknown APK installs", desc: "Prevents sideloading unauthorized apps." },
  { key: "add_user_disabled", label: "Block adding users", desc: "Locks phone to the assigned employee profile." },
  { key: "modify_accounts_disabled", label: "Block account changes", desc: "Prevents adding/removing device accounts." },
  { key: "camera_disabled", label: "Disable camera", desc: "Turns off camera hardware system-wide." },
  { key: "screenshots_disabled", label: "Block screenshots", desc: "Blocks screen capture & recording." },
  { key: "usb_file_transfer_disabled", label: "Block USB file transfer", desc: "Prevents copying files over USB." },
  { key: "external_storage_disabled", label: "Block SD / external storage", desc: "Disables mounting physical media." },
  { key: "bluetooth_sharing_disabled", label: "Block Bluetooth sharing", desc: "Prevents Bluetooth file transfers." },
  { key: "printing_disabled", label: "Block printing", desc: "Disables wireless and USB printing." },
  { key: "hotspot_disabled", label: "Block mobile hotspot", desc: "Prevents tethering company data." },
  { key: "wifi_config_disabled", label: "Lock Wi-Fi settings", desc: "Stops changing configured Wi-Fi networks." },
];

const LOCK_FIELD_META: Array<{ key: string; label: string; desc: string }> = [
  { key: "show_company_name", label: "Company name", desc: "Display organization header." },
  { key: "show_logo", label: "Company logo", desc: "Show uploaded logo when set." },
  { key: "show_employee_name", label: "Employee name", desc: "Show assigned employee." },
  { key: "show_employee_code", label: "Employee ID", desc: "Show internal code (e.g. EMP-101)." },
  { key: "show_department", label: "Department", desc: "Show assigned team." },
  { key: "show_device_model", label: "Device model", desc: "Show handset brand & model." },
  { key: "show_serial_tail", label: "Serial tail", desc: "Show last 4 characters only." },
  { key: "show_asset_id", label: "Asset ID", desc: "Show 8-character asset reference." },
  { key: "show_support_phone", label: "IT support number", desc: "One-tap call button on lock screen." },
  { key: "show_return_message", label: "Return message", desc: "Message if device is lost or found." },
  { key: "show_home_address", label: "Home address", desc: "Hidden by default for privacy." },
  { key: "show_personal_mobile", label: "Personal mobile", desc: "Hidden by default for privacy." },
];

function confirmedLockLabel(row: DeviceFinancingRow): string {
  const state = row.latest_heartbeat?.applied_state || "";
  if (!state) return "Unconfirmed (no check-in yet)";
  if (state === "FULL_RESTRICTED") return "Full kiosk lock (confirmed)";
  if (state === "PARTIAL_RESTRICTED") return "Partial lock (confirmed)";
  if (state === "ACTIVE_UNRESTRICTED") return "Unlocked (confirmed)";
  if (state === "RELEASED_COMPLETED") return "Released (confirmed)";
  if (state.startsWith("SIMULATED")) return "Simulated only";
  if (state.includes("FAILED")) return `Failed (${state})`;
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
  const [tab, setTab] = useState<"devices" | "employees" | "controls" | "settings" | "consent" | "apps">("devices");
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

  const [showAddDevice, setShowAddDevice] = useState(false);
  const [newBrand, setNewBrand] = useState("");
  const [newModel, setNewModel] = useState("");
  const [newSerial, setNewSerial] = useState("");
  const [newEmpId, setNewEmpId] = useState("");

  const [wipeOpen, setWipeOpen] = useState(false);
  const [wipeConfirmId, setWipeConfirmId] = useState("");
  const [wipeReason, setWipeReason] = useState("");

  const [apps, setApps] = useState<ManagedAppReq[]>([]);
  const [appPkg, setAppPkg] = useState("");
  const [appName, setAppName] = useState("");
  const [appAction, setAppAction] = useState<"install" | "remove">("install");

  const [companyName, setCompanyName] = useState(workspace.name || "Safety Guard");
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
  const lockedCount = rows.filter((r) => ["PARTIAL_RESTRICTED", "FULL_RESTRICTED"].includes(r.latest_heartbeat?.applied_state || "")).length;
  const onlineCount = rows.filter((r) => {
    const t = Date.parse(r.latest_heartbeat?.recorded_at || "");
    return Number.isFinite(t) && Date.now() - t <= 30 * 60 * 1000;
  }).length;
  const activeEmpCount = employees.filter((e) => e.active).length;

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

  async function loadSettingsAndPolicy() {
    if (!client) return;
    const [{ data: s }, { data: p }] = await Promise.all([
      client.from("corporate_company_settings").select("*").eq("shop", workspace.shop).maybeSingle(),
      client.from("corporate_device_policies").select("*").eq("shop", workspace.shop).is("loan", null).maybeSingle(),
    ]);
    if (s) {
      if (typeof s.company_name === "string" && s.company_name) setCompanyName(s.company_name);
      if (typeof s.support_phone === "string") setSupportPhone(s.support_phone);
      if (typeof s.address === "string") setCompanyAddress(s.address);
      if (typeof s.return_message === "string" && s.return_message) setReturnMessage(s.return_message);
      if (s.lock_screen_fields && typeof s.lock_screen_fields === "object") {
        setLockFields((prev) => ({ ...prev, ...(s.lock_screen_fields as Record<string, boolean>) }));
      }
    }
    if (p) {
      const next: Record<string, boolean> = {};
      for (const meta of POLICY_META) {
        if (typeof (p as Record<string, unknown>)[meta.key] === "boolean") {
          next[meta.key] = Boolean((p as Record<string, unknown>)[meta.key]);
        }
      }
      setPolicyFlags((prev) => ({ ...prev, ...next }));
      if (typeof p.password_min_length === "number") setPolicyMinPwd(p.password_min_length);
    }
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
          loadSettingsAndPolicy().catch(() => {}),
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
      setFeedback("Command queued. Status updates only after the phone confirms execution.");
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

  async function createCompanyDevice() {
    if (!client) return;
    const emp = employees.find((e) => e.id === newEmpId && e.active);
    if (!emp) {
      setError("Select an active employee first (add one in the Employees tab if needed).");
      return;
    }
    if (!newModel.trim() || newSerial.trim().length < 4) {
      setError("Device model and serial number (at least 4 characters) are required.");
      return;
    }
    setBusy(true);
    setError("");
    setFeedback("");
    try {
      const dueDate = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
      const { data: saleRes, error: saleErr } = await client.rpc("complete_new_sale", {
        p_shop: workspace.shop,
        p_customer_id: null,
        p_customer_mode: "new",
        p_customer_name: emp.name,
        p_customer_phone: emp.phone || "9999999999",
        p_customer_email: null,
        p_customer_address: null,
        p_customer_notes: `Corporate employee ${emp.employee_code}`,
        p_device_source: "new",
        p_device_id: null,
        p_brand: newBrand.trim() || null,
        p_model: newModel.trim(),
        p_serial: newSerial.trim(),
        p_imei1: null,
        p_imei2: null,
        p_branch: workspace.branches[0] || "Main",
        p_imei_override_reason: null,
        p_price: 100,
        p_deposit: 0,
        p_fee: 0,
        p_bps: 0,
        p_months: 1,
        p_method: "flat",
        p_first_due: dueDate,
        p_signer: workspace.name || "Safety Guard Admin",
        p_enrollment_status: "pending_scan",
        p_enrollment_note: `Assigned to ${emp.employee_code}`,
        p_issue_token: true,
        p_enrollment_reference: null,
      });
      if (saleErr) throw saleErr;
      const loanId = String((saleRes as { agreement_id?: string; loan_id?: string; id?: string })?.agreement_id || (saleRes as { loan_id?: string })?.loan_id || (saleRes as { id?: string })?.id || "");
      const token = String((saleRes as { enrollment_token?: string })?.enrollment_token || "");
      if (loanId) {
        await client.rpc("corporate_assign_device", {
          p_shop: workspace.shop,
          p_loan: loanId,
          p_employee_id: emp.id,
          p_note: "Initial company asset assignment",
        });
        setSelectedLoan(loanId);
        if (token) setQrToken((prev) => ({ ...prev, [loanId]: token }));
        await Promise.all([onReload(), loadHistory(loanId)]);
      } else {
        await onReload();
      }
      setNewBrand("");
      setNewModel("");
      setNewSerial("");
      setNewEmpId("");
      setShowAddDevice(false);
      setFeedback(token
        ? "Company device created, assigned, and Enrollment QR is ready below."
        : "Company device created and assigned. Tap Enrollment QR to generate a code.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not create company device.");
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
    <div className="mdm-body">
      <div className="mdm-kpis">
        <div className="mdm-kpi">
          <span className="mdm-kpi-label">Total Assets</span>
          <strong className="mdm-kpi-value">{rows.length}</strong>
        </div>
        <div className="mdm-kpi">
          <span className="mdm-kpi-label">Online (30m)</span>
          <strong className="mdm-kpi-value">{onlineCount}</strong>
        </div>
        <div className="mdm-kpi">
          <span className="mdm-kpi-label">Locked Devices</span>
          <strong className="mdm-kpi-value">{lockedCount}</strong>
        </div>
        <div className="mdm-kpi">
          <span className="mdm-kpi-label">Active Employees</span>
          <strong className="mdm-kpi-value">{activeEmpCount}</strong>
        </div>
      </div>

      <nav className="mdm-nav" aria-label="Company asset console sections">
        <button type="button" className={`mdm-nav-btn${tab === "devices" ? " is-active" : ""}`} onClick={() => setTab("devices")}>
          <Smartphone size={15} /> Assets
        </button>
        <button type="button" className={`mdm-nav-btn${tab === "employees" ? " is-active" : ""}`} onClick={() => setTab("employees")}>
          <Users size={15} /> Employees
        </button>
        <button type="button" className={`mdm-nav-btn${tab === "controls" ? " is-active" : ""}`} onClick={() => setTab("controls")}>
          <Settings2 size={15} /> Controls
        </button>
        <button type="button" className={`mdm-nav-btn${tab === "settings" ? " is-active" : ""}`} onClick={() => setTab("settings")}>
          <ShieldCheck size={15} /> Branding &amp; Lock Screen
        </button>
        <button type="button" className={`mdm-nav-btn${tab === "consent" ? " is-active" : ""}`} onClick={() => setTab("consent")}>
          <FileCheck2 size={15} /> Consent
        </button>
        <button type="button" className={`mdm-nav-btn${tab === "apps" ? " is-active" : ""}`} onClick={() => setTab("apps")}>
          <Package size={15} /> Managed Apps
        </button>
        <button type="button" className="mdm-nav-btn" style={{ marginLeft: "auto" }} disabled={busy} onClick={() => void refreshAll()}>
          <RefreshCw size={15} /> Refresh
        </button>
      </nav>

      {error && <div className="mdm-banner is-error" role="alert">{error}</div>}
      {feedback && <div className="mdm-banner is-success" role="status">{feedback}</div>}

      {tab === "devices" && (
        <section className="mdm-card">
          <div className="mdm-card-head">
            <div>
              <h2>Company Assets</h2>
              <p>Select a handset to manage lock state, issue enrollment QR, or update assignment.</p>
            </div>
            {owner && (
              <button type="button" className="mdm-btn is-primary" onClick={() => setShowAddDevice((v) => !v)}>
                <Smartphone size={15} /> {showAddDevice ? "Close form" : "+ Add Company Device"}
              </button>
            )}
          </div>

          {showAddDevice && owner && (
            <div className="mdm-card" style={{ padding: 16 }}>
              <div className="mdm-card-head">
                <h3>Add &amp; Assign Company Device</h3>
              </div>
              <div className="mdm-fields">
                <label className="mdm-field">
                  Assign to employee
                  <select value={newEmpId} onChange={(e) => setNewEmpId(e.target.value)}>
                    <option value="">Select active employee…</option>
                    {employees.filter((e) => e.active).map((e) => (
                      <option key={e.id} value={e.id}>{e.name} ({e.employee_code}) · {e.department || "General"}</option>
                    ))}
                  </select>
                </label>
                <label className="mdm-field">
                  Brand
                  <input value={newBrand} onChange={(e) => setNewBrand(e.target.value)} placeholder="e.g. Redmi / Samsung" />
                </label>
                <label className="mdm-field">
                  Model
                  <input value={newModel} onChange={(e) => setNewModel(e.target.value)} placeholder="e.g. Note 5 Pro" />
                </label>
                <label className="mdm-field">
                  Serial / Asset Tag
                  <input value={newSerial} onChange={(e) => setNewSerial(e.target.value)} placeholder="e.g. SG-2026-001" />
                </label>
              </div>
              <div className="mdm-row">
                <button type="button" className="mdm-btn is-primary" disabled={busy || !newEmpId || !newModel.trim() || newSerial.trim().length < 4} onClick={() => void createCompanyDevice()}>
                  Create &amp; Generate QR
                </button>
                <button type="button" className="mdm-btn" onClick={() => setShowAddDevice(false)}>Cancel</button>
              </div>
            </div>
          )}

          {rows.length === 0 ? (
            <div className="mdm-empty">
              <div className="mdm-empty-icon"><Smartphone size={22} /></div>
              <h3>No company devices enrolled yet</h3>
              <p>
                Your workspace is clean and ready. Start by adding employees in the <strong>Employees</strong> tab, then add your first company device to generate its Enrollment QR.
              </p>
              <div className="mdm-row">
                {owner && (
                  <button type="button" className="mdm-btn is-primary" onClick={() => setShowAddDevice(true)}>
                    <Smartphone size={15} /> + Add Company Device
                  </button>
                )}
                <button type="button" className="mdm-btn" onClick={() => setTab("employees")}>
                  <Users size={15} /> Manage employees
                </button>
              </div>
            </div>
          ) : (
            <>
              <label className="mdm-field">
                Selected company asset
                <select value={selected?.loan || ""} onChange={(e) => setSelectedLoan(e.target.value)}>
                  {rows.map((r) => (
                    <option key={r.loan} value={r.loan}>
                      {r.model} (••••{r.serial_tail}) — {r.customer_name} [{r.loan.slice(0, 8).toUpperCase()}]
                    </option>
                  ))}
                </select>
              </label>

              {selected && (
                <>
                  <div className="mdm-details-grid">
                    <div className="mdm-detail-item"><span>Asset ID</span><strong>{selected.loan.slice(0, 8).toUpperCase()}</strong></div>
                    <div className="mdm-detail-item"><span>Device</span><strong>{selected.brand ? `${selected.brand} ` : ""}{selected.model} (••••{selected.serial_tail})</strong></div>
                    <div className="mdm-detail-item"><span>Assigned Employee</span><strong>{selected.customer_name}</strong></div>
                    <div className="mdm-detail-item"><span>Last Sync</span><strong>{selected.latest_heartbeat ? formatDateTimeIST(selected.latest_heartbeat.recorded_at) : "Never synced"}</strong></div>
                    <div className="mdm-detail-item"><span>Requested State</span><strong>{selected.active_tier}</strong></div>
                    <div className="mdm-detail-item"><span>Confirmed by Phone</span><strong>{confirmedLockLabel(selected)}</strong></div>
                  </div>

                  {owner && (
                    <div className="mdm-actions-grid">
                      <button type="button" className="mdm-btn" disabled={busy} onClick={() => void runDeviceCommand("request_partial_restriction", "Company partial lock")}>
                        <Lock size={15} /> Partial lock
                      </button>
                      <button type="button" className="mdm-btn" disabled={busy} onClick={() => void runDeviceCommand("request_full_restriction", "Company full kiosk lock")}>
                        <LockKeyhole size={15} /> Full kiosk lock
                      </button>
                      <button type="button" className="mdm-btn is-primary" disabled={busy} onClick={() => void runDeviceCommand("restore_access", "Company admin unlock")}>
                        <Unlock size={15} /> Unlock
                      </button>
                      <button type="button" className="mdm-btn is-primary" disabled={busy} onClick={() => void issueQr()}>
                        <QrCode size={15} /> Enrollment QR
                      </button>
                      <button type="button" className="mdm-btn" disabled={busy} onClick={() => void runDeviceCommand("release_permanently", "Company asset release")}>
                        Release asset
                      </button>
                      <button type="button" className="mdm-btn is-danger" disabled={busy} onClick={() => setWipeOpen((v) => !v)}>
                        <Trash2 size={15} /> Remote wipe
                      </button>
                    </div>
                  )}

                  {wipeOpen && owner && (
                    <div className="mdm-banner is-error" role="alertdialog" aria-label="Confirm remote wipe">
                      <p style={{ margin: "0 0 10px" }}>
                        <strong>Confirm remote factory wipe</strong> — Type asset ID <code>{selected.loan.slice(0, 8).toUpperCase()}</code> to confirm:
                      </p>
                      <div className="mdm-fields">
                        <label className="mdm-field">
                          Confirm asset ID
                          <input value={wipeConfirmId} onChange={(e) => setWipeConfirmId(e.target.value)} placeholder={selected.loan.slice(0, 8).toUpperCase()} />
                        </label>
                        <label className="mdm-field">
                          Reason (required for audit log)
                          <input value={wipeReason} onChange={(e) => setWipeReason(e.target.value)} placeholder="e.g. Lost field sales handset" />
                        </label>
                      </div>
                      <div className="mdm-row" style={{ marginTop: 12 }}>
                        <button type="button" className="mdm-btn is-danger" disabled={busy || !wipeConfirmId.trim() || wipeReason.trim().length < 5} onClick={() => void submitRemoteWipe()}>
                          Queue remote wipe
                        </button>
                        <button type="button" className="mdm-btn" onClick={() => setWipeOpen(false)}>Cancel</button>
                      </div>
                    </div>
                  )}

                  {qrToken[selected.loan] && (
                    <div className="mdm-qr-card">
                      <QrCodeSvg
                        value={JSON.stringify({ agreement_id: selected.loan, enrollment_token: qrToken[selected.loan] })}
                        size={200}
                        label="Single-use company device enrollment QR"
                      />
                      <small>Single-use enrollment QR for asset <strong>{selected.loan.slice(0, 8).toUpperCase()}</strong>. No employee password needed.</small>
                    </div>
                  )}

                  {owner && (
                    <div className="mdm-card" style={{ padding: 16 }}>
                      <div className="mdm-card-head">
                        <h3>Assign / Reassign / Return</h3>
                      </div>
                      <div className="mdm-fields">
                        <label className="mdm-field">
                          Employee
                          <select value={assignEmpId} onChange={(e) => setAssignEmpId(e.target.value)}>
                            <option value="">Select active employee…</option>
                            {employees.filter((e) => e.active).map((e) => (
                              <option key={e.id} value={e.id}>{e.name} ({e.employee_code}) · {e.department || "General"}</option>
                            ))}
                          </select>
                        </label>
                        <label className="mdm-field">
                          Assignment note
                          <input value={assignNote} onChange={(e) => setAssignNote(e.target.value)} placeholder="e.g. Issued for field sales route" />
                        </label>
                      </div>
                      <div className="mdm-row">
                        <button type="button" className="mdm-btn is-primary" disabled={busy || !assignEmpId} onClick={() => void assignDevice()}>Assign / Reassign</button>
                        <button type="button" className="mdm-btn" disabled={busy} onClick={() => void returnDevice()}>Mark returned</button>
                      </div>
                    </div>
                  )}

                  <div className="mdm-card" style={{ padding: 16 }}>
                    <div className="mdm-card-head">
                      <h3>Assignment History ({history.length})</h3>
                    </div>
                    {history.length ? (
                      <div className="mdm-table-wrap">
                        <table className="mdm-table">
                          <thead>
                            <tr><th>Employee</th><th>Department</th><th>Assigned</th><th>Status</th><th>Note</th></tr>
                          </thead>
                          <tbody>
                            {history.map((h) => (
                              <tr key={h.id}>
                                <td><strong>{h.employee_name}</strong><br /><small>{h.employee_code}</small></td>
                                <td>{h.department || "General"}</td>
                                <td>{formatDateTimeIST(h.assigned_at)}</td>
                                <td><span className={`mdm-pill ${h.returned_at ? "is-muted" : "is-active"}`}>{h.returned_at ? `Returned ${formatDateTimeIST(h.returned_at)}` : "Active"}</span></td>
                                <td>{h.note || "—"}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : <p style={{ margin: 0, fontSize: 13, color: "var(--muted)" }}>No assignment history recorded yet.</p>}
                  </div>
                </>
              )}
            </>
          )}
        </section>
      )}

      {tab === "employees" && (
        <section className="mdm-card">
          <div className="mdm-card-head">
            <div>
              <h2>Employee Directory</h2>
              <p>Add employees here so they can be assigned company devices without a login password.</p>
            </div>
          </div>

          <label className="mdm-field">
            Search employees
            <input value={empSearch} onChange={(e) => { setEmpSearch(e.target.value); void loadEmployees(e.target.value); }} placeholder="Search by name, code, department, or phone…" />
          </label>

          {owner && (
            <div className="mdm-card" style={{ padding: 16 }}>
              <div className="mdm-card-head">
                <h3>{editingEmp.id ? "Edit Employee" : "Add Employee"}</h3>
              </div>
              <div className="mdm-fields">
                <label className="mdm-field">Full name<input value={editingEmp.name || ""} onChange={(e) => setEditingEmp({ ...editingEmp, name: e.target.value })} placeholder="e.g. Asha Verma" /></label>
                <label className="mdm-field">Employee code<input value={editingEmp.employee_code || ""} onChange={(e) => setEditingEmp({ ...editingEmp, employee_code: e.target.value })} placeholder="EMP-101" /></label>
                <label className="mdm-field">Department<input value={editingEmp.department || ""} onChange={(e) => setEditingEmp({ ...editingEmp, department: e.target.value })} placeholder="Field Sales" /></label>
                <label className="mdm-field">Mobile number<input value={editingEmp.phone || ""} onChange={(e) => setEditingEmp({ ...editingEmp, phone: e.target.value })} placeholder="+91…" /></label>
              </div>
              <div className="mdm-row">
                <button type="button" className="mdm-btn is-primary" disabled={busy} onClick={() => void saveEmployee()}>Save employee</button>
                {editingEmp.id && <button type="button" className="mdm-btn" onClick={() => setEditingEmp({ name: "", employee_code: "", department: "", phone: "" })}>Cancel edit</button>}
              </div>
            </div>
          )}

          {employees.length === 0 ? (
            <div className="mdm-empty">
              <div className="mdm-empty-icon"><Users size={22} /></div>
              <h3>No employees added yet</h3>
              <p>Use the form above to create your first employee record.</p>
            </div>
          ) : (
            <div className="mdm-table-wrap">
              <table className="mdm-table">
                <thead>
                  <tr><th>Name</th><th>Code</th><th>Department</th><th>Phone</th><th>Status</th><th>Action</th></tr>
                </thead>
                <tbody>
                  {employees.map((e) => (
                    <tr key={e.id}>
                      <td><strong>{e.name}</strong></td>
                      <td><code>{e.employee_code}</code></td>
                      <td>{e.department || "—"}</td>
                      <td>{e.phone || "—"}</td>
                      <td><span className={`mdm-pill ${e.active ? "is-active" : "is-muted"}`}>{e.active ? "Active" : "Inactive"}</span></td>
                      <td>
                        {owner && (
                          <div className="mdm-row">
                            <button type="button" className="mdm-btn" onClick={() => setEditingEmp(e)}>Edit</button>
                            <button type="button" className="mdm-btn" onClick={() => void toggleEmployeeActive(e)}>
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
          )}
        </section>
      )}

      {tab === "controls" && (
        <section className="mdm-card">
          <div className="mdm-card-head">
            <div>
              <h2>Device Owner Policy Controls</h2>
              <p>Company-wide default restrictions applied on enrolled Device Owner handsets.</p>
            </div>
          </div>

          <div className="mdm-toggle-grid">
            {POLICY_META.map((item) => (
              <label key={item.key} className="mdm-toggle-card">
                <input
                  type="checkbox"
                  checked={Boolean(policyFlags[item.key])}
                  onChange={(e) => setPolicyFlags((prev) => ({ ...prev, [item.key]: e.target.checked }))}
                />
                <span>
                  <strong>{item.label}</strong>
                  <small>{item.desc}</small>
                </span>
              </label>
            ))}
          </div>

          <div className="mdm-fields">
            <label className="mdm-field">
              Minimum password length (4–16)
              <input type="number" min={4} max={16} value={policyMinPwd} onChange={(e) => setPolicyMinPwd(Number(e.target.value))} />
            </label>
          </div>

          <div className="mdm-banner is-info">
            Website filtering requires Managed Google Play or a VPN/proxy policy and is marked unsupported on standalone DevicePolicyManager.
          </div>

          {owner && (
            <div className="mdm-row">
              <button
                type="button"
                className="mdm-btn is-primary"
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
            </div>
          )}
        </section>
      )}

      {tab === "settings" && (
        <section className="mdm-card">
          <div className="mdm-card-head">
            <div>
              <h2>Branding &amp; Lock Screen</h2>
              <p>Control what appears on the employee's lock screen and home card. Home address and personal mobile stay hidden by default.</p>
            </div>
          </div>

          <div className="mdm-split">
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              <div className="mdm-fields">
                <label className="mdm-field">Company name<input value={companyName} onChange={(e) => setCompanyName(e.target.value)} placeholder="Your Company Pvt Ltd" /></label>
                <label className="mdm-field">IT support number<input value={supportPhone} onChange={(e) => setSupportPhone(e.target.value)} placeholder="+91…" /></label>
                <label className="mdm-field">Company address<input value={companyAddress} onChange={(e) => setCompanyAddress(e.target.value)} placeholder="Head office address" /></label>
                <label className="mdm-field">Return message<input value={returnMessage} onChange={(e) => setReturnMessage(e.target.value)} /></label>
              </div>

              <div className="mdm-toggle-grid">
                {LOCK_FIELD_META.map((item) => (
                  <label key={item.key} className="mdm-toggle-card">
                    <input
                      type="checkbox"
                      checked={Boolean(lockFields[item.key])}
                      onChange={(e) => setLockFields((prev) => ({ ...prev, [item.key]: e.target.checked }))}
                    />
                    <span>
                      <strong>{item.label}</strong>
                      <small>{item.desc}</small>
                    </span>
                  </label>
                ))}
              </div>

              {owner && (
                <div className="mdm-row">
                  <button
                    type="button"
                    className="mdm-btn is-primary"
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
                </div>
              )}
            </div>

            <div className="mdm-phone-mockup" aria-label="Lock screen preview">
              <div className="mdm-phone-notch" />
              <div className="mdm-phone-clock">09:41</div>
              <div className="mdm-phone-card">
                <span className="mdm-phone-pill">Company Managed</span>
                {lockFields.show_company_name && <strong>{companyName || "Safety Guard"}</strong>}
                {lockFields.show_employee_name && <small>Employee: {selected?.customer_name || "Asha Verma"}</small>}
                {lockFields.show_employee_code && <small>ID: EMP-101</small>}
                {lockFields.show_department && <small>Dept: Field Sales</small>}
                {lockFields.show_device_model && <small>Device: {selected?.model || "Android Handset"}</small>}
                {lockFields.show_serial_tail && <small>Serial: ••••{selected?.serial_tail || "0000"}</small>}
                {lockFields.show_asset_id && <small>Asset: {selected?.loan.slice(0, 8).toUpperCase() || "ASSET001"}</small>}
                {lockFields.show_support_phone && <small>Support: {supportPhone || "+91 00000 00000"}</small>}
                {lockFields.show_return_message && <small style={{ marginTop: 4, opacity: 0.9 }}>{returnMessage}</small>}
                {lockFields.show_home_address && <small>Home Address: (shown if enabled)</small>}
                {lockFields.show_personal_mobile && <small>Personal Mobile: (shown if enabled)</small>}
              </div>
              <div className="mdm-phone-footer">Emergency calls (112 / 100 / 108) always available</div>
            </div>
          </div>
        </section>
      )}

      {tab === "consent" && (
        <section className="mdm-card">
          <div className="mdm-card-head">
            <div>
              <h2>Versioned Company Phone Consent</h2>
              <p>Publishing a new version prompts assigned phones to review and accept the updated notice.</p>
            </div>
          </div>
          <div className="mdm-fields" style={{ gridTemplateColumns: "1fr" }}>
            <label className="mdm-field">Title<input value={consentTitle} onChange={(e) => setConsentTitle(e.target.value)} /></label>
            <label className="mdm-field">Consent text<textarea value={consentBody} onChange={(e) => setConsentBody(e.target.value)} /></label>
          </div>
          {owner && (
            <div className="mdm-row">
              <button
                type="button"
                className="mdm-btn is-primary"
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
            </div>
          )}
        </section>
      )}

      {tab === "apps" && (
        <section className="mdm-card">
          <div className="mdm-card-head">
            <div>
              <h2>Managed Google Play App Requests</h2>
              <p>Silent install/remove requires binding this organization to <strong>Managed Google Play / Android Management API</strong>.</p>
            </div>
          </div>
          <div className="mdm-banner is-info">
            Queued requests stay in <code>awaiting_google_enterprise</code> status until Google Enterprise binding is completed. See <code>docs/corporate-mdm.md</code>.
          </div>
          {owner && (
            <div className="mdm-fields">
              <label className="mdm-field">Package name<input value={appPkg} onChange={(e) => setAppPkg(e.target.value)} placeholder="com.example.salesapp" /></label>
              <label className="mdm-field">Display name<input value={appName} onChange={(e) => setAppName(e.target.value)} placeholder="Company Sales App" /></label>
              <label className="mdm-field">
                Action
                <select value={appAction} onChange={(e) => setAppAction(e.target.value as "install" | "remove")}>
                  <option value="install">Install</option>
                  <option value="remove">Remove</option>
                </select>
              </label>
              <div style={{ display: "flex", alignItems: "flex-end" }}>
                <button type="button" className="mdm-btn is-primary" style={{ width: "100%" }} disabled={busy || !appPkg.trim() || !appName.trim()} onClick={() => void requestManagedApp()}>Queue request</button>
              </div>
            </div>
          )}
          {apps.length > 0 && (
            <div className="mdm-table-wrap">
              <table className="mdm-table">
                <thead><tr><th>App</th><th>Package</th><th>Action</th><th>Status</th><th>Requested</th></tr></thead>
                <tbody>
                  {apps.map((a) => (
                    <tr key={a.id}>
                      <td><strong>{a.display_name}</strong></td>
                      <td><code>{a.package_name}</code></td>
                      <td>{a.action_type}</td>
                      <td><span className="mdm-pill">{a.status}</span></td>
                      <td>{formatDateTimeIST(a.requested_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
