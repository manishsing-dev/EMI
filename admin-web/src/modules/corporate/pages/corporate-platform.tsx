import { useEffect, useState, type FormEvent } from "react";
import type { connect } from "../../../shared/lib/hosted";

const metrics = [
  ["registered_companies", "Registered companies"], ["active_companies", "Active companies"],
  ["suspended_companies", "Suspended companies"], ["pending_applications", "Pending applications"],
  ["allocated_seats", "Allocated seats"], ["enrolled_devices", "Enrolled devices"],
  ["reserved_seats", "Reserved seats"], ["upcoming_expirations", "Expiring allocations"],
] as const;
type Company = { company_id: string; name: string; state: string };

export function CorporatePlatform({ client, revision }: {
  client: NonNullable<ReturnType<typeof connect>>;
  revision: string;
}) {
  const [totals, setTotals] = useState<Record<string, number> | null>(null);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let current = true;
    void (async () => {
      const [summary, rows] = await Promise.all([
        client.rpc("corporate_platform_overview"),
        client.rpc("corporate_platform_companies", { p_after: cursor }),
      ]);
      if (!current) return;
      if (summary.error || rows.error) {
        setTotals(null);
        setCompanies([]);
      } else {
        setTotals(summary.data);
        setCompanies(rows.data);
      }
    })();
    return () => { current = false; };
  }, [client, revision, cursor, refresh]);

  async function change(event: FormEvent<HTMLFormElement>, company: Company) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const result = await client.rpc("corporate_set_company_admin_state", {
        p_company: company.company_id, p_state: company.state === "active" ? "suspended" : "active",
        p_reason: fields.get("reason"),
      });
      if (result.error) throw result.error;
      setRefresh(value => value + 1);
    } catch { setError("Could not update company access."); }
    finally { setBusy(false); }
  }
  async function allocateSeats(event: FormEvent<HTMLFormElement>, company: Company) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const seats = Number(fields.get("seats") || 0);
    const days = Number(fields.get("days") || 365);
    const expires = new Date(Date.now() + days * 86400000).toISOString();
    setBusy(true);
    setError("");
    try {
      const result = await client.rpc("corporate_allocate_licenses", {
        p_company: company.company_id,
        p_seats: seats,
        p_expires_at: expires,
        p_reason: String(fields.get("reason") || "Platform seat allocation"),
      });
      if (result.error) throw result.error;
      setRefresh(value => value + 1);
    } catch { setError("Could not allocate license seats."); }
    finally { setBusy(false); }
  }
  if (!totals) return null;
  return <section className="panel">
    <h2>Platform overview</h2>
    <dl className="corporate-metrics">{metrics.map(([key,label]) =>
      <div key={key}><dt>{label}</dt><dd>{totals[key]}</dd></div>)}</dl>
    {error && <p role="alert">{error}</p>}
    <h2>Companies</h2>
    <p>Administrative suspension blocks company workspace access and new enrollments. Existing device access stays in place.</p>
    {companies.map(company => <article key={company.company_id + company.state}>
      <h3>{company.name}</h3>
      <p>{company.state}</p>
      {company.state === "active" && <form onSubmit={event => void allocateSeats(event, company)} style={{ marginBottom: 8 }}>
        <label>Seats <input name="seats" type="number" min={1} max={100000} defaultValue={10} required /></label>
        <label>Days <input name="days" type="number" min={1} max={3650} defaultValue={365} required /></label>
        <label>Reason <input name="reason" minLength={5} maxLength={500} defaultValue="Initial license allocation" required /></label>
        <button className="primary" disabled={busy}>Allocate seats</button>
      </form>}
      {company.state !== "pending" && <form onSubmit={event => void change(event, company)}>
        <label>Access change reason <input name="reason" minLength={5} maxLength={500} required /></label>
        <button disabled={busy}>{company.state === "active" ? "Suspend company admin access" : "Reactivate company admin access"}</button>
      </form>}
    </article>)}
    {cursor && <button onClick={() => setCursor(null)}>First page</button>}
    {companies.length === 50 && <button onClick={() => setCursor(companies.at(-1)!.company_id)}>Next page</button>}
  </section>;
}
