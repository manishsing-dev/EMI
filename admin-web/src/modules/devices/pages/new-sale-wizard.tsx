import { configuredBackendOrigin } from "../../../shared/lib/backend-config";
import { useEffect, useMemo, useRef, useState } from "react";
import "./new-sale-wizard.scss";
import {
  Camera,
  Check,
  CheckCircle2,
  Copy,
  QrCode,
  RefreshCw,
  Search,
  ShieldAlert,
  Smartphone,
  TriangleAlert,
  UserCheck,
  UserPlus,
} from "lucide-react";
import {
  sum,
  type CustomerLookupResult,
  type DeviceCheckResult,
  type Row,
  type Workspace,
} from "../../../shared/types/model";
import { money, date } from "../../../shared/components/charts";
import { parseHundredths } from "../../../shared/lib/money-input";
import { QrCodeSvg } from "../../../shared/components/qr-code";
import {
  ENROLLMENT_LABELS,
  buildEnrollmentReferenceCode,
  buildProvisioningPayload,
  canTransitionEnrollment,
  isValidImeiLuhn,
  normalizeIndianPhone,
  parseDeviceScanPayload,
  type EnrollmentStatus,
} from "../../../shared/lib/sale-utils";
import {
  INITIAL_GUARANTOR_DRAFT,
  SaleGuarantorSection,
  type SaleGuarantorDraft,
} from "../components/SaleGuarantorSection";

type WizardStep = 1 | 2 | 3 | 4;
type CustomerMode = "new" | "existing" | "update_profile";
type DeviceSource = "inventory" | "ad_hoc_sale";

export type RegistrationPrefill = {
  customerId: string;
  deviceId: string;
  reference: string;
};

type NewSaleWizardProps = {
  workspace: Workspace;
  customers: Row[];
  devices: Row[];
  loans: Row[];
  stock: Row[];
  branches: string[];
  defaultBranch: string;
  today: string;
  registration?: RegistrationPrefill;
  onCompleted: (result: {
    agreementId: string;
    saleType?: "cash" | "emi";
    enrollmentToken: string | null;
    enrollmentStatus: EnrollmentStatus;
    deviceSource: DeviceSource;
  }) => Promise<void>;
  onSaving: (value:boolean) => void;
  onCancel: () => void;
};

const STEP_TITLES: Array<{ step: WizardStep; label: string; shortLabel: string; description: string }> = [
  { step: 1, label: "Device User", shortLabel: "User", description: "Find an existing user or enter the new user's details." },
  { step: 2, label: "Device", shortLabel: "Device", description: "Choose a device from stock or capture its details." },
  { step: 3, label: "Enrollment QR", shortLabel: "QR", description: "Select the sale type and prepare device setup." },
  { step: 4, label: "Review & Save", shortLabel: "Review", description: "Confirm the sale, payment terms and customer acceptance." },
];

const ENROLLMENT_STATES: EnrollmentStatus[] = [
  "pending_scan",
  "qr_generated",
  "device_enrolled",
  "verified",
  "failed_or_skipped_with_reason",
];

function enrollmentPillClass(status: EnrollmentStatus): string {
  if (status === "verified" || status === "device_enrolled") return "st-released";
  if (status === "qr_generated") return "st-active";
  if (status === "failed_or_skipped_with_reason") return "st-reminder";
  return "st-restricted";
}

function makeShortRef(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID().slice(0, 13);
  }
  return Math.random().toString(36).slice(2, 14);
}

export function NewSaleWizard({
  workspace,
  customers,
  devices,
  loans,
  stock,
  branches,
  defaultBranch,
  today,
  registration,
  onCompleted,
  onSaving,
  onCancel,
}: NewSaleWizardProps) {
  const prefillCustomer = registration
    ? customers.find((c) => c.id === registration.customerId)
    : undefined;
  const prefillDevice = registration
    ? devices.find((d) => d.id === registration.deviceId)
    : undefined;

  const [step, setStep] = useState<WizardStep>(registration ? 3 : 1);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  // Step 1: Customer state
  const [phoneInput, setPhoneInput] = useState("");
  const [lookupBusy, setLookupBusy] = useState(false);
  const [lookupError, setLookupError] = useState("");
  const [lookupResult, setLookupResult] = useState<CustomerLookupResult | null>(null);
  const [customerMode, setCustomerMode] = useState<CustomerMode>(
    registration ? "existing" : "new",
  );
  const [customerId, setCustomerId] = useState<string | null>(
    registration?.customerId ?? null,
  );
  const [customerName, setCustomerName] = useState(prefillCustomer?.name ?? "");
  const [customerEmail, setCustomerEmail] = useState(prefillCustomer?.email ?? "");
  const [customerAddress, setCustomerAddress] = useState(prefillCustomer?.address ?? "");
  const [customerNotes, setCustomerNotes] = useState(prefillCustomer?.notes ?? "");
  const [customerConsent, setCustomerConsent] = useState(Boolean(registration));
  const [department, setDepartment] = useState("");
  const [photoPreview, setPhotoPreview] = useState("");
  const [hasSignature, setHasSignature] = useState(false);
  const sigCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingSigRef = useRef(false);

  // Step 2: Device state (auto-defaults to ad_hoc_sale if inventory is empty!)
  const [deviceSource, setDeviceSource] = useState<DeviceSource>(
    registration || stock.length > 0 ? "inventory" : "ad_hoc_sale",
  );
  const [selectedDeviceId, setSelectedDeviceId] = useState(
    registration?.deviceId ?? stock[0]?.id ?? "",
  );
  const [brand, setBrand] = useState(prefillDevice?.brand ?? "");
  const [model, setModel] = useState(prefillDevice?.model ?? "");
  const [serial, setSerial] = useState(prefillDevice?.serial ?? "");
  const [imei1, setImei1] = useState("");
  const [imei2, setImei2] = useState("");
  const [deviceBranch, setDeviceBranch] = useState(
    prefillDevice?.branch || defaultBranch || branches[0] || "",
  );
  const [scanText, setScanText] = useState("");
  const [scanMessage, setScanMessage] = useState("");
  const [cameraActive, setCameraActive] = useState(false);
  const [imeiOverride, setImeiOverride] = useState(false);
  const [imeiOverrideReason, setImeiOverrideReason] = useState("");
  const [deviceCheck, setDeviceCheck] = useState<DeviceCheckResult | null>(null);
  const [deviceCheckBusy, setDeviceCheckBusy] = useState(false);
  const [deviceCheckError, setDeviceCheckError] = useState("");
  const wizardRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const dialog = wizardRef.current?.closest("dialog");
    if (dialog) dialog.scrollTop = 0;
    const panel = wizardRef.current?.querySelector(".wizard-panel");
    if (panel) panel.scrollTop = 0;
  }, [step]);
  const videoRef = useRef<HTMLVideoElement>(null);

  // Step 3: Enrollment QR state (honestly starts at pending_scan until saved!)
  const [sessionRef] = useState(() => registration?.reference || makeShortRef());
  const [enrollmentStatus, setEnrollmentStatus] = useState<EnrollmentStatus>(
    registration ? "device_enrolled" : "pending_scan",
  );
  const [enrollmentNote, setEnrollmentNote] = useState("");
  const [issueToken, setIssueToken] = useState(Boolean(workspace.sales?.completeNewSale));
  const [copiedCode, setCopiedCode] = useState(false);
  const [shopProv, setShopProv] = useState({
    apkDownloadUrl: "",
    apkSha256: "",
    apiBaseUrl: configuredBackendOrigin(),
  });

  useEffect(() => {
    if (!workspace.compliance || workspace.role !== "owner") return;
    let active = true;
    workspace.compliance.loadShop().then(
      (s) => {
        if (!active) return;
        setShopProv({
          apkDownloadUrl: s.apkDownloadUrl || "",
          apkSha256: s.apkSha256 || "",
          apiBaseUrl: s.apiBaseUrl || configuredBackendOrigin(),
        });
      },
      () => {},
    );
    return () => {
      active = false;
    };
  }, [workspace.compliance, workspace.role, workspace.shop]);

  // Step 4: Terms & Quote state
  const [saleType, setSaleType] = useState<"emi" | "cash">("emi");
  const [price, setPrice] = useState("20000");
  const [discount, setDiscount] = useState("0");
  const [cashInitialPayment, setCashInitialPayment] = useState("20000");
  const [cashPaymentMode, setCashPaymentMode] = useState<"cash" | "upi" | "bank_transfer" | "card">("cash");
  const [cashPaymentRef, setCashPaymentRef] = useState("");
  const [guarantorDraft, setGuarantorDraft] = useState<SaleGuarantorDraft>(INITIAL_GUARANTOR_DRAFT);
  const [deposit, setDeposit] = useState("5000");
  const [fee, setFee] = useState("0");
  const [rate, setRate] = useState("12");
  const [method, setMethod] = useState<"Flat" | "Reducing">("Flat");
  const [months, setMonths] = useState("6");
  const [firstDue, setFirstDue] = useState(
    new Date(Date.parse(today) + 30 * 86400000).toISOString().slice(0, 10),
  );
  const [schedule, setSchedule] = useState<Row[]>([]);
  const [quoteBusy, setQuoteBusy] = useState(false);
  const [quoteError, setQuoteError] = useState("");
  const [signer, setSigner] = useState(prefillCustomer?.name ?? "");
  const [acceptSchedule, setAcceptSchedule] = useState(false);
  const [confirmHandover, setConfirmHandover] = useState(false);

  const normalizedPhone = useMemo(() => normalizeIndianPhone(phoneInput), [phoneInput]);
  const enrollmentCode = useMemo(
    () => buildEnrollmentReferenceCode(sessionRef),
    [sessionRef],
  );
  const selectedInventoryDevice = useMemo(
    () => stock.find((d) => d.id === selectedDeviceId) ?? prefillDevice,
    [stock, selectedDeviceId, prefillDevice],
  );

  // Perform customer mobile lookup (hosted RPC or local demo array)
  async function runCustomerLookup(raw: string) {
    const clean = normalizeIndianPhone(raw);
    if (!clean) {
      setLookupResult(null);
      setLookupError("");
      return;
    }
    setLookupBusy(true);
    setLookupError("");
    try {
      if (workspace.sales?.lookupCustomer) {
        const res = await workspace.sales.lookupCustomer(raw);
        setLookupResult(res);
        if (res.found && res.id) {
          setCustomerId(res.id);
          setCustomerMode("existing");
          setCustomerName(res.name || "");
          setCustomerEmail(res.email || "");
          setCustomerAddress(res.address || "");
          setCustomerNotes(res.notes || "");
          setSigner(res.name || "");
          setCustomerConsent(true);
        } else {
          setCustomerId(null);
          setCustomerMode("new");
        }
      } else {
        const found = customers.find((c) => normalizeIndianPhone(String(c.phone || "")) === clean);
        if (found) {
          const customerLoans = loans.filter((l) => l.customer === found.id);
          const res: CustomerLookupResult = {
            found: true,
            id: found.id,
            name: found.name,
            phone_tail: clean.slice(-4),
            email: found.email || null,
            address: found.address || null,
            notes: found.notes || null,
            total_loans: customerLoans.length,
            active_loans: customerLoans.filter((l) => l.balance > 0).length,
            last_agreement_date: customerLoans[0]?.accepted_at?.slice(0, 10) || null,
          };
          setLookupResult(res);
          setCustomerId(found.id);
          setCustomerMode("existing");
          setCustomerName(found.name || "");
          setCustomerEmail(found.email || "");
          setCustomerAddress(found.address || "");
          setCustomerNotes(found.notes || "");
          setSigner(found.name || "");
          setCustomerConsent(true);
        } else {
          setLookupResult({ found: false, phone_tail: clean.slice(-4) });
          setCustomerId(null);
          setCustomerMode("new");
        }
      }
    } catch (err) {
      setLookupError(
        err instanceof Error ? err.message : "Could not look up mobile number.",
      );
    } finally {
      setLookupBusy(false);
    }
  }

  // Debounced lookup when staff types a 10-digit mobile number
  useEffect(() => {
    if (registration || !normalizedPhone) {
      if (!normalizedPhone) setLookupResult(null);
      return;
    }
    const timer = window.setTimeout(() => {
      void runCustomerLookup(phoneInput);
    }, 400);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [normalizedPhone]);

  // Live duplicate IMEI / serial check for ad-hoc devices
  useEffect(() => {
    if (registration || deviceSource !== "ad_hoc_sale") {
      setDeviceCheck(null);
      setDeviceCheckError("");
      return;
    }
    const cleanSerial = serial.trim().toUpperCase();
    const cleanImei1 = imei1.trim();
    const cleanImei2 = imei2.trim();
    if (cleanSerial.length < 5 && cleanImei1.length !== 15 && cleanImei2.length !== 15) {
      setDeviceCheck(null);
      return;
    }
    const timer = window.setTimeout(async () => {
      setDeviceCheckBusy(true);
      setDeviceCheckError("");
      try {
        if (workspace.sales) {
          const res = await workspace.sales.checkDevice({
            serial: cleanSerial,
            imei1: cleanImei1 || undefined,
            imei2: cleanImei2 || undefined,
          });
          setDeviceCheck(res);
        } else {
          const hit = devices.find(
            (d) =>
              (cleanSerial && String(d.serial || "").toUpperCase() === cleanSerial) ||
              (cleanImei1 && (d.imei1 === cleanImei1 || d.imei2 === cleanImei1)) ||
              (cleanImei2 && (d.imei1 === cleanImei2 || d.imei2 === cleanImei2)),
          );
          if (!hit) {
            setDeviceCheck({ match: "none" });
          } else {
            const sold =
              Boolean(hit.sold) || loans.some((l) => l.device === hit.id && !l.return_closed_at);
            setDeviceCheck({
              match: sold ? "duplicate_sold" : "available_inventory",
              device_id: hit.id,
              brand: hit.brand ?? null,
              model: hit.model,
              serial_tail: String(hit.serial || "").slice(-4),
              branch: hit.branch,
            });
          }
        }
      } catch (err) {
        setDeviceCheckError(
          err instanceof Error ? err.message : "Could not check device identifiers.",
        );
      } finally {
        setDeviceCheckBusy(false);
      }
    }, 350);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serial, imei1, imei2, deviceSource, registration]);

  // Camera QR/Barcode scanner (jsqr + native BarcodeDetector when available)
  useEffect(() => {
    const preview = videoRef.current;
    if (!cameraActive || !preview) return;
    let stopped = false;
    let stream: MediaStream | undefined;
    let interval: number | undefined;
    const context = document.createElement("canvas").getContext("2d", {
      willReadFrequently: true,
    });

    async function startCamera() {
      if (!navigator.mediaDevices?.getUserMedia || !context || !preview) {
        throw new Error("Camera unavailable in this browser.");
      }
      const { default: jsQR } = await import("jsqr");
      const NativeDetector = (
        window as unknown as {
          BarcodeDetector?: new (opts: { formats: string[] }) => {
            detect: (src: HTMLCanvasElement) => Promise<Array<{ rawValue: string }>>;
          };
        }
      ).BarcodeDetector;
      const detector = NativeDetector
        ? new NativeDetector({
            formats: ["qr_code", "code_128", "code_39", "ean_13"],
          })
        : null;
      if (stopped) return;
      const incoming = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });
      if (stopped) {
        incoming.getTracks().forEach((t) => t.stop());
        return;
      }
      stream = incoming;
      preview.srcObject = stream;
      await preview.play();
      interval = window.setInterval(async () => {
        if (stopped || preview.readyState < 2 || !preview.videoWidth) return;
        const w = Math.min(640, preview.videoWidth);
        const h = Math.max(1, Math.round((w * preview.videoHeight) / preview.videoWidth));
        if (context.canvas.width !== w) context.canvas.width = w;
        if (context.canvas.height !== h) context.canvas.height = h;
        context.drawImage(preview, 0, 0, w, h);

        let decoded = "";
        if (detector) {
          try {
            const found = await detector.detect(context.canvas);
            if (found[0]?.rawValue) decoded = found[0].rawValue;
          } catch {
            // Fall through to jsQR
          }
        }
        if (!decoded) {
          const img = context.getImageData(0, 0, w, h);
          const qr = jsQR(img.data, w, h, { inversionAttempts: "dontInvert" });
          if (qr?.data) decoded = qr.data;
        }
        if (decoded && !stopped) {
          applyScannedPayload(decoded);
          setCameraActive(false);
        }
      }, 300);
    }

    void startCamera().catch(() => {
      if (stopped) return;
      setCameraActive(false);
      setScanMessage(
        "Camera could not be opened. Paste the QR/barcode text or type the IMEI/serial manually.",
      );
    });

    return () => {
      stopped = true;
      window.clearInterval(interval);
      stream?.getTracks().forEach((t) => t.stop());
      preview.srcObject = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameraActive]);

  function applyScannedPayload(raw: string) {
    const parsed = parseDeviceScanPayload(raw);
    const updated: string[] = [];
    if (parsed.brand) {
      setBrand(parsed.brand);
      updated.push("Brand");
    }
    if (parsed.model) {
      setModel(parsed.model);
      updated.push("Model");
    }
    if (parsed.serial) {
      setSerial(parsed.serial);
      updated.push("Serial");
    }
    if (parsed.imei1) {
      setImei1(parsed.imei1);
      updated.push("IMEI 1");
    }
    if (parsed.imei2) {
      setImei2(parsed.imei2);
      updated.push("IMEI 2");
    }
    if (parsed.registrationRef) {
      setScanMessage(
        `EMIGuard registration ref detected (${parsed.registrationRef}). Use "Open Android registration" on Inventory to load pre-registered phones.`,
      );
      return;
    }
    if (updated.length > 0) {
      setScanText(raw);
      setScanMessage(`Parsed ${updated.join(", ")} from scan input.`);
    } else {
      setScanMessage("Could not parse device details. Enter serial/IMEI manually below.");
    }
  }

  // Quote preview calculation
  async function loadQuote() {
    setQuoteBusy(true);
    setQuoteError("");
    try {
      const args = [
        parseHundredths(price),
        parseHundredths(deposit),
        parseHundredths(fee),
        parseHundredths(rate),
        Number(months),
        method,
        firstDue,
      ];
      const rows = await workspace.execute("quote", args);
      setSchedule(rows);
    } catch (err) {
      setSchedule([]);
      setQuoteError(
        err instanceof Error ? err.message : "Could not calculate EMI schedule.",
      );
    } finally {
      setQuoteBusy(false);
    }
  }

  useEffect(() => {
    if (step === 4 && saleType === "emi") {
      void loadQuote();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, saleType]);

  // Validation helpers
  const imei1Valid = !imei1.trim() || isValidImeiLuhn(imei1.trim());
  const imei2Valid = !imei2.trim() || isValidImeiLuhn(imei2.trim());
  const imeiFormatOk =
    (!imei1.trim() || /^[0-9]{15}$/.test(imei1.trim())) &&
    (!imei2.trim() || /^[0-9]{15}$/.test(imei2.trim())) &&
    !(imei1.trim() && imei2.trim() && imei1.trim() === imei2.trim());
  const needsImeiOverride =
    deviceSource === "ad_hoc_sale" && imeiFormatOk && (!imei1Valid || !imei2Valid);

  function validateStep(target: WizardStep): string | null {
    if (target === 1) {
      if (registration) return null;
      if (customerMode === "existing" || customerMode === "update_profile") {
        if (!customerId) return "Select a matching returning customer or switch to New customer.";
        return null;
      }
      if (!normalizedPhone) return "Enter a valid 10-digit mobile number.";
      if (!customerName.trim()) return "Enter the customer's full name.";
      if (!customerConsent) return "Confirm customer consent to contact data storage.";
      return null;
    }
    if (target === 2) {
      if (registration) return null;
      if (deviceSource === "inventory") {
        if (!selectedDeviceId) {
          return "No inventory device selected. Switch to Unlisted device (ad-hoc sale).";
        }
        return null;
      }
      if (!model.trim()) return "Enter the device model.";
      if (!/^[A-Z0-9-]{5,50}$/.test(serial.trim().toUpperCase())) {
        return "Serial number must be 5–50 alphanumeric characters or hyphens.";
      }
      if (!imeiFormatOk) {
        return "IMEI 1 and IMEI 2 (if provided) must be distinct 15-digit numbers.";
      }
      if (needsImeiOverride && (!imeiOverride || imeiOverrideReason.trim().length < 5)) {
        return "IMEI checksum failed. Correct it or check Supervisor override with a reason (min 5 chars).";
      }
      if (deviceCheck?.match === "duplicate_sold") {
        return "This IMEI or serial is already linked to a sold agreement.";
      }
      if (!deviceBranch) return "Select a branch for this device.";
      return null;
    }
    if (target === 3) {
      if (saleType === "cash") return null;
      if (
        enrollmentStatus === "failed_or_skipped_with_reason" &&
        enrollmentNote.trim().length < 3
      ) {
        return "Enter a reason when marking enrollment as failed or skipped.";
      }
      return null;
    }
    return null;
  }

  function nextStep() {
    const issue = validateStep(step);
    if (issue) {
      setError(issue);
      return;
    }
    setError("");
    if (step === 1 && !signer.trim()) {
      setSigner(customerName.trim());
    }
    setStep((prev) => (prev < 4 ? ((prev + 1) as WizardStep) : prev));
  }

  function transitionEnrollment(next: EnrollmentStatus) {
    if (!canTransitionEnrollment(enrollmentStatus, next)) return;
    setError("");
    setEnrollmentStatus(next);
  }

  async function copyEnrollmentCode() {
    try {
      await navigator.clipboard.writeText(enrollmentCode);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      setError("Could not copy automatically. Select and copy the code manually.");
    }
  }

  async function handleCompleteSale() {
    if (saving) return;
    setError("");
    for (const s of [1, 2, 3] as WizardStep[]) {
      const issue = validateStep(s);
      if (issue) {
        setError(issue);
        setStep(s);
        return;
      }
    }
    if (saleType === "emi" && !schedule.length) {
      setError("Calculate a valid EMI schedule before activating.");
      return;
    }
    if (guarantorDraft.enabled) {
      if (guarantorDraft.mode === "existing" && !guarantorDraft.customerId) {
        setError("Select an existing customer for the guarantor/reference or switch to minimal profile.");
        return;
      }
      if (
        guarantorDraft.mode === "new" &&
        (!guarantorDraft.name.trim() || !normalizeIndianPhone(guarantorDraft.phone))
      ) {
        setError("Enter a valid name and 10-digit mobile for the guarantor/reference customer.");
        return;
      }
      if (guarantorDraft.roleKind === "guarantor" && !guarantorDraft.accepted) {
        setError("Confirm explicit guarantor acceptance before linking as a legal guarantor.");
        return;
      }
    }
    const expectedName =
      (customerMode === "existing" || customerMode === "update_profile") && lookupResult?.name
        ? lookupResult.name
        : prefillCustomer?.name && registration
          ? prefillCustomer.name
          : customerName.trim();
    if (signer.trim() !== expectedName) {
      setError(`Type the customer's full name exactly as "${expectedName}".`);
      return;
    }
    if (!acceptSchedule || !confirmHandover) {
      setError("Confirm both acceptance checkboxes to activate the agreement.");
      return;
    }

    onSaving(true);
    setSaving(true);
    try {
      const pPrice = parseHundredths(price);
      const pDiscount = discount.trim() ? parseHundredths(discount) : 0;
      const pDeposit = parseHundredths(deposit);
      const pCashInit = cashInitialPayment.trim() ? parseHundredths(cashInitialPayment) : 0;
      const pFee = parseHundredths(fee);
      const pBps = parseHundredths(rate);
      const pMonths = Number(months);

      if (workspace.retail?.completeRetailSale) {
        const res = await workspace.retail.completeRetailSale({
          saleType,
          customerId:
            customerMode === "existing" || customerMode === "update_profile"
              ? customerId
              : null,
          customerMode,
          customerName: expectedName,
          customerPhone: phoneInput,
          customerEmail: customerEmail.trim(),
          customerAddress: customerAddress.trim(),
          customerNotes: customerNotes.trim(),
          deviceSource: registration ? "inventory" : deviceSource,
          deviceId:
            registration?.deviceId ??
            (deviceSource === "inventory" ? selectedDeviceId : null),
          brand: brand.trim(),
          model: model.trim(),
          serial: serial.trim().toUpperCase(),
          imei1: imei1.trim(),
          imei2: imei2.trim(),
          branch: deviceBranch,
          imeiOverrideReason: needsImeiOverride ? imeiOverrideReason.trim() : "",
          price: pPrice,
          discount: pDiscount,
          deposit: saleType === "cash" ? pCashInit : pDeposit,
          initialPayment: pCashInit,
          initialPaymentMode: cashPaymentMode,
          initialPaymentRef: cashPaymentRef.trim(),
          fee: pFee,
          bps: pBps,
          months: pMonths,
          method,
          firstDue,
          signer: expectedName,
          enrollmentStatus: saleType === "cash" ? "verified" : enrollmentStatus,
          enrollmentNote: enrollmentNote.trim(),
          enrollmentReference: sessionRef,
          issueToken: saleType === "emi" ? issueToken : false,
          guarantor: guarantorDraft.enabled
            ? {
                customerId: guarantorDraft.mode === "existing" ? guarantorDraft.customerId : null,
                name: guarantorDraft.mode === "new" ? guarantorDraft.name.trim() : undefined,
                phone: guarantorDraft.mode === "new" ? guarantorDraft.phone.trim() : undefined,
                relationshipType: guarantorDraft.relationshipType,
                roleKind: guarantorDraft.roleKind,
                accepted: guarantorDraft.roleKind === "guarantor" ? guarantorDraft.accepted : false,
                acceptanceNote: guarantorDraft.acceptanceNote.trim() || undefined,
              }
            : null,
        });
        await onCompleted({
          agreementId: res.agreement_id ?? res.sale_id,
          saleType: res.sale_type,
          enrollmentToken: res.enrollment_token,
          enrollmentStatus: (res.enrollment_status as EnrollmentStatus) || "verified",
          deviceSource: res.device_source,
        });
      } else if (workspace.sales?.completeNewSale) {
        const res = await workspace.sales.completeNewSale({
          customerId:
            customerMode === "existing" || customerMode === "update_profile"
              ? customerId
              : null,
          customerMode,
          customerName: expectedName,
          customerPhone: phoneInput,
          customerEmail: customerEmail.trim(),
          customerAddress: customerAddress.trim(),
          customerNotes: customerNotes.trim(),
          deviceSource: registration ? "inventory" : deviceSource,
          deviceId:
            registration?.deviceId ??
            (deviceSource === "inventory" ? selectedDeviceId : null),
          brand: brand.trim(),
          model: model.trim(),
          serial: serial.trim().toUpperCase(),
          imei1: imei1.trim(),
          imei2: imei2.trim(),
          branch: deviceBranch,
          imeiOverrideReason: needsImeiOverride ? imeiOverrideReason.trim() : "",
          price: pPrice,
          deposit: pDeposit,
          fee: pFee,
          bps: pBps,
          months: pMonths,
          method,
          firstDue,
          signer: expectedName,
          enrollmentStatus,
          enrollmentNote: enrollmentNote.trim(),
          enrollmentReference: sessionRef,
          issueToken,
        });
        await onCompleted({
          agreementId: res.agreement_id,
          enrollmentToken: res.enrollment_token,
          enrollmentStatus: res.enrollment_status,
          deviceSource: res.device_source,
        });
      } else {
        // Local demo mode fallback (atomic-ish sequential inserts)
        let resolvedCustomerId = customerId;
        if (customerMode === "new" || !resolvedCustomerId) {
          const [c] = await workspace.execute("customer", [
            workspace.shop,
            expectedName,
            normalizedPhone,
          ]);
          resolvedCustomerId = c?.id;
        }
        let resolvedDeviceId =
          registration?.deviceId ??
          (deviceSource === "inventory" ? selectedDeviceId : null);
        let finalSource: DeviceSource =
          registration || deviceSource === "inventory" ? "inventory" : "ad_hoc_sale";
        if (finalSource === "ad_hoc_sale" || !resolvedDeviceId) {
          if (deviceCheck?.match === "available_inventory" && deviceCheck.device_id) {
            resolvedDeviceId = deviceCheck.device_id;
            finalSource = "inventory";
          } else {
            const [d] = await workspace.execute("device", [
              workspace.shop,
              model.trim(),
              serial.trim().toUpperCase(),
              deviceBranch,
            ]);
            resolvedDeviceId = d?.id;
          }
        }
        if (!resolvedCustomerId || !resolvedDeviceId) {
          throw new Error("Could not resolve customer or device record.");
        }
        const [sale] = await workspace.execute("sale", [
          workspace.shop,
          resolvedCustomerId,
          resolvedDeviceId,
          pPrice,
          pDeposit,
          pFee,
          pBps,
          pMonths,
          method,
          firstDue,
          expectedName,
        ]);
        await onCompleted({
          agreementId: sale.id,
          enrollmentToken: null,
          enrollmentStatus,
          deviceSource: finalSource,
        });
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Sale could not be saved. Review the details and retry.",
      );
    } finally {
      onSaving(false);
      setSaving(false);
    }
  }

  const totalInstallments = sum(schedule);
  const pricePaise = (() => {
    try {
      return parseHundredths(price);
    } catch {
      return 0;
    }
  })();
  const depositPaise = (() => {
    try {
      return parseHundredths(deposit);
    } catch {
      return 0;
    }
  })();
  const feePaise = (() => {
    try {
      return parseHundredths(fee);
    } catch {
      return 0;
    }
  })();
  const totalInterest = totalInstallments - pricePaise + depositPaise - feePaise;

  const displayDeviceName = registration
    ? prefillDevice?.model || "Registered device"
    : deviceSource === "inventory"
      ? selectedInventoryDevice?.model || "Not selected"
      : [brand.trim(), model.trim()].filter(Boolean).join(" ") || "Not entered";
  const displaySerial = registration
    ? prefillDevice?.serial || ""
    : deviceSource === "inventory"
      ? selectedInventoryDevice?.serial || ""
      : serial.trim().toUpperCase();

  return (
    <div ref={wizardRef} className="wizard-shell new-sale-polished">
      <progress className="sale-progress" value={step} max={STEP_TITLES.length}
        aria-label="Sale progress" aria-valuetext={`Step ${step} of ${STEP_TITLES.length}`} />
      <nav className="sale-wizard-stepper" aria-label="New sale steps">
        {STEP_TITLES.map(({ step: s, label, shortLabel }) => {
          const active = step === s;
          const done = step > s;
          return (
            <button
              key={s}
              type="button"
              className={`sale-wizard-step ${active ? "active" : ""} ${done ? "done" : ""}`}
              aria-current={active ? "step" : undefined}
              aria-label={`Step ${s}: ${label}${done ? ", completed" : ""}`}
              onClick={() => {
                if (s <= step || !validateStep(step)) {
                  setError("");
                  setStep(s);
                }
              }}
            >
              <span className="sale-wizard-step-number">{done ? <Check size={13} /> : s}</span>
              <span className="sale-wizard-step-label">{label}</span>
              <span className="sale-wizard-step-short" aria-hidden="true">{shortLabel}</span>
            </button>
          );
        })}
      </nav>

      {step === 1 && (
        <section className="wizard-panel" aria-label="Device User lookup and entry">
          <div className="wizard-stage-head">
            <span className="wizard-kicker">Step 1 of 4</span>
            <h3>{STEP_TITLES[0].label}</h3>
            <p>{STEP_TITLES[0].description}</p>
          </div>
          {registration ? (
            <div className="returning-card">
              <div className="row">
                <div>
                  <span className="wizard-kicker">Android registration linked</span>
                  <b>
                    {prefillCustomer?.name} · {prefillDevice?.model}
                  </b>
                  <small>
                    {prefillDevice?.branch} · Ref {registration.reference.slice(0, 8)}
                  </small>
                </div>
                <span className="financing-state-pill st-released">Pre-linked</span>
              </div>
            </div>
          ) : (
            <>
              <div className="wizard-lookup-row">
                <label>
                  Mobile number (auto-lookup)
                  <div className="wizard-inline-input">
                    <input
                      name="lookupPhone"
                      type="tel"
                      inputMode="tel"
                      placeholder="10-digit mobile number"
                      value={phoneInput}
                      onChange={(e) => {
                        setPhoneInput(e.target.value);
                        if (customerMode !== "new") {
                          setCustomerMode("new");
                          setCustomerId(null);
                        }
                      }}
                    />
                    <button
                      type="button"
                      className="outline"
                      disabled={!normalizedPhone || lookupBusy}
                      onClick={() => void runCustomerLookup(phoneInput)}
                    >
                      <Search size={15} />
                      {lookupBusy ? "Searching…" : "Search"}
                    </button>
                  </div>
                </label>
              </div>
              {phoneInput.trim() && !normalizedPhone && (
                <small className="wizard-hint">
                  Enter a valid 10-digit Indian mobile number (+91 and spaces are supported).
                </small>
              )}
              {lookupError && <div role="alert">{lookupError}</div>}

              {lookupResult?.found && (
                <div className="returning-card" role="status">
                  <div className="row">
                    <div>
                      <span className="wizard-kicker">
                        <UserCheck size={14} /> Returning Customer Found
                      </span>
                      <b>
                        {lookupResult.name} · •••• {lookupResult.phone_tail}
                      </b>
                      <small>
                        {lookupResult.total_loans ?? 0} prior agreement(s) ·{" "}
                        {lookupResult.active_loans ?? 0} active
                        {lookupResult.last_agreement_date
                          ? ` · Last sale ${date(lookupResult.last_agreement_date, true)}`
                          : ""}
                      </small>
                    </div>
                    <span className="financing-state-pill st-released">Matched</span>
                  </div>
                  <div className="wizard-btn-row">
                    <button
                      type="button"
                      className={customerMode === "existing" ? "primary" : "outline"}
                      onClick={() => {
                        if (!lookupResult.id) return;
                        setCustomerMode("existing");
                        setCustomerId(lookupResult.id);
                        setCustomerName(lookupResult.name || "");
                        setCustomerEmail(lookupResult.email || "");
                        setCustomerAddress(lookupResult.address || "");
                        setCustomerNotes(lookupResult.notes || "");
                        setSigner(lookupResult.name || "");
                        setCustomerConsent(true);
                        setError("");
                        setStep(2);
                      }}
                    >
                      Use existing
                    </button>
                    <button
                      type="button"
                      className={customerMode === "update_profile" ? "primary" : "outline"}
                      onClick={() => {
                        if (!lookupResult.id) return;
                        setCustomerMode("update_profile");
                        setCustomerId(lookupResult.id);
                        setCustomerName(lookupResult.name || "");
                        setCustomerEmail(lookupResult.email || "");
                        setCustomerAddress(lookupResult.address || "");
                        setCustomerNotes(lookupResult.notes || "");
                        setSigner(lookupResult.name || "");
                        setError("");
                      }}
                    >
                      Edit profile info
                    </button>
                    <button
                      type="button"
                      className="outline"
                      onClick={() => {
                        setCustomerMode("new");
                        setCustomerId(null);
                        setLookupResult(null);
                        setPhoneInput("");
                        setCustomerName("");
                        setCustomerEmail("");
                        setCustomerAddress("");
                        setCustomerNotes("");
                        setSigner("");
                        setCustomerConsent(false);
                      }}
                    >
                      <UserPlus size={14} /> Use as new
                    </button>
                  </div>
                  {customerMode === "update_profile" && (
                    <small className="wizard-hint">
                      Updating optional contact info only — historical agreement signer name and
                      mobile number remain protected.
                    </small>
                  )}
                </div>
              )}

              {lookupResult && !lookupResult.found && !lookupResult.invalid && (
                <div className="wizard-info-banner" role="status">
                  <UserPlus size={15} /> No returning record for •••• {lookupResult.phone_tail}.
                  Enter details below to create a new customer on sale completion.
                </div>
              )}

              <h4 className="wizard-section-title">Contact details</h4>
              <div className="fields">
                <label>
                  Full name
                  <input
                    name="customerName"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    disabled={customerMode !== "new"}
                    maxLength={120}
                    placeholder="Legal name"
                  />
                </label>
                <label>
                  Email (optional)
                  <input
                    name="customerEmail"
                    type="email"
                    value={customerEmail}
                    onChange={(e) => setCustomerEmail(e.target.value)}
                    disabled={customerMode === "existing"}
                    maxLength={160}
                    placeholder="name@example.com"
                  />
                </label>
              </div>
              <label>
                Address (optional)
                <input
                  name="customerAddress"
                  value={customerAddress}
                  onChange={(e) => setCustomerAddress(e.target.value)}
                  disabled={customerMode === "existing"}
                  maxLength={400}
                  placeholder="House / street / city"
                />
              </label>
              <label>
                Internal note (optional)
                <input
                  name="customerNotes"
                  value={customerNotes}
                  onChange={(e) => setCustomerNotes(e.target.value)}
                  disabled={customerMode === "existing"}
                  maxLength={500}
                  placeholder="Reference note or ID check memo"
                />
              </label>
              <label>
                Department (optional)
                <input
                  name="department"
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  maxLength={80}
                  placeholder="e.g. Sales / Field"
                />
              </label>
              <h4 className="wizard-section-title">Photo &amp; signature</h4>
              <div className="two wizard-capture-grid">
                <label>
                  Device User photo (camera or upload)
                  <input
                    type="file"
                    accept="image/*"
                    capture="user"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) { setPhotoPreview(""); return; }
                      const url = URL.createObjectURL(file);
                      setPhotoPreview(url);
                    }}
                  />
                  {photoPreview && (
                    <img
                      src={photoPreview}
                      alt="Employee preview"
                      className="sale-photo-preview"
                    />
                  )}
                </label>
                <div className="sale-signature-field">
                  <span className="sale-signature-label">
                    Signature (draw below)
                  </span>
                  <canvas
                    ref={sigCanvasRef}
                    width={320}
                    height={110}
                    className="sale-signature-canvas"
                    onPointerDown={(e) => {
                      const canvas = sigCanvasRef.current;
                      if (!canvas) return;
                      const rect = canvas.getBoundingClientRect();
                      const ctx = canvas.getContext("2d");
                      if (!ctx) return;
                      isDrawingSigRef.current = true;
                      ctx.strokeStyle = getComputedStyle(canvas).getPropertyValue("--accent-primary").trim();
                      ctx.lineWidth = 2.5;
                      ctx.lineCap = "round";
                      ctx.beginPath();
                      ctx.moveTo(
                        ((e.clientX - rect.left) / rect.width) * canvas.width,
                        ((e.clientY - rect.top) / rect.height) * canvas.height,
                      );
                    }}
                    onPointerMove={(e) => {
                      if (!isDrawingSigRef.current) return;
                      const canvas = sigCanvasRef.current;
                      if (!canvas) return;
                      const rect = canvas.getBoundingClientRect();
                      const ctx = canvas.getContext("2d");
                      if (!ctx) return;
                      ctx.lineTo(
                        ((e.clientX - rect.left) / rect.width) * canvas.width,
                        ((e.clientY - rect.top) / rect.height) * canvas.height,
                      );
                      ctx.stroke();
                      setHasSignature(true);
                    }}
                    onPointerUp={() => { isDrawingSigRef.current = false; }}
                    onPointerLeave={() => { isDrawingSigRef.current = false; }}
                  />
                  {hasSignature && (
                    <button
                      type="button"
                      className="outline sale-signature-clear"
                      onClick={() => {
                        const canvas = sigCanvasRef.current;
                        const ctx = canvas?.getContext("2d");
                        if (canvas && ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
                        setHasSignature(false);
                      }}
                    >
                      Clear signature
                    </button>
                  )}
                </div>
              </div>
              {customerMode === "new" && (
                <label className="check">
                  <input
                    type="checkbox"
                    checked={customerConsent}
                    onChange={(e) => setCustomerConsent(e.target.checked)}
                  />
                  Customer consented to contact data storage
                </label>
              )}
            </>
          )}
        </section>
      )}

      {step === 2 && (
        <section className="wizard-panel" aria-label="Device capture">
          <div className="wizard-stage-head">
            <span className="wizard-kicker">Step 2 of 4</span>
            <h3>{STEP_TITLES[1].label}</h3>
            <p>{STEP_TITLES[1].description}</p>
          </div>
          {registration ? (
            <div className="returning-card">
              <span className="wizard-kicker">
                <Smartphone size={14} /> Registered device
              </span>
              <b>
                {prefillCustomer?.name} · {prefillDevice?.model}
              </b>
              <small>
                {prefillDevice?.branch} · Serial •••• {String(prefillDevice?.serial || "").slice(-4)}
              </small>
            </div>
          ) : (
            <>
              <div className="wizard-toggle-row" role="group" aria-label="Device source">
                <button
                  type="button"
                  className={deviceSource === "inventory" ? "filter-pill active" : "filter-pill"}
                  onClick={() => setDeviceSource("inventory")}
                >
                  From inventory ({stock.length})
                </button>
                <button
                  type="button"
                  className={
                    deviceSource === "ad_hoc_sale" ? "filter-pill active" : "filter-pill"
                  }
                  onClick={() => setDeviceSource("ad_hoc_sale")}
                >
                  Unlisted device (ad-hoc sale)
                </button>
              </div>

              {deviceSource === "inventory" ? (
                stock.length > 0 ? (
                  <label>
                    Available inventory device
                    <select
                      name="device"
                      value={selectedDeviceId}
                      onChange={(e) => setSelectedDeviceId(e.target.value)}
                    >
                      {stock.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.model} · •••• {String(d.serial).slice(-4)} · {d.branch}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <div className="wizard-warn-banner">
                    <TriangleAlert size={15} /> No unsold devices in inventory. Switch to{" "}
                    <button
                      type="button"
                      className="link"
                      onClick={() => setDeviceSource("ad_hoc_sale")}
                    >
                      Unlisted device (ad-hoc sale)
                    </button>{" "}
                    to continue without blocking checkout.
                  </div>
                )
              ) : (
                <>
                  <div className="wizard-scan-box">
                    <div className="row">
                      <span className="wizard-kicker">
                        <QrCode size={14} /> Scan box QR / barcode or paste text
                      </span>
                      <button
                        type="button"
                        className="outline"
                        onClick={() => {
                          setScanMessage("");
                          setCameraActive((v) => !v);
                        }}
                      >
                        <Camera size={14} />
                        {cameraActive ? "Stop camera" : "Scan with camera"}
                      </button>
                    </div>
                    {cameraActive && (
                      <video
                        ref={videoRef}
                        muted
                        playsInline
                        aria-label="Device QR or barcode camera preview"
                        className="wizard-video"
                      />
                    )}
                    <div className="wizard-inline-input">
                      <input
                        name="scanPayload"
                        placeholder="Paste IMEI or box data"
                        value={scanText}
                        onChange={(e) => setScanText(e.target.value)}
                      />
                      <button
                        type="button"
                        className="outline"
                        onClick={() => applyScannedPayload(scanText)}
                      >
                        Parse
                      </button>
                    </div>
                    {scanMessage && <small role="status">{scanMessage}</small>}
                  </div>

                  <div className="fields">
                    <label>
                      Brand (optional)
                      <input
                        name="brand"
                        value={brand}
                        onChange={(e) => setBrand(e.target.value)}
                        maxLength={60}
                        placeholder="e.g. Samsung"
                      />
                    </label>
                    <label>
                      Model *
                      <input
                        name="model"
                        value={model}
                        onChange={(e) => setModel(e.target.value)}
                        maxLength={120}
                        placeholder="e.g. Galaxy A55 5G"
                      />
                    </label>
                    <label>
                      Serial number *
                      <input
                        name="serial"
                        value={serial}
                        onChange={(e) => setSerial(e.target.value.toUpperCase())}
                        maxLength={50}
                        placeholder="e.g. R58X12345AB"
                      />
                    </label>
                    <label>
                      Branch *
                      <select
                        name="branch"
                        value={deviceBranch}
                        onChange={(e) => setDeviceBranch(e.target.value)}
                      >
                        {branches.map((b) => (
                          <option key={b} value={b}>
                            {b}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      IMEI 1 (15 digits)
                      <input
                        name="imei1"
                        inputMode="numeric"
                        maxLength={15}
                        value={imei1}
                        onChange={(e) => setImei1(e.target.value.replace(/\D/g, ""))}
                        placeholder="35xxxxxxxxxxxxx"
                      />
                      {imei1.length > 0 && (
                        <span
                          className={`checksum-pill ${
                            imei1.length === 15 && imei1Valid ? "ok" : "warn"
                          }`}
                        >
                          {imei1.length < 15
                            ? `${imei1.length}/15 digits`
                            : imei1Valid
                              ? "Luhn checksum valid"
                              : "Checksum invalid"}
                        </span>
                      )}
                    </label>
                    <label>
                      IMEI 2 (optional, dual-SIM)
                      <input
                        name="imei2"
                        inputMode="numeric"
                        maxLength={15}
                        value={imei2}
                        onChange={(e) => setImei2(e.target.value.replace(/\D/g, ""))}
                        placeholder="35xxxxxxxxxxxxx"
                      />
                      {imei2.length > 0 && (
                        <span
                          className={`checksum-pill ${
                            imei2.length === 15 && imei2Valid ? "ok" : "warn"
                          }`}
                        >
                          {imei2.length < 15
                            ? `${imei2.length}/15 digits`
                            : imei2Valid
                              ? "Luhn checksum valid"
                              : "Checksum invalid"}
                        </span>
                      )}
                    </label>
                  </div>

                  {needsImeiOverride && (
                    <div className="wizard-warn-banner">
                      <div className="row">
                        <b>
                          <ShieldAlert size={14} /> IMEI Luhn checksum mismatch
                        </b>
                      </div>
                      <label className="check">
                        <input
                          type="checkbox"
                          checked={imeiOverride}
                          onChange={(e) => setImeiOverride(e.target.checked)}
                        />
                        Supervisor override (logged in audit trail)
                      </label>
                      {imeiOverride && (
                        <input
                          name="imeiOverrideReason"
                          placeholder="Reason for override (e.g. verified against phone *#06#)"
                          value={imeiOverrideReason}
                          onChange={(e) => setImeiOverrideReason(e.target.value)}
                          maxLength={500}
                        />
                      )}
                    </div>
                  )}

                  {deviceCheckBusy && (
                    <small className="wizard-hint">Checking serial / IMEI collisions…</small>
                  )}
                  {deviceCheckError && <div role="alert">{deviceCheckError}</div>}
                  {deviceCheck?.match === "duplicate_sold" && (
                    <div className="wizard-error-banner" role="alert">
                      <TriangleAlert size={15} /> Duplicate active IMEI or serial found on sold
                      device ({deviceCheck.model} · •••• {deviceCheck.serial_tail}). Checkout is
                      blocked to prevent double financing. {workspace.role === "owner" && "For a test sale, open Settings → Reuse test device."}
                    </div>
                  )}
                  {deviceCheck?.match === "available_inventory" && (
                    deviceCheck.previously_voided ? (
                      <div className="wizard-error-banner" role="alert">
                        <TriangleAlert size={15} /> Previously voided / used device (
                        {deviceCheck.prior_void_count ?? 1} prior void
                        {(deviceCheck.prior_void_count ?? 1) === 1 ? "" : "s"} —{" "}
                        {deviceCheck.model} · {deviceCheck.branch}
                        {deviceCheck.last_void_reason ? ` · Reason: ${deviceCheck.last_void_reason}` : ""}
                        ). Verify the handset is released and in acceptable condition before reselling.
                      </div>
                    ) : (
                      <div className="wizard-info-banner" role="status">
                        <CheckCircle2 size={15} /> Matches unsold inventory item (
                        {deviceCheck.model} · {deviceCheck.branch}). It will attach seamlessly
                        without creating a duplicate.
                      </div>
                    )
                  )}
                  {deviceCheck?.match === "none" && (
                    <div className="wizard-info-banner" role="status">
                      <CheckCircle2 size={15} /> New unlisted device — will auto-create as{" "}
                      <code>ad_hoc_sale</code> on completion.
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </section>
      )}

      {step === 3 && (
        <section className="wizard-panel" aria-label="Device enrollment and lock permission QR">
          <div className="wizard-stage-head">
            <span className="wizard-kicker">Step 3 of 4</span>
            <h3>{STEP_TITLES[2].label}</h3>
            <p>{STEP_TITLES[2].description}</p>
          </div>
          {registration && (
            <div className="returning-card">
              <div className="row">
                <div>
                  <span className="wizard-kicker">Android registration linked</span>
                  <b>
                    {prefillCustomer?.name} · {prefillDevice?.model}
                  </b>
                  <small>
                    {prefillDevice?.branch} · Ref {registration.reference.slice(0, 8)}
                  </small>
                </div>
                <span className="financing-state-pill st-released">Pre-linked</span>
              </div>
            </div>
          )}
          <div className="row">
            <div className="wizard-head-group">
              <span className="wizard-kicker">Sale type &amp; device setup</span>
              <b>
                {saleType === "cash"
                  ? "Cash sale selected — no EMI lock or enrollment QR needed."
                  : "The actual scannable Enrollment QR opens immediately after you save on Step 4."}
              </b>
            </div>
            <div className="ds-tabs ds-tabs-segmented" role="group" aria-label="Sale type">
              <button
                type="button"
                className={saleType === "emi" ? "ds-tab is-active" : "ds-tab"}
                onClick={() => setSaleType("emi")}
              >
                EMI financing
              </button>
              <button
                type="button"
                className={saleType === "cash" ? "ds-tab is-active" : "ds-tab"}
                onClick={() => setSaleType("cash")}
              >
                Cash sale
              </button>
            </div>
          </div>

          {saleType === "cash" ? (
            <div className="wizard-info-banner" role="status">
              <b>Cash sale mode:</b> No financing agreement, installment schedule, or Android device
              restriction will be created. Proceed to Step 4 to record payment and complete the sale.
            </div>
          ) : (
          <div className="u-stack-md">
            <div className="wizard-info-banner" role="status">
              <b>Why is the live QR shown after saving?</b> The Android app needs the saved <b>Agreement ID + one-time activation token</b> (never a draft code). Complete Step 4 and the real QR opens immediately for scanning.
            </div>

            {workspace.sales?.completeNewSale && (
              <label className="check">
                <input
                  type="checkbox"
                  checked={issueToken}
                  onChange={(e) => setIssueToken(e.target.checked)}
                />
                Generate real enrollment QR &amp; one-time token (valid 7 days) on save
              </label>
            )}

            {buildProvisioningPayload(shopProv) ? (
              <small className="wizard-hint">
                Shop APK defaults are configured — saving will show both the <b>full factory-reset Android Enterprise QR</b> and the <b>installed app activation QR</b>.
              </small>
            ) : (
              <small className="wizard-hint">
                After saving, you will get the <b>installed EMIGuard app activation QR</b> right away. For a factory-reset Device Owner QR (6× tap Welcome), also configure APK HTTPS URL &amp; SHA-256 in <b>Settings → Shop &amp; Theme</b>.
              </small>
            )}

            <h4 className="wizard-section-title">Enrollment status</h4>
            <div className="wizard-status-grid" role="group" aria-label="Update enrollment status">
              {ENROLLMENT_STATES.map((st) => {
                const allowed = canTransitionEnrollment(enrollmentStatus, st);
                return (
                  <button
                    key={st}
                    type="button"
                    className={enrollmentStatus === st ? "filter-pill active" : "filter-pill"}
                    disabled={!allowed}
                    onClick={() => transitionEnrollment(st)}
                  >
                    {ENROLLMENT_LABELS[st]}
                  </button>
                );
              })}
            </div>

            {enrollmentStatus === "failed_or_skipped_with_reason" && (
              <label>
                Reason for skipping or failed enrollment *
                <input
                  name="enrollmentNote"
                  value={enrollmentNote}
                  onChange={(e) => setEnrollmentNote(e.target.value)}
                  maxLength={500}
                  placeholder="e.g. Customer completing setup at home; retry scheduled"
                />
              </label>
            )}
            {enrollmentStatus === "failed_or_skipped_with_reason" && (
              <button
                type="button"
                className="outline"
                onClick={() => transitionEnrollment("qr_generated")}
              >
                <RefreshCw size={14} /> Retry enrollment QR
              </button>
            )}

            <details className="enrollment-tools">
              <summary className="wizard-hint">Optional: internal pre-save reference code</summary>
              <div className="qr-layout u-mt-2">
                <div className="qr-box">
                  <QrCodeSvg value={enrollmentCode} size={156} label="Internal draft reference QR code" />
                  <div className="qr-code-text">
                    <code>{enrollmentCode}</code>
                    <button
                      type="button"
                      className="outline"
                      onClick={() => void copyEnrollmentCode()}
                    >
                      {copiedCode ? <Check size={14} /> : <Copy size={14} />}
                      {copiedCode ? "Copied" : "Copy code"}
                    </button>
                  </div>
                </div>
                <div className="qr-instructions">
                  <small className="wizard-hint">
                    Internal draft tracking code only — do <b>NOT</b> scan this on a customer phone or factory-reset Welcome screen.
                  </small>
                </div>
              </div>
            </details>
          </div>
          )}
        </section>
      )}

      {step === 4 && (
        <section className="wizard-panel" aria-label="Review and link sale">
          <div className="wizard-stage-head">
            <span className="wizard-kicker">Step 4 of 4</span>
            <h3>{STEP_TITLES[3].label}</h3>
            <p>{STEP_TITLES[3].description}</p>
          </div>
          <div className="wizard-summary-grid">
            <div>
              <small>Customer</small>
              <b>{customerName || prefillCustomer?.name}</b>
              <small>
                {registration
                  ? "Pre-linked registration"
                  : customerMode === "existing"
                    ? "Returning (history protected)"
                    : customerMode === "update_profile"
                      ? "Returning (contact updated)"
                      : "New customer (auto-create)"}
              </small>
            </div>
            <div>
              <small>Device</small>
              <b>{displayDeviceName}</b>
              <small>
                {displaySerial ? `•••• ${displaySerial.slice(-4)}` : "—"} ·{" "}
                {deviceSource === "ad_hoc_sale" && !registration ? "Ad-hoc sale" : "Inventory"}
              </small>
            </div>
            <div>
              <small>Enrollment status</small>
              <span className={`financing-state-pill ${enrollmentPillClass(enrollmentStatus)}`}>
                {ENROLLMENT_LABELS[enrollmentStatus]}
              </span>
              {enrollmentNote.trim() && <small>{enrollmentNote.trim()}</small>}
            </div>
          </div>

          <div className="wizard-terms-box">
            <div className="row">
              <b>{saleType === "cash" ? "Cash sale & initial payment" : "Sale & EMI terms"}</b>
              <div className="row">
                <div className="ds-tabs ds-tabs-segmented" role="group" aria-label="Review sale type">
                  <button
                    type="button"
                    className={saleType === "emi" ? "ds-tab is-active" : "ds-tab"}
                    onClick={() => setSaleType("emi")}
                  >
                    EMI
                  </button>
                  <button
                    type="button"
                    className={saleType === "cash" ? "ds-tab is-active" : "ds-tab"}
                    onClick={() => setSaleType("cash")}
                  >
                    Cash
                  </button>
                </div>
                {saleType === "emi" && (
                  <button
                    type="button"
                    className="outline"
                    disabled={quoteBusy}
                    onClick={() => void loadQuote()}
                  >
                    <RefreshCw size={14} /> {quoteBusy ? "Calculating…" : "Refresh schedule"}
                  </button>
                )}
              </div>
            </div>
            <div className="fields">
              <label>
                Sale price (₹)
                <input
                  name="price"
                  type="number"
                  min="1"
                  step="0.01"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                />
              </label>
              {saleType === "cash" ? (
                <>
                  <label>
                    Discount (₹)
                    <input
                      name="discount"
                      type="number"
                      min="0"
                      step="0.01"
                      value={discount}
                      onChange={(e) => setDiscount(e.target.value)}
                    />
                  </label>
                  <label>
                    Initial payment received (₹)
                    <input
                      name="initialPayment"
                      type="number"
                      min="0"
                      step="0.01"
                      value={cashInitialPayment}
                      onChange={(e) => setCashInitialPayment(e.target.value)}
                    />
                  </label>
                  <label>
                    Payment mode
                    <select
                      name="initialPaymentMode"
                      value={cashPaymentMode}
                      onChange={(e) =>
                        setCashPaymentMode(
                          e.target.value as "cash" | "upi" | "bank_transfer" | "card",
                        )
                      }
                    >
                      <option value="cash">Cash</option>
                      <option value="upi">UPI</option>
                      <option value="bank_transfer">Bank transfer</option>
                      <option value="card">Card</option>
                    </select>
                  </label>
                  <label>
                    Payment reference (optional)
                    <input
                      name="initialPaymentRef"
                      value={cashPaymentRef}
                      onChange={(e) => setCashPaymentRef(e.target.value)}
                      placeholder="Receipt / UPI ref"
                    />
                  </label>
                </>
              ) : (
                <>
              <label>
                Down payment (₹)
                <input
                  name="deposit"
                  type="number"
                  min="0"
                  step="0.01"
                  value={deposit}
                  onChange={(e) => setDeposit(e.target.value)}
                />
              </label>
              <label>
                Financed fees (₹)
                <input
                  name="fee"
                  type="number"
                  min="0"
                  step="0.01"
                  value={fee}
                  onChange={(e) => setFee(e.target.value)}
                />
              </label>
              <label>
                Annual rate (%)
                <input
                  name="rate"
                  type="number"
                  min="0"
                  max="100"
                  step="0.01"
                  value={rate}
                  onChange={(e) => setRate(e.target.value)}
                />
              </label>
              <label>
                Interest method
                <select
                  name="method"
                  value={method}
                  onChange={(e) =>
                    setMethod(e.target.value === "Reducing" ? "Reducing" : "Flat")
                  }
                >
                  <option value="Flat">Flat</option>
                  <option value="Reducing">Reducing</option>
                </select>
              </label>
              <label>
                Months
                <input
                  name="months"
                  type="number"
                  min="1"
                  max="120"
                  value={months}
                  onChange={(e) => setMonths(e.target.value)}
                />
              </label>
                </>
              )}
            </div>
            {saleType === "emi" && (
              <label>
                First due date
                <input
                  name="start"
                  type="date"
                  min={today}
                  value={firstDue}
                  onChange={(e) => setFirstDue(e.target.value)}
                />
              </label>
            )}
          </div>

          {saleType === "emi" && quoteError && <div role="alert">{quoteError}</div>}

          {saleType === "emi" && schedule.length > 0 && (
            <>
              <div className="wizard-totals">
                <span>
                  Price {money(pricePaise)} · Down {money(depositPaise)} · Fees {money(feePaise)}
                </span>
                <span>
                  {method} · {rate}% annually · Interest {money(totalInterest)}
                </span>
                <b>
                  Installments {money(totalInstallments)} · Total payable{" "}
                  {money(totalInstallments + depositPaise)}
                </b>
              </div>
              <div className="wizard-schedule scroll">
                <table>
                  <thead>
                    <tr>
                      <th>EMI</th>
                      <th>Due date</th>
                      <th>Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {schedule.map((item) => (
                      <tr key={item.seq}>
                        <td>#{item.seq}</td>
                        <td>{date(item.day, true)}</td>
                        <td>{money(item.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          <SaleGuarantorSection
            draft={guarantorDraft}
            onChange={setGuarantorDraft}
            customers={customers}
            buyerCustomerId={customerId}
          />

          <h4 className="wizard-section-title">Customer acceptance</h4>
          <label>
            Type the customer&apos;s full name to record acceptance
            <input
              name="signer"
              value={signer}
              onChange={(e) => setSigner(e.target.value)}
              placeholder={customerName || prefillCustomer?.name || "Full name"}
            />
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={acceptSchedule}
              onChange={(e) => setAcceptSchedule(e.target.checked)}
            />
            Device User accepts this schedule and terms
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={confirmHandover}
              onChange={(e) => setConfirmHandover(e.target.checked)}
            />
            Down payment confirmed and handover approved
          </label>
        </section>
      )}

      {error && <div className="wizard-submit-error" role="alert">{error}</div>}

      <div className="wizard-footer">
        <button
          type="button"
          className="outline"
          disabled={saving}
          onClick={() => {
            if (step === 1) onCancel();
            else {
              setError("");
              setStep((prev) => (prev > 1 ? ((prev - 1) as WizardStep) : prev));
            }
          }}
        >
          {step === 1 ? "Cancel" : "Back"}
        </button>
        {step < 4 ? (
          <button type="button" className="primary" onClick={nextStep}>
            Next: {STEP_TITLES[step].label}
          </button>
        ) : (
          <button
            type="button"
            className="primary"
            disabled={saving || quoteBusy}
            onClick={() => void handleCompleteSale()}
          >
            {saving
              ? "Saving…"
              : saleType === "cash"
                ? "Complete cash sale"
                : "Activate agreement"}
          </button>
        )}
      </div>
    </div>
  );
}
