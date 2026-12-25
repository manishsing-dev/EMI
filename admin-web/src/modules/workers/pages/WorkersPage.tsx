import { Camera, Check, Download, FileText, Link2, UserMinus } from "lucide-react";
import type { Dispatch, ReactNode, SetStateAction } from "react";
import { EmptyState, StatusBadge } from "../../../design-system";
import { Archive } from "../../data/pages/archive";
import type { Row, Workspace } from "../../../shared/types/model";
import { csvCell } from "../../../design-system/utilities/format";
import { date, money } from "../../../shared/components/charts";
import { initials, mask } from "../../../shell/constants";

type WorkersPageProps = {
  customerDirectory: {
    view: string;
    items: Row[];
    controls: ReactNode;
    footer: ReactNode;
  };
  selectedCustomers: string[];
  setSelectedCustomers: Dispatch<SetStateAction<string[]>>;
  owner: boolean;
  workspace: Workspace;
  unlinkedCustomers: Row[];
  onReload: () => Promise<void>;
  onOpenSalesForCustomer: (name: string) => void;
  onOpenAction: (customerId: string, modal: string) => void;
};

export function WorkersPage({
  customerDirectory,
  selectedCustomers,
  setSelectedCustomers,
  owner,
  workspace,
  unlinkedCustomers,
  onReload,
  onOpenSalesForCustomer,
  onOpenAction,
}: WorkersPageProps) {
  const items = customerDirectory.items;
  const visibleIds = items.map((c) => c.id);
  const activeSelected = items.filter((c) => selectedCustomers.includes(c.id));
  const allChecked = visibleIds.length > 0 && activeSelected.length === visibleIds.length;
  const showActions = Boolean(owner && workspace.documents);

  const totalPending = items.reduce((acc, c) => acc + Number(c.outstanding || 0), 0);
  const totalPaid = items.reduce((acc, c) => acc + Number(c.totalPaid || 0), 0);
  const totalRepayment = totalPaid + totalPending;
  const collectionPct = totalRepayment > 0 ? Math.round((totalPaid / totalRepayment) * 100) : 0;
  const activeCount = items.filter((c) => c.tags.includes("Active")).length;
  const overdueCount = items.filter((c) => c.tags.includes("Overdue")).length;
  const completedCount = items.filter((c) => c.tags.includes("Completed")).length;
  const noAgreementCount = items.filter((c) => c.tags.includes("No agreement")).length;

  const exportSelected = () => {
    if (!activeSelected.length) return;
    const lines = [
      ["Customer", "Phone", "Agreements", "Balance", "Status", "Contact consent"].map(csvCell).join(","),
      ...activeSelected.map((c) => [
        c.name,
        mask(c.phone),
        c.count,
        (c.outstanding / 100).toFixed(2),
        c.tags.at(-1) || "",
        "Recorded",
      ].map(csvCell).join(",")),
    ];
    const url = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "emiguard-workers.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  function toggleSelect(customerId: string, checked: boolean) {
    setSelectedCustomers((prev) =>
      checked
        ? Array.from(new Set([...prev, customerId]))
        : prev.filter((cid) => cid !== customerId),
    );
  }

  return (
    <section className="directory customers workers-shell">
      <div className="workers-main">
        {customerDirectory.controls}

        <div className="cust-toolbar-row">
          {owner && workspace.archive ? (
            <Archive
              kind="customer"
              records={unlinkedCustomers}
              save={workspace.archive}
              reload={onReload}
            />
          ) : (
            <span />
          )}
          {activeSelected.length > 0 && (
            <div className="cust-selection-bar" role="region" aria-label="Selected workers">
              <span>{activeSelected.length} selected</span>
              <button type="button" className="cust-sel-btn" onClick={exportSelected}>
                <Download size={14} /> Export CSV
              </button>
              <button
                type="button"
                className="cust-sel-btn subtle"
                onClick={() => setSelectedCustomers([])}
              >
                Clear
              </button>
            </div>
          )}
        </div>

        {customerDirectory.view === "grid" ? (
          items.length === 0 ? (
            <EmptyState
              title="No matching workers"
              description="Adjust status filters or add a new customer profile."
            />
          ) : (
            <div className="workers-card-grid">
              {items.map((c) => {
                const status = String(c.tags.at(-1) || "No agreement");
                const checked = selectedCustomers.includes(c.id);
                const avatarTone = Number(String(c.phone || "").slice(-2)) % 5;
                const paidAmt = Number(c.totalPaid || 0);
                const totalAmt = Number(c.totalRepayment || c.outstanding || 0);
                const pct = totalAmt > 0 ? Math.min(100, Math.round((paidAmt / totalAmt) * 100)) : 0;
                const dueLabel = c.outstanding > 0
                  ? (c.nextDue ? `Due ${date(c.nextDue, true)}` : "Pending balance")
                  : c.count > 0
                    ? "Settled"
                    : "No sales yet";

                return (
                  <article
                    key={c.id}
                    className={`worker-card${checked ? " is-selected" : ""}`}
                    data-status={status}
                  >
                    <div className="worker-card-top">
                      <label className="worker-card-check" aria-label={`Select ${c.name}`}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => toggleSelect(c.id, e.target.checked)}
                        />
                      </label>
                      <StatusBadge status={status} />
                    </div>

                    <div className="worker-card-identity">
                      <div className="worker-avatar-wrap">
                        <span
                          aria-hidden="true"
                          className={`worker-avatar avatar a${Number.isNaN(avatarTone) ? 0 : avatarTone}`}
                        >
                          {initials(c.name)}
                        </span>
                        <span className="worker-status-dot" data-status={status} aria-hidden="true" />
                      </div>
                      <h3 className="worker-card-name">{c.name}</h3>
                      <p className="worker-card-phone ds-mono">{mask(c.phone)}</p>
                    </div>

                    <div className="worker-card-stats">
                      <div>
                        <strong className="ds-numeric">{c.count}</strong>
                        <span>{c.count === 1 ? "Sale" : "Sales"}</span>
                      </div>
                      <div>
                        <strong className="ds-numeric">{money(c.outstanding)}</strong>
                        <span>Pending</span>
                      </div>
                      <div>
                        <strong>{c.branchName || "—"}</strong>
                        <span>Branch</span>
                      </div>
                    </div>

                    <div className="worker-progress-block">
                      <div className="worker-progress-label">
                        <span>{dueLabel}</span>
                        <span className="ds-numeric">{pct}%</span>
                      </div>
                      <div className="worker-progress-track" aria-hidden="true">
                        <div
                          className="worker-progress-fill"
                          data-status={status}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>

                    <div className="worker-card-footer">
                      <button
                        type="button"
                        className="outline"
                        onClick={() => onOpenSalesForCustomer(c.name)}
                      >
                        View sales
                      </button>
                      {showActions && (
                        <button
                          type="button"
                          className="outline"
                          title="Customer photo & KYC documents"
                          onClick={() => onOpenAction(c.id, "Private documents")}
                        >
                          <Camera size={14} aria-hidden="true" />
                          <span>Photo</span>
                        </button>
                      )}
                      {showActions && workspace.linkCustomer && (
                        <button
                          type="button"
                          className="cust-icon-btn is-neutral"
                          aria-label="Link customer account"
                          title="Link customer account"
                          onClick={() => onOpenAction(c.id, "Link customer account")}
                        >
                          <Link2 size={14} />
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )
        ) : (
          <div className="scroll cust-table-wrap">
            <table className="cust-table">
              <thead>
                <tr>
                  <th className="cust-check-col">
                    <label className="cust-check" aria-label="Select all workers on this page">
                      <input
                        type="checkbox"
                        checked={allChecked}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedCustomers((prev) => Array.from(new Set([...prev, ...visibleIds])));
                          } else {
                            setSelectedCustomers((prev) => prev.filter((cid) => !visibleIds.includes(cid)));
                          }
                        }}
                      />
                      <span className="cust-check-box" aria-hidden="true">
                        {allChecked && <Check size={11} strokeWidth={3} />}
                      </span>
                    </label>
                  </th>
                  <th>Person</th>
                  <th>Phone</th>
                  <th>Sales</th>
                  <th className="ds-align-right">Pending</th>
                  <th>Status</th>
                  <th>Consent</th>
                  {showActions && <th className="cust-actions-col">Actions</th>}
                </tr>
              </thead>
              <tbody>
                {items.map((c) => {
                  const status = String(c.tags.at(-1) || "No agreement");
                  const checked = selectedCustomers.includes(c.id);
                  const avatarTone = Number(String(c.phone || "").slice(-2)) % 5;
                  const dueLabel = c.outstanding > 0
                    ? (c.nextDue ? `Due ${date(c.nextDue, true)}` : "Pending balance")
                    : c.count > 0
                      ? "Settled"
                      : "No sales";
                  return (
                    <tr
                      key={c.id}
                      data-status={status}
                      data-selected={checked ? "true" : undefined}
                    >
                      <td className="cust-check-col">
                        <label className="cust-check" aria-label={`Select ${c.name}`}>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => toggleSelect(c.id, e.target.checked)}
                          />
                          <span className="cust-check-box" aria-hidden="true">
                            {checked && <Check size={11} strokeWidth={3} />}
                          </span>
                        </label>
                      </td>
                      <td className="cust-primary-cell">
                        <button
                          type="button"
                          className="cust-person"
                          onClick={() => onOpenSalesForCustomer(c.name)}
                        >
                          <span aria-hidden="true" className={"avatar a" + (Number.isNaN(avatarTone) ? 0 : avatarTone)}>
                            {initials(c.name)}
                          </span>
                          <span className="cust-stack">
                            <span className="cust-name">{c.name}</span>
                            <small className="cust-sub">{c.branchName || "Personal profile"}</small>
                          </span>
                        </button>
                      </td>
                      <td data-title="Phone">
                        <span className="cust-mono">{mask(c.phone)}</span>
                      </td>
                      <td data-title="Sales">
                        <span className="cust-primary-text ds-numeric">
                          {c.count} {c.count === 1 ? "sale" : "sales"}
                        </span>
                      </td>
                      <td data-title="Pending" className="ds-align-right">
                        <span className="cust-stack">
                          <strong className="cust-amount ds-numeric">{money(c.outstanding)}</strong>
                          <small className="cust-sub">{dueLabel}</small>
                        </span>
                      </td>
                      <td data-title="Status">
                        <StatusBadge status={status} />
                      </td>
                      <td data-title="Consent">
                        <span className="cust-consent">
                          <Check size={13} strokeWidth={2.5} aria-hidden="true" />
                          Recorded
                        </span>
                      </td>
                      {showActions && (
                        <td className="record-actions cust-actions-cell">
                          <button
                            type="button"
                            className="cust-icon-btn is-info"
                            aria-label="Customer photo and private documents"
                            title="Photo & private documents"
                            onClick={() => onOpenAction(c.id, "Private documents")}
                          >
                            <FileText size={15} />
                          </button>
                          {workspace.linkCustomer && (
                            <button
                              type="button"
                              className="cust-icon-btn is-neutral"
                              aria-label="Link account"
                              title="Link customer account"
                              onClick={() => onOpenAction(c.id, "Link customer account")}
                            >
                              <Link2 size={15} />
                            </button>
                          )}
                          {workspace.unlinkCustomer && (
                            <button
                              type="button"
                              className="cust-icon-btn is-danger"
                              aria-label="Remove access"
                              title="Remove customer access"
                              onClick={() => onOpenAction(c.id, "Remove customer access")}
                            >
                              <UserMinus size={15} />
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!items.length && <p className="empty">No matching records</p>}
          </div>
        )}

        {customerDirectory.footer}
      </div>

      <aside className="workers-summary-panel" aria-label="People summary">
        <div className="workers-summary-head">
          <span className="dashboard-eyebrow">SUMMARY</span>
          <h3>{items.length} {items.length === 1 ? "person" : "people"}</h3>
        </div>

        <div className="workers-ring-wrap">
          <div
            className="workers-ring"
            style={{ "--workers-pct": `${collectionPct}%` } as React.CSSProperties}
          >
            <div className="workers-ring-inner">
              <span>Collected</span>
              <strong className="ds-numeric">{collectionPct}%</strong>
            </div>
          </div>
        </div>

        <div className="workers-kpi-grid">
          <div className="workers-kpi-tile" data-tone="info">
            <span>Total</span>
            <strong className="ds-numeric">{items.length}</strong>
          </div>
          <div className="workers-kpi-tile" data-tone="success">
            <span>Completed</span>
            <strong className="ds-numeric">{completedCount}</strong>
          </div>
          <div className="workers-kpi-tile" data-tone="warning">
            <span>Active</span>
            <strong className="ds-numeric">{activeCount}</strong>
          </div>
          <div className="workers-kpi-tile" data-tone="danger">
            <span>Overdue</span>
            <strong className="ds-numeric">{overdueCount}</strong>
          </div>
        </div>

        <div className="workers-summary-balance">
          <span>Pending across view</span>
          <strong className="ds-numeric">{money(totalPending)}</strong>
          <small>{noAgreementCount} without active sales</small>
        </div>
      </aside>
    </section>
  );
}
