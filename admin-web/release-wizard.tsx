import { useMemo, useState } from "react";
import {
  CheckCircle2,
  Download,
  ShieldCheck,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Clock,
  FileText,
  X,
} from "lucide-react";
import type { Row, Workspace } from "./model";
import { date, money } from "./charts";
import { buildPdfBlob, downloadBlob } from "./pdf";
import { computeFinancialBreakdown } from "./sale-utils";

export type ReleaseEligibility = {
  balanceZero: boolean;
  noOpenDisputes: boolean;
  notAlreadyReleased: boolean;
  isOwner: boolean;
  blockers: string[];
  eligible: boolean;
};

export function evaluateReleaseEligibility(
  loan: Row,
  opts: { isOwner: boolean; complianceState?: string | null },
): ReleaseEligibility {
  const balanceZero = Number(loan.balance || 0) <= 0;
  const noOpenDisputes = !loan.onHold;
  const notAlreadyReleased =
    opts.complianceState !== "RELEASED_COMPLETED" && !loan.return_closed_at;
  const blockers: string[] = [];

  if (!opts.isOwner) blockers.push("Only the shop owner can authorize device release.");
  if (!balanceZero) blockers.push(`Outstanding balance of ${money(Number(loan.balance || 0))} must be settled first.`);
  if (!noOpenDisputes) blockers.push("Resolve open disputes before releasing the device.");
  if (!notAlreadyReleased) blockers.push("Device release is already confirmed.");

  return {
    balanceZero,
    noOpenDisputes,
    notAlreadyReleased,
    isOwner: opts.isOwner,
    blockers,
    eligible: blockers.length === 0,
  };
}

const RELEASE_REASONS = [
  "Full EMI repayment completed",
  "Early foreclosure / lump-sum settlement",
  "Device replacement / return settled",
  "Administrative closure approved by owner",
] as const;

const STAGES = [
  "Eligibility",
  "Authorization",
  "Release",
  "Verification",
  "Completion",
] as const;

export function ReleaseWizard({
  loan,
  workspace,
  shopName,
  complianceState,
  pendingRelease,
  onClose,
  onCompleted,
}: {
  loan: Row;
  workspace: Workspace;
  shopName: string;
  complianceState?: string | null;
  pendingRelease?: boolean;
  onClose: () => void;
  onCompleted: () => Promise<void> | void;
}) {
  const isOwner = workspace.role === "owner";
  const isConfirmedReleased =
    complianceState === "RELEASED_COMPLETED" || Boolean(loan.return_closed_at);

  const [stage, setStage] = useState<number>(
    isConfirmedReleased ? 5 : pendingRelease ? 4 : 1,
  );
  const [reason, setReason] = useState<string>(RELEASE_REASONS[0]);
  const [customNote, setCustomNote] = useState("");
  const [confirmedConsequences, setConfirmedConsequences] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [dispatchedAt, setDispatchedAt] = useState<string | null>(null);
  const [simulatedConfirmed, setSimulatedConfirmed] = useState(false);

  const eligibility = useMemo(
    () => evaluateReleaseEligibility(loan, { isOwner, complianceState }),
    [loan, isOwner, complianceState],
  );
  const breakdown = useMemo(() => computeFinancialBreakdown(loan), [loan]);
  const releaseVerified = isConfirmedReleased || simulatedConfirmed;

  async function executeRelease() {
    setBusy(true);
    setError("");
    const fullReason = customNote.trim()
      ? `${reason} — ${customNote.trim()}`
      : reason;
    try {
      if (workspace.deviceFinancing) {
        await workspace.deviceFinancing.issueCommand(
          loan.id,
          "release_permanently",
          fullReason,
        );
      }
      setDispatchedAt(new Date().toISOString());
      setStage(4);
      await onCompleted();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not dispatch release command. Check balance and permissions.",
      );
    } finally {
      setBusy(false);
    }
  }

  function downloadReleaseCertificate() {
    const ref = loan.id.slice(0, 8).toUpperCase();
    const lines = [
      `Shop: ${shopName}`,
      `Agreement reference: #${ref}`,
      `Date issued: ${new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST`,
      "",
      "CUSTOMER & DEVICE",
      `Customer: ${loan.name}`,
      `Branch: ${loan.branch}`,
      `Device model: ${loan.model}`,
      `Device serial (masked): ****${String(loan.serial || "").slice(-4)}`,
      "",
      "RELEASE AUTHORIZATION",
      `Status: ${releaseVerified ? "CONFIRMED RELEASED" : "PENDING DEVICE CONFIRMATION"}`,
      `Release reason: ${reason}${customNote.trim() ? ` (${customNote.trim()})` : ""}`,
      `Approving role: ${workspace.role}`,
      `Dispatched: ${dispatchedAt ? date(dispatchedAt, true) : "Recorded on agreement"}`,
      "",
      "EFFECT OF RELEASE",
      "- Normal unrestricted customer device access restored.",
      "- EMI management policies queued/cleared using supported Android APIs.",
      "- Obsolete enrollment tokens revoked and unnecessary telemetry stopped.",
      "- Financial ledger and immutable audit records retained per statutory policy.",
    ];
    downloadBlob(
      buildPdfBlob(`EMIGuard Device Release Certificate #${ref}`, lines),
      `EMIGuard-Release-Certificate-${ref}.pdf`,
    );
  }

  function downloadSettlementStatement() {
    const ref = loan.id.slice(0, 8).toUpperCase();
    const lines = [
      `Shop: ${shopName}`,
      `Agreement reference: #${ref}`,
      `Customer: ${loan.name}`,
      `Device: ${loan.model} (****${String(loan.serial || "").slice(-4)})`,
      `Statement generated: ${new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST`,
      "",
      "FINANCIAL SUMMARY (FINAL SETTLEMENT)",
      `Sale price: ${money(breakdown.salePrice)}`,
      `Down payment: ${money(breakdown.downPayment)}`,
      `Financed principal: ${money(breakdown.financedPrincipal)}`,
      `Interest (${loan.method} ${Number(loan.bps || 0) / 100}%): ${money(breakdown.interestTotal)}`,
      `Disclosed fees: ${money(breakdown.processingFee)}`,
      `Total repayment: ${money(breakdown.totalRepayment)}`,
      `Total paid: ${money(breakdown.paidTotal)}`,
      `Remaining balance: ${money(breakdown.outstanding)}`,
      "",
      `PAYMENT RECEIPTS (${(loan.entries || []).length})`,
      ...((loan.entries || []).length
        ? (loan.entries as Row[]).map(
            (e) =>
              `${date(e.day, true)} | ${e.ref || e.id.slice(0, 8)} | ${money(Number(e.amount))} | ${e.undo ? "REVERSAL" : "PAYMENT"}`,
          )
        : ["No payment receipts recorded."]),
    ];
    downloadBlob(
      buildPdfBlob(`EMIGuard Final Settlement Statement #${ref}`, lines),
      `EMIGuard-Settlement-${ref}.pdf`,
    );
  }

  return (
    <section className="release-wizard" aria-label="Device release wizard">
      <div className="release-wizard-head">
        <div>
          <h3>Device release wizard</h3>
          <p className="location-empty-note u-m-0">
            {loan.model} · {loan.name} · #{loan.id.slice(0, 8)}
          </p>
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close release wizard">
          <X size={16} />
        </button>
      </div>

      <ol className="release-stepper" aria-label="Release stages">
        {STAGES.map((label, idx) => {
          const stepNum = idx + 1;
          const cls =
            stepNum < stage
              ? "release-step done"
              : stepNum === stage
                ? "release-step active"
                : "release-step";
          return (
            <li key={label} className={cls}>
              <span className="release-step-num">{stepNum < stage ? "✓" : stepNum}</span>
              <span>{label}</span>
            </li>
          );
        })}
      </ol>

      {error && (
        <div className="financing-alert" role="alert">
          <AlertTriangle size={15} aria-hidden="true" /> {error}
        </div>
      )}

      {stage === 1 && (
        <div className="release-stage-body">
          <h4>Stage 1 — Eligibility check</h4>
          <ul className="release-checklist">
            <li className={eligibility.balanceZero ? "ok" : "bad"}>
              <span>{eligibility.balanceZero ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />}</span>
              <div>
                <strong>Remaining balance: {money(breakdown.outstanding)}</strong>
                <p className="location-empty-note u-m-0">
                  {eligibility.balanceZero
                    ? "Agreement is settled in full."
                    : "All instalments must be cleared before release."}
                </p>
              </div>
            </li>
            <li className={eligibility.noOpenDisputes ? "ok" : "bad"}>
              <span>{eligibility.noOpenDisputes ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />}</span>
              <div>
                <strong>Disputes: {eligibility.noOpenDisputes ? "None open" : "Open dispute hold"}</strong>
                <p className="location-empty-note u-m-0">
                  {eligibility.noOpenDisputes
                    ? "No active dispute holds."
                    : "Resolve all open disputes first."}
                </p>
              </div>
            </li>
            <li className={eligibility.isOwner ? "ok" : "bad"}>
              <span>{eligibility.isOwner ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />}</span>
              <div>
                <strong>Staff role: {workspace.role}</strong>
                <p className="location-empty-note u-m-0">
                  {eligibility.isOwner
                    ? "Owner authorization available."
                    : "Requires shop owner approval."}
                </p>
              </div>
            </li>
          </ul>
          <div className="release-wizard-footer">
            <button type="button" className="outline" onClick={onClose}>
              Cancel
            </button>
            <button
              type="button"
              className="primary"
              disabled={!eligibility.eligible}
              onClick={() => setStage(2)}
            >
              Continue <ArrowRight size={15} />
            </button>
          </div>
        </div>
      )}

      {stage === 2 && (
        <div className="release-stage-body">
          <h4>Stage 2 — Authorization</h4>
          <label className="release-field">
            Release reason
            <select value={reason} onChange={(e) => setReason(e.target.value)}>
              {RELEASE_REASONS.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
          </label>
          <label className="release-field">
            Internal note (optional)
            <input
              type="text"
              maxLength={300}
              placeholder="e.g. Verified final UPI settlement ref #8812"
              value={customNote}
              onChange={(e) => setCustomNote(e.target.value)}
            />
          </label>
          <div className="release-notice-box">
            <strong>Customer-facing consequences</strong>
            <p className="location-empty-note u-m-0">
              Releasing restores unrestricted device access, clears management policies, revokes
              unused pairing tokens, and stops future EMI commands. Financial receipts and audit
              records remain safely archived.
            </p>
          </div>
          <label className="check">
            <input
              type="checkbox"
              checked={confirmedConsequences}
              onChange={(e) => setConfirmedConsequences(e.target.checked)}
            />
            I confirm owner authorization to permanently release this device.
          </label>
          <div className="release-wizard-footer">
            <button type="button" className="outline" onClick={() => setStage(1)}>
              <ArrowLeft size={15} /> Back
            </button>
            <button
              type="button"
              className="primary"
              disabled={!confirmedConsequences}
              onClick={() => setStage(3)}
            >
              Review release <ArrowRight size={15} />
            </button>
          </div>
        </div>
      )}

      {stage === 3 && (
        <div className="release-stage-body">
          <h4>Stage 3 — Execute release</h4>
          <div className="terms-grid">
            <div><small>Agreement</small><span>#{loan.id.slice(0, 8)}</span></div>
            <div><small>Balance</small><span>{money(breakdown.outstanding)}</span></div>
            <div><small>Reason</small><span>{reason}</span></div>
            <div><small>Approver</small><span>{workspace.role}</span></div>
          </div>
          <p className="location-empty-note u-m-0">
            This action is idempotent. After dispatch, the status will show{" "}
            <strong>Pending release</strong> until the Android device confirms removal.
          </p>
          <div className="release-wizard-footer">
            <button type="button" className="outline" disabled={busy} onClick={() => setStage(2)}>
              <ArrowLeft size={15} /> Back
            </button>
            <button
              type="button"
              className="primary"
              disabled={busy}
              onClick={() => void executeRelease()}
            >
              <ShieldCheck size={15} />
              {busy ? "Dispatching…" : "Dispatch release command"}
            </button>
          </div>
        </div>
      )}

      {stage === 4 && (
        <div className="release-stage-body">
          <h4>Stage 4 — Verification</h4>
          <div className={`release-status-banner ${releaseVerified ? "is-done" : "is-pending"}`}>
            {releaseVerified ? <CheckCircle2 size={18} /> : <Clock size={18} />}
            <div>
              <strong>
                {releaseVerified ? "Confirmed released" : "Pending device confirmation"}
              </strong>
              <p className="location-empty-note u-m-0">
                {releaseVerified
                  ? "The device confirmed policy removal and unrestricted access."
                  : "Release request is queued. Never treat the device as released until the phone syncs and confirms."}
              </p>
            </div>
          </div>
          {!releaseVerified && (
            <div className="release-notice-box">
              <strong>If the device is offline</strong>
              <p className="location-empty-note u-m-0">
                Ask the customer to connect to Wi-Fi or mobile data and open EMIGuard to refresh.
                You can also issue an offline emergency unlock code from the Device tab if needed.
              </p>
            </div>
          )}
          <div className="release-wizard-footer">
            {!workspace.deviceFinancing && !releaseVerified ? (
              <button
                type="button"
                className="outline"
                onClick={() => setSimulatedConfirmed(true)}
              >
                Simulate device confirmation
              </button>
            ) : (
              <button type="button" className="outline" onClick={onClose}>
                Keep pending &amp; close
              </button>
            )}
            <button type="button" className="primary" onClick={() => setStage(5)}>
              Continue to documents <ArrowRight size={15} />
            </button>
          </div>
        </div>
      )}

      {stage === 5 && (
        <div className="release-stage-body">
          <h4>Stage 5 — Completion &amp; documents</h4>
          <div className="release-status-banner is-done">
            <FileText size={18} />
            <div>
              <strong>
                {releaseVerified
                  ? "Release confirmed — ready to archive"
                  : "Release queued — preliminary documents available"}
              </strong>
              <p className="location-empty-note u-m-0">
                {releaseVerified
                  ? "Download the final Release Certificate and Settlement Statement for the customer."
                  : "Documents clearly reflect pending confirmation until the phone reports back."}
              </p>
            </div>
          </div>
          <div className="sale-btn-grid">
            <button type="button" className="primary" onClick={downloadReleaseCertificate}>
              <Download size={15} /> Release certificate PDF
            </button>
            <button type="button" className="outline" onClick={downloadSettlementStatement}>
              <Download size={15} /> Settlement statement PDF
            </button>
          </div>
          <div className="release-wizard-footer">
            <span className="location-empty-note">
              Audit records and payment receipts remain preserved.
            </span>
            <button type="button" className="outline" onClick={onClose}>
              Done
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
