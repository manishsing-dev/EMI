import { useId } from "react";
import { AlertBanner, Badge } from "../../../design-system";
import { formatDateTimeIST } from "../../../design-system/utilities/format";
import { buildPermissionEvidence, type CapabilityReport, type PermissionCategory, type EvidenceState } from "../lib/permission-evidence";

const sections: Array<{ category: PermissionCategory; title: string; help: string }> = [
  { category: "company", title: "Company-managed controls", help: "Management and operating-system capabilities. Policy changes use separate authorized workflows." },
  { category: "employee", title: "Employee permissions and consent", help: "System permissions and employee notice are separate. This view cannot grant either." },
  { category: "connectivity", title: "Delivery and connectivity", help: "Readiness checks, not proof of successful commands." },
];
const tones = { reported: "success", attention: "warning", not_reported: "neutral", unverified: "neutral", historical: "neutral" } as const satisfies Record<EvidenceState, string>;
const bannerText = {
  fresh: "Current capability evidence is available. Results describe the last device report, not guaranteed current execution.",
  stale: "The capability report is older than 30 minutes. All previously reported states are historical; refresh the device report.",
  unknown: "No valid capability timestamp is available. A recent heartbeat alone cannot verify permissions.",
  released: "This assignment is released. Old device reports cannot establish current management or permissions.",
  refresh_failed: "Refresh failed. Previously received reports cannot establish current permission or policy state.",
};

export function CorporatePermissionCenter({ capabilities, released, refreshFailed, now }: {
  capabilities: CapabilityReport; released: boolean; refreshFailed?: boolean; now?: number;
}) {
  const heading = useId();
  const { freshness, rows } = buildPermissionEvidence(capabilities, { released, refreshFailed, now });
  const timestamp = typeof capabilities?.verified_at === "string" && Number.isFinite(Date.parse(capabilities.verified_at))
    ? formatDateTimeIST(capabilities.verified_at) : null;
  return (
    <section className="mdm-card mdm-card-nested permission-center" aria-labelledby={heading}>
      <header className="mdm-card-head">
        <div><h3 id={heading}>Permissions & policy evidence</h3>
          <p className="mdm-muted">Read-only · one place to review device capabilities and consent boundaries.</p>
        </div>
        <Badge tone={freshness === "fresh" ? "info" : "warning"}>{freshness === "fresh" ? "Recent report" : "Not currently verified"}</Badge>
      </header>
      {timestamp && <p className="mdm-muted">Last capability report: {timestamp}</p>}
      <AlertBanner tone={freshness === "fresh" ? "info" : "warning"}>{bannerText[freshness]}</AlertBanner>
      {sections.map(({ category, title, help }) => (
        <section className="permission-group" key={category} aria-label={title}>
          <h4>{title}</h4><p className="mdm-muted">{help}</p>
          <ul className="permission-list">{rows.filter(row => row.category === category).map(row =>
            <li key={row.id} className="permission-row">
              <div><strong>{row.label}</strong><p>{row.detail}</p></div>
              <Badge tone={tones[row.state]}>{row.status}</Badge>
            </li>)}</ul>
        </section>
      ))}
    </section>
  );
}
