import { useEffect, useState, type FormEvent } from "react";
import { Building2 } from "lucide-react";
import { DataView, EntityCard, ErrorState, LoadingIndicator, SectionHeader, StatusBadge } from "../../../design-system";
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
  const [readError, setReadError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      setReadError(false);
      try {
        const [summary, rows] = await Promise.all([
          client.rpc("corporate_platform_overview").abortSignal(controller.signal),
          client.rpc("corporate_platform_companies", { p_after: cursor }).abortSignal(controller.signal),
        ]);
        if (controller.signal.aborted) return;
        if (summary.error || rows.error) throw Error("Platform data unavailable");
        setTotals(summary.data);
        setCompanies(rows.data ?? []);
      } catch {
        if (!controller.signal.aborted) setReadError(true);
      }
    })();
    return () => controller.abort();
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
  async function updateProducts(event: FormEvent<HTMLFormElement>, company: Company) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const result = await client.rpc("corporate_set_product_access", {
        p_company: company.company_id,
        p_salesteam: fields.get("salesteam") === "on",
        p_safety_guard: fields.get("safety_guard") === "on",
        p_reason: String(fields.get("reason") || "Platform product entitlement update"),
      });
      if (result.error) throw result.error;
      setRefresh(value => value + 1);
    } catch { setError("Could not update product entitlements."); }
    finally { setBusy(false); }
  }

  function renderCompanyForms(company: Company) {
    return (
      <div className="sa-company-card-forms">
        {company.state === "active" && (
          <>
            <form className="sa-inline-form" onSubmit={event => void allocateSeats(event, company)}>
              <label className="sa-field-compact">
                Seats
                <input name="seats" type="number" min={1} max={100000} defaultValue={10} required />
              </label>
              <label className="sa-field-compact">
                Days
                <input name="days" type="number" min={1} max={3650} defaultValue={365} required />
              </label>
              <label className="sa-field-reason">
                Reason
                <input name="reason" minLength={5} maxLength={500} defaultValue="Initial license allocation" required />
              </label>
              <button className="primary" disabled={busy}>Allocate seats</button>
            </form>
            <form className="sa-inline-form" onSubmit={event => void updateProducts(event, company)}>
              <label className="sa-field-compact">
                <input name="salesteam" type="checkbox" defaultChecked /> SalesTeam
              </label>
              <label className="sa-field-compact">
                <input name="safety_guard" type="checkbox" defaultChecked /> Safety Guard
              </label>
              <span className="location-empty-note">Family Guard: Deferred</span>
              <input name="reason" type="hidden" value="Platform product update" />
              <button className="outline" disabled={busy}>Save products</button>
            </form>
          </>
        )}
        {company.state !== "pending" && (
          <form className="sa-inline-form" onSubmit={event => void change(event, company)}>
            <label className="sa-field-reason">
              Access change reason
              <input name="reason" minLength={5} maxLength={500} required />
            </label>
            <button className="outline" disabled={busy}>
              {company.state === "active" ? "Suspend access" : "Reactivate access"}
            </button>
          </form>
        )}
      </div>
    );
  }

  if (readError) return <ErrorState title="Could not load platform data" description="Check your connection and platform access." onRetry={() => setRefresh(value => value + 1)} />;
  if (!totals) return <LoadingIndicator label="Loading platform overview…" />;
  return (
    <section className="platform-overview u-stack-md">
      <div>
        <SectionHeader title="Platform overview" />
        <dl className="sa-metrics-grid">
          {metrics.map(([key, label]) => (
            <div className="platform-metric" key={key}>
              <dt>{label}</dt>
              <dd className="ds-numeric">{totals[key]}</dd>
            </div>
          ))}
        </dl>
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="u-stack-sm">
        <SectionHeader title="Companies" description="Suspension blocks workspace access and new enrollments. Existing device access stays in place." />
        <DataView
          items={companies}
          storageKey="super-admin-companies"
          defaultView="grid"
          keyExtractor={company => company.company_id + company.state}
          emptyTitle="No registered companies"
          toolbar={
            <span className="dm-row-subtitle">
              {companies.length} {companies.length === 1 ? "company" : "companies"}
            </span>
          }
          renderCard={company => (
            <EntityCard
              title={company.name}
              subtitle={`ID · ${company.company_id.slice(0, 8)}`}
              avatar={<Building2 size={18} aria-hidden="true" />}
              status={company.state === "active" ? "Active" : company.state === "suspended" ? "Overdue" : "Pending"}
              statusLabel={company.state}
              body={renderCompanyForms(company)}
            />
          )}
          renderTable={rows => (
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    <th>Company</th>
                    <th>Status</th>
                    <th>License &amp; access controls</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(company => (
                    <tr key={company.company_id + company.state}>
                      <td><strong>{company.name}</strong></td>
                      <td>
                        <StatusBadge
                          status={company.state === "active" ? "Active" : company.state === "suspended" ? "Overdue" : "Pending"}
                          label={company.state}
                        />
                      </td>
                      <td>{renderCompanyForms(company)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        />
      </div>
      {(cursor || companies.length === 50) && (
        <div className="provider-actions">
          {cursor && <button className="outline" onClick={() => setCursor(null)}>First page</button>}
          {companies.length === 50 && <button className="outline" onClick={() => setCursor(companies.at(-1)!.company_id)}>Next page</button>}
        </div>
      )}
    </section>
  );
}
