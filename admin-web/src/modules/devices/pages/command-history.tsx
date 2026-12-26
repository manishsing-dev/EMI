import "./device-operations.scss";
import { useEffect, useState } from "react";
import { COMMAND_STATUS_LABELS, normalizeCommandStatus } from "../../../shared/lib/sale-utils";

export type Delivery = {
  id: string;
  command_type: string;
  status: string;
  lifecycle_state?: string | null;
  queued_at: string;
  delivered_at: string | null;
  executing_at?: string | null;
  executed_at?: string | null;
  verified_at?: string | null;
  expires_at?: string | null;
  acked_at: string | null;
  failed_reason: string | null;
  verification_detail?: string | null;
  capability_required?: string | null;
};
const stamp = (time: string) =>
  new Date(time).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  });
export function CommandHistory({
  loan,
  load,
  loading,
}: {
  loan: string;
  load: (loan: string) => Promise<Delivery[]>;
  loading: boolean;
}) {
  const [items, setItems] = useState<Delivery[]>();
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    setItems(undefined);
    setFailed(false);
    if (!loading)
      load(loan).then(
        (rows) => {
          if (active) setItems(rows);
        },
        () => {
          if (active) setFailed(true);
        },
      );
    return () => {
      active = false;
    };
  }, [loan, load, loading, retry]);
  return (
    <details className="command-log">
      <summary>Command history · Last 30 requests (IST)</summary>
      {failed ? (
        <p role="alert">
          History unavailable.{" "}
          <button onClick={() => setRetry((r) => r + 1)}>Retry</button>
        </p>
      ) : !items ? (
        <p role="status">Loading history…</p>
      ) : items.length === 0 ? (
        <p>No commands recorded for this agreement.</p>
      ) : (
        <ol>
          {items.map((item) => {
            const norm = normalizeCommandStatus(item.status, {
              lifecycleState: item.lifecycle_state,
            });
            return (
              <li key={item.id}>
                <strong>
                  {item.command_type.replaceAll("_", " ")} · {COMMAND_STATUS_LABELS[norm]}
                </strong>
                <small>
                  Queued {stamp(item.queued_at)}
                  {item.delivered_at && " · Delivered " + stamp(item.delivered_at)}
                  {item.executing_at && " · Executing " + stamp(item.executing_at)}
                  {item.verified_at
                    ? " · Verified " + stamp(item.verified_at)
                    : item.acked_at && " · Acknowledged " + stamp(item.acked_at)}
                  {item.expires_at && !item.acked_at && !item.failed_reason
                    ? " · Expires " + stamp(item.expires_at)
                    : ""}
                </small>
                {(item.verification_detail || item.failed_reason) && (
                  <p>{item.failed_reason || item.verification_detail}</p>
                )}
              </li>
            );
          })}
        </ol>
      )}
      <small>
        Queued and delivered statuses never imply OS execution until verified by device telemetry.
      </small>
    </details>
  );
}
