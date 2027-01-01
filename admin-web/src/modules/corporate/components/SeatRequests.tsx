import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertBanner,
  Button,
  EmptyState,
  LoadingIndicator,
  StatusBadge,
} from "../../../design-system";
import type { connect } from "../../../shared/lib/hosted";
import {
  parseSeatRequests,
  parseSeatRequestForm,
  parseSeatReviewForm,
  SEAT_REQUEST_LIMIT,
  type SeatRequest,
} from "../lib/seat-requests";

type Props = {
  client: NonNullable<ReturnType<typeof connect>>;
  company?: string;
};
export function SeatRequests(props: Props) {
  return <SeatRequestsPanel key={props.company ?? "platform"} {...props} />;
}
function SeatRequestsPanel({ client, company }: Props) {
  const [open, setOpen] = useState(!company),
    [revision, setRevision] = useState(0);
  const scope = useMemo(
    () => ({ client, company, revision, open }),
    [client, company, revision, open],
  );
  const [result, setResult] = useState<{
    scope: typeof scope;
    rows: SeatRequest[] | null;
    error: boolean;
  } | null>(null);
  const [feedback, setFeedback] = useState<{
    client: Props["client"];
    text: string;
  } | null>(null);
  const [pending, setPending] = useState<Props["client"] | null>(null);
  const mutation = useRef<Props["client"] | null>(null),
    currentScope = useRef(scope),
    mounted = useRef(false);
  currentScope.current = scope;
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const current = result?.scope === scope ? result : null;
  const rows = open ? (current?.rows ?? null) : null;
  const busy = pending === client;
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const { data, error } = await client
          .rpc("corporate_seat_requests", { p_company: company ?? null })
          .abortSignal(controller.signal);
        if (controller.signal.aborted) return;
        if (error) throw Error("Unavailable");
        setResult({
          scope,
          rows: parseSeatRequests(data, company),
          error: false,
        });
      } catch {
        if (!controller.signal.aborted)
          setResult({ scope, rows: null, error: true });
      }
    })();
    return () => controller.abort();
  }, [scope, client, company, open]);
  async function submit(form: HTMLFormElement, row?: SeatRequest) {
    if (
      !open ||
      !rows ||
      currentScope.current !== scope ||
      mutation.current === client ||
      (company
        ? row !== undefined || rows.some((r) => r.state === "pending")
        : !row || !rows.includes(row) || row.state !== "pending")
    )
      return;
    let action: () => PromiseLike<{ error: unknown }>;
    try {
      const fields = new FormData(form);
      if (company) {
        const input = parseSeatRequestForm(fields);
        action = () =>
          client.rpc("corporate_request_seats", {
            p_company: company,
            p_seats: input.seats,
            p_reason: input.reason,
          });
      } else {
        if (!row) return;
        const input = parseSeatReviewForm(fields);
        action = () =>
          client.rpc("corporate_review_seats", {
            p_company: row.company_id,
            p_request: row.id,
            p_decision: input.decision,
            p_response: input.response,
          });
      }
    } catch (e) {
      setFeedback({
        client,
        text: e instanceof Error ? e.message : "Check request details.",
      });
      return;
    }
    mutation.current = client;
    setPending(client);
    setFeedback(null);
    try {
      const { error } = await action();
      if (!mounted.current || currentScope.current.client !== client) return;
      setFeedback({
        client,
        text: error
          ? "Seat request change was not accepted. Check the latest status."
          : company
            ? "Seat request sent."
            : "Seat request reviewed.",
      });
    } catch {
      if (mounted.current && currentScope.current.client === client)
        setFeedback({
          client,
          text: "Seat request change was not confirmed. Check the latest status before retrying.",
        });
    } finally {
      if (mutation.current === client) mutation.current = null;
      if (mounted.current && currentScope.current.client === client) {
        setPending(null);
        setRevision((n) => n + 1);
      }
    }
  }
  return (
    <details
      className="panel corp-seat-requests"
      open={open}
      onToggle={(event) => {
        const expanded = event.currentTarget.open;
        setOpen(expanded);
        if (!expanded) {
          setRevision((n) => n + 1);
          setFeedback(null);
        }
      }}
    >
      <summary>
        {company ? "Request additional seats" : "Pending seat requests"}
      </summary>
      {open && (
        <div className="u-stack-sm">
          {feedback?.client === client && (
            <AlertBanner tone="info">{feedback.text}</AlertBanner>
          )}
          {(busy || !current) && (
            <LoadingIndicator label="Updating seat requests…" />
          )}
          {!busy && current?.error && (
            <div className="u-stack-sm">
              <AlertBanner tone="danger">
                Seat requests unavailable. Check access or retry.
              </AlertBanner>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setRevision((n) => n + 1)}
              >
                Retry seat requests
              </Button>
            </div>
          )}
          {!busy && rows && (
            <>
              {rows.length === SEAT_REQUEST_LIMIT && (
                <p className="ds-caption">
                  Showing up to {SEAT_REQUEST_LIMIT} recent{" "}
                  {company ? "requests" : "pending requests"}.
                </p>
              )}
              {company && !rows.some((row) => row.state === "pending") && (
                <form
                  className="corp-subcard"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void submit(event.currentTarget);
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
                    <Button type="submit" variant="primary" size="sm">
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
                      onSubmit={(event) => {
                        event.preventDefault();
                        void submit(event.currentTarget, row);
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
                      <Button type="submit" variant="primary" size="sm">
                        Save decision
                      </Button>
                    </form>
                  )}
                </article>
              ))}
            </>
          )}
        </div>
      )}
    </details>
  );
}
