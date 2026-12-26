import { useState } from "react";
import { Download, TrendingUp, Wallet, AlertTriangle, Landmark, Building2, ChartNoAxesCombined } from "lucide-react";
import "./reports.scss";
import { csvCell } from "../../../design-system/utilities/format";
import { money } from "../../../shared/components/charts";
import { sum, type Row } from "../../../shared/types/model";

type ReportsPageProps = {
  branch: string;
  list: Row[];
  ledger: Row[];
};

export function ReportsPage({ branch, list, ledger }: ReportsPageProps) {
  const [reportFilter, setReportFilter] = useState<"all" | "finance" | "collections">("all");
  const saleValue = sum(list, "price");
  const downPayments = sum(list, "deposit");
  const financedPrincipal = saleValue - downPayments;
  const fees = sum(list, "fee");
  const interest = sum(list, "total") - saleValue + downPayments - fees;
  const netCollections = sum(ledger);
  const outstanding = sum(list, "balance");
  const overdue = sum(list, "late");
  const totalExposure = financedPrincipal + interest + fees;
  const recoveryPct =
    totalExposure > 0 ? Math.min(100, Math.round((netCollections / totalExposure) * 100)) : 0;

  const breakdownRows: Array<{ label: string; amount: number; category: string }> = [
    { label: "Sale value", amount: saleValue, category: "Origination" },
    { label: "Down payments", amount: downPayments, category: "Origination" },
    { label: "Financed principal", amount: financedPrincipal, category: "Principal" },
    { label: "Interest earned/accrued", amount: interest, category: "Yield" },
    { label: "Disclosed fees", amount: fees, category: "Yield" },
    { label: "Net EMI collections", amount: netCollections, category: "Collections" },
    { label: "Outstanding balance", amount: outstanding, category: "Exposure" },
    { label: "Overdue amount", amount: overdue, category: "Risk" },
  ];

  function exportLedger() {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob(
        [
          [
            "Date,Entry ID,Amount (paise)",
            ...ledger.map((e) =>
              [csvCell(e.day), csvCell(e.id), csvCell(e.amount)].join(","),
            ),
          ].join("\n"),
        ],
        { type: "text/csv" },
      ),
    );
    a.download = "cash-ledger.csv";
    a.click();
    URL.revokeObjectURL(a.href);
  }

  const visibleRows = breakdownRows.filter(({ category }) => {
    if (reportFilter === "finance") return ["Origination", "Principal", "Yield"].includes(category);
    if (reportFilter === "collections") return ["Collections", "Exposure", "Risk"].includes(category);
    return true;
  });

  return (
    <div className="report-workspace">
      <div className="report-toolbar">
        <span className="report-scope"><Building2 size={16} aria-hidden="true" /> {branch || "All branches"}</span>
        <button type="button" className="outline report-export" onClick={exportLedger}>
          <Download size={16} aria-hidden="true" />
          Export ledger CSV
        </button>
      </div>

      <section className="report-overview" aria-label="Collection performance">
        <div className="report-overview-head">
          <span className="report-overview-icon"><ChartNoAxesCombined size={20} aria-hidden="true" /></span>
          <div>
            <h2>Collection performance</h2>
            <small>Authoritative ledger totals · {ledger.length} entr{ledger.length === 1 ? "y" : "ies"}</small>
          </div>
        </div>
        <div className="report-overview-metrics">
          <div>
            <small>Net EMI collections</small>
            <strong>{money(netCollections)}</strong>
          </div>
          <div className="report-recovery">
            <small>Recovery rate</small>
            <strong>{recoveryPct}%</strong>
          </div>
        </div>
        <progress aria-label="Portfolio collected" value={Math.max(0, recoveryPct)} max={100} />
        <div className="report-overview-foot">
          <span>Total financed exposure</span>
          <strong>{money(totalExposure)}</strong>
        </div>
      </section>

      <div className="report-metrics-rail" aria-label="Portfolio highlights" tabIndex={0}>
        <div className="report-metric">
          <span><Landmark size={16} aria-hidden="true" /> Financed principal</span>
          <strong>{money(financedPrincipal)}</strong>
          <small>{list.length} agreement{list.length === 1 ? "" : "s"}</small>
        </div>
        <div className="report-metric">
          <span><Wallet size={16} aria-hidden="true" /> Outstanding</span>
          <strong>{money(outstanding)}</strong>
          <small>{recoveryPct}% collected</small>
        </div>
        <div className="report-metric" data-tone={overdue > 0 ? "danger" : "neutral"}>
          <span><AlertTriangle size={16} aria-hidden="true" /> Overdue</span>
          <strong>{money(overdue)}</strong>
          <small>{overdue > 0 ? "Action required" : "All current"}</small>
        </div>
        <div className="report-metric">
          <span><TrendingUp size={16} aria-hidden="true" /> Sale value</span>
          <strong>{money(saleValue)}</strong>
          <small>Gross transaction value</small>
        </div>
      </div>

      <section className="report-breakdown" aria-labelledby="report-breakdown-heading">
        <div className="report-breakdown-head">
          <div>
            <h2 id="report-breakdown-heading">Portfolio summary</h2>
            <p>Financial breakdown</p>
          </div>
          <span className="report-total-count">{visibleRows.length} metrics</span>
        </div>
        <div className="report-filters" role="group" aria-label="Filter financial breakdown">
          <button type="button" aria-pressed={reportFilter === "all"} onClick={() => setReportFilter("all")}>All metrics</button>
          <button type="button" aria-pressed={reportFilter === "finance"} onClick={() => setReportFilter("finance")}>Finance &amp; yield</button>
          <button type="button" aria-pressed={reportFilter === "collections"} onClick={() => setReportFilter("collections")}>Collections &amp; risk</button>
        </div>
        <table className="report-detail-table" aria-label="Portfolio summary">
          <thead>
            <tr>
              <th scope="col">Metric</th>
              <th scope="col">Amount</th>
            </tr>
          </thead>
          <tbody>
            {visibleRows.map(({ label, amount, category }) => (
              <tr key={label}>
                <th scope="row">
                  {label}
                  <small>{category}</small>
                </th>
                <td data-tone={category === "Risk" && amount > 0 ? "danger" : "neutral"}>{money(+amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
