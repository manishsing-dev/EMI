import { Check, Smartphone } from "lucide-react";
import { AlertBanner, Badge, Button, type Tone } from "../../../design-system";
import { money } from "../../../shared/components/charts";
import type {
  computeFinancialBreakdown,
  deriveEnrollmentLifecycle,
} from "../../../shared/lib/sale-utils";
import type { Row } from "../../../shared/types/model";

interface AgreementOverviewTabProps {
  current: Row;
  breakdown: ReturnType<typeof computeFinancialBreakdown>;
  lifecycle: ReturnType<typeof deriveEnrollmentLifecycle>;
  onOpenDevice: () => void;
}

function mapLifecycleTone(tone: string): Tone {
  if (tone === "ok" || tone === "success" || tone === "green") return "success";
  if (tone === "warn" || tone === "warning" || tone === "amber" || tone === "orange") return "warning";
  if (tone === "bad" || tone === "danger" || tone === "error" || tone === "red") return "danger";
  if (tone === "info" || tone === "blue") return "info";
  return "neutral";
}

export function AgreementOverviewTab({
  current,
  breakdown,
  lifecycle,
  onOpenDevice,
}: AgreementOverviewTabProps) {
  const isCash = current.sale_type === "cash";
  const activeStep = Math.min(3, lifecycle.step);

  return (
    <div className="sale-module-stack">
      {(breakdown.overdueAmount > 0 || current.onHold) && (
        <AlertBanner
          tone={current.onHold ? "warning" : "danger"}
          title={
            current.onHold
              ? "Dispute hold active"
              : `Overdue balance: ${money(breakdown.overdueAmount)}`
          }
        >
          {current.onHold
            ? "Enforcement is paused while the open dispute is under review."
            : "Review Payments for overdue installments or open Actions to log a notice."}
        </AlertBanner>
      )}

      <section id="sale-terms" className="agreement-card" aria-label="Financial terms">
        <div className="agreement-card-head">
          <div className="agreement-card-title-group">
            <h3>{isCash ? "Cash sale summary" : "Financing breakdown"}</h3>
            <p className="ds-caption">
              {isCash
                ? "Direct retail settlement ledger."
                : `${current.method} interest at ${current.bps / 100}% · Disclosed KFS terms.`}
            </p>
          </div>
        </div>

        <div className="terms-grid">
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
              <div className={Number(current.balance || 0) > 0 ? "is-danger" : "is-featured"}>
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
              <div className="is-featured">
                <small>Total repayment</small>
                <span>{money(breakdown.totalRepayment)}</span>
              </div>
            </>
          )}
        </div>
      </section>

      {!isCash && (
        <section className="agreement-card" aria-label="Device enrollment progress">
          <div className="agreement-card-head">
            <div className="agreement-card-title-group">
              <h3>
                Device enrollment
                <Badge tone={mapLifecycleTone(lifecycle.tone)} dot>
                  {lifecycle.label}
                </Badge>
              </h3>
              <p className="ds-caption">{lifecycle.summary}</p>
            </div>
            <div className="agreement-card-actions">
              <Button
                variant="outline"
                size="sm"
                leftIcon={<Smartphone size={14} />}
                onClick={onOpenDevice}
              >
                Open device
              </Button>
            </div>
          </div>

          <div className="enrollment-stepper wizard-steps wizard-steps-3" aria-label="Enrollment progress">
            {["Sale created", "Invitation issued", "Device verified"].map((label, idx) => {
              const stepNum = idx + 1;
              const isDone = stepNum < activeStep;
              const isActive = stepNum === activeStep;
              return (
                <div
                  key={label}
                  className={
                    isDone
                      ? "wizard-step done"
                      : isActive
                        ? "wizard-step active"
                        : "wizard-step"
                  }
                >
                  <span className="wizard-step-num" aria-hidden="true">
                    {isDone ? <Check size={12} /> : stepNum}
                  </span>
                  <span>{label}</span>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <div className="agreement-meta-strip">
        <span>
          Signed by <strong>{current.signer}</strong>
        </span>
        <span>·</span>
        <span className="ds-numeric">
          {new Date(current.accepted_at).toLocaleDateString("en-IN")}
        </span>
        {current.imei1_tail && (
          <>
            <span>·</span>
            <span className="ds-mono">IMEI-1 •••• {current.imei1_tail}</span>
          </>
        )}
        {current.imei2_tail && (
          <>
            <span>·</span>
            <span className="ds-mono">IMEI-2 •••• {current.imei2_tail}</span>
          </>
        )}
        <span>·</span>
        <span>{current.device_source === "ad_hoc_sale" ? "Ad-hoc sale" : "Inventory stock"}</span>
      </div>
    </div>
  );
}