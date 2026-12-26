import { Download, TrendingUp, Wallet, AlertTriangle, Landmark } from "lucide-react";
import { csvCell } from "../../../design-system/utilities/format";
import { money } from "../../../shared/components/charts";
import { sum, type Row } from "../../../shared/types/model";

type ReportsPageProps = {
  branch: string;
  list: Row[];
  ledger: Row[];
};

export function ReportsPage({ branch, list, ledger }: ReportsPageProps) {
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

  return (
    <div className="reports-shell">
      <div className="reports-kpi-grid" aria-label="Portfolio highlights">
        <div className="reports-kpi-card">
          <span className="reports-kpi-label">
            <Landmark size={14} aria-hidden="true" />
            Financed principal
          </span>
          <strong className="reports-kpi-value">{money(financedPrincipal)}</strong>
          <small>{list.length} agreement{list.length === 1 ? "" : "s"}</small>
        </div>
        <div className="reports-kpi-card">
          <span className="reports-kpi-label">
            <TrendingUp size={14} aria-hidden="true" />
            Net collections
          </span>
          <strong className="reports-kpi-value">{money(netCollections)}</strong>
          <small>{ledger.length} ledger entr{ledger.length === 1 ? "y" : "ies"}</small>
        </div>
        <div className="reports-kpi-card">
          <span className="reports-kpi-label">
            <Wallet size={14} aria-hidden="true" />
            Outstanding
          </span>
          <strong className="reports-kpi-value">{money(outstanding)}</strong>
          <small>{recoveryPct}% collected</small>
          <progress aria-label="Portfolio collected" value={recoveryPct} max={100} />
        </div>
        <div className="reports-kpi-card" data-tone={overdue > 0 ? "danger" : "neutral"}>
          <span className="reports-kpi-label">
            <AlertTriangle size={14} aria-hidden="true" />
            Overdue
          </span>
          <strong className="reports-kpi-value">{money(overdue)}</strong>
          <small>{overdue > 0 ? "Action required" : "All current"}</small>
        </div>
      </div>

      <section className="panel reports-table-panel">
        <div className="reports-panel-head">
          <div>
            <h2>Portfolio summary</h2>
            <p className="location-empty-note u-m-0">
              Scope: {branch || "All branches"} · Authoritative ledger totals
            </p>
          </div>
          <button type="button" className="outline" onClick={exportLedger}>
            <Download size={15} aria-hidden="true" />
            Export ledger CSV
          </button>
        </div>

        <div className="scroll">
          <table className="reports-table" aria-label="Portfolio summary">
            <thead>
              <tr>
                <th>Metric</th>
                <th>Category</th>
                <th className="u-text-right">Amount</th>
              </tr>
            </thead>
            <tbody>
              {breakdownRows.map(({ label, amount, category }) => (
                <tr key={label}>
                  <th scope="row">{label}<small>{category}</small></th>
                  <td>
                    <span className="reports-category">{category}</span>
                  </td>
                  <td className="reports-amount">{money(+amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
