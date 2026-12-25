import type { ReactNode } from "react";
import type { Row } from "../../../shared/types/model";

type DisputesPageProps = {
  cases: Row[];
  list: Row[];
  renderTable: (head: string[], rows: ReactNode[]) => ReactNode;
  renderPerson: (loan: Row) => ReactNode;
};

export function DisputesPage({ cases, list, renderTable, renderPerson }: DisputesPageProps) {
  return (
    <section>
      {renderTable(
        ["Customer", "Reason", "Status"],
        cases
          .filter((c) => list.some((l) => l.id === c.loan))
          .map((c) => (
            <tr key={c.id}>
              <td>{renderPerson(list.find((l) => l.id === c.loan)!)}</td>
              <td>{c.reason}</td>
              <td>{c.resolution || "Review hold"}</td>
            </tr>
          )),
      )}
      <div className="pad">
        Open an agreement to submit or resolve a dispute.
      </div>
    </section>
  );
}
