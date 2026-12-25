import { useEffect, useState } from "react";
import type { Row, Workspace } from "../../../shared/types/model";
import { date, money } from "../../../shared/components/charts";

export function UpcomingEmis({
  loans,
  today,
  open,
}: {
  loans: Row[];
  today: string;
  open: (loan: Row, mode?: string) => void;
}) {
  const upcoming = loans
    .filter((loan) => loan.balance > 0 && loan.next)
    .sort((a, b) => a.next.day.localeCompare(b.next.day))
    .slice(0, 5);

  return (
    <section
      className="dashboard-widget dashboard-upcoming"
      aria-labelledby="dashboard-upcoming-title"
    >
      <div className="dashboard-widget-heading">
        <div>
          <span className="dashboard-eyebrow">PAYMENTS TO WATCH</span>
          <h2 id="dashboard-upcoming-title">EMI watchlist</h2>
        </div>
        <span className="dashboard-widget-count">
          {upcoming.length} accounts
        </span>
      </div>
      {upcoming.length ? (
        <div className="dashboard-upcoming-list">
          {upcoming.map((loan) => (
            <div className="dashboard-upcoming-row" key={loan.id}>
              <div className="dashboard-upcoming-customer">
                <strong>{loan.name}</strong>
                <small>
                  {loan.model} · {loan.phone.slice(-4)}
                </small>
              </div>
              <div className="dashboard-upcoming-amount">
                <strong>{money(loan.next.remaining)}</strong>
                <small>
                  {loan.next.day === today
                    ? "Due today · "
                    : loan.next.day < today
                      ? "Overdue · "
                      : ""}
                  {date(loan.next.day, true)}
                </small>
              </div>
              <span
                className={`dashboard-status-pill ${loan.status === "Overdue" ? "is-danger" : loan.status === "Due today" ? "is-warning" : "is-success"}`}
              >
                {loan.status}
              </span>
              <button
                type="button"
                className="link"
                onClick={() =>
                  open(
                    loan,
                    loan.onHold ? "Agreement details" : "Record payment",
                  )
                }
              >
                {loan.onHold ? "View" : "Collect"}
              </button>
            </div>
          ))}
        </div>
      ) : (
        <p className="dashboard-widget-empty">
          No upcoming EMI payments for this selection.
        </p>
      )}
    </section>
  );
}

export function TeamPerformance({
  workspace,
  loans,
  payments,
  onManage,
}: {
  workspace: Workspace;
  loans: Row[];
  payments: Row[];
  onManage: () => void;
}) {
  const api = workspace.staff;
  const [people, setPeople] = useState<Row[]>([]);
  const [loading, setLoading] = useState(Boolean(api));
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!api) {
      setPeople([]);
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    setError("");
    api
      .list()
      .then(
        (next) => {
          if (active) setPeople(next);
        },
        (err: unknown) => {
          if (active)
            setError(
              err instanceof Error
                ? err.message
                : "Unable to load team activity.",
            );
        },
      )
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [api, retry]);

  const activity = people
    .map((person) => {
      const account = String(person.account ?? "");
      const sales = account
        ? loans.filter((loan) => String(loan.actor ?? "") === account)
        : [];
      const soldValue = sales.reduce(
        (total, loan) => total + Number(loan.price || 0),
        0,
      );
      const collected = account
        ? payments
            .filter((payment) => String(payment.actor ?? "") === account)
            .reduce((total, payment) => total + Number(payment.amount || 0), 0)
        : 0;
      return { person, sales: sales.length, soldValue, collected };
    })
    .sort((a, b) => b.sales - a.sales || b.collected - a.collected);

  return (
    <section
      className="dashboard-widget dashboard-team"
      aria-labelledby="dashboard-team-title"
    >
      <div className="dashboard-widget-heading">
        <div>
          <span className="dashboard-eyebrow">PEOPLE & PERFORMANCE</span>
          <h2 id="dashboard-team-title">Team activity</h2>
        </div>
        <button type="button" className="link" onClick={onManage}>
          Manage team
        </button>
      </div>
      <p className="dashboard-widget-caption">
        Sales are attributed to the account recorded as the agreement creator.
      </p>
      {loading ? (
        <p className="dashboard-widget-empty" role="status">
          Loading team activity…
        </p>
      ) : error ? (
        <div className="dashboard-widget-error" role="alert">
          <span>{error}</span>
          <button
            type="button"
            className="link"
            onClick={() => setRetry((value) => value + 1)}
          >
            Retry
          </button>
        </div>
      ) : activity.length ? (
        <table className="dashboard-team-table">
          <thead>
            <tr>
              <th scope="col">Team member</th>
              <th scope="col">Sales</th>
              <th scope="col">Sold</th>
              <th scope="col">Collected</th>
            </tr>
          </thead>
          <tbody>
            {activity
              .slice(0, 5)
              .map(({ person, sales, soldValue, collected }) => (
                <tr key={person.account}>
                  <th scope="row" className="dashboard-team-person">
                    <strong>{person.email || "Team member"}</strong>
                    <small>{person.staff_role || "Staff"}</small>
                  </th>
                  <td data-title="Sales">{sales}</td>
                  <td data-title="Sold">{money(soldValue)}</td>
                  <td data-title="Collected">{money(collected)}</td>
                </tr>
              ))}
          </tbody>
        </table>
      ) : (
        <p className="dashboard-widget-empty">
          No staff accounts are available for this workspace.
        </p>
      )}
    </section>
  );
}
