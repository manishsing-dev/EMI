import "./secondary-finance.scss";
import { useEffect, useState, useRef } from "react";
import type { Row } from "../../../shared/types/model";
import { money } from "../../../shared/components/charts";
import { parseHundredths } from "../../../shared/lib/money-input";
import { Grid } from "../../../shared/components/grid";
type ReturnCase = {
  id: string;
  loan: string;
  condition: string;
  refund: number;
  reason: string;
  state: string;
  mine: boolean;
  replacement: string | null;
  decision: string | null;
  opened: string;
  completed_at: string | null;
  payout_ref: string | null;
  payout_mode: string | null;
};
export type ReturnApi = (
  action: string,
  data: Record<string, unknown>,
) => Promise<ReturnCase[]>;
export function Returns({
  api,
  loans,
  stock,
  owner,
  revision,
  reload,
  shopName,
  saleId,
}: {
  api: ReturnApi;
  loans: Row[];
  stock: Row[];
  owner: boolean;
  revision: number;
  reload: () => Promise<void>;
  shopName: string;
  saleId?: string;
}) {
  const [cases, set] = useState<ReturnCase[]>();
  const [busy, lock] = useState(false);
  const [error, fail] = useState("");
  const [message, notify] = useState("");
  const [selected, choose] = useState(saleId ?? "");
  const [focus, inspect] = useState("");
  const [tick, retry] = useState(0);
  const [replacement, replace] = useState("");
  const panel = useRef<HTMLDivElement>(null);
  const agreements = new Map(loans.map((l) => [l.id, l]));
  const target = agreements.get(selected);
  const active = cases?.find((c) => c.id === focus && agreements.has(c.loan));
  const loan = active && agreements.get(active.loan);
  useEffect(() => {
    let current = true;
    if (!busy)
      api("list", {}).then(
        (items) => {
          if (current) set(items);
        },
        () => {
          if (current)
            fail(
              "Return history unavailable. Reload before recording changes.",
            );
        },
      );
    return () => {
      current = false;
    };
  }, [api, revision, tick, busy]);
  async function run(action: string, form: HTMLFormElement) {
    if (busy) return;
    const values = Object.fromEntries(new FormData(form));
    fail("");
    notify("");
    lock(true);
    try {
      const args =
        action === "request"
          ? {
              ...values,
              loan: selected,
              customer: target?.customer,
              device: target?.device,
              verified: values.verified === "on",
              refund: replacement ? 0 : parseHundredths(String(values.refund)),
              replacement,
            }
          : { ...values, id: active?.id };
      const result = await api(action, args);
      set(result);
      form.reset();
      replace("");
      choose(saleId ?? "");
      if (action === "request")
        inspect(
          result.find((c) => c.loan === selected && c.state === "requested")
            ?.id || "",
        );
      notify("Return history updated.");
      if (action === "complete")
        try {
          await reload();
        } catch {
          fail("Return saved. Reload inventory before reselling.");
        }
    } catch (e) {
      fail(
        e instanceof Error
          ? e.message
          : "Change unconfirmed. Reload the case before retrying.",
      );
    } finally {
      lock(false);
    }
  }
  return (
    <>
      <section className="panel secondary-finance return-intake">
        <div className="row">
          <h2>Return intake</h2>
          <button
            className="outline"
            disabled={busy}
            onClick={() => {
              fail("");
              retry((v) => v + 1);
            }}
          >
            Reload
          </button>
        </div>
        <p>
          Record the inspection first. Approval requires a second person,
          settlement, resolved disputes and confirmed release for managed
          devices.
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void run("request", e.currentTarget);
          }}
        >
          <fieldset className="return-fields" disabled={busy || !cases}>
            <label>
              Agreement
              <select
                required
                disabled={Boolean(saleId)}
                value={selected}
                onChange={(e) => {
                  choose(e.target.value);
                  replace("");
                }}
              >
                <option value="">Choose customer and device</option>
                {loans
                  .filter(
                    (l) =>
                      !l.return_closed_at &&
                      !cases?.some(
                        (c) => c.loan === l.id && c.state !== "rejected",
                      ),
                  )
                  .map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name} · {l.model} · {l.id.slice(0, 8)}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Condition
              <select name="condition" required defaultValue="">
                <option value="">Choose after inspection</option>
                <option value="resalable">Resalable</option>
                <option value="damaged">Damaged</option>
                <option value="defective">Defective</option>
              </select>
            </label>
            {target && !cases?.some((entry) => entry.loan === target.id && entry.state !== "rejected") && (
              <>
                <p>
                  {target.branch} · Serial ending {target.serial.slice(-4)} ·
                  Outstanding {money(target.balance)}
                </p>
                <label>
                  Replacement
                  <select
                    value={replacement}
                    onChange={(e) => replace(e.target.value)}
                  >
                    <option value="">No exchange</option>
                    {stock
                      .filter((s) => s.branch === target.branch)
                      .map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.model} · {d.serial.slice(-4)}
                        </option>
                      ))}
                  </select>
                </label>
                {!replacement && (
                  <label>
                    Proposed refund (₹) · Limit {money(target.price)}
                    <input
                      name="refund"
                      inputMode="decimal"
                      required
                      defaultValue="0"
                    />
                  </label>
                )}
                <label>
                  Inspection notes
                  <input required minLength={5} maxLength={500} name="reason" />
                </label>
                <label className="check">
                  <input type="checkbox" name="verified" required />
                  Customer and serial verified
                </label>
                <button className="primary">Submit for review</button>
              </>
            )}
          </fieldset>
        </form>
        {error && <p role="alert">{error}</p>}
        <p role="status">{busy ? "Updating…" : message}</p>
      </section>
      {active && loan && (
        <section className="panel return-detail secondary-finance" ref={panel}>
          <h2>
            {active.state === "completed" ? "Return receipt" : "Review return"}{" "}
            · {active.id.slice(0, 8)}
          </h2>
          <p>
            {shopName} · {loan.branch} · {loan.name} · {loan.model} · Serial
            ending {loan.serial.slice(-4)}
          </p>
          <p>
            {active.condition} · {active.reason}
          </p>
          <p>
            Refund {money(active.refund)} ·{" "}
            {active.replacement
              ? "Replacement " + active.replacement
              : "No replacement"}
          </p>
          <p>
            {active.state} · {active.decision}
          </p>
          {active.state === "requested" && owner && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const decision = (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value");
                if (decision === "reject" || decision === "approve") {
                  void run(decision, e.currentTarget);
                }
              }}
            >
              <fieldset className="return-fields" disabled={busy}>
                <label>
                  Decision reason
                  <textarea required minLength={5} maxLength={500} name="reason" />
                </label>
                <button className="outline" value="reject">
                  Reject request
                </button>
                {!active.mine && (
                  <button
                    className="primary"
                    value="approve"
                    disabled={loan.balance !== 0 || loan.onHold}
                  >
                    Approve intake
                  </button>
                )}
              </fieldset>
            </form>
          )}
          {active.state === "approved" && owner && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void run("complete", e.currentTarget);
              }}
            >
              <p>
                Confirm only after payout or handover. Cash automatically debits
                your open till. Resalable stock becomes available. Other devices
                go into quarantine.
              </p>
              <fieldset className="return-fields" disabled={busy}>
                <label>
                  Settlement
                  <select name="mode" required>
                    {active.refund > 0 ? (
                      <>
                        <option value="">Choose payment method</option>
                        <option value="cash">Cash</option>
                        <option value="upi">UPI</option>
                        <option value="bank_transfer">Bank transfer</option>
                      </>
                    ) : (
                      <option value="handover">Handover only</option>
                    )}
                  </select>
                </label>
                <label>
                  Payout or handover reference
                  <input
                    name="reference"
                    required
                    minLength={5}
                    maxLength={100}
                  />
                </label>
                <label className="check">
                  <input type="checkbox" required />I verified the completed
                  payout or handover.
                </label>
                <button className="primary">
                  Finalize return and inventory
                </button>
              </fieldset>
            </form>
          )}
          {active.completed_at && (
            <>
              <p>
                {active.payout_mode} · {active.payout_ref} ·{" "}
                {new Date(active.completed_at).toLocaleString("en-IN")}
              </p>
              <button className="outline" onClick={() => window.print()}>
                Print receipt
              </button>
            </>
          )}
        </section>
      )}
      <section className="return-history secondary-finance">
        <h2>Recent returns · Latest 100</h2>
        {cases && <div className="secondary-metrics">
          <div><span>Visible cases</span><strong>{cases.filter((c) => agreements.has(c.loan)).length}</strong></div>
          <div><span>Requested</span><strong>{cases.filter((c) => agreements.has(c.loan) && c.state === "requested").length}</strong></div>
          <div><span>Completed</span><strong>{cases.filter((c) => agreements.has(c.loan) && c.state === "completed").length}</strong></div>
        </div>}
        {cases ? (
          <Grid
            name="Returns"
            allowExport={owner}
            items={cases.filter((c) => agreements.has(c.loan))}
            columns={[
              {
                label: "Customer",
                value: (r) => agreements.get(r.loan)?.name || "",
              },
              {
                label: "Device",
                value: (r) => agreements.get(r.loan)?.model || "",
              },
              { label: "Condition", value: (r) => r.condition },
              {
                label: "Refund (₹)",
                value: (r) => r.refund / 100,
                render: (r) => money(r.refund),
              },
              { label: "State", value: (r) => r.state },
              {
                label: "Action",
                action: true,
                value: () => "",
                render: (r) => (
                  <button
                    className="link"
                    onClick={() => {
                      inspect(r.id);
                      requestAnimationFrame(() =>
                        panel.current?.scrollIntoView({ block: "center" }),
                      );
                    }}
                  >
                    Open case
                  </button>
                ),
              },
            ]}
          />
        ) : (
          !error && <p role="status">Loading returns…</p>
        )}
      </section>
    </>
  );
}
