import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  Eraser,
  QrCode,
  Smartphone,
  UserPlus,
  X,
} from "lucide-react";
import { AlertBanner, Button, Tabs } from "../../../design-system";
import { QrCodeSvg } from "../../../shared/components/qr-code";
import { connect } from "../../../shared/lib/hosted";
import type { Workspace } from "../../../shared/types/model";

type Employee = {
  id: string;
  name: string;
  employee_code: string;
  department: string;
  phone: string;
  active: boolean;
};

export function CorporateOnboardingWizard({
  workspace,
  employees,
  consentText,
  onComplete,
  onClose,
}: {
  workspace: Workspace;
  employees: Employee[];
  consentText: string;
  onComplete: (loanId: string, token: string) => Promise<void>;
  onClose: () => void;
}) {
  const client = connect();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [copiedCode, setCopiedCode] = useState(false);

  // Step 1: Employee, photo, signature, consent
  const hasActiveEmployees = employees.some((e) => e.active);
  const [empMode, setEmpMode] = useState<"new" | "existing">(
    hasActiveEmployees ? "existing" : "new",
  );
  const [selectedEmpId, setSelectedEmpId] = useState("");
  const [empName, setEmpName] = useState("");
  const [empCode, setEmpCode] = useState("");
  const [empDept, setEmpDept] = useState("");
  const [empPhone, setEmpPhone] = useState("");
  const [empAddress, setEmpAddress] = useState("");
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState("");
  const [consentAccepted, setConsentAccepted] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  const [hasSignature, setHasSignature] = useState(false);

  // Step 2: Device & IMEI
  const [brand, setBrand] = useState("");
  const [model, setModel] = useState("");
  const [serial, setSerial] = useState("");
  const [imei1, setImei1] = useState("");
  const [imei2, setImei2] = useState("");
  const [branch, setBranch] = useState(workspace.branches[0] || "Main");
  const [note, setNote] = useState("");

  // Step 3: QR output
  const [createdLoanId, setCreatedLoanId] = useState("");
  const [createdToken, setCreatedToken] = useState("");
  const [createdEmpLabel, setCreatedEmpLabel] = useState("");
  const [qrMode, setQrMode] = useState<"in_app" | "factory_reset">("in_app");
  const [shopProv, setShopProv] = useState({
    apkUrl: "",
    sha256: "",
    apiBase: "",
  });

  useEffect(() => {
    if (!client) return;
    client
      .from("shops")
      .select("apk_download_url,apk_sha256,api_base_url")
      .eq("id", workspace.shop)
      .maybeSingle()
      .then(({ data }) => {
        if (data) {
          setShopProv({
            apkUrl: String(data.apk_download_url || ""),
            sha256: String(data.apk_sha256 || ""),
            apiBase: String(data.api_base_url || ""),
          });
        }
      });
  }, [client, workspace.shop]);

  // Clean up object URL when photo changes or wizard unmounts
  useEffect(() => {
    return () => {
      if (photoPreview) URL.revokeObjectURL(photoPreview);
    };
  }, [photoPreview]);

  function onPhotoChange(file: File | null) {
    if (photoPreview) URL.revokeObjectURL(photoPreview);
    setPhotoFile(file);
    setPhotoPreview(file ? URL.createObjectURL(file) : "");
  }

  function pointerPos(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  }

  function startDraw(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    drawingRef.current = true;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const { x, y } = pointerPos(e);
    ctx.strokeStyle =
      getComputedStyle(canvas).getPropertyValue("--text-primary").trim() ||
      "currentColor";
    ctx.lineWidth = 2.5;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(x, y);
  }

  function moveDraw(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current || !canvasRef.current) return;
    const ctx = canvasRef.current.getContext("2d");
    if (!ctx) return;
    const { x, y } = pointerPos(e);
    ctx.lineTo(x, y);
    ctx.stroke();
    setHasSignature(true);
  }

  function endDraw() {
    drawingRef.current = false;
  }

  function clearSignature() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    ctx?.clearRect(0, 0, canvas.width, canvas.height);
    setHasSignature(false);
  }

  function validateStep1() {
    setError("");
    if (empMode === "existing") {
      if (!selectedEmpId) {
        setError("Select an active employee to continue.");
        return;
      }
    } else if (empName.trim().length < 2 || !empCode.trim()) {
      setError("Enter the employee's full name and employee code.");
      return;
    }
    if (!consentAccepted) {
      setError("Confirm the employee consent checkbox before continuing.");
      return;
    }
    setStep(2);
  }

  async function submitOnboarding() {
    if (!client) return;
    if (!model.trim() || serial.trim().length < 4) {
      setError(
        "Device model and serial/asset tag (at least 4 characters) are required.",
      );
      return;
    }
    if (imei1.trim() && !/^\d{15}$/.test(imei1.trim())) {
      setError("IMEI 1 must be 15 digits (or leave blank).");
      return;
    }
    if (imei2.trim() && !/^\d{15}$/.test(imei2.trim())) {
      setError("IMEI 2 must be 15 digits (or leave blank).");
      return;
    }

    setBusy(true);
    setError("");
    setFeedback("");
    try {
      let targetEmpId = selectedEmpId;
      let targetName = "";
      let targetCode = "";
      let targetPhone = "";

      if (empMode === "existing") {
        const found = employees.find((e) => e.id === selectedEmpId);
        if (!found) throw new Error("Selected employee not found.");
        targetName = found.name;
        targetCode = found.employee_code;
        targetPhone = found.phone || "9999999999";
      } else {
        const { data: upserted, error: empErr } = await client.rpc(
          "corporate_upsert_employee",
          {
            p_shop: workspace.shop,
            p_id: null,
            p_name: empName.trim(),
            p_employee_code: empCode.trim(),
            p_department: empDept.trim(),
            p_phone: empPhone.trim(),
          },
        );
        if (empErr) throw empErr;
        targetEmpId = String((upserted as { id?: string })?.id || "");
        targetName = empName.trim();
        targetCode = empCode.trim();
        targetPhone = empPhone.trim() || "9999999999";
      }

      if (targetEmpId && photoFile) {
        const ext = (photoFile.name.split(".").pop() || "jpg")
          .toLowerCase()
          .replace(/[^a-z0-9]/g, "");
        await client.storage
          .from("corporate-media")
          .upload(
            `${workspace.shop}/employees/${targetEmpId}-photo.${ext}`,
            photoFile,
            { upsert: true },
          )
          .catch(() => { });
      }

      if (targetEmpId && hasSignature && canvasRef.current) {
        const blob = await new Promise<Blob | null>((resolve) =>
          canvasRef.current?.toBlob(resolve, "image/png"),
        );
        if (blob) {
          await client.storage
            .from("corporate-media")
            .upload(
              `${workspace.shop}/employees/${targetEmpId}-signature.png`,
              blob,
              { upsert: true, contentType: "image/png" },
            )
            .catch(() => { });
        }
      }

      const dueDate = new Date(Date.now() + 30 * 86400000)
        .toISOString()
        .slice(0, 10);
      const { data: saleRes, error: saleErr } = await client.rpc(
        "complete_new_sale",
        {
          p_shop: workspace.shop,
          p_customer_id: null,
          p_customer_mode: "new",
          p_customer_name: targetName,
          p_customer_phone: targetPhone,
          p_customer_email: null,
          p_customer_address: empAddress.trim() || null,
          p_customer_notes: `Corporate employee ${targetCode}`,
          p_device_source: "new",
          p_device_id: null,
          p_brand: brand.trim() || null,
          p_model: model.trim(),
          p_serial: serial.trim(),
          p_imei1: imei1.trim() || null,
          p_imei2: imei2.trim() || null,
          p_branch: branch || workspace.branches[0] || "Main",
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
          p_enrollment_note: note.trim() || `Issued to ${targetCode}`,
          p_issue_token: true,
          p_enrollment_reference: null,
        },
      );
      if (saleErr) throw saleErr;

      const loanId = String(
        (saleRes as { agreement_id?: string; loan_id?: string; id?: string })
          ?.agreement_id ||
        (saleRes as { loan_id?: string })?.loan_id ||
        (saleRes as { id?: string })?.id ||
        "",
      );
      const token = String(
        (saleRes as { enrollment_token?: string })?.enrollment_token || "",
      );
      if (loanId && targetEmpId) {
        await client.rpc("corporate_assign_device", {
          p_shop: workspace.shop,
          p_loan: loanId,
          p_employee_id: targetEmpId,
          p_note: note.trim() || "Initial company asset handover",
        });
      }

      setCreatedLoanId(loanId);
      setCreatedToken(token);
      setCreatedEmpLabel(`${targetName} (${targetCode})`);
      setStep(3);
      if (loanId) await onComplete(loanId, token);
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Could not complete device onboarding.",
      );
    } finally {
      setBusy(false);
    }
  }

  const factoryQrPayload =
    createdLoanId && createdToken && shopProv.apkUrl && shopProv.sha256
      ? JSON.stringify({
        "android.app.extra.PROVISIONING_DEVICE_ADMIN_COMPONENT_NAME":
          "in.emiguard.portal/.EmiguardDeviceAdminReceiver",
        "android.app.extra.PROVISIONING_DEVICE_ADMIN_PACKAGE_DOWNLOAD_LOCATION":
          shopProv.apkUrl,
        "android.app.extra.PROVISIONING_DEVICE_ADMIN_PACKAGE_CHECKSUM":
          shopProv.sha256,
        "android.app.extra.PROVISIONING_LEAVE_ALL_SYSTEM_APPS_ENABLED": true,
        "android.app.extra.PROVISIONING_SKIP_ENCRYPTION": false,
        "android.app.extra.PROVISIONING_ADMIN_EXTRAS_BUNDLE": {
          loan_id: createdLoanId,
          enrollment_token: createdToken,
          api_base_url: shopProv.apiBase.replace(/\/$/, ""),
        },
      })
      : "";

  const inAppQrPayload =
    createdLoanId && createdToken
      ? JSON.stringify({
        agreement_id: createdLoanId,
        enrollment_token: createdToken,
      })
      : "";

  return (
    <section
      className="mdm-card mdm-card-nested"
      aria-label="New company device onboarding wizard"
    >
      <div className="mdm-card-head">
        <div>
          <h2>Issue New Company Device</h2>
          <p>
            Step {step} of 3 —{" "}
            {step === 1
              ? "Employee, Photo, Signature & Consent"
              : step === 2
                ? "Device, IMEI & Handover Details"
                : "Enrollment QR Code & Scan"}
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          leftIcon={<X size={14} />}
          onClick={onClose}
        >
          Close
        </Button>
      </div>

      <div
        className="enrollment-stepper wizard-steps wizard-steps-3"
        aria-label="Onboarding steps"
      >
        {[
          { n: 1, label: "Employee & Consent", icon: UserPlus },
          { n: 2, label: "Device & IMEI", icon: Smartphone },
          { n: 3, label: "QR & Scan", icon: QrCode },
        ].map(({ n, label }) => {
          const isDone = step > n;
          const isActive = step === n;
          return (
            <div
              key={n}
              className={
                isDone
                  ? "wizard-step done"
                  : isActive
                    ? "wizard-step active"
                    : "wizard-step"
              }
            >
              <span className="wizard-step-num" aria-hidden="true">
                {isDone ? <Check size={12} /> : n}
              </span>
              <span>{label}</span>
            </div>
          );
        })}
      </div>

      {error && <AlertBanner tone="danger">{error}</AlertBanner>}
      {feedback && <AlertBanner tone="success">{feedback}</AlertBanner>}

      {step === 1 && (
        <div className="mdm-stack">
          {hasActiveEmployees && (
            <Tabs<"existing" | "new">
              label="Employee source"
              variant="segmented"
              active={empMode}
              onChange={setEmpMode}
              items={[
                { key: "existing", label: "Existing employee" },
                { key: "new", label: "New employee" },
              ]}
            />
          )}

          {empMode === "existing" ? (
            <label className="mdm-field">
              Select active employee
              <select
                className="ds-select"
                value={selectedEmpId}
                onChange={(e) => setSelectedEmpId(e.target.value)}
              >
                <option value="">Choose employee…</option>
                {employees
                  .filter((e) => e.active)
                  .map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name} ({e.employee_code}) · {e.department || "General"}
                    </option>
                  ))}
              </select>
            </label>
          ) : (
            <div className="ds-form-grid">
              <label className="mdm-field">
                Full name
                <input
                  className="ds-input"
                  value={empName}
                  onChange={(e) => setEmpName(e.target.value)}
                  placeholder="e.g. Asha Verma"
                />
              </label>
              <label className="mdm-field">
                Employee code
                <input
                  className="ds-input ds-mono"
                  value={empCode}
                  onChange={(e) => setEmpCode(e.target.value)}
                  placeholder="EMP-101"
                />
              </label>
              <label className="mdm-field">
                Department
                <input
                  className="ds-input"
                  value={empDept}
                  onChange={(e) => setEmpDept(e.target.value)}
                  placeholder="Field Sales"
                />
              </label>
              <label className="mdm-field">
                Mobile number
                <input
                  className="ds-input"
                  value={empPhone}
                  onChange={(e) => setEmpPhone(e.target.value)}
                  placeholder="+91…"
                />
              </label>
              <label className="mdm-field ds-form-span-full">
                Home address (hidden on lock screen by default)
                <input
                  className="ds-input"
                  value={empAddress}
                  onChange={(e) => setEmpAddress(e.target.value)}
                  placeholder="Full address"
                />
              </label>
            </div>
          )}

          <div className="ds-form-grid">
            <div className="mdm-card mdm-card-compact">
              <label className="mdm-field">
                Employee photo (optional, stored privately)
                <input
                  className="ds-file-input"
                  type="file"
                  accept="image/*"
                  capture="user"
                  onChange={(e) => onPhotoChange(e.target.files?.[0] || null)}
                />
              </label>
              {photoPreview && (
                <img
                  src={photoPreview}
                  alt="Employee preview"
                  className="mdm-photo-preview"
                />
              )}
            </div>

            <div className="mdm-card mdm-card-compact">
              <div className="mdm-row mdm-signature-head">
                <span className="mdm-signature-label">EMPLOYEE SIGNATURE</span>
                <Button
                  variant="outline"
                  size="sm"
                  leftIcon={<Eraser size={13} />}
                  onClick={clearSignature}
                >
                  Clear
                </Button>
              </div>
              <canvas
                ref={canvasRef}
                width={420}
                height={130}
                onPointerDown={startDraw}
                onPointerMove={moveDraw}
                onPointerUp={endDraw}
                onPointerLeave={endDraw}
                className="mdm-signature-canvas"
              />
            </div>
          </div>

          <label className="mdm-toggle-card">
            <input
              type="checkbox"
              checked={consentAccepted}
              onChange={(e) => setConsentAccepted(e.target.checked)}
            />
            <span>
              <strong>
                Employee acknowledges &amp; consents to company device
                management
              </strong>
              <small>{consentText}</small>
            </span>
          </label>

          <div className="ds-form-actions">
            <Button
              variant="primary"
              size="sm"
              rightIcon={<ArrowRight size={15} />}
              onClick={validateStep1}
            >
              Continue to Device &amp; IMEI
            </Button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="mdm-stack">
          <div className="ds-form-grid">
            <label className="mdm-field">
              Brand
              <input
                className="ds-input"
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                placeholder="e.g. Samsung / Redmi"
              />
            </label>
            <label className="mdm-field">
              Model *
              <input
                className="ds-input"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                placeholder="e.g. Galaxy A15 / Note 14"
              />
            </label>
            <label className="mdm-field">
              Serial / Asset Tag *
              <input
                className="ds-input ds-mono"
                value={serial}
                onChange={(e) => setSerial(e.target.value)}
                placeholder="e.g. SG-2026-001"
              />
            </label>
            <label className="mdm-field">
              IMEI 1 (15 digits)
              <input
                className="ds-input ds-mono"
                value={imei1}
                onChange={(e) =>
                  setImei1(e.target.value.replace(/\D/g, "").slice(0, 15))
                }
                placeholder="Optional 15-digit IMEI"
              />
            </label>
            <label className="mdm-field">
              IMEI 2 (15 digits)
              <input
                className="ds-input ds-mono"
                value={imei2}
                onChange={(e) =>
                  setImei2(e.target.value.replace(/\D/g, "").slice(0, 15))
                }
                placeholder="Optional 15-digit IMEI"
              />
            </label>
            <label className="mdm-field">
              Branch / Location
              <input
                className="ds-input"
                value={branch}
                onChange={(e) => setBranch(e.target.value)}
              />
            </label>
            <label className="mdm-field ds-form-span-full">
              Handover note
              <input
                className="ds-input"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g. Issued with charger & SIM"
              />
            </label>
          </div>

          <div className="ds-form-actions">
            <Button
              variant="outline"
              size="sm"
              leftIcon={<ArrowLeft size={14} />}
              onClick={() => setStep(1)}
            >
              Back
            </Button>
            <Button
              variant="primary"
              size="sm"
              loading={busy}
              rightIcon={<QrCode size={15} />}
              onClick={() => void submitOnboarding()}
            >
              Create &amp; Generate QR
            </Button>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="mdm-stack">
          <div className="mdm-details-grid">
            <div className="mdm-detail-item">
              <span>Employee</span>
              <strong>{createdEmpLabel}</strong>
            </div>
            <div className="mdm-detail-item">
              <span>Device</span>
              <strong>
                {[brand, model].filter(Boolean).join(" ")} ({serial})
              </strong>
            </div>
            <div className="mdm-detail-item">
              <span>Asset ID</span>
              <strong className="ds-mono">
                {createdLoanId.slice(0, 8).toUpperCase()}
              </strong>
            </div>
          </div>

          <div className="mdm-row">
            <Button
              variant={qrMode === "in_app" ? "primary" : "outline"}
              size="sm"
              onClick={() => setQrMode("in_app")}
            >
              In-App Enrollment QR
            </Button>
            <Button
              variant={qrMode === "factory_reset" ? "primary" : "outline"}
              size="sm"
              disabled={!factoryQrPayload}
              onClick={() => setQrMode("factory_reset")}
            >
              Factory-Reset Device Owner QR
            </Button>
          </div>

          <div className="mdm-qr-card">
            {qrMode === "in_app" && inAppQrPayload ? (
              <>
                <QrCodeSvg
                  value={inAppQrPayload}
                  size={220}
                  label="In-app enrollment QR"
                />
                <small className="ds-caption">
                  Open the Safety Guard app on the employee's phone and scan
                  this QR code.
                </small>
              </>
            ) : factoryQrPayload ? (
              <>
                <QrCodeSvg
                  value={factoryQrPayload}
                  size={220}
                  label="Factory-reset Device Owner QR"
                />
                <small className="ds-caption">
                  On a wiped phone's Welcome screen, connect to Wi-Fi and tap 6
                  times to scan this QR.
                </small>
              </>
            ) : (
              <small className="ds-caption">
                No enrollment token returned — use the Assets tab to generate a
                fresh QR.
              </small>
            )}

            {createdLoanId && createdToken && (
              <Button
                variant="outline"
                size="sm"
                leftIcon={copiedCode ? <Check size={14} /> : <Copy size={14} />}
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(
                      `EMIGUARD:ACT:1:${createdLoanId}:${createdToken}`,
                    );
                    setCopiedCode(true);
                    setFeedback("Compact activation code copied to clipboard.");
                    window.setTimeout(() => setCopiedCode(false), 1800);
                  } catch {
                    setFeedback("Copy unavailable — scan the QR code directly.");
                  }
                }}
              >
                {copiedCode ? "Copied code" : "Copy activation code"}
              </Button>
            )}
          </div>

          <div className="ds-form-actions">
            <Button
              variant="primary"
              size="sm"
              leftIcon={<Check size={15} />}
              onClick={onClose}
            >
              Done — View in Assets
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}