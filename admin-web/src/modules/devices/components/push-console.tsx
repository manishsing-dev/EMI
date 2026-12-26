import "../pages/device-operations.scss";
import { useState, useEffect, useRef } from "react";
import type { Row } from "../../../shared/types/model";
type Dispatch = {
  id: string;
  loan: string;
  reason: string;
  requested: string;
  state: string;
  attempts: number;
  next_attempt: string;
  accepted_at: string | null;
  synced_at: string | null;
  error_code: string | null;
};
type Diagnostics = { registered: string[]; deliveries: Dispatch[] };
export type PushApi = (loan?: string) => Promise<Diagnostics>;
const stamp = (value: string | null) =>
  value
    ? new Date(value).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })
    : "—";
export function PushConsole({
  load,
  loans,
  revision,
  branch,
}: {
  load: PushApi;
  loans: Row[];
  revision: number;
  branch: string;
}) {
  const [data, set] = useState<Diagnostics>();
  const [selected, choose] = useState("");
  const [error, fail] = useState("");
  const [busy, lock] = useState(false);
  const [notice, show] = useState("");
  const [tick, reload] = useState(0);
  const sequence = useRef(0);
  useEffect(() => {
    if (busy) return;
    const id = ++sequence.current;
    load().then(
      (r) => {
        if (sequence.current === id) {
          set(r);
          fail("");
        }
      },
      () => {
        if (sequence.current === id)
          fail(
            "Unable to read push diagnostics. Check owner access and connectivity.",
          );
      },
    );
    return () => {
      sequence.current++;
    };
  }, [revision, load, tick, busy]);
  const models = new Map(
    loans.map((l) => [l.id, l.model + " · " + l.id.slice(0, 8)]),
  );
  const registered = data?.registered.filter((id) => models.has(id)) ?? [];
  const jobs = data?.deliveries.filter((j) => models.has(j.loan)) ?? [];
  async function send() {
    if (busy || !registered.includes(selected)) return;
    lock(true);
    fail("");
    show("");
    try {
      set(await load(selected));
      show(
        "Sync requested. Check the authenticated read time below for device confirmation.",
      );
    } catch (e) {
      show(
        e instanceof Error
          ? e.message
          : "Could not confirm request. Reload diagnostics before retrying.",
      );
    } finally {
      lock(false);
    }
  }
  return (
    <>
      <section className="panel push-diagnostics-workspace">
        <div className="row">
          <h2>Push diagnostics</h2>
          <button
            className="outline"
            disabled={busy}
            onClick={() => reload((t) => t + 1)}
          >
            Refresh
          </button>
        </div>
        <p>
          Firebase Cloud Messaging · {branch || "All branches"} ·{" "}
          {data
            ? registered.length + " registered devices"
            : "Checking registration…"}
        </p>
        {error && <p role="alert">{error}</p>}
        {data && !registered.length && (
          <p>
            No active push tokens. Verify Firebase configuration, phone
            enrollment and instant sync preferences. Periodic sync remains
            available.
          </p>
        )}
        {data && <div className="push-diagnostics-metrics">
          <div><span>Registered</span><strong>{registered.length}</strong></div>
          <div><span>Recent requests</span><strong>{jobs.length}</strong></div>
          <div><span>Authenticated reads</span><strong>{jobs.filter((job) => job.synced_at).length}</strong></div>
        </div>}
        {registered.length > 0 && (
          <div className="shift-tools">
            <label>
              Device and agreement
              <select
                value={selected}
                onChange={(e) => {
                  choose(e.target.value);
                  show("");
                }}
                disabled={busy}
              >
                <option value="">Choose device</option>
                {registered.map((id) => (
                  <option key={id} value={id}>
                    {models.get(id)}
                  </option>
                ))}
              </select>
            </label>
            <button
              className="primary"
              disabled={busy || !registered.includes(selected)}
              onClick={send}
            >
              {busy ? "Requesting…" : "Request sync"}
            </button>
          </div>
        )}
        {notice && <p role="status">{notice}</p>}
        <small>
          Firebase acceptance confirms handoff. A synced event confirms an
          authenticated read. Check Device financing for command results.
        </small>
      </section>
      <section className="push-diagnostics-workspace">
        <div className="push-diagnostics-heading">
          <h2>Latest delivery attempts</h2>
          <small>Filtered from the 50 most recent shop requests · IST</small>
        </div>
        {jobs.length ? (
          <div className="scroll device-operations-table">
            <table>
              <thead>
                <tr>
                  {[
                    "Device",
                    "Trigger",
                    "Requested",
                    "State",
                    "Attempts",
                    "Next retry",
                    "Accepted",
                    "Authenticated read",
                    "Error",
                  ].map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {jobs.map((j) => (
                  <tr key={j.id}>
                    <td data-label="Device">{models.get(j.loan)}</td>
                    <td data-label="Trigger">{j.reason}</td>
                    <td data-label="Requested">{stamp(j.requested)}</td>
                    <td data-label="State">{j.state}</td>
                    <td data-label="Attempts">{j.attempts}</td>
                    <td data-label="Next retry">
                      {j.state === "waiting" && j.attempts
                        ? stamp(j.next_attempt)
                        : "—"}
                    </td>
                    <td data-label="Accepted">{stamp(j.accepted_at)}</td>
                    <td data-label="Authenticated read">{stamp(j.synced_at)}</td>
                    <td data-label="Error">{j.error_code || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="empty">
            {data
              ? "No deliveries in this selection."
              : "Waiting for diagnostics…"}
          </p>
        )}
      </section>
    </>
  );
}
