import { useEffect, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  RefreshCw,
} from "lucide-react";
import {
  AlertBanner,
  Badge,
  Button,
  EmptyState,
  LoadingIndicator,
  StatusBadge,
} from "../../../design-system";
import type { connect } from "../../../shared/lib/hosted";
import { downloadCorporateCsv } from "./corporate-setup";

type Props = {
  client: NonNullable<ReturnType<typeof connect>>;
  company: string;
};

type Allocation = {
  id: string;
  term: string;
  seats: number;
  expires_at: string;
  revision: number;
  reason: string;
};

type Compliance = {
  asset_tag: string;
  device_name: string;
  enrollment: string;
  policy_version: number | null;
  provider_status: string;
  observed_at: string | null;
  notice_version: number | null;
  acknowledgement: string;
};

export function AllocationEditor({ client, company }: Props) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<Allocation[]>([]);
  const [after, setAfter] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    let current = true;
    setBusy(true);
    void (async () => {
      const result = await client.rpc("corporate_allocation_page", {
        p_company: company,
        p_after: after,
      });
      if (!current) return;
      setRows(result.data ?? []);
      if (result.error) setMessage("Could not load allocations.");
      setBusy(false);
    })();
    return () => {
      current = false;
    };
  }, [company, client, open, after, revision]);

  return (
    <details onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Renew or adjust licenses</summary>
      <div className="u-stack-sm">
        {message && <AlertBanner tone="info">{message}</AlertBanner>}
        {busy && <LoadingIndicator label="Updating allocations…" />}
        {!busy && !rows.length && (
          <p className="ds-caption u-m-0">No allocations on this page.</p>
        )}
        {rows.slice(0, 20).map((row) => (
          <form
            key={row.id + row.revision}
            className="corp-subcard"
            onSubmit={async (event) => {
              event.preventDefault();
              const fields = new FormData(event.currentTarget);
              setBusy(true);
              const result = await client.rpc("corporate_update_allocation", {
                p_company: company,
                p_id: row.id,
                p_revision: row.revision,
                p_seats: Number(fields.get("count")),
                p_extend: Number(fields.get("months")),
                p_reason: fields.get("explanation"),
              });
              setMessage(
                !result.error
                  ? "Allocation updated."
                  : result.error.code === "40001"
                    ? "This allocation changed. Review the latest values before retrying."
                    : "Change unavailable. Check current usage, expiration, and requested seats.",
              );
              setRevision((n) => n + 1);
            }}
          >
            <div className="u-flex-between">
              <strong className="ds-numeric">
                {row.seats.toLocaleString("en-IN")} seats · {row.term}
              </strong>
              <span className="ds-caption ds-numeric">
                Expires {new Date(row.expires_at).toLocaleString("en-IN")}
              </span>
            </div>
            <small className="ds-caption">Latest reason: {row.reason}</small>
            <div className="sa-review-grid">
              <label>
                New capacity
                <input
                  className="ds-input ds-numeric"
                  name="count"
                  type="number"
                  required
                  min={1}
                  max={100000}
                  defaultValue={row.seats}
                />
              </label>
              <label>
                Extension
                <select className="ds-select" name="months">
                  <option value="0">Keep expiry</option>
                  <option value="1">Add one month</option>
                  <option value="12">Add one year</option>
                </select>
              </label>
              <label>
                Change justification
                <input
                  className="ds-input"
                  name="explanation"
                  required
                  minLength={5}
                  maxLength={500}
                />
              </label>
              <Button type="submit" variant="primary" size="sm" loading={busy}>
                Apply change
              </Button>
            </div>
          </form>
        ))}

        {(after || rows.length > 20) && (
          <div className="provider-actions">
            {after && (
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                leftIcon={<ChevronLeft size={14} />}
                onClick={() => setAfter(null)}
              >
                First allocations
              </Button>
            )}
            {rows.length > 20 && (
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                rightIcon={<ChevronRight size={14} />}
                onClick={() => setAfter(rows[19].id)}
              >
                Next allocations
              </Button>
            )}
          </div>
        )}
      </div>
    </details>
  );
}

export function ComplianceReport({
  client,
  company,
  revision,
}: Props & { revision: number }) {
  const [open, setOpen] = useState(false);
  const [after, setAfter] = useState<string | null>(null);
  const [exceptions, setExceptions] = useState(false);
  const [rows, setRows] = useState<Compliance[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    if (!open) return;
    let current = true;
    setRows(null);
    setFailed(false);
    void (async () => {
      const result = await client.rpc("corporate_compliance_page", {
        p_company: company,
        p_after: after,
        p_exceptions: exceptions,
      });
      if (!current) return;
      setFailed(!!result.error);
      setRows(result.data);
    })();
    return () => {
      current = false;
    };
  }, [client, company, after, exceptions, open, revision, refresh]);

  const page = rows?.slice(0, 50) ?? [];

  return (
    <details
      id="company-compliance"
      className="panel"
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary>Compliance report</summary>
      <div className="u-stack-sm">
        <p className="ds-caption u-m-0">
          Provider observations reflect the latest published policy. An
          unconfirmed policy has no matching device receipt.
        </p>

        <div className="u-flex-between">
          <label className="ds-check">
            <input
              type="checkbox"
              checked={exceptions}
              onChange={(e) => {
                setAfter(null);
                setExceptions(e.target.checked);
              }}
            />
            <span>Only exceptions</span>
          </label>
          <div className="mdm-row">
            <Button
              variant="outline"
              size="sm"
              leftIcon={<RefreshCw size={14} />}
              onClick={() => setRefresh((n) => n + 1)}
            >
              Refresh report
            </Button>
            {page.length > 0 && (
              <Button
                variant="outline"
                size="sm"
                leftIcon={<Download size={14} />}
                onClick={() =>
                  downloadCorporateCsv(
                    [
                      [
                        "Tag",
                        "Device",
                        "Enrollment",
                        "Policy",
                        "Provider outcome",
                        "Observed UTC",
                        "Notice",
                        "Acknowledgement",
                      ],
                      ...page.map((r) => [
                        r.asset_tag,
                        r.device_name,
                        r.enrollment,
                        r.policy_version,
                        r.provider_status,
                        r.observed_at,
                        r.notice_version,
                        r.acknowledgement,
                      ]),
                    ],
                    "safety-guard-compliance.csv",
                  )
                }
              >
                Export CSV
              </Button>
            )}
          </div>
        </div>

        {failed ? (
          <AlertBanner tone="danger">
            Report unavailable. Check report permissions.
          </AlertBanner>
        ) : !rows ? (
          <LoadingIndicator label="Loading compliance report…" />
        ) : !rows.length ? (
          <EmptyState
            title="No matching assets"
            description="Adjust the exception filter or enroll assets to populate compliance evidence."
          />
        ) : (
          <div
            className="guard-table"
            tabIndex={0}
            role="region"
            aria-label="Compliance by asset"
          >
            <table>
              <thead>
                <tr>
                  <th>Asset</th>
                  <th>Enrollment</th>
                  <th>Policy evidence</th>
                  <th>Disclosure</th>
                </tr>
              </thead>
              <tbody>
                {page.map((r) => (
                  <tr key={r.asset_tag}>
                    <th scope="row">
                      <span className="ds-mono">{r.asset_tag}</span> ·{" "}
                      {r.device_name}
                    </th>
                    <td>
                      <StatusBadge status={r.enrollment} label={r.enrollment} />
                    </td>
                    <td>
                      {r.policy_version && `v${r.policy_version} · `}
                      {r.provider_status}
                      {r.observed_at && (
                        <small className="ds-caption">
                          {" "}
                          · {new Date(r.observed_at).toLocaleString("en-IN")}
                        </small>
                      )}
                    </td>
                    <td>
                      {r.notice_version && `v${r.notice_version} · `}
                      {r.acknowledgement}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {(after || (rows && rows.length > 50)) && (
          <div className="provider-actions">
            {after && (
              <Button
                variant="outline"
                size="sm"
                leftIcon={<ChevronLeft size={14} />}
                onClick={() => setAfter(null)}
              >
                First page
              </Button>
            )}
            {rows && rows.length > 50 && (
              <Button
                variant="outline"
                size="sm"
                rightIcon={<ChevronRight size={14} />}
                onClick={() => setAfter(rows[49].asset_tag)}
              >
                Next page
              </Button>
            )}
          </div>
        )}
      </div>
    </details>
  );
}

type Entry = {
  employee_code: string;
  assigned_at: string;
  returned_at: string | null;
};

export function AssetHistory({
  client,
  company,
  asset,
  revision,
}: Props & { asset: string; revision: number }) {
  const [open, setOpen] = useState(false);
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!open) return;
    let current = true;
    setEntries(null);
    setError(false);
    void (async () => {
      const result = await client.rpc("corporate_saas_asset_history", {
        p_company: company,
        p_asset: asset,
      });
      if (current) {
        setEntries(result.data);
        setError(!!result.error);
      }
    })();
    return () => {
      current = false;
    };
  }, [client, company, asset, open, revision]);

  return (
    <details onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Recent assignments</summary>
      {error ? (
        <span className="ds-caption">History unavailable.</span>
      ) : !entries ? (
        <span className="ds-caption">Loading…</span>
      ) : !entries.length ? (
        <span className="ds-caption">No assignments.</span>
      ) : (
        <ol className="corp-history-list">
          {entries.map((e) => (
            <li key={e.assigned_at}>
              <code className="ds-mono">{e.employee_code}</code> ·{" "}
              <span className="ds-numeric">
                {new Date(e.assigned_at).toLocaleString("en-IN")}
              </span>{" "}
              –{" "}
              {e.returned_at ? (
                <span className="ds-numeric">
                  {new Date(e.returned_at).toLocaleString("en-IN")}
                </span>
              ) : (
                <Badge tone="success">Current</Badge>
              )}
            </li>
          ))}
        </ol>
      )}
    </details>
  );
}

type ReportArchive = {
  schedule: { cadence: string; next_run: string | null } | null;
  reports: {
    generated_at: string;
    metrics: {
      assets: number;
      assigned: number;
      bound: number;
      reserved: number;
      seats: number;
      expired_credentials: number;
    };
  }[];
};

export function FleetArchive({
  client,
  company,
  manage,
}: Props & { manage: boolean }) {
  const [open, setOpen] = useState(false);
  const [archive, setArchive] = useState<ReportArchive | null>(null);
  const [before, setBefore] = useState<string | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!open) return;
    let current = true;
    setBusy(true);
    void (async () => {
      const result = await client.rpc("corporate_report_archive", {
        p_company: company,
        p_before: before,
      });
      if (!current) return;
      setArchive(result.data);
      if (result.error) setMessage("Could not load fleet reports.");
      setBusy(false);
    })();
    return () => {
      current = false;
    };
  }, [client, company, before, refresh, open]);

  const page = archive?.reports.slice(0, 30) ?? [];

  return (
    <details
      className="panel"
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary>Scheduled fleet reports</summary>
      <div className="u-stack-sm">
        <p className="ds-caption u-m-0">
          Reports stay in this workspace. Enabling or changing the schedule
          creates a snapshot immediately; later snapshots run within 15 minutes
          of their due time.
        </p>
        {message && <AlertBanner tone="info">{message}</AlertBanner>}

        {manage && archive && (
          <form
            key={archive.schedule?.cadence}
            className="sa-inline-form"
            onSubmit={async (event) => {
              event.preventDefault();
              const cadence = new FormData(event.currentTarget).get("cadence");
              setBusy(true);
              const result = await client.rpc("corporate_schedule_reports", {
                p_company: company,
                p_cadence: cadence,
              });
              setMessage(
                result.error
                  ? "Could not update the schedule."
                  : "Report schedule saved.",
              );
              setBusy(false);
              setBefore(null);
              setRefresh((n) => n + 1);
            }}
          >
            <label className="sa-field-reason">
              Report interval
              <select
                className="ds-select"
                name="cadence"
                defaultValue={archive.schedule?.cadence ?? "off"}
              >
                <option value="off">Off</option>
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
              </select>
            </label>
            <Button type="submit" variant="primary" size="sm" loading={busy}>
              Save schedule
            </Button>
          </form>
        )}

        {archive?.schedule?.next_run && (
          <p className="ds-caption u-m-0">
            Next due:{" "}
            <strong>
              {new Date(archive.schedule.next_run).toLocaleString("en-IN")}
            </strong>
          </p>
        )}

        {busy ? (
          <LoadingIndicator label="Loading reports…" />
        ) : !page.length ? (
          <EmptyState
            title="No saved reports on this page"
            description="Enable a daily or weekly report schedule above to generate snapshots."
          />
        ) : (
          <>
            <div className="u-flex-between">
              <span className="ds-caption ds-numeric">
                {page.length} snapshot{page.length === 1 ? "" : "s"}
              </span>
              <Button
                variant="outline"
                size="sm"
                leftIcon={<Download size={14} />}
                onClick={() =>
                  downloadCorporateCsv(
                    [
                      [
                        "Generated UTC",
                        "Assets",
                        "Assigned",
                        "Bound",
                        "Reserved",
                        "Seats",
                        "Expired credentials",
                      ],
                      ...page.map(({ generated_at, metrics: m }) => [
                        generated_at,
                        m.assets,
                        m.assigned,
                        m.bound,
                        m.reserved,
                        m.seats,
                        m.expired_credentials,
                      ]),
                    ],
                    "safety-guard-fleet-history.csv",
                  )
                }
              >
                Export CSV
              </Button>
            </div>
            <div className="guard-table">
              <table>
                <thead>
                  <tr>
                    <th>Generated</th>
                    <th>Assets</th>
                    <th>Assigned</th>
                    <th>Bound</th>
                    <th>Reserved</th>
                    <th>Seats</th>
                    <th>Expired</th>
                  </tr>
                </thead>
                <tbody>
                  {page.map(({ generated_at, metrics: m }) => (
                    <tr key={generated_at}>
                      <td className="ds-numeric">
                        <time dateTime={generated_at}>
                          {new Date(generated_at).toLocaleString("en-IN")}
                        </time>
                      </td>
                      <td className="ds-numeric">{m.assets}</td>
                      <td className="ds-numeric">{m.assigned}</td>
                      <td className="ds-numeric">{m.bound}</td>
                      <td className="ds-numeric">{m.reserved}</td>
                      <td className="ds-numeric">{m.seats}</td>
                      <td className="ds-numeric">
                        {m.expired_credentials > 0 ? (
                          <Badge tone="danger">{m.expired_credentials}</Badge>
                        ) : (
                          0
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {(before || (archive && archive.reports.length > 30)) && (
          <div className="provider-actions">
            {before && (
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                leftIcon={<ChevronLeft size={14} />}
                onClick={() => setBefore(null)}
              >
                Newest reports
              </Button>
            )}
            {archive && archive.reports.length > 30 && (
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                rightIcon={<ChevronRight size={14} />}
                onClick={() => setBefore(page[29].generated_at)}
              >
                Older reports
              </Button>
            )}
          </div>
        )}
      </div>
    </details>
  );
}

type SeatRequest = {
  id: string;
  company_id: string;
  company_name: string;
  seats: number;
  reason: string;
  state: string;
  response: string | null;
};

export function SeatRequests({
  client,
  company,
}: {
  client: Props["client"];
  company?: string;
}) {
  const [rows, setRows] = useState<SeatRequest[] | null>(null);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [open, setOpen] = useState(!company);

  useEffect(() => {
    if (!open) return;
    let active = true;
    void client
      .rpc("corporate_seat_requests", { p_company: company ?? null })
      .then(({ data, error }) => {
        if (!active) return;
        setRows(data);
        if (error) setStatus("Seat requests unavailable.");
      });
    return () => {
      active = false;
    };
  }, [client, company, open, revision]);

  return (
    <details
      className="panel corp-seat-requests"
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>
        {company ? "Request additional seats" : "Pending seat requests"}
      </summary>
      <div className="u-stack-sm">
        {status && <AlertBanner tone="info">{status}</AlertBanner>}

        {!rows ? (
          !status && <LoadingIndicator label="Loading seat requests…" />
        ) : (
          <>
            {company && !rows.some((row) => row.state === "pending") && (
              <form
                className="corp-subcard"
                onSubmit={async (event) => {
                  event.preventDefault();
                  const form = event.currentTarget;
                  const fields = new FormData(form);
                  setBusy(true);
                  const { error } = await client.rpc(
                    "corporate_request_seats",
                    {
                      p_company: company,
                      p_seats: Number(fields.get("quantity")),
                      p_reason: fields.get("reason"),
                    },
                  );
                  setBusy(false);
                  setStatus(
                    error
                      ? "Could not submit the seat request."
                      : "Seat request sent.",
                  );
                  if (!error) form.reset();
                  setRevision((n) => n + 1);
                }}
              >
                <div className="sa-inline-form">
                  <label className="sa-field-compact">
                    Additional seats
                    <input
                      className="ds-input ds-numeric"
                      name="quantity"
                      type="number"
                      min={1}
                      max={100000}
                      required
                    />
                  </label>
                  <label className="sa-field-reason">
                    Request reason
                    <input
                      className="ds-input"
                      name="reason"
                      minLength={5}
                      maxLength={500}
                      placeholder="Team expansion or upcoming device rollout"
                      required
                    />
                  </label>
                  <Button
                    type="submit"
                    variant="primary"
                    size="sm"
                    loading={busy}
                  >
                    Submit request
                  </Button>
                </div>
              </form>
            )}

            {!rows.length && (
              <EmptyState
                title="No seat requests"
                description={
                  company
                    ? "Submit a seat request above when you need additional device licenses."
                    : "Pending tenant requests for additional seats will appear here."
                }
              />
            )}

            {rows.map((row) => (
              <article key={row.id} className="corp-subcard corp-seat-row">
                <div className="u-flex-between">
                  <strong>
                    {row.company_name} ·{" "}
                    <span className="ds-numeric">
                      {row.seats.toLocaleString("en-IN")} additional seats
                    </span>
                  </strong>
                  <StatusBadge status={row.state} label={row.state} />
                </div>
                <p className="ds-body u-m-0">{row.reason}</p>
                {row.response && (
                  <p className="ds-caption u-m-0">Response: {row.response}</p>
                )}
                {!company && (
                  <form
                    className="sa-review-grid"
                    onSubmit={async (event) => {
                      event.preventDefault();
                      const fields = new FormData(event.currentTarget);
                      setBusy(true);
                      const { error } = await client.rpc(
                        "corporate_review_seats",
                        {
                          p_company: row.company_id,
                          p_request: row.id,
                          p_decision: fields.get("decision"),
                          p_response: fields.get("response"),
                        },
                      );
                      setBusy(false);
                      setStatus(
                        error
                          ? "Could not review the seat request."
                          : "Seat request reviewed.",
                      );
                      setRevision((n) => n + 1);
                    }}
                  >
                    <label>
                      Decision
                      <select className="ds-select" name="decision">
                        <option value="monthly">Approve one month</option>
                        <option value="annual">Approve one year</option>
                        <option value="declined">Decline</option>
                      </select>
                    </label>
                    <label>
                      Reviewer response
                      <input
                        className="ds-input"
                        name="response"
                        minLength={5}
                        maxLength={500}
                        placeholder="Audit response note"
                        required
                      />
                    </label>
                    <Button
                      type="submit"
                      variant="primary"
                      size="sm"
                      loading={busy}
                    >
                      Save decision
                    </Button>
                  </form>
                )}
              </article>
            ))}
          </>
        )}
      </div>
    </details>
  );
}