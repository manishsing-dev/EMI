import "./device-operations.scss";
import { useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, ShieldCheck, X } from "lucide-react";
import type { Row, Workspace } from "../../../shared/types/model";
import { money } from "../../../shared/components/charts";
import { evaluateVoidEligibility } from "../../../shared/lib/sale-utils";

const VOID_REASONS = [
  "Entered wrong device serial or IMEI",
  "Duplicate agreement created by mistake",
  "Customer withdrew before device handover",
  "Incorrect customer selected",
  "Staging / internal test agreement",
  "Other authorized correction",
] as const;

export function VoidWizard({
  loan,
  workspace,
  inventoryIntegrationEnabled,
  onClose,
  onVoided,
}: {
  loan: Row;
  workspace: Workspace;
  inventoryIntegrationEnabled: boolean;
  onClose: () => void;
  onVoided: (pendingRelease: boolean) => Promise<void> | void;
}) {
  const [reason, setReason] = useState<string>(VOID_REASONS[0]);
  const [customNote, setCustomNote] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<{
    done: boolean;
    pendingRelease: boolean;
  } | null>(null);

  const openDisputesCount = ((loan.cases || []) as Row[]).filter(
    (c) => c.resolution === null,
  ).length;

  const eligibility = useMemo(
    () =>
      evaluateVoidEligibility({
        paidTotal: Number(loan.paid || 0),
        openDisputesCount,
        enrollmentStatus: loan.enrollment_status,
        hasActiveToken: Boolean(loan.has_active_token),
        releaseConfirmed: loan.release_status === "confirmed",
        alreadyVoided: Boolean(loan.voided_at),
      }),
    [loan, openDisputesCount],
  );

  async function submitVoid() {
    setBusy(true);
    setError("");
    const fullReason = customNote.trim()
      ? `${reason} — ${customNote.trim()}`
      : reason;
    try {
      if (!workspace.sales?.voidWrongSale) {
        throw new Error(
          "Void agreement backend is unavailable in this environment.",
        );
      }
      await workspace.sales.voidWrongSale(loan.id, fullReason);
      setResult({
        done: true,
        pendingRelease: eligibility.releasePendingRequired,
      });
      await onVoided(eligibility.releasePendingRequired);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to void agreement. Check balance, disputes, and staff permissions.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="release-wizard" aria-label="Void agreement wizard">
      <div className="release-wizard-head">
        <div>
          <h3>Void agreement wizard</h3>
          <p className="location-empty-note u-m-0">
            {loan.model} · {loan.name} · #{loan.id.slice(0, 8)}
          </p>
        </div>
        <button
          type="button"
          className="icon-btn"
          onClick={onClose}
          aria-label="Close void wizard"
        >
          <X size={16} />
        </button>
      </div>

      {result?.done ? (
        <div className="release-stage-body">
          <div
            className={`release-status-banner ${result.pendingRelease ? "is-pending" : "is-done"}`}
          >
            <CheckCircle2 size={18} />
            <div>
              <strong>
                {result.pendingRelease
                  ? "Agreement voided — device release pending"
                  : "Agreement voided safely"}
              </strong>
              <p className="location-empty-note u-m-0">
                {result.pendingRelease
                  ? "The enrollment token stays active so the Android phone can receive its release command and clear Device Owner cleanly. Financial records are preserved."
                  : "Agreement marked Voided with an audit record. Financial and customer history are preserved."}
              </p>
            </div>
          </div>
          <div className="release-wizard-footer">
            <span className="location-empty-note">
              {inventoryIntegrationEnabled
                ? "Inventory link updated (integration enabled)."
                : "Inventory untouched (integration disabled)."}
            </span>
            <button type="button" className="primary" onClick={onClose}>
              Done
            </button>
          </div>
        </div>
      ) : (
        <div className="release-stage-body">
          <ul className="release-checklist">
            <li className={!eligibility.hasPayments ? "ok" : "bad"}>
              <span>
                {!eligibility.hasPayments ? (
                  <CheckCircle2 size={15} />
                ) : (
                  <AlertTriangle size={15} />
                )}
              </span>
              <div>
                <strong>
                  Payments / net collected: {money(Number(loan.paid || 0))}
                </strong>
                <p className="location-empty-note u-m-0">
                  {eligibility.hasPayments
                    ? "Reverse or refund all recorded payments first. Financial entries are never deleted."
                    : "₹0 net paid — eligible for voiding."}
                </p>
              </div>
            </li>
            <li className={!eligibility.hasOpenDisputes ? "ok" : "bad"}>
              <span>
                {!eligibility.hasOpenDisputes ? (
                  <CheckCircle2 size={15} />
                ) : (
                  <AlertTriangle size={15} />
                )}
              </span>
              <div>
                <strong>
                  Disputes:{" "}
                  {eligibility.hasOpenDisputes
                    ? `${openDisputesCount} open`
                    : "None open"}
                </strong>
                <p className="location-empty-note u-m-0">
                  {eligibility.hasOpenDisputes
                    ? "Resolve all open disputes before voiding."
                    : "No unresolved disputes."}
                </p>
              </div>
            </li>
            <li className={eligibility.releasePendingRequired ? "ok" : "ok"}>
              <span>
                <ShieldCheck size={15} />
              </span>
              <div>
                <strong>
                  Device enrollment:{" "}
                  {eligibility.releasePendingRequired
                    ? "Enrolled (auto-release queued)"
                    : "No active lock"}
                </strong>
                <p className="location-empty-note u-m-0">
                  {eligibility.releasePendingRequired
                    ? "Voiding will queue a device release command and keep the sync token alive until the phone confirms removal."
                    : "No active Device Owner enrollment will be orphaned."}
                </p>
              </div>
            </li>
          </ul>

          {eligibility.eligible && (
            <>
              <label className="release-field">
                Reason for voiding
                <select
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                >
                  {VOID_REASONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </label>
              <label className="release-field">
                Additional detail (optional)
                <input
                  type="text"
                  maxLength={300}
                  placeholder="Optional reference or explanation"
                  value={customNote}
                  onChange={(e) => setCustomNote(e.target.value)}
                />
              </label>
              <div className="release-notice-box">
                <strong>Consequences (non-destructive)</strong>
                <p className="location-empty-note u-m-0">
                  Marks this agreement <strong>Voided</strong> and writes an
                  audit entry. Customer profile, payment ledger, documents, and
                  audit history are <strong>never deleted</strong>.{" "}
                  {inventoryIntegrationEnabled
                    ? "Linked inventory item will be returned to available stock."
                    : "Inventory integration is disabled — stock records will not change."}
                </p>
              </div>
              <label className="check">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(e) => setConfirmed(e.target.checked)}
                />
                I confirm authorized owner approval to void this agreement.
              </label>
            </>
          )}

          {error && (
            <div className="financing-alert" role="alert">
              <AlertTriangle size={15} aria-hidden="true" /> {error}
            </div>
          )}

          <div className="release-wizard-footer">
            <button
              type="button"
              className="outline"
              disabled={busy}
              onClick={onClose}
            >
              Cancel
            </button>
            <button
              type="button"
              className="primary agreement-danger-solid"
              disabled={busy || !eligibility.eligible || !confirmed}
              onClick={() => void submitVoid()}
            >
              {busy ? "Voiding…" : "Confirm void agreement"}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
