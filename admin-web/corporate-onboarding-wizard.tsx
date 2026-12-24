import { useEffect, useRef, useState } from "react";
import { Check, Copy, QrCode, Smartphone, UserPlus, Eraser, ArrowLeft, ArrowRight } from "lucide-react";
import type { Workspace } from "./model";
import { connect } from "./hosted";
import { QrCodeSvg } from "./qr-code";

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

  // Step 1: Employee, photo, signature, consent
  const [empMode, setEmpMode] = useState<"new" | "existing">(employees.some((e) => e.active) ? "existing" : "new");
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
  const [shopProv, setShopProv] = useState({ apkUrl: "", sha256: "", apiBase: "" });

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
  }, [workspace.shop]);

  function onPhotoChange(file: File | null) {
    setPhotoFile(file);
    if (!file) {
      setPhotoPreview("");
      return;
    }
    const url = URL.createObjectURL(file);
    setPhotoPreview(url);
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
    ctx.strokeStyle = "#0f172a";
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
    } else {
      if (empName.trim().length < 2 || !empCode.trim()) {
        setError("Enter the employee's full name and employee code.");
        return;
      }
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
      setError("Device model and serial/asset tag (at least 4 characters) are required.");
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
        const { data: upserted, error: empErr } = await client.rpc("corporate_upsert_employee", {
          p_shop: workspace.shop,
          p_id: null,
          p_name: empName.trim(),
          p_employee_code: empCode.trim(),
          p_department: empDept.trim(),
          p_phone: empPhone.trim(),
        });
        if (empErr) throw empErr;
        targetEmpId = String((upserted as { id?: string })?.id || "");
        targetName = empName.trim();
        targetCode = empCode.trim();
        targetPhone = empPhone.trim() || "9999999999";
      }

      // Upload employee photo & signature to private corporate-media bucket (non-blocking if bucket rejects)
      if (targetEmpId && photoFile) {
        const ext = (photoFile.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "");
        await client.storage
          .from("corporate-media")
          .upload(`${workspace.shop}/employees/${targetEmpId}-photo.${ext}`, photoFile, { upsert: true })
          .catch(() => {});
      }
      if (targetEmpId && hasSignature && canvasRef.current) {
        const blob = await new Promise<Blob | null>((resolve) => canvasRef.current?.toBlob(resolve, "image/png"));
        if (blob) {
          await client.storage
            .from("corporate-media")
            .upload(`${workspace.shop}/employees/${targetEmpId}-signature.png`, blob, { upsert: true, contentType: "image/png" })
            .catch(() => {});
        }
      }

      const dueDate = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
      const { data: saleRes, error: saleErr } = await client.rpc("complete_new_sale", {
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
      });
      if (saleErr) throw saleErr;

      const loanId = String(
        (saleRes as { agreement_id?: string; loan_id?: string; id?: string })?.agreement_id ||
          (saleRes as { loan_id?: string })?.loan_id ||
          (saleRes as { id?: string })?.id ||
          "",
      );
      const token = String((saleRes as { enrollment_token?: string })?.enrollment_token || "");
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
      setError(e instanceof Error ? e.message : "Could not complete device onboarding.");
    } finally {
      setBusy(false);
    }
  }

  const factoryQrPayload =
    createdLoanId && createdToken && shopProv.apkUrl && shopProv.sha256
      ? JSON.stringify({
          "android.app.extra.PROVISIONING_DEVICE_ADMIN_COMPONENT_NAME":
            "in.emiguard.portal/.EmiguardDeviceAdminReceiver",
          "android.app.extra.PROVISIONING_DEVICE_ADMIN_PACKAGE_DOWNLOAD_LOCATION": shopProv.apkUrl,
          "android.app.extra.PROVISIONING_DEVICE_ADMIN_PACKAGE_CHECKSUM": shopProv.sha256,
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
      ? JSON.stringify({ agreement_id: createdLoanId, enrollment_token: createdToken })
      : "";

  return (
    <section className="mdm-card" aria-label="New company device onboarding wizard">
      <div className="mdm-card-head">
        <div>
          <h2>Issue New Company Device</h2>
          <p>Step {step} of 3 — {step === 1 ? "Employee, Photo, Signature & Consent" : step === 2 ? "Device, IMEI & Handover Details" : "Enrollment QR Code & Scan"}</p>
        </div>
        <button type="button" className="mdm-btn" onClick={onClose}>Close</button>
      </div>

      <div className="mdm-row" style={{ gap: 8 }}>
        {[
          { n: 1, label: "1. Employee & Consent", icon: UserPlus },
          { n: 2, label: "2. Device & IMEI", icon: Smartphone },
          { n: 3, label: "3. QR & Scan", icon: QrCode },
        ].map(({ n, label, icon: Icon }) => (
          <span
            key={n}
            className={`mdm-pill ${step === n ? "is-active" : step > n ? "is-active" : "is-muted"}`}
            style={{ padding: "6px 12px" }}
          >
            {step > n ? <Check size={13} /> : <Icon size={13} />} {label}
          </span>
        ))}
      </div>

      {error && <div className="mdm-banner is-error" role="alert">{error}</div>}
      {feedback && <div className="mdm-banner is-success" role="status">{feedback}</div>}

      {step === 1 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {employees.some((e) => e.active) && (
            <div className="mdm-row">
              <button type="button" className={`mdm-btn ${empMode === "existing" ? "is-primary" : ""}`} onClick={() => setEmpMode("existing")}>
                Existing employee
              </button>
              <button type="button" className={`mdm-btn ${empMode === "new" ? "is-primary" : ""}`} onClick={() => setEmpMode("new")}>
                + New employee
              </button>
            </div>
          )}

          {empMode === "existing" ? (
            <label className="mdm-field">
              Select active employee
              <select value={selectedEmpId} onChange={(e) => setSelectedEmpId(e.target.value)}>
                <option value="">Choose employee…</option>
                {employees.filter((e) => e.active).map((e) => (
                  <option key={e.id} value={e.id}>{e.name} ({e.employee_code}) · {e.department || "General"}</option>
                ))}
              </select>
            </label>
          ) : (
            <div className="mdm-fields">
              <label className="mdm-field">Full name<input value={empName} onChange={(e) => setEmpName(e.target.value)} placeholder="e.g. Asha Verma" /></label>
              <label className="mdm-field">Employee code<input value={empCode} onChange={(e) => setEmpCode(e.target.value)} placeholder="EMP-101" /></label>
              <label className="mdm-field">Department<input value={empDept} onChange={(e) => setEmpDept(e.target.value)} placeholder="Field Sales" /></label>
              <label className="mdm-field">Mobile number<input value={empPhone} onChange={(e) => setEmpPhone(e.target.value)} placeholder="+91…" /></label>
              <label className="mdm-field" style={{ gridColumn: "1 / -1" }}>Home address (hidden on lock screen by default)<input value={empAddress} onChange={(e) => setEmpAddress(e.target.value)} placeholder="Full address" /></label>
            </div>
          )}

          <div className="mdm-fields">
            <div className="mdm-card" style={{ padding: 14 }}>
              <label className="mdm-field">
                Employee photo (optional, stored privately)
                <input type="file" accept="image/*" capture="user" onChange={(e) => onPhotoChange(e.target.files?.[0] || null)} />
              </label>
              {photoPreview && (
                <img src={photoPreview} alt="Employee preview" style={{ width: 96, height: 96, objectFit: "cover", borderRadius: 12, border: "1px solid var(--border-color)" }} />
              )}
            </div>

            <div className="mdm-card" style={{ padding: 14 }}>
              <div className="mdm-row" style={{ justifyContent: "space-between" }}>
                <span style={{ fontSize: 12, fontWeight: 600, color: "var(--muted)" }}>EMPLOYEE SIGNATURE</span>
                <button type="button" className="mdm-btn" style={{ minHeight: 32, padding: "4px 10px" }} onClick={clearSignature}>
                  <Eraser size={13} /> Clear
                </button>
              </div>
              <canvas
                ref={canvasRef}
                width={420}
                height={130}
                onPointerDown={startDraw}
                onPointerMove={moveDraw}
                onPointerUp={endDraw}
                onPointerLeave={endDraw}
                style={{ width: "100%", height: 120, background: "#ffffff", borderRadius: 10, border: "1px solid var(--border-color)", touchAction: "none", cursor: "crosshair" }}
              />
            </div>
          </div>

          <label className="mdm-toggle-card">
            <input type="checkbox" checked={consentAccepted} onChange={(e) => setConsentAccepted(e.target.checked)} />
            <span>
              <strong>Employee acknowledges &amp; consents to company device management</strong>
              <small>{consentText}</small>
            </span>
          </label>

          <div className="mdm-row">
            <button type="button" className="mdm-btn is-primary" onClick={validateStep1}>
              Continue to Device &amp; IMEI <ArrowRight size={15} />
            </button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div className="mdm-fields">
            <label className="mdm-field">Brand<input value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="e.g. Samsung / Redmi" /></label>
            <label className="mdm-field">Model *<input value={model} onChange={(e) => setModel(e.target.value)} placeholder="e.g. Galaxy A15 / Note 5 Pro" /></label>
            <label className="mdm-field">Serial / Asset Tag *<input value={serial} onChange={(e) => setSerial(e.target.value)} placeholder="e.g. SG-2026-001" /></label>
            <label className="mdm-field">IMEI 1 (15 digits)<input value={imei1} onChange={(e) => setImei1(e.target.value.replace(/\D/g, "").slice(0, 15))} placeholder="Optional 15-digit IMEI" /></label>
            <label className="mdm-field">IMEI 2 (15 digits)<input value={imei2} onChange={(e) => setImei2(e.target.value.replace(/\D/g, "").slice(0, 15))} placeholder="Optional 15-digit IMEI" /></label>
            <label className="mdm-field">Branch / Location<input value={branch} onChange={(e) => setBranch(e.target.value)} /></label>
            <label className="mdm-field" style={{ gridColumn: "1 / -1" }}>Handover note<input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Issued with charger & SIM" /></label>
          </div>

          <div className="mdm-row">
            <button type="button" className="mdm-btn" onClick={() => setStep(1)}>
              <ArrowLeft size={15} /> Back
            </button>
            <button type="button" className="mdm-btn is-primary" disabled={busy} onClick={() => void submitOnboarding()}>
              {busy ? "Creating asset…" : "Create & Generate QR"} <QrCode size={15} />
            </button>
          </div>
        </div>
      )}

      {step === 3 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div className="mdm-details-grid">
            <div className="mdm-detail-item"><span>Employee</span><strong>{createdEmpLabel}</strong></div>
            <div className="mdm-detail-item"><span>Device</span><strong>{[brand, model].filter(Boolean).join(" ")} ({serial})</strong></div>
            <div className="mdm-detail-item"><span>Asset ID</span><strong>{createdLoanId.slice(0, 8).toUpperCase()}</strong></div>
          </div>

          <div className="mdm-row">
            <button type="button" className={`mdm-btn ${qrMode === "in_app" ? "is-primary" : ""}`} onClick={() => setQrMode("in_app")}>
              In-App Enrollment QR
            </button>
            <button type="button" className={`mdm-btn ${qrMode === "factory_reset" ? "is-primary" : ""}`} disabled={!factoryQrPayload} onClick={() => setQrMode("factory_reset")}>
              Factory-Reset Device Owner QR
            </button>
          </div>

          <div className="mdm-qr-card">
            {qrMode === "in_app" && inAppQrPayload ? (
              <>
                <QrCodeSvg value={inAppQrPayload} size={220} label="In-app enrollment QR" />
                <small>Open the Safety Guard app on the employee's phone and scan this QR code.</small>
              </>
            ) : factoryQrPayload ? (
              <>
                <QrCodeSvg value={factoryQrPayload} size={220} label="Factory-reset Device Owner QR" />
                <small>On a wiped phone's Welcome screen, connect to Wi-Fi and tap 6 times to scan this QR.</small>
              </>
            ) : (
              <small>No enrollment token returned — use the Assets tab to generate a fresh QR.</small>
            )}

            {createdLoanId && createdToken && (
              <button
                type="button"
                className="mdm-btn"
                onClick={() => {
                  void navigator.clipboard?.writeText(`EMIGUARD:ACT:1:${createdLoanId}:${createdToken}`);
                  setFeedback("Compact activation code copied to clipboard.");
                }}
              >
                <Copy size={14} /> Copy activation code
              </button>
            )}
          </div>

          <div className="mdm-row">
            <button type="button" className="mdm-btn is-primary" onClick={onClose}>
              <Check size={15} /> Done — View in Assets
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
