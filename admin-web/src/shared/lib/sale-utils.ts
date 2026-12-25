export function customerInvitationPayload(code: string): string {
  if (!/^[a-f0-9]{64}$/.test(code)) throw new Error("Invalid customer invitation");
  return "EMIGUARD:CUSTOMER:1:" + code;
}

export type EnrollmentStatus =
  | "pending_scan"
  | "qr_generated"
  | "device_enrolled"
  | "verified"
  | "failed_or_skipped_with_reason";

export const ENROLLMENT_LABELS: Record<EnrollmentStatus, string> = {
  pending_scan: "Pending Scan",
  qr_generated: "QR Generated",
  device_enrolled: "Device Enrolled",
  verified: "Verified",
  failed_or_skipped_with_reason: "Skipped / Failed",
};

/**
 * Normalizes Indian phone strings (+91, 0091, leading 0, spaces, hyphens) to 10 digits.
 * Returns "" if the input does not contain a valid 10-digit mobile number.
 */
export function normalizeIndianPhone(raw: string): string {
  let digits = raw.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  else if (digits.length === 13 && digits.startsWith("091")) digits = digits.slice(3);
  else if (digits.length === 14 && digits.startsWith("0091")) digits = digits.slice(4);
  else if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  return /^[0-9]{10}$/.test(digits) ? digits : "";
}

/**
 * Standard 15-digit IMEI check using the Luhn mod-10 checksum algorithm.
 */
export function isValidImeiLuhn(raw: string): boolean {
  const imei = raw.trim();
  if (!/^[0-9]{15}$/.test(imei)) return false;
  let sum = 0;
  for (let i = 0; i < 15; i++) {
    let digit = imei.charCodeAt(i) - 48;
    if (i % 2 === 1) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
  }
  return sum % 10 === 0;
}

export type ParsedDeviceScan = {
  brand?: string;
  model?: string;
  serial?: string;
  imei1?: string;
  imei2?: string;
  registrationRef?: string;
};

/**
 * Parses QR / barcode scanner outputs into structured device details.
 * Supports EMIGuard registration QR, JSON payloads, semicolon/pipe key-value labels,
 * raw 15-digit IMEI barcodes, and raw alphanumeric serial barcodes.
 */
export function parseDeviceScanPayload(raw: string): ParsedDeviceScan {
  const text = raw.trim();
  if (!text) return {};

  const regPrefix = "EMIGUARD:REG:1:";
  if (text.startsWith(regPrefix)) {
    const id = text.slice(regPrefix.length).trim().toLowerCase();
    if (/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id)) {
      return { registrationRef: id };
    }
  }

  if (text.startsWith("{") && text.endsWith("}")) {
    try {
      const obj = JSON.parse(text) as Record<string, unknown>;
      return {
        brand: typeof obj.brand === "string" ? obj.brand.trim() : undefined,
        model: typeof obj.model === "string" ? obj.model.trim() : undefined,
        serial: typeof obj.serial === "string" ? obj.serial.trim().toUpperCase() : undefined,
        imei1:
          typeof obj.imei1 === "string"
            ? obj.imei1.replace(/\D/g, "")
            : typeof obj.imei === "string"
              ? obj.imei.replace(/\D/g, "")
              : undefined,
        imei2: typeof obj.imei2 === "string" ? obj.imei2.replace(/\D/g, "") : undefined,
      };
    } catch {
      // Fall through to text parsing
    }
  }

  if (/[=:]/.test(text)) {
    const result: ParsedDeviceScan = {};
    const parts = text.split(/[;|\n]+/);
    for (const part of parts) {
      const match = part.match(/^\s*([A-Za-z0-9_ -]+?)\s*[:=]\s*(.+?)\s*$/);
      if (!match) continue;
      const key = match[1].toLowerCase().replace(/[^a-z0-9]/g, "");
      const value = match[2].trim();
      if (key === "brand" || key === "make") result.brand = value;
      else if (key === "model" || key === "device") result.model = value;
      else if (key === "sn" || key === "serial" || key === "serialno") result.serial = value.toUpperCase();
      else if (key === "imei" || key === "imei1") result.imei1 = value.replace(/\D/g, "");
      else if (key === "imei2") result.imei2 = value.replace(/\D/g, "");
    }
    if (Object.keys(result).length > 0) return result;
  }

  const digitsOnly = text.replace(/\D/g, "");
  if (digitsOnly.length === 15 && text.replace(/[\s-]/g, "") === digitsOnly) {
    return { imei1: digitsOnly };
  }

  if (/^[A-Za-z0-9-]{5,50}$/.test(text)) {
    return { serial: text.toUpperCase() };
  }
  return {};
}

/**
 * Formats an INTERNAL registration/draft reference code only.
 * WARNING: Never treat this reference as a customer account-linking credential,
 * Android Device Owner enrollment proof, or commercial financing authorization.
 */
export function buildEnrollmentReferenceCode(sessionRef: string): string {
  return `EMIGUARD:ENROLL:1:${sessionRef}`;
}

export type QrPayloadClassification =
  | "device_registration_reference"
  | "internal_enrollment_reference"
  | "customer_account_link"
  | "customer_app_invitation"
  | "managed_test_provisioning"
  | "unknown";

/**
 * Distinguishes the exact purpose of an EMIGuard QR payload so clients never confuse
 * an internal draft reference with a customer account-linking link or provisioning JSON.
 */
export function parseQrPayloadKind(raw: string): QrPayloadClassification {
  const text = raw.trim();
  if (!text) return "unknown";
  if (/^EMIGUARD:CUSTOMER:1:[a-f0-9]{64}$/.test(text)) return "customer_app_invitation";
  if (text.startsWith("EMIGUARD:REG:1:")) return "device_registration_reference";
  if (text.startsWith("EMIGUARD:ENROLL:1:")) return "internal_enrollment_reference";
  if (/^https?:\/\/.+#.*loan=.+&token=.+/i.test(text)) return "customer_account_link";
  if (text.startsWith("{") && text.endsWith("}")) {
    try {
      const obj = JSON.parse(text) as Record<string, unknown>;
      if (
        typeof obj["android.app.extra.PROVISIONING_DEVICE_ADMIN_COMPONENT_NAME"] === "string" &&
        typeof obj["android.app.extra.PROVISIONING_DEVICE_ADMIN_PACKAGE_DOWNLOAD_LOCATION"] === "string"
      ) {
        return "managed_test_provisioning";
      }
    } catch {
      return "unknown";
    }
  }
  return "unknown";
}

/**
 * Builds the post-save customer portal link using a URL hash fragment (#loan=...&token=...)
 * so tokens are never sent in HTTP query strings, Referer headers, or server logs.
 */
export function buildCustomerLinkUrl(
  origin: string,
  basePath: string,
  loanId: string,
  token: string,
): string {
  const cleanOrigin = origin.trim().replace(/\/+$/, "");
  const cleanBase = "/" + basePath.replace(/^\/+|\/+$/g, "") + "/";
  const normalizedBase = cleanBase === "//" ? "/" : cleanBase;
  return `${cleanOrigin}${normalizedBase}customer-web/#loan=${encodeURIComponent(loanId)}&token=${encodeURIComponent(token)}`;
}

export function isValidHttpsUrl(raw: string): boolean {
  return /^https:\/\/[A-Za-z0-9.-]+(?::[0-9]+)?\/.+/.test(raw.trim());
}

export function isValidApiBaseUrl(raw: string): boolean {
  return /^https:\/\/[A-Za-z0-9.-]+(?::[0-9]+)?\/?$/.test(raw.trim());
}

export function isValidApkSha256(raw: string): boolean {
  return /^[A-Za-z0-9_-]{43}$/.test(raw.trim());
}

export type ProvisioningConfig = {
  apkDownloadUrl: string;
  apkSha256: string;
  apiBaseUrl: string;
  loanId?: string;
  enrollmentToken?: string;
  enrollmentReference?: string;
};

/**
 * Builds an Android Enterprise Device Owner QR JSON payload when shop defaults are configured.
 * Returns null if required HTTPS APK URL or 43-char URL-safe Base64 checksum is missing/invalid.
 */
export function buildProvisioningPayload(
  config: ProvisioningConfig,
): Record<string, unknown> | null {
  const apkUrl = config.apkDownloadUrl.trim();
  const checksum = config.apkSha256.trim();
  const apiBase = config.apiBaseUrl.trim().replace(/\/+$/, "");
  if (!isValidHttpsUrl(apkUrl) || !isValidApkSha256(checksum)) return null;

  const payload: Record<string, unknown> = {
    "android.app.extra.PROVISIONING_DEVICE_ADMIN_COMPONENT_NAME":
      "in.emiguard.portal/.EmiguardDeviceAdminReceiver",
    "android.app.extra.PROVISIONING_DEVICE_ADMIN_PACKAGE_DOWNLOAD_LOCATION": apkUrl,
    "android.app.extra.PROVISIONING_DEVICE_ADMIN_PACKAGE_CHECKSUM": checksum,
    "android.app.extra.PROVISIONING_LEAVE_ALL_SYSTEM_APPS_ENABLED": true,
    "android.app.extra.PROVISIONING_SKIP_ENCRYPTION": false,
  };

  if (config.loanId && config.enrollmentToken && isValidApiBaseUrl(apiBase)) {
    payload["android.app.extra.PROVISIONING_ADMIN_EXTRAS_BUNDLE"] = {
      loan_id: config.loanId,
      enrollment_token: config.enrollmentToken,
      api_base_url: apiBase,
      ...(config.enrollmentReference ? { enrollment_ref: config.enrollmentReference } : {}),
    };
  }
  return payload;
}

export function canTransitionEnrollment(
  from: EnrollmentStatus,
  to: EnrollmentStatus,
): boolean {
  if (from === to) return true;
  const allowed: Record<EnrollmentStatus, EnrollmentStatus[]> = {
    pending_scan: ["qr_generated", "failed_or_skipped_with_reason"],
    qr_generated: ["device_enrolled", "verified", "failed_or_skipped_with_reason"],
    device_enrolled: ["verified", "qr_generated", "failed_or_skipped_with_reason"],
    verified: ["verified"],
    failed_or_skipped_with_reason: ["qr_generated", "pending_scan"],
  };
  return allowed[from].includes(to);
}

/**
 * Manual UI enrollment updates must NEVER forge technical verification ('verified').
 * Only confirmed device telemetry may mark an agreement as Verified.
 */
export const MANUAL_ENROLLMENT_STATUS_OPTIONS: Array<{
  value: Exclude<EnrollmentStatus, "verified">;
  label: string;
}> = [
  { value: "pending_scan", label: "Not enrolled" },
  { value: "qr_generated", label: "Invitation issued" },
  { value: "device_enrolled", label: "Verification pending" },
  { value: "failed_or_skipped_with_reason", label: "Enrollment failed / skipped" },
];

export type EnrollmentLifecycleKey =
  | "not_enrolled"
  | "invitation_issued"
  | "awaiting_activation"
  | "activation_in_progress"
  | "verification_pending"
  | "verified"
  | "enrollment_failed"
  | "invitation_expired"
  | "released";

export type EnrollmentLifecycleInfo = {
  key: EnrollmentLifecycleKey;
  label: string;
  tone: "neutral" | "info" | "warning" | "success" | "danger";
  summary: string;
  step: 1 | 2 | 3 | 4;
  needsQr: boolean;
};

export function deriveEnrollmentLifecycle(input: {
  enrollmentStatus?: string | null;
  hasActiveToken?: boolean | null;
  tokenExpiresAt?: string | null;
  hasHeartbeat?: boolean | null;
  complianceState?: string | null;
  nowMs?: number;
}): EnrollmentLifecycleInfo {
  const now = input.nowMs ?? Date.now();
  const status = String(input.enrollmentStatus || "pending_scan");
  const expiresMs = input.tokenExpiresAt ? Date.parse(input.tokenExpiresAt) : NaN;
  const tokenExpired = Number.isFinite(expiresMs) && expiresMs <= now;
  const isConfirmedReleased =
    input.complianceState === "RELEASED_COMPLETED";

  if (isConfirmedReleased) {
    return {
      key: "released",
      label: "Released",
      tone: "success",
      summary: "Device released and management policies cleared.",
      step: 4,
      needsQr: false,
    };
  }

  if (status === "failed_or_skipped_with_reason") {
    return {
      key: "enrollment_failed",
      label: "Enrollment failed",
      tone: "danger",
      summary: "Activation did not complete. Issue a new QR when ready.",
      step: 1,
      needsQr: true,
    };
  }

  if (status === "verified" && input.hasHeartbeat !== false) {
    return {
      key: "verified",
      label: "Verified",
      tone: "success",
      summary: "Device check-in confirmed. No new QR needed.",
      step: 4,
      needsQr: false,
    };
  }

  if (status === "verified" && input.hasHeartbeat === false) {
    return {
      key: "verification_pending",
      label: "Verification pending",
      tone: "warning",
      summary: "Marked enrolled; awaiting first device check-in to verify.",
      step: 3,
      needsQr: false,
    };
  }

  if (status === "device_enrolled") {
    return input.hasHeartbeat
      ? {
          key: "activation_in_progress",
          label: "Activation in progress",
          tone: "info",
          summary: "App connected; finishing device verification.",
          step: 3,
          needsQr: false,
        }
      : {
          key: "verification_pending",
          label: "Verification pending",
          tone: "warning",
          summary: "Awaiting confirmation from the EMIGuard Android app.",
          step: 3,
          needsQr: false,
        };
  }

  if (tokenExpired && status === "qr_generated") {
    return {
      key: "invitation_expired",
      label: "Invitation expired",
      tone: "warning",
      summary: "Previous QR expired. Issue a fresh invitation to continue.",
      step: 1,
      needsQr: true,
    };
  }

  if (status === "qr_generated") {
    if (input.hasActiveToken) {
      return {
        key: "awaiting_activation",
        label: "Awaiting activation",
        tone: "info",
        summary: "Invitation active. Scan the QR in the EMIGuard Android app.",
        step: 2,
        needsQr: false,
      };
    }
    return {
      key: "invitation_issued",
      label: "Invitation issued",
      tone: "info",
      summary: "Enrollment not started yet. Show or regenerate QR to pair.",
      step: 2,
      needsQr: true,
    };
  }

  return {
    key: "not_enrolled",
    label: "Not enrolled",
    tone: "neutral",
    summary: "Enrollment not started.",
    step: 1,
    needsQr: true,
  };
}

export function maskCredential(raw: string, visibleTail = 4): string {
  const clean = raw.trim();
  if (!clean) return "—";
  if (clean.length <= visibleTail) return "•".repeat(clean.length);
  return `${"•".repeat(Math.min(12, clean.length - visibleTail))}${clean.slice(-visibleTail)}`;
}

export type NormalizedCommandStatus =
  | "requested"
  | "authorized"
  | "queued"
  | "delivered"
  | "executing"
  | "user_interaction_required"
  | "authorization_required"
  | "executed"
  | "verified"
  | "device_offline"
  | "pending"
  | "acknowledged"
  | "completed"
  | "failed"
  | "expired"
  | "unsupported"
  | "cancelled";

export const COMMAND_STATUS_LABELS: Record<NormalizedCommandStatus, string> = {
  requested: "Requested",
  authorized: "Authorized",
  queued: "Queued",
  delivered: "Delivered",
  executing: "Executing",
  user_interaction_required: "Awaiting device user approval",
  authorization_required: "Authorization required",
  executed: "Executed (Unverified)",
  verified: "Verified",
  device_offline: "Device Offline",
  pending: "Pending",
  acknowledged: "Acknowledged",
  completed: "Completed",
  failed: "Failed",
  expired: "Expired",
  unsupported: "Unsupported",
  cancelled: "Cancelled",
};

export function normalizeCommandStatus(
  rawStatus: string | null | undefined,
  opts?: { hasAck?: boolean; expired?: boolean; lifecycleState?: string | null },
): NormalizedCommandStatus {
  const ls = String(opts?.lifecycleState || rawStatus || "").trim().toLowerCase();
  if (opts?.expired && ["requested", "authorized", "queued", "delivered", "executing", "user_interaction_required", "device_offline", "pending"].includes(ls)) return "expired";
  if (ls === "verified") return "verified";
  if (ls === "executed") return "executed";
  if (ls === "executing") return "executing";
  if (ls === "user_interaction_required") return "user_interaction_required";
  if (ls === "authorization_required") return "authorization_required";
  if (ls === "delivered") return "delivered";
  if (ls === "device_offline") return "device_offline";
  if (ls === "unsupported") return "unsupported";
  if (ls === "authorized") return "authorized";
  if (ls === "queued") return opts?.lifecycleState ? "queued" : "requested";
  if (ls === "requested") return "requested";
  if (ls === "completed" || ls === "acked" || ls === "confirmed") return "completed";
  if (ls === "cancelled" || ls === "canceled" || ls === "dismissed") return "cancelled";
  if (ls === "failed" || ls === "error") return "failed";
  if (ls === "expired" || opts?.expired) return "expired";
  if (ls === "acknowledged" || opts?.hasAck) return "acknowledged";
  return "pending";
}

export type DeviceAvailabilityInfo = {
  state: "online" | "stale" | "offline";
  label: string;
  ageMinutes: number | null;
};

export function deriveDeviceAvailability(
  lastCheckinAt: string | null | undefined,
  nowMs = Date.now(),
): DeviceAvailabilityInfo {
  if (!lastCheckinAt) return { state: "offline", label: "Offline (never checked in)", ageMinutes: null };
  const ts = Date.parse(lastCheckinAt);
  if (!Number.isFinite(ts)) return { state: "offline", label: "Offline", ageMinutes: null };
  const ageMin = Math.max(0, Math.round((nowMs - ts) / 60000));
  if (ageMin <= 5) return { state: "online", label: "Online", ageMinutes: ageMin };
  if (ageMin <= 60) return { state: "stale", label: `Stale (${ageMin}m ago)`, ageMinutes: ageMin };
  return { state: "offline", label: `Offline (${Math.round(ageMin / 60)}h ago)`, ageMinutes: ageMin };
}

export type FinancialBreakdown = {
  salePrice: number;
  downPayment: number;
  processingFee: number;
  financedPrincipal: number;
  totalRepayment: number;
  interestTotal: number;
  paidTotal: number;
  outstanding: number;
  overdueAmount: number;
  dueTodayAmount: number;
  progressPct: number;
};

/**
 * Fixed-precision integer-paise financial breakdown distinguishing
 * financed principal, disclosed fees, interest, and total repayment.
 */
export function computeFinancialBreakdown(loan: {
  price?: number;
  deposit?: number;
  fee?: number;
  total?: number;
  paid?: number;
  balance?: number;
  late?: number;
  due?: number;
}): FinancialBreakdown {
  const salePrice = Math.round(Number(loan.price || 0));
  const downPayment = Math.round(Number(loan.deposit || 0));
  const processingFee = Math.round(Number(loan.fee || 0));
  const financedPrincipal = Math.max(0, salePrice - downPayment);
  const totalRepayment = Math.round(Number(loan.total || 0));
  const interestTotal = Math.max(0, totalRepayment - financedPrincipal - processingFee);
  const paidTotal = Math.round(Number(loan.paid || 0));
  const outstanding = Math.max(0, Math.round(Number(loan.balance ?? totalRepayment - paidTotal)));
  const overdueAmount = Math.max(0, Math.round(Number(loan.late || 0)));
  const dueTodayAmount = Math.max(0, Math.round(Number(loan.due || 0)));
  const progressPct =
    totalRepayment > 0
      ? Math.max(0, Math.min(100, Math.round((paidTotal / totalRepayment) * 100)))
      : 100;

  return {
    salePrice,
    downPayment,
    processingFee,
    financedPrincipal,
    totalRepayment,
    interestTotal,
    paidTotal,
    outstanding,
    overdueAmount,
    dueTodayAmount,
    progressPct,
  };
}

// ---- Independent Agreement / Release / Inventory Lifecycle Architecture ----

export type FinancialAgreementState =
  | "unknown"
  | "draft"
  | "active"
  | "overdue"
  | "disputed"
  | "settled"
  | "cancelled"
  | "voided"
  | "archived";

export const FINANCIAL_STATE_LABELS: Record<FinancialAgreementState, string> = {
  unknown: "Balance unavailable",
  draft: "Draft",
  active: "Active",
  overdue: "Overdue",
  disputed: "Disputed",
  settled: "Settled",
  cancelled: "Cancelled",
  voided: "Voided",
  archived: "Archived",
};

export function deriveFinancialState(loan: {
  archived_at?: string | null;
  voided_at?: string | null;
  cancelled_at?: string | null;
  onHold?: boolean;
  balance?: number;
  status?: string;
}): FinancialAgreementState {
  if (loan.archived_at) return "archived";
  if (loan.voided_at) return "voided";
  if (loan.cancelled_at) return "cancelled";
  if (loan.onHold) return "disputed";
  if (loan.balance == null || !Number.isFinite(loan.balance)) return "unknown";
  if (loan.balance <= 0) return "settled";
  if (loan.status === "Overdue") return "overdue";
  return "active";
}

export type DeviceReleaseState =
  | "not_requested"
  | "requested"
  | "pending"
  | "processing"
  | "confirmed"
  | "failed";

export const RELEASE_STATE_LABELS: Record<DeviceReleaseState, string> = {
  not_requested: "Not requested",
  requested: "Release requested",
  pending: "Release pending",
  processing: "Processing",
  confirmed: "Release confirmed",
  failed: "Release failed",
};

export type InventoryState =
  | "available"
  | "reserved"
  | "assigned"
  | "returned"
  | "under_inspection"
  | "archived";

export const INVENTORY_STATE_LABELS: Record<InventoryState, string> = {
  available: "Available",
  reserved: "Reserved",
  assigned: "Assigned",
  returned: "Returned",
  under_inspection: "Under inspection",
  archived: "Archived",
};

export type VoidEligibilityResult = {
  eligible: boolean;
  hasPayments: boolean;
  hasOpenDisputes: boolean;
  hasActiveEnrollment: boolean;
  releasePendingRequired: boolean;
  alreadyVoided: boolean;
  blockers: string[];
};

export function evaluateVoidEligibility(input: {
  paidTotal: number;
  openDisputesCount: number;
  enrollmentStatus?: string | null;
  hasActiveToken?: boolean;
  releaseConfirmed?: boolean;
  alreadyVoided?: boolean;
}): VoidEligibilityResult {
  const paid = Math.round(Number(input.paidTotal || 0));
  const hasPayments = paid !== 0;
  const hasOpenDisputes = Number(input.openDisputesCount || 0) > 0;
  const alreadyVoided = Boolean(input.alreadyVoided);
  const hasActiveEnrollment =
    input.enrollmentStatus === "device_enrolled" ||
    input.enrollmentStatus === "verified" ||
    Boolean(input.hasActiveToken);
  const releasePendingRequired = hasActiveEnrollment && !input.releaseConfirmed;

  const blockers: string[] = [];
  if (alreadyVoided) blockers.push("Agreement is already voided.");
  if (hasPayments) blockers.push("Reverse or refund all collected payments first (net paid must be ₹0).");
  if (hasOpenDisputes) blockers.push("Resolve open disputes before voiding.");

  return {
    eligible: blockers.length === 0,
    hasPayments,
    hasOpenDisputes,
    hasActiveEnrollment,
    releasePendingRequired,
    alreadyVoided,
    blockers,
  };
}

const INV_FLAG_KEY = "emiguard-inventory-integration-v1";

export function readInventoryIntegrationSetting(): boolean {
  try {
    const val = localStorage.getItem(INV_FLAG_KEY);
    if (val === "false") return false;
    return true;
  } catch {
    return true;
  }
}

export function writeInventoryIntegrationSetting(enabled: boolean): void {
  try {
    localStorage.setItem(INV_FLAG_KEY, enabled ? "true" : "false");
  } catch {
    // ignore storage quota errors
  }
}



// Read-only schedule guidance. This never authorizes a device command.
export function paymentGuidance(loan: {
  voided_at?: string | null; cancelled_at?: string | null; return_closed_at?: string | null;
  onHold?: boolean; administrativeHold?: boolean; incorrectAgreement?: boolean;
  balance?: number; graceUntil?: string | null;
  plan?: {day: string; amount: number; remaining: number}[];
}, today: string): string {
  if (loan.voided_at || loan.cancelled_at || loan.return_closed_at || loan.incorrectAgreement)
    return "Closed or incorrect agreement · Review access restoration and release";
  if (loan.onHold || loan.administrativeHold) return "On hold · Review access restoration";
  const rows = loan.plan ?? [];
  if (loan.balance == null || !Number.isSafeInteger(loan.balance) || !rows.length)
    return "Schedule unavailable · Review required";
  const next = rows.find(row => row.remaining > 0);
  if (loan.balance === 0 && !next)
    return "Settled · Check release confirmation";
  if (!next || loan.balance <= 0 || rows.reduce((n,row) => n + row.remaining,0) !== loan.balance)
    return "Balance mismatch · Review required";
  const prefix = next.remaining < next.amount ? "Part paid · " : "";
  if (next.day > today) return prefix + "Upcoming EMI";
  if (next.day === today) return prefix + "Due today";
  if (loan.graceUntil && today <= loan.graceUntil) return prefix + "Grace period";
  const days = (Date.parse(today) - Date.parse(next.day)) / 86400000;
  if (!Number.isInteger(days) || days < 1) return "Schedule unavailable · Review required";
  return prefix + days + " days overdue · " + (days < 30 ? "Reminders only" : "Review required");
}
