import "./device-operations.scss";
import { useState, useEffect } from "react";
import type { DeviceFinancingRow } from "../../../shared/types/model";
type History = {
  id: string;
  issued_at: string;
  reason: string;
  expires: number;
  redeemed_at: string | null;
};
export type RestoreApi = (
  loan: string,
  reason?: string,
) => Promise<{
  history: History[];
  ticket: string | null;
  expires: number | null;
}>;
const time = (t: string | number) =>
  new Date(t).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });
export function RestorePanel({
  item,
  load,
}: {
  item: DeviceFinancingRow;
  load: RestoreApi;
}) {
  const [data, set] = useState<Awaited<ReturnType<RestoreApi>>>();
  const [busy, lock] = useState(false);
  const [error, fail] = useState("");
  const [open, toggle] = useState(false);
  useEffect(() => {
    if (!data?.expires) return;
    const timer = setTimeout(
      () =>
        set(
          (current) => current && { ...current, ticket: null, expires: null },
        ),
      Math.max(0, data.expires * 1000 - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [data?.expires]);
  async function run(form?: HTMLFormElement) {
    if (busy) return;
    lock(true);
    fail("");
    try {
      const result = await load(
        item.loan,
        form ? String(new FormData(form).get("reason")).trim() : undefined,
      );
      set(result);
      form?.reset();
    } catch (e) {
      fail(
        e instanceof Error
          ? e.message
          : "Unable to confirm issuance. Review history before retrying.",
      );
    } finally {
      lock(false);
    }
  }
  return (
    <div className="restore-panel">
      <button
        type="button"
        className="outline"
        disabled={busy}
        aria-expanded={open}
        onClick={() => {
          toggle(!open);
          set(undefined);
          if (!open) void run();
        }}
      >
        {open ? "Hide restoration details" : "Offline restoration"}
      </button>
      {open && (
        <>
          <p>
            Verify {item.customer_name} · {item.model} · Serial ending{" "}
            {item.serial_tail} · Agreement {item.loan.slice(0, 8)}.
          </p>
          <p>
            Use the code in My Device on the assigned handset. It restores
            access only. The phone reports redemption after it reconnects.
          </p>
          {error && <p role="alert">{error}</p>}
          {busy && <p role="status">Checking restoration request…</p>}
          {data?.ticket && data.expires && (
            <div className="agreement-token-box" role="status">
              <b>
                One-time restoration · Expires {time(data.expires * 1000)} IST
              </b>
              <code className="token-inline">
                {data.ticket.match(/.{4}/g)?.join("-")}
              </code>
              <small>
                Share privately with the verified customer. Closing this panel
                hides the code.
              </small>
            </div>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void run(e.currentTarget);
            }}
          >
            <label>
              Reason
              <input
                name="reason"
                required
                minLength={5}
                maxLength={500}
                disabled={busy}
              />
            </label>
            <label className="check">
              <input type="checkbox" required disabled={busy} />I verified the
              customer and assigned handset.
            </label>
            <button
              className="primary"
              disabled={
                busy ||
                !data ||
                !item.latest_heartbeat ||
                item.compliance_state === "RELEASED_COMPLETED"
              }
            >
              Issue 10-minute code
            </button>
          </form>
          {!item.latest_heartbeat && (
            <p>A device heartbeat is required before issuance.</p>
          )}
          <button type="button" className="outline" disabled={busy} onClick={() => run()}>
            Refresh history and hide code
          </button>
          {data && (
            <ul>
              {data.history.map((r) => (
                <li key={r.id}>
                  {time(r.issued_at)} IST · {r.reason} ·{" "}
                  {r.redeemed_at
                    ? "Reported " + time(r.redeemed_at)
                    : r.expires * 1000 > Date.now()
                      ? "Awaiting report"
                      : "Expired · No report"}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
