import { configuredBackendOrigin } from "../../../shared/lib/backend-config";
import { RestorePanel } from "./restoration";
import { CorporateFleetPermissionReview } from "../../corporate/components/CorporateFleetPermissionReview";
import { CommandHistory } from "./command-history";
import { connect as connectHosted } from "../../../shared/lib/hosted";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { BottomSheet, TabPanel, Tabs } from "../../../design-system";
import {
  Smartphone,
  ChevronRight,
  LockKeyhole,
  ShieldCheck,
  RefreshCw,
  QrCode,

  Download,
  AlertTriangle,
  Volume2,
  VolumeX,
  Copy,
  MapPin,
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
} from "../../../shared/types/model";
import { money } from "../../../shared/components/charts";
import { csvCell, formatDateTimeIST } from "../../../design-system/utilities/format";
import { buildPdfBlob, downloadBlob } from "../../../shared/lib/pdf";
import { QrCodeSvg } from "../../../shared/components/qr-code";
import {
  COMMAND_STATUS_LABELS,
  isValidApiBaseUrl,
  isValidHttpsUrl,
  normalizeCommandStatus,
} from "../../../shared/lib/sale-utils";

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
  request_partial_restriction: "Company asset partial lock",
  request_full_restriction: "Company asset full lock",
  release_permanently: "Company asset permanent release",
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
  partial: "30–59 DPD · Review required",
  full: "60+ DPD · Review required",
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
  const code =
    err && typeof err === "object" && "code" in err
      ? String((err as { code: unknown }).code)
      : "";
  const message =
    err && typeof err === "object" && "message" in err
      ? String((err as { message: unknown }).message)
      : "";
  const lower = message.toLowerCase();
  if (code === "refresh_token_not_found" || code === "invalid_grant" || lower.includes("jwt expired") || lower.includes("session_not_found")) {
    return "Session expired. Sign in again to continue.";
  }
  if (lower.includes("device credential expired") || lower.includes("pairing invitation expired")) {
    return "Enrollment credential expired. Regenerate a new pairing QR in the Device tab.";
  }
  if (lower.includes("device credential revoked")) {
    return "Enrollment credential was revoked. Re-enroll the device only after review.";
  }
  if (code === "42501" || lower.includes("forbidden")) {
    return "Permission denied. Check your role and authenticator verification (your session stays active).";
  }
  if (code === "0A000" || code === "PGRST202" || code === "42883" || lower.includes("currently unavailable")) {
    return "Capability unavailable in this environment or backend version.";
  }
  if (lower.includes("no recent verified") || lower.includes("offline")) {
    return "Device appears offline or has no check-in in the last 30 minutes.";
  }
  if (lower.includes("30+") || lower.includes("60+") || lower.includes("notice") || lower.includes("dispute") || lower.includes("ineligible")) {
    return `Eligibility conditions not satisfied: ${message}`;
  }
  if (code === "22023") {
    return message ? `Command rejected / validation failed: ${message}` : "Agreement validation failed. Review the fields and retry.";
  }
  if (lower.includes("failed to fetch") || lower.includes("networkerror")) {
    return "Synchronization failed — could not reach the server. Check your connection and retry.";
  }
  return message || "Action blocked. Check compliance rules, role permissions, and connection.";
}

function isIstContactWindow(nowMs: number): boolean {
  const ist = new Date(nowMs + 5.5 * 3600000);
  const hour = ist.getUTCHours();
  return hour >= 8 && hour < 19;
}

function DeviceDetailsPresentation({ sheet, open, close, children }: { sheet: boolean; open: boolean; close: () => void; children: ReactNode }) {
  return sheet ? <BottomSheet open={open} onClose={close} title="Device actions" className="device-action-sheet">{children}</BottomSheet> : <>{children}</>;
}

type DeviceFinancingProps = {
  initialLoan?: string;
  embedded?: boolean;
  compact?: boolean;
  focusRelease?: boolean;
  revision: number;
  workspace: Workspace;
  loans: Row[];
  today: string;
  branch: string;
  search: string;
  onOpenAgreement: (loan: Row) => void;
  onOpenFullControls?: () => void;
  onOpenReleaseWizard?: () => void;
};

export function DeviceFinancing(props: DeviceFinancingProps) {
  const scope = JSON.stringify([props.workspace.shop, props.workspace.user, props.workspace.role, props.branch]);
  return <ScopedDeviceFinancing key={scope} {...props} />;
}

function ScopedDeviceFinancing({
  initialLoan = "",
  embedded = false,
  compact = false,
  focusRelease = false,
  revision,
  workspace,
  loans,
  today,
  branch,
  search,
  onOpenAgreement,
  onOpenFullControls,
  onOpenReleaseWizard,
}: DeviceFinancingProps) {
  const fullMode = !embedded && !compact;
  type DeviceWorkspaceTab = "fleet" | "provisioning" | "compliance";
  const [workspaceTab, setWorkspaceTab] = useState<DeviceWorkspaceTab>("fleet");
  const workspaceTabsId = useId();
  const api = workspace.deviceFinancing;
  const owner = workspace.role === "owner";
  const [rows, setRows] = useState<DeviceFinancingRow[]>([]);
  const [slaRows, setSlaRows] = useState<DeviceSlaEvent[]>([]);
  const [auditRows, setAuditRows] = useState<ComplianceAuditLog[]>([]);
  const [loading, setLoading] = useState(Boolean(api));
  const [shopCorporateMdm, setShopCorporateMdm] = useState(false);
  useEffect(() => {
    if (!api || !workspace.shop) {
      setShopCorporateMdm(false);
      return;
    }
    const sb = connectHosted();
    if (!sb) return;
    let cancelled = false;
    void (async () => {
      try {
        const { data } = await sb
          .from("shops")
          .select("management_mode")
          .eq("id", workspace.shop)
          .maybeSingle();
        if (!cancelled) setShopCorporateMdm(data?.management_mode === "corporate_mdm");
      } catch {
        // Keep build-time profile fallback if metadata lookup fails.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [api, workspace.shop]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [selectedId, setSelectedId] = useState(initialLoan);
  const [mobile, setMobile] = useState(() => typeof window !== "undefined" && window.matchMedia("(max-width: 768px)").matches);
  const [sheetOpen, setSheetOpen] = useState(Boolean(initialLoan && !compact));
  const useSheet = mobile && !embedded && !focusRelease;
  useEffect(() => { if (!useSheet) setSheetOpen(false); }, [useSheet]);
  useEffect(() => {
    const query = window.matchMedia("(max-width: 768px)");
    const onChange = (event: MediaQueryListEvent) => setMobile(event.matches);
    if (query.addEventListener) { query.addEventListener("change", onChange); return () => query.removeEventListener("change", onChange); }
    query.addListener(onChange); return () => query.removeListener(onChange);
  }, []);
  const [visibleCount, setVisibleCount] = useState(12);
  const detailRef = useRef<HTMLElement>(null);
  const releaseRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (focusRelease && !loading && releaseRef.current) {
      releaseRef.current.focus({ preventScroll: true });
      releaseRef.current.scrollIntoView({ block: "center" });
    }
  }, [focusRelease, loading]);
  useEffect(() => {
    if (compact && initialLoan) setSelectedId(initialLoan);
  }, [compact, initialLoan]);
  const [apkUrl, setApkUrl] = useState("");
  const [checksum, setChecksum] = useState("");
  const [apiBaseUrl, setApiBaseUrl] = useState(
    () => configuredBackendOrigin(),
  );
  const [qrLoanId, setQrLoanId] = useState("");
  const [enrollmentToken, setEnrollmentToken] = useState("");
  const [noticeType, setNoticeType] = useState<DeviceNoticeType>("reminder");
  const [channel, setChannel] = useState<DeviceNoticeChannel>("sms");
  const [note, setNote] = useState("");
  const [reason, setReason] = useState("");
  const [manualMode, setManualMode] = useState(true);
  const [confirmAction, setConfirmAction] = useState<DeviceControlAction | null>(null);
  const openDetails = (id: string) => {
    setSelectedId(id);
    setSheetOpen(Boolean(id) && useSheet);
    setConfirmAction(null);
    setReason("");
    setError("");
    setFeedback("");
  };
  const closeDetails = () => {
    if (busy) return;
    setConfirmAction(null);
    setSheetOpen(false);
    if (!compact || !useSheet) setSelectedId("");
  };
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
      if (compact) {
        const [nextRows, nextManual] = await Promise.all([
          api.overview(),
          api.getManualControlMode ? api.getManualControlMode().catch(() => true) : Promise.resolve(true),
        ]);
        setRows(nextRows);
        setSlaRows([]);
        setAuditRows([]);
        setManualMode(nextManual);
        return;
      }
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
  }, [api, workspace.shop, revision, today, compact]);

  useEffect(() => {
    if (workspace.compliance && owner && !compact) {
      workspace.compliance.loadShop().then(
        (s) => {
          if (s.apkDownloadUrl) setApkUrl(s.apkDownloadUrl);
          if (s.apkSha256) setChecksum(s.apkSha256);
          if (s.apiBaseUrl) setApiBaseUrl(s.apiBaseUrl);
        },
        () => {},
      );
    }
  }, [workspace.compliance, owner, compact]);

  useEffect(() => {
    if (selectedId && !compact && !useSheet) {
      detailRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [selectedId, compact, useSheet]);

  const query = compact ? "" : search.trim().toLowerCase();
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
    const blocked = actionAvailability(action);
    if (blocked) { setError(blocked); return; }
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
      setFeedback(api ? `${ACTION_LABELS[action]} request submitted. Awaiting device confirmation.` : "Demo request created.");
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
      const msg = err && typeof err === "object" && "message" in err ? String((err as { message: unknown }).message) : "";
      if (msg.toLowerCase().includes("pending command not found")) {
        await reload();
        setFeedback("That command was already completed or expired. View refreshed.");
      } else {
        setError(errorMessage(err));
      }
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
    setFeedback("Simulated 65 DPD and two notices. Device restrictions remain unavailable.");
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
      if (!api) {
        throw new Error("Device enrollment backend is unavailable in this environment.");
      }
      const token = await api.issueEnrollmentToken(qrLoanId);
      setEnrollmentToken(token);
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
        .map((val) => csvCell(typeof val === "number" ? val : String(val)))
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

  const stagingProfile = import.meta.env.VITE_EMIGUARD_PROFILE === "staging";
  const corporateMdmProfile =
    import.meta.env.VITE_EMIGUARD_PROFILE === "corporate_mdm" || shopCorporateMdm;
  function actionAvailability(action: DeviceControlAction): string {
    if (!selected) return "Select a device.";
    if (selected.compliance_state === "RELEASED_COMPLETED") return "Device confirmed release.";
    if (!api) {
      if (action === "locate_device") return "Foreground location requests require a connected backend.";
      if (action === "ring_phone") return "Remote ringing requires a connected backend.";
    }
    if (action === "request_partial_restriction" || action === "request_full_restriction") {
      if (corporateMdmProfile) {
        if (!api) return "Connect backend to issue corporate device lock commands.";
        return "";
      }
      if (selected.on_hold) return "Restrictions are blocked while a dispute is open.";
      if (selected.balance <= 0) return "Agreement is fully paid.";
      if (action === "request_partial_restriction") {
        if (selected.dpd < 30) return "Partial restrictions require 30+ days past due.";
        if (!selected.has_partial_notice) return "Record a formal partial default notice first.";
      } else {
        if (selected.dpd < 60) return "Full restrictions require 60+ days past due.";
        if (!selected.has_full_advance_notice) return "Record a matured 7-day advance notice first.";
      }
      if (!api || !stagingProfile) return "Provider approval and verification are required.";
    }
    if (action === "stop_ring" || action === "restore_access") {
      return "";
    }
    if (action === "ring_phone" || action === "locate_device") {
      if (corporateMdmProfile) {
        return "";
      }
      const heartbeatAt = Date.parse(selected.latest_heartbeat?.recorded_at ?? "");
      if (!Number.isFinite(heartbeatAt) || heartbeatAt > nowMs || nowMs - heartbeatAt > 30 * 60 * 1000) {
        return "Device has no recent verified check-in. Ask the customer to open the app or use the recovery options.";
      }
    }
    return "";
  }

  const partialDisabledReason = actionAvailability("request_partial_restriction");
  const fullDisabledReason = actionAvailability("request_full_restriction");

  const releaseDisabledReason = !selected
    ? ""
    : selected.compliance_state === "RELEASED_COMPLETED"
      ? "Device confirmed release."
      : selected.pending_command?.action === "release_permanently"
      ? "Release pending device confirmation."
      : !corporateMdmProfile && selected.balance > 0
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
    <div className={`financing-center${compact ? " is-compact" : ""}`}>
      {compact && (
        <div className="financing-compact-header">
          <div>
            <span className="dashboard-eyebrow">DEVICE MANAGEMENT</span>
            <h2>Quick controls</h2>
            <small className="financing-compact-mode">
              {api ? "Connected control service" : "Local simulation"}
            </small>
          </div>
          <label className="financing-compact-device">
            <span>Device</span>
            <select
              aria-label="Select a device"
              value={selectedId}
              onChange={(event) => {
                openDetails(event.target.value);
              }}
            >
              <option value="">Select a device</option>
              {visible.map((item) => (
                <option key={item.loan} value={item.loan}>
                  {item.customer_name} · {item.model}
                </option>
              ))}
            </select>
          </label>
          {useSheet && selected && <button type="button" className="primary device-actions-trigger"
            onClick={() => setSheetOpen(true)}>Device actions</button>}
          <button type="button" className="link" onClick={onOpenFullControls}>Full controls</button>
        </div>
      )}
      {fullMode && <>
        <div className="fleet-toolbar">
          <span className="financing-status">{corporateMdmProfile ? "Safety Guard MDM" : api ? "RBI-2026 rules active" : "Local simulation"}</span>
          <button type="button" className="outline fleet-refresh" disabled={loading || busy} onClick={() => void reload()}>
            <RefreshCw size={15} /> Refresh
          </button>
        </div>
        <Tabs<DeviceWorkspaceTab> id={workspaceTabsId} label="Device workspace sections"
          active={workspaceTab} onChange={(next) => {
            if (busy) return;
            setWorkspaceTab(next);
            setSheetOpen(false);
            setConfirmAction(null);
          }} className="fleet-tabs"
          items={[
            {key:"fleet",label:"Fleet"},
            {key:"provisioning",label:"Provisioning"},
            {key:"compliance",label:"Compliance"},
          ]} />
        {workspaceTab === "provisioning" && (
          <TabPanel tabsId={workspaceTabsId} tabKey="provisioning" active className="fleet-tab-panel">
        <section className="panel financing-qr-panel">
          <h3>Android setup</h3>
          <p>QR provisioning for an authorized factory-reset device.</p>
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
          <details className="fleet-provision-help">
            <summary>Technical setup notes</summary>
            <p>Lab test command (spare wiped phone):{" "}
              <code>adb shell dpm set-device-owner in.emiguard.portal/.EmiguardDeviceAdminReceiver</code>
            </p>
            <p>Compute APK file SHA-256 checksum with <code>node scripts/compute-apk-checksum.mjs path/to/EMIGuard.apk</code>.</p>
          </details>
        </section>
      
          </TabPanel>
        )}
        {workspaceTab === "compliance" && (
          <TabPanel tabsId={workspaceTabsId} tabKey="compliance" active className="fleet-tab-panel">
      <div className="fleet-compliance-intro">
        <h2>Compliance &amp; audit</h2>
        <p>{corporateMdmProfile ? "Company asset policies and verified device state." : "Device Owner controls with RBI-2026 guardrails; no third-party lock SaaS."}</p>
      </div>

      <section className="financing-rules">
        <ShieldCheck size={18} aria-hidden="true" />
        <p>
          {corporateMdmProfile ? (
            <>
              <strong>Company asset controls</strong> · Select any device below to apply Partial lock,
              Full lock, Unlock, Ring, Live location, or Lost/Recovered mode. Actions wake enrolled devices via push.
            </>
          ) : (
            <>
              <strong>Customer assistance</strong> · The customer controls local ringing and one-time
              location sharing from Support on their phone. This console cannot request coordinates.
              Device restrictions require 30+/60+ DPD and formal notices. A payment status never confirms device execution.
            </>
          )}
        </p>
        <div className="financing-hero-actions">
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
        </div>
      </section>

      {corporateMdmProfile ? (
        <div className="financing-kpis">
          <div><span>Total devices</span><strong>{visible.length}</strong></div>
          <div>
            <span>Recent check-in</span>
            <strong>
              {visible.filter((r) => {
                const ts = Date.parse(r.latest_heartbeat?.recorded_at ?? "");
                return Number.isFinite(ts) && nowMs - ts >= -60_000 && nowMs - ts <= 1_800_000;
              }).length}
            </strong>
          </div>
          <div>
            <span>Locked / Restricted</span>
            <strong>
              {visible.filter((r) =>
                r.latest_heartbeat?.applied_state === "PARTIAL_RESTRICTED" ||
                r.latest_heartbeat?.applied_state === "FULL_RESTRICTED",
              ).length}
            </strong>
          </div>
          <div>
            <span>Unlocked</span>
            <strong>
              {visible.filter((r) => r.latest_heartbeat?.applied_state === "ACTIVE_UNRESTRICTED").length}
            </strong>
          </div>
          <div>
            <span>Released</span>
            <strong>{visible.filter((r) => r.compliance_state === "RELEASED_COMPLETED").length}</strong>
          </div>
        </div>
      ) : (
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
      )}

      {!corporateMdmProfile && slaRows.length > 0 && (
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


          </TabPanel>
        )}
      </>}
      {embedded && loading && <p role="status">Loading device status…</p>}
      {embedded && !loading && !selected && !error && <p className="empty">No eligible device record is linked to this sale.</p>}
      {compact && loading && <p role="status">Loading device controls…</p>}
      {compact && !loading && !selected && !error && <p className="empty">No eligible device is available in this branch.</p>}
      {!(useSheet && sheetOpen && selected) && error && <div className="financing-alert" role="alert">{error}</div>}
      {!(useSheet && sheetOpen && selected) && feedback && <div className="financing-notice financing-pending" role="status">{feedback}</div>}

      {selected && (!fullMode || workspaceTab === "fleet") && (
        <DeviceDetailsPresentation sheet={useSheet} open={sheetOpen} close={closeDetails}>
        <section ref={detailRef} className={embedded ? "financing-detail is-embedded" : "panel financing-detail"}>
          {!embedded && (
            <div className="row financing-detail-head">
              <div className="financing-detail-copy">
                <h2>{selected.model} · {selected.customer_name}</h2>
                <small>
                  {selected.branch} · Balance {money(selected.balance)} · {selected.dpd} DPD ·{" "}
                  {selected.compliance_state || "Unconfirmed"}
                  {selected.handover_signed ? " · Handover signed" : " · Handover pending"}
                </small>
              </div>
              <div className="financing-hero-actions">
                {loans.find((loan) => loan.id === selected.loan) && (
                  <button
                    type="button"
                    className="outline"
                    onClick={() => { if (useSheet) setSheetOpen(false); onOpenAgreement(loans.find((loan) => loan.id === selected.loan)!); }}
                  >
                    Open agreement
                  </button>
                )}
                {!useSheet && <button type="button" className="outline" onClick={closeDetails}>
                  Close details
                </button>}
              </div>
            </div>
          )}

          {useSheet && error && <div className="financing-alert" role="alert">{error}</div>}
          {useSheet && feedback && <div className="financing-notice financing-pending" role="status">{feedback}</div>}
          {owner && (
            <div className="quick-control-strip">
              <div className="quick-control-strip-head">
                <strong>Device controls{selected.is_qa_fixture ? " · QA FIXTURE" : ""}</strong>
                <small>
                  {TIER_LABELS[selected.active_tier]} · {selected.dpd} DPD
                  {selected.is_qa_fixture && (selected.qa_simulated_dpd ?? 0) > 0 ? ` (simulated ${selected.qa_simulated_dpd} DPD)` : ""}
                </small>
              </div>
              {owner && api?.setQaFixtureMode && selected.is_qa_fixture === true && (
                <label className="check u-m-0">
                  <input
                    type="checkbox"
                    checked={(selected.qa_simulated_dpd ?? 0) >= 65}
                    disabled={busy}
                    onChange={async (e) => {
                      const next = e.target.checked;
                      setBusy(true);
                      setError("");
                      setFeedback("");
                      try {
                        await api.setQaFixtureMode!(selected.loan, next, next ? 65 : 0);
                        await reload();
                        setFeedback(next ? "Spare-Phone QA Mode enabled (65 simulated DPD + fictional notices). Only affects this flagged QA fixture." : "Spare-Phone QA Mode disabled — reset to 0 simulated DPD.");
                      } catch (err) {
                        setError(errorMessage(err));
                      } finally {
                        setBusy(false);
                      }
                    }}
                  />
                  Spare-Phone QA Mode (fictional test phone only — instant 65 DPD + QA notices)
                </label>
              )}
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
                  disabled={busy || Boolean(actionAvailability("restore_access"))}
                  title={actionAvailability("restore_access")}
                  onClick={() => void runAction("restore_access")}
                >
                  <Unlock size={15} />
                  Unlock
                </button>
                <button
                  type="button"
                  className="primary"
                  disabled={busy || Boolean(actionAvailability("ring_phone"))}
                  title={actionAvailability("ring_phone")}
                  onClick={() => void runAction("ring_phone")}
                >
                  <Volume2 size={15} />
                  Ring phone
                </button>
                <button
                  type="button"
                  className="outline"
                  disabled={busy || Boolean(actionAvailability("stop_ring"))}
                  title={actionAvailability("stop_ring")}
                  onClick={() => void runAction("stop_ring")}
                >
                  <VolumeX size={15} />
                  Stop ring
                </button>
                <button
                  type="button"
                  className="outline"
                  disabled={busy || Boolean(actionAvailability("locate_device"))}
                  title={actionAvailability("locate_device")}
                  onClick={() => void runAction("locate_device")}
                >
                  <MapPin size={15} />
                  Live location
                </button>
              </div>
              {actionAvailability("restore_access") && <p className="device-gate-note">{actionAvailability("restore_access")}</p>}
              {(partialDisabledReason || fullDisabledReason) && (
                <div className="quick-control-strip-head">
                  <span className="device-gate-note">
                    {partialDisabledReason
                      ? (!api || !stagingProfile
                        ? `Commercial device restrictions are unavailable. ${partialDisabledReason}`
                        : `Partial lock paused: ${partialDisabledReason}`)
                      : `Full lock paused: ${fullDisabledReason}`}
                  </span>
                  {!api && (
                    <button
                      type="button"
                      className="link"
                      disabled={busy}
                      onClick={simulateDemoReadyToLock}
                    >
                      Enable 65 DPD test
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {confirmAction && (
            <div className="financing-alert" role="alertdialog" aria-label="Confirm device request">
              <div>
                <strong>Confirm: {ACTION_LABELS[confirmAction]}</strong>
                <p className="u-my-1">
                  {selected.customer_name} · {selected.model} (•••• {selected.serial_tail})
                </p>
                <small className="location-empty-note">
                  {confirmAction === "ring_phone"
                    ? "Plays a loud alarm ringtone + vibration on the enrolled phone (auto-stops after 30s)."
                    : confirmAction === "stop_ring"
                      ? "Stops the active ring alert on the enrolled phone."
                      : confirmAction === "locate_device"
                        ? "Sends a visible location-share request notification to the phone (foreground consent required; no background GPS)."
                        : "Dispatches this command to the enrolled Device Owner handset. Calls, SMS, emergency (112/100/108), and UPI stay accessible."}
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
                    Confirm &amp; send
                  </button>
                  <button type="button" className="outline" onClick={() => setConfirmAction(null)}>
                    Cancel
                  </button>
                </div>
              </div>
            </div>
          )}

          {selected.pending_command && (
            <div className="financing-pending">
              <div>
                <strong>
                  <LockKeyhole size={14} aria-hidden="true" /> Pending: {ACTION_LABELS[selected.pending_command.action]}
                  {selected.pending_command.sla_due_at
                    ? ` · ${formatSla(selected.pending_command.sla_due_at, nowMs)}`
                    : ""}
                </strong>
                <small>
                  {selected.pending_command.reason} ·{" "}
                  {api
                    ? "Awaiting confirmation from phone."
                    : "Local simulation — tap Simulate ACK to confirm."}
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
                    Simulate ACK
                  </button>
                )}
                {owner && (
                  <button
                    type="button"
                    className="outline"
                    disabled={busy}
                    onClick={() => void markComplete(selected.pending_command!.id, false)}
                  >
                    Dismiss
                  </button>
                )}
              </div>
            </div>
          )}

          {selected.latest_location && (
            <div className="financing-notice" role="status">
              <div>
                <strong>
                  <MapPin size={14} aria-hidden="true" /> Last reported location
                </strong>
                <small>
                  {selected.latest_location.lat.toFixed(6)}, {selected.latest_location.lng.toFixed(6)}
                  {selected.latest_location.accuracy_m != null
                    ? ` · ±${Math.round(selected.latest_location.accuracy_m)}m`
                    : ""}
                  {" · "}{selected.latest_location.source.toUpperCase()}
                  {" · "}{formatDateTimeIST(selected.latest_location.recorded_at)}
                </small>
              </div>
              <div className="financing-hero-actions">
                <a
                  className="outline"
                  href={`https://maps.google.com/?q=${selected.latest_location.lat},${selected.latest_location.lng}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Open in Maps
                </a>
              </div>
            </div>
          )}

          {owner && api && (
            <div className="financing-hero-actions">
              <button
                type="button"
                className="outline"
                disabled={busy}
                onClick={async () => {
                  const sb = connectHosted();
                  if (!sb) return;
                  setBusy(true);
                  setError("");
                  setFeedback("");
                  try {
                    const msg = reason.trim().length >= 5 ? reason.trim() : "Reported lost from Device Controls";
                    const { data: incidentId, error: rpcErr } = await sb.rpc("corporate_report_recovery_incident", {
                      p_shop: workspace.shop,
                      p_loan: selected.loan,
                      p_incident_type: "lost",
                      p_reason: msg,
                    });
                    if (rpcErr) throw rpcErr;
                    if (corporateMdmProfile) {
                      await api.issueCommand(selected.loan, "request_full_restriction", msg);
                    }
                    await reload();
                    setFeedback(
                      corporateMdmProfile
                        ? `Lost-device mode activated & pushed to phone (${String(incidentId).slice(0, 8)}).`
                        : `Lost-device recovery incident logged (${String(incidentId).slice(0, 8)}).`,
                    );
                  } catch (err) {
                    setError(errorMessage(err));
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <AlertTriangle size={15} />
                Report lost
              </button>
              <button
                type="button"
                className="outline"
                disabled={busy}
                onClick={async () => {
                  const sb = connectHosted();
                  if (!sb) return;
                  setBusy(true);
                  setError("");
                  setFeedback("");
                  try {
                    const { data: openRows } = await sb
                      .from("corporate_recovery_incidents")
                      .select("id")
                      .eq("shop", workspace.shop)
                      .eq("loan", selected.loan)
                      .eq("status", "open")
                      .order("reported_at", { ascending: false });
                    let resolvedCount = 0;
                    for (const row of openRows ?? []) {
                      const { error: rpcErr } = await sb.rpc("corporate_resolve_recovery_incident", {
                        p_shop: workspace.shop,
                        p_incident_id: row.id,
                        p_resolution_note: "Marked recovered from Device Controls",
                      });
                      if (rpcErr) throw rpcErr;
                      resolvedCount += 1;
                    }
                    if (corporateMdmProfile) {
                      await api.issueCommand(selected.loan, "restore_access", "Device marked recovered from Device Controls");
                    }
                    await reload();
                    setFeedback(
                      resolvedCount > 0
                        ? `Marked recovered (${resolvedCount} incident${resolvedCount === 1 ? "" : "s"} closed) & pushed unlock to phone.`
                        : corporateMdmProfile
                          ? "No open incident — pushed unlock & sync to clear Lost screen on phone."
                          : "No open recovery incident found for this device.",
                    );
                  } catch (err) {
                    setError(errorMessage(err));
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <ShieldCheck size={15} />
                Mark recovered
              </button>
            </div>
          )}

          <p className="location-empty-note">Background location sharing is disabled.</p>

          {owner && api?.permissionReview && shopCorporateMdm && !focusRelease && (
            <CorporateFleetPermissionReview
              shop={workspace.shop}
              loan={selected.loan}
              load={api.permissionReview}
              released={selected.compliance_state === "RELEASED_COMPLETED" || selected.dpc_status?.enrollment_mode === "released"}
            />
          )}

          <details className="device-more-details">
            <summary>Integration diagnostics</summary>
            <div className="compact-status-grid">
              <div><span>Backend</span><strong>{api ? (error ? "Last request failed" : "Connected") : "Demo"}</strong></div>
              <div><span>Provider authorization</span><strong>No approved Google DLC / OEM agreement</strong></div>
              <div><span>Enforcement mode</span><strong>{(() => {
                const st = selected.latest_heartbeat?.applied_state || "";
                if (!selected.latest_heartbeat) return "Unconfirmed (no check-in)";
                if (st.startsWith("SIMULATED")) return "Simulated (no OS lock applied)";
                if (st.includes("FAILED") || st === "RESTORE_INCOMPLETE") return "Failed on handset";
                if (["PARTIAL_RESTRICTED", "FULL_RESTRICTED", "ACTIVE_UNRESTRICTED", "RELEASED_COMPLETED"].includes(st)) return "Physically reported (Device Owner)";
                return `Reported: ${st}`;
              })()}</strong></div>
              <div><span>Balance / DPD</span><strong>{money(selected.balance)} · {selected.dpd} DPD</strong></div>
              <div><span>Notice eligibility</span><strong>{selected.has_full_advance_notice ? "7-day full notice logged" : selected.has_partial_notice ? "Partial notice logged" : "No formal notice logged"}</strong></div>
              <div><span>Dispute status</span><strong>{selected.on_hold ? "Open hold — restrictions blocked" : "Clear"}</strong></div>
              <div><span>Credential status</span><strong>{selected.compliance_state === "RELEASED_COMPLETED" ? "Released (retired)" : selected.latest_heartbeat ? "Active (check-in verified)" : "Unverified / awaiting enrollment"}</strong></div>
              <div><span>Restriction availability</span><strong>{corporateMdmProfile ? "Enabled (corporate MDM)" : !api || !stagingProfile ? "Disabled (pending DLC/OEM authorization)" : partialDisabledReason ? `Blocked: ${partialDisabledReason}` : "Eligible for staging test"}</strong></div>
              <div><span>Customer app</span><strong>{selected.latest_heartbeat?.app_version || "No check-in"}</strong></div>
              <div><span>Last heartbeat / sync</span><strong>{selected.latest_heartbeat ? formatDateTimeIST(selected.latest_heartbeat.recorded_at) : "No authenticated check-in"}</strong>{selected.latest_heartbeat && !(nowMs - Date.parse(selected.latest_heartbeat.recorded_at) >= -60_000 && nowMs - Date.parse(selected.latest_heartbeat.recorded_at) <= 1_800_000) && <small className="device-gate-note"> · Stale (&gt;30 min or clock skew)</small>}</div>
              <div><span>Pending operation</span><strong>{selected.pending_command ? `${ACTION_LABELS[selected.pending_command.action]} (Pending)` : "None reported"}</strong></div>
              <div><span>Release</span><strong>{selected.compliance_state === "RELEASED_COMPLETED" ? "Device confirmed" : "Unconfirmed"}</strong></div>
              <div><span>Phone permissions</span><strong>Check Support on the customer phone</strong></div>
              <div><span>Push health</span><strong>See Integrations</strong></div>
            </div>
          </details>

          <div className="compact-status-grid">
            <div>
              <span>Connection</span>
              <strong>{!selected.latest_heartbeat ? "No check-in" :
                nowMs - Date.parse(selected.latest_heartbeat.recorded_at) >= -60_000 &&
                nowMs - Date.parse(selected.latest_heartbeat.recorded_at) <= 1_800_000 ?
                "Recent check-in" : "Stale or invalid check-in"}</strong>
              <small>Current connection unconfirmed. Missing reports cannot prove reset or removal.</small>
            </div>
            <div>
              <span>Verified state</span>
              <strong>{selected.latest_heartbeat?.applied_state || selected.compliance_state || "Unconfirmed"}</strong>
            </div>
            <div>
              <span>Battery / Network</span>
              <strong>
                {selected.latest_heartbeat
                  ? `${selected.latest_heartbeat.battery_pct != null ? `${selected.latest_heartbeat.battery_pct}%` : "—"} · ${selected.latest_heartbeat.network_type}`
                  : "—"}
              </strong>
            </div>
            <div>
              <span>Control mode</span>
              <strong>{manualMode ? "Manual" : "Assisted"}</strong>
            </div>
          </div>

          <details className="device-more-details" open={focusRelease || undefined}>
            <summary>Notices, release &amp; command history</summary>
            <div className="device-more-body">
              {owner && api?.setManualControlMode && (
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
                        setFeedback(saved ? "Manual mode enabled — no auto-locks." : "Manual mode disabled.");
                      } catch (err) {
                        setError(errorMessage(err));
                      } finally {
                        setBusy(false);
                      }
                    }}
                  />
                  Manual control mode (overdue EMIs do not auto-lock)
                </label>
              )}

              {owner && api?.restore && <RestorePanel key={"restore-"+selected.loan} item={selected} load={api.restore} />}

              {!embedded && owner && (
                <div className="financing-card">
                  <h3>Pair 2nd device (Scan QR in APK)</h3>
                  <p className="location-empty-note u-m-0">
                    Open the EMIGuard Android APK and tap <strong>Scan QR Code from Admin Web</strong>.
                  </p>
                  <div className="financing-hero-actions">
                    <button
                      type="button"
                      className="primary"
                      disabled={busy}
                      onClick={() => void issueQuickDeviceQr(selected.loan)}
                    >
                      <QrCode size={15} />
                      {deviceQrToken[selected.loan] ? "Regenerate QR" : "Show activation QR"}
                    </button>
                    {deviceQrToken[selected.loan] && (
                      <button
                        type="button"
                        className="outline"
                        onClick={() => {
                          const compact = `EMIGUARD:ACT:1:${selected.loan}:${deviceQrToken[selected.loan]}`;
                          void navigator.clipboard?.writeText(compact);
                          setFeedback("Compact activation code copied.");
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
                    </div>
                  )}
                </div>
              )}

              {owner ? (
                <div className="financing-grid">
                  <div className="financing-card">
                    <h3>Log notice / reminder</h3>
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
                      Note / reference
                      <input
                        required
                        minLength={3}
                        maxLength={500}
                        value={note}
                        onChange={(e) => setNote(e.target.value)}
                        placeholder="e.g. Sent reminder ref #1042"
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
                        Queue reminder
                      </button>
                    </div>
                  </div>

                  <div className="financing-card" ref={releaseRef} tabIndex={-1} aria-label="Permanent release and audit note">
                    <h3>Release device &amp; audit note</h3>
                    <label>
                      Reason / audit note (optional for ring/unlock)
                      <input
                        minLength={3}
                        maxLength={500}
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        placeholder="Enter reason for lock or release"
                      />
                    </label>
                    {onOpenReleaseWizard ? (
                      <button
                        type="button"
                        className="primary"
                        onClick={onOpenReleaseWizard}
                      >
                        Open 6-stage release wizard
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="outline"
                        disabled={busy || Boolean(releaseDisabledReason)}
                        onClick={() => setConfirmAction("release_permanently")}
                      >
                        Release device permanently
                      </button>
                    )}
                    <span className="location-empty-note">
                      {releaseDisabledReason || "Removes EMI management after the phone confirms."}
                    </span>
                  </div>
                </div>
              ) : (
                <p className="empty">Only the shop owner can log notices or issue commands.</p>
              )}

              {api && <CommandHistory key={selected.loan} loan={selected.loan} load={api.commandHistory} loading={loading} />}

              <div className="financing-grid">
                <div>
                  <h3>Recent notices ({selected.notices.length})</h3>
                  {selected.notices.length ? (
                    <ul className="financing-log">
                      {selected.notices.map((n) => (
                        <li key={n.id}>
                          <strong>{NOTICE_LABELS[n.notice_type]}</strong> ({n.channel}) · {formatDateTimeIST(n.sent_at)}
                          <small>{n.note}</small>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="location-empty-note u-m-0">No notices recorded yet.</p>
                  )}
                </div>
                {!api && (
                  <div>
                    <h3>Command history ({selected.commands.length})</h3>
                    {selected.commands.length ? (
                      <ul className="financing-log">
                        {selected.commands.map((c) => {
                          const norm = normalizeCommandStatus(c.status);
                          return (
                            <li key={c.id}>
                              <strong>{ACTION_LABELS[c.action]}</strong> ·{" "}
                              <span className={`cmd-status-chip st-${norm}`}>{COMMAND_STATUS_LABELS[norm]}</span>{" "}
                              · {formatDateTimeIST(c.requested_at)}
                              <small>{c.reason}</small>
                            </li>
                          );
                        })}
                      </ul>
                    ) : (
                      <p className="location-empty-note u-m-0">No device commands issued yet.</p>
                    )}
                  </div>
                )}
              </div>
            </div>
          </details>
        </section>
        </DeviceDetailsPresentation>
      )}

      {fullMode && workspaceTab === "fleet" && (
        <TabPanel tabsId={workspaceTabsId} tabKey="fleet" active className="fleet-tab-panel">
          <div className="fleet-summary" role="region" aria-label="Device fleet summary">
            <div><span>Devices</span><strong className="ds-numeric">{visible.length}</strong></div>
            <div><span>{corporateMdmProfile ? "Recent check-in" : "Active EMI"}</span><strong className="ds-numeric">{corporateMdmProfile ? visible.filter(r => { const ts = Date.parse(r.latest_heartbeat?.recorded_at ?? ""); return Number.isFinite(ts) && nowMs - ts >= -60_000 && nowMs - ts <= 1_800_000; }).length : counts.current + counts.dpd1to29 + counts.dpd30to59 + counts.dpd60plus}</strong></div>
            <div><span>{corporateMdmProfile ? "Released" : "Past due"}</span><strong className="ds-numeric" data-attention={!corporateMdmProfile && counts.dpd1to29 + counts.dpd30to59 + counts.dpd60plus > 0}>{corporateMdmProfile ? visible.filter(r => r.compliance_state === "RELEASED_COMPLETED").length : counts.dpd1to29 + counts.dpd30to59 + counts.dpd60plus}</strong></div>
          </div>
          <section className="panel fleet-directory">
        <div className="financing-panel-title">
          <h2>{corporateMdmProfile ? "Company devices" : "Financed devices"}</h2>
          <p>Tap a device for actions.</p>
        </div>
        {mobile ? (
          <div className="fleet-mobile-list">
            {visible.slice(0, visibleCount).map((item) => {
              const state = (item.compliance_state || "UNCONFIRMED").toLowerCase().replaceAll("_"," ");
              const stateTone = item.compliance_state === "RELEASED_COMPLETED" ? "success" :
                item.compliance_state === "PARTIAL_RESTRICTED" || item.compliance_state === "FULL_RESTRICTED" ? "warning" : "neutral";
              return <button key={item.loan} type="button" className="fleet-device-card"
                aria-label={`Manage ${item.model} for ${item.customer_name}`}
                onClick={() => openDetails(item.loan)}>
                <span className="fleet-device-thumb" aria-hidden="true"><Smartphone size={25} strokeWidth={1.6}/></span>
                <span className="fleet-device-info">
                  <strong>{item.brand ? `${item.brand} ` : ""}{item.model}</strong>
                  <small>{item.customer_name} · {item.branch}</small>
                  <span className="fleet-card-status" data-tone={stateTone}>{state}</span>
                  <span className="fleet-card-meta">
                    {!corporateMdmProfile && <span><small>Outstanding</small><strong>{money(item.balance)}</strong></span>}
                    <span><small>{corporateMdmProfile ? "Check-in" : "Past due"}</small><strong>{corporateMdmProfile ? (item.latest_heartbeat ? "Reported" : "No check-in") : `${item.dpd} DPD`}</strong></span>
                    <span><small>Serial</small><strong className="ds-mono">••••{item.serial_tail}</strong></span>
                  </span>
                </span>
                <ChevronRight size={16} aria-hidden="true" />
              </button>;
            })}
            {!loading && !visible.length && <p className="empty">No financed devices match this filter.</p>}
          </div>
        ) : <div className="scroll">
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
                            openDetails(item.loan);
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
        </div>}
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
          </section>
        </TabPanel>
      )}
    </div>
  );
}
