import type { ReactNode } from "react";
import { StatusBadge } from "../../../design-system";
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
    tab?: "overview" | "payments" | "device" | "customer" | "actions" | "activity",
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
        <div className="ds-tabs ds-tabs-segmented sale-view-tabs" role="group" aria-label="Sales view">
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
        <section>
          <div className="pad filter-header">
            <h2>
              {page === 3 ? "Sales" : "EMI schedule"} ({rows.length})
            </h2>
            <div className="filter-pills" role="tablist" aria-label="EMI due status filter">
              {EMI_FILTER_PILLS.map(([key, label]) => {
                const n = list.filter((l) => matchesEmiFilter(l, key, today, weekOut)).length;
                return (
                  <button
                    key={label}
                    type="button"
                    className={filter === key ? "filter-pill active" : "filter-pill"}
                    onClick={() => {
                      select(key);
                      limit(12);
                    }}
                  >
                    {label} <span className="pill-count">{n}</span>
                  </button>
                );
              })}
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
                  <option value="">All enrollment states</option>
                  {(Object.keys(ENROLLMENT_LABELS) as EnrollmentStatus[]).map((st) => (
                    <option key={st} value={st}>
                      {ENROLLMENT_LABELS[st]}
                    </option>
                  ))}
                </select>
              }
              columns={[
                {
                  label: "Sale ID",
                  value: (sale) => sale.id.slice(0, 8),
                  priority: 1,
                  render: (sale) => (
                    <button type="button" className="link ds-mono" onClick={() => open(sale)}>
                      {sale.id.slice(0, 8)}
                    </button>
                  ),
                },
                { label: "Customer", value: (sale) => sale.name, render: person, priority: 1 },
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
                { label: "Device", value: (sale) => sale.model, priority: 2 },
                { label: "Sale amount", value: (sale) => sale.price, render: (sale) => money(sale.price), numeric: true, priority: 2 },
                { label: "Down payment", value: (sale) => sale.deposit, render: (sale) => money(sale.deposit), numeric: true, priority: 3 },
                { label: "Financed", value: (sale) => sale.price - sale.deposit, render: (sale) => money(sale.price - sale.deposit), numeric: true, priority: 3 },
                { label: "Paid", value: (sale) => sale.paid, render: (sale) => money(sale.paid), numeric: true, priority: 2 },
                { label: "Outstanding", value: (sale) => sale.balance, render: (sale) => money(sale.balance), numeric: true, priority: 1 },
                { label: "Next EMI", value: (sale) => sale.next?.day || "", render: (sale) => (sale.next ? date(sale.next.day, true) : "—"), priority: 2 },
                {
                  label: "Payment status",
                  value: (sale) => (sale.onHold ? "Hold" : sale.status),
                  render: (sale) => <StatusBadge status={sale.onHold ? "Hold" : sale.status} />,
                  priority: 1,
                },
                {
                  label: "Enrollment",
                  value: (sale) =>
                    ENROLLMENT_LABELS[(sale.enrollment_status as EnrollmentStatus) || "pending_scan"] ?? "Pending",
                  render: (sale) => (
                    <StatusBadge
                      status={String(sale.enrollment_status || "pending_scan")}
                      label={
                        ENROLLMENT_LABELS[(sale.enrollment_status as EnrollmentStatus) || "pending_scan"] ?? "Pending"
                      }
                    />
                  ),
                  priority: 2,
                },
                {
                  label: "Actions",
                  action: true,
                  value: () => "",
                  render: (sale) => (
                    <div className="sale-row-actions">
                      {sale.balance > 0 && !sale.onHold && (
                        <button type="button" className="link" onClick={() => open(sale, "Record payment")}>
                          Collect
                        </button>
                      )}
                      {!clerk && (
                        <button
                          type="button"
                          className="link"
                          onClick={() => {
                            open(sale, "Agreement details", "device");
                            onShowSaleDevice();
                          }}
                        >
                          Manage device
                        </button>
                      )}
                    </div>
                  ),
                },
              ]}
            />
          ) : (
            accounts(rows.slice(0, count))
          )}
          {page === 4 && count < rows.length && (
            <button className="outline more" onClick={() => limit(count + 20)}>
              Show more
            </button>
          )}
        </section>
      )}
      {page === 4 && (
        <section>
          <div className="pad">
            <h2>
              {currentMonthOnly ? "Cash ledger · This month" : "Cash ledger"}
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
          {history(visibleLedger.slice(0, count))}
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
