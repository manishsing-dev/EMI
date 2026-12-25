import {
  BadgeCheck,
  CircleDollarSign,
  ShieldAlert,
  Users,
  WalletCards,
  Workflow,
  type LucideIcon,
} from "lucide-react";
import { sum, type Row } from "../../../shared/types/model";
import { Breakdown, money, Trend } from "../../../shared/components/charts";
export function PortfolioPulse({
  loans,
  ledger,
  customers,
  today,
  go,
  branch,
  branches,
  onBranchChange,
  dateValue,
  onDateChange,
  periodDays,
  onPeriodChange,
  showSummary = true,
  showInsights = false,
}: {
  loans: Row[];
  ledger: Row[];
  customers: number;
  today: string;
  go: (page: number, filter?: string) => void;
  branch: string;
  branches: string[];
  onBranchChange: (branch: string) => void;
  dateValue: string;
  onDateChange: (date: string) => void;
  periodDays: 7 | 30 | 90;
  onPeriodChange: (days: 7 | 30 | 90) => void;
  showSummary?: boolean;
  showInsights?: boolean;
}) {
  const day = dateValue || today;
  const totals = new Map<
    string,
    { active: number; outstanding: number; collected: number }
  >();
  const branchByLoan = new Map<string, string>();
  for (const l of loans) {
    const line = totals.get(l.branch) ?? {
      active: 0,
      outstanding: 0,
      collected: 0,
    };
    line.active += Number(l.balance > 0);
    line.outstanding += l.balance;
    totals.set(l.branch, line);
    branchByLoan.set(l.id, l.branch);
  }
  const daily = ledger.filter((p) => p.day === day);
  for (const p of daily) {
    const line = totals.get(branchByLoan.get(p.loan)!);
    if (line) line.collected += Number(p.amount);
  }
  const filters: [string, number, string, LucideIcon, string][] = [
    [
      "Active plans",
      loans.filter((l) => l.balance > 0).length,
      "Active",
      WalletCards,
      "blue",
    ],
    ["Overdue", loans.filter((l) => l.late > 0).length, "Overdue", ShieldAlert, "red"],
    [
      "Paid off",
      loans.filter((l) => !l.balance).length,
      "Completed",
      BadgeCheck,
      "green",
    ],
    [
      "On hold",
      loans.filter((l) => l.onHold).length,
      "Review hold",
      Workflow,
      "orange",
    ],
  ];
  const summaries: [string, number | string, LucideIcon, () => void, string][] = [
    ["Device Users", customers, Users, () => go(1), "neutral"],
    ...filters.map(
      ([name, value, filter, Icon, tone]): [
        string,
        number | string,
        LucideIcon,
        () => void,
        string,
      ] => [name, value, Icon, () => go(3, filter), tone],
    ),
    [
      "Total financed",
      money(sum(loans, "price") - sum(loans, "deposit")),
      CircleDollarSign,
      () => go(6),
      "blue",
    ] as const,
  ];
  function download() {
    const rows = [
      [
        "Branch",
        "Active now",
        "Outstanding paise",
        "Net collections paise " + day,
      ],
      ...Array.from(totals, ([name, v]) => [
        name,
        v.active,
        v.outstanding,
        v.collected,
      ]),
    ];
    const value = rows
      .map((row) =>
        row
          .map(
            (col) =>
              '"' +
              String(col)
                .replace(/^([\s]*[=+@-])/, "'$1")
                .replaceAll('"', '""') +
              '"',
          )
          .join(","),
      )
      .join("\r\n");
    const url = URL.createObjectURL(
      new Blob([value], { type: "text/csv;charset=utf-8" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "branches-" + day + ".csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <section className="pulse dashboard-portfolio">
      <div className="dashboard-section-heading">
        <div>
          <span className="dashboard-eyebrow">
            {showInsights ? "COLLECTIONS & PERFORMANCE" : "AT A GLANCE"}
          </span>
          <h2>{showInsights ? "Collections & reports" : "Your shop summary"}</h2>
          <p>
            {showInsights
              ? "See how much each branch collected and how plans are doing."
              : "Tap any box below to open that list."}
          </p>
        </div>
      </div>
      {showSummary && (
        <div className="pulse-stats dashboard-snapshot">
          {summaries.map(([name, value, Icon, onClick, tone]) => (
            <button key={name} type="button" data-tone={tone} onClick={onClick}>
              <span className="dashboard-snapshot-label">
                <Icon aria-hidden="true" />
                {name}
              </span>
              <strong className="ds-numeric">{value}</strong>
            </button>
          ))}
        </div>
      )}
      {showInsights && (
        <>
          <div
            className="dashboard-insights-filters"
            role="group"
            aria-label="Insights filters"
          >
            <label>
              Branch
              <select
                value={branch}
                onChange={(event) => onBranchChange(event.target.value)}
              >
                <option value="">All branches</option>
                {branches.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Collection date (IST)
              <input
                type="date"
                value={day}
                max={today}
                onChange={(event) => onDateChange(event.target.value)}
              />
            </label>
            <button
              type="button"
              className="outline"
              disabled={!totals.size}
              onClick={download}
            >
              Export CSV
            </button>
          </div>
          <section className="dashboard-branch-performance dashboard-insight-chart-panel">
            <div className="dashboard-branch-heading">
              <span>
                <span className="dashboard-eyebrow">PORTFOLIO TREND</span>
                <strong>Collections and agreement health</strong>
                <small>Compare collection totals with agreement status.</small>
              </span>
            </div>
            <div className="dashboard-charts">
              <Trend
                entries={ledger}
                today={today}
                days={periodDays}
                onDaysChange={onPeriodChange}
              />
              <Breakdown loans={loans} open={(status) => go(3, status)} />
            </div>
          </section>
          <section className="dashboard-branch-performance">
            <div className="dashboard-branch-heading">
              <span>
                <span className="dashboard-eyebrow">BRANCH BREAKDOWN</span>
                <strong>Collections by branch</strong>
                <small>{day === today ? "Today" : day}</small>
              </span>
              <span className="dashboard-collected-total">
                <small>Collected</small>
                <strong>{money(sum(daily))}</strong>
              </span>
            </div>
            {!totals.size ? (
              <p className="dashboard-empty">No agreements for this selection.</p>
            ) : (
              <div className="pulse-table table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Branch</th>
                      <th>Active now</th>
                      <th>Outstanding now</th>
                      <th>Net collections</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Array.from(totals, ([name, v]) => (
                      <tr key={name}>
                        <td>{name}</td>
                        <td>{v.active}</td>
                        <td>{money(v.outstanding)}</td>
                        <td>{money(v.collected)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </section>
  );
}
