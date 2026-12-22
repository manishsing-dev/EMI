import { useState } from "react";
import { sum, type Row } from "./model";
import { money } from "./charts";
export function PortfolioPulse({
  loans,
  ledger,
  customers,
  today,
  go,
}: {
  loans: Row[];
  ledger: Row[];
  customers: number;
  today: string;
  go: (page: number, filter?: string) => void;
}) {
  const [date, setDate] = useState("");
  const day = date || today;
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
  const filters: [string, number, string][] = [
    ["Active", loans.filter((l) => l.balance > 0).length, "Active"],
    ["Overdue", loans.filter((l) => l.late > 0).length, "Overdue"],
    ["Completed", loans.filter((l) => !l.balance).length, "Completed"],
    ["Dispute holds", loans.filter((l) => l.onHold).length, "Review hold"],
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
    <section className="pulse">
      <div className="pulse-stats">
        <button onClick={() => go(1)}>
          Customers<strong>{customers}</strong>
        </button>
        {filters.map(([name, value, f]) => (
          <button key={name} onClick={() => go(3, f)}>
            {name}
            <strong>{value}</strong>
          </button>
        ))}
        <button onClick={() => go(6)}>
          Financed
          <strong>{money(sum(loans, "price") - sum(loans, "deposit"))}</strong>
        </button>
      </div>
      <details>
        <summary>
          Branch performance · {day === today ? "Today" : day} ·{" "}
          {money(sum(daily))} collected
        </summary>
        <div className="pulse-tools">
          <label>
            Collection date (IST)
            <input
              type="date"
              value={day}
              max={today}
              onChange={(e) => setDate(e.target.value)}
            />
          </label>
          <button
            className="outline"
            disabled={!totals.size}
            onClick={download}
          >
            Export CSV
          </button>
        </div>
        {!totals.size ? (
          <p>No agreements for this selection.</p>
        ) : (
          <div className="pulse-table">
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
      </details>
    </section>
  );
}
