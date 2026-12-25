import {ownerUpiUri} from "../../../shared/lib/upi";
import { useEffect, useState, type FormEvent } from "react";
import { CheckCircle2, MapPin, ShieldCheck, Smartphone, AlertCircle } from "lucide-react";
import type { Workspace } from "../../../shared/types/model";
import { isValidApiBaseUrl, isValidApkSha256, isValidHttpsUrl } from "../../../shared/lib/sale-utils";

export function ComplianceSettings({ workspace }: { workspace: Workspace }) {
  const api = workspace.compliance;
  const [groName, setGroName] = useState("");
  const [groEmail, setGroEmail] = useState("");
  const [groPhone, setGroPhone] = useState("");
  const [upiVpa, setUpiVpa] = useState("");
  const [lateFeeBps, setLateFeeBps] = useState("0");
  const [apkDownloadUrl, setApkDownloadUrl] = useState("");
  const [apkSha256, setApkSha256] = useState("");
  const [apiBaseUrl, setApiBaseUrl] = useState(
    () => import.meta.env.VITE_SUPABASE_URL || "",
  );
  const [shopAddress, setShopAddress] = useState("");
  const [shopPhone, setShopPhone] = useState("");
  const [shopMapsUrl, setShopMapsUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!api || workspace.role !== "owner") return;
    let active = true;
    api.loadShop().then(
      (data) => {
        if (!active) return;
        setGroName(data.groName);
        setGroEmail(data.groEmail);
        setGroPhone(data.groPhone);
        setUpiVpa(data.upiVpa);
        setLateFeeBps(String(data.lateFeeBps));
        if (data.apkDownloadUrl !== undefined) setApkDownloadUrl(data.apkDownloadUrl);
        if (data.apkSha256 !== undefined) setApkSha256(data.apkSha256);
        if (data.apiBaseUrl) setApiBaseUrl(data.apiBaseUrl);
        if (data.shopAddress !== undefined) setShopAddress(data.shopAddress);
        if (data.shopPhone !== undefined) setShopPhone(data.shopPhone);
        if (data.shopMapsUrl !== undefined) setShopMapsUrl(data.shopMapsUrl);
      },
      () => {},
    );
    return () => {
      active = false;
    };
  }, [api, workspace.shop, workspace.role]);

  if (!api || workspace.role !== "owner") return null;

  const qrConfigured =
    isValidHttpsUrl(apkDownloadUrl) &&
    isValidApkSha256(apkSha256) &&
    isValidApiBaseUrl(apiBaseUrl);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setStatus("");
    setError("");
    try {
      if (upiVpa.trim() && !ownerUpiUri(upiVpa,workspace.name)) throw new Error("Enter a valid owner UPI ID, such as shop@upi.");
      await api!.updateShop({
        groName: groName.trim(),
        groEmail: groEmail.trim(),
        groPhone: groPhone.trim(),
        upiVpa: upiVpa.trim(),
        lateFeeBps: Math.max(0, Math.min(500, Number(lateFeeBps) || 0)),
      });
      if (api!.updateProvisioning && (apkDownloadUrl.trim() || apkSha256.trim() || apiBaseUrl.trim())) {
        await api!.updateProvisioning({
          apkDownloadUrl: apkDownloadUrl.trim(),
          apkSha256: apkSha256.trim(),
          apiBaseUrl: apiBaseUrl.trim(),
        });
      }
      if (api!.updateSupport && (shopAddress.trim() || shopPhone.trim() || shopMapsUrl.trim())) {
        await api!.updateSupport({
          shopAddress: shopAddress.trim(),
          shopPhone: shopPhone.trim(),
          shopMapsUrl: shopMapsUrl.trim(),
        });
      }
      setStatus("Saved GRO, UPI, shop support, KFS late-fee, and provisioning defaults.");
    } catch (err) {
      setError(
        err && typeof err === "object" && "message" in err
          ? String((err as { message: unknown }).message)
          : "Unable to save compliance settings.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="settings-stack" onSubmit={(e) => void submit(e)}>
      <section className="panel settings-card">
        <div className="settings-card-head">
          <span className="settings-icon">
            <ShieldCheck size={18} aria-hidden="true" />
          </span>
          <div>
            <h2>RBI-2026 Compliance, GRO &amp; UPI</h2>
            <p>
              Grievance Redressal Officer (GRO) details are embedded into every new KFS,
              agreement PDF, receipt, and borrower device screen.
            </p>
          </div>
        </div>
        <div className="settings-grid">
          <label>
            GRO full name
            <input
              maxLength={120}
              value={groName}
              onChange={(e) => setGroName(e.target.value)}
              placeholder="Officer name"
            />
          </label>
          <label>
            GRO email
            <input
              type="email"
              maxLength={160}
              value={groEmail}
              onChange={(e) => setGroEmail(e.target.value)}
              placeholder="gro@shop.example"
            />
          </label>
          <label>
            GRO phone
            <input
              maxLength={20}
              value={groPhone}
              onChange={(e) => setGroPhone(e.target.value)}
              placeholder="+91 9876543210"
            />
          </label>
          <label>
            Owner UPI ID (payment QR)
            <input
              maxLength={128}
              value={upiVpa}
              onChange={(e) => setUpiVpa(e.target.value)}
              placeholder="shop@upi"
            />
          </label>
          <label className="settings-span-2">
            KFS late fee (bps, max 500 = 5%)
            <div className="settings-inline-field">
              <input
                type="number"
                min={0}
                max={500}
                value={lateFeeBps}
                onChange={(e) => setLateFeeBps(e.target.value)}
              />
              <small>
                Effective fee: {((Math.max(0, Math.min(500, Number(lateFeeBps) || 0))) / 100).toFixed(2)}%
              </small>
            </div>
          </label>
        </div>
      </section>

      <section className="panel settings-card">
        <div className="settings-card-head">
          <span className="settings-icon">
            <Smartphone size={18} aria-hidden="true" />
          </span>
          <div className="settings-head-main">
            <h2>Android Enterprise QR Provisioning Defaults</h2>
            <p>
              Used automatically in Agreement details and Device Control Centre to render a
              scannable factory-reset provisioning QR code.
            </p>
          </div>
          <span className={`financing-state-pill ${qrConfigured ? "st-released" : "st-reminder"}`}>
            {qrConfigured ? "QR Ready" : "Not configured"}
          </span>
        </div>
        <div className="settings-grid">
          <label className="settings-span-2">
            Signed APK HTTPS URL
            <input
              type="url"
              value={apkDownloadUrl}
              onChange={(e) => setApkDownloadUrl(e.target.value)}
              placeholder="https://github.com/.../releases/download/.../EMIGuard-debug.apk"
            />
          </label>
          <label>
            APK SHA-256 checksum (43-char Base64URL)
            <input
              type="text"
              className="settings-mono"
              maxLength={43}
              value={apkSha256}
              onChange={(e) => setApkSha256(e.target.value.trim())}
              placeholder="From scripts/compute-apk-checksum.mjs"
            />
          </label>
          <label>
            API base URL (HTTPS)
            <input
              type="url"
              value={apiBaseUrl}
              onChange={(e) => setApiBaseUrl(e.target.value)}
              placeholder="https://your-project.supabase.co"
            />
          </label>
        </div>
        <div className="settings-tip" style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <small>
            Must be a public direct HTTPS download URL and the exact 43-char URL-safe Base64 SHA-256 checksum.
          </small>
          <button
            type="button"
            className="outline"
            onClick={() => {
              void navigator.clipboard?.writeText("node scripts/compute-apk-checksum.mjs path/to/SafetyGuard-MDM.apk");
              setStatus("Checksum command copied to clipboard.");
            }}
          >
            Copy checksum command
          </button>
        </div>
      </section>

      <section className="panel settings-card">
        <div className="settings-card-head">
          <span className="settings-icon">
            <MapPin size={18} aria-hidden="true" />
          </span>
          <div>
            <h2>Shop Address &amp; Support Contact</h2>
            <p>
              Static contact &amp; Google Maps link shown on borrower screens for in-person help
              (zero background GPS tracking).
            </p>
          </div>
        </div>
        <div className="settings-grid">
          <label className="settings-span-2">
            Shop address
            <input
              type="text"
              maxLength={400}
              value={shopAddress}
              onChange={(e) => setShopAddress(e.target.value)}
              placeholder="Shop no., street, city, PIN"
            />
          </label>
          <label>
            Shop support phone
            <input
              type="text"
              maxLength={20}
              value={shopPhone}
              onChange={(e) => setShopPhone(e.target.value)}
              placeholder="+91 9876543210"
            />
          </label>
          <label>
            Google Maps HTTPS link
            <input
              type="url"
              value={shopMapsUrl}
              onChange={(e) => setShopMapsUrl(e.target.value)}
              placeholder="https://maps.google.com/?q=..."
            />
          </label>
        </div>
      </section>

      <div className="settings-footer">
        <div className="settings-feedback">
          {error && (
            <div className="settings-alert error" role="alert">
              <AlertCircle size={15} aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}
          {status && (
            <div className="settings-alert ok" role="status">
              <CheckCircle2 size={15} aria-hidden="true" />
              <span>{status}</span>
            </div>
          )}
        </div>
        <button className="primary settings-save-btn" disabled={busy}>
          {busy ? "Saving…" : "Save compliance settings"}
        </button>
      </div>
    </form>
  );
}
