import { useEffect, useState, type FormEvent } from "react";
import type { Workspace } from "./model";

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
      },
      () => {},
    );
    return () => {
      active = false;
    };
  }, [api, workspace.shop, workspace.role]);

  if (!api || workspace.role !== "owner") return null;

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setStatus("");
    setError("");
    try {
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
      setStatus("Saved GRO, UPI, KFS late-fee, and Android provisioning defaults.");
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
    <section className="panel">
      <h2>RBI-2026 Compliance, GRO &amp; UPI</h2>
      <p>
        Grievance Redressal Officer (GRO) details are embedded into every new KFS,
        agreement PDF, receipt, and borrower device screen.
      </p>
      <form className="staff" onSubmit={(e) => void submit(e)}>
        <div className="fields">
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
            Merchant UPI VPA (for Pay Now link)
            <input
              maxLength={128}
              value={upiVpa}
              onChange={(e) => setUpiVpa(e.target.value)}
              placeholder="shop@upi"
            />
          </label>
          <label>
            KFS late fee (bps, max 500 = 5%)
            <input
              type="number"
              min={0}
              max={500}
              value={lateFeeBps}
              onChange={(e) => setLateFeeBps(e.target.value)}
            />
          </label>
        </div>
        <h3>Android Enterprise QR Provisioning Defaults</h3>
        <p className="wizard-hint">
          Used automatically in New Sale Step 3 and Agreement details to render a scannable
          factory-reset provisioning QR code.
        </p>
        <div className="fields">
          <label>
            Signed APK HTTPS URL
            <input
              type="url"
              value={apkDownloadUrl}
              onChange={(e) => setApkDownloadUrl(e.target.value)}
              placeholder="https://downloads.example.com/EMIGuard.apk"
            />
          </label>
          <label>
            APK SHA-256 checksum (43-char Base64URL)
            <input
              type="text"
              maxLength={43}
              value={apkSha256}
              onChange={(e) => setApkSha256(e.target.value)}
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
        <button className="primary" disabled={busy}>
          Save compliance settings
        </button>
        {error && <div role="alert">{error}</div>}
        {status && <div role="status">{status}</div>}
      </form>
    </section>
  );
}
