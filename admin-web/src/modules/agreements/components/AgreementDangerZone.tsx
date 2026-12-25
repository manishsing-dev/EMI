import type { Row, Workspace } from "../../../shared/types/model";

interface AgreementDangerZoneProps {
  current: Row;
  workspace: Workspace;
  busy: boolean;
  setBusy: (v: boolean) => void;
  cancelOpen: boolean;
  setCancelOpen: (updater: (v: boolean) => boolean) => void;
  cancelReason: string;
  setCancelReason: (v: string) => void;
  setLinkNotice: (msg: string) => void;
  fail: (msg: string) => void;
  onReload: () => Promise<void>;
  onOpenReleaseWizard: () => void;
  onOpenVoidWizard: () => void;
  onOpenDataManagement: () => void;
}

export function AgreementDangerZone({
  current,
  workspace,
  busy,
  setBusy,
  cancelOpen,
  setCancelOpen,
  cancelReason,
  setCancelReason,
  setLinkNotice,
  fail,
  onReload,
  onOpenReleaseWizard,
  onOpenVoidWizard,
  onOpenDataManagement,
}: AgreementDangerZoneProps) {
  if (current.return_closed_at) return null;

  return (
    <div className="agreement-void-panel u-mt-2" aria-label="Administrative danger zone">
      <div className="agreement-danger-head">
        <span className="agreement-hero-label">Administrative danger zone</span>
        <p className="location-empty-note u-m-0">
          All actions preserve financial ledgers and audit history. Voiding an
          enrolled device automatically queues a release command so the phone is not orphaned.
        </p>
      </div>
      <div className="sale-btn-grid u-mt-2">
        <button type="button" className="outline" onClick={onOpenReleaseWizard}>
          Release device
        </button>
        <button
          type="button"
          className="outline"
          disabled={Boolean(current.cancelled_at) || Boolean(current.voided_at) || busy}
          onClick={() => {
            setCancelOpen((v) => !v);
            setCancelReason("");
          }}
        >
          {current.cancelled_at ? "Cancelled" : "Cancel agreement"}
        </button>
        {cancelOpen && !current.cancelled_at && !current.voided_at && (
          <div className="release-notice-box" role="region" aria-label="Cancel agreement">
            <label className="release-field">
              Cancellation reason (min 5 characters)
              <input
                type="text"
                maxLength={500}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Authorized contract cancellation reason"
              />
            </label>
            <div className="sale-btn-grid">
              <button
                type="button"
                className="primary"
                disabled={busy || cancelReason.trim().length < 5}
                onClick={async () => {
                  if (!workspace.sales?.cancelAgreement) {
                    setLinkNotice(
                      "Cancellation backend is unavailable until migration 20261223001200+ is applied.",
                    );
                    setCancelOpen(() => false);
                    return;
                  }
                  setBusy(true);
                  try {
                    const res = await workspace.sales.cancelAgreement(
                      current.id,
                      cancelReason.trim(),
                    );
                    setCancelOpen(() => false);
                    setCancelReason("");
                    await onReload();
                    setLinkNotice(
                      res.release_status === "pending"
                        ? "Agreement cancelled. Device release is now pending confirmation."
                        : "Agreement cancelled safely with audit record.",
                    );
                  } catch (err) {
                    fail(err instanceof Error ? err.message : "Could not cancel agreement.");
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Confirm cancellation
              </button>
              <button
                type="button"
                className="outline"
                onClick={() => setCancelOpen(() => false)}
              >
                Dismiss
              </button>
            </div>
          </div>
        )}
        <button
          type="button"
          className="outline agreement-danger-btn"
          disabled={Boolean(current.voided_at)}
          onClick={onOpenVoidWizard}
        >
          {current.voided_at ? "Voided" : "Void agreement"}
        </button>
        <button type="button" className="outline" onClick={onOpenDataManagement}>
          Data management
        </button>
      </div>
    </div>
  );
}
