import { useState } from "react";
import { LogOut } from "lucide-react";
import {
  Button,
  DataGrid,
  PageHeader,
  StatusBadge,
  useDesignSystem,
} from "../../../design-system";
import type { GuarantorDashboardShop } from "../../../shared/types/model";
import { date, money } from "../../../shared/components/charts";
import "../guarantor-portal.css";
import { AppearanceSelect } from "../../auth/components/AccessLayout";

export function GuarantorPortal({
  shops,
  userEmail,
  onSignOut,
}: {
  shops: GuarantorDashboardShop[];
  userEmail: string;
  onSignOut: () => void;
}) {
  const [filter, setFilter] = useState("all");
  const { isDark } = useDesignSystem();
  const loans = shops.flatMap((shop) =>
    shop.loans.map((loan) => ({
      ...loan,
      id: loan.loan,
      shopName: shop.shop_name,
    })),
  );
  const overdue = loans.filter((loan) => loan.status === "Overdue");
  const filters = [
    { key: "all", label: "All", items: loans },
    {
      key: "upcoming",
      label: "Coming up",
      items: loans.filter((loan) => loan.status === "On track"),
    },
    {
      key: "today",
      label: "Due today",
      items: loans.filter((loan) => loan.status === "Due today"),
    },
    { key: "overdue", label: "Overdue", items: overdue },
    {
      key: "completed",
      label: "Completed",
      items: loans.filter((loan) => loan.status === "Completed"),
    },
  ];
  const filtered =
    filters.find((option) => option.key === filter)?.items ?? loans;
  const totalBalance = loans.reduce(
    (sum, loan) => sum + Number(loan.balance),
    0,
  );

  return (
    <main
      className={`app platform-shell guarantor-workspace${isDark ? " dark" : ""}`}
    >
      <PageHeader
        title="Guarantor dashboard"
        meta="Read-only repayment tracker"
        actions={
          <>
            <AppearanceSelect />
            <Button variant="outline" onClick={onSignOut}>
              <LogOut size={15} aria-hidden /> Sign out
            </Button>
          </>
        }
      />
      <p className="guarantor-identity">
        {userEmail} · {shops.map((shop) => shop.shop_name).join(" · ")}
      </p>
      <dl className="ds-card guarantor-summary">
        <div className="platform-metric">
          <dt>Linked devices</dt>
          <dd>{loans.length}</dd>
        </div>
        <div className="platform-metric">
          <dt>Total outstanding</dt>
          <dd className="ds-numeric">{money(totalBalance)}</dd>
        </div>
        <div className="platform-metric" data-tone={overdue.length ? "danger" : undefined}>
          <dt>Overdue</dt>
          <dd>{overdue.length}</dd>
        </div>
      </dl>
      <section aria-labelledby="guarantor-agreements">
        <h2 id="guarantor-agreements">Linked agreements</h2>
        <div
          className="guarantor-filters"
          role="group"
          aria-label="EMI status filters"
        >
          {filters.map((option) => (
            <Button
              key={option.key}
              variant={filter === option.key ? "primary" : "outline"}
              aria-pressed={filter === option.key}
              onClick={() => setFilter(option.key)}
            >
              {option.label} ({option.items.length})
            </Button>
          ))}
        </div>
        <DataGrid
          name="Linked agreements"
          items={filtered}
          emptyTitle="No linked devices match this filter"
          columns={[
            {
              label: "Device User",
              value: (loan) => loan.customer_name,
              render: (loan) => (
                <>
                  <span>{loan.customer_name}</span>
                  <small className="guarantor-record-note">
                    {loan.shopName}
                  </small>
                </>
              ),
            },
            {
              label: "Device",
              value: (loan) => loan.model,
              render: (loan) => (
                <>
                  {loan.model}
                  <small className="guarantor-record-note">
                    ••••{loan.serial_tail} · {loan.branch}
                  </small>
                </>
              ),
            },
            {
              label: "Progress",
              value: (loan) => Number(loan.paid),
              render: (loan) => {
                const progress =
                  loan.total > 0
                    ? Math.min(100, Math.round((loan.paid / loan.total) * 100))
                    : 100;
                return (
                  <div className="guarantor-progress">
                    <span>{money(loan.paid)} of {money(loan.total)} ({progress}%)</span>
                    <progress max={100} value={progress} aria-label="Repayment progress" />
                  </div>
                );
              },
            },
            {
              label: "Balance",
              value: (loan) => Number(loan.balance),
              render: (loan) => money(loan.balance),
              numeric: true,
            },
            {
              label: "Next due",
              value: (loan) => loan.next_due || "",
              render: (loan) =>
                loan.next_due ? date(loan.next_due, true) : "—",
            },
            {
              label: "Last paid",
              value: (loan) => loan.last_payment_date || "",
              render: (loan) =>
                loan.last_payment_date
                  ? date(loan.last_payment_date, true)
                  : "Never",
            },
            {
              label: "Status",
              value: (loan) => (loan.on_hold ? "Hold" : loan.status),
              render: (loan) => {
                const status = loan.on_hold ? "Hold" : loan.status;
                return (
                  <StatusBadge
                    status={status}
                    label={loan.dpd > 0 ? `${status} · ${loan.dpd}d` : status}
                  />
                );
              },
            },
          ]}
        />
      </section>
    </main>
  );
}
