import "./secondary-finance.scss";
import { useEffect, useState } from "react";
import { StatusBadge } from "../../../design-system";
import { money } from "../../../shared/components/charts";
import { parseHundredths } from "../../../shared/lib/money-input";

type Movement = {
  revision: number;
  kind: string;
  amount: number;
  note: string;
  at_time: string;
  actor: string;
};
type Shift = {
  id: string;
  opened: string;
  operator: string;
  mine: boolean;
  state: string;
  revision: number;
  events: Movement[];
};
export type ShiftApi = (args: {
  p_branch: string;
  p_action: string;
  p_id?: string;
  p_revision?: number;
  p_amount?: number;
  p_note?: string;
}) => Promise<Shift[]>;
const when = (time: string) =>
  new Date(time).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });
const labels: Record<string, string> = {
  open: "Open shift",
  expense: "Record expense",
  refund: "Record cash refund",
  add: "Adjust up",
  remove: "Adjust down",
  submit: "Submit closing count",
  approve: "Approve statement",
  reopen: "Reopen for recount",
};

export function Shifts({
  revision,
  api,
  owner,
  branches,
}: {
  revision:number;
  api: ShiftApi;
  owner: boolean;
  branches: string[];
}) {
  const [branch, choose] = useState(branches[0] || "");
  const [rows, setRows] = useState<Shift[]>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [printId, setPrintId] = useState("");
  const [seen, markSeen] = useState(revision);
  useEffect(()=>{
    if (busy || seen===revision || !rows) return;
    markSeen(revision);
    void run("list");
  },[revision,busy,seen,rows]);
  async function run(action: string, form?: HTMLFormElement, till?: Shift) {
    if (busy) return;
    setBusy(true);
    setMessage("");
    setError("");
    try {
      const input = form && new FormData(form);
      const result = await api({
        p_action: action,
        p_branch: branch,
        p_id: till?.id ?? (action === "open" ? crypto.randomUUID() : undefined),
        p_revision: till?.revision,
        p_amount: input?.has("amount")
          ? parseHundredths(String(input.get("amount")))
          : undefined,
        p_note: String(input?.get("note") || ""),
      });
      setRows(result);
      form?.reset();
      setMessage(
        action === "list"
          ? "Shift list refreshed."
          : "Saved to the shift history.",
      );
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Unable to update shift. Reload to verify.",
      );
    } finally {
      setBusy(false);
    }
  }
  function editor(actions: string[], till?: Shift) {
    return (
      <form
        className="shift-form"
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget;
          void run(String(new FormData(form).get("action")), form, till);
        }}
      >
        <label>
          Operation
          <select name="action">
            {actions.map((action) => (
              <option key={action} value={action}>
                {labels[action]}
              </option>
            ))}
          </select>
        </label>
        {!["approve", "reopen"].includes(actions[0]) && (
          <label>
            Amount (₹)
            <input inputMode="decimal" name="amount" required />
          </label>
        )}
        <label>
          Reason or reference
          <input
            name="note"
            maxLength={500}
            required={actions[0] === "reopen"}
          />
        </label>
        <button className="primary" disabled={busy}>
          Save operation
        </button>
      </form>
    );
  }
  return (
    <section className="panel shift-panel secondary-finance">
      <h2>Branch cash shifts</h2>
      <p>
        Open one till before collecting. It records your cash EMI entries and
        reversals across agreements until submission. Enter opening float
        separately. A refund entry records cash already paid out. It does not
        change an EMI balance or send money.
      </p>
      <fieldset disabled={busy} className="cash-toolbar">
        <label>
          Till branch
          <select
            value={branch}
            onChange={(e) => {
              choose(e.target.value);
              setRows(undefined);
              setError("");
              setMessage("");
            }}
          >
            {branches.map((b) => (
              <option key={b}>{b}</option>
            ))}
          </select>
        </label>
        <button
          disabled={!branch}
          className="outline"
          onClick={() => run("list")}
        >
          Load shifts
        </button>
      </fieldset>
      {error && <p role="alert">{error}</p>}
      <p role="status">{busy ? "Updating…" : message}</p>
      {rows && (
        <>
          {!rows.some((t) => t.mine && t.state === "open") && editor(["open"])}
          <div className="secondary-metrics"><div><span>Loaded shifts</span><strong>{rows.length}</strong></div><div><span>Open</span><strong>{rows.filter((shift) => shift.state === "open").length}</strong></div><div><span>Approved</span><strong>{rows.filter((shift) => shift.state === "approved").length}</strong></div></div>
          <p>Up to 50 shifts · Open and pending shifts first · All times IST</p>
          {!rows.length && <p>No shifts for this branch.</p>}
          {rows.map((t) => {
            const expected = t.events.reduce(
              (v, e) =>
                v +
                (["submit", "approve", "reopen"].includes(e.kind)
                  ? 0
                  : e.amount),
              0,
            );
            const count = t.events.filter((e) => e.kind === "submit").at(-1);
            const editable = t.mine && ["open", "recount"].includes(t.state);
            return (
              <div
                key={t.id}
                className="shift-statement"
                data-print={printId === t.id}
              >
                <div className="provider-card-head">
                  <h3>
                    {branch} · {when(t.opened)}
                  </h3>
                  <StatusBadge
                    status={t.state === "approved" ? "Completed" : t.state === "open" ? "Active" : "Pending"}
                    label={t.state}
                  />
                </div>
                <small>
                  Operator {t.mine ? "(you) " : ""}
                  {t.operator} · Shift {t.id}
                </small>
                <p className="cash-summary-line">
                  <span>Expected</span>
                  <strong>{money(expected)}</strong>
                  {count && t.state !== "recount" && (
                    <span>
                      · Counted {money(count.amount)} · Variance {money(count.amount - expected)}
                    </span>
                  )}
                </p>
                <div className="pulse-table secondary-shift-events">
                  <table>
                    <thead>
                      <tr>
                        <th>Time</th>
                        <th>Event</th>
                        <th className="ds-align-right">Amount</th>
                        <th>Note</th>
                      </tr>
                    </thead>
                    <tbody>
                      {t.events.map((e) => (
                        <tr key={e.revision}>
                          <td data-label="Time">{when(e.at_time)}</td>
                          <td data-label="Event">
                            {e.kind}
                            <small>{e.actor.slice(0, 8)}</small>
                          </td>
                          <td data-label="Amount" className="ds-align-right ds-numeric">
                            {["approve", "reopen"].includes(e.kind)
                              ? "—"
                              : money(e.amount)}
                          </td>
                          <td data-label="Note">{e.note}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {editable &&
                  editor(["submit", "expense", "refund", "add", "remove"], t)}
                {owner &&
                  t.state === "submitted" &&
                  !t.mine &&
                  editor(["approve"], t)}
                {owner &&
                  ["submitted", "approved"].includes(t.state) &&
                  editor(["reopen"], t)}
                <button
                  className="outline"
                  onClick={() => {
                    setPrintId(t.id);
                    requestAnimationFrame(() =>
                      requestAnimationFrame(() => window.print()),
                    );
                  }}
                >
                  Print statement
                </button>
              </div>
            );
          })}
        </>
      )}
    </section>
  );
}
