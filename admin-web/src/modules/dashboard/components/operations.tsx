import { useEffect, useState } from "react";
import { ChevronDown, ChevronRight, Store, Smartphone } from "lucide-react";
export type Summary = {
  enrolled: number;
  recent: number;
  stale: number;
  noSignal: number;
  released: number;
  pending: number;
  failed: number;
  openShifts: number;
  asOf: string;
  nextChange: string | null;
};
export type LoadSummary = (
  branch: string,
  signal: AbortSignal,
) => Promise<Summary>;
export function Operations({
  branch,
  revision,
  load,
  go,
}: {
  branch: string;
  revision: string;
  load: LoadSummary;
  go: (i: number) => void;
}) {
  const [data, set] = useState<Summary>();
  const [error, fail] = useState(false);
  const [retry, refresh] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let timer: number | undefined;
    fail(false);
    load(branch, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        set(result);
        if (result.nextChange)
          timer = window.setTimeout(
            () => refresh((v) => v + 1),
            Math.max(
              1000,
              Date.parse(result.nextChange) - Date.parse(result.asOf) + 500,
            ),
          );
      })
      .catch(() => {
        if (!controller.signal.aborted) fail(true);
      });
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [branch, revision, load, retry]);
  if (error)
    return (
      <section className="panel" role="alert">
        Operations unavailable.{" "}
        <button className="outline" onClick={() => refresh((v) => v + 1)}>
          Retry
        </button>
      </section>
    );
  if (!data)
    return (
      <section className="panel ops-skeleton" role="status">
        Loading device and till activity…
      </section>
    );
  const metrics: [string, number, number, string][] = [
    ["Connected", data.enrolled, 8, "blue"],
    ["Active (30 min)", data.recent, 8, "green"],
    ["Idle (>30 min)", data.stale, 8, "orange"],
    ["No signal", data.noSignal, 8, data.noSignal > 0 ? "red" : "neutral"],
    ["Waiting tasks", data.pending, 8, data.pending > 0 ? "orange" : "neutral"],
    ["Failed (24h)", data.failed, 8, data.failed > 0 ? "red" : "neutral"],
    ["Released", data.released, 8, "green"],
    ["Open tills", data.openShifts, 12, "blue"],
  ];
  const attention = [
    data.stale > 0 ? `${data.stale} idle` : "",
    data.noSignal > 0 ? `${data.noSignal} no signal` : "",
    data.pending > 0 ? `${data.pending} waiting` : "",
    data.failed > 0 ? `${data.failed} failed in 24h` : "",
  ].filter(Boolean);
  return (
    <section className="pulse ops ops-compact">
      <div className="ops-header">
        <div className="ops-header-title">
          <h2>Device &amp; cash operations</h2>
          <small>{branch || "All branches"}</small>
        </div>
      </div>
      <div className="ops-overview-rows">
        <button type="button" onClick={() => go(8)}>
          <span className="ops-row-icon"><Smartphone size={18} aria-hidden="true" /></span>
          <span><strong>Devices</strong><small>{data.enrolled ? `${data.recent} recent check-ins · ${data.enrolled} enrolled` : "No enrolled devices"}</small></span>
          <ChevronRight size={16} aria-hidden="true" />
        </button>
        {attention.length > 0 && <p className="ops-attention" role="status">{attention.join(" · ")}</p>}
        <button type="button" onClick={() => go(12)}>
          <span className="ops-row-icon"><Store size={18} aria-hidden="true" /></span>
          <span><strong>Cash tills</strong><small>{data.openShifts} open</small></span>
          <ChevronRight size={16} aria-hidden="true" />
        </button>
      </div>
      <details className="ops-full-metrics">
        <summary>All operations metrics <ChevronDown size={16} aria-hidden="true" /></summary>
        <div className="ops-compact-list" role="region" aria-label="Device and till activity metrics">
          {metrics.map(([name, n, target, tone]) => (
            <button key={name} type="button" data-tone={tone} onClick={() => go(target)}>
              <span>{name}</span>
              <strong className="ds-numeric">{n}</strong>
              <ChevronRight size={14} aria-hidden="true" />
            </button>
          ))}
        </div>
        <small className="ops-note">
          Last update {new Date(data.asOf).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata" })} IST · Recorded setup status only; missing signal does not confirm lock.
        </small>
      </details>
    </section>
  );
}
