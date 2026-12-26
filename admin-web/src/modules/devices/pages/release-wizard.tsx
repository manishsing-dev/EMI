import "./device-operations.scss";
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
import type { Row, Workspace } from "../../../shared/types/model";
import { date, money } from "../../../shared/components/charts";
import { buildPdfBlob, downloadBlob } from "../../../shared/lib/pdf";
import { computeFinancialBreakdown } from "../../../shared/lib/sale-utils";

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
  const notAlreadyReleased = opts.complianceState !== "RELEASED_COMPLETED";
  const blockers: string[] = [];

  if (!opts.isOwner)
    blockers.push("Only the shop owner can authorize device release.");
  if (!balanceZero)
    blockers.push(
      `Outstanding balance of ${money(Number(loan.balance || 0))} must be settled first. For cancellations or corrections, use the corresponding agreement action.`,
    );
  if (!noOpenDisputes)
    blockers.push("Resolve open disputes before releasing the device.");
  if (!notAlreadyReleased)
    blockers.push("Device release is already confirmed.");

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
  "Full repayment",
  "Early settlement",
  "Incorrect agreement",
  "Authorized contract cancellation",
  "Device replacement",
  "Device return",
  "Administrative correction",
  "Other authorized reason",
] as const;

const STAGES = [
  "Review",
  "Reason",
  "Authorize",
  "Process",
  "Verify",
  "Complete",
] as const;

export type VerificationStatus =
  | "release_requested"
  | "awaiting_connection"
  | "processing"
  | "awaiting_verification"
  | "release_confirmed"
  | "release_failed"
  | "manual_assistance";

const VERIFICATION_LABELS: Record<VerificationStatus, string> = {
  release_requested: "Release requested",
  awaiting_connection: "Awaiting device connection",
  processing: "Processing",
  awaiting_verification: "Awaiting verification",
  release_confirmed: "Release confirmed",
  release_failed: "Release failed",
  manual_assistance: "Manual assistance required",
};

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
  const isConfirmedReleased = complianceState === "RELEASED_COMPLETED";

  const [stage, setStage] = useState<number>(
    isConfirmedReleased ? 6 : pendingRelease ? 5 : 1,
  );
  const [reason, setReason] = useState<string>(
    Number(loan.balance || 0) <= 0 ? RELEASE_REASONS[0] : RELEASE_REASONS[2],
  );
  const [customNote, setCustomNote] = useState("");
  const [confirmedConsequences, setConfirmedConsequences] = useState(false);
  const [customerAcknowledged, setCustomerAcknowledged] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [dispatchedAt, setDispatchedAt] = useState<string | null>(null);
  const [simulatedConfirmed, setSimulatedConfirmed] = useState(false);
  const [verificationState, setVerificationState] =
    useState<VerificationStatus>(
      isConfirmedReleased
        ? "release_confirmed"
        : pendingRelease
          ? "awaiting_connection"
          : "release_requested",
    );

  const releaseRef = useMemo(
    () =>
      String(
        loan.release_reference ||
          `REL-${String(loan.id).slice(0, 8).toUpperCase()}`,
      ),
    [loan.id, loan.release_reference],
  );

  const eligibility = useMemo(
    () => evaluateReleaseEligibility(loan, { isOwner, complianceState }),
    [loan, isOwner, complianceState],
  );
  const breakdown = useMemo(() => computeFinancialBreakdown(loan), [loan]);
  const [verifiedByDevice, setVerifiedByDevice] = useState(false);
  const releaseVerified = isConfirmedReleased || verifiedByDevice;

  async function refreshReleaseStatus() {
    const api = workspace.deviceFinancing;
    if (!api) return;
    setBusy(true);
    setError("");
    try {
      const device = (await api.overview()).find(
        (entry) => entry.loan === loan.id,
      );
      if (!device) throw new Error("Device status unavailable for this sale.");
      if (device.compliance_state === "RELEASED_COMPLETED") {
        setVerifiedByDevice(true);
        setStage(6);
      } else if (device.pending_command?.action === "release_permanently") {
        setVerificationState("awaiting_connection");
        setStage(5);
      } else {
        setError("No confirmed or pending release was found for this sale.");
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not refresh device status.",
      );
    } finally {
      setBusy(false);
    }
  }
  const canProceedStage2 =
    eligibility.isOwner &&
    eligibility.noOpenDisputes &&
    eligibility.balanceZero &&
    eligibility.notAlreadyReleased &&
    !releaseVerified &&
    !pendingRelease;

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
      setVerificationState("awaiting_connection");
      setStage(5);
      await onCompleted();
    } catch (err) {
      setVerificationState("release_failed");
      setError(
        err instanceof Error
          ? err.message
          : "Could not dispatch release command. Check balance, active rules, and permissions.",
      );
    } finally {
      setBusy(false);
    }
  }

  function downloadReleaseCertificate() {
    const lines = [
      `Release Reference: ${releaseRef}`,
      `Shop: ${shopName}`,
      `Agreement: #${loan.id.slice(0, 8).toUpperCase()}`,
      `Date issued: ${new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST`,
      "",
      "CUSTOMER & DEVICE",
      `Customer: ${loan.name}`,
      `Branch: ${loan.branch}`,
      `Device model: ${loan.model}`,
      `Device serial (masked): ****${String(loan.serial || "").slice(-4)}`,
      "",
      "RELEASE AUTHORIZATION",
      `Status: ${releaseVerified ? "CONFIRMED RELEASED" : VERIFICATION_LABELS[verificationState].toUpperCase()}`,
      `Reason: ${reason}${customNote.trim() ? ` (${customNote.trim()})` : ""}`,
      `Approving role: ${workspace.role}`,
      `Customer acknowledgment: ${customerAcknowledged ? "Recorded" : "Not required / pending"}`,
      `Dispatched: ${dispatchedAt ? date(dispatchedAt, true) : "Recorded on agreement"}`,
      "",
      "EFFECT OF RELEASE",
      "- Normal unrestricted customer device access restored.",
      "- Applicable factory-reset and management policies cleared via supported Android APIs.",
      "- Obsolete enrollment credentials revoked after confirmation.",
      "- Financial ledger and audit trail preserved per statutory retention rules.",
    ];
    downloadBlob(
      buildPdfBlob(`EMIGuard Device Release Certificate ${releaseRef}`, lines),
      `EMIGuard-Release-Certificate-${releaseRef}.pdf`,
    );
  }

  function downloadSettlementStatement() {
    const ref = loan.id.slice(0, 8).toUpperCase();
    const lines = [
      `Release Reference: ${releaseRef}`,
      `Shop: ${shopName}`,
      `Agreement: #${ref}`,
      `Customer: ${loan.name}`,
      `Device: ${loan.model} (****${String(loan.serial || "").slice(-4)})`,
      `Statement date: ${new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST`,
      "",
      "FINANCIAL SUMMARY",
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
            {releaseRef} · {loan.model} · {loan.name}
          </p>
        </div>
        <button
          type="button"
          className="icon-btn"
          onClick={onClose}
          aria-label="Close release wizard"
        >
          <X size={16} />
        </button>
      </div>

      <ol
        className="release-stepper release-stepper-6"
        aria-label="Release stages"
      >
        {STAGES.map((label, idx) => {
          const stepNum = idx + 1;
          const cls =
            stepNum < stage
              ? "release-step done"
              : stepNum === stage
                ? "release-step active"
                : "release-step";
          return (
            <li
              key={label}
              className={cls}
              aria-current={stepNum === stage ? "step" : undefined}
            >
              <span className="release-step-num">
                {stepNum < stage ? "✓" : stepNum}
              </span>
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
          <h4>Stage 1 — Agreement review</h4>
          <div className="terms-grid">
            <div>
              <small>Customer</small>
              <span>{loan.name}</span>
            </div>
            <div>
              <small>Device</small>
              <span>{loan.model}</span>
            </div>
            <div>
              <small>Outstanding</small>
              <span>{money(breakdown.outstanding)}</span>
            </div>
            <div>
              <small>Settlement</small>
              <span>
                {eligibility.balanceZero ? "Settled" : "Balance open"}
              </span>
            </div>
            <div>
              <small>Disputes</small>
              <span>{eligibility.noOpenDisputes ? "None" : "Open hold"}</span>
            </div>
            <div>
              <small>Role</small>
              <span>{workspace.role}</span>
            </div>
          </div>
          <div className="release-wizard-footer">
            <button type="button" className="outline" onClick={onClose}>
              Cancel
            </button>
            <button
              type="button"
              className="primary"
              disabled={!canProceedStage2 || busy}
              onClick={() => setStage(2)}
            >
              Choose reason <ArrowRight size={15} />
            </button>
          </div>
        </div>
      )}

      {stage === 2 && (
        <div className="release-stage-body">
          <h4>Stage 2 — Release reason</h4>
          <label className="release-field">
            Reason for release
            <select value={reason} onChange={(e) => setReason(e.target.value)}>
              {RELEASE_REASONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </label>
          <label className="release-field">
            Note / reference (optional)
            <input
              type="text"
              maxLength={300}
              placeholder="e.g. Settlement ref #8812 or wrong enrollment note"
              value={customNote}
              onChange={(e) => setCustomNote(e.target.value)}
            />
          </label>
          {!eligibility.balanceZero && (
            <p className="location-empty-note u-m-0">
              Settle the remaining balance before requesting permanent release
              here.
            </p>
          )}
          <div className="release-wizard-footer">
            <button
              type="button"
              className="outline"
              onClick={() => setStage(1)}
            >
              <ArrowLeft size={15} /> Back
            </button>
            <button
              type="button"
              className="primary"
              disabled={!canProceedStage2}
              onClick={() => setStage(3)}
            >
              Authorize <ArrowRight size={15} />
            </button>
          </div>
        </div>
      )}

      {stage === 3 && (
        <div className="release-stage-body">
          <h4>Stage 3 — Authorization</h4>
          <div className="release-notice-box">
            <strong>Customer consequences</strong>
            <p className="location-empty-note u-m-0">
              Release restores unrestricted device access, clears applicable
              factory-reset and management policies using supported Android
              APIs, revokes obsolete credentials after confirmation, and
              preserves financial &amp; audit records.
            </p>
          </div>
          <label className="check">
            <input
              type="checkbox"
              checked={confirmedConsequences}
              onChange={(e) => setConfirmedConsequences(e.target.checked)}
            />
            I confirm authorized owner approval for release ({releaseRef}).
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={customerAcknowledged}
              onChange={(e) => setCustomerAcknowledged(e.target.checked)}
            />
            Customer informed / acknowledgment recorded (optional).
          </label>
          <div className="release-wizard-footer">
            <button
              type="button"
              className="outline"
              onClick={() => setStage(2)}
            >
              <ArrowLeft size={15} /> Back
            </button>
            <button
              type="button"
              className="primary"
              disabled={!confirmedConsequences}
              onClick={() => setStage(4)}
            >
              Continue to processing <ArrowRight size={15} />
            </button>
          </div>
        </div>
      )}

      {stage === 4 && (
        <div className="release-stage-body">
          <h4>Stage 4 — Release processing</h4>
          <div className="terms-grid">
            <div>
              <small>Reference</small>
              <span>{releaseRef}</span>
            </div>
            <div>
              <small>Reason</small>
              <span>{reason}</span>
            </div>
            <div>
              <small>Balance</small>
              <span>{money(breakdown.outstanding)}</span>
            </div>
            <div>
              <small>Approver</small>
              <span>{workspace.role}</span>
            </div>
          </div>
          <p className="location-empty-note u-m-0">
            Idempotent and safe to retry. After dispatch, status will show{" "}
            <strong>Awaiting device connection</strong> until the Android phone
            confirms removal.
          </p>
          <div className="release-wizard-footer">
            <button
              type="button"
              className="outline"
              disabled={busy}
              onClick={() => setStage(3)}
            >
              <ArrowLeft size={15} /> Back
            </button>
            <button
              type="button"
              className="primary"
              disabled={busy}
              onClick={() => void executeRelease()}
            >
              <ShieldCheck size={15} />
              {busy ? "Processing…" : "Dispatch release command"}
            </button>
          </div>
        </div>
      )}

      {stage === 5 && (
        <div className="release-stage-body">
          <h4>Stage 5 — Verification</h4>
          <div
            className={`release-status-banner ${releaseVerified ? "is-done" : "is-pending"}`}
          >
            {releaseVerified ? <CheckCircle2 size={18} /> : <Clock size={18} />}
            <div>
              <strong>
                {releaseVerified
                  ? "Release confirmed"
                  : simulatedConfirmed
                    ? "Simulated confirmation"
                    : VERIFICATION_LABELS[verificationState]}
              </strong>
              <p className="location-empty-note u-m-0">
                {releaseVerified
                  ? "The phone acknowledged release from EMI management."
                  : "Never mark a device released before confirmation. Keep the phone online and open EMIGuard to sync."}
              </p>
            </div>
          </div>
          {!releaseVerified && (
            <div className="release-notice-box">
              <strong>Offline recovery &amp; support</strong>
              <p className="location-empty-note u-m-0">
                Ask the customer to connect to Wi-Fi/data and tap refresh. If
                unreachable, use the offline emergency unlock code flow or mark{" "}
                <strong>Manual assistance required</strong>.
              </p>
            </div>
          )}
          <div className="release-wizard-footer">
            {!workspace.deviceFinancing && !releaseVerified ? (
              <span className="location-empty-note">
                Backend unavailable — confirmation cannot be verified.
              </span>
            ) : !releaseVerified ? (
              <>
                <button
                  type="button"
                  className="outline"
                  disabled={busy}
                  onClick={() => void refreshReleaseStatus()}
                >
                  {busy ? "Refreshing…" : "Refresh status"}
                </button>
                <button
                  type="button"
                  className="outline"
                  onClick={() => setVerificationState("manual_assistance")}
                >
                  Mark manual assistance
                </button>
              </>
            ) : (
              <span className="location-empty-note">Verified</span>
            )}
            <button
              type="button"
              className="primary"
              onClick={() => setStage(6)}
            >
              Documents &amp; finish <ArrowRight size={15} />
            </button>
          </div>
        </div>
      )}

      {stage === 6 && (
        <div className="release-stage-body">
          <h4>Stage 6 — Completion</h4>
          <div className="release-status-banner is-done">
            <FileText size={18} />
            <div>
              <strong>
                {releaseVerified
                  ? `Release confirmed · ${releaseRef}`
                  : `Release pending · ${releaseRef}`}
              </strong>
              <p className="location-empty-note u-m-0">
                {releaseVerified
                  ? "Download the Release Certificate and Final Settlement Statement."
                  : "The release certificate becomes available after the phone confirms."}
              </p>
            </div>
          </div>
          <div className="sale-btn-grid">
            <button
              type="button"
              className="primary"
              disabled={!releaseVerified}
              onClick={downloadReleaseCertificate}
            >
              <Download size={15} /> Release certificate PDF
            </button>
            <button
              type="button"
              className="outline"
              onClick={downloadSettlementStatement}
            >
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
