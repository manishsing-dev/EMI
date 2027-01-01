import { useState, type FormEvent } from "react";
import { Building2, ChevronLeft, ChevronRight, Settings2 } from "lucide-react";
import {
  AlertBanner,
  Button,
  DataView,
  Dialog,
  ErrorState,
  LoadingIndicator,
  SectionHeader,
  StatusBadge,
} from "../../../design-system";
import type { connect } from "../../../shared/lib/hosted";

import {
  PLATFORM_METRICS as METRICS,
  PLATFORM_COMPANY_PAGE_SIZE,
  type PlatformCompany as Company,
} from "../lib/platform-overview";
import { usePlatformOverview } from "../lib/use-platform-overview";
import { CompanyManagementForms } from "../components/CompanyManagementForms";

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

const clientKeys = new WeakMap<object, number>();
let nextClientKey = 0;
export function CorporatePlatform(props: {
  client: NonNullable<ReturnType<typeof connect>>;
  revision: string;
}) {
  let key = clientKeys.get(props.client);
  if (key === undefined) {
    key = ++nextClientKey;
    clientKeys.set(props.client, key);
  }
  return <PlatformOverview key={key + ":" + props.revision} {...props} />;
}

function PlatformOverview({
  client,
  revision,
}: {
  client: NonNullable<ReturnType<typeof connect>>;
  revision: string;
}) {
  const [cursorStack, setCursorStack] = useState<(string | null)[]>([null]);
  const cursor = cursorStack.at(-1) ?? null;
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const read = usePlatformOverview(client, revision, cursor, refresh);
  const companies = read.status === "ready" ? read.companies : [];
  const [selectedCompanyId, setSelectedCompanyId] = useState<string | null>(
    null,
  );
  const selectedCompany = companies.find(
    (company) => company.company_id === selectedCompanyId,
  );
  const openCompany = (company: Company) => {
    setError("");
    setNotice("");
    setSelectedCompanyId(company.company_id);
  };
  const closeCompany = () => {
    if (!busy) setSelectedCompanyId(null);
  };
  const companyStatus = (company: Company) =>
    company.state === "active"
      ? "Active"
      : company.state === "suspended"
        ? "Suspended"
        : "Pending";
  const navigatePage = (next: (string | null)[]) => {
    if (busy) return;
    setSelectedCompanyId(null);
    setError("");
    setNotice("");
    setCursorStack(next);
  };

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
      setNotice(
        `Allocated ${seats} seats to ${company.name} for ${days} days.`,
      );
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

  if (read.status === "error") {
    return (
      <ErrorState
        title="Could not load platform data"
        description="Check your connection and platform access."
        onRetry={() => setRefresh((value) => value + 1)}
      />
    );
  }

  if (read.status !== "ready") {
    return <LoadingIndicator label="Loading platform overview…" />;
  }

  return (
    <section className="u-stack-md">
      <div className="u-stack-sm">
        <SectionHeader title="Platform overview" />
        <div className="provider-actions">
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => {
              setSelectedCompanyId(null);
              setError("");
              setNotice("");
              setRefresh((value) => value + 1);
            }}
          >
            Refresh platform data
          </Button>
        </div>
        <div className="platform-overview">
          <dl
            className="sa-metrics-grid"
            aria-label="Platform metrics"
            tabIndex={0}
          >
            {METRICS.map(([key, label]) => {
              const val = read.totals[key];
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

      {!selectedCompany && error && (
        <AlertBanner tone="danger">{error}</AlertBanner>
      )}
      {!selectedCompany && notice && (
        <AlertBanner tone="success">{notice}</AlertBanner>
      )}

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
          emptyTitle={
            cursor
              ? "No more companies on this page"
              : "No registered companies"
          }
          toolbar={
            <span className="ds-caption ds-numeric">
              {companies.length}{" "}
              {companies.length === 1 ? "company" : "companies"} on this page
            </span>
          }
          renderCard={(company) => (
            <button
              type="button"
              className="sa-company-tile"
              data-state={company.state}
              onClick={() => openCompany(company)}
              aria-label={`Manage company ${company.name}`}
            >
              <span className="sa-company-gradient">
                <span className="sa-company-gradient-label">
                  Company access
                </span>
                <StatusBadge status={companyStatus(company)} />
              </span>
              <span className="sa-company-inset">
                <span className="sa-company-avatar">
                  <Building2 size={22} aria-hidden="true" />
                </span>
                <span className="sa-company-identity">
                  <strong>{company.name}</strong>
                  <small className="ds-mono">
                    ID · {company.company_id.slice(0, 8)}
                  </small>
                  <span className="sa-company-capabilities">
                    {company.state === "active"
                      ? "Licenses · Products · Access"
                      : company.state === "pending"
                        ? "Pending registration"
                        : "Access management"}
                  </span>
                </span>
                <ChevronRight
                  size={16}
                  aria-hidden="true"
                  className="sa-company-arrow"
                />
              </span>
              <span className="sa-company-manage">
                <Settings2 size={15} aria-hidden="true" /> Manage company
              </span>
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
                      <td>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => openCompany(company)}
                          aria-label={`Manage company ${company.name}`}
                        >
                          Manage company
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        />
      </div>

      {selectedCompany && (
        <Dialog
          open={true}
          onClose={closeCompany}
          busy={busy}
          size="lg"
          className="sa-company-management-dialog"
          title={`Manage ${selectedCompany.name}`}
          subtitle={`Company ID · ${selectedCompany.company_id.slice(0, 8)}`}
        >
          <div className="sa-manage-status">
            <StatusBadge status={companyStatus(selectedCompany)} />
          </div>
          {error && <AlertBanner tone="danger">{error}</AlertBanner>}
          {notice && <AlertBanner tone="success">{notice}</AlertBanner>}
          {selectedCompany.state === "pending" ? (
            <p className="ds-caption">
              Registration must be approved before management options become
              available.
            </p>
          ) : (
            <CompanyManagementForms
              key={selectedCompany.company_id + selectedCompany.state}
              company={selectedCompany}
              busy={busy}
              allocateSeats={allocateSeats}
              updateProducts={updateProducts}
              change={change}
            />
          )}
        </Dialog>
      )}

      {(cursor || companies.length === PLATFORM_COMPANY_PAGE_SIZE) && (
        <div className="provider-actions">
          {cursor && (
            <Button
              variant="outline"
              size="sm"
              leftIcon={<ChevronLeft size={14} />}
              disabled={busy}
              onClick={() => navigatePage([null])}
            >
              First page
            </Button>
          )}
          {cursor && (
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => navigatePage(cursorStack.slice(0, -1))}
            >
              Previous page
            </Button>
          )}
          {companies.length === PLATFORM_COMPANY_PAGE_SIZE && (
            <Button
              variant="outline"
              size="sm"
              rightIcon={<ChevronRight size={14} />}
              disabled={busy}
              onClick={() =>
                navigatePage([...cursorStack, companies.at(-1)!.company_id])
              }
            >
              Next page
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
