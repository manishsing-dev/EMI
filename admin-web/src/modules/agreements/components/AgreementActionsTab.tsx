import type { ReactNode } from "react";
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
  return (
    <div className="sale-module-stack action-centre">
      {current.sale_type === "cash" && (
        <div className="action-centre-group">
          <h3>Cash sale operations</h3>
          <div className="action-centre-grid">
            {current.balance > 0 && (
              <button type="button" className="action-centre-item is-primary" onClick={onCollectPayment}>
                <strong>Collect remaining balance</strong>
                <span>Balance {money(current.balance)}</span>
              </button>
            )}
            <button type="button" className="action-centre-item" onClick={onOpenPaymentHistory}>
              <strong>Payment receipts</strong>
              <span>{current.entries.length} receipts recorded</span>
            </button>
            {!clerk && (
              <button type="button" className="action-centre-item" onClick={onManageGuarantor}>
                <strong>Manage guarantor / reference</strong>
                <span>Link or review customer contact</span>
              </button>
            )}
            {owner && workspace.retail?.returnCashSale && current.status !== "Returned" && (
              <button
                type="button"
                className="action-centre-item"
                disabled={busy}
                onClick={async () => {
                  const reason = window.prompt("Reason for returning this cash sale (min 3 chars):");
                  if (!reason || reason.trim().length < 3) return;
                  setBusy(true);
                  fail("");
                  try {
                    await workspace.retail!.returnCashSale!({
                      saleId: current.id,
                      condition: "resalable",
                      reason: reason.trim(),
                    });
                    setLinkNotice("Cash sale returned and device freed as resalable.");
                    await onReload();
                  } catch (err) {
                    fail(err instanceof Error ? err.message : "Could not return cash sale.");
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <strong>Return cash sale (resalable)</strong>
                <span>Free device for future resale while keeping invoice</span>
              </button>
            )}
          </div>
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
            <strong>Collect payment</strong>
            <span>
              {current.balance <= 0
                ? "Paid in full"
                : current.onHold
                  ? "Paused by dispute hold"
                  : `Balance ${money(current.balance)}`}
            </span>
          </button>
          <button type="button" className="action-centre-item" onClick={onOpenPaymentHistory}>
            <strong>Payment history</strong>
            <span>{current.entries.length} receipts recorded</span>
          </button>
          <div className="action-centre-item action-centre-print">
            {printButton}
            <span>Download or print agreement</span>
          </div>
          {!hasSignOut && (
            <button type="button" className="action-centre-item" onClick={onExportStatement}>
              <strong>Export statement</strong>
              <span>Download JSON ledger copy</span>
            </button>
          )}
          <button type="button" className="action-centre-item" onClick={onShareAgreementUrl}>
            <strong>Share agreement link</strong>
            <span>Copy direct staff URL</span>
          </button>
        </div>
      </div>

      <div className="action-centre-group">
        <h3>Device operations</h3>
        <div className="action-centre-grid">
          <button type="button" className="action-centre-item" onClick={onOpenDeviceTab}>
            <strong>Enrollment &amp; QR</strong>
            <span>Status: {lifecycle.label}</span>
          </button>
          <button type="button" className="action-centre-item" onClick={onOpenDeviceTab}>
            <strong>Connection &amp; support</strong>
            <span>Ring, locate, lock, or unlock</span>
          </button>
          {owner && (
            <button type="button" className="action-centre-item" onClick={onOpenReleaseWizard}>
              <strong>Release device</strong>
              <span>6-stage guided release wizard</span>
            </button>
          )}
          {workspace.returns && (
            <button type="button" className="action-centre-item" onClick={onOpenReturnModal}>
              <strong>Return or replace</strong>
              <span>Exchange or close handset</span>
            </button>
          )}
        </div>
      </div>

      <div className="action-centre-group">
        <h3>Customer operations</h3>
        <div className="action-centre-grid">
          {!clerk && (
            <button type="button" className="action-centre-item" onClick={onManageGuarantor}>
              <strong>Manage guarantor</strong>
              <span>Link or review co-signer</span>
            </button>
          )}
          {owner && workspace.compliance && (
            <button type="button" className="action-centre-item" onClick={onOpenSignedHandover}>
              <strong>Record signed handover</strong>
              <span>Verify IMEI, box seal &amp; consent</span>
            </button>
          )}
          <button type="button" className="action-centre-item" onClick={onOpenCustomerTab}>
            <strong>Manage documents</strong>
            <span>Agreement copy &amp; KYC files</span>
          </button>
          {owner && (
            <button type="button" className="action-centre-item" onClick={onOpenDispute}>
              <strong>Open dispute</strong>
              <span>Pause enforcement for review</span>
            </button>
          )}
        </div>
      </div>

      {owner && (
        <div className="action-centre-group">
          <h3>Administrative operations</h3>
          <div className="action-centre-grid">
            <button type="button" className="action-centre-item" onClick={onOpenActivityTab}>
              <strong>Review audit records</strong>
              <span>Timeline, notices &amp; commands</span>
            </button>
            {owner && workspace.compliance && current.balance === 0 && (
              <button type="button" className="action-centre-item" onClick={onOpenDeviceReturn}>
                <strong>Record device return</strong>
                <span>Requires ₹0 balance</span>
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
