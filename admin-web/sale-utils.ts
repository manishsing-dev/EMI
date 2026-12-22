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
  | "managed_test_provisioning"
  | "unknown";

/**
 * Distinguishes the exact purpose of an EMIGuard QR payload so clients never confuse
 * an internal draft reference with a customer account-linking link or provisioning JSON.
 */
export function parseQrPayloadKind(raw: string): QrPayloadClassification {
  const text = raw.trim();
  if (!text) return "unknown";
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
