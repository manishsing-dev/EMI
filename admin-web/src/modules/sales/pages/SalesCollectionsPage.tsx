import { useMemo, useState, type KeyboardEvent, type ReactNode } from "react";
import {
  AlertCircle,
  Calendar,
  CalendarClock,
  ChevronRight,
  CreditCard,
  Plus,
  Receipt,
  ReceiptText,
  SlidersHorizontal,
  Users,
  Wallet,
} from "lucide-react";
import {
  Badge,
  BottomSheet,
  Button,
  DataView,
  EmptyState,
  EntityCard,
  SearchInput,
  Select,
  StatusBadge,
} from "../../../design-system";
import { date, money } from "../../../shared/components/charts";
import { Grid } from "../../../shared/components/grid";
import { ENROLLMENT_LABELS, type EnrollmentStatus } from "../../../shared/lib/sale-utils";
import { sum, type Row, type Workspace } from "../../../shared/types/model";
import { initials, mask } from "../../../shell/constants";
import { UserAvatar } from "../../workers/pages/WorkersPage";
import { EMI_FILTER_PILLS, matchesEmiFilter } from "../../../app/lib/portfolioFilters";

type PaymentSortKey = "next_due" | "due_desc" | "balance_asc" | "name_asc";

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
  ledger?: Row[];
  emiCount?: number;
  branch?: string;
  search?: string;
  onSearchChange?: (val: string) => void;
  onClearBranch?: () => void;
  onRecordPayment?: () => void;
  onCreateSale?: () => void;
  onViewSales?: () => void;
  onOpenDataImport?: () => void;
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

const formatCollected = (paise: number) =>
  "₹" +
  (paise / 100).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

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
  ledger = visibleLedger,
  emiCount,
  branch = "",
  search = "",
  onSearchChange,
  onClearBranch,
  onRecordPayment,
  onCreateSale,
  onViewSales,
  onOpenDataImport,
  person,
  accounts,
  history,
  open,
  onShowSaleDevice,
}: SalesCollectionsPageProps) {
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [sortBy, setSortBy] = useState<PaymentSortKey>("next_due");
  const [paymentSearch, setPaymentSearch] = useState("");

  const kpi = useMemo(() => {
    const dueTodayRows = list.filter((l) => Number(l.due || 0) > 0);
    const overdueRows = list.filter((l) => Number(l.late || 0) > 0);
    const activeRows = list.filter((l) => Number(l.balance || 0) > 0 && !l.return_closed_at);
    const todayEntries = ledger.filter((e) => !e.undo && String(e.day || "").slice(0, 10) === today);
    const totalPlans = emiCount ?? list.filter((l) => l.sale_type !== "cash").length;

    return {
      dueTodayAmount: sum(dueTodayRows, "due"),
      dueTodayCount: dueTodayRows.length,
      overdueAmount: sum(overdueRows, "late"),
      overdueCount: overdueRows.length,
      collectedTodayAmount: sum(todayEntries),
      collectedTodayCount: todayEntries.length,
      activeAccountsCount: activeRows.length,
      totalPlans,
    };
  }, [list, ledger, today, emiCount]);

  const sortedRows = useMemo(() => {
    if (page !== 4 || sortBy === "next_due") return rows;
    const copy = [...rows];
    if (sortBy === "due_desc") {
      copy.sort(
        (a, b) =>
          Number(b.due || b.next?.remaining || 0) - Number(a.due || a.next?.remaining || 0),
      );
    } else if (sortBy === "balance_asc") {
      copy.sort((a, b) => Number(a.balance || 0) - Number(b.balance || 0));
    } else if (sortBy === "name_asc") {
      copy.sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));
    }
    return copy;
  }, [page, rows, sortBy]);

  const filteredLedger = useMemo(() => {
    const q = paymentSearch.trim().toLowerCase();
    if (!q) return visibleLedger;
    return visibleLedger.filter((entry) =>
      `${entry.ref || ""} ${entry.day || ""} ${entry.method || ""}`.toLowerCase().includes(q),
    );
  }, [visibleLedger, paymentSearch]);

  const handlePillKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let nextIndex: number | undefined;
    if (event.key === "ArrowRight") nextIndex = (index + 1) % EMI_FILTER_PILLS.length;
    if (event.key === "ArrowLeft") {
      nextIndex = (index - 1 + EMI_FILTER_PILLS.length) % EMI_FILTER_PILLS.length;
    }
    if (event.key === "Home") nextIndex = 0;
    if (event.key === "End") nextIndex = EMI_FILTER_PILLS.length - 1;
    if (nextIndex === undefined) return;
    event.preventDefault();
    const [nextKey] = EMI_FILTER_PILLS[nextIndex];
    select(nextKey);
    limit(12);
    const tabs = event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('.filter-pill');
    const nextTab = tabs?.[nextIndex];
    if (nextTab) {
      nextTab.focus();
      nextTab.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  };

  const hasAccountFilters = Boolean(filter || enrollFilter || search.trim() || branch);
  const clearAccountFilters = () => {
    setFiltersOpen(false);
    select("");
    setEnrollFilter("");
    onSearchChange?.("");
    limit(12);
  };

  const filterPills = (
    <div className={page === 4 && !filtersOpen ? "filter-pills payments-filter-pills" : "filter-pills"} role="group" aria-label="EMI due status filter">
      {EMI_FILTER_PILLS.map(([key, label], index) => {
        const n = list.filter((l) => matchesEmiFilter(l, key, today, weekOut)).length;
        const active = filter === key;
        return (
          <button
            key={label}
            type="button"
            aria-pressed={active}
            data-pill-key={key || "all"}
            className={active ? "filter-pill active" : "filter-pill"}
            onClick={() => {
              setFiltersOpen(false);
              select(key);
              limit(12);
            }}
            onKeyDown={(event) => handlePillKeyDown(event, index)}
          >
            <span className="pill-dot" aria-hidden="true" />
            <span>{label}</span>
            <span className="pill-count ds-numeric">{n}</span>
          </button>
        );
      })}
      {page === 4 && (filter || enrollFilter) && (
        <button
          type="button"
          className="outline filter-reset-btn"
          onClick={clearAccountFilters}
        >
          Clear filters
        </button>
      )}
    </div>
  );

  const accountsEmptyState = hasAccountFilters ? (
    <EmptyState
      icon={<Wallet size={22} />}
      title="No matching accounts"
      description={
        search.trim()
          ? `No accounts match "${search.trim()}"${filter ? ` in ${filter}` : ""}${branch ? ` for ${branch}` : ""}.`
          : branch
            ? `No accounts found in branch "${branch}" for this status filter.`
            : "Try switching to a different status chip or clearing your active filters."
      }
      action={
        <div className="payments-empty-actions">
          <Button variant="primary" size="sm" onClick={clearAccountFilters}>
            Clear filters
          </Button>
          {branch && onClearBranch && (
            <Button variant="outline" size="sm" onClick={onClearBranch}>
              Show all branches
            </Button>
          )}
        </div>
      }
    />
  ) : (
    <EmptyState
      icon={<Wallet size={22} />}
      title="No accounts to collect payments from"
      description="There are currently no scheduled EMI or pending payments due in this view. Create a sale with an EMI schedule to get started."
      action={
        <div className="payments-empty-actions">
          {owner && onCreateSale && (
            <Button
              variant="primary"
              size="sm"
              leftIcon={<Plus size={15} />}
              onClick={onCreateSale}
            >
              Create EMI Plan
            </Button>
          )}
          {onViewSales && (
            <Button variant="outline" size="sm" onClick={onViewSales}>
              View Sales
            </Button>
          )}
        </div>
      }
    />
  );

  const hasLedgerFilters = Boolean(paymentSearch.trim() || currentMonthOnly);
  const ledgerEmptyState = hasLedgerFilters ? (
    <EmptyState
      icon={<ReceiptText size={22} />}
      title="No matching payments"
      description={
        paymentSearch.trim()
          ? `No recorded payments match "${paymentSearch.trim()}".`
          : "No payments were recorded for the current month."
      }
      action={
        <div className="payments-empty-actions">
          {paymentSearch.trim() && (
            <Button variant="primary" size="sm" onClick={() => setPaymentSearch("")}>
              Clear search
            </Button>
          )}
          {currentMonthOnly && (
            <Button
              variant={paymentSearch.trim() ? "outline" : "primary"}
              size="sm"
              onClick={() => {
                setCurrentMonthOnly(false);
                limit(12);
              }}
            >
              Show all dates
            </Button>
          )}
          {onRecordPayment && (
            <Button
              variant="outline"
              size="sm"
              leftIcon={<Plus size={15} />}
              onClick={onRecordPayment}
            >
              Record payment
            </Button>
          )}
        </div>
      }
    />
  ) : (
    <EmptyState
      icon={<ReceiptText size={22} />}
      title="No payments recorded yet"
      description="Payments received today or historically will appear here. Record cash, bank, or mobile collections."
      action={
        <div className="payments-empty-actions">
          {onRecordPayment && (
            <Button
              variant="primary"
              size="sm"
              leftIcon={<Plus size={15} />}
              onClick={onRecordPayment}
            >
              Record payment
            </Button>
          )}
          {owner && onOpenDataImport && (
            <Button variant="outline" size="sm" onClick={onOpenDataImport}>
              Import ledger
            </Button>
          )}
        </div>
      }
    />
  );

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

      {page === 4 && (
        <div className="workers-kpi-strip payments-kpi-strip" role="region" aria-label="Payments summary">
          <button
            type="button"
            className="workers-kpi-card payments-kpi-card"
            onClick={() => {
              select(filter === "Due today" ? "" : "Due today");
              limit(12);
            }}
            aria-pressed={filter === "Due today"}
          >
            <div className="payments-kpi-head">
              <span className="payments-kpi-label">
                <CalendarClock size={15} className="payments-kpi-icon" data-tone="warning" aria-hidden="true" />
                <span>Due today</span>
              </span>
              <Badge tone="warning" className="payments-kpi-badge">
                {kpi.dueTodayCount === 0 ? "No pending due" : `${kpi.dueTodayCount} pending`}
              </Badge>
            </div>
            <strong className="ds-numeric payments-kpi-value">{money(kpi.dueTodayAmount)}</strong>
            <span className="payments-kpi-sub ds-numeric">
              {kpi.dueTodayCount} {kpi.dueTodayCount === 1 ? "account" : "accounts"}
            </span>
          </button>

          <button
            type="button"
            className="workers-kpi-card payments-kpi-card"
            onClick={() => {
              select(filter === "Overdue" ? "" : "Overdue");
              limit(12);
            }}
            aria-pressed={filter === "Overdue"}
          >
            <div className="payments-kpi-head">
              <span className="payments-kpi-label">
                <AlertCircle
                  size={15}
                  className="payments-kpi-icon"
                  data-tone="danger"
                  aria-hidden="true"
                />
                <span>Overdue payments</span>
              </span>
              <Badge tone={kpi.overdueCount > 0 ? "danger" : "success"} className="payments-kpi-badge">
                {kpi.overdueCount} overdue
              </Badge>
            </div>
            <strong className="ds-numeric payments-kpi-value">{money(kpi.overdueAmount)}</strong>
            <span className="payments-kpi-sub ds-numeric">
              {kpi.overdueCount} {kpi.overdueCount === 1 ? "account" : "accounts"}
            </span>
          </button>

          <div className="workers-kpi-card payments-kpi-card">
            <div className="payments-kpi-head">
              <span className="payments-kpi-label">
                <CreditCard size={15} className="payments-kpi-icon" data-tone="success" aria-hidden="true" />
                <span>Collected today</span>
              </span>
              <Badge tone={kpi.collectedTodayCount > 0 ? "success" : "neutral"} className="payments-kpi-badge">
                {kpi.collectedTodayCount === 0
                  ? "No transactions yet"
                  : `${kpi.collectedTodayCount} today`}
              </Badge>
            </div>
            <strong className="ds-numeric payments-kpi-value">
              {formatCollected(kpi.collectedTodayAmount)}
            </strong>
            <span className="payments-kpi-sub ds-numeric">
              {kpi.collectedTodayCount} {kpi.collectedTodayCount === 1 ? "payment" : "payments"}
            </span>
          </div>

          <button
            type="button"
            className="workers-kpi-card payments-kpi-card"
            onClick={() => {
              select("");
              limit(12);
            }}
          >
            <div className="payments-kpi-head">
              <span className="payments-kpi-label">
                <Users size={15} className="payments-kpi-icon" data-tone="info" aria-hidden="true" />
                <span>Active accounts</span>
              </span>
            </div>
            <strong className="ds-numeric payments-kpi-value">
              {kpi.activeAccountsCount} {kpi.activeAccountsCount === 1 ? "account" : "accounts"}
            </strong>
            <span className="payments-kpi-sub ds-numeric">
              {kpi.totalPlans} total EMI {kpi.totalPlans === 1 ? "plan" : "plans"}
            </span>
          </button>
        </div>
      )}

      {page === 3 && saleView === "sales" && (
        <section className="u-stack-md sales-directory">
          <div className="alloc-summary-strip sales-summary-rail" tabIndex={0} role="region" aria-label="Allocation summary">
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
          <Grid<Row & { id: string }>
            name="Sales"
            items={rows.map((sale) => ({ ...sale, id: sale.id }))}
            allowExport={owner}
            defaultView="list"
            className="sales-records-grid"
            renderCard={(sale) => (
              <button type="button" className="sale-contact-open" onClick={() => open(sale)}
                aria-label={`View sale for ${sale.name} · ${sale.model}`}>
                <span className="contact-gradient-band">
                  <StatusBadge status={sale.onHold ? "Hold" : sale.status} />
                  <span className="contact-gradient-balance">
                    <small>Outstanding</small>
                    <strong className="ds-numeric">{money(sale.balance)}</strong>
                  </span>
                </span>
                <span className="contact-gradient-panel">
                  <span className="sale-contact-avatar contact-gradient-avatar" aria-hidden="true">
                    {sale.customer ? <UserAvatar customer={sale.customer} name={sale.name}
                      load={owner ? workspace.documents?.profilePhoto : undefined} /> : initials(sale.name)}
                  </span>
                  <span className="sale-contact-content">
                    <strong className="sale-contact-name">{sale.name}</strong>
                    <span className="sale-contact-meta">{sale.model} · {mask(String(sale.phone || ""))}</span>
                    {sale.sale_type === "cash" && <span className="sale-contact-status">Cash sale</span>}
                    <span className="sale-contact-finance contact-gradient-next">
                      <small>Next EMI</small><strong>{sale.next ? money(sale.next.remaining || 0) : "—"}</strong>
                      {sale.next && <small>· {date(sale.next.day, true)}</small>}
                    </span>
                  </span>
                  <ChevronRight size={16} aria-hidden="true" className="sale-contact-chevron" />
                </span>
              </button>
            )}
            filterChoices={filterPills}
            totalBeforeFilters={list.length}
            onClearFilters={filter || enrollFilter || search.trim() ? clearAccountFilters : undefined}
            emptyDescription={owner
              ? "Choose New sale to create your first agreement."
              : "Sales will appear here once an agreement is saved."}
            toolbarExtra={
              <label className="ds-datagrid-extra">
                <span>Phone setup</span>
                <Select
                  className="ds-select-sm"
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
                </Select>
              </label>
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
        </section>
      )}

      {page === 4 && (
        <>
          <section className="panel payments-card">
            <div className="payments-card-head payments-card-head-row alloc-filter-bar">
              <h2>Payments to collect ({sortedRows.length})</h2>
              <button type="button" className="outline status-filter-trigger"
                aria-label={`Filter by payment status: ${filter || "All"}`}
                aria-haspopup="dialog" aria-expanded={filtersOpen} onClick={() => setFiltersOpen(true)}>
                <SlidersHorizontal size={16} aria-hidden="true" />
                {EMI_FILTER_PILLS.find(([key]) => key === filter)?.[1] ?? filter}
              </button>
              {!filtersOpen && filterPills}
              <BottomSheet title="Payment status" open={filtersOpen} onClose={() => setFiltersOpen(false)}>
                {filterPills}
              </BottomSheet>
            </div>
            <DataView
              items={sortedRows.slice(0, count)}
              storageKey="collections-emi-schedule"
              defaultView="list"
              keyExtractor={(loan) => loan.id}
              emptyState={accountsEmptyState}
              className="payments-dataview"
              toolbar={
                <div className="payments-toolbar-group">
                  <span className="dm-row-subtitle ds-numeric payments-toolbar-count">
                    {sortedRows.length} {sortedRows.length === 1 ? "account" : "accounts"}
                  </span>
                  {onSearchChange && (
                    <SearchInput
                      className="payments-toolbar-search"
                      label="Search accounts"
                      placeholder="Search accounts…"
                      value={search}
                      onChange={onSearchChange}
                    />
                  )}
                  <Select
                    className="ds-select-sm payments-toolbar-sort"
                    aria-label="Sort accounts"
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as PaymentSortKey)}
                    options={[
                      { value: "next_due", label: "Sort: Next due" },
                      { value: "due_desc", label: "Sort: Highest due" },
                      { value: "balance_asc", label: "Sort: Lowest balance" },
                      { value: "name_asc", label: "Sort: Customer A–Z" },
                    ]}
                  />
                </div>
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
                      tone: loan.late > 0 ? "danger" : "default",
                      value: money(filter === "Due today" ? loan.due : loan.next?.remaining || 0),
                    },
                    { label: "Paid", value: money(loan.paid || 0), tone: "success" },
                    { label: "Outstanding", value: money(loan.balance) },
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
            {count < sortedRows.length && (
              <button
                type="button"
                className="outline more payments-more-btn"
                onClick={() => limit(count + 20)}
              >
                Show more
              </button>
            )}
          </section>

          <section className="panel payments-card">
            <div className="payments-card-head payments-card-head-row">
              <h2>
                {currentMonthOnly ? "Money received · This month" : "Money received"}
              </h2>
              {currentMonthOnly && (
                <button
                  type="button"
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
              items={filteredLedger.slice(0, count)}
              storageKey="collections-cash-ledger"
              defaultView="list"
              keyExtractor={(entry) => entry.id}
              emptyState={ledgerEmptyState}
              className="payments-dataview"
              toolbar={
                <div className="payments-toolbar-group">
                  <span className="dm-row-subtitle ds-numeric payments-toolbar-count">
                    {filteredLedger.length} {filteredLedger.length === 1 ? "payment" : "payments"}
                  </span>
                  <SearchInput
                    className="payments-toolbar-search"
                    label="Search payments"
                    placeholder="Search payments…"
                    value={paymentSearch}
                    onChange={setPaymentSearch}
                  />
                </div>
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
            {filteredLedger.length > count && (
              <button
                type="button"
                className="outline more payments-more-btn"
                onClick={() => limit(count + 20)}
              >
                Show more
              </button>
            )}
          </section>
        </>
      )}
    </>
  );
}
