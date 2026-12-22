import { useEffect, useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import { ShieldCheck } from "lucide-react";
import "@fontsource-variable/inter";
import "../admin-web/style.css";
import { money, date } from "../admin-web/charts";
import { connect } from "../admin-web/hosted";
import { QrCodeSvg } from "../admin-web/qr-code";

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

type LiveBorrowerStatus = {
  agreement_id: string;
  enrollment_reference: string | null;
  enrollment_status: string;
  shop_name: string;
  shop_address?: string;
  shop_phone?: string;
  shop_maps_url?: string;
  upi_vpa: string;
  gro_name: string;
  gro_email: string;
  gro_phone: string;
  customer_name: string;
  device_brand: string | null;
  device_model: string;
  serial_tail: string;
  price: number;
  deposit: number;
  fee: number;
  method: string;
  bps: number;
  as_of: string;
  balance: number;
  dpd: number;
  on_hold: boolean;
  policy_tier: string;
  compliance_state: string;
  release_receipt?: {reference:string;confirmed_at:string};
  schedule: Array<{ seq: number; day: string; amount: number }>;
  entries: Array<{ reference: string; amount: number; day: string; mode?: string }>;
};

const supabase = import.meta.env.MODE === "demo" ? null : connect();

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

function buildUpiUri(vpa: string, shopName: string, amountPaise: number, ref: string): string {
  const params = new URLSearchParams({
    pa: vpa,
    pn: shopName.slice(0, 50),
    cu: "INR",
    tn: `EMI ${ref.slice(0, 8)}`,
  });
  if (amountPaise > 0) params.set("am", (amountPaise / 100).toFixed(2));
  return `upi://pay?${params.toString()}`;
}

function Portal() {
  const [mode, setMode] = useState<"live" | "offline">(supabase ? "live" : "offline");
  const [data, set] = useState<Statement>();
  const [error, fail] = useState(false);

  // Live token-based lookup state (prefers URL hash fragment so tokens never reach HTTP logs/referrers!)
  const [agreementId, setAgreementId] = useState("");
  const [enrollmentToken, setEnrollmentToken] = useState("");
  const [live, setLive] = useState<LiveBorrowerStatus | null>(null);
  const [liveBusy, setLiveBusy] = useState(false);
  const [liveError, setLiveError] = useState("");

  useEffect(() => {
    const hashParams = new URLSearchParams(location.hash.replace(/^#/, ""));

    const loan = hashParams.get("loan") || "";
    const tok = hashParams.get("token") || "";
    if (loan || tok || location.search) {
      if (loan) setAgreementId(loan);
      if (tok) setEnrollmentToken(tok);
      // Immediately scrub sensitive token/loan values from the URL bar & history.
      history.replaceState(null, "", location.pathname);
    }
  }, []);

  async function lookupLive(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!supabase) return;
    setLiveBusy(true);
    setLiveError("");
    setLive(null);
    try {
      const { data: res, error: rpcErr } = await supabase.rpc("read_borrower_link", {
        p_agreement: agreementId.trim(),
        p_access_code: enrollmentToken.trim(),
      });
      if (rpcErr) throw rpcErr;
      if (!res) throw new Error("No matching agreement found for that token.");
      setLive(res as LiveBorrowerStatus);
    } catch (err) {
      setLiveError(
        err && typeof err === "object" && "message" in err
          ? String((err as { message: unknown }).message)
          : "Invalid agreement ID or expired read-only access code.",
      );
    } finally {
      setLiveBusy(false);
    }
  }

  return (
    <div className="app">
      <article style={{ maxWidth: 740 }}>
        <div className="brand">
          <ShieldCheck />
          EMI<span>Guard</span>
        </div>

        {supabase && (
          <div className="wizard-toggle-row" role="tablist" aria-label="Portal mode">
            <button
              type="button"
              className={mode === "live" ? "filter-pill active" : "filter-pill"}
              onClick={() => setMode("live")}
            >
              Live EMI status
            </button>
            <button
              type="button"
              className={mode === "offline" ? "filter-pill active" : "filter-pill"}
              onClick={() => setMode("offline")}
            >
              Offline demo file (unverified)
            </button>
          </div>
        )}

        {mode === "live" && supabase ? (
          <>
            <section className="panel">
              <h1>My EMI &amp; Device Status</h1>
              <p>
                Enter the Agreement ID and read-only access code provided by your shop (no email or
                password required).
              </p>
              <form className="staff" onSubmit={(e) => void lookupLive(e)}>
                <label>
                  Agreement ID (UUID)
                  <input
                    required
                    value={agreementId}
                    onChange={(e) => setAgreementId(e.target.value)}
                    placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                    spellCheck={false}
                  />
                </label>
                <label>
                  Read-only access code
                  <input
                    required
                    value={enrollmentToken}
                    onChange={(e) => setEnrollmentToken(e.target.value)}
                    type="password" autoComplete="off" placeholder="24-hour code from your shop"
                    spellCheck={false}
                  />
                </label>
                <button className="primary" disabled={liveBusy}>
                  {liveBusy ? "Loading…" : "View live status"}
                </button>
                {liveError && <p role="alert">{liveError}</p>}
              </form>
            </section>

            {live && (
              <>
                <section className="panel">
                  <div className="row">
                    <div>
                      <small>{live.shop_name} · As of {date(live.as_of, true)}</small>
                      <h2>
                        {[live.device_brand, live.device_model].filter(Boolean).join(" ")} · ••••{" "}
                        {live.serial_tail}
                      </h2>
                    </div>
                    <span
                      className={`financing-state-pill ${
                        live.compliance_state === "RELEASED_COMPLETED"
                          ? "st-released"
                          : live.on_hold
                            ? "st-reminder"
                            : live.policy_tier === "full" || live.dpd >= 30
                              ? "st-restricted"
                              : "st-active"
                      }`}
                    >
                      {live.on_hold
                        ? "Dispute hold"
                        : live.balance === 0
                          ? live.compliance_state === "RELEASED_COMPLETED" ? "Paid · Device confirmed release" : "Paid · Release unconfirmed"
                          : live.compliance_state}
                    </span>
                  </div>
                  <strong>{money(live.balance)}</strong>
                  <small>
                    {live.customer_name} · {live.dpd} DPD · {live.method} {live.bps / 100}%
                    {live.enrollment_reference ? ` · Ref ${live.enrollment_reference}` : ""}
                  </small>
                </section>

                {live.release_receipt && <section className="panel">
                  <h2>Device release acknowledgment</h2>
                  <p>{live.shop_name} · {live.device_model} · {live.serial_tail}</p>
                  <p>Recorded {new Date(live.release_receipt.confirmed_at).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})} IST</p>
                  <p>Reference {live.release_receipt.reference}</p>
                  <p>This records the enrolled client's acknowledgment. Independent provider verification is unavailable.</p>
                  <button className="outline" onClick={()=>window.print()}>Print or save receipt</button>
                </section>}
                {live.upi_vpa && live.balance > 0 && (() => {
                  const uri = buildUpiUri(
                    live.upi_vpa,
                    live.shop_name,
                    live.balance,
                    live.agreement_id,
                  );
                  return (
                    <section className="panel">
                      <h2>Pay via Shop UPI</h2>
                      <p>
                        Payments are verified manually by {live.shop_name} (no live payment
                        gateway is integrated). Keep your UPI reference ID.
                      </p>
                      <div className="qr-layout">
                        <div className="qr-box">
                          <QrCodeSvg value={uri} size={172} label="Shop UPI payment QR code" />
                          <code>{live.upi_vpa}</code>
                        </div>
                        <div className="qr-instructions">
                          <a className="primary" href={uri}>
                            Open UPI app
                          </a>
                          <small>
                            After paying, share your UTR / reference ID with the shop to record
                            your receipt and trigger unlock if restricted.
                          </small>
                        </div>
                      </div>
                    </section>
                  );
                })()}

                <section className="panel">
                  <h2>Installment schedule</h2>
                  {live.schedule.map((x) => (
                    <p className="row" key={x.seq}>
                      <span>#{x.seq} · {date(x.day, true)}</span>
                      <b>{money(x.amount)}</b>
                    </p>
                  ))}
                </section>

                <section className="panel">
                  <h2>Recorded payments &amp; reversals</h2>
                  {!live.entries.length && <p>No payments recorded yet.</p>}
                  {live.entries.map((x) => (
                    <p className="row" key={x.reference}>
                      <span>
                        {date(x.day, true)} · {x.reference}
                        {x.mode ? ` · ${x.mode.toUpperCase()}` : ""}
                      </span>
                      <b>{money(x.amount)}</b>
                    </p>
                  ))}
                </section>

                {(live.shop_address || live.shop_phone || live.shop_maps_url) && (
                  <section className="panel">
                    <h2>Shop Support &amp; Location</h2>
                    {live.shop_address && <p>{live.shop_address}</p>}
                    <p>
                      {live.shop_phone ? `Support: ${live.shop_phone}` : ""}
                      {live.shop_maps_url && (
                        <>
                          {live.shop_phone ? " · " : ""}
                          <a href={live.shop_maps_url} target="_blank" rel="noreferrer">
                            Open in Google Maps
                          </a>
                        </>
                      )}
                    </p>
                  </section>
                )}

                {(live.gro_name || live.gro_phone || live.gro_email) && (
                  <section className="panel">
                    <h2>Grievance Redressal Officer (GRO)</h2>
                    <p>
                      {live.gro_name}
                      {live.gro_phone ? ` · ${live.gro_phone}` : ""}
                      {live.gro_email ? ` · ${live.gro_email}` : ""}
                    </p>
                  </section>
                )}
              </>
            )}
          </>
        ) : (
          <>
            <section className="panel">
              <h1>My statement</h1>
              <p>
                Offline demo viewer · Open a fictional statement exported from EMIGuard
                (<code>EMIGuard-demo-1</code>). This copy is unverified and does not connect to
                live shop records.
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
                  Unable to read the statement. Request a new export from the retailer.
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
                    For a correction, ask the retailer to open a dispute for agreement{" "}
                    {data.agreement}.
                  </p>
                  <button className="outline" onClick={() => set(undefined)}>
                    Close statement
                  </button>
                </section>
              </>
            )}
          </>
        )}
      </article>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<Portal />);
