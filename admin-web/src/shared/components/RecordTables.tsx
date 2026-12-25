import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import type { Row } from "../types/model";
import { money, date, statuses } from "./charts";
import { initials } from "../../shell/constants";

export function renderTable(heads: string[], body: ReactNode[]) {
  return (
    <div className="scroll">
      <table className={heads[3] === "Sales goal" ? "accounts" : ""}>
        <thead>
          <tr>
            {heads.map((h) => (
              <th
                key={h}
                className={/amount|cash|balance|paid|due|outstanding/i.test(h) && h !== "Next due" ? "ds-align-right" : undefined}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{body}</tbody>
      </table>
      {!body.length && <p className="empty">No matching records</p>}
    </div>
  );
}

export function renderPerson(l: Row, open: (loan: Row) => void) {
  return (
    <button className="person" onClick={() => open(l)}>
      <span aria-hidden="true" className={"avatar a" + (Number(l.phone.slice(-2)) % 5)}>
        {initials(l.name)}
      </span>
      {l.name}
    </button>
  );
}

export function renderAccounts(
  items: Row[],
  filter: string,
  today: string,
  open: (loan: Row, modal?: string) => void,
) {
  return renderTable(
    ["Device User", "Device", "Next due", "Due amount", "Status", "Action"],
    items.map((l) => (
      <tr key={l.id}>
        <td>{renderPerson(l, open)}</td>
        <td>{l.model}</td>
        <td>
          {filter === "Due today"
            ? date(today, true)
            : l.next
              ? date(l.next.day, true)
              : "—"}
        </td>
        <td className="ds-align-right ds-numeric">
          <b>
            {money(filter === "Due today" ? l.due : l.next?.remaining || 0)}
          </b>
        </td>
        <td>
          <span className={"badge s" + statuses.indexOf(l.status)}>
            {l.status}
          </span>
          {l.onHold && " · Hold"}
        </td>
        <td>
          <button
            className="link"
            onClick={() =>
              open(
                l,
                l.balance && !l.onHold
                  ? "Record payment"
                  : "Agreement details",
              )
            }
          >
            {l.balance && !l.onHold ? "Collect" : "View"}{" "}
            <ChevronRight size={14} />
          </button>
        </td>
      </tr>
    )),
  );
}

export function renderHistory(
  items: Row[],
  onOpenReceipt: (loanId: string, receiptId: string) => void,
) {
  return renderTable(
    ["Reference", "Date", "Net cash", "Receipt"],
    items.map((e) => (
      <tr key={e.id}>
        <td>{e.ref}</td>
        <td>{date(e.day, true)}</td>
        <td className="ds-align-right ds-numeric">{money(e.amount)}</td>
        <td>
          <button
            className="link"
            onClick={() => onOpenReceipt(e.loan, e.id)}
          >
            View receipt
          </button>
        </td>
      </tr>
    )),
  );
}

export function renderEmiPlan(
  items: Row[],
  today: string,
  current: Row | undefined,
  onCollect: () => void,
) {
  return (
    <div className="emi-schedule-list">
      {items.map((x) => {
        const paid = Number(x.paid || 0);
        const amount = Number(x.amount);
        const rem = Math.max(0, amount - paid);
        const isPaid = paid >= amount;
        const isPartial = paid > 0 && !isPaid;
        const dpd =
          !isPaid && x.day < today
            ? Math.max(1, Math.floor((Date.parse(today) - Date.parse(x.day)) / 86400000))
            : 0;
        const label = isPaid
          ? "Paid"
          : x.day < today
            ? isPartial
              ? "Partial · Late"
              : "Date passed"
            : x.day === today
              ? "Due today"
              : isPartial
                ? "Partial"
                : "Coming up";
        const cls = isPaid
          ? "st-released"
          : x.day < today
            ? "st-restricted"
            : x.day === today
              ? "st-reminder"
              : "st-active";
        return (
          <div
            key={x.seq}
            className={`emi-inst-card${isPaid ? " is-paid" : dpd > 0 ? " is-overdue" : ""}`}
          >
            <div className="emi-inst-head">
              <div className="emi-inst-title">
                <span className="emi-inst-num">#{x.seq}</span>
                <span>{date(x.day, true)}</span>
              </div>
              <span className={`financing-state-pill ${cls}`}>{label}</span>
            </div>
            <div className="emi-inst-body">
              <div className="emi-inst-amounts">
                <strong className="ds-numeric">{money(amount)}</strong>
                <small className="ds-numeric">
                  Paid {money(paid)}
                  {rem > 0 ? ` · Due ${money(rem)}` : ""}
                  {dpd > 0 ? ` · ${dpd}d late` : ""}
                </small>
              </div>
              {!isPaid && current && !current.onHold && (
                <button
                  type="button"
                  className="emi-inst-collect"
                  onClick={onCollect}
                >
                  Collect
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
