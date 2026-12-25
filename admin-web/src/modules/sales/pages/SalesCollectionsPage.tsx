import type { ReactNode } from "react";
import { Calendar, Receipt } from "lucide-react";
import { DataView, EntityCard, StatusBadge } from "../../../design-system";
import { date, money } from "../../../shared/components/charts";
import { Grid } from "../../../shared/components/grid";
import { ENROLLMENT_LABELS, type EnrollmentStatus } from "../../../shared/lib/sale-utils";
import type { Row, Workspace } from "../../../shared/types/model";
import { mask } from "../../../shell/constants";
import { EMI_FILTER_PILLS, matchesEmiFilter } from "../../../app/lib/portfolioFilters";

interface SalesCollectionsPageProps {
  page: number;
  saleView: "sales" | "incidents" | "returns";
  setSaleView: (view: "sales" | "incidents" | "returns") => void;
  workspace: Workspace;
  rows: Row[];
  list: Row[];
  today: string;
  weekOut: string;
  filter: string;
  select: (filter: string) => void;
  count: number;
  limit: (next: number) => void;
  owner: boolean;
  clerk: boolean;
  enrollFilter: string;
  setEnrollFilter: (val: string) => void;
  currentMonthOnly: boolean;
  setCurrentMonthOnly: (val: boolean) => void;
  visibleLedger: Row[];
  person: (loan: Row) => ReactNode;
  accounts: (items: Row[]) => ReactNode;
  history: (items: Row[]) => ReactNode;
  open: (
    loan: Row,
    modal?: string,
    tab?: "overview" | "payments" | "device" | "guarantors" | "customer" | "documents" | "actions" | "activity",
  ) => void;
  onShowSaleDevice: () => void;
}

export function SalesCollectionsPage({
  page,
  saleView,
  setSaleView,
  workspace,
  rows,
  list,
  today,
  weekOut,
  filter,
  select,
  count,
  limit,
  owner,
  clerk,
  enrollFilter,
  setEnrollFilter,
  currentMonthOnly,
  setCurrentMonthOnly,
  visibleLedger,
  person,
  accounts,
  history,
  open,
  onShowSaleDevice,
}: SalesCollectionsPageProps) {
  return (
    <>
      {page === 3 && (workspace.securityIncidentIndex || workspace.returns) && (
        <div className="ds-tabs ds-tabs-underline sale-view-tabs" role="group" aria-label="Sales view">
          <button
            type="button"
            className={saleView === "sales" ? "ds-tab is-active" : "ds-tab"}
            aria-pressed={saleView === "sales"}
            onClick={() => setSaleView("sales")}
          >
            All sales
          </button>
          {workspace.securityIncidentIndex && (
            <button
              type="button"
              className={saleView === "incidents" ? "ds-tab is-active" : "ds-tab"}
              aria-pressed={saleView === "incidents"}
              onClick={() => setSaleView("incidents")}
            >
              Security incidents
            </button>
          )}
          {workspace.returns && (
            <button
              type="button"
              className={saleView === "returns" ? "ds-tab is-active" : "ds-tab"}
              aria-pressed={saleView === "returns"}
              onClick={() => setSaleView("returns")}
            >
              Returns &amp; replacements
            </button>
          )}
        </div>
      )}
      {(page === 4 || (page === 3 && saleView === "sales")) && (
        <section className="u-stack-md">
          {page === 3 && (
            <div className="alloc-summary-strip" role="region" aria-label="Allocation summary">
              <button
                type="button"
                className="alloc-summary-cell"
                onClick={() => {
                  select("");
                  limit(12);
                }}
              >
                <span className="alloc-summary-label">All plans</span>
                <strong className="ds-numeric">{list.length}</strong>
              </button>
              <span className="alloc-summary-divider" aria-hidden="true" />
              <button
                type="button"
                className="alloc-summary-cell"
                data-tone="danger"
                onClick={() => {
                  select("Active");
                  limit(12);
                }}
              >
                <span className="alloc-summary-label">Left to collect</span>
                <strong className="ds-numeric">
                  {money(list.reduce((acc, l) => acc + Number(l.balance || 0), 0))}
                </strong>
              </button>
              <span className="alloc-summary-divider" aria-hidden="true" />
              <button
                type="button"
                className="alloc-summary-cell"
                data-tone="success"
                onClick={() => {
                  select("Completed");
                  limit(12);
                }}
              >
                <span className="alloc-summary-label">Already paid</span>
                <strong className="ds-numeric">
                  {money(list.reduce((acc, l) => acc + Number(l.paid || 0), 0))}
                </strong>
              </button>
            </div>
          )}
          <div className="pad filter-header alloc-filter-bar">
            <h2>
              {page === 3 ? "Filter by status" : "Payments to collect"} ({rows.length})
            </h2>
            <div className="filter-pills" role="tablist" aria-label="EMI due status filter">
              {EMI_FILTER_PILLS.map(([key, label]) => {
                const n = list.filter((l) => matchesEmiFilter(l, key, today, weekOut)).length;
                return (
                  <button
                    key={label}
                    type="button"
                    data-pill-key={key || "all"}
                    className={filter === key ? "filter-pill active" : "filter-pill"}
                    onClick={() => {
                      select(key);
                      limit(12);
                    }}
                  >
                    <span className="pill-dot" aria-hidden="true" />
                    <span>{label}</span>
                    <span className="pill-count">{n}</span>
                  </button>
                );
              })}
              {(filter || enrollFilter) && (
                <button
                  type="button"
                  className="outline filter-reset-btn"
                  onClick={() => {
                    select("");
                    setEnrollFilter("");
                    limit(12);
                  }}
                >
                  Clear filters
                </button>
              )}
            </div>
          </div>
          {page === 3 ? (
            <Grid<Row & { id: string }>
              name="Sales"
              items={rows.map((sale) => ({ ...sale, id: sale.id }))}
              allowExport={owner}
              defaultView="list"
              className="sales-records-grid"
              toolbarExtra={
                <select
                  className="ds-select ds-select-sm"
                  aria-label="Filter sales by enrollment status"
                  value={enrollFilter}
                  onChange={(e) => setEnrollFilter(e.target.value)}
                >
                  <option value="">All phone setups</option>
                  {(Object.keys(ENROLLMENT_LABELS) as EnrollmentStatus[]).map((st) => (
                    <option key={st} value={st}>
                      {ENROLLMENT_LABELS[st]}
                    </option>
                  ))}
                </select>
              }
              columns={[
                { label: "Device User", value: (sale) => sale.name, render: person, priority: 1 },
                { label: "Phone model", value: (sale) => sale.model, priority: 1 },
                {
                  label: "Left to pay",
                  value: (sale) => sale.balance,
                  render: (sale) => (
                    <strong className="sale-balance-amt ds-numeric" data-zero={sale.balance <= 0 ? "true" : undefined}>
                      {money(sale.balance)}
                    </strong>
                  ),
                  numeric: true,
                  priority: 1,
                },
                { label: "Paid", value: (sale) => sale.paid, render: (sale) => money(sale.paid), numeric: true, priority: 1 },
                { label: "Next due", value: (sale) => sale.next?.day || "", render: (sale) => (sale.next ? date(sale.next.day, true) : "—"), priority: 2 },
                {
                  label: "Status",
                  value: (sale) => (sale.onHold ? "Hold" : sale.status),
                  render: (sale) => <StatusBadge status={sale.onHold ? "Hold" : sale.status} />,
                  priority: 1,
                },
                {
                  label: "Phone setup",
                  value: (sale) =>
                    sale.sale_type === "cash"
                      ? "Cash sale"
                      : (ENROLLMENT_LABELS[(sale.enrollment_status as EnrollmentStatus) || "pending_scan"] ?? "Pending"),
                  render: (sale) =>
                    sale.sale_type === "cash" ? (
                      <StatusBadge status="Active" label="Cash sale" />
                    ) : (
                      <StatusBadge
                        status={String(sale.enrollment_status || "pending_scan")}
                        label={
                          ENROLLMENT_LABELS[(sale.enrollment_status as EnrollmentStatus) || "pending_scan"] ?? "Pending"
                        }
                      />
                    ),
                  priority: 2,
                },
                { label: "Total price", value: (sale) => sale.price, render: (sale) => money(sale.price), numeric: true, priority: 3 },
                { label: "Down payment", value: (sale) => sale.deposit, render: (sale) => money(sale.deposit), numeric: true, priority: 3 },
                { label: "Loan amount", value: (sale) => sale.price - sale.deposit, render: (sale) => money(sale.price - sale.deposit), numeric: true, priority: 3 },
                {
                  label: "Mobile",
                  value: (sale) =>
                    String(sale.phone || "").trim().length > 4
                      ? String(sale.phone).trim()
                      : mask(String(sale.phone || "")),
                  render: (sale) => {
                    const raw = String(sale.phone || "").trim();
                    const full = raw.length > 4;
                    return (
                      <span
                        className="ds-mono"
                        title={
                          full
                            ? undefined
                            : "Last 4 digits only — full mobile number is restricted by database privacy rules"
                        }
                      >
                        {full ? raw : mask(raw)}
                      </span>
                    );
                  },
                  priority: 3,
                },
                {
                  label: "Ref ID",
                  value: (sale) => sale.id.slice(0, 8),
                  priority: 3,
                  render: (sale) => (
                    <button type="button" className="link ds-mono" onClick={() => open(sale)}>
                      #{sale.id.slice(0, 8)}
                    </button>
                  ),
                },
                {
                  label: "Actions",
                  action: true,
                  value: () => "",
                  render: (sale) => (
                    <div className="sale-row-actions">
                      {sale.balance > 0 && !sale.onHold && (
                        <button
                          type="button"
                          className="primary sale-act-collect"
                          onClick={() => open(sale, "Record payment")}
                        >
                          Collect
                        </button>
                      )}
                      {!clerk && (
                        <button
                          type="button"
                          className="outline sale-act-device"
                          onClick={() => {
                            open(sale, "Agreement details", "device");
                            onShowSaleDevice();
                          }}
                        >
                          Manage
                        </button>
                      )}
                    </div>
                  ),
                },
              ]}
            />
          ) : (
            <DataView
              items={rows.slice(0, count)}
              storageKey="collections-emi-schedule"
              defaultView="list"
              keyExtractor={(loan) => loan.id}
              emptyTitle="No matching accounts"
              toolbar={
                <span className="dm-row-subtitle">
                  {rows.length} {rows.length === 1 ? "account" : "accounts"}
                </span>
              }
              renderCard={(loan) => (
                <EntityCard
                  title={loan.name}
                  subtitle={`${loan.model} · ${mask(String(loan.phone || ""))}`}
                  status={loan.onHold ? "Hold" : loan.status}
                  stats={[
                    {
                      icon: <Calendar size={14} />,
                      label: "Next due",
                      value:
                        filter === "Due today"
                          ? date(today, true)
                          : loan.next
                            ? date(loan.next.day, true)
                            : "—",
                    },
                    {
                      icon: <Receipt size={14} />,
                      label: "Due amount",
                      value: money(filter === "Due today" ? loan.due : loan.next?.remaining || 0),
                    },
                  ]}
                  primaryAction={
                    <button
                      type="button"
                      className="primary"
                      onClick={() =>
                        open(
                          loan,
                          loan.balance && !loan.onHold
                            ? "Record payment"
                            : "Agreement details",
                        )
                      }
                    >
                      {loan.balance && !loan.onHold ? "Collect" : "View"}
                    </button>
                  }
                  secondaryAction={
                    <button
                      type="button"
                      className="outline"
                      onClick={() => open(loan, "Agreement details")}
                    >
                      Details
                    </button>
                  }
                />
              )}
              renderTable={(items) => accounts(items)}
            />
          )}
          {page === 4 && count < rows.length && (
            <button className="outline more" onClick={() => limit(count + 20)}>
              Show more
            </button>
          )}
        </section>
      )}
      {page === 4 && (
        <section className="u-stack-sm">
          <div className="pad filter-header">
            <h2>
              {currentMonthOnly ? "Money received · This month" : "Money received"}
            </h2>
            {currentMonthOnly && (
              <button
                className="outline"
                onClick={() => {
                  setCurrentMonthOnly(false);
                  limit(12);
                }}
              >
                Show all dates
              </button>
            )}
          </div>
          <DataView
            items={visibleLedger.slice(0, count)}
            storageKey="collections-cash-ledger"
            defaultView="list"
            keyExtractor={(entry) => entry.id}
            emptyTitle="No payments recorded yet"
            toolbar={
              <span className="dm-row-subtitle">
                {visibleLedger.length} {visibleLedger.length === 1 ? "payment" : "payments"}
              </span>
            }
            renderCard={(entry) => (
              <EntityCard
                title={entry.ref}
                subtitle={date(entry.day, true)}
                avatar={<Receipt size={18} aria-hidden="true" />}
                status="Completed"
                statusLabel="Recorded"
                stats={[
                  { icon: <Receipt size={14} />, label: "Amount received", value: money(entry.amount) },
                  { icon: <Calendar size={14} />, label: "Date", value: date(entry.day, true) },
                ]}
              />
            )}
            renderTable={(entries) => history(entries)}
          />
          {visibleLedger.length > count && (
            <button className="outline more" onClick={() => limit(count + 20)}>
              Show more
            </button>
          )}
        </section>
      )}
    </>
  );
}
