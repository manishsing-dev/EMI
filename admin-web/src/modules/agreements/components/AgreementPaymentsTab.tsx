import type { ReactNode } from "react";
import { CreditCard, ReceiptText } from "lucide-react";
import { Button, EmptyState, StatusBadge, Tabs } from "../../../design-system";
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

  const viewTabs: { key: "schedule" | "history"; label: string; count: number }[] = isCash
    ? [{ key: "history", label: "History", count: current.entries.length }]
    : [
      { key: "schedule", label: "Schedule", count: current.plan.length },
      { key: "history", label: "History", count: current.entries.length },
    ];

  const renderReceiptActions = (e: Row) => (
    <div className="sale-row-actions agreement-receipt-actions">
      <Button variant="outline" size="sm" onClick={() => onOpenReceipt(e.loan, e.id)}>
        Receipt
      </Button>
      {owner && !e.undo && !payments.some((p) => p.undo === e.id) && (
        <Button variant="danger" size="sm" onClick={() => onReversePayment(e.loan, e.id)}>
          Reverse
        </Button>
      )}
    </div>
  );

  return (
    <div id="sale-payments" className="sale-module-stack">
      <div className="u-flex-between agreement-payment-toolbar">
        <Tabs<"schedule" | "history">
          label="Payments view"
          variant="segmented"
          active={effectiveView}
          onChange={setPaymentsView}
          items={viewTabs}
        />

        {current.balance > 0 && !current.onHold && (
          <Button
            variant="primary"
            size="sm"
            leftIcon={<CreditCard size={14} />}
            onClick={onCollectPayment}
          >
            Collect payment
          </Button>
        )}
      </div>

      {effectiveView === "schedule" ? (
        <div id="sale-schedule" className="agreement-schedule">
          {plan(current.plan)}
        </div>
      ) : current.entries.length === 0 ? (
        <div className="agreement-card">
          <EmptyState
            icon={<ReceiptText size={22} />}
            title="No payments recorded yet"
            description="Cash, UPI, and bank receipts collected against this agreement will appear here automatically."
            action={
              current.balance > 0 && !current.onHold ? (
                <Button variant="primary" size="sm" onClick={onCollectPayment}>
                  Record first payment
                </Button>
              ) : undefined
            }
          />
        </div>
      ) : (
        <Grid<Row & { id: string }>
          name="Sale payments"
          className="agreement-payment-grid"
          allowExport={owner}
          renderCard={(e) => (
            <div className="agreement-receipt-card">
              <div className="agreement-receipt-head">
                <span className="agreement-receipt-icon"><ReceiptText size={19} aria-hidden="true" /></span>
                <div>
                  <strong className="ds-mono">{e.ref}</strong>
                  <span className="ds-caption">{date(e.day, true)}</span>
                </div>
                <StatusBadge status={e.undo ? "Rejected" : "Paid"} label={e.undo ? "Reversal" : "Recorded"} />
              </div>
              <div className="agreement-receipt-value">
                <span className="ds-caption">Amount</span>
                <strong className="ds-numeric">{money(e.amount)}</strong>
              </div>
              {renderReceiptActions(e)}
            </div>
          )}
          items={(current.entries as Row[]).map((e) => ({ ...e, id: e.id }))}
          columns={[
            {
              label: "Reference",
              value: (e) => e.ref,
              render: (e) => <span className="ds-mono">{e.ref}</span>,
              priority: 1,
            },
            {
              label: "Date",
              value: (e) => e.day,
              render: (e) => date(e.day, true),
              priority: 1,
            },
            {
              label: "Amount",
              value: (e) => Number(e.amount),
              render: (e) => (
                <strong className="ds-numeric">{money(e.amount)}</strong>
              ),
              numeric: true,
              priority: 1,
            },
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
              render: renderReceiptActions,
            },
          ]}
        />
      )}
    </div>
  );
}