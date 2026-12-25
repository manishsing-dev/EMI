import { date, money } from "../../../shared/components/charts";
import {
  FINANCIAL_STATE_LABELS,
  RELEASE_STATE_LABELS,
  deriveFinancialState,
  paymentGuidance,
  type DeviceReleaseState,
  type computeFinancialBreakdown,
  type deriveEnrollmentLifecycle,
} from "../../../shared/lib/sale-utils";
import type { Row } from "../../../shared/types/model";
import { mask } from "../../../shell/constants";

export type SaleTab = "overview" | "payments" | "device" | "customer" | "actions" | "activity";

interface AgreementHeroProps {
  current: Row;
  today: string;
  breakdown: ReturnType<typeof computeFinancialBreakdown>;
  lifecycle: ReturnType<typeof deriveEnrollmentLifecycle>;
  inventoryIntegrationEnabled: boolean;
  saleTab: SaleTab;
  releaseWizardOpen: boolean;
  linkNotice: string;
  onSelectTab: (tab: SaleTab) => void;
  onCollectPayment: () => void;
}

export function AgreementHero({
  current,
  today,
  breakdown,
  lifecycle,
  inventoryIntegrationEnabled,
  saleTab,
  releaseWizardOpen,
  linkNotice,
  onSelectTab,
  onCollectPayment,
}: AgreementHeroProps) {
  return (
    <>
      <div className="agreement-hero">
        <div className="row">
          <div>
            <p className="agreement-kicker u-m-0">
              {current.name} · {mask(current.phone)} · {current.branch}
            </p>
            <div className="agreement-device">
              {current.model} · {mask(current.serial)} · #{current.id.slice(0, 8)}
            </div>
          </div>
          <span
            className={`financing-state-pill ${
              current.onHold
                ? "st-reminder"
                : current.status === "Completed"
                  ? "st-released"
                  : current.status === "Overdue"
                    ? "st-restricted"
                    : current.status === "Due today"
                      ? "st-reminder"
                      : "st-active"
            }`}
          >
            {current.onHold ? "Hold" : current.status}
          </span>
        </div>

        <div className="agreement-balance-row">
          <div className="agreement-balance-wrap">
            <span className="agreement-hero-label">Outstanding</span>
            <span className="agreement-balance">{money(breakdown.outstanding)}</span>
          </div>
          <div className="agreement-progress-meta">
            <span>
              Paid {money(breakdown.paidTotal)} of {money(breakdown.totalRepayment)} ({breakdown.progressPct}%)
            </span>
          </div>
        </div>
        <div className="progress-mini lg">
          <div style={{ width: `${breakdown.progressPct}%` }} />
        </div>

        <div className="agreement-hero-stats">
          <div>
            <span>Financial</span>
            <strong>{FINANCIAL_STATE_LABELS[deriveFinancialState(current)]}</strong>
            <small>
              {paymentGuidance(
                {
                  ...current,
                  plan: current.plan.map((row: Row) => ({
                    day: row.day,
                    amount: row.amount,
                    remaining: row.remaining,
                  })),
                },
                today,
              )}
            </small>
          </div>
          <div>
            <span>Enrollment</span>
            <strong>{lifecycle.label}</strong>
          </div>
          <div>
            <span>Release</span>
            <strong>
              {RELEASE_STATE_LABELS[(current.release_status as DeviceReleaseState) || "not_requested"] ??
                "Not requested"}
            </strong>
          </div>
          <div>
            <span>Next due</span>
            <strong>{current.next ? date(current.next.day, true) : "Paid in full"}</strong>
          </div>
          <div>
            <span>Next amount</span>
            <strong>{current.next ? money(current.next.remaining) : "₹0"}</strong>
          </div>
          <div>
            <span>Inventory</span>
            <strong>
              {inventoryIntegrationEnabled
                ? current.device_source === "ad_hoc_sale"
                  ? "Manual"
                  : "Linked"
                : "Independent"}
            </strong>
          </div>
        </div>
      </div>

      {current.balance > 0 && !current.onHold && saleTab !== "payments" && !releaseWizardOpen && (
        <div className="agreement-sticky-pay">
          <span>
            {current.next
              ? `Next: ${money(current.next.remaining)} due ${date(current.next.day, true)}`
              : `Balance: ${money(current.balance)}`}
          </span>
          <button type="button" className="primary" onClick={onCollectPayment}>
            Collect payment
          </button>
        </div>
      )}

      <nav className="ds-tabs ds-tabs-pills sale-workspace-tabs" role="tablist" aria-label="Agreement sections">
        {(
          [
            ["overview", "Overview"],
            ["payments", "Payments"],
            ["device", "Device"],
            ["customer", "Customer"],
            ["actions", "Actions"],
            ["activity", "Activity"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={saleTab === key}
            className={saleTab === key ? "ds-tab is-active" : "ds-tab"}
            onClick={() => onSelectTab(key)}
          >
            {label}
          </button>
        ))}
      </nav>

      {linkNotice && (
        <p role="status" className="settings-alert ok u-m-0">
          {linkNotice}
        </p>
      )}
    </>
  );
}
