import { CalendarClock, CreditCard } from "lucide-react";
import { StatusBadge } from "../../../design-system";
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

export type SaleTab =
  | "overview"
  | "payments"
  | "device"
  | "guarantors"
  | "customer"
  | "documents"
  | "actions"
  | "activity";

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
  const isCash = current.sale_type === "cash";
  const statusLabel = current.onHold ? "Hold" : current.status;
  const guidance = isCash
    ? current.balance > 0
      ? "Cash sale · Partial payment recorded"
      : "Cash sale · Paid in full"
    : paymentGuidance(
        {
          ...current,
          plan: current.plan.map((row: Row) => ({
            day: row.day,
            amount: row.amount,
            remaining: row.remaining,
          })),
        },
        today,
      );

  return (
    <>
      <section className="agreement-hero" aria-label="Agreement summary">
        <div className="agreement-hero-top">
          <div className="agreement-hero-identity">
            <p className="agreement-kicker u-m-0">
              {current.name} · {mask(current.phone)} · {current.branch}
            </p>
            <h2 className="agreement-device u-m-0">
              {current.model} · {mask(current.serial)} · #{current.id.slice(0, 8)}
            </h2>
          </div>
          <StatusBadge status={statusLabel} label={statusLabel} />
        </div>

        <div className="agreement-balance-row">
          <div className="agreement-balance-wrap">
            <span className="agreement-hero-label">Outstanding balance</span>
            <span className="agreement-balance">{money(breakdown.outstanding)}</span>
          </div>
          <div className="agreement-progress-meta">
            <span>
              Paid {money(breakdown.paidTotal)} of {money(breakdown.totalRepayment)}
            </span>
            <strong>{breakdown.progressPct}%</strong>
          </div>
        </div>

        <div
          className="progress-mini lg"
          role="progressbar"
          aria-valuenow={breakdown.progressPct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Repayment progress"
        >
          <div style={{ width: `${breakdown.progressPct}%` }} />
        </div>

        <div className="agreement-hero-stats">
          <div>
            <span>{isCash ? "Sale type" : "Financial"}</span>
            <strong>{isCash ? "Cash sale" : FINANCIAL_STATE_LABELS[deriveFinancialState(current)]}</strong>
            <small>{guidance}</small>
          </div>
          {!isCash && (
            <>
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
            </>
          )}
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
      </section>

      {current.balance > 0 && !current.onHold && saleTab !== "payments" && !releaseWizardOpen && (
        <div className="agreement-sticky-pay">
          <div className="agreement-sticky-pay-info">
            <CalendarClock size={16} aria-hidden="true" />
            <span>
              {current.next
                ? `Next installment: ${money(current.next.remaining)} due ${date(current.next.day, true)}`
                : `Remaining balance: ${money(current.balance)}`}
            </span>
          </div>
          <button type="button" className="primary" onClick={onCollectPayment}>
            <CreditCard size={15} aria-hidden="true" />
            Collect payment
          </button>
        </div>
      )}

      <nav className="ds-tabs sale-workspace-tabs" role="tablist" aria-label="Agreement sections">
        {(
          [
            ["overview", "Overview"],
            ["customer", "Device User"],
            ["device", "Device"],
            ["guarantors", "Guarantors"],
            ["payments", isCash ? "Payments" : "EMI & Payments"],
            ["documents", "Documents"],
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
