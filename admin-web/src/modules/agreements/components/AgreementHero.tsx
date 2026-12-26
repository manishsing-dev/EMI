import { useEffect } from "react";
import { CalendarClock, ChevronDown, CreditCard, Smartphone } from "lucide-react";
import { AlertBanner, Button, StatusBadge, Tabs } from "../../../design-system";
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
  | "enrollment"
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
  tabsId: string;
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
  tabsId,
  releaseWizardOpen,
  linkNotice,
  onSelectTab,
  onCollectPayment,
}: AgreementHeroProps) {
  const isCash = current.sale_type === "cash";
  const statusLabel = current.onHold ? "Hold" : current.status;
  const guarantorCount = Array.isArray(current.guarantors)
    ? current.guarantors.length
    : 0;
  const paymentCount = Array.isArray(current.entries)
    ? current.entries.length
    : 0;
  const disputeCount = Array.isArray(current.cases) ? current.cases.length : 0;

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

  const clampedPct = Math.min(100, Math.max(0, breakdown.progressPct));

  // Keep the selected tab in view and start each section at its top.
  useEffect(() => {
    const rail = document.getElementById(tabsId);
    const active = rail?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
    if (!rail || !active) return;
    rail.closest("dialog")?.scrollTo({ top: 0, behavior: "auto" });
    const railRect = rail.getBoundingClientRect();
    const tabRect = active.getBoundingClientRect();
    if (tabRect.left < railRect.left) rail.scrollLeft += tabRect.left - railRect.left;
    else if (tabRect.right > railRect.right) rail.scrollLeft += tabRect.right - railRect.right;
  }, [saleTab, tabsId]);

  return (
    <>
      <section className="agreement-hero" data-compact={saleTab !== "overview" || undefined} aria-label="Agreement summary">
        <div className="agreement-hero-feature">
          <div className="agreement-hero-top">
            <div className="agreement-hero-identity">
              <span className="agreement-hero-icon" aria-hidden="true"><Smartphone size={22} /></span>
              <div>
                <h2 className="agreement-device u-m-0">{current.model}</h2>
                <p className="agreement-kicker u-m-0">
                  {current.name} · {mask(String(current.phone || ""))}
                </p>
              </div>
            </div>
            <StatusBadge status={statusLabel} label={statusLabel} />
            <p className="agreement-hero-reference u-m-0">
              {current.branch ? `${current.branch} · ` : ""}
              {current.serial ? `Serial ${mask(String(current.serial))} · ` : ""}<span className="ds-mono">#{current.id.slice(0, 8)}</span>
            </p>
          </div>

        <div className="agreement-balance-row">
          <div className="agreement-balance-wrap">
            <span className="agreement-hero-label">Outstanding balance</span>
            <span className="agreement-balance ds-numeric">
              {money(breakdown.outstanding)}
            </span>
          </div>
          <div className="agreement-progress-meta ds-numeric">
            <span>
              Paid {money(breakdown.paidTotal)} of {money(breakdown.totalRepayment)}
            </span>
            <strong>{clampedPct}%</strong>
          </div>
        </div>

        <div
          className="agreement-progress-track progress-mini lg"
          role="progressbar"
          aria-valuenow={clampedPct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Repayment progress"
        >
          <div style={{ width: `${clampedPct}%` }} />
        </div>

        </div>

        <details className="agreement-status-disclosure">
          <summary><span>Agreement status{!isCash ? ` · ${lifecycle.label}` : ""}</span><ChevronDown size={16} aria-hidden="true" /></summary>
          <div className="agreement-hero-stats" role="region" aria-label="Agreement metrics">
          <div>
            <span>{isCash ? "Sale type" : "Financial"}</span>
            <strong>
              {isCash
                ? "Cash sale"
                : FINANCIAL_STATE_LABELS[deriveFinancialState(current)]}
            </strong>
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
                  {RELEASE_STATE_LABELS[
                    (current.release_status as DeviceReleaseState) || "not_requested"
                  ] ?? "Not requested"}
                </strong>
              </div>
              <div>
                <span>Next due</span>
                <strong>
                  {current.next ? date(current.next.day, true) : "Paid in full"}
                </strong>
              </div>
              <div>
                <span>Next amount</span>
                <strong className="ds-numeric">
                  {current.next ? money(current.next.remaining) : "₹0"}
                </strong>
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
        </details>
      </section>

      {current.balance > 0 &&
        !current.onHold &&
        saleTab === "overview" &&
        !releaseWizardOpen && (
          <div className="agreement-sticky-pay">
            <div className="agreement-sticky-pay-info">
              <CalendarClock size={16} aria-hidden="true" />
              <div className="agreement-next-copy">
                <span>{current.next ? "Next installment" : "Remaining balance"}</span>
                <strong className="ds-numeric">{money(current.next ? current.next.remaining : current.balance)}</strong>
                {current.next && <small>Due {date(current.next.day, true)}</small>}
              </div>
            </div>
            <Button
              variant="primary"
              size="sm"
              leftIcon={<CreditCard size={15} />}
              onClick={onCollectPayment}
            >
              Collect payment
            </Button>
          </div>
        )}

      <Tabs<SaleTab>
        id={tabsId}
        label="Agreement sections"
        variant="underline"
        className="sale-workspace-tabs"
        active={saleTab}
        onChange={onSelectTab}
        items={[
          { key: "overview", label: "Overview" },
          {
            key: "payments",
            label: isCash ? "Payments" : "EMI & Payments",
            count: paymentCount > 0 ? paymentCount : undefined,
          },
          { key: "customer", label: "Device User" },
          ...(!isCash ? [{ key: "enrollment" as const, label: "Enrollment QR" }] : []),
          { key: "device", label: isCash ? "Device" : "Device actions" },
          {
            key: "guarantors",
            label: "Guarantors",
            count: guarantorCount > 0 ? guarantorCount : undefined,
          },
          { key: "documents", label: "Documents" },
          { key: "actions", label: "Actions" },
          {
            key: "activity",
            label: "Activity",
            count: disputeCount > 0 ? disputeCount : undefined,
          },
        ]}
      />

      {linkNotice && (
        <AlertBanner tone="success">{linkNotice}</AlertBanner>
      )}
    </>
  );
}