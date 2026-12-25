import { useState, type CSSProperties } from "react";
import { type Row, sum } from "../types/model";
export const money = (n: number) =>
  "₹" +
  (n / 100).toLocaleString("en-IN", { minimumFractionDigits: n % 100 ? 2 : 0 });
export const date = (day: string, year = false) =>
  new Date(day + "T12:00:00").toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: year ? "numeric" : undefined,
  });
export const statuses = ["On track", "Due today", "Overdue", "Completed"];
const chartColors = [
  "var(--color-chart-1)",
  "var(--color-chart-2)",
  "var(--color-chart-3)",
  "var(--color-chart-4)",
];
export function Breakdown({
  loans,
  open,
}: {
  loans: Row[];
  open: (s: string) => void;
}) {
  let offset = 0;
  const counts = statuses.map(
    (s) => loans.filter((l) => l.status === s).length,
  );
  return (
    <section className="panel">
      <h2>Agreement status</h2>
      {loans.length === 0 ? (
        <div className="dashboard-chart-empty" role="status">
          No agreement data for this selection.
        </div>
      ) : (
        <div className="breakdown">
          <div className="ring">
            <svg viewBox="0 0 120 120" role="img" aria-label="Agreement status breakdown">
              {counts.map((n, i) => {
                const width = (n * 100) / loans.length;
                const start = offset;
                offset += width;
                return (
                  <circle
                    key={i}
                    cx="60"
                    cy="60"
                    r="51"
                    fill="none"
                    strokeWidth="14"
                    stroke={chartColors[i]}
                    pathLength="100"
                    strokeDasharray={Math.max(0, width - 0.65) + " 100"}
                    strokeDashoffset={-start}
                    transform="rotate(-90 60 60)"
                  />
                );
              })}
            </svg>
            <div>
              <strong className="ds-numeric">{loans.length}</strong>
              <small>Agreements</small>
            </div>
          </div>
          <div className="legend">
            {statuses.map((s, i) => (
              <button key={s} onClick={() => open(s)}>
                <i style={{ "--chart-color": chartColors[i] } as CSSProperties} />
                {s}
                <b className="ds-numeric">{counts[i]}</b>
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
export function Trend({
  entries,
  today,
  days,
  onDaysChange,
}: {
  entries: Row[];
  today: string;
  days: 7 | 30 | 90;
  onDaysChange: (days: 7 | 30 | 90) => void;
}) {
  const [hover, setHover] = useState<number>();
  const n = days === 30 ? 15 : days === 90 ? 18 : 7;
  const step = days / n;
  const data = Array.from({ length: n }, (_, i) => {
    const key = (offset: number) =>
      new Date(Date.parse(today) - offset * 86400000)
        .toISOString()
        .slice(0, 10);
    const end = key((n - i - 1) * step),
      start = key((n - i) * step - 1);
    return {
      day: end,
      start,
      amount: sum(entries.filter((e) => e.day >= start && e.day <= end)),
    };
  });
  const hasActivity = data.some((point) => point.amount !== 0);
  const max = Math.max(
    40000,
    Math.ceil(Math.max(...data.map((x) => x.amount)) / 40000) * 40000,
  );
  const X = (i: number) => (i * 600) / (n - 1),
    Y = (i: number) => 160 - (160 * data[i].amount) / max;
  const path = data.reduce(
    (s, _, i) =>
      i
        ? s +
          " C" +
          (X(i) - X(1) / 2) +
          " " +
          Y(i - 1) +
          " " +
          (X(i) - X(1) / 2) +
          " " +
          Y(i) +
          " " +
          X(i) +
          " " +
          Y(i)
        : "M0 " + Y(0),
    "",
  );
  return (
    <section className="panel trend">
      <div className="row">
        <h2>Collection trends</h2>
        <select
          aria-label="Chart period"
          value={days}
          onChange={(e) => {
            const next = Number(e.target.value);
            setHover(undefined);
            if (next === 7 || next === 30 || next === 90) onDaysChange(next);
          }}
        >
          {[7, 30, 90].map((d) => (
            <option key={d} value={d}>
              Last {d} days
            </option>
          ))}
        </select>
      </div>
      <div className="plot" onPointerLeave={() => setHover(undefined)}>
        {hasActivity ? (
          <>
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="gridline" style={{ top: i * 25 + "%" }}>
                <span className="ds-numeric">{i === 4 ? "₹0" : "₹" + (max * (4 - i)) / 400000 + "k"}</span>
              </div>
            ))}
            <svg
              aria-label={"Collections " + money(sum(data))}
              viewBox="0 0 600 160"
              preserveAspectRatio="none"
            >
              <path d={path + " L600 160 H0 Z"} fill="var(--accent-soft)" />
              <path
                d={path}
                stroke="var(--color-chart-1)"
                fill="none"
                strokeWidth="3"
                vectorEffect="non-scaling-stroke"
              />
            </svg>
            {data.map((x, i) => (
              <button
                key={i}
                className="point"
                style={{ left: X(i) / 6 + "%", width: 100 / (n - 1) + "%" }}
                aria-label={date(x.day) + " " + money(x.amount)}
                onFocus={() => setHover(i)}
                onBlur={() => setHover(undefined)}
                onPointerEnter={() => setHover(i)}
              >
                {(i % Math.ceil(n / 6) === 0 || (i === n - 1 && n === 15)) && (
                  <span>{date(x.day)}</span>
                )}
              </button>
            ))}
            {hover !== undefined && (
              <div
                className="tip ds-numeric"
                style={{
                  left: Math.min(80, Math.max(20, X(hover) / 6)) + "%",
                  top: Y(hover) - 10,
                }}
              >
                {date(data[hover].start)}
                {step > 1 ? " – " + date(data[hover].day) : ""} ·{" "}
                {money(data[hover].amount)}
              </div>
            )}
          </>
        ) : (
          <div className="dashboard-chart-empty" role="status">
            No collections recorded for this period.
          </div>
        )}
      </div>
    </section>
  );
}
