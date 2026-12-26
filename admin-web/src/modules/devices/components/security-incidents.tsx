import "../pages/device-operations.scss";
import { useEffect, useState } from "react";

type Kind = "lost" | "stolen" | "recovered";
type Incident = { id: string; kind: Kind; reason: string; created_at: string };
export type IncidentApi = (loan: string, kind?: Kind, reason?: string) => Promise<Incident[]>;

export function SaleSecurityIncidents({ loan, api }: { loan: string; api: IncidentApi }) {
  const [history, setHistory] = useState<Incident[]>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [kind, setKind] = useState<Kind>("lost");
  const [reason, setReason] = useState("");
  useEffect(() => {
    let active = true;
    api(loan).then((rows) => { if (active) setHistory(rows); })
      .catch((e: Error) => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [loan, api]);
  const open = history?.[0] && history[0].kind !== "recovered";
  const save = async () => {
    setBusy(true);
    setError("");
    try {
      setHistory(await api(loan, open ? "recovered" : kind, reason));
      setReason("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save the report");
    } finally {
      setBusy(false);
    }
  };
  return (
    <details className="enrollment-tools">
      <summary>Security incidents {open ? `· Reported ${history?.[0].kind}` : ""}</summary>
      <p>Record a customer report or recovery. Reports do not send device commands.</p>
      {error && <p role="alert">{error}</p>}
      {!history && !error && <p role="status">Loading incident history…</p>}
      {history && (
        <div>
          {!open && <label>Incident type
            <select value={kind} onChange={(e) => setKind(e.target.value === "stolen" ? "stolen" : "lost")}>
              <option value="lost">Lost</option>
              <option value="stolen">Stolen</option>
            </select>
          </label>}
          <label>{open ? "Recovery details" : "Customer report summary"}
            <textarea minLength={5} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
          </label>
          <button type="button" onClick={save} className="primary" disabled={busy || reason.trim().length < 5}>
            {busy ? "Saving…" : open ? "Record recovery" : "File report"}
          </button>
          <ul>{history.map((entry) => <li key={entry.id}>
            <strong>{entry.kind}</strong> · {new Date(entry.created_at).toLocaleString()} · {entry.reason}
          </li>)}</ul>
        </div>
      )}
    </details>
  );
}

type IndexEntry = Pick<Incident, "id" | "kind" | "created_at"> & { loan: string };
export type IncidentIndexApi = (kind: string, sale: string, offset: number) => Promise<IndexEntry[]>;

export function SecurityIncidentIndex({ api, loans, revision, openSale }: {
  api: IncidentIndexApi;
  loans: import("../../../shared/types/model").Row[];
  revision: number;
  openSale: (loan: import("../../../shared/types/model").Row) => void;
}) {
  const [kind, setKind] = useState("");
  const [sale, setSale] = useState("");
  const [offset, setOffset] = useState(0);
  const [rows, setRows] = useState<IndexEntry[]>();
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    setError("");
    setRows(undefined);
    api(kind, sale, offset).then((data) => { if (active) setRows(data); })
      .catch((e: Error) => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [api, kind, sale, offset, revision, retry]);

  const bySale = new Map(loans.map((loan) => [loan.id, loan]));
  return (
    <section className="agreement-modal security-incident-index" aria-label="Security incident register">
      <div className="security-incident-filters">
        <label>Status
          <select value={kind} onChange={(e) => { setKind(e.target.value); setOffset(0); }}>
            <option value="">All statuses</option>
            <option value="lost">Reported lost</option>
            <option value="stolen">Reported stolen</option>
            <option value="recovered">Recovery recorded</option>
          </select>
        </label>
        <label>Find by sale
          <select value={sale} onChange={(e) => { setSale(e.target.value); setOffset(0); }}>
            <option value="">All sales</option>
            {loans.map((loan) => <option key={loan.id} value={loan.id}>{loan.name} · {loan.model} · {loan.id.slice(0, 8)}</option>)}
          </select>
        </label>
      </div>
      {error && <p role="alert">{error} <button onClick={() => setRetry(retry + 1)}>Retry</button></p>}
      {!rows && !error && <p role="status">Loading security incidents…</p>}
      {rows?.length === 0 && <p className="empty">No incidents match these filters.</p>}
      {!!rows?.length && <div className="scroll device-operations-table"><table>
        <thead><tr><th>Sale</th><th>Reported status</th><th>Last report</th><th>Action</th></tr></thead>
        <tbody>{rows.slice(0, 20).map((entry) => {
          const loan = bySale.get(entry.loan);
          return <tr key={entry.id}>
            <td data-label="Sale">{loan ? <>{loan.name} · {loan.model}</> : entry.loan.slice(0, 8)}</td>
            <td data-label="Reported status">{entry.kind === "recovered" ? "Recovery recorded" : `Reported ${entry.kind}`}</td>
            <td data-label="Last report">{new Date(entry.created_at).toLocaleString()}</td>
            <td data-label="Action">{loan ? <button className="link" onClick={() => openSale(loan)}>Open sale</button> : "Sale unavailable"}</td>
          </tr>;
        })}</tbody>
      </table></div>}
      <div className="row">
        <button className="outline" disabled={!rows || offset === 0} onClick={() => setOffset(offset - 20)}>Previous</button>
        <span>Page {offset / 20 + 1}</span>
        <button className="outline" disabled={!rows || rows.length < 21} onClick={() => setOffset(offset + 20)}>Next</button>
      </div>
    </section>
  );
}
