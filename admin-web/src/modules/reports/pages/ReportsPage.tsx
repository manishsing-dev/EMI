import { Download } from "lucide-react";
import { csvCell } from "../../../design-system/utilities/format";
import { money } from "../../../shared/components/charts";
import { sum, type Row } from "../../../shared/types/model";

type LedgerEntry = { day: string; id: string; amount: number };

type ReportsPageProps = {
  branch: string;
  list: Row[];
  ledger: LedgerEntry[];
};

export function ReportsPage({ branch, list, ledger }: ReportsPageProps) {
  const rows: Array<[string, number]> = [
    ["Sale value", sum(list, "price")],
    ["Down payments", sum(list, "deposit")],
    ["Financed principal", sum(list, "price") - sum(list, "deposit")],
    ["Interest", sum(list, "total") - sum(list, "price") + sum(list, "deposit") - sum(list, "fee")],
    ["Fees", sum(list, "fee")],
    ["Net EMI collections", sum(ledger)],
    ["Outstanding", sum(list, "balance")],
    ["Overdue", sum(list, "late")],
  ];

  return (
    <section className="panel">
      <h2>Portfolio summary · {branch || "All branches"}</h2>
      {rows.map(([k, v]) => (
        <p key={k} className="row">
          {k}
          <b>{money(+v)}</b>
        </p>
      ))}
      <button
        className="outline"
        onClick={() => {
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
        }}
      >
        <Download />
        Export ledger
      </button>
    </section>
  );
}
