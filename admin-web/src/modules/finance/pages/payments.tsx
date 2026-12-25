import { useState, useEffect } from "react";
import { money } from "../../../shared/components/charts";
import { parseHundredths } from "../../../shared/lib/money-input";
import type { Row } from "../../../shared/types/model";
import { Grid } from "../../../shared/components/grid";
type Order = {
  id: string;
  loan: string;
  amount: number;
  opened: string;
  status: string;
  provider_id: string | null;
  short_url: string | null;
  payment_id: string | null;
  reason: string | null;
  entry_id: string | null;
};
export type PaymentsApi = {
  list: () => Promise<Order[]>;
  create: (id: string, loan: string, amount: number) => Promise<void>;
};
export function Payments({
  api,
  loans,
  revision,
}: {
  api: PaymentsApi;
  loans: Row[];
  revision: number;
}) {
  const [rows, set] = useState<Order[]>();
  const [selected, choose] = useState("");
  const [amount, update] = useState("");
  const [busy, lock] = useState(false);
  const [error, fail] = useState("");
  const [notice, show] = useState("");
  const [tick, reload] = useState(0);
  const account = loans.find((l) => l.id === selected);
  const scoped = new Map(loans.map((l) => [l.id, l.name]));
  useEffect(() => {
    let current = true;
    if (!busy)
      api.list().then(
        (data) => {
          if (current) {
            set(data);
            fail("");
          }
        },
        () => {
          if (current) fail("Could not read gateway orders.");
        },
      );
    return () => {
      current = false;
    };
  }, [revision, api, busy, tick]);
  async function submit() {
    if (!account || busy) return;
    lock(true);
    show("");
    try {
      const paise = parseHundredths(amount);
      if (paise < 100 || paise > account.balance)
        throw Error("Enter ₹1 or more within the outstanding balance.");
      await api.create(crypto.randomUUID(), account.id, paise);
      update("");
      show("Payment link issued. Only a verified capture can post a receipt.");
    } catch (e) {
      show(
        e instanceof Error
          ? e.message
          : "Check the reconciliation list before retrying.",
      );
    } finally {
      lock(false);
    }
  }
  return (
    <>
      <section className="panel">
        <h2>Razorpay · Sandbox</h2>
        <p>
          Test agreements only. A verified test payment posts to this
          environment’s ledger. Do not send these links to real customers.
        </p>
        <form
          className="shift-form"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <label>
            Agreement
            <select
              required
              disabled={busy}
              value={selected}
              onChange={(e) => {
                choose(e.target.value);
                update("");
              }}
            >
              <option value="">Choose account</option>
              {loans
                .filter((l) => l.balance > 0 && !l.onHold)
                .map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name} · {l.id.slice(0, 8)} · {money(l.balance)}
                  </option>
                ))}
            </select>
          </label>
          <label>
            Payment amount (₹)
            <input
              inputMode="decimal"
              required
              disabled={busy}
              value={amount}
              onChange={(e) => update(e.target.value)}
            />
          </label>
          <button
            className="primary"
            disabled={busy || !account || account.onHold || !rows}
          >
            {busy ? "Creating…" : "Create test link"}
          </button>
        </form>
        {notice && <p role="status">{notice}</p>}
      </section>
      <section>
        <div className="row pad">
          <h2>Reconciliation · Latest 100 orders</h2>
          <button className="outline" onClick={() => reload((v) => v + 1)}>
            Refresh
          </button>
        </div>
        {error && <p role="alert">{error}</p>}
        {rows ? (
          <Grid
            name="Payment orders"
            items={rows.filter((r) => scoped.has(r.loan))}
            allowExport
            columns={[
              {
                label: "Created",
                value: (r) => r.opened,
                render: (r) =>
                  new Date(r.opened).toLocaleString("en-IN", {
                    timeZone: "Asia/Kolkata",
                  }),
              },
              { label: "Customer", value: (r) => scoped.get(r.loan) || "" },
              {
                label: "Paise",
                value: (r) => r.amount,
                render: (r) => money(r.amount),
              },
              { label: "Status", value: (r) => r.status },
              { label: "Reference", value: (r) => r.id },
              { label: "Payment", value: (r) => r.payment_id || "—" },
              { label: "Receipt entry", value: (r) => r.entry_id || "—" },
              { label: "Review", value: (r) => r.reason || "—" },
              {
                label: "Link",
                action: true,
                value: () => "",
                render: (r) =>
                  r.status === "issued" && r.short_url ? (
                    <a href={r.short_url} target="_blank" rel="noreferrer">
                      Open test link
                    </a>
                  ) : (
                    "—"
                  ),
              },
            ]}
          />
        ) : (
          !error && <p role="status">Checking settlement records…</p>
        )}
      </section>
    </>
  );
}
