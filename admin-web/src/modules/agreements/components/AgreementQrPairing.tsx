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
  return (
    <details
      className="enrollment-tools"
      open={Boolean(issuedToken) || !isAlreadyEnrolled || undefined}
    >
      <summary>
        {isAlreadyEnrolled ? "Re-pair or share link" : "Enrollment QR & pairing"}
      </summary>
      <div className="qr-layout">
        {primaryQrValue ? (
          <div className="qr-box">
            <QrCodeSvg
              value={primaryQrValue}
              size={provPayload ? 200 : 188}
              label={
                provPayload
                  ? "Android Enterprise provisioning QR code"
                  : "EMIGuard Android app activation QR code"
              }
            />
            <span className="location-empty-note">
              {provPayload ? "Device Owner QR" : "App activation QR"}
            </span>
          </div>
        ) : (
          <div className="qr-box">
            <p className="u-m-0">
              <b>
                {current.has_active_token
                  ? "Invitation active"
                  : "Enrollment not started"}
              </b>
            </p>
            <p className="location-empty-note u-m-0">
              {current.has_active_token && current.enrollment_token_expires_at
                ? `Expires ${new Date(current.enrollment_token_expires_at).toLocaleDateString("en-IN")}.`
                : "Generate a one-time QR to pair the phone."}
            </p>
            {owner && (
              <button
                type="button"
                className="primary"
                disabled={enrollmentBusy}
                onClick={async () => {
                  setEnrollmentBusy(true);
                  fail("");
                  try {
                    if (!workspace.deviceFinancing) {
                      throw new Error("Device enrollment backend is unavailable in this environment.");
                    }
                    const tok = await workspace.deviceFinancing.issueEnrollmentToken(current.id);
                    setIssuedToken(tok);
                    setRevealToken(() => false);
                    await onReload();
                  } catch (err) {
                    fail(
                      err instanceof Error
                        ? err.message
                        : "Could not issue enrollment token.",
                    );
                  } finally {
                    setEnrollmentBusy(false);
                  }
                }}
              >
                {current.has_active_token ? "Regenerate QR" : "Generate QR"}
              </button>
            )}
            {owner && current.has_active_token && (
              <p className="location-empty-note u-m-0">
                Once credential-lifecycle migration 20261223001900 is deployed, regenerating an unused pairing QR revokes obsolete unused invitations while keeping an active enrolled-device credential valid until replaced. On pre-migration backends, regenerating replaces the stored token immediately.
              </p>
            )}
          </div>
        )}
        <div className="qr-instructions">
          {issuedToken && (
            <div className="agreement-token-box">
              <b>Activation credential (masked)</b>
              <code className="token-inline">
                {revealToken
                  ? activationCode
                  : `${current.id.slice(0, 8)}:${maskCredential(issuedToken, 4)}`}
              </code>
              <div className="wizard-btn-row">
                <button
                  type="button"
                  className="outline"
                  onClick={() => setRevealToken((v) => !v)}
                >
                  {revealToken ? "Hide" : "Reveal"}
                </button>
                <button
                  type="button"
                  className="outline"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(activationCode);
                      setLinkNotice("Activation code copied.");
                    } catch {
                      setLinkNotice("Reveal and copy manually.");
                    }
                  }}
                >
                  Copy code
                </button>
              </div>
            </div>
          )}

          {owner && (workspace.manageBorrowerLink || workspace.deviceRegistry?.issueQrSession) && (
            <details className="sale-sub-group">
              <summary>Customer QR and statement link</summary>
              {workspace.deviceRegistry?.issueQrSession && (
                <div className="u-stack-sm u-mt-2">
                  <button
                    type="button"
                    className="outline"
                    disabled={enrollmentBusy}
                    onClick={async () => {
                      setEnrollmentBusy(true);
                      setCustomerQr(null);
                      fail("");
                      try {
                        const qr = await workspace.deviceRegistry!.issueQrSession!(
                          current.id,
                          "customer_link",
                          15,
                        );
                        if (
                          qr.qr_kind !== "customer_link" ||
                          !(Date.parse(qr.expires_at) > Date.now())
                        ) {
                          throw new Error("Invalid invitation response");
                        }
                        customerInvitationPayload(qr.code);
                        setCustomerQr({ loan: current.id, code: qr.code, expires: qr.expires_at });
                      } catch {
                        fail("Could not create the app agreement QR.");
                      } finally {
                        setEnrollmentBusy(false);
                      }
                    }}
                  >
                    Create app agreement QR
                  </button>
                  {customerQr && customerQr.loan === current.id && (
                    <div className="agreement-token-box">
                      <small>
                        Sign in to the customer app using the verified identity for this agreement. Choose Scan agreement QR. A statement link or device activation code will not work.
                      </small>
                      <QrCodeSvg
                        value={customerInvitationPayload(customerQr.code)}
                        size={220}
                        label="In-app customer agreement QR"
                      />
                      <details>
                        <summary>Show code for manual entry</summary>
                        <input
                          readOnly
                          aria-label="Customer agreement code"
                          value={customerQr.code}
                          onFocus={(event) => event.target.select()}
                        />
                      </details>
                      <small>
                        Single use. Expires {new Date(customerQr.expires).toLocaleString()}.
                      </small>
                    </div>
                  )}
                </div>
              )}
              <div className="u-stack-sm u-mt-2">
                <div className="sale-btn-grid">
                  {workspace.manageBorrowerLink &&
                    [false, true].map((revoke) => (
                      <button
                        type="button"
                        className="outline"
                        key={String(revoke)}
                        disabled={enrollmentBusy}
                        onClick={async () => {
                          setEnrollmentBusy(true);
                          fail("");
                          setLinkNotice("");
                          setPortalLink("");
                          try {
                            const code = await workspace.manageBorrowerLink!(current.id, revoke);
                            if (code)
                              setPortalLink(
                                buildCustomerLinkUrl(
                                  location.origin,
                                  import.meta.env.BASE_URL,
                                  current.id,
                                  code,
                                ),
                              );
                            setLinkNotice(revoke ? "Link revoked." : "24h link ready.");
                          } catch {
                            fail("Could not update link. Retry.");
                          } finally {
                            setEnrollmentBusy(false);
                          }
                        }}
                      >
                        {revoke ? "Revoke link" : "Create 24h link"}
                      </button>
                    ))}
                </div>
                {portalLink && (
                  <div className="agreement-token-box">
                    <QrCodeSvg value={portalLink} size={156} label="Read-only borrower link" />
                    <input
                      readOnly
                      aria-label="Read-only borrower link"
                      value={portalLink}
                      onFocus={(e) => e.target.select()}
                    />
                  </div>
                )}
              </div>
            </details>
          )}

          <details className="u-mt-2">
            <summary className="wizard-hint">Advanced details</summary>
            <div className="u-stack-sm u-mt-2">
              <p className="location-empty-note u-m-0">
                Sale ref: <code>{persistedRef}</code>
              </p>
              <p className="location-empty-note u-m-0">
                Internal code: <code>{maskCredential(buildEnrollmentReferenceCode(persistedRef), 6)}</code>
              </p>
              <p className="location-empty-note u-m-0">
                For authorized staff diagnostics only.
              </p>
            </div>
          </details>
        </div>
      </div>
    </details>
  );
}
