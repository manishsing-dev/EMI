import { AlertTriangle } from "lucide-react";
import { Button } from "../../../design-system";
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
    <section
      className="agreement-void-panel"
      aria-label="Administrative danger zone"
    >
      <div className="agreement-danger-head">
        <strong>
          <AlertTriangle size={15} aria-hidden="true" />
          Administrative danger zone
        </strong>
        <p>
          All actions preserve financial ledgers and audit history. Voiding an
          enrolled device automatically queues a release command so the phone is
          not orphaned.
        </p>
      </div>

      <div className="agreement-danger-actions">
        <Button variant="outline" size="sm" onClick={onOpenReleaseWizard}>
          Release device
        </Button>

        <Button
          variant="outline"
          size="sm"
          disabled={
            Boolean(current.cancelled_at) || Boolean(current.voided_at) || busy
          }
          onClick={() => {
            setCancelOpen((v) => !v);
            setCancelReason("");
          }}
        >
          {current.cancelled_at ? "Cancelled" : "Cancel agreement"}
        </Button>

        <Button
          variant="danger"
          size="sm"
          disabled={Boolean(current.voided_at)}
          onClick={onOpenVoidWizard}
        >
          {current.voided_at ? "Voided" : "Void agreement"}
        </Button>

        <Button variant="outline" size="sm" onClick={onOpenDataManagement}>
          Data management
        </Button>
      </div>

      {cancelOpen && !current.cancelled_at && !current.voided_at && (
        <div
          className="release-notice-box"
          role="region"
          aria-label="Cancel agreement"
        >
          <label className="release-field">
            Cancellation reason (min 5 characters)
            <input
              className="ds-input"
              type="text"
              maxLength={500}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Authorized contract cancellation reason"
            />
          </label>
          <div className="agreement-card-actions">
            <Button
              variant="danger"
              size="sm"
              loading={busy}
              disabled={cancelReason.trim().length < 5}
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
                  fail(
                    err instanceof Error
                      ? err.message
                      : "Could not cancel agreement.",
                  );
                } finally {
                  setBusy(false);
                }
              }}
            >
              Confirm cancellation
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => setCancelOpen(() => false)}
            >
              Dismiss
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}