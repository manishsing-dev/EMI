import { useEffect, useMemo, useState } from "react";
import "./compliance-report.css";
import { ChevronLeft, ChevronRight, Download, RefreshCw } from "lucide-react";
import {
  AlertBanner, Button, EmptyState, LoadingIndicator, StatusBadge,
} from "../../../design-system";
import type { connect } from "../../../shared/lib/hosted";
import { downloadCorporateCsv } from "../pages/corporate-setup";
import {
  COMPLIANCE_PAGE_SIZE, complianceCsv, parseCompliancePage, type ComplianceRow,
} from "../lib/compliance-report";

type Props = {
  client: NonNullable<ReturnType<typeof connect>>;
  company: string;
  revision: number;
};

export function ComplianceReport(props: Props) {
  // Company changes must reset both pagination/filter choices and visible evidence.
  return <ScopedComplianceReport key={props.company} {...props} />;
}

function ScopedComplianceReport({ client, company, revision }: Props) {
  const [open, setOpen] = useState(false);
  const [cursors, setCursors] = useState<Array<string | null>>([null]);
  const [exceptions, setExceptions] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const after = cursors[cursors.length - 1];
  const request = useMemo(
    () => ({ client, company, revision, after, exceptions, open, refresh }),
    [client, company, revision, after, exceptions, open, refresh],
  );
  type Result = { request: typeof request; rows: ComplianceRow[] | null };
  const [result, setResult] = useState<Result | null>(null);

  useEffect(() => {
    if (!request.open) return;
    const controller = new AbortController();
    let current = true;
    void (async () => {
      try {
        const response = await request.client.rpc("corporate_compliance_page", {
          p_company: request.company,
          p_after: request.after,
          p_exceptions: request.exceptions,
        }).abortSignal(controller.signal);
        if (response.error) throw new Error("Report unavailable");
        const rows = parseCompliancePage(response.data);
        if (current) setResult({ request, rows });
      } catch {
        if (current) setResult({ request, rows: null });
      }
    })();
    return () => { current = false; controller.abort(); };
  }, [request]);

  // Match evidence to the exact current request at render time, not after an effect.
  // A changed filter, cursor, client, company, revision or explicit reload hides the
  // previous report and removes its export action immediately.
  const settled = open && result?.request === request;
  const rows = settled ? result.rows : null;
  const failed = settled && rows === null;
  const pending = open && !settled;
  const page = rows?.slice(0, COMPLIANCE_PAGE_SIZE) ?? [];
  const hasNext = !!rows && rows.length > COMPLIANCE_PAGE_SIZE;

  return (
    <details id="company-compliance" className="panel"
      onToggle={e => setOpen(e.currentTarget.open)}>
      <summary>Compliance report</summary>
      {open && <div className="u-stack-sm compliance-report-content">
        <p className="ds-caption u-m-0">
          Provider observations reflect the latest published policy. An
          unconfirmed policy has no matching device receipt. Results are evidence,
          not a guarantee of current device state.
        </p>
        <div className="u-flex-between">
          <label className="ds-check">
            <input type="checkbox" checked={exceptions} onChange={e => {
              setCursors([null]); setExceptions(e.target.checked);
            }} />
            <span>Only exceptions</span>
          </label>
          <div className="mdm-row">
            <Button variant="outline" size="sm" leftIcon={<RefreshCw size={14} />}
              onClick={() => setRefresh(n => n + 1)}>
              Refresh report
            </Button>
            {page.length > 0 && (
              <Button variant="outline" size="sm" leftIcon={<Download size={14} />}
                onClick={() => downloadCorporateCsv(complianceCsv(page), "safety-guard-compliance.csv")}>
                Export CSV (current page)
              </Button>
            )}
          </div>
        </div>
        <p className="ds-caption u-m-0" role="status">
          Page {cursors.length} · {exceptions ? "Exceptions only" : "All assets"}
          {settled && rows !== null ? ` · ${page.length} assets on this page` : ""}
        </p>
        {failed ? (
          <AlertBanner tone="danger">Report unavailable. Refresh the report or check report permissions.</AlertBanner>
        ) : pending ? (
          <LoadingIndicator label="Loading compliance report…" />
        ) : !page.length ? (
          <EmptyState title="No matching assets"
            description="Adjust the exception filter or return to the first page." />
        ) : (
          <div className="guard-table" tabIndex={0} role="region" aria-label="Compliance by asset">
            <table>
              <thead><tr><th>Asset</th><th>Enrollment</th><th>Policy evidence</th><th>Disclosure</th></tr></thead>
              <tbody>{page.map(r => (
                <tr key={r.asset_tag}>
                  <th scope="row"><span className="ds-mono">{r.asset_tag}</span> · {r.device_name}</th>
                  <td><StatusBadge status={r.enrollment} label={r.enrollment} /></td>
                  <td>
                    {r.policy_version !== null && `v${r.policy_version} · `}
                    {r.provider_status}
                    {r.observed_at && <small className="ds-caption"> · {new Date(r.observed_at).toLocaleString("en-IN")}</small>}
                  </td>
                  <td>
                    {r.notice_version !== null && `v${r.notice_version} · `}
                    {r.acknowledgement}
                  </td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
        {(cursors.length > 1 || hasNext) && (
          <div className="provider-actions">
            {cursors.length > 1 && <>
              <Button variant="outline" size="sm" disabled={pending}
                onClick={() => setCursors([null])}>First page</Button>
              <Button variant="outline" size="sm" disabled={pending} leftIcon={<ChevronLeft size={14} />}
                onClick={() => setCursors(c => c.slice(0, -1))}>Previous page</Button>
            </>}
            {hasNext && <Button variant="outline" size="sm" rightIcon={<ChevronRight size={14} />}
              onClick={() => setCursors(c => [...c, page[COMPLIANCE_PAGE_SIZE - 1].asset_tag])}>
              Next page
            </Button>}
          </div>
        )}
      </div>}
    </details>
  );
}
