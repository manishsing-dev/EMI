import { useEffect, useState } from "react";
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
  return (
    <section className="pulse ops">
      <div className="ops-header">
        <div className="ops-header-title">
          <span className="dashboard-eyebrow">Device &amp; cash</span>
          <h2>Operations snapshot</h2>
        </div>
        <small className="ops-timestamp">
          {branch || "All branches"} ·{" "}
          {new Date(data.asOf).toLocaleTimeString("en-IN", {
            timeZone: "Asia/Kolkata",
          })}{" "}
          IST
        </small>
      </div>
      <div className="pulse-stats ops-stats-rail" role="region" aria-label="Device and till activity metrics">
        {metrics.map(([name, n, target, tone]) => (
          <button key={name} type="button" data-tone={tone} onClick={() => go(target)}>
            <span className="ops-metric-label">{name}</span>
            <strong className="ds-numeric">{n}</strong>
          </button>
        ))}
      </div>
      <small className="ops-note">
        Recorded setup status only · missing signal does not confirm lock.
      </small>
    </section>
  );
}
