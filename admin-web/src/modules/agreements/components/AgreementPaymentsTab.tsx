import type { ReactNode } from "react";
import { ReceiptText } from "lucide-react";
import { StatusBadge } from "../../../design-system";
import { date, money } from "../../../shared/components/charts";
import { Grid } from "../../../shared/components/grid";
import type { Row } from "../../../shared/types/model";

interface AgreementPaymentsTabProps {
  current: Row;
  owner: boolean;
  payments: Row[];
  paymentsView: "schedule" | "history";
  setPaymentsView: (view: "schedule" | "history") => void;
  plan: (items: Row[]) => ReactNode;
  onCollectPayment: () => void;
  onOpenReceipt: (loanId: string, receiptId: string) => void;
  onReversePayment: (loanId: string, receiptId: string) => void;
}

export function AgreementPaymentsTab({
  current,
  owner,
  payments,
  paymentsView,
  setPaymentsView,
  plan,
  onCollectPayment,
  onOpenReceipt,
  onReversePayment,
}: AgreementPaymentsTabProps) {
  const isCash = current.sale_type === "cash";
  const effectiveView = isCash ? "history" : paymentsView;
  return (
    <div id="sale-payments" className="sale-module-stack">
      <div className="u-flex-between">
        <div className="ds-tabs ds-tabs-segmented" role="group" aria-label="Payments view">
          {!isCash && (
            <button
              type="button"
              className={effectiveView === "schedule" ? "ds-tab is-active" : "ds-tab"}
              onClick={() => setPaymentsView("schedule")}
            >
              Schedule ({current.plan.length})
            </button>
          )}
          <button
            type="button"
            className={effectiveView === "history" ? "ds-tab is-active" : "ds-tab"}
            onClick={() => setPaymentsView("history")}
          >
            History ({current.entries.length})
          </button>
        </div>
        {current.balance > 0 && !current.onHold && (
          <button type="button" className="primary" onClick={onCollectPayment}>
            Collect payment
          </button>
        )}
      </div>

      {effectiveView === "schedule" ? (
        <div id="sale-schedule" className="agreement-schedule">
          {plan(current.plan)}
        </div>
      ) : current.entries.length === 0 ? (
        <div className="sale-empty-card">
          <ReceiptText size={24} aria-hidden="true" />
          <strong>No payments yet</strong>
          <p className="location-empty-note u-m-0">
            Cash, UPI, and bank receipts appear here automatically.
          </p>
        </div>
      ) : (
        <Grid<Row & { id: string }>
          name="Sale payments"
          allowExport={owner}
          items={(current.entries as Row[]).map((e) => ({ ...e, id: e.id }))}
          columns={[
            { label: "Reference", value: (e) => e.ref, priority: 1 },
            { label: "Date", value: (e) => e.day, render: (e) => date(e.day, true), priority: 1 },
            { label: "Amount", value: (e) => Number(e.amount), render: (e) => money(e.amount), numeric: true, priority: 1 },
            {
              label: "Type",
              value: (e) => (e.undo ? "Reversal" : "Payment"),
              render: (e) => (
                <StatusBadge
                  status={e.undo ? "Rejected" : "Paid"}
                  label={e.undo ? "Reversal" : "Recorded"}
                />
              ),
              priority: 2,
            },
            {
              label: "Actions",
              action: true,
              value: () => "",
              render: (e) => (
                <div className="sale-row-actions">
                  <button
                    type="button"
                    className="link"
                    onClick={() => onOpenReceipt(e.loan, e.id)}
                  >
                    Receipt
                  </button>
                  {owner && !e.undo && !payments.some((p) => p.undo === e.id) && (
                    <button
                      type="button"
                      className="link"
                      onClick={() => onReversePayment(e.loan, e.id)}
                    >
                      Reverse
                    </button>
                  )}
                </div>
              ),
            },
          ]}
        />
      )}
    </div>
  );
}
