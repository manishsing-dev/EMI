import { useRef, useState } from "react";
import {
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  Link2,
  Printer,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Smartphone,
} from "lucide-react";
import { QrCodeSvg } from "../../../shared/components/qr-code";
import {
  buildCustomerLinkUrl,
  buildEnrollmentReferenceCode,
  customerInvitationPayload,
  maskCredential,
} from "../../../shared/lib/sale-utils";
import type { Row, Workspace } from "../../../shared/types/model";

interface AgreementQrPairingProps {
  current: Row;
  owner: boolean;
  workspace: Workspace;
  primaryQrValue: string;
  provPayload: unknown;
  issuedToken: string;
  activationCode: string;
  persistedRef: string;
  isAlreadyEnrolled: boolean;
  revealToken: boolean;
  setRevealToken: (updater: (v: boolean) => boolean) => void;
  enrollmentBusy: boolean;
  setEnrollmentBusy: (v: boolean) => void;
  customerQr: { loan: string; code: string; expires: string } | null;
  setCustomerQr: (qr: { loan: string; code: string; expires: string } | null) => void;
  portalLink: string;
  setPortalLink: (link: string) => void;
  setIssuedToken: (tok: string) => void;
  setLinkNotice: (msg: string) => void;
  fail: (msg: string) => void;
  onReload: () => Promise<void>;
}

type QrMode = "device" | "customer" | "statement";

function downloadSvgFromContainer(container: HTMLElement | null, filename: string): boolean {
  const svg = container?.querySelector("svg");
  if (!svg) return false;
  const serialized = new XMLSerializer().serializeToString(svg);
  const blob = new Blob([serialized], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
  return true;
}

export function AgreementQrPairing({
  current,
  owner,
  workspace,
  primaryQrValue,
  provPayload,
  issuedToken,
  activationCode,
  persistedRef,
  isAlreadyEnrolled,
  revealToken,
  setRevealToken,
  enrollmentBusy,
  setEnrollmentBusy,
  customerQr,
  setCustomerQr,
  portalLink,
  setPortalLink,
  setIssuedToken,
  setLinkNotice,
  fail,
  onReload,
}: AgreementQrPairingProps) {
  const canCustomerQr = owner && Boolean(workspace.deviceRegistry?.issueQrSession);
  const canStatementLink = owner && Boolean(workspace.manageBorrowerLink);
  const [mode, setMode] = useState<QrMode>("device");
  const [confirmRegen, setConfirmRegen] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const deviceQrRef = useRef<HTMLDivElement>(null);
  const customerQrRef = useRef<HTMLDivElement>(null);
  const statementQrRef = useRef<HTMLDivElement>(null);

  const activeCustomerQr = customerQr && customerQr.loan === current.id ? customerQr : null;
  const shortId = current.id.slice(0, 8);

  async function copyText(id: string, value: string, successMessage: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      setLinkNotice(successMessage);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      setLinkNotice("Select and copy the code manually.");
    }
  }

  async function issueDeviceToken() {
    setEnrollmentBusy(true);
    setConfirmRegen(false);
    fail("");
    try {
      if (!workspace.deviceFinancing) {
        throw new Error("Device enrollment backend is unavailable in this environment.");
      }
      const tok = await workspace.deviceFinancing.issueEnrollmentToken(current.id);
      setIssuedToken(tok);
      setRevealToken(() => false);
      setLinkNotice("Enrollment QR generated. Ready to scan on the device.");
      await onReload();
    } catch (err) {
      fail(err instanceof Error ? err.message : "Could not issue enrollment token.");
    } finally {
      setEnrollmentBusy(false);
    }
  }

  async function issueCustomerAppQr() {
    setEnrollmentBusy(true);
    setCustomerQr(null);
    fail("");
    try {
      const qr = await workspace.deviceRegistry!.issueQrSession!(current.id, "customer_link", 15);
      if (qr.qr_kind !== "customer_link" || !(Date.parse(qr.expires_at) > Date.now())) {
        throw new Error("Invalid invitation response");
      }
      customerInvitationPayload(qr.code);
      setCustomerQr({ loan: current.id, code: qr.code, expires: qr.expires_at });
      setLinkNotice("Customer agreement QR ready (single-use, valid 15 minutes).");
    } catch {
      fail("Could not create the app agreement QR.");
    } finally {
      setEnrollmentBusy(false);
    }
  }

  async function updateStatementLink(revoke: boolean) {
    setEnrollmentBusy(true);
    fail("");
    setLinkNotice("");
    setPortalLink("");
    try {
      const code = await workspace.manageBorrowerLink!(current.id, revoke);
      if (code) {
        setPortalLink(
          buildCustomerLinkUrl(location.origin, import.meta.env.BASE_URL, current.id, code),
        );
      }
      setLinkNotice(revoke ? "Statement link revoked." : "24-hour statement link ready.");
    } catch {
      fail("Could not update statement link. Retry.");
    } finally {
      setEnrollmentBusy(false);
    }
  }

  return (
    <section className="qr-hub" aria-label="QR pairing and sharing">
      <div className="qr-hub-header">
        <div>
          <h3 className="qr-hub-title u-m-0">
            {isAlreadyEnrolled ? "Re-pair & share links" : "Enrollment QR & pairing"}
          </h3>
          <p className="location-empty-note u-m-0">
            Keep device enrollment separate from customer account linking and read-only statement links.
          </p>
        </div>

        {(canCustomerQr || canStatementLink) && (
          <div className="qr-hub-tabs" role="tablist" aria-label="QR pairing modes">
            <button
              type="button"
              role="tab"
              aria-selected={mode === "device"}
              className={mode === "device" ? "qr-hub-tab is-active" : "qr-hub-tab"}
              onClick={() => setMode("device")}
            >
              <Smartphone size={14} aria-hidden="true" />
              <span>Device</span>
            </button>
            {canCustomerQr && (
              <button
                type="button"
                role="tab"
                aria-selected={mode === "customer"}
                className={mode === "customer" ? "qr-hub-tab is-active" : "qr-hub-tab"}
                onClick={() => setMode("customer")}
              >
                <ShieldCheck size={14} aria-hidden="true" />
                <span>Customer app</span>
              </button>
            )}
            {canStatementLink && (
              <button
                type="button"
                role="tab"
                aria-selected={mode === "statement"}
                className={mode === "statement" ? "qr-hub-tab is-active" : "qr-hub-tab"}
                onClick={() => setMode("statement")}
              >
                <Link2 size={14} aria-hidden="true" />
                <span>Statement link</span>
              </button>
            )}
          </div>
        )}
      </div>

      {mode === "device" && (
        <div className="qr-hub-panel" role="tabpanel">
          <div className="qr-hub-stage" ref={deviceQrRef}>
            {primaryQrValue ? (
              <div className="qr-hub-frame qr-printable">
                <QrCodeSvg
                  value={primaryQrValue}
                  size={provPayload ? 204 : 192}
                  label={
                    provPayload
                      ? "Android Enterprise provisioning QR code"
                      : "EMIGuard Android app activation QR code"
                  }
                />
                <span className="qr-hub-caption">
                  {provPayload ? "Android Enterprise Device Owner QR" : "Installed app activation QR"}
                </span>
                <small className="location-empty-note">
                  {current.model} · #{shortId}
                </small>
              </div>
            ) : (
              <div className="qr-hub-empty">
                <QrCode size={28} aria-hidden="true" />
                <strong>
                  {current.has_active_token ? "Invitation already active" : "Enrollment not started"}
                </strong>
                <small className="location-empty-note">
                  {current.has_active_token && current.enrollment_token_expires_at
                    ? `Current invitation expires ${new Date(current.enrollment_token_expires_at).toLocaleDateString("en-IN")}.`
                    : "Issue a one-time QR code to enroll this smartphone."}
                </small>
              </div>
            )}
          </div>

          <div className="qr-hub-side">
            <ol className="qr-steps">
              <li>
                <strong>Generate the QR</strong> using the button below to create a unique, expiring enrollment credential.
              </li>
              <li>
                <strong>Scan on the customer device</strong> from the {provPayload ? "factory-reset Welcome screen (tap 6 times)" : "EMIGuard Android app setup screen"}.
              </li>
              <li>
                <strong>Wait for verification</strong> — enrollment status updates only after the device confirms back to the backend.
              </li>
            </ol>

            {issuedToken && (
              <div className="qr-credential-box">
                <div className="qr-credential-head">
                  <span>Activation code (masked)</span>
                  <button
                    type="button"
                    className="link"
                    onClick={() => setRevealToken((v) => !v)}
                  >
                    {revealToken ? <EyeOff size={13} /> : <Eye size={13} />}
                    {revealToken ? "Hide" : "Reveal"}
                  </button>
                </div>
                <code className="qr-credential-value">
                  {revealToken
                    ? activationCode
                    : `${shortId}:${maskCredential(issuedToken, 4)}`}
                </code>
                <div className="qr-action-row">
                  <button
                    type="button"
                    className="outline"
                    onClick={() =>
                      void copyText("device-code", activationCode, "Activation code copied.")
                    }
                  >
                    {copiedId === "device-code" ? <Check size={14} /> : <Copy size={14} />}
                    {copiedId === "device-code" ? "Copied" : "Copy code"}
                  </button>
                  {primaryQrValue && (
                    <>
                      <button
                        type="button"
                        className="outline"
                        onClick={() => {
                          if (
                            downloadSvgFromContainer(
                              deviceQrRef.current,
                              `emiguard-enrollment-${shortId}.svg`,
                            )
                          ) {
                            setLinkNotice("Enrollment QR downloaded as SVG.");
                          }
                        }}
                      >
                        <Download size={14} />
                        Download
                      </button>
                      <button
                        type="button"
                        className="outline"
                        onClick={() => window.print()}
                      >
                        <Printer size={14} />
                        Print
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}

            {owner && !issuedToken && primaryQrValue && (
              <div className="qr-action-row">
                <button
                  type="button"
                  className="outline"
                  onClick={() => {
                    if (
                      downloadSvgFromContainer(
                        deviceQrRef.current,
                        `emiguard-enrollment-${shortId}.svg`,
                      )
                    ) {
                      setLinkNotice("Enrollment QR downloaded as SVG.");
                    }
                  }}
                >
                  <Download size={14} />
                  Download
                </button>
                <button type="button" className="outline" onClick={() => window.print()}>
                  <Printer size={14} />
                  Print
                </button>
              </div>
            )}

            {owner && (
              <div className="qr-regen-area">
                {current.has_active_token && !confirmRegen ? (
                  <button
                    type="button"
                    className="outline"
                    disabled={enrollmentBusy}
                    onClick={() => setConfirmRegen(true)}
                  >
                    <RefreshCw size={14} />
                    Regenerate pairing QR
                  </button>
                ) : current.has_active_token && confirmRegen ? (
                  <div className="qr-confirm-box" role="alert">
                    <small>
                      Regenerating issues a new one-time pairing credential. Previous unused invitations may stop working immediately.
                    </small>
                    <div className="qr-action-row">
                      <button
                        type="button"
                        className="primary"
                        disabled={enrollmentBusy}
                        onClick={() => void issueDeviceToken()}
                      >
                        {enrollmentBusy ? "Generating…" : "Confirm regenerate"}
                      </button>
                      <button
                        type="button"
                        className="outline"
                        disabled={enrollmentBusy}
                        onClick={() => setConfirmRegen(false)}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="primary"
                    disabled={enrollmentBusy}
                    onClick={() => void issueDeviceToken()}
                  >
                    <QrCode size={15} />
                    {enrollmentBusy ? "Generating…" : "Generate enrollment QR"}
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {mode === "customer" && canCustomerQr && (
        <div className="qr-hub-panel" role="tabpanel">
          <div className="qr-hub-stage" ref={customerQrRef}>
            {activeCustomerQr ? (
              <div className="qr-hub-frame qr-printable">
                <QrCodeSvg
                  value={customerInvitationPayload(activeCustomerQr.code)}
                  size={204}
                  label="In-app customer agreement QR"
                />
                <span className="qr-hub-caption">Customer account link QR</span>
                <small className="location-empty-note">
                  Single-use · Expires {new Date(activeCustomerQr.expires).toLocaleString("en-IN")}
                </small>
              </div>
            ) : (
              <div className="qr-hub-empty">
                <ShieldCheck size={28} aria-hidden="true" />
                <strong>No active customer QR</strong>
                <small className="location-empty-note">
                  Create a single-use 15-minute invitation to link the customer app to this agreement.
                </small>
              </div>
            )}
          </div>

          <div className="qr-hub-side">
            <ol className="qr-steps">
              <li>
                <strong>Generate the link QR</strong> — valid for 15 minutes and redeemable once.
              </li>
              <li>
                <strong>Customer signs in</strong> to the EMIGuard Customer app with their verified account.
              </li>
              <li>
                <strong>Tap Scan agreement QR</strong> (or enter the manual code below). Linking does not enable device controls.
              </li>
            </ol>

            <div className="qr-action-row">
              <button
                type="button"
                className="primary"
                disabled={enrollmentBusy}
                onClick={() => void issueCustomerAppQr()}
              >
                <QrCode size={15} />
                {enrollmentBusy ? "Creating…" : activeCustomerQr ? "Issue new QR" : "Create customer QR"}
              </button>
              {activeCustomerQr && (
                <>
                  <button
                    type="button"
                    className="outline"
                    onClick={() => {
                      if (
                        downloadSvgFromContainer(
                          customerQrRef.current,
                          `emiguard-customer-link-${shortId}.svg`,
                        )
                      ) {
                        setLinkNotice("Customer link QR downloaded as SVG.");
                      }
                    }}
                  >
                    <Download size={14} />
                    Download
                  </button>
                  <button type="button" className="outline" onClick={() => window.print()}>
                    <Printer size={14} />
                    Print
                  </button>
                </>
              )}
            </div>

            {activeCustomerQr && (
              <div className="qr-credential-box">
                <div className="qr-credential-head">
                  <span>Manual entry code</span>
                  <button
                    type="button"
                    className="link"
                    onClick={() =>
                      void copyText(
                        "customer-code",
                        activeCustomerQr.code,
                        "Customer link code copied.",
                      )
                    }
                  >
                    {copiedId === "customer-code" ? <Check size={13} /> : <Copy size={13} />}
                    {copiedId === "customer-code" ? "Copied" : "Copy"}
                  </button>
                </div>
                <input
                  readOnly
                  aria-label="Customer agreement code"
                  value={activeCustomerQr.code}
                  onFocus={(event) => event.target.select()}
                />
              </div>
            )}
          </div>
        </div>
      )}

      {mode === "statement" && canStatementLink && (
        <div className="qr-hub-panel" role="tabpanel">
          <div className="qr-hub-stage" ref={statementQrRef}>
            {portalLink ? (
              <div className="qr-hub-frame qr-printable">
                <QrCodeSvg value={portalLink} size={180} label="Read-only borrower link" />
                <span className="qr-hub-caption">24-hour statement QR</span>
                <small className="location-empty-note">Read-only payment summary</small>
              </div>
            ) : (
              <div className="qr-hub-empty">
                <Link2 size={28} aria-hidden="true" />
                <strong>No statement link created</strong>
                <small className="location-empty-note">
                  Share a temporary read-only link for balance and schedule checks.
                </small>
              </div>
            )}
          </div>

          <div className="qr-hub-side">
            <ol className="qr-steps">
              <li>
                <strong>Create a 24-hour link</strong> to give the customer view-only access to their repayment schedule.
              </li>
              <li>
                <strong>Share the QR or URL</strong> — it cannot enroll a phone or alter records.
              </li>
              <li>
                <strong>Revoke anytime</strong> if the link is forwarded or no longer needed.
              </li>
            </ol>

            <div className="qr-action-row">
              <button
                type="button"
                className="primary"
                disabled={enrollmentBusy}
                onClick={() => void updateStatementLink(false)}
              >
                <Link2 size={14} />
                Create 24h link
              </button>
              <button
                type="button"
                className="outline"
                disabled={enrollmentBusy}
                onClick={() => void updateStatementLink(true)}
              >
                Revoke link
              </button>
            </div>

            {portalLink && (
              <div className="qr-credential-box">
                <div className="qr-credential-head">
                  <span>Shareable read-only URL</span>
                  <button
                    type="button"
                    className="link"
                    onClick={() =>
                      void copyText("statement-url", portalLink, "Statement link copied.")
                    }
                  >
                    {copiedId === "statement-url" ? <Check size={13} /> : <Copy size={13} />}
                    {copiedId === "statement-url" ? "Copied" : "Copy URL"}
                  </button>
                </div>
                <input
                  readOnly
                  aria-label="Read-only borrower link"
                  value={portalLink}
                  onFocus={(e) => e.target.select()}
                />
              </div>
            )}
          </div>
        </div>
      )}

      <details className="qr-diagnostics">
        <summary>Diagnostics</summary>
        <div className="qr-diagnostics-grid">
          <span>
            Sale ref: <code>{persistedRef}</code>
          </span>
          <span>
            Internal code: <code>{maskCredential(buildEnrollmentReferenceCode(persistedRef), 6)}</code>
          </span>
        </div>
      </details>
    </section>
  );
}
