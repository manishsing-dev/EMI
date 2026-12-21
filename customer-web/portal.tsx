import { useState } from "react";
import { createRoot } from "react-dom/client";
import { ShieldCheck } from "lucide-react";
import "@fontsource-variable/inter";
import "../admin-web/style.css";
import { money, date } from "../admin-web/charts";

type Item = { day: string; amount: number; paid: number; number: string };
type Statement = {
  asOf: string;
  agreement: string;
  model: string;
  price: number;
  deposit: number;
  rate: string;
  fee: number;
  schedule: Item[];
  receipts: Item[];
};

function read(raw: string): Statement {
  const d = JSON.parse(raw);
  const day = (s: string) =>
    typeof s === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(s) &&
    new Date(s).toISOString().startsWith(s);
  if (
    d.format !== "EMIGuard-demo-1" ||
    !day(d.asOf) ||
    ![d.agreement, d.model, d.rate].every((x) => typeof x === "string") ||
    ![d.price, d.deposit, d.fee].every(Number.isSafeInteger) ||
    !Array.isArray(d.schedule) ||
    d.schedule.length < 1 ||
    d.schedule.length > 120 ||
    !Array.isArray(d.receipts)
  )
    throw Error();
  let balance = 0;
  for (const x of d.schedule) {
    if (
      !day(x.day) ||
      !Number.isSafeInteger(x.amount) ||
      !Number.isSafeInteger(x.paid) ||
      x.paid < 0 ||
      x.paid > x.amount
    )
      throw Error();
    balance += x.paid;
  }
  for (const x of d.receipts) {
    if (
      !day(x.day) ||
      !Number.isSafeInteger(x.amount) ||
      typeof x.number !== "string"
    )
      throw Error();
    balance -= x.amount;
  }
  if (balance) throw Error();
  return d;
}
function Portal() {
  const [data, set] = useState<Statement>(),
    [error, fail] = useState(false);
  return (
    <div className="app">
      <article style={{ maxWidth: 720 }}>
        <div className="brand">
          <ShieldCheck />
          EMI<span>Guard</span>
        </div>
        <section className="panel">
          <h1>My statement</h1>
          <p>
            Offline demo · Open a fictional statement exported from EMIGuard.
            This copy is unverified and does not update automatically.
          </p>
          <label>
            Statement file{" "}
            <input
              style={{ maxWidth: "100%" }}
              type="file"
              accept=".json"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                set(undefined);
                fail(false);
                if (!file) return;
                try {
                  if (file.size > 262144) throw Error();
                  set(read(await file.text()));
                } catch {
                  fail(true);
                }
              }}
            />
          </label>
          {error && (
            <p role="alert">
              Unable to read the statement. Request a new export from the
              retailer.
            </p>
          )}
        </section>
        {data && (
          <>
            <section className="panel">
              <small>Outstanding as of {date(data.asOf, true)}</small>
              <strong>
                {money(
                  data.schedule.reduce((s, x) => s + x.amount - x.paid, 0),
                )}
              </strong>
              <p>
                {data.model} · Agreement {data.agreement}
              </p>
              <p>
                Price {money(data.price)} · Down {money(data.deposit)} · Fees{" "}
                {money(data.fee)} · {data.rate} annually
              </p>
              <h2>Installments</h2>
              {data.schedule.map((x, i) => (
                <p className="row" key={i}>
                  {date(x.day, true)}
                  <span>
                    {money(x.amount)}
                    <small>{money(x.amount - x.paid)} remaining</small>
                  </span>
                </p>
              ))}
            </section>
            <section className="panel">
              <h2>Receipts and reversals</h2>
              {!data.receipts.length && <p>No payments recorded.</p>}
              {data.receipts.map((x, i) => (
                <p className="row" key={i}>
                  {date(x.day, true)} · {x.number}
                  <b>{money(x.amount)}</b>
                </p>
              ))}
              <p>
                For a correction, ask the retailer to open a dispute for
                agreement {data.agreement}.
              </p>
              <button className="outline" onClick={() => set(undefined)}>
                Close statement
              </button>
            </section>
          </>
        )}
      </article>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<Portal />);
