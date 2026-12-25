import { AlertTriangle, History } from "lucide-react";
import { Button, EmptyState, StatusBadge } from "../../../design-system";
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
  const timeline = buildSaleTimeline(current);

  return (
    <div className="sale-module-stack">
      {current.cases.length > 0 && (
        <section className="agreement-card" aria-label="Disputes">
          <div className="agreement-card-head">
            <div className="agreement-card-title-group">
              <h3>
                <AlertTriangle size={16} aria-hidden="true" />
                Disputes ({current.cases.length})
              </h3>
              <p className="ds-caption">
                Active disputes pause automated enforcement until resolved.
              </p>
            </div>
          </div>

          <div className="agreement-list">
            {current.cases.map((c: Row) => (
              <div key={c.id} className="agreement-list-row">
                <div className="agreement-list-row-main">
                  <div className="agreement-list-row-title">{c.reason}</div>
                </div>
                <div className="agreement-list-row-end">
                  {c.resolution ? (
                    <StatusBadge status="Released" label={String(c.resolution)} />
                  ) : !owner ? (
                    <StatusBadge status="Review hold" label="Review hold" />
                  ) : (
                    <>
                      <StatusBadge status="Review hold" label="Open" />
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => onResolveDispute(c.id)}
                      >
                        Resolve
                      </Button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {workspace.securityIncidents && (
        <SaleSecurityIncidents
          key={current.id}
          loan={current.id}
          api={workspace.securityIncidents}
        />
      )}

      <section className="agreement-card" aria-label="Activity timeline">
        <div className="agreement-card-head">
          <div className="agreement-card-title-group">
            <h3>
              <History size={16} aria-hidden="true" /> Activity timeline
            </h3>
            <p className="ds-caption">
              Chronological audit log of agreement, payment, and device events.
            </p>
          </div>
        </div>

        {timeline.length === 0 ? (
          <EmptyState
            icon={<History size={20} />}
            title="No activity recorded yet"
            description="Audit events will appear here as payments, notices, and device commands occur."
          />
        ) : (
          <ul className="sale-timeline">
            {timeline.map((ev) => (
              <li key={ev.id}>
                <span className="sale-timeline-dot" aria-hidden="true" />
                <div className="sale-timeline-body">
                  <strong>{ev.title}</strong>
                  <small>
                    {ev.at
                      ? new Date(ev.at).toLocaleString("en-IN", {
                        timeZone: "Asia/Kolkata",
                      })
                      : "—"}{" "}
                    · {ev.actor}
                    {ev.reference ? ` · Ref ${ev.reference}` : ""}
                  </small>
                  <p>{ev.detail}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}