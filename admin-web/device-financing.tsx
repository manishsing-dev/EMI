import { RestorePanel } from "./restoration";
import { CommandHistory } from "./command-history";
import { useEffect, useRef, useState } from "react";
import {
  Shield,
  LockKeyhole,
  ShieldCheck,
  RefreshCw,
  QrCode,
  CheckCircle2,
  Download,
  AlertTriangle,
  Volume2,
  VolumeX,
  Copy,
  MapPin,
  ExternalLink,
  Lock,
  Unlock,
} from "lucide-react";
import type {
  ComplianceAuditLog,
  DeviceControlAction,
  DeviceFinancingRow,
  DeviceLocation,
  DeviceNoticeChannel,
  DeviceNoticeType,
  DeviceSlaEvent,
  Row,
  Workspace,
} from "./model";
import { date, money } from "./charts";
import { buildPdfBlob, downloadBlob } from "./pdf";
import { QrCodeSvg } from "./qr-code";
import { isValidApiBaseUrl, isValidHttpsUrl } from "./sale-utils";

const NOTICE_LABELS: Record<DeviceNoticeType, string> = {
  reminder: "Payment reminder (0–29 DPD)",
  partial_notice: "Formal partial default notice (30+ DPD)",
  full_advance_notice: "7-day advance notice for full restriction (60+ DPD)",
};

const ACTION_LABELS: Record<DeviceControlAction, string> = {
  request_partial_restriction: "Partial lock",
  request_full_restriction: "Full lock",
  restore_access: "Unlock / Restore access",
  release_permanently: "Permanent release (1-hr SLA)",
  ring_phone: "Ring / Search phone",
  stop_ring: "Stop ringing",
  locate_device: "Find live location",
};

const DEFAULT_REASONS: Partial<Record<DeviceControlAction, string>> = {
  ring_phone: "Owner phone search / ring alert",
  stop_ring: "Stop phone ring alert",
  restore_access: "Owner unlock / access restored",
  locate_device: "Owner live location recovery request",
};

const DEMO_STORE_KEY = "emiguard-demo-device-state-v1";

function loadDemoOverrides(): Record<string, Partial<DeviceFinancingRow>> {
  try {
    const raw = localStorage.getItem(DEMO_STORE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveDemoOverrides(rows: DeviceFinancingRow[]) {
  try {
    const map: Record<string, Partial<DeviceFinancingRow>> = {};
    for (const r of rows) {
      if (
        r.active_tier !== "unrestricted" ||
        r.notices.length > 0 ||
        r.commands.length > 0 ||
        r.has_partial_notice ||
        r.has_full_advance_notice ||
        r.latest_heartbeat ||
        r.latest_location
      ) {
        map[r.loan] = {
          dpd: r.dpd,
          active_tier: r.active_tier,
          compliance_state: r.compliance_state,
          eligible_stage: r.eligible_stage,
          has_partial_notice: r.has_partial_notice,
          has_full_advance_notice: r.has_full_advance_notice,
          full_notice_ready_at: r.full_notice_ready_at,
          latest_heartbeat: r.latest_heartbeat,
          latest_location: r.latest_location,
          pending_command: r.pending_command,
          notices: r.notices,
          commands: r.commands,
        };
      }
    }
    localStorage.setItem(DEMO_STORE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

function simulatedLocation(branch: string): DeviceLocation {
  const b = branch.toLowerCase();
  const baseLat = b.includes("satellite") ? 23.0258 : 23.0365;
  const baseLng = b.includes("satellite") ? 72.5074 : 72.5611;
  const jitterLat = (Math.random() - 0.5) * 0.008;
  const jitterLng = (Math.random() - 0.5) * 0.008;
  return {
    lat: Number((baseLat + jitterLat).toFixed(6)),
    lng: Number((baseLng + jitterLng).toFixed(6)),
    accuracy_m: Math.round(12 + Math.random() * 18),
    source: "gps",
    recorded_at: new Date().toISOString(),
  };
}

const TIER_LABELS: Record<DeviceFinancingRow["active_tier"], string> = {
  unrestricted: "Standard access",
  partial: "Partial restriction",
  full: "Full restriction",
  released: "Permanent release",
};

const STAGE_LABELS: Record<DeviceFinancingRow["eligible_stage"], string> = {
  reminders: "0–29 DPD · Reminders only",
  partial: "30–59 DPD · Partial eligible",
  full: "60+ DPD · Full eligible",
  hold: "Dispute hold · Unlock required",
  release: "Paid · Release ready",
  released: "Released",
};

function computeDpd(nextDay: string | undefined, today: string): number {
  if (!nextDay || nextDay >= today) return 0;
  const diff = Date.parse(today) - Date.parse(nextDay);
  return Math.max(0, Math.floor(diff / 86400000));
}

function demoRow(loan: Row, today: string): DeviceFinancingRow {
  const dpd = loan.balance > 0 ? computeDpd(loan.next?.day, today) : 0;
  const eligible_stage: DeviceFinancingRow["eligible_stage"] =
    loan.balance === 0
      ? "release"
      : loan.onHold
        ? "hold"
        : dpd >= 60
          ? "full"
          : dpd >= 30
            ? "partial"
            : "reminders";
  const compliance_state =
    loan.balance === 0
      ? "RELEASED_COMPLETED"
      : dpd >= 1
        ? "REMINDER_ONLY"
        : "ACTIVE_UNRESTRICTED";
  return {
    loan: loan.id,
    device: loan.device,
    model: loan.model,
    serial_tail: String(loan.serial || "").slice(-4),
    customer_name: loan.name,
    branch: loan.branch,
    balance: loan.balance,
    dpd,
    overdue_amount: loan.late || 0,
    on_hold: Boolean(loan.onHold),
    active_tier: "unrestricted",
    compliance_state,
    handover_signed: false,
    eligible_stage,
    has_partial_notice: false,
    has_full_advance_notice: false,
    full_notice_ready_at: null,
    latest_heartbeat: null,
    latest_location: null,
    pending_command: null,
    dpc_status: null,
    notices: [],
    commands: [],
  };
}

function formatSla(iso: string | null, nowMs: number): string {
  if (!iso) return "—";
  const remainingMin = Math.ceil((Date.parse(iso) - nowMs) / 60000);
  if (remainingMin <= 0) return "SLA overdue";
  return `${remainingMin} min left`;
}

function errorMessage(err: unknown): string {
  const message =
    err && typeof err === "object" && "message" in err
      ? String((err as { message: unknown }).message)
      : "";
  return message || "Action blocked. Check compliance rules, role permissions, and connection.";
}

function isIstContactWindow(nowMs: number): boolean {
  const ist = new Date(nowMs + 5.5 * 3600000);
  const hour = ist.getUTCHours();
  return hour >= 8 && hour < 19;
}

export function DeviceFinancing({
  initialLoan = "",
  embedded = false,
  focusRelease = false,
  revision,
  workspace,
  loans,
  today,
  branch,
  search,
  onOpenAgreement,
}: {
  initialLoan?: string;
  embedded?: boolean;
  focusRelease?: boolean;
  revision: number;
  workspace: Workspace;
  loans: Row[];
  today: string;
  branch: string;
  search: string;
  onOpenAgreement: (loan: Row) => void;
}) {
  const api = workspace.deviceFinancing;
  const owner = workspace.role === "owner";
  const [rows, setRows] = useState<DeviceFinancingRow[]>([]);
  const [slaRows, setSlaRows] = useState<DeviceSlaEvent[]>([]);
  const [auditRows, setAuditRows] = useState<ComplianceAuditLog[]>([]);
  const [loading, setLoading] = useState(Boolean(api));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [selectedId, setSelectedId] = useState(initialLoan);
  const [visibleCount, setVisibleCount] = useState(12);
  const detailRef = useRef<HTMLElement>(null);
  const releaseRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (focusRelease && !loading && releaseRef.current) {
      releaseRef.current.focus({ preventScroll: true });
      releaseRef.current.scrollIntoView({ block: "center" });
    }
  }, [focusRelease, loading]);
  const [showQr, setShowQr] = useState(false);
  const [apkUrl, setApkUrl] = useState("");
  const [checksum, setChecksum] = useState("");
  const [apiBaseUrl, setApiBaseUrl] = useState(
    () => (import.meta.env.VITE_SUPABASE_URL as string | undefined) || "",
  );
  const [qrLoanId, setQrLoanId] = useState("");
  const [enrollmentToken, setEnrollmentToken] = useState("");
  const [noticeType, setNoticeType] = useState<DeviceNoticeType>("reminder");
  const [channel, setChannel] = useState<DeviceNoticeChannel>("sms");
  const [note, setNote] = useState("");
  const [reason, setReason] = useState("");
  const [manualMode, setManualMode] = useState(true);
  const [confirmAction, setConfirmAction] = useState<DeviceControlAction | null>(null);
  const [deviceQrToken, setDeviceQrToken] = useState<Record<string, string>>({});
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  async function reload() {
    if (!api) {
      const saved = loadDemoOverrides();
      setRows(
        loans.map((loan) => {
          const base = demoRow(loan, today);
          const ov = saved[loan.id];
          return ov ? { ...base, ...ov } : base;
        }),
      );
      setSlaRows([]);
      setAuditRows([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const [nextRows, nextSla, nextAudit, nextManual] = await Promise.all([
        api.overview(),
        api.slaReport().catch(() => [] as DeviceSlaEvent[]),
        owner ? api.auditLogs().catch(() => [] as ComplianceAuditLog[]) : Promise.resolve([]),
        api.getManualControlMode ? api.getManualControlMode().catch(() => true) : Promise.resolve(true),
      ]);
      setRows(nextRows);
      setSlaRows(nextSla);
      setAuditRows(nextAudit);
      setManualMode(nextManual);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void reload();
  }, [api, workspace.shop, revision, today]);

  useEffect(() => {
    if (workspace.compliance && owner) {
      workspace.compliance.loadShop().then(
        (s) => {
          if (s.apkDownloadUrl) setApkUrl(s.apkDownloadUrl);
          if (s.apkSha256) setChecksum(s.apkSha256);
          if (s.apiBaseUrl) setApiBaseUrl(s.apiBaseUrl);
        },
        () => {},
      );
    }
  }, [workspace.compliance, owner]);

  useEffect(() => {
    if (selectedId) {
      detailRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [selectedId]);

  const query = search.trim().toLowerCase();
  const visible = rows.filter((item) => {
    if (branch && item.branch !== branch) return false;
    if (!query) return true;
    return [item.model, item.customer_name, item.serial_tail, item.loan.slice(0, 8)]
      .join(" ")
      .toLowerCase()
      .includes(query);
  });

  const selected = rows.find((item) => item.loan === selectedId) || null;
  const counts = {
    current: visible.filter((item) => item.balance > 0 && item.dpd === 0).length,
    dpd1to29: visible.filter((item) => item.balance > 0 && item.dpd >= 1 && item.dpd < 30).length,
    dpd30to59: visible.filter((item) => item.balance > 0 && item.dpd >= 30 && item.dpd < 60).length,
    dpd60plus: visible.filter((item) => item.balance > 0 && item.dpd >= 60).length,
    slaBreached: slaRows.filter((item) => item.sla_breached).length,
    liabilityInr: slaRows.reduce((sum, item) => sum + item.compensation_inr, 0),
  };

  const istOpen = isIstContactWindow(nowMs);

  async function submitNotice() {
    if (!selected || !note.trim()) return;
    setBusy(true);
    setError("");
    setFeedback("");
    try {
      if (api) {
        await api.recordNotice(selected.loan, noticeType, channel, note.trim());
        await reload();
      } else {
        const entry = {
          id: crypto.randomUUID(),
          notice_type: noticeType,
          channel,
          note: note.trim(),
          sent_at: new Date().toISOString(),
        };
        setRows((current) => {
          const next = current.map((item) =>
            item.loan !== selected.loan
              ? item
              : {
                  ...item,
                  has_partial_notice: item.has_partial_notice || noticeType === "partial_notice",
                  has_full_advance_notice: item.has_full_advance_notice || noticeType === "full_advance_notice",
                  notices: [entry, ...item.notices],
                },
          );
          saveDemoOverrides(next);
          return next;
        });
      }
      setNote("");
      setFeedback("Notice logged. Formal timestamps are recorded by the server.");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function sendAutomatedReminder() {
    if (!selected) return;
    const text = note.trim() || "Polite EMI repayment reminder";
    setBusy(true);
    setError("");
    setFeedback("");
    try {
      if (!istOpen) {
        throw new Error(
          "Automated reminders are restricted to 8:00 AM – 7:00 PM IST.",
        );
      }
      if (api) {
        await api.queueReminder(selected.loan, channel, text);
        await reload();
      }
      setNote("");
      setFeedback("Reminder queued inside the 8 AM–7 PM IST window.");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function runAction(action: DeviceControlAction) {
    if (!selected) return;
    const text = reason.trim() || DEFAULT_REASONS[action] || "";
    if (text.length < 3) {
      setError("Enter a short reason (at least 3 characters) before issuing a device command.");
      return;
    }
    setBusy(true);
    setError("");
    setFeedback("");
    try {
      if (api) {
        await api.issueCommand(selected.loan, action, text);
        await reload();
      } else {
        const now = new Date();
        const isNonTier =
          action === "ring_phone" || action === "stop_ring" || action === "locate_device";
        const isLocate = action === "locate_device";
        const sla =
          action === "restore_access" || action === "release_permanently"
            ? new Date(now.getTime() + 3600000).toISOString()
            : null;
        const active_tier: DeviceFinancingRow["active_tier"] = isNonTier
          ? selected.active_tier
          : action === "release_permanently"
            ? "released"
            : action === "restore_access"
              ? "unrestricted"
              : action === "request_full_restriction"
                ? "full"
                : "partial";
        const demoFix = isLocate ? simulatedLocation(selected.branch) : null;
        const cmd = {
          id: crypto.randomUUID(),
          action,
          status: isLocate ? ("completed" as const) : ("pending" as const),
          reason: text,
          requested_at: now.toISOString(),
          sla_due_at: sla,
          completed_at: isLocate ? now.toISOString() : null,
        };
        setRows((current) => {
          const next = current.map((item) =>
            item.loan !== selected.loan
              ? item
              : {
                  ...item,
                  active_tier,
                  compliance_state: isNonTier
                    ? item.compliance_state
                    : sla !== null
                      ? "UNLOCK_PENDING"
                      : action === "request_full_restriction"
                        ? "FULL_RESTRICTED"
                        : "PARTIAL_RESTRICTED",
                  latest_location: demoFix ?? item.latest_location,
                  pending_command: isLocate ? item.pending_command : cmd,
                  commands: [cmd, ...item.commands],
                },
          );
          saveDemoOverrides(next);
          return next;
        });
      }
      setReason("");
      setFeedback(`${ACTION_LABELS[action]} queued for device.`);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function markComplete(commandId: string, simulatedAck = false) {
    if (!selected) return;
    setBusy(true);
    setError("");
    setFeedback("");
    try {
      if (api) {
        await api.completeCommand(commandId);
        await reload();
      } else {
        setRows((current) => {
          const next = current.map((item) => {
            if (item.loan !== selected.loan) return item;
            const targetCmd = item.commands.find((c) => c.id === commandId);
            const appliedState = simulatedAck && targetCmd
              ? targetCmd.action === "request_full_restriction"
                ? "FULL_RESTRICTED"
                : targetCmd.action === "request_partial_restriction"
                  ? "PARTIAL_RESTRICTED"
                  : targetCmd.action === "release_permanently"
                    ? "RELEASED_COMPLETED"
                    : targetCmd.action === "restore_access"
                      ? "ACTIVE_UNRESTRICTED"
                      : item.compliance_state
              : item.compliance_state;
            return {
              ...item,
              compliance_state: appliedState,
              latest_heartbeat: simulatedAck
                ? {
                    applied_state:
                      targetCmd?.action === "ring_phone"
                        ? "RINGING"
                        : targetCmd?.action === "stop_ring"
                          ? "ACTIVE_UNRESTRICTED"
                          : appliedState || "ACTIVE_UNRESTRICTED",
                    app_version: "0.16-shivam-staging",
                    battery_pct: 84,
                    network_type: "wifi",
                    recorded_at: new Date().toISOString(),
                  }
                : item.latest_heartbeat,
              latest_location:
                simulatedAck && targetCmd?.action === "locate_device"
                  ? simulatedLocation(item.branch)
                  : item.latest_location,
              pending_command: null,
              commands: item.commands.map((cmd) =>
                cmd.id === commandId
                  ? { ...cmd, status: "completed" as const, completed_at: new Date().toISOString() }
                  : cmd,
              ),
            };
          });
          saveDemoOverrides(next);
          return next;
        });
      }
      setFeedback(
        simulatedAck
          ? "Simulated device ACK received — phone status updated."
          : "Request closed by staff. Device action remains unconfirmed.",
      );
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  function simulateDemoReadyToLock() {
    if (!selected || api) return;
    const nowIso = new Date().toISOString();
    const pastIso = new Date(Date.now() - 8 * 86400000).toISOString();
    setRows((current) => {
      const next = current.map((item) =>
        item.loan !== selected.loan
          ? item
          : {
              ...item,
              dpd: Math.max(item.dpd, 65),
              eligible_stage: "full" as const,
              has_partial_notice: true,
              has_full_advance_notice: true,
              full_notice_ready_at: pastIso,
              notices: [
                {
                  id: crypto.randomUUID(),
                  notice_type: "full_advance_notice" as const,
                  channel: "sms" as const,
                  note: "Demo 7-day advance notice simulated",
                  sent_at: pastIso,
                },
                {
                  id: crypto.randomUUID(),
                  notice_type: "partial_notice" as const,
                  channel: "sms" as const,
                  note: "Demo partial default notice simulated",
                  sent_at: nowIso,
                },
                ...item.notices,
              ],
            },
      );
      saveDemoOverrides(next);
      return next;
    });
    setFeedback("Simulated 65 DPD + both required notices. Partial Lock, Full Lock, Ring, and Unlock are now ready to test.");
  }

  async function issueQuickDeviceQr(loanId: string) {
    setBusy(true);
    setError("");
    try {
      const tok = api
        ? await api.issueEnrollmentToken(loanId)
        : crypto.randomUUID().replaceAll("-", "") + crypto.randomUUID().replaceAll("-", "").slice(0, 16);
      setDeviceQrToken((prev) => ({ ...prev, [loanId]: tok }));
      setFeedback("Activation QR ready! Open the EMIGuard Android app on your 2nd device and tap 'Scan QR Code from Admin Web'.");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function generateEnrollmentToken() {
    if (!qrLoanId) {
      setError("Select an agreement before issuing a provisioning token.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      if (api) {
        const token = await api.issueEnrollmentToken(qrLoanId);
        setEnrollmentToken(token);
      } else {
        setEnrollmentToken(crypto.randomUUID().replaceAll("-", "") + crypto.randomUUID().replaceAll("-", ""));
      }
      setFeedback("Provisioning credential issued. Keep it private and use it only on the assigned device.");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  function exportAuditCsv() {
    const header = "seq,recorded_at,actor_role,event_type,loan,from_state,to_state,details";
    const lines = auditRows.map((row) =>
      [
        row.seq,
        row.recorded_at,
        row.actor_role,
        row.event_type,
        row.loan || "",
        row.from_state || "",
        row.to_state || "",
        JSON.stringify(row.details || {}),
      ]
        .map((val) => `"${String(val).replaceAll('"', '""')}"`)
        .join(","),
    );
    downloadBlob(
      new Blob([[header, ...lines].join("\n")], { type: "text/csv" }),
      "emiguard-compliance-audit.csv",
    );
  }

  function exportAuditPdf() {
    const lines = auditRows.map(
      (row) =>
        `#${row.seq} | ${row.recorded_at} | ${row.actor_role} | ${row.event_type} | ${row.from_state || "-"} -> ${row.to_state || "-"} | Loan: ${row.loan ? row.loan.slice(0, 8) : "-"}`,
    );
    downloadBlob(
      buildPdfBlob(
        "EMIGuard Immutable Compliance Audit Log",
        lines.length ? lines : ["No compliance audit entries recorded yet."],
      ),
      "emiguard-compliance-audit.pdf",
    );
  }

  const partialDisabledReason = !selected
    ? ""
    : selected.compliance_state === "RELEASED_COMPLETED"
      ? "Device confirmed release."
      : selected.on_hold
        ? "Blocked while a dispute hold is open."
        : selected.balance <= 0
          ? "Agreement is fully paid."
          : selected.dpd < 30
            ? `Requires 30+ DPD (currently ${selected.dpd}).`
            : !selected.has_partial_notice
              ? "Log a formal partial default notice first."
              : "";

  const fullDisabledReason = !selected
    ? ""
    : selected.compliance_state === "RELEASED_COMPLETED"
      ? "Device confirmed release."
      : selected.on_hold
        ? "Blocked while a dispute hold is open."
        : selected.balance <= 0
          ? "Agreement is fully paid."
          : selected.dpd < 60
            ? `Requires 60+ DPD (currently ${selected.dpd}).`
            : !selected.has_full_advance_notice
              ? selected.full_notice_ready_at
                ? `7-day advance notice matures on ${date(selected.full_notice_ready_at, true)}.`
                : "Log a 7-day advance notice first."
              : "";

  const releaseDisabledReason = !selected
    ? ""
    : selected.compliance_state === "RELEASED_COMPLETED"
      ? "Device confirmed release."
      : selected.pending_command?.action === "release_permanently"
      ? "Release pending device confirmation."
      : selected.balance > 0
        ? "Requires ₹0.00 remaining balance."
        : "";

  const validApkUrl = isValidHttpsUrl(apkUrl);
  const validChecksum = /^[A-Za-z0-9_-]{43}$/.test(checksum.trim());
  const validApiBase = isValidApiBaseUrl(apiBaseUrl);
  const provisioningPayload =
    validApkUrl && validChecksum
      ? {
          "android.app.extra.PROVISIONING_DEVICE_ADMIN_COMPONENT_NAME":
            "in.emiguard.portal/.EmiguardDeviceAdminReceiver",
          "android.app.extra.PROVISIONING_DEVICE_ADMIN_PACKAGE_DOWNLOAD_LOCATION":
            apkUrl.trim(),
          "android.app.extra.PROVISIONING_DEVICE_ADMIN_PACKAGE_CHECKSUM":
            checksum.trim(),
          "android.app.extra.PROVISIONING_LEAVE_ALL_SYSTEM_APPS_ENABLED": true,
          "android.app.extra.PROVISIONING_SKIP_ENCRYPTION": false,
          ...(qrLoanId && enrollmentToken && validApiBase
            ? {
                "android.app.extra.PROVISIONING_ADMIN_EXTRAS_BUNDLE": {
                  loan_id: qrLoanId,
                  enrollment_token: enrollmentToken,
                  api_base_url: apiBaseUrl.trim().replace(/\/$/, ""),
                },
              }
            : {}),
        }
      : null;
  const provisioningJson = provisioningPayload
    ? JSON.stringify(provisioningPayload, null, 2)
    : "";

  return (
    <div className="financing-center">
      {!embedded && <>
      <section className="financing-hero">
        <span className="financing-icon">
          <Shield />
        </span>
        <div>
          <h2>Device control centre</h2>
          <p>
            Self-managed Android Device Owner controls with RBI-2026 guardrails (no 3rd-party lock SaaS).
          </p>
        </div>
        <span className="financing-status">
          {api ? "RBI-2026 rules active" : "Local simulation"}
        </span>
      </section>

      <section className="financing-rules">
        <ShieldCheck size={18} aria-hidden="true" />
        <p>
          <strong>Built-in safety &amp; privacy limits:</strong> 0–29 DPD reminders only (8 AM–7 PM
          IST) · 30–59 DPD partial restriction after notice · 60+ DPD full Lock Task after 7-day
          advance notice · Emergency (112/100/108), calls, SMS, &amp; UPI always allowed · 1-hr
          unlock SLA (₹250/hr compensation capped at principal) · Zero contacts, photos, SMS, or call
          logs collected. Opt-in recovery location is fetched only on admin request.
        </p>
        <div className="financing-hero-actions">
          <button type="button" className="outline" onClick={() => setShowQr((v) => !v)}>
            <QrCode size={15} />
            {showQr ? "Hide setup payload" : "QR provisioning"}
          </button>
          {owner && api && (
            <>
              <button type="button" className="outline" onClick={exportAuditCsv}>
                <Download size={15} />
                Audit CSV
              </button>
              <button type="button" className="outline" onClick={exportAuditPdf}>
                <Download size={15} />
                Audit PDF
              </button>
            </>
          )}
          <button type="button" className="outline" disabled={loading || busy} onClick={() => void reload()}>
            <RefreshCw size={15} />
            Refresh
          </button>
        </div>
      </section>

      {showQr && (
        <section className="panel financing-qr-panel">
          <h3>Android Enterprise Device Owner QR Provisioning (factory-reset device)</h3>
          <p>
            Lab test command (spare wiped phone):{" "}
            <code>adb shell dpm set-device-owner in.emiguard.portal/.EmiguardDeviceAdminReceiver</code>
          </p>
          <p>
            Compute APK file SHA-256 checksum with <code>node scripts/compute-apk-checksum.mjs path/to/EMIGuard.apk</code>.
          </p>
          <div className="fields">
            <label>
              Direct HTTPS APK Download URL (public, no login)
              <input
                type="url"
                placeholder="https://downloads.example.com/EMIGuard.apk"
                value={apkUrl}
                onChange={(e) => setApkUrl(e.target.value)}
              />
            </label>
            <label>
              SHA-256 checksum (URL-safe Base64)
              <input
                type="text"
                placeholder="43-char checksum"
                value={checksum}
                onChange={(e) => setChecksum(e.target.value)}
              />
            </label>
            <label>
              API base URL (HTTPS)
              <input
                type="url"
                placeholder="https://your-project.supabase.co"
                value={apiBaseUrl}
                onChange={(e) => setApiBaseUrl(e.target.value)}
              />
            </label>
            <label>
              Bind to agreement (optional extras bundle)
              <select value={qrLoanId} onChange={(e) => { setQrLoanId(e.target.value); setEnrollmentToken(""); }}>
                <option value="">Select agreement…</option>
                {rows.map((item) => (
                  <option key={item.loan} value={item.loan}>
                    {item.customer_name} · {item.model} ({item.loan.slice(0, 8)})
                  </option>
                ))}
              </select>
            </label>
          </div>
          {owner && qrLoanId && (
            <div className="financing-hero-actions">
              <button
                type="button"
                className="primary"
                disabled={busy}
                onClick={() => void generateEnrollmentToken()}
              >
                <QrCode size={15} />
                {enrollmentToken ? "Regenerate activation QR" : "Issue activation QR for 2nd device"}
              </button>
              {enrollmentToken && (
                <button
                  type="button"
                  className="outline"
                  onClick={() => {
                    const compact = `EMIGUARD:ACT:1:${qrLoanId}:${enrollmentToken}`;
                    void navigator.clipboard?.writeText(compact);
                    setFeedback("Compact activation code copied to clipboard.");
                  }}
                >
                  <Copy size={15} />
                  Copy activation code
                </button>
              )}
            </div>
          )}
          {qrLoanId && enrollmentToken && (
            <div className="qr-box u-mt-2">
              <QrCodeSvg
                value={JSON.stringify({
                  agreement_id: qrLoanId,
                  enrollment_token: enrollmentToken,
                })}
                size={216}
                label="In-app activation QR code for EMIGuard Android APK scanner"
              />
              <small>Open EMIGuard APK on your 2nd device → tap <strong>Scan QR Code from Admin Web</strong></small>
            </div>
          )}
          {provisioningJson ? (
            <div className="qr-layout">
              <div className="qr-box">
                <QrCodeSvg
                  value={JSON.stringify(provisioningPayload)}
                  size={216}
                  label="Android Enterprise provisioning QR code"
                />
                <small>Connect phone to Wi-Fi, then tap factory-reset Welcome screen 6× to scan</small>
              </div>
              <div className="qr-instructions">
                <pre className="financing-code">{provisioningJson}</pre>
                <div className="financing-hero-actions">
                  <button
                    type="button"
                    className="outline"
                    onClick={() =>
                      downloadBlob(
                        new Blob([provisioningJson], { type: "application/json" }),
                        "emiguard-qr-provisioning.json",
                      )
                    }
                  >
                    Download QR JSON
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <small>Enter a valid public direct HTTPS APK download URL (no login/HTML redirect) and 43-character URL-safe Base64 SHA-256 checksum.</small>
          )}
        </section>
      )}

      <div className="financing-kpis">
        <div><span>0 DPD (Current)</span><strong>{counts.current}</strong></div>
        <div><span>1–29 DPD</span><strong>{counts.dpd1to29}</strong></div>
        <div><span>30–59 DPD</span><strong>{counts.dpd30to59}</strong></div>
        <div><span>60+ DPD</span><strong>{counts.dpd60plus}</strong></div>
        <div>
          <span>SLA breaches</span>
          <strong className={counts.slaBreached ? "financing-breach" : ""}>
            {counts.slaBreached}
          </strong>
        </div>
        <div>
          <span>Statutory SLA tracker</span>
          <strong>₹{counts.liabilityInr}</strong>
        </div>
      </div>

      {slaRows.length > 0 && (
        <section className="panel">
          <div className="financing-panel-title">
            <h2>1-Hour Unlock SLA Watchdog (Manual UPI / Cash Verification)</h2>
            <p>
              No payment gateway is integrated — staff verify UPI or cash receipts manually.
              Once recorded (or a dispute freeze opens), this RBI-2026 statutory tracker monitors
              time to device unlock ACK (₹250/hr beyond 60 min, capped at principal).
            </p>
          </div>
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>Agreement</th>
                  <th>Trigger</th>
                  <th>Elapsed</th>
                  <th>Status</th>
                  <th>Compensation</th>
                </tr>
              </thead>
              <tbody>
                {slaRows.map((sla) => (
                  <tr key={sla.id}>
                    <td>
                      <strong>{sla.customer_name}</strong>
                      <small>{sla.model} · {sla.compliance_state}</small>
                    </td>
                    <td>{sla.trigger_type}</td>
                    <td>{sla.elapsed_minutes} min</td>
                    <td>
                      <span className={sla.sla_breached ? "financing-breach" : "financing-ok"}>
                        {sla.sla_breached ? (
                          <><AlertTriangle size={12} /> Breached</>
                        ) : sla.unlock_acked_at ? (
                          "ACKed on time"
                        ) : (
                          "Within 1 hr SLA"
                        )}
                      </span>
                    </td>
                    <td>₹{sla.compensation_inr} (cap ₹{sla.principal_inr})</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      </>}
      {embedded && loading && <p role="status">Loading device status…</p>}
      {embedded && !loading && !selected && !error && <p className="empty">No eligible device record is linked to this sale.</p>}
      {error && <div className="financing-alert" role="alert">{error}</div>}
      {feedback && <div className="financing-notice" role="status"><CheckCircle2 size={16} />{feedback}</div>}

      {selected && (
        <section ref={detailRef} className="panel financing-detail">
          <div className="row">
            <div>
              <h2>{selected.model} · {selected.customer_name}</h2>
              <small>
                {selected.branch} · Balance {money(selected.balance)} · {selected.dpd} DPD ·{" "}
                {selected.compliance_state || "Unconfirmed"}
                {selected.handover_signed ? " · Handover signed" : " · Handover pending"}
              </small>
            </div>
            <div className="financing-hero-actions">
              {!embedded && loans.find((loan) => loan.id === selected.loan) && (
                <button
                  type="button"
                  className="outline"
                  onClick={() => onOpenAgreement(loans.find((loan) => loan.id === selected.loan)!)}
                >
                  Open agreement
                </button>
              )}
              {!embedded && <button type="button" className="outline" onClick={() => setSelectedId("")}>
                Close details
              </button>}
            </div>
          </div>

          {owner && (
            <div className="quick-control-strip">
              <div className="quick-control-strip-head">
                <strong>Quick device controls</strong>
                <small>
                  {TIER_LABELS[selected.active_tier]} · {selected.dpd} DPD
                </small>
              </div>
              <div className="quick-control-actions">
                <button
                  type="button"
                  className="outline"
                  disabled={busy || Boolean(partialDisabledReason)}
                  title={partialDisabledReason || "Apply partial restriction"}
                  onClick={() => setConfirmAction("request_partial_restriction")}
                >
                  <Lock size={15} />
                  Partial lock
                </button>
                <button
                  type="button"
                  className="outline"
                  disabled={busy || Boolean(fullDisabledReason)}
                  title={fullDisabledReason || "Apply full lock"}
                  onClick={() => setConfirmAction("request_full_restriction")}
                >
                  <LockKeyhole size={15} />
                  Full lock
                </button>
                <button
                  type="button"
                  className="primary"
                  disabled={busy || selected.compliance_state === "RELEASED_COMPLETED"}
                  onClick={() => void runAction("restore_access")}
                >
                  <Unlock size={15} />
                  Unlock
                </button>
                <button
                  type="button"
                  className="primary"
                  disabled={busy}
                  onClick={() => void runAction("ring_phone")}
                >
                  <Volume2 size={15} />
                  Search / Ring
                </button>
                <button
                  type="button"
                  className="outline"
                  disabled={busy}
                  onClick={() => void runAction("stop_ring")}
                >
                  <VolumeX size={15} />
                  Stop ring
                </button>
                <button
                  type="button"
                  className="outline"
                  disabled={busy}
                  onClick={() => void runAction("locate_device")}
                >
                  <MapPin size={15} />
                  Live location
                </button>
              </div>
              {(partialDisabledReason || fullDisabledReason) && (
                <div className="u-flex-between" style={{ flexWrap: "wrap", gap: 8 }}>
                  <small>
                    {partialDisabledReason
                      ? `Lock gated: ${partialDisabledReason}`
                      : `Full lock gated: ${fullDisabledReason}`}
                  </small>
                  {!api && (
                    <button
                      type="button"
                      className="link"
                      disabled={busy}
                      onClick={simulateDemoReadyToLock}
                    >
                      Enable demo lock test (65 DPD)
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="location-preview-card">
            <div className="quick-control-strip-head">
              <strong>Live device location</strong>
              <div className="financing-hero-actions">
                {owner && (
                  <button
                    type="button"
                    className="outline"
                    disabled={busy}
                    onClick={() => void runAction("locate_device")}
                  >
                    <MapPin size={14} />
                    {selected.latest_location ? "Refresh location" : "Get live location"}
                  </button>
                )}
                {selected.latest_location && (
                  <a
                    className="outline"
                    href={`https://www.google.com/maps?q=${selected.latest_location.lat},${selected.latest_location.lng}`}
                    target="_blank"
                    rel="noreferrer noopener"
                  >
                    <ExternalLink size={14} />
                    Open in Google Maps
                  </a>
                )}
              </div>
            </div>
            {selected.latest_location ? (
              <>
                <div className="location-meta-grid">
                  <div>
                    <small>Latitude</small>
                    <strong>{selected.latest_location.lat.toFixed(6)}</strong>
                  </div>
                  <div>
                    <small>Longitude</small>
                    <strong>{selected.latest_location.lng.toFixed(6)}</strong>
                  </div>
                  <div>
                    <small>Accuracy / Source</small>
                    <strong>
                      {selected.latest_location.accuracy_m != null
                        ? `±${Math.round(selected.latest_location.accuracy_m)} m`
                        : "—"}{" "}
                      · {selected.latest_location.source.toUpperCase()}
                    </strong>
                  </div>
                  <div>
                    <small>Updated</small>
                    <strong>{date(selected.latest_location.recorded_at, true)}</strong>
                  </div>
                </div>
                <iframe
                  title={`Live location map for ${selected.model}`}
                  className="location-map-frame"
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  src={`https://www.openstreetmap.org/export/embed.html?bbox=${(selected.latest_location.lng - 0.008).toFixed(6)}%2C${(selected.latest_location.lat - 0.005).toFixed(6)}%2C${(selected.latest_location.lng + 0.008).toFixed(6)}%2C${(selected.latest_location.lat + 0.005).toFixed(6)}&layer=mapnik&marker=${selected.latest_location.lat.toFixed(6)}%2C${selected.latest_location.lng.toFixed(6)}`}
                />
                {!api && (
                  <small>
                    Local simulation coordinates shown around {selected.branch}. On a live 2nd Android device with location enabled, real GPS coordinates appear here.
                  </small>
                )}
              </>
            ) : (
              <small>
                No location fix reported yet. Click <strong>Get live location</strong> above to request the phone&apos;s current coordinates.
              </small>
            )}
          </div>

          {owner && api?.restore && <RestorePanel key={"restore-"+selected.loan} item={selected} load={api.restore} />}
          {api && <CommandHistory key={selected.loan} loan={selected.loan} load={api.commandHistory} loading={loading} />}
          {selected.pending_command && (
            <div className="financing-pending">
              <div>
                <LockKeyhole size={16} aria-hidden="true" />
                <strong>Pending request: {ACTION_LABELS[selected.pending_command.action]}</strong>
                <span>
                  {selected.pending_command.sla_due_at
                    ? ` · Due ${formatSla(selected.pending_command.sla_due_at, nowMs)}`
                    : ""}
                </span>
                <small>
                  {selected.pending_command.reason} ·{" "}
                  {api
                    ? "Awaiting device confirmation (sync now on phone to apply immediately)."
                    : "Local simulation — click 'Simulate Device ACK' to confirm."}
                </small>
              </div>
              <div className="financing-hero-actions">
                {!api && (
                  <button
                    type="button"
                    className="primary"
                    disabled={busy}
                    onClick={() => void markComplete(selected.pending_command!.id, true)}
                  >
                    Simulate Device ACK
                  </button>
                )}
                {owner && (
                  <button
                    type="button"
                    className="outline"
                    disabled={busy}
                    onClick={() => void markComplete(selected.pending_command!.id, false)}
                  >
                    Close request (unconfirmed)
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="financing-kpis u-mb-3">
            <div>
              <span>Connectivity / Last Sync</span>
              <strong>{selected.latest_heartbeat ? date(selected.latest_heartbeat.recorded_at, true) : "Unavailable"}</strong>
            </div>
            <div>
              <span>Provider Authorization</span>
              <strong>Awaiting Globetek / Trustonic</strong>
            </div>
            <div>
              <span>Last Verified Device State</span>
              <strong>{selected.latest_heartbeat?.applied_state || "Device status unavailable"}</strong>
            </div>
            <div>
              <span>Control Mode</span>
              <strong>{manualMode ? "Manual (No auto-locks)" : "Assisted"}</strong>
            </div>
          </div>

          {owner && api?.setManualControlMode && (
            <div className="financing-notice u-flex-between" role="status">
              <label className="check u-m-0">
                <input
                  type="checkbox"
                  checked={manualMode}
                  disabled={busy}
                  onChange={async (e) => {
                    const next = e.target.checked;
                    setBusy(true);
                    setError("");
                    try {
                      const saved = await api.setManualControlMode!(next);
                      setManualMode(saved);
                      setFeedback(saved ? "Manual control mode enabled — overdue EMIs will NOT auto-trigger locks." : "Manual control mode disabled (real restrictions still require official provider auth).");
                    } catch (err) {
                      setError(errorMessage(err));
                    } finally {
                      setBusy(false);
                    }
                  }}
                />
                Manual Control Mode (overdue installments do not auto-trigger restrictions)
              </label>
            </div>
          )}

          {confirmAction && (
            <div className="financing-alert" role="alertdialog" aria-label="Confirm device request">
              <div>
                <strong>Confirm request: {ACTION_LABELS[confirmAction]}</strong>
                <p className="u-my-1">
                  Customer: {selected.customer_name} · Device: {selected.model} (•••• {selected.serial_tail}) · Reason: {reason || DEFAULT_REASONS[confirmAction] || "(enter reason above)"}
                </p>
                <small>
                  {confirmAction === "ring_phone"
                    ? "Plays a loud alarm-stream ringtone + vibration on the enrolled phone (auto-stops after 60s, user can tap Stop)."
                    : confirmAction === "stop_ring"
                      ? "Stops the active ring alert on the enrolled phone."
                      : confirmAction === "locate_device"
                        ? "Requests the phone's current GPS/network location for recovery."
                        : "Dispatches this command to the enrolled Device Owner handset. Emergency calls (112/100/108), dialer, SMS, and UPI stay accessible."}
                </small>
                <div className="financing-hero-actions u-mt-2">
                  <button
                    type="button"
                    className="primary"
                    disabled={busy || (reason.trim().length < 3 && !DEFAULT_REASONS[confirmAction])}
                    onClick={() => {
                      const act = confirmAction;
                      setConfirmAction(null);
                      void runAction(act);
                    }}
                  >
                    Confirm &amp; send command
                  </button>
                  <button type="button" className="outline" onClick={() => setConfirmAction(null)}>
                    Cancel
                  </button>
                </div>
              </div>
            </div>
          )}

          {owner ? (
            <>
              {/* Quick 2nd-Device Activation QR & Ring controls */}
              <div className="financing-grid">
                <div className="financing-card">
                  <h3>Quick Pair 2nd Device (Scan QR in APK)</h3>
                  <p className="u-m-0">
                    Open the EMIGuard Android APK → tap <strong>Scan QR Code from Admin Web</strong>. No manual UUID typing needed.
                  </p>
                  <div className="financing-hero-actions">
                    <button
                      type="button"
                      className="primary"
                      disabled={busy}
                      onClick={() => void issueQuickDeviceQr(selected.loan)}
                    >
                      <QrCode size={15} />
                      {deviceQrToken[selected.loan] ? "Regenerate activation QR" : "Show activation QR"}
                    </button>
                    {deviceQrToken[selected.loan] && (
                      <button
                        type="button"
                        className="outline"
                        onClick={() => {
                          const compact = `EMIGUARD:ACT:1:${selected.loan}:${deviceQrToken[selected.loan]}`;
                          void navigator.clipboard?.writeText(compact);
                          setFeedback("Compact activation code copied to clipboard.");
                        }}
                      >
                        <Copy size={15} />
                        Copy code
                      </button>
                    )}
                  </div>
                  {deviceQrToken[selected.loan] && (
                    <div className="qr-box u-mt-2">
                      <QrCodeSvg
                        value={JSON.stringify({
                          agreement_id: selected.loan,
                          enrollment_token: deviceQrToken[selected.loan],
                        })}
                        size={196}
                        label="Device activation QR code for EMIGuard APK scanner"
                      />
                      <small>Agreement {selected.loan.slice(0, 8)} · Scan directly from the Android app</small>
                    </div>
                  )}
                </div>

                <div className="financing-card">
                  <h3>Instant Phone Ring &amp; Test Controls</h3>
                  <p className="u-m-0">
                    Ring the enrolled phone loudly (alarm stream + vibrate) or prepare demo test locks.
                  </p>
                  <div className="financing-buttons">
                    <button
                      type="button"
                      className="primary"
                      disabled={busy}
                      onClick={() => void runAction("ring_phone")}
                    >
                      <Volume2 size={15} />
                      Ring phone
                    </button>
                    <button
                      type="button"
                      className="outline"
                      disabled={busy}
                      onClick={() => void runAction("stop_ring")}
                    >
                      <VolumeX size={15} />
                      Stop ringing
                    </button>
                    <button
                      type="button"
                      className="primary"
                      disabled={busy || selected.compliance_state === "RELEASED_COMPLETED"}
                      onClick={() => void runAction("restore_access")}
                    >
                      Unlock / Restore now
                    </button>
                  </div>
                  {!api && (
                    <div className="financing-hero-actions u-mt-2">
                      <button
                        type="button"
                        className="outline"
                        disabled={busy || selected.dpd >= 60 && selected.has_full_advance_notice}
                        onClick={simulateDemoReadyToLock}
                      >
                        Demo: Simulate 65 DPD + Notices (unlock lock buttons)
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <div className="financing-grid">
                <div className="financing-card">
                  <h3>1. Log formal notice / reminder</h3>
                  <label>
                    Notice type
                    <select
                      value={noticeType}
                      onChange={(e) => setNoticeType(e.target.value as DeviceNoticeType)}
                    >
                      <option value="reminder">{NOTICE_LABELS.reminder}</option>
                      <option value="partial_notice">{NOTICE_LABELS.partial_notice}</option>
                      <option value="full_advance_notice">{NOTICE_LABELS.full_advance_notice}</option>
                    </select>
                  </label>
                  <label>
                    Channel
                    <select
                      value={channel}
                      onChange={(e) => setChannel(e.target.value as DeviceNoticeChannel)}
                    >
                      <option value="sms">SMS</option>
                      <option value="email">Email</option>
                      <option value="in_app">In-app</option>
                      <option value="written">Written / receipt</option>
                    </select>
                  </label>
                  <label>
                    Summary / delivery reference
                    <input
                      required
                      minLength={3}
                      maxLength={500}
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="e.g. Sent overdue reminder ref #1042"
                    />
                  </label>
                  <div className="financing-hero-actions">
                    <button type="button" onClick={() => void submitNotice()} className="primary" disabled={busy}>
                      Log notice
                    </button>
                    <button
                      type="button"
                      className="outline"
                      disabled={busy || !istOpen}
                      onClick={() => void sendAutomatedReminder()}
                    >
                      Queue reminder (8 AM–7 PM IST)
                    </button>
                  </div>
                  {!istOpen && (
                    <small>Outside 8:00 AM – 7:00 PM IST contact window; automated reminders are paused.</small>
                  )}
                </div>

                <div className="financing-card">
                  <h3>2. Issue compliant lock / unlock command</h3>
                  <label>
                    Reason / audit note
                    <input
                      minLength={3}
                      maxLength={500}
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      placeholder="Required for lock/release (auto-filled for ring & unlock)"
                    />
                  </label>
                  <div className="financing-buttons">
                    <div>
                      <button
                        type="button"
                        className="outline"
                        disabled={busy || Boolean(partialDisabledReason)}
                        onClick={() => setConfirmAction("request_partial_restriction")}
                      >
                        Partial lock
                      </button>
                      {partialDisabledReason && <small>{partialDisabledReason}</small>}
                    </div>
                    <div>
                      <button
                        type="button"
                        className="outline"
                        disabled={busy || Boolean(fullDisabledReason)}
                        onClick={() => setConfirmAction("request_full_restriction")}
                      >
                        Full lock
                      </button>
                      {fullDisabledReason && <small>{fullDisabledReason}</small>}
                    </div>
                    <div>
                      <button
                        type="button"
                        className="primary"
                        disabled={busy || selected.compliance_state === "RELEASED_COMPLETED"}
                        onClick={() => setConfirmAction("restore_access")}
                      >
                        Restore access (Unlock)
                      </button>
                    </div>
                    <div ref={releaseRef} tabIndex={-1} aria-label="Release device from EMI management">
                      <button
                        type="button"
                        className="outline"
                        disabled={busy || Boolean(releaseDisabledReason)}
                        onClick={() => setConfirmAction("release_permanently")}
                      >
                        Request permanent release
                      </button>
                      <small>Release frees the phone from EMI management once the device confirms it.</small>
                      {releaseDisabledReason && <small>{releaseDisabledReason}</small>}
                    </div>
                  </div>
                </div>
              </div>
            </>
          ) : (
            <p className="empty">Only the verified shop owner can log notices or issue device control commands.</p>
          )}

          <div className="financing-grid">
            <div>
              <h3>Recent notices ({selected.notices.length})</h3>
              {selected.notices.length ? (
                <ul className="financing-log">
                  {selected.notices.map((n) => (
                    <li key={n.id}>
                      <strong>{NOTICE_LABELS[n.notice_type]}</strong> ({n.channel}) · {date(n.sent_at, true)}
                      <small>{n.note}</small>
                    </li>
                  ))}
                </ul>
              ) : (
                <small>No notices recorded yet.</small>
              )}
            </div>
            <div>
              <h3>Command history ({selected.commands.length})</h3>
              {selected.commands.length ? (
                <ul className="financing-log">
                  {selected.commands.map((c) => (
                    <li key={c.id}>
                      <strong>{ACTION_LABELS[c.action]}</strong> · {c.status} · {date(c.requested_at, true)}
                      <small>{c.reason}</small>
                    </li>
                  ))}
                </ul>
              ) : (
                <small>No device commands issued yet.</small>
              )}
            </div>
          </div>
        </section>
      )}

      {!embedded && <section className="panel">
        <div className="financing-panel-title">
          <h2>Financed devices</h2>
          <p>Select an agreement to log formal notices, send IST-guarded reminders, or issue DPC commands.</p>
        </div>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>Device</th>
                <th>Customer</th>
                <th>Outstanding</th>
                <th>DPD</th>
                <th>State</th>
                <th>Policy / Heartbeat</th>
                <th>Unlock SLA</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {visible.slice(0, visibleCount).map((item) => {
                const stateCode = item.compliance_state || "UNCONFIRMED";
                const stateClass =
                  stateCode === "RELEASED_COMPLETED"
                    ? "st-released"
                    : stateCode === "PARTIAL_RESTRICTED" ||
                        stateCode === "FULL_RESTRICTED" ||
                        stateCode === "UNLOCK_PENDING"
                      ? "st-restricted"
                      : stateCode === "REMINDER_ONLY" || stateCode.startsWith("NOTICE_")
                        ? "st-reminder"
                        : "st-active";
                return (
                  <tr key={item.loan} className={selectedId === item.loan ? "financing-selected" : ""}>
                    <td>
                      <strong>{item.brand ? `${item.brand} ` : ""}{item.model}</strong>
                      <small>
                        S/N ••••{item.serial_tail}
                        {item.imei1_tail ? ` · IMEI1 ••••${item.imei1_tail}` : ""}
                        {item.imei2_tail ? ` · IMEI2 ••••${item.imei2_tail}` : ""}
                        {` · ${item.branch}`}
                      </small>
                    </td>
                    <td>{item.customer_name}</td>
                    <td>{money(item.balance)}</td>
                    <td>{item.dpd}</td>
                    <td>
                      <span className={`financing-state-pill ${stateClass}`}>
                        {stateCode}
                      </span>
                      <small>{item.eligible_stage === "released" && stateCode !== "RELEASED_COMPLETED" ? "Release unconfirmed" : STAGE_LABELS[item.eligible_stage]}</small>
                    </td>
                    <td>
                      <strong>Requested · {TIER_LABELS[item.active_tier]}</strong>
                      <small>
                        {item.latest_heartbeat
                          ? `${item.latest_heartbeat.network_type}${item.latest_heartbeat.battery_pct != null ? ` · ${item.latest_heartbeat.battery_pct}%` : ""}`
                          : item.dpc_status
                            ? item.dpc_status.enrollment_mode
                            : "No heartbeat"}
                      </small>
                    </td>
                    <td>
                      {item.pending_command?.sla_due_at
                        ? formatSla(item.pending_command.sla_due_at, nowMs)
                        : "—"}
                    </td>
                    <td>
                      <div className="financing-row-actions">
                        <button
                          type="button"
                          className="link"
                          onClick={() => {
                            setSelectedId(item.loan);
                            setError("");
                            setFeedback("");
                          }}
                        >
                          Manage
                        </button>
                        {loans.find((loan) => loan.id === item.loan) && (
                          <button
                            type="button"
                            className="link"
                            onClick={() =>
                              onOpenAgreement(loans.find((loan) => loan.id === item.loan)!)
                            }
                          >
                            View agreement
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!loading && !visible.length && <p className="empty">No financed devices match this filter.</p>}
        </div>
        {visible.length > visibleCount && (
          <div className="financing-more">
            <small>Showing {visibleCount} of {visible.length} financed devices</small>
            <button
              type="button"
              className="outline"
              onClick={() => setVisibleCount((n) => n + 20)}
            >
              Show more
            </button>
          </div>
        )}
      </section>}
    </div>
  );
}
