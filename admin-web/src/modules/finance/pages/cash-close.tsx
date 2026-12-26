import "./secondary-finance.scss";
import { useState,useEffect } from "react";
import { money } from "../../../shared/components/charts";
import { parseHundredths } from "../../../shared/lib/money-input";

type Snapshot = {
  expected: number;
  receipts: number;
  canApprove: boolean;
  latest: null | {
    id: string;
    revision: number;
    receipts: number;
    counted: number;
    expected: number;
    note: string;
    approved_at: string | null;
  };
};
export type CloseApi = (args: {
  p_day: string;
  p_action: "read" | "submit" | "approve";
  p_previous?: string;
  p_counted?: number;
  p_note?: string;
  p_receipts?: number;
}) => Promise<Snapshot>;

export function CashClose({ api,revision }: { api: CloseApi;revision:number }) {
  const today = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Kolkata",
  }).format(new Date());
  const [day, setDay] = useState(today);
  const [data, setData] = useState<Snapshot>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const last = data?.latest;
  const stale = last && last.receipts !== data?.receipts;
  const [seen, markSeen] = useState(revision);
  useEffect(()=>{
    if (busy || seen===revision || !data) return;
    markSeen(revision);
    void run("read",true);
  },[revision,busy,seen,data]);
  async function run(action: "read" | "submit" | "approve", background=false) {
    setBusy(true);
    setError("");
    try {
      const next = await api({
        p_day: day,
        p_action: action,
        p_previous: last?.id,
        p_receipts: data?.receipts,
        p_counted: action === "submit" ? parseHundredths(amount) : undefined,
        p_note: note,
      });
      setData(next);
      if(!background){setAmount("");setNote("");}
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load cash close");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel secondary-finance cash-close-workspace">
      <h2>Daily cash close · All branches</h2>
      <p>
        Count net EMI cash collections after reversals. Exclude down payments
        and opening float. A different owner must approve the count.
      </p>
      <div className="cash-toolbar">
        <label>
          Business day (IST)
          <input
            type="date"
            value={day}
            max={today}
            disabled={busy}
            onChange={(e) => {
              setDay(e.target.value);
              setData(undefined);
              setAmount("");
              setNote("");
              setError("");
            }}
          />
        </label>
        <button className="outline" disabled={busy || !day} onClick={() => run("read")}>
          {data ? "Reload day" : "Load day"}
        </button>
      </div>
      {data && (
        <>
          <div className="secondary-metrics">
            <div><span>Expected cash</span><strong>{money(data.expected)}</strong></div>
            <div><span>Cash entries</span><strong>{data.receipts}</strong></div>
            {last?.id && <div><span>Variance</span><strong>{money(last.counted - last.expected)}</strong></div>}
          </div>
          {last?.id && (
            <>
              <p>
                Count #{last.revision} ·{" "}
                {stale
                  ? "Activity changed — recount required"
                  : last.approved_at
                    ? "Approved"
                    : "Pending approval"}
              </p>
              <p className="cash-summary-line">
                <span>Counted {money(last.counted)}</span>
                <span>· Variance {money(last.counted - last.expected)}</span>
                {last.note && <span>· {last.note}</span>}
              </p>
            </>
          )}
          {data.canApprove && (
            <button className="primary" disabled={busy} onClick={() => run("approve")}>
              Approve count
            </button>
          )}
          {(!last?.approved_at || stale) && (
            <form
              className="cash-form-grid"
              onSubmit={(e) => {
                e.preventDefault();
                run("submit");
              }}
            >
              <label>
                Counted cash (₹)
                <input
                  required
                  inputMode="decimal"
                  disabled={busy}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                />
              </label>
              <label>
                Note (required for a variance)
                <input
                  maxLength={500}
                  disabled={busy}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </label>
              <button className="primary" disabled={busy}>
                {last?.id ? "Submit revised count" : "Submit count"}
              </button>
            </form>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
