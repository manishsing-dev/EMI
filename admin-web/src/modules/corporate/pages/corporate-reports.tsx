import { useEffect, useState } from "react";
import {
  AlertBanner,
  Button,
  EmptyState,
  LoadingIndicator,
  StatusBadge,
} from "../../../design-system";
import type { connect } from "../../../shared/lib/hosted";

type Props = {
  client: NonNullable<ReturnType<typeof connect>>;
  company: string;
};

export { AllocationEditor } from "../components/AllocationEditor";

export { ComplianceReport } from "../components/ComplianceReport";

export { AssetHistory } from "../components/AssetHistory";

export { FleetArchive } from "../components/FleetArchive";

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