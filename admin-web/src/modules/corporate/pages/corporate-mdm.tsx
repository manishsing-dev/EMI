import { useEffect, useId, useMemo, useState } from "react";
import {
  FileCheck2,
  Lock,
  LockKeyhole,
  Package,
  QrCode,
  RefreshCw,
  Settings2,
  ShieldCheck,
  Smartphone,
  Trash2,
  Unlock,
  Users,
} from "lucide-react";
import {
  AlertBanner,
  Badge,
  Button,
  EmptyState,
  SearchInput,
  StatCard,
  StatusBadge,
  TabPanel,
  Tabs,
} from "../../../design-system";
import { formatDateTimeIST } from "../../../design-system/utilities/format";
import { QrCodeSvg } from "../../../shared/components/qr-code";
import { connect } from "../../../shared/lib/hosted";
import type {
  DeviceControlAction,
  DeviceFinancingRow,
  Workspace,
} from "../../../shared/types/model";
import { CorporateAssetDetailsPanel } from "../components/CorporateAssetDetailsPanel";
import "../corporate-mdm.css";
import { CorporateOnboardingWizard } from "./corporate-onboarding-wizard";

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

type MdmTab =
  | "devices"
  | "employees"
  | "controls"
  | "settings"
  | "consent"
  | "apps";

const POLICY_META: Array<{ key: string; label: string; desc: string }> = [
  { key: "factory_reset_disabled", label: "Block factory reset", desc: "Prevents Settings wipe on managed phones." },
  { key: "safe_boot_disabled", label: "Block safe mode", desc: "Stops bypassing controls via safe boot." },
  { key: "debugging_features_disabled", label: "Block developer options", desc: "Disables USB debugging & ADB access." },
  { key: "unknown_sources_disabled", label: "Block unknown APK installs", desc: "Prevents sideloading unauthorized apps." },
  { key: "add_user_disabled", label: "Block adding users", desc: "Locks phone to the assigned employee profile." },
  { key: "modify_accounts_disabled", label: "Block account changes", desc: "Prevents adding/removing device accounts." },
  { key: "apps_control_disabled", label: "Restrict app controls", desc: "Company-managed app control restrictions; clears on policy change." },
  { key: "uninstall_apps_disabled", label: "Restrict app uninstall", desc: "Prevents app uninstall on managed company devices." },
  { key: "config_date_time_disabled", label: "Restrict date and time changes", desc: "Prevents changing system date/time during company management." },
  { key: "camera_disabled", label: "Disable camera", desc: "Turns off camera hardware system-wide." },
  { key: "screenshots_disabled", label: "Block screenshots", desc: "Blocks screen capture & recording." },
  { key: "usb_file_transfer_disabled", label: "Block USB file transfer", desc: "Prevents copying files over USB." },
  { key: "external_storage_disabled", label: "Block SD / external storage", desc: "Disables mounting physical media." },
  { key: "bluetooth_sharing_disabled", label: "Block Bluetooth sharing", desc: "Prevents Bluetooth file transfers." },
  { key: "printing_disabled", label: "Block printing", desc: "Disables wireless and USB printing." },
  { key: "hotspot_disabled", label: "Block mobile hotspot", desc: "Prevents tethering company data." },
  { key: "wifi_config_disabled", label: "Lock Wi-Fi settings", desc: "Stops changing configured Wi-Fi networks." },
];

const POLICY_GROUPS = [
  {title: "Security & reset", keys: ["factory_reset_disabled","safe_boot_disabled","debugging_features_disabled","unknown_sources_disabled"]},
  {title: "Apps & accounts", keys: ["apps_control_disabled","uninstall_apps_disabled","add_user_disabled","modify_accounts_disabled"]},
  {title: "Hardware & privacy", keys: ["camera_disabled","screenshots_disabled","usb_file_transfer_disabled","external_storage_disabled"]},
  {title: "Connectivity & peripherals", keys: ["bluetooth_sharing_disabled","printing_disabled","hotspot_disabled","wifi_config_disabled"]},
  {title: "System", keys: ["config_date_time_disabled"]},
] as const;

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
  const tabsId = useId();
  const owner = workspace.role === "owner";
  const client = useMemo(() => connect(), []);
  const [tab, setTab] = useState<MdmTab>("devices");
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

  const [wipeOpen, setWipeOpen] = useState(false);
  const [wipeConfirmId, setWipeConfirmId] = useState("");
  const [wipeReason, setWipeReason] = useState("");

  const [apps, setApps] = useState<ManagedAppReq[]>([]);
  const [appPkg, setAppPkg] = useState("");
  const [appName, setAppName] = useState("");
  const [appAction, setAppAction] = useState<"install" | "remove">("install");

  const [companyName, setCompanyName] = useState(
    workspace.name || "Safety Guard",
  );
  const [supportPhone, setSupportPhone] = useState("");
  const [companyAddress, setCompanyAddress] = useState("");
  const [returnMessage, setReturnMessage] = useState(
    "If found, please return to the company IT department.",
  );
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
    unknown_sources_disabled: false,
    hotspot_disabled: false,
    wifi_config_disabled: false,
    factory_reset_disabled: false,
    safe_boot_disabled: false,
    debugging_features_disabled: false,
    add_user_disabled: false,
    modify_accounts_disabled: false,
  });
  const [policyMinPwd, setPolicyMinPwd] = useState(6);
  const [policyScope, setPolicyScope] = useState("");
  const [policyEnabled, setPolicyEnabled] = useState(false);
  const [policyConfirmed, setPolicyConfirmed] = useState(false);
  const [policyLoading, setPolicyLoading] = useState(false);
  const [policyLoadFailed, setPolicyLoadFailed] = useState(false);
  const [offlineReviewHours, setOfflineReviewHours] = useState(48);
  const [offlineReviewDraft, setOfflineReviewDraft] = useState(48);

  const [consentTitle, setConsentTitle] = useState(
    "Company Phone Acceptable Use & Device Management",
  );
  const [consentBody, setConsentBody] = useState(
    "This device is company-owned. IT may apply restrictions, lock, unlock, release, or remotely wipe it. Personal contacts, SMS, call logs, photos, and background location are not monitored. Contact IT support for questions.",
  );

  const selected = rows.find((r) => r.loan === selectedLoan) || rows[0] || null;
  const lockedCount = rows.filter((r) =>
    ["PARTIAL_RESTRICTED", "FULL_RESTRICTED"].includes(
      r.latest_heartbeat?.applied_state || "",
    ),
  ).length;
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
    const { data, error: err } = await client.rpc(
      "corporate_assignment_history",
      {
        p_shop: workspace.shop,
        p_loan: loanId || null,
      },
    );
    if (err) throw err;
    setHistory((data as Assignment[]) ?? []);
  }

  async function loadApps() {
    if (!client) return;
    const { data, error: err } = await client.rpc(
      "corporate_list_managed_apps",
      { p_shop: workspace.shop },
    );
    if (err) throw err;
    setApps((data as ManagedAppReq[]) ?? []);
  }

  useEffect(() => {
    if (!client) return;
    const controller = new AbortController();
    setPolicyLoading(true); setPolicyLoadFailed(false); setPolicyConfirmed(false); setPolicyEnabled(false);
    setPolicyFlags(Object.fromEntries(POLICY_META.map((item) => [item.key, false])));
    setPolicyMinPwd(6);
    const query = client.from("corporate_device_policies").select("*").eq("shop", workspace.shop);
    const scoped = policyScope ? query.eq("loan", policyScope) : query.is("loan", null);
    void (async () => {
      try {
        const { data: p, error: err } = await scoped.abortSignal(controller.signal).maybeSingle();
        if (controller.signal.aborted) return;
        if (err) throw err;
        if (p) {
          setPolicyFlags(Object.fromEntries(POLICY_META.map((item) => [item.key, p[item.key] === true])));
          setPolicyEnabled(p.enforce_policy === true);
          if (typeof p.password_min_length === "number") setPolicyMinPwd(p.password_min_length);
        }
      } catch {
        if (!controller.signal.aborted) {
          setPolicyLoadFailed(true);
          setError("Could not load the selected company policy. Refresh before editing.");
        }
      } finally {
        if (!controller.signal.aborted) setPolicyLoading(false);
      }
    })();
    return () => controller.abort();
  }, [client, workspace.shop, policyScope]);

  async function loadSettingsAndPolicy() {
    if (!client) return;
    const { data: s } = await client
      .from("corporate_company_settings").select("*").eq("shop", workspace.shop).maybeSingle();
    if (s) {
      if (typeof s.offline_review_hours === "number") {
        setOfflineReviewHours(s.offline_review_hours); setOfflineReviewDraft(s.offline_review_hours);
      }
      if (typeof s.company_name === "string" && s.company_name) {
        setCompanyName(s.company_name);
      }
      if (typeof s.support_phone === "string") setSupportPhone(s.support_phone);
      if (typeof s.address === "string") setCompanyAddress(s.address);
      if (typeof s.return_message === "string" && s.return_message) {
        setReturnMessage(s.return_message);
      }
      if (s.lock_screen_fields && typeof s.lock_screen_fields === "object") {
        setLockFields((prev) => ({
          ...prev,
          ...(s.lock_screen_fields as Record<string, boolean>),
        }));
      }
    }
  }

  async function refreshAll() {
    setError("");
    try {
      await onReload();
      if (client) {
        await Promise.all([
          loadEmployees().catch(() => { }),
          loadHistory(selected?.loan).catch(() => { }),
          loadApps().catch(() => { }),
          loadSettingsAndPolicy().catch(() => { }),
        ]);
      }
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Failed to refresh company assets.",
      );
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
      await workspace.deviceFinancing.issueCommand(
        selected.loan,
        action,
        reason,
      );
      await onReload();
      setFeedback(
        "Command queued. Status updates only after the phone confirms execution.",
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Command failed.");
    } finally {
      setBusy(false);
    }
  }

  async function saveEmployee() {
    if (
      !client ||
      !editingEmp.name?.trim() ||
      !editingEmp.employee_code?.trim()
    ) {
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
      setError(
        e instanceof Error ? e.message : "Could not update employee status.",
      );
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
      const tok = await workspace.deviceFinancing.issueEnrollmentToken(
        selected.loan,
      );
      setQrToken((prev) => ({ ...prev, [selected.loan]: tok }));
      setFeedback(
        "Single-use enrollment QR generated. Scan on the employee's company phone.",
      );
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Failed to generate enrollment QR.",
      );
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
      setFeedback(
        "Remote wipe command queued and audited. Phone will erase when it next checks in.",
      );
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
      setFeedback(
        "App request recorded (status: awaiting Google Enterprise binding).",
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "App request failed.");
    } finally {
      setBusy(false);
    }
  }

  const assetShortId = selected ? selected.loan.slice(0, 8).toUpperCase() : "";

  return (
    <div className="mdm-body">
      <div className="mdm-kpis">
        <StatCard
          label="Total Assets"
          value={rows.length}
          tone="info"
          featured
          icon={<Smartphone size={16} />}
        />
        <StatCard
          label="Online (30m)"
          value={onlineCount}
          tone={onlineCount > 0 ? "success" : "neutral"}
          icon={<ShieldCheck size={16} />}
        />
        <StatCard
          label="Locked Devices"
          value={lockedCount}
          tone={lockedCount > 0 ? "warning" : "neutral"}
          icon={<Lock size={16} />}
        />
        <StatCard
          label="Active Employees"
          value={activeEmpCount}
          tone="neutral"
          icon={<Users size={16} />}
        />
      </div>

      <div className="mdm-tab-toolbar">
        <Tabs<MdmTab>
          id={tabsId}
          label="Company asset console sections"
          variant="underline"
          active={tab}
          onChange={setTab}
          items={[
            {
              key: "devices",
              label: "Assets",
              count: rows.length,
              icon: <Smartphone size={15} aria-hidden="true" />,
            },
            {
              key: "employees",
              label: "Employees",
              count: employees.length,
              icon: <Users size={15} aria-hidden="true" />,
            },
            {
              key: "controls",
              label: "Controls",
              icon: <Settings2 size={15} aria-hidden="true" />,
            },
            {
              key: "settings",
              label: "Branding & Lock Screen",
              icon: <ShieldCheck size={15} aria-hidden="true" />,
            },
            {
              key: "consent",
              label: "Consent",
              icon: <FileCheck2 size={15} aria-hidden="true" />,
            },
            {
              key: "apps",
              label: "Managed Apps",
              count: apps.length > 0 ? apps.length : undefined,
              icon: <Package size={15} aria-hidden="true" />,
            },
          ]}
        />
        <Button
          variant="outline"
          size="sm"
          disabled={busy}
          leftIcon={<RefreshCw size={14} />}
          onClick={() => void refreshAll()}
        >
          Refresh
        </Button>
      </div>

      {error && <AlertBanner tone="danger">{error}</AlertBanner>}
      {feedback && <AlertBanner tone="success">{feedback}</AlertBanner>}

      <TabPanel tabsId={tabsId} tabKey={tab} active className="mdm-stack">
        {tab === "devices" && (
          <section className="mdm-card">
            <div className="mdm-card-head">
              <div>
                <h2>Company Assets</h2>
                <p>
                  Select a handset to manage lock state, issue enrollment QR, or
                  update assignment.
                </p>
              </div>
              {owner && (
                <Button
                  variant={showAddDevice ? "outline" : "primary"}
                  size="sm"
                  leftIcon={<Smartphone size={15} />}
                  onClick={() => setShowAddDevice((v) => !v)}
                >
                  {showAddDevice ? "Close wizard" : "Add Company Device"}
                </Button>
              )}
            </div>

            {showAddDevice && owner && (
              <CorporateOnboardingWizard
                workspace={workspace}
                employees={employees}
                consentText={consentBody}
                onComplete={async (loanId, token) => {
                  setSelectedLoan(loanId);
                  if (token) setQrToken((prev) => ({ ...prev, [loanId]: token }));
                  await Promise.all([
                    onReload(),
                    loadEmployees(),
                    loadHistory(loanId),
                  ]);
                }}
                onClose={() => setShowAddDevice(false)}
              />
            )}

            {rows.length === 0 ? (
              <EmptyState
                icon={<Smartphone size={22} />}
                title="No company devices enrolled yet"
                description="Add employees in the Employees tab, then onboard your first company handset to generate its Enrollment QR."
                action={
                  <div className="mdm-row">
                    {owner && (
                      <Button
                        variant="primary"
                        size="sm"
                        leftIcon={<Smartphone size={14} />}
                        onClick={() => setShowAddDevice(true)}
                      >
                        Add Company Device
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      size="sm"
                      leftIcon={<Users size={14} />}
                      onClick={() => setTab("employees")}
                    >
                      Manage employees
                    </Button>
                  </div>
                }
              />
            ) : (
              <>
                <label className="mdm-field">
                  Selected company asset
                  <select
                    className="ds-select"
                    value={selected?.loan || ""}
                    onChange={(e) => setSelectedLoan(e.target.value)}
                  >
                    {rows.map((r) => (
                      <option key={r.loan} value={r.loan}>
                        {r.model} (••••{r.serial_tail}) — {r.customer_name} [
                        {r.loan.slice(0, 8).toUpperCase()}]
                      </option>
                    ))}
                  </select>
                </label>

                {selected && (
                  <>
                    <div className="mdm-details-grid">
                      <div className="mdm-detail-item">
                        <span>Asset ID</span>
                        <strong className="ds-mono">{assetShortId}</strong>
                      </div>
                      <div className="mdm-detail-item">
                        <span>Device</span>
                        <strong>
                          {selected.brand ? `${selected.brand} ` : ""}
                          {selected.model} (••••{selected.serial_tail})
                        </strong>
                      </div>
                      <div className="mdm-detail-item">
                        <span>Assigned Employee</span>
                        <strong>{selected.customer_name}</strong>
                      </div>
                      <div className="mdm-detail-item">
                        <span>Last Sync</span>
                        <strong>
                          {selected.latest_heartbeat
                            ? formatDateTimeIST(
                              selected.latest_heartbeat.recorded_at,
                            )
                            : "Never synced"}
                        </strong>
                      </div>
                      <div className="mdm-detail-item">
                        <span>Requested State</span>
                        <strong>{selected.active_tier}</strong>
                      </div>
                      <div className="mdm-detail-item">
                        <span>Confirmed by Phone</span>
                        <strong>{confirmedLockLabel(selected)}</strong>
                      </div>
                    </div>

                    {owner && (
                      <div className="mdm-actions-grid">
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={busy}
                          leftIcon={<Lock size={14} />}
                          onClick={() =>
                            void runDeviceCommand(
                              "request_partial_restriction",
                              "Company partial lock",
                            )
                          }
                        >
                          Partial lock
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={busy}
                          leftIcon={<LockKeyhole size={14} />}
                          onClick={() =>
                            void runDeviceCommand(
                              "request_full_restriction",
                              "Company full kiosk lock",
                            )
                          }
                        >
                          Full kiosk lock
                        </Button>
                        <Button
                          variant="primary"
                          size="sm"
                          disabled={busy}
                          leftIcon={<Unlock size={14} />}
                          onClick={() =>
                            void runDeviceCommand(
                              "restore_access",
                              "Company admin unlock",
                            )
                          }
                        >
                          Unlock
                        </Button>
                        <Button
                          variant="brand"
                          size="sm"
                          disabled={busy}
                          leftIcon={<QrCode size={14} />}
                          onClick={() => void issueQr()}
                        >
                          Enrollment QR
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={busy}
                          onClick={() =>
                            void runDeviceCommand(
                              "release_permanently",
                              "Company asset release",
                            )
                          }
                        >
                          Release asset
                        </Button>
                        <Button
                          variant="danger"
                          size="sm"
                          disabled={busy}
                          leftIcon={<Trash2 size={14} />}
                          onClick={() => setWipeOpen((v) => !v)}
                        >
                          Remote wipe
                        </Button>
                      </div>
                    )}

                    {wipeOpen && owner && (
                      <div
                        className="agreement-void-panel"
                        role="alertdialog"
                        aria-label="Confirm remote wipe"
                      >
                        <div className="agreement-danger-head">
                          <strong>Confirm remote factory wipe</strong>
                          <p>
                            Type asset ID{" "}
                            <code className="ds-mono">{assetShortId}</code> to
                            authorize an irreversible erase on next device
                            check-in.
                          </p>
                        </div>
                        <div className="mdm-fields">
                          <label className="mdm-field">
                            Confirm asset ID
                            <input
                              className="ds-input ds-mono"
                              value={wipeConfirmId}
                              onChange={(e) => setWipeConfirmId(e.target.value)}
                              placeholder={assetShortId}
                            />
                          </label>
                          <label className="mdm-field">
                            Reason (required for audit log)
                            <input
                              className="ds-input"
                              value={wipeReason}
                              onChange={(e) => setWipeReason(e.target.value)}
                              placeholder="e.g. Lost field sales handset"
                            />
                          </label>
                        </div>
                        <div className="mdm-row">
                          <Button
                            variant="danger"
                            size="sm"
                            loading={busy}
                            disabled={
                              !wipeConfirmId.trim() ||
                              wipeReason.trim().length < 5
                            }
                            onClick={() => void submitRemoteWipe()}
                          >
                            Queue remote wipe
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setWipeOpen(false)}
                          >
                            Cancel
                          </Button>
                        </div>
                      </div>
                    )}

                    {qrToken[selected.loan] && (
                      <div className="mdm-qr-card">
                        <QrCodeSvg
                          value={JSON.stringify({
                            agreement_id: selected.loan,
                            enrollment_token: qrToken[selected.loan],
                          })}
                          size={200}
                          label="Single-use company device enrollment QR"
                        />
                        <small className="ds-caption">
                          Single-use enrollment QR for asset{" "}
                          <strong className="ds-mono">{assetShortId}</strong>.
                          No employee password needed.
                        </small>
                      </div>
                    )}

                    {owner && (
                      <div className="mdm-card mdm-card-nested">
                        <div className="mdm-card-head">
                          <h3>Assign / Reassign / Return</h3>
                        </div>
                        <div className="mdm-fields">
                          <label className="mdm-field">
                            Employee
                            <select
                              className="ds-select"
                              value={assignEmpId}
                              onChange={(e) => setAssignEmpId(e.target.value)}
                            >
                              <option value="">Select active employee…</option>
                              {employees
                                .filter((e) => e.active)
                                .map((e) => (
                                  <option key={e.id} value={e.id}>
                                    {e.name} ({e.employee_code}) ·{" "}
                                    {e.department || "General"}
                                  </option>
                                ))}
                            </select>
                          </label>
                          <label className="mdm-field">
                            Assignment note
                            <input
                              className="ds-input"
                              value={assignNote}
                              onChange={(e) => setAssignNote(e.target.value)}
                              placeholder="e.g. Issued for field sales route"
                            />
                          </label>
                        </div>
                        <div className="mdm-row">
                          <Button
                            variant="primary"
                            size="sm"
                            loading={busy}
                            disabled={!assignEmpId}
                            onClick={() => void assignDevice()}
                          >
                            Assign / Reassign
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={busy}
                            onClick={() => void returnDevice()}
                          >
                            Mark returned
                          </Button>
                        </div>
                      </div>
                    )}

                    <div className="mdm-card mdm-card-nested">
                      <div className="mdm-card-head">
                        <h3>Assignment History ({history.length})</h3>
                      </div>
                      {history.length ? (
                        <div className="mdm-table-wrap">
                          <table className="mdm-table">
                            <thead>
                              <tr>
                                <th>Employee</th>
                                <th>Department</th>
                                <th>Assigned</th>
                                <th>Status</th>
                                <th>Note</th>
                              </tr>
                            </thead>
                            <tbody>
                              {history.map((h) => (
                                <tr key={h.id}>
                                  <td>
                                    <strong>{h.employee_name}</strong>
                                    <div className="ds-caption ds-mono">
                                      {h.employee_code}
                                    </div>
                                  </td>
                                  <td>{h.department || "General"}</td>
                                  <td className="ds-numeric">
                                    {formatDateTimeIST(h.assigned_at)}
                                  </td>
                                  <td>
                                    <StatusBadge
                                      status={
                                        h.returned_at ? "Completed" : "Active"
                                      }
                                      label={
                                        h.returned_at
                                          ? `Returned ${formatDateTimeIST(h.returned_at)}`
                                          : "Active"
                                      }
                                    />
                                  </td>
                                  <td>{h.note || "—"}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <p className="mdm-empty-note">
                          No assignment history recorded yet.
                        </p>
                      )}
                    </div>

                    <CorporateAssetDetailsPanel
                      offlineReviewHours={offlineReviewHours}
                      key={`${workspace.shop}:${selected.loan}`}
                      shop={workspace.shop}
                      loanId={selected.loan}
                      owner={owner}
                      revision={history.length}
                    />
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
                <p>
                  Add employees here so they can be assigned company devices
                  without a login password.
                </p>
              </div>
            </div>

            <SearchInput
              label="Search employees"
              value={empSearch}
              placeholder="Search by name, code, department, or phone…"
              onChange={(next) => {
                setEmpSearch(next);
                void loadEmployees(next);
              }}
            />

            {owner && (
              <div className="mdm-card mdm-card-nested">
                <div className="mdm-card-head">
                  <h3>{editingEmp.id ? "Edit Employee" : "Add Employee"}</h3>
                </div>
                <div className="mdm-fields">
                  <label className="mdm-field">
                    Full name
                    <input
                      className="ds-input"
                      value={editingEmp.name || ""}
                      onChange={(e) =>
                        setEditingEmp({ ...editingEmp, name: e.target.value })
                      }
                      placeholder="e.g. Asha Verma"
                    />
                  </label>
                  <label className="mdm-field">
                    Employee code
                    <input
                      className="ds-input ds-mono"
                      value={editingEmp.employee_code || ""}
                      onChange={(e) =>
                        setEditingEmp({
                          ...editingEmp,
                          employee_code: e.target.value,
                        })
                      }
                      placeholder="EMP-101"
                    />
                  </label>
                  <label className="mdm-field">
                    Department
                    <input
                      className="ds-input"
                      value={editingEmp.department || ""}
                      onChange={(e) =>
                        setEditingEmp({
                          ...editingEmp,
                          department: e.target.value,
                        })
                      }
                      placeholder="Field Sales"
                    />
                  </label>
                  <label className="mdm-field">
                    Mobile number
                    <input
                      className="ds-input"
                      value={editingEmp.phone || ""}
                      onChange={(e) =>
                        setEditingEmp({ ...editingEmp, phone: e.target.value })
                      }
                      placeholder="+91…"
                    />
                  </label>
                </div>
                <div className="mdm-row">
                  <Button
                    variant="primary"
                    size="sm"
                    loading={busy}
                    onClick={() => void saveEmployee()}
                  >
                    Save employee
                  </Button>
                  {editingEmp.id && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setEditingEmp({
                          name: "",
                          employee_code: "",
                          department: "",
                          phone: "",
                        })
                      }
                    >
                      Cancel edit
                    </Button>
                  )}
                </div>
              </div>
            )}

            {employees.length === 0 ? (
              <EmptyState
                icon={<Users size={22} />}
                title="No employees added yet"
                description="Use the form above to create your first employee record."
              />
            ) : (
              <div className="mdm-table-wrap">
                <table className="mdm-table">
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Code</th>
                      <th>Department</th>
                      <th>Phone</th>
                      <th>Status</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {employees.map((e) => (
                      <tr key={e.id}>
                        <td>
                          <strong>{e.name}</strong>
                        </td>
                        <td>
                          <code className="ds-mono">{e.employee_code}</code>
                        </td>
                        <td>{e.department || "—"}</td>
                        <td className="ds-mono">{e.phone || "—"}</td>
                        <td>
                          <StatusBadge
                            status={e.active ? "Active" : "Suspended"}
                            label={e.active ? "Active" : "Inactive"}
                          />
                        </td>
                        <td>
                          {owner && (
                            <div className="mdm-row">
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => setEditingEmp(e)}
                              >
                                Edit
                              </Button>
                              <Button
                                variant={e.active ? "danger" : "outline"}
                                size="sm"
                                disabled={busy}
                                onClick={() => void toggleEmployeeActive(e)}
                              >
                                {e.active ? "Deactivate" : "Activate"}
                              </Button>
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
                <p>
                  Opt-in company policy for verified company-owned Device Owner assets.
                  Development and retail EMI builds never enforce this policy.
                </p>
              </div>
            </div>

            <div className="mdm-fields">
              <label className="mdm-field">Policy scope
                <select className="ds-input" value={policyScope} disabled={policyLoading || busy} onChange={(e) => setPolicyScope(e.target.value)}>
                  <option value="">Company default</option>
                  {rows.map((row) => <option key={row.loan} value={row.loan}>Asset {row.loan.slice(0, 8)} (full override)</option>)}
                </select>
              </label>
              <label className="mdm-field"><span><input type="checkbox" checked={policyEnabled}
                disabled={!owner || policyLoading} onChange={(e) => { setPolicyEnabled(e.target.checked); setPolicyConfirmed(false); }} /> Enable these controls for eligible company assets</span></label>
              {policyEnabled && <label className="mdm-field"><span><input type="checkbox" checked={policyConfirmed}
                 onChange={(e) => setPolicyConfirmed(e.target.checked)} /> I confirm company ownership, employee notice and recovery checks for this scope.</span></label>}
            </div>
            {policyLoading && <AlertBanner tone="info">Loading selected policy…</AlertBanner>}
            {POLICY_GROUPS.map((group) => <div key={group.title} className="mdm-card">
              <h3>{group.title}</h3>
              <div className="mdm-toggle-grid">
              {POLICY_META.filter((item) => (group.keys as readonly string[]).includes(item.key)).map((item) => (
                <label key={item.key} className="mdm-toggle-card">
                  <input
                    type="checkbox"
                    checked={Boolean(policyFlags[item.key])}
                    disabled={!owner || policyLoading || item.key === "wifi_config_disabled"}
                    onChange={(e) =>
                      setPolicyFlags((prev) => ({
                        ...prev,
                        [item.key]: e.target.checked,
                      }))
                    }
                  />
                  <span>
                    <strong>{item.label}</strong>
                    <small>{item.key === "wifi_config_disabled" ? "Not enforced: keep recovery network configuration accessible." : item.desc}</small>
                  </span>
                </label>
              ))}
              </div>
            </div>)}

            <div className="mdm-fields">
              <label className="mdm-field">Offline review threshold (hours)
                <input type="number" className="ds-input ds-numeric" min={24} max={168}
                  value={offlineReviewDraft} disabled={!owner || busy}
                  onChange={(e) => setOfflineReviewDraft(Number(e.target.value))}/>
              </label>
              {owner && <Button variant="secondary" disabled={!client || busy || !Number.isInteger(offlineReviewDraft) || offlineReviewDraft < 24 || offlineReviewDraft > 168} onClick={async () => {
                if (!client) return; setBusy(true); setError("");
                try {
                  const {error: err} = await client.rpc("corporate_set_offline_review_hours", {p_shop: workspace.shop,p_hours: offlineReviewDraft});
                  if (err) throw err;
                  setOfflineReviewHours(offlineReviewDraft); setFeedback("Offline review threshold saved. No device state was changed.");
                } catch {setError("Could not save review threshold; owner MFA is required.");} finally {setBusy(false);}
              }}>Save review threshold</Button>}
              <label className="mdm-field">
                Minimum password length (stored preference; not applied by dynamic policy)
                <input
                  className="ds-input ds-numeric"
                  type="number"
                  min={4}
                  max={16}
                  value={policyMinPwd}
                  onChange={(e) => setPolicyMinPwd(Number(e.target.value))}
                />
              </label>
            </div>

            <AlertBanner tone="info">
              Website and app allowlists require a validated managed provider. Arbitrary kiosk, always-on VPN, firmware/OEM unlock, system updates, volume, airplane-mode and location-setting restrictions are not enabled by this dynamic editor. Emergency calls, support and recovery connectivity remain accessible.
            </AlertBanner>

            {owner && (
              <div className="ds-form-actions">
                <Button
                  variant="primary"
                  size="sm"
                  loading={busy}
                  disabled={!client || policyLoading || policyLoadFailed || (policyEnabled && !policyConfirmed)}
                  onClick={async () => {
                    if (!client) return;
                    setBusy(true);
                    setError("");
                    setFeedback("");
                    try {
                      const { error: err } = await client.rpc(
                        "corporate_save_managed_policy",
                        {
                          p_shop: workspace.shop,
                          p_loan: policyScope || null,
                          p_policy: {
                            ...policyFlags,
                            password_min_length: policyMinPwd,
                          },
                          p_enforce: policyEnabled,
                          p_confirmed: policyConfirmed,
                        },
                      );
                      if (err) throw err;
                      setFeedback("Company policy saved. Device enforcement remains unverified until a fresh OS report.");
                      setPolicyConfirmed(false);
                    } catch (e) {
                      setError(
                        e instanceof Error
                          ? e.message
                          : "Failed to save policy.",
                      );
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  Save company policy
                </Button>
              </div>
            )}
          </section>
        )}

        {tab === "settings" && (
          <section className="mdm-card">
            <div className="mdm-card-head">
              <div>
                <h2>Branding &amp; Lock Screen</h2>
                <p>
                  Control what appears on the employee's lock screen and home
                  card. Home address and personal mobile stay hidden by default.
                </p>
              </div>
            </div>

            <div className="mdm-split">
              <div className="mdm-stack">
                <div className="mdm-fields">
                  <label className="mdm-field">
                    Company name
                    <input
                      className="ds-input"
                      value={companyName}
                      onChange={(e) => setCompanyName(e.target.value)}
                      placeholder="Your Company Pvt Ltd"
                    />
                  </label>
                  <label className="mdm-field">
                    IT support number
                    <input
                      className="ds-input"
                      value={supportPhone}
                      onChange={(e) => setSupportPhone(e.target.value)}
                      placeholder="+91…"
                    />
                  </label>
                  <label className="mdm-field">
                    Company address
                    <input
                      className="ds-input"
                      value={companyAddress}
                      onChange={(e) => setCompanyAddress(e.target.value)}
                      placeholder="Head office address"
                    />
                  </label>
                  <label className="mdm-field">
                    Return message
                    <input
                      className="ds-input"
                      value={returnMessage}
                      onChange={(e) => setReturnMessage(e.target.value)}
                    />
                  </label>
                </div>

                <div className="mdm-toggle-grid">
                  {LOCK_FIELD_META.map((item) => (
                    <label key={item.key} className="mdm-toggle-card">
                      <input
                        type="checkbox"
                        checked={Boolean(lockFields[item.key])}
                        onChange={(e) =>
                          setLockFields((prev) => ({
                            ...prev,
                            [item.key]: e.target.checked,
                          }))
                        }
                      />
                      <span>
                        <strong>{item.label}</strong>
                        <small>{item.desc}</small>
                      </span>
                    </label>
                  ))}
                </div>

                {owner && (
                  <div className="ds-form-actions">
                    <Button
                      variant="primary"
                      size="sm"
                      loading={busy}
                      disabled={!client}
                      onClick={async () => {
                        if (!client) return;
                        setBusy(true);
                        setError("");
                        setFeedback("");
                        try {
                          const { error: err } = await client.rpc(
                            "corporate_upsert_settings",
                            {
                              p_shop: workspace.shop,
                              p_company_name: companyName,
                              p_logo_path: null,
                              p_address: companyAddress,
                              p_support_phone: supportPhone,
                              p_return_message: returnMessage,
                              p_lock_screen_fields: lockFields,
                            },
                          );
                          if (err) throw err;
                          setFeedback(
                            "Company settings & lock screen toggles saved.",
                          );
                        } catch (e) {
                          setError(
                            e instanceof Error
                              ? e.message
                              : "Failed to save settings.",
                          );
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      Save settings
                    </Button>
                  </div>
                )}
              </div>

              <div className="mdm-phone-mockup" aria-label="Lock screen preview">
                <div className="mdm-phone-notch" />
                <div className="mdm-phone-clock">09:41</div>
                <div className="mdm-phone-card">
                  <span className="mdm-phone-pill">Company Managed</span>
                  {lockFields.show_company_name && (
                    <strong>{companyName || "Safety Guard"}</strong>
                  )}
                  {lockFields.show_employee_name && (
                    <small>
                      Employee: {selected?.customer_name || "Asha Verma"}
                    </small>
                  )}
                  {lockFields.show_employee_code && (
                    <small>ID: EMP-101</small>
                  )}
                  {lockFields.show_department && (
                    <small>Dept: Field Sales</small>
                  )}
                  {lockFields.show_device_model && (
                    <small>
                      Device: {selected?.model || "Android Handset"}
                    </small>
                  )}
                  {lockFields.show_serial_tail && (
                    <small>Serial: ••••{selected?.serial_tail || "0000"}</small>
                  )}
                  {lockFields.show_asset_id && (
                    <small>Asset: {assetShortId || "ASSET001"}</small>
                  )}
                  {lockFields.show_support_phone && (
                    <small>Support: {supportPhone || "+91 00000 00000"}</small>
                  )}
                  {lockFields.show_return_message && (
                    <small>{returnMessage}</small>
                  )}
                  {lockFields.show_home_address && (
                    <small>Home Address: (shown if enabled)</small>
                  )}
                  {lockFields.show_personal_mobile && (
                    <small>Personal Mobile: (shown if enabled)</small>
                  )}
                </div>
                <div className="mdm-phone-footer">
                  Emergency calls (112 / 100 / 108) always available
                </div>
              </div>
            </div>
          </section>
        )}

        {tab === "consent" && (
          <section className="mdm-card">
            <div className="mdm-card-head">
              <div>
                <h2>Versioned Company Phone Consent</h2>
                <p>
                  Publishing a new version prompts assigned phones to review and
                  accept the updated notice.
                </p>
              </div>
            </div>
            <div className="mdm-stack">
              <label className="mdm-field">
                Title
                <input
                  className="ds-input"
                  value={consentTitle}
                  onChange={(e) => setConsentTitle(e.target.value)}
                />
              </label>
              <label className="mdm-field">
                Consent text
                <textarea
                  className="ds-textarea"
                  value={consentBody}
                  onChange={(e) => setConsentBody(e.target.value)}
                />
              </label>
            </div>
            {owner && (
              <div className="ds-form-actions">
                <Button
                  variant="primary"
                  size="sm"
                  loading={busy}
                  disabled={
                    !client || !consentTitle.trim() || !consentBody.trim()
                  }
                  onClick={async () => {
                    if (!client) return;
                    setBusy(true);
                    setError("");
                    setFeedback("");
                    try {
                      const { error: err } = await client.rpc(
                        "corporate_publish_consent_version",
                        {
                          p_shop: workspace.shop,
                          p_title: consentTitle.trim(),
                          p_body: consentBody.trim(),
                        },
                      );
                      if (err) throw err;
                      setFeedback(
                        "New consent version published. Assigned phones will prompt again.",
                      );
                    } catch (e) {
                      setError(
                        e instanceof Error
                          ? e.message
                          : "Failed to publish consent version.",
                      );
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  Publish new consent version
                </Button>
              </div>
            )}
          </section>
        )}

        {tab === "apps" && (
          <section className="mdm-card">
            <div className="mdm-card-head">
              <div>
                <h2>Managed Google Play App Requests</h2>
                <p>
                  Silent install/remove requires binding this organization to{" "}
                  <strong>Managed Google Play / Android Management API</strong>.
                </p>
              </div>
            </div>

            <AlertBanner tone="info">
              Queued requests stay in <code>awaiting_google_enterprise</code>{" "}
              status until Google Enterprise binding is completed. See{" "}
              <code>docs/corporate-mdm.md</code>.
            </AlertBanner>

            {owner && (
              <div className="sa-inline-form">
                <label className="sa-field-reason">
                  Package name
                  <input
                    className="ds-input ds-mono"
                    value={appPkg}
                    onChange={(e) => setAppPkg(e.target.value)}
                    placeholder="com.example.salesapp"
                  />
                </label>
                <label className="sa-field-reason">
                  Display name
                  <input
                    className="ds-input"
                    value={appName}
                    onChange={(e) => setAppName(e.target.value)}
                    placeholder="Company Sales App"
                  />
                </label>
                <label className="sa-field-compact">
                  Action
                  <select
                    className="ds-select"
                    value={appAction}
                    onChange={(e) =>
                      setAppAction(e.target.value as "install" | "remove")
                    }
                  >
                    <option value="install">Install</option>
                    <option value="remove">Remove</option>
                  </select>
                </label>
                <Button
                  variant="primary"
                  size="sm"
                  loading={busy}
                  disabled={!appPkg.trim() || !appName.trim()}
                  onClick={() => void requestManagedApp()}
                >
                  Queue request
                </Button>
              </div>
            )}

            {apps.length === 0 ? (
              <EmptyState
                icon={<Package size={20} />}
                title="No managed app requests"
                description="Queue an app install or removal request above."
              />
            ) : (
              <div className="mdm-table-wrap">
                <table className="mdm-table">
                  <thead>
                    <tr>
                      <th>App</th>
                      <th>Package</th>
                      <th>Action</th>
                      <th>Status</th>
                      <th>Requested</th>
                    </tr>
                  </thead>
                  <tbody>
                    {apps.map((a) => (
                      <tr key={a.id}>
                        <td>
                          <strong>{a.display_name}</strong>
                        </td>
                        <td>
                          <code className="ds-mono">{a.package_name}</code>
                        </td>
                        <td>
                          <Badge
                            tone={a.action_type === "remove" ? "danger" : "info"}
                          >
                            {a.action_type}
                          </Badge>
                        </td>
                        <td>
                          <Badge tone="neutral">{a.status}</Badge>
                        </td>
                        <td className="ds-numeric">
                          {formatDateTimeIST(a.requested_at)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
      </TabPanel>
    </div>
  );
}