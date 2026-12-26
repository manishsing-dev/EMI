import { useState, type ReactNode } from "react";
import {
  AlertTriangle,
  CreditCard,
  Download,
  FileCheck2,
  FolderOpen,
  History,
  PackageCheck,
  QrCode,
  ReceiptText,
  RotateCcw,
  Share2,
  Smartphone,
  Unlock,
  Users,
} from "lucide-react";
import { Button } from "../../../design-system";
import { money } from "../../../shared/components/charts";
import type { deriveEnrollmentLifecycle } from "../../../shared/lib/sale-utils";
import type { Row, Workspace } from "../../../shared/types/model";
import { AgreementDangerZone } from "./AgreementDangerZone";

interface AgreementActionsTabProps {
  current: Row;
  owner: boolean;
  clerk: boolean;
  hasSignOut: boolean;
  workspace: Workspace;
  lifecycle: ReturnType<typeof deriveEnrollmentLifecycle>;
  printButton: ReactNode;
  busy: boolean;
  setBusy: (v: boolean) => void;
  cancelOpen: boolean;
  setCancelOpen: (updater: (v: boolean) => boolean) => void;
  cancelReason: string;
  setCancelReason: (v: string) => void;
  setLinkNotice: (msg: string) => void;
  fail: (msg: string) => void;
  onReload: () => Promise<void>;
  onCollectPayment: () => void;
  onOpenPaymentHistory: () => void;
  onExportStatement: () => void;
  onShareAgreementUrl: () => void;
  onOpenDeviceTab: () => void;
  onOpenEnrollmentTab: () => void;
  onOpenReleaseWizard: () => void;
  onOpenReturnModal: () => void;
  onManageGuarantor: () => void;
  onOpenSignedHandover: () => void;
  onOpenCustomerTab: () => void;
  onOpenDispute: () => void;
  onOpenActivityTab: () => void;
  onOpenDeviceReturn: () => void;
  onOpenVoidWizard: () => void;
  onOpenDataManagement: () => void;
}

export function AgreementActionsTab({
  current,
  owner,
  clerk,
  hasSignOut,
  workspace,
  lifecycle,
  printButton,
  busy,
  setBusy,
  cancelOpen,
  setCancelOpen,
  cancelReason,
  setCancelReason,
  setLinkNotice,
  fail,
  onReload,
  onCollectPayment,
  onOpenPaymentHistory,
  onExportStatement,
  onShareAgreementUrl,
  onOpenDeviceTab,
  onOpenEnrollmentTab,
  onOpenReleaseWizard,
  onOpenReturnModal,
  onManageGuarantor,
  onOpenSignedHandover,
  onOpenCustomerTab,
  onOpenDispute,
  onOpenActivityTab,
  onOpenDeviceReturn,
  onOpenVoidWizard,
  onOpenDataManagement,
}: AgreementActionsTabProps) {
  const [cashReturnOpen, setCashReturnOpen] = useState(false);
  const [cashReturnReason, setCashReturnReason] = useState("");

  async function handleConfirmCashReturn() {
    if (!workspace.retail?.returnCashSale || cashReturnReason.trim().length < 3) return;
    setBusy(true);
    fail("");
    try {
      await workspace.retail.returnCashSale({
        saleId: current.id,
        condition: "resalable",
        reason: cashReturnReason.trim(),
      });
      setCashReturnOpen(false);
      setCashReturnReason("");
      setLinkNotice("Cash sale returned and device freed as resalable.");
      await onReload();
    } catch (err) {
      fail(err instanceof Error ? err.message : "Could not return cash sale.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="sale-module-stack action-centre">
      {current.sale_type === "cash" && (
        <div className="action-centre-group">
          <h3>Cash sale operations</h3>
          <div className="action-centre-grid">
            {current.balance > 0 && (
              <button
                type="button"
                className="action-centre-item is-primary"
                onClick={onCollectPayment}
              >
                <span className="action-centre-icon" aria-hidden="true">
                  <CreditCard size={17} />
                </span>
                <span className="action-centre-copy">
                  <strong>Collect remaining balance</strong>
                  <span className="ds-numeric">Balance {money(current.balance)}</span>
                </span>
              </button>
            )}
            <button
              type="button"
              className="action-centre-item"
              onClick={onOpenPaymentHistory}
            >
              <span className="action-centre-icon" aria-hidden="true">
                <ReceiptText size={17} />
              </span>
              <span className="action-centre-copy">
                <strong>Payment receipts</strong>
                <span>{current.entries.length} receipts recorded</span>
              </span>
            </button>
            {!clerk && (
              <button
                type="button"
                className="action-centre-item"
                onClick={onManageGuarantor}
              >
                <span className="action-centre-icon" aria-hidden="true">
                  <Users size={17} />
                </span>
                <span className="action-centre-copy">
                  <strong>Manage guarantor / reference</strong>
                  <span>Link or review customer contact</span>
                </span>
              </button>
            )}
            {owner &&
              workspace.retail?.returnCashSale &&
              current.status !== "Returned" && (
                <button
                  type="button"
                  className="action-centre-item"
                  disabled={busy}
                  onClick={() => setCashReturnOpen((v) => !v)}
                >
                  <span className="action-centre-icon" aria-hidden="true">
                    <RotateCcw size={17} />
                  </span>
                  <span className="action-centre-copy">
                    <strong>Return cash sale (resalable)</strong>
                    <span>Free device for future resale while keeping invoice</span>
                  </span>
                </button>
              )}
          </div>

          {cashReturnOpen &&
            owner &&
            workspace.retail?.returnCashSale &&
            current.status !== "Returned" && (
              <div
                className="agreement-inline-panel"
                role="region"
                aria-label="Return cash sale confirmation"
              >
                <label className="release-field">
                  Reason for returning this cash sale (min 3 characters)
                  <input
                    className="ds-input"
                    type="text"
                    maxLength={500}
                    value={cashReturnReason}
                    onChange={(e) => setCashReturnReason(e.target.value)}
                    placeholder="e.g., Customer exchanged within return window"
                  />
                </label>
                <div className="agreement-card-actions">
                  <Button
                    variant="primary"
                    size="sm"
                    loading={busy}
                    disabled={cashReturnReason.trim().length < 3}
                    onClick={() => void handleConfirmCashReturn()}
                  >
                    Confirm return
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    onClick={() => {
                      setCashReturnOpen(false);
                      setCashReturnReason("");
                    }}
                  >
                    Dismiss
                  </Button>
                </div>
              </div>
            )}
        </div>
      )}

      {current.sale_type !== "cash" && (
        <>
          <div className="action-centre-group">
            <h3>Financial operations</h3>
            <div className="action-centre-grid">
              <button
                type="button"
                className="action-centre-item is-primary"
                disabled={current.balance <= 0 || Boolean(current.onHold)}
                onClick={onCollectPayment}
              >
                <span className="action-centre-icon" aria-hidden="true">
                  <CreditCard size={17} />
                </span>
                <span className="action-centre-copy">
                  <strong>Collect payment</strong>
                  <span className="ds-numeric">
                    {current.balance <= 0
                      ? "Paid in full"
                      : current.onHold
                        ? "Paused by dispute hold"
                        : `Balance ${money(current.balance)}`}
                  </span>
                </span>
              </button>

              <button
                type="button"
                className="action-centre-item"
                onClick={onOpenPaymentHistory}
              >
                <span className="action-centre-icon" aria-hidden="true">
                  <ReceiptText size={17} />
                </span>
                <span className="action-centre-copy">
                  <strong>Payment history</strong>
                  <span>{current.entries.length} receipts recorded</span>
                </span>
              </button>

              <div className="action-centre-item action-centre-print">
                {printButton}
                <span className="ds-caption">Download or print agreement</span>
              </div>

              {!hasSignOut && (
                <button
                  type="button"
                  className="action-centre-item"
                  onClick={onExportStatement}
                >
                  <span className="action-centre-icon" aria-hidden="true">
                    <Download size={17} />
                  </span>
                  <span className="action-centre-copy">
                    <strong>Export statement</strong>
                    <span>Download JSON ledger copy</span>
                  </span>
                </button>
              )}

              <button
                type="button"
                className="action-centre-item"
                onClick={onShareAgreementUrl}
              >
                <span className="action-centre-icon" aria-hidden="true">
                  <Share2 size={17} />
                </span>
                <span className="action-centre-copy">
                  <strong>Share agreement link</strong>
                  <span>Copy direct staff URL</span>
                </span>
              </button>
            </div>
          </div>

          <div className="action-centre-group">
            <h3>Device operations</h3>
            <div className="action-centre-grid">
              <button
                type="button"
                className="action-centre-item"
                onClick={onOpenEnrollmentTab}
              >
                <span className="action-centre-icon" aria-hidden="true">
                  <QrCode size={17} />
                </span>
                <span className="action-centre-copy">
                  <strong>Enrollment &amp; QR</strong>
                  <span>Status: {lifecycle.label}</span>
                </span>
              </button>

              <button
                type="button"
                className="action-centre-item"
                onClick={onOpenDeviceTab}
              >
                <span className="action-centre-icon" aria-hidden="true">
                  <Smartphone size={17} />
                </span>
                <span className="action-centre-copy">
                  <strong>Device actions</strong>
                  <span>Ring, locate, lock, or unlock</span>
                </span>
              </button>

              {owner && (
                <button
                  type="button"
                  className="action-centre-item"
                  onClick={onOpenReleaseWizard}
                >
                  <span className="action-centre-icon" aria-hidden="true">
                    <Unlock size={17} />
                  </span>
                  <span className="action-centre-copy">
                    <strong>Release device</strong>
                    <span>6-stage guided release wizard</span>
                  </span>
                </button>
              )}

              {workspace.returns && (
                <button
                  type="button"
                  className="action-centre-item"
                  onClick={onOpenReturnModal}
                >
                  <span className="action-centre-icon" aria-hidden="true">
                    <RotateCcw size={17} />
                  </span>
                  <span className="action-centre-copy">
                    <strong>Return or replace</strong>
                    <span>Exchange or close handset</span>
                  </span>
                </button>
              )}
            </div>
          </div>

          <div className="action-centre-group">
            <h3>Customer operations</h3>
            <div className="action-centre-grid">
              {!clerk && (
                <button
                  type="button"
                  className="action-centre-item"
                  onClick={onManageGuarantor}
                >
                  <span className="action-centre-icon" aria-hidden="true">
                    <Users size={17} />
                  </span>
                  <span className="action-centre-copy">
                    <strong>Manage guarantor</strong>
                    <span>Link or review co-signer</span>
                  </span>
                </button>
              )}

              {owner && workspace.compliance && (
                <button
                  type="button"
                  className="action-centre-item"
                  onClick={onOpenSignedHandover}
                >
                  <span className="action-centre-icon" aria-hidden="true">
                    <FileCheck2 size={17} />
                  </span>
                  <span className="action-centre-copy">
                    <strong>Record signed handover</strong>
                    <span>Verify IMEI, box seal &amp; consent</span>
                  </span>
                </button>
              )}

              <button
                type="button"
                className="action-centre-item"
                onClick={onOpenCustomerTab}
              >
                <span className="action-centre-icon" aria-hidden="true">
                  <FolderOpen size={17} />
                </span>
                <span className="action-centre-copy">
                  <strong>Manage documents</strong>
                  <span>Agreement copy &amp; KYC files</span>
                </span>
              </button>

              {owner && (
                <button
                  type="button"
                  className="action-centre-item"
                  onClick={onOpenDispute}
                >
                  <span className="action-centre-icon" aria-hidden="true">
                    <AlertTriangle size={17} />
                  </span>
                  <span className="action-centre-copy">
                    <strong>Open dispute</strong>
                    <span>Pause enforcement for review</span>
                  </span>
                </button>
              )}
            </div>
          </div>

          {owner && (
            <div className="action-centre-group">
              <h3>Administrative operations</h3>
              <div className="action-centre-grid">
                <button
                  type="button"
                  className="action-centre-item"
                  onClick={onOpenActivityTab}
                >
                  <span className="action-centre-icon" aria-hidden="true">
                    <History size={17} />
                  </span>
                  <span className="action-centre-copy">
                    <strong>Review audit records</strong>
                    <span>Timeline, notices &amp; commands</span>
                  </span>
                </button>

                {owner && workspace.compliance && current.balance === 0 && (
                  <button
                    type="button"
                    className="action-centre-item"
                    onClick={onOpenDeviceReturn}
                  >
                    <span className="action-centre-icon" aria-hidden="true">
                      <PackageCheck size={17} />
                    </span>
                    <span className="action-centre-copy">
                      <strong>Record device return</strong>
                      <span>Requires ₹0 balance</span>
                    </span>
                  </button>
                )}
              </div>

              <AgreementDangerZone
                current={current}
                workspace={workspace}
                busy={busy}
                setBusy={setBusy}
                cancelOpen={cancelOpen}
                setCancelOpen={setCancelOpen}
                cancelReason={cancelReason}
                setCancelReason={setCancelReason}
                setLinkNotice={setLinkNotice}
                fail={fail}
                onReload={onReload}
                onOpenReleaseWizard={onOpenReleaseWizard}
                onOpenVoidWizard={onOpenVoidWizard}
                onOpenDataManagement={onOpenDataManagement}
              />
            </div>
          )}
        </>
      )}
    </div>
  );
}