import { money } from "../../../shared/components/charts";
import type { computeFinancialBreakdown, deriveEnrollmentLifecycle } from "../../../shared/lib/sale-utils";
import type { Row } from "../../../shared/types/model";

interface AgreementOverviewTabProps {
  current: Row;
  breakdown: ReturnType<typeof computeFinancialBreakdown>;
  lifecycle: ReturnType<typeof deriveEnrollmentLifecycle>;
  onOpenDevice: () => void;
}

export function AgreementOverviewTab({
  current,
  breakdown,
  lifecycle,
  onOpenDevice,
}: AgreementOverviewTabProps) {
  const isCash = current.sale_type === "cash";
  return (
    <div className="sale-module-stack">
      <div id="sale-terms" className="terms-grid sale-section-block">
        <div>
          <small>Sale price</small>
          <span>{money(breakdown.salePrice)}</span>
        </div>
        {isCash ? (
          <>
            <div>
              <small>Discount</small>
              <span>{money(Number(current.discount || 0))}</span>
            </div>
            <div>
              <small>Total payable</small>
              <span>{money(Number(current.total || breakdown.salePrice))}</span>
            </div>
            <div>
              <small>Paid received</small>
              <span>{money(Number(current.paid || 0))}</span>
            </div>
            <div>
              <small>Outstanding</small>
              <span>{money(Number(current.balance || 0))}</span>
            </div>
          </>
        ) : (
          <>
            <div>
              <small>Down payment</small>
              <span>{money(breakdown.downPayment)}</span>
            </div>
            <div>
              <small>Financed principal</small>
              <span>{money(breakdown.financedPrincipal)}</span>
            </div>
            <div>
              <small>
                Interest ({current.method} {current.bps / 100}%)
              </small>
              <span>{money(breakdown.interestTotal)}</span>
            </div>
            <div>
              <small>Disclosed fees</small>
              <span>{money(breakdown.processingFee)}</span>
            </div>
            <div>
              <small>Total repayment</small>
              <span>{money(breakdown.totalRepayment)}</span>
            </div>
          </>
        )}
      </div>

      {!isCash && (
        <div className="agreement-enroll-bar">
          <div className="row">
            <div>
              <span className="agreement-hero-label">Enrollment status</span>
              <span className={`lifecycle-pill tone-${lifecycle.tone}`}>{lifecycle.label}</span>
            </div>
            <button type="button" className="outline" onClick={onOpenDevice}>
              Open device
            </button>
          </div>
          <p className="location-empty-note u-m-0">{lifecycle.summary}</p>
          <div className="wizard-steps wizard-steps-3" aria-label="Enrollment progress">
            {["Sale created", "Invitation", "Verified"].map((label, idx) => {
              const activeStep = Math.min(3, lifecycle.step);
              return (
                <div
                  key={label}
                  className={
                    idx + 1 < activeStep
                      ? "wizard-step done"
                      : idx + 1 === activeStep
                        ? "wizard-step active"
                        : "wizard-step"
                  }
                >
                  <span className="wizard-step-num">{idx + 1}</span>
                  <span>{label}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {(breakdown.overdueAmount > 0 || current.onHold) && (
        <div className="financing-alert">
          <div>
            <strong>
              {current.onHold
                ? "Dispute hold active"
                : `Overdue: ${money(breakdown.overdueAmount)}`}
            </strong>
            <p className="location-empty-note u-m-0">
              {current.onHold
                ? "Enforcement is paused while the open dispute is reviewed."
                : "Check Payments for overdue instalments or open Actions to log a notice."}
            </p>
          </div>
        </div>
      )}

      <p className="location-empty-note u-m-0">
        Signed by {current.signer} · {new Date(current.accepted_at).toLocaleDateString("en-IN")}
        {current.imei1_tail ? ` · IMEI-1 •••• ${current.imei1_tail}` : ""}
        {current.imei2_tail ? ` · IMEI-2 •••• ${current.imei2_tail}` : ""}
        {" · "}
        {current.device_source === "ad_hoc_sale" ? "Ad-hoc sale" : "Inventory"}
      </p>
    </div>
  );
}
