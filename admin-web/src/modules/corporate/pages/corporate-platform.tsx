import { useEffect, useState, type FormEvent } from "react";
import { Building2, ChevronLeft, ChevronRight, Settings2 } from "lucide-react";
import {
  AlertBanner,
  Badge,
  Button,
  DataView,
  Dialog,
  ErrorState,
  LoadingIndicator,
  SectionHeader,
  StatusBadge,
} from "../../../design-system";
import type { connect } from "../../../shared/lib/hosted";

const METRICS = [
  ["registered_companies", "Registered companies"],
  ["active_companies", "Active companies"],
  ["suspended_companies", "Suspended companies"],
  ["pending_applications", "Pending applications"],
  ["allocated_seats", "Allocated seats"],
  ["enrolled_devices", "Enrolled devices"],
  ["reserved_seats", "Reserved seats"],
  ["upcoming_expirations", "Expiring allocations"],
] as const;

type Company = { company_id: string; name: string; state: string };

function metricTone(key: string, value: number): string | undefined {
  if (key === "suspended_companies" && value > 0) return "danger";
  if (
    (key === "pending_applications" || key === "upcoming_expirations") &&
    value > 0
  ) {
    return "warning";
  }
  if (key === "active_companies" && value > 0) return "success";
  return undefined;
}

export function CorporatePlatform({
  client,
  revision,
}: {
  client: NonNullable<ReturnType<typeof connect>>;
  revision: string;
}) {
  const [totals, setTotals] = useState<Record<string, number> | null>(null);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [readError, setReadError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [selectedCompanyId, setSelectedCompanyId] = useState<string | null>(null);
  const selectedCompany = companies.find((company) => company.company_id === selectedCompanyId);
  const openCompany = (company: Company) => { setError(""); setNotice(""); setSelectedCompanyId(company.company_id); };
  const closeCompany = () => { if (!busy) setSelectedCompanyId(null); };
  const companyStatus = (company: Company) => company.state === "active" ? "Active" : company.state === "suspended" ? "Suspended" : "Pending";

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      setReadError(false);
      try {
        const [summary, rows] = await Promise.all([
          client.rpc("corporate_platform_overview").abortSignal(controller.signal),
          client
            .rpc("corporate_platform_companies", { p_after: cursor })
            .abortSignal(controller.signal),
        ]);
        if (controller.signal.aborted) return;
        if (summary.error || rows.error) {
          throw Error("Platform data unavailable");
        }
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
    const nextState = company.state === "active" ? "suspended" : "active";
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await client.rpc("corporate_set_company_admin_state", {
        p_company: company.company_id,
        p_state: nextState,
        p_reason: fields.get("reason"),
      });
      if (result.error) throw result.error;
      setNotice(
        nextState === "suspended"
          ? `${company.name} access suspended.`
          : `${company.name} access reactivated.`,
      );
      setRefresh((value) => value + 1);
    } catch {
      setError("Could not update company access.");
    } finally {
      setBusy(false);
    }
  }

  async function allocateSeats(
    event: FormEvent<HTMLFormElement>,
    company: Company,
  ) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const seats = Number(fields.get("seats") || 0);
    const days = Number(fields.get("days") || 365);
    const expires = new Date(Date.now() + days * 86400000).toISOString();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await client.rpc("corporate_allocate_licenses", {
        p_company: company.company_id,
        p_seats: seats,
        p_expires_at: expires,
        p_reason: String(fields.get("reason") || "Platform seat allocation"),
      });
      if (result.error) throw result.error;
      setNotice(`Allocated ${seats} seats to ${company.name} for ${days} days.`);
      setRefresh((value) => value + 1);
    } catch {
      setError("Could not allocate license seats.");
    } finally {
      setBusy(false);
    }
  }

  async function updateProducts(
    event: FormEvent<HTMLFormElement>,
    company: Company,
  ) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await client.rpc("corporate_set_product_access", {
        p_company: company.company_id,
        p_salesteam: fields.get("salesteam") === "on",
        p_safety_guard: fields.get("safety_guard") === "on",
        p_reason: String(
          fields.get("reason") || "Platform product entitlement update",
        ),
      });
      if (result.error) throw result.error;
      setNotice(`Product entitlements updated for ${company.name}.`);
      setRefresh((value) => value + 1);
    } catch {
      setError("Could not update product entitlements.");
    } finally {
      setBusy(false);
    }
  }

  function renderCompanyForms(company: Company) {
    return (
      <div className="sa-company-card-forms">
        {company.state === "active" && (
          <>
            <form
              className="sa-inline-form"
              onSubmit={(event) => void allocateSeats(event, company)}
            >
              <div className="sa-manage-section-heading">
                <h3>License allocation</h3>
                <p>Add seats with an expiry date and an audit reason.</p>
              </div>
              <label className="sa-field-compact">
                Seats
                <input
                  className="ds-input ds-numeric"
                  name="seats"
                  type="number"
                  min={1}
                  max={100000}
                  defaultValue={10}
                  required
                />
              </label>
              <label className="sa-field-compact">
                Days
                <input
                  className="ds-input ds-numeric"
                  name="days"
                  type="number"
                  min={1}
                  max={3650}
                  defaultValue={365}
                  required
                />
              </label>
              <label className="sa-field-reason">
                Reason
                <input
                  className="ds-input"
                  name="reason"
                  minLength={5}
                  maxLength={500}
                  defaultValue="Initial license allocation"
                  required
                />
              </label>
              <Button type="submit" variant="primary" size="sm" loading={busy}>
                Allocate seats
              </Button>
            </form>

            <form
              className="sa-inline-form"
              onSubmit={(event) => void updateProducts(event, company)}
            >
              <div className="sa-manage-section-heading">
                <h3>Product access</h3>
                <p>Choose the desired entitlements before saving. Current per-product values are not shown.</p>
              </div>
              <div className="sa-product-toggles">
                <label className="ds-chip-option sa-product-toggle">
                  <input name="salesteam" type="checkbox" defaultChecked />
                  <span>SalesTeam</span>
                </label>
                <label className="ds-chip-option sa-product-toggle">
                  <input name="safety_guard" type="checkbox" defaultChecked />
                  <span>Safety Guard</span>
                </label>
                <Badge tone="neutral">Family Guard: Deferred</Badge>
              </div>
              <input
                name="reason"
                type="hidden"
                value="Platform product update"
              />
              <Button type="submit" variant="outline" size="sm" disabled={busy}>
                Save products
              </Button>
            </form>
          </>
        )}

        {company.state !== "pending" && (
          <form
            className="sa-inline-form"
            onSubmit={(event) => void change(event, company)}
          >
            <div className="sa-manage-section-heading">
              <h3>Company access</h3>
              <p>Suspension blocks workspace access and new enrollments. Existing device access stays in place.</p>
            </div>
            <label className="sa-field-reason">
              Access change reason
              <input
                className="ds-input"
                name="reason"
                minLength={5}
                maxLength={500}
                placeholder="Audit reason (min 5 characters)"
                required
              />
            </label>
            <Button
              type="submit"
              variant={company.state === "active" ? "danger" : "outline"}
              size="sm"
              disabled={busy}
            >
              {company.state === "active"
                ? "Suspend access"
                : "Reactivate access"}
            </Button>
          </form>
        )}
      </div>
    );
  }

  if (readError) {
    return (
      <ErrorState
        title="Could not load platform data"
        description="Check your connection and platform access."
        onRetry={() => setRefresh((value) => value + 1)}
      />
    );
  }

  if (!totals) {
    return <LoadingIndicator label="Loading platform overview…" />;
  }

  return (
    <section className="u-stack-md">
      <div className="u-stack-sm">
        <SectionHeader title="Platform overview" />
        <div className="platform-overview">
          <dl className="sa-metrics-grid" aria-label="Platform metrics" tabIndex={0}>
            {METRICS.map(([key, label]) => {
              const val = Number(totals[key] ?? 0);
              return (
                <div
                  className="platform-metric"
                  data-tone={metricTone(key, val)}
                  key={key}
                >
                  <dt>{label}</dt>
                  <dd className="ds-numeric">{val.toLocaleString("en-IN")}</dd>
                </div>
              );
            })}
          </dl>
        </div>
      </div>

      {!selectedCompany && error && <AlertBanner tone="danger">{error}</AlertBanner>}
      {!selectedCompany && notice && <AlertBanner tone="success">{notice}</AlertBanner>}

      <div className="u-stack-sm">
        <SectionHeader
          title="Companies"
          description="Select a company to manage its licenses, products and access."
        />
        <DataView
          className="sa-company-directory"
          items={companies}
          storageKey="super-admin-companies"
          defaultView="grid"
          keyExtractor={(company) => company.company_id + company.state}
          emptyTitle="No registered companies"
          toolbar={
            <span className="ds-caption ds-numeric">
              {companies.length}{" "}
              {companies.length === 1 ? "company" : "companies"}
            </span>
          }
          renderCard={(company) => (
            <button type="button" className="sa-company-tile" data-state={company.state}
              onClick={() => openCompany(company)} aria-label={`Manage company ${company.name}`}>
              <span className="sa-company-gradient">
                <span className="sa-company-gradient-label">Company access</span>
                <StatusBadge status={companyStatus(company)} />
              </span>
              <span className="sa-company-inset">
                <span className="sa-company-avatar"><Building2 size={22} aria-hidden="true" /></span>
                <span className="sa-company-identity">
                  <strong>{company.name}</strong>
                  <small className="ds-mono">ID · {company.company_id.slice(0, 8)}</small>
                  <span className="sa-company-capabilities">
                    {company.state === "active" ? "Licenses · Products · Access" : company.state === "pending" ? "Pending registration" : "Access management"}
                  </span>
                </span>
                <ChevronRight size={16} aria-hidden="true" className="sa-company-arrow" />
              </span>
              <span className="sa-company-manage"><Settings2 size={15} aria-hidden="true" /> Manage company</span>
            </button>
          )}
          renderTable={(rows) => (
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    <th>Company</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((company) => (
                    <tr key={company.company_id + company.state}>
                      <td>
                        <strong>{company.name}</strong>
                        <div className="ds-caption ds-mono">
                          {company.company_id.slice(0, 8)}
                        </div>
                      </td>
                      <td>
                        <StatusBadge
                          status={
                            company.state === "active"
                              ? "Active"
                              : company.state === "suspended"
                                ? "Suspended"
                                : "Pending"
                          }
                          label={company.state}
                        />
                      </td>
                      <td><Button variant="outline" size="sm" onClick={() => openCompany(company)} aria-label={`Manage company ${company.name}`}>Manage company</Button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        />
      </div>

      {selectedCompany && (
        <Dialog open={true} onClose={closeCompany} busy={busy} size="lg"
          className="sa-company-management-dialog"
          title={`Manage ${selectedCompany.name}`}
          subtitle={`Company ID · ${selectedCompany.company_id.slice(0, 8)}`}>
          <div className="sa-manage-status"><StatusBadge status={companyStatus(selectedCompany)} /></div>
          {error && <AlertBanner tone="danger">{error}</AlertBanner>}
          {notice && <AlertBanner tone="success">{notice}</AlertBanner>}
          {selectedCompany.state === "pending" ? <p className="ds-caption">Registration must be approved before management options become available.</p> : renderCompanyForms(selectedCompany)}
        </Dialog>
      )}

      {(cursor || companies.length === 50) && (
        <div className="provider-actions">
          {cursor && (
            <Button
              variant="outline"
              size="sm"
              leftIcon={<ChevronLeft size={14} />}
              onClick={() => setCursor(null)}
            >
              First page
            </Button>
          )}
          {companies.length === 50 && (
            <Button
              variant="outline"
              size="sm"
              rightIcon={<ChevronRight size={14} />}
              onClick={() => setCursor(companies.at(-1)!.company_id)}
            >
              Next page
            </Button>
          )}
        </div>
      )}
    </section>
  );
}