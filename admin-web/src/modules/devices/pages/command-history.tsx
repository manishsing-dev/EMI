import { useEffect, useState } from "react";
export type Delivery = {
  id: string;
  command_type: string;
  status: string;
  queued_at: string;
  delivered_at: string | null;
  acked_at: string | null;
  failed_reason: string | null;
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
          {items.map((item) => (
            <li key={item.id}>
              <strong>
                {item.command_type.replaceAll("_", " ")} ·{" "}
                {item.status === "ACKED" ? "Acknowledged" : item.status}
              </strong>
              <small>
                Queued {stamp(item.queued_at)}{" "}
                {item.delivered_at &&
                  " · Delivered " + stamp(item.delivered_at)}{" "}
                {item.acked_at && " · Acknowledged " + stamp(item.acked_at)}
              </small>
              {item.failed_reason && <p>{item.failed_reason}</p>}
            </li>
          ))}
        </ol>
      )}
      <small>
        Delivery acknowledgment alone does not verify the current hardware
        state.
      </small>
    </details>
  );
}
