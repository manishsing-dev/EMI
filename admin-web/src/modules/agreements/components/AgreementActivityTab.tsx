import { buildSaleTimeline } from "../../../shared/lib/sale-timeline";
import type { Row, Workspace } from "../../../shared/types/model";
import { SaleSecurityIncidents } from "../../devices/components/security-incidents";

interface AgreementActivityTabProps {
  current: Row;
  owner: boolean;
  workspace: Workspace;
  onResolveDispute: (caseId: string) => void;
}

export function AgreementActivityTab({
  current,
  owner,
  workspace,
  onResolveDispute,
}: AgreementActivityTabProps) {
  return (
    <div className="sale-module-stack">
      {current.cases.length > 0 && (
        <div className="agreement-cases">
          <div className="agreement-subhead">Disputes ({current.cases.length})</div>
          {current.cases.map((c: Row) => (
            <div key={c.id} className="agreement-case-row">
              <span>{c.reason}</span>
              {c.resolution ? (
                <span className="financing-state-pill st-released">{c.resolution}</span>
              ) : !owner ? (
                <span className="financing-state-pill st-reminder">Review hold</span>
              ) : (
                <button
                  className="link"
                  type="button"
                  onClick={() => onResolveDispute(c.id)}
                >
                  Resolve
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {workspace.securityIncidents && (
        <SaleSecurityIncidents
          key={current.id}
          loan={current.id}
          api={workspace.securityIncidents}
        />
      )}

      <div className="agreement-enroll-bar">
        <h3>Activity timeline</h3>
        <ul className="sale-timeline">
          {buildSaleTimeline(current).map((ev) => (
            <li key={ev.id}>
              <span className="sale-timeline-dot" aria-hidden="true" />
              <div className="sale-timeline-body">
                <strong>{ev.title}</strong>
                <small>
                  {ev.at
                    ? new Date(ev.at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })
                    : "—"}{" "}
                  · {ev.actor}
                  {ev.reference ? ` · Ref ${ev.reference}` : ""}
                </small>
                <p>{ev.detail}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
