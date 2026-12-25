import { useState } from "react";
import { ShieldCheck, LogOut } from "lucide-react";
import type { GuarantorDashboardShop } from "../../../shared/types/model";
import { date, money } from "../../../shared/components/charts";

export function GuarantorPortal({
  shops,
  userEmail,
  onSignOut,
}: {
  shops: GuarantorDashboardShop[];
  userEmail: string;
  onSignOut: () => void;
}) {
  const [filter, setFilter] = useState<"all" | "upcoming" | "today" | "overdue" | "completed">("all");
  const allLoans = shops.flatMap((s) =>
    s.loans.map((l) => ({ ...l, shopName: s.shop_name, guarantorName: s.guarantor_name })),
  );
  const filtered = allLoans.filter((l) => {
    if (filter === "upcoming") return l.status === "On track";
    if (filter === "today") return l.status === "Due today";
    if (filter === "overdue") return l.status === "Overdue";
    if (filter === "completed") return l.status === "Completed";
    return true;
  });
  const totalBalance = allLoans.reduce((sum, l) => sum + Number(l.balance), 0);
  const counts = {
    all: allLoans.length,
    upcoming: allLoans.filter((l) => l.status === "On track").length,
    today: allLoans.filter((l) => l.status === "Due today").length,
    overdue: allLoans.filter((l) => l.status === "Overdue").length,
    completed: allLoans.filter((l) => l.status === "Completed").length,
  };

  return (
    <main className="app">
      <div className="guarantor-shell">
        <header className="guarantor-header">
          <div className="brand">
            <ShieldCheck />
            EMI<span>Guard</span>
          </div>
          <div className="financing-hero-actions">
            <small>{userEmail} · Guarantor (Read-only)</small>
            <button type="button" className="outline" onClick={onSignOut}>
              <LogOut size={15} />
              Sign out
            </button>
          </div>
        </header>

        <section className="financing-hero">
          <div>
            <h2>Guarantor Dashboard</h2>
            <p>
              Read-only repayment tracker for every financed phone linked to your name. No phone numbers or device controls are exposed.
            </p>
          </div>
          <span className="financing-status">{shops.map((s) => s.shop_name).join(" · ")}</span>
        </section>

        <div className="financing-kpis">
          <div><span>Linked devices</span><strong>{counts.all}</strong></div>
          <div><span>Total outstanding</span><strong>{money(totalBalance)}</strong></div>
          <div><span>Paying / Coming up</span><strong>{counts.upcoming}</strong></div>
          <div><span>Due today</span><strong>{counts.today}</strong></div>
          <div>
            <span>Date passed</span>
            <strong className={counts.overdue ? "financing-breach" : ""}>{counts.overdue}</strong>
          </div>
          <div><span>Completed</span><strong>{counts.completed}</strong></div>
        </div>

        <section className="panel">
          <div className="row pad">
            <h2>Linked agreements ({filtered.length})</h2>
            <div className="filter-pills" role="tablist" aria-label="EMI status filters">
              {(
                [
                  ["all", `All (${counts.all})`],
                  ["upcoming", `Coming up (${counts.upcoming})`],
                  ["today", `Due today (${counts.today})`],
                  ["overdue", `Date passed (${counts.overdue})`],
                  ["completed", `Completed (${counts.completed})`],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={filter === key ? "filter-pill active" : "filter-pill"}
                  onClick={() => setFilter(key)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>Customer</th>
                  <th>Device</th>
                  <th>Progress</th>
                  <th>Balance</th>
                  <th>Next due</th>
                  <th>Last paid</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((l) => {
                  const pct = l.total > 0 ? Math.min(100, Math.round((l.paid / l.total) * 100)) : 100;
                  const pillClass =
                    l.status === "Completed"
                      ? "st-released"
                      : l.status === "Overdue"
                        ? "st-restricted"
                        : l.status === "Due today"
                          ? "st-reminder"
                          : "st-active";
                  return (
                    <tr key={l.loan}>
                      <td>
                        <strong>{l.customer_name}</strong>
                        <small>{l.shopName}</small>
                      </td>
                      <td>
                        <strong>{l.model}</strong>
                        <small>••••{l.serial_tail} · {l.branch}</small>
                      </td>
                      <td>
                        <div className="progress-mini">
                          <div style={{ width: `${pct}%` }} />
                        </div>
                        <small>{money(l.paid)} / {money(l.total)} ({pct}%)</small>
                      </td>
                      <td>{money(l.balance)}</td>
                      <td>{l.next_due ? date(l.next_due, true) : "—"}</td>
                      <td>{l.last_payment_date ? date(l.last_payment_date, true) : "Never"}</td>
                      <td>
                        <span className={`financing-state-pill ${pillClass}`}>
                          {l.on_hold ? "Hold" : l.status}{l.dpd > 0 ? ` · ${l.dpd}d` : ""}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!filtered.length && <p className="empty">No linked devices match this filter.</p>}
          </div>
        </section>
      </div>
    </main>
  );
}
