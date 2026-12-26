import { useMemo, useState, type ReactNode } from "react";
import { Search } from "lucide-react";
import type { Row } from "../../../shared/types/model";
import "./disputes-workspace.scss";

type DisputesPageProps = {
  cases: Row[];
  list: Row[];
  renderTable: (head: string[], rows: ReactNode[]) => ReactNode;
  renderPerson: (loan: Row) => ReactNode;
};

export function DisputesPage({ cases, list, renderPerson }: DisputesPageProps) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const records = useMemo(() => {
    const loans = new Map(list.map((loan) => [loan.id, loan]));
    return cases.flatMap((dispute) => {
      const loan = loans.get(dispute.loan);
      return loan ? [{ dispute, loan }] : [];
    });
  }, [cases, list]);
  const held = records.filter(({ dispute }) => !dispute.resolution).length;
  const visible = records.filter(({ dispute, loan }) => {
    if (filter === "hold" && dispute.resolution) return false;
    if (filter === "recorded" && !dispute.resolution) return false;
    const needle = query.toLowerCase().trim();
    return [loan.name, loan.phone, loan.model, dispute.reason, dispute.resolution]
      .some((value) => String(value ?? "").toLowerCase().includes(needle));
  });

  return (
    <section className="disputes-workspace">
      <div className="disputes-metrics" aria-label="Dispute summary">
        <div><span>Visible disputes</span><strong>{records.length}</strong></div>
        <div><span>Review hold</span><strong>{held}</strong></div>
        <div><span>Resolution recorded</span><strong>{records.length - held}</strong></div>
      </div>
      <div className="disputes-filters">
        <label className="disputes-search">
          <Search aria-hidden="true" size={18} />
          <input aria-label="Search disputes" placeholder="Search disputes" value={query} onChange={(event) => setQuery(event.target.value)} />
        </label>
        <select aria-label="Filter by dispute status" value={filter} onChange={(event) => setFilter(event.target.value)}>
          <option value="all">All statuses</option>
          <option value="hold">Review hold</option>
          <option value="recorded">Resolution recorded</option>
        </select>
      </div>
      <div className="disputes-list-heading">
        <strong>Disputes</strong>
        <small>{visible.length} {visible.length === 1 ? "record" : "records"}</small>
      </div>
      {visible.length ? (
        <ul className="disputes-list">
          {visible.map(({ dispute, loan }) => (
            <li key={dispute.id} className="disputes-record">
              <div className="disputes-person">
                {renderPerson(loan)}
                <small>{[loan.phone, loan.model].filter(Boolean).join(" · ")}</small>
              </div>
              <div className="disputes-reason"><small>Reason</small><span>{dispute.reason}</span></div>
              <span className="disputes-state" data-hold={!dispute.resolution}>{dispute.resolution || "Review hold"}</span>
            </li>
          ))}
        </ul>
      ) : (
        <div className="disputes-empty">
          <strong>{records.length ? "No matching disputes" : "No disputes to review"}</strong>
          <p>{records.length ? "Try a different search or status." : "Disputes linked to your visible agreements will appear here."}</p>
        </div>
      )}
      <p className="disputes-guidance">Open an agreement to submit or resolve a dispute.</p>
    </section>
  );
}
