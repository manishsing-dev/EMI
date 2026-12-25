import { Check, Download, FileText, Link2, UserMinus } from "lucide-react";
import type { Dispatch, ReactNode, SetStateAction } from "react";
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
  const visibleIds = customerDirectory.items.map((c) => c.id);
  const activeSelected = customerDirectory.items.filter((c) => selectedCustomers.includes(c.id));
  const allChecked = visibleIds.length > 0 && activeSelected.length === visibleIds.length;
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
    a.download = "emiguard-customers.csv";
    a.click();
    URL.revokeObjectURL(url);
  };
  const showActions = Boolean(owner && workspace.documents);
  return (
    <section className={"directory customers " + customerDirectory.view}>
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
          <div className="cust-selection-bar" role="region" aria-label="Selected customers">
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
      <div className="scroll cust-table-wrap">
        <table className="cust-table">
          <thead>
            <tr>
              <th className="cust-check-col">
                <label className="cust-check" aria-label="Select all customers on this page">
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
              <th>Customer</th>
              <th>Phone</th>
              <th>Agreements</th>
              <th>Balance</th>
              <th>Status</th>
              <th>Consent</th>
              {showActions && <th className="cust-actions-col">Actions</th>}
            </tr>
          </thead>
          <tbody>
            {customerDirectory.items.map((c) => {
              const status = String(c.tags.at(-1) || "No agreement");
              const checked = selectedCustomers.includes(c.id);
              const avatarTone = Number(String(c.phone || "").slice(-2)) % 5;
              const dueLabel = c.outstanding > 0
                ? (c.nextDue ? `Due ${date(c.nextDue, true)}` : "Active balance")
                : c.count > 0
                  ? "Settled"
                  : "No balance";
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
                        onChange={(e) => {
                          setSelectedCustomers((prev) =>
                            e.target.checked
                              ? Array.from(new Set([...prev, c.id]))
                              : prev.filter((cid) => cid !== c.id),
                          );
                        }}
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
                        <small className="cust-sub">{c.latestModel || "No financed device"}</small>
                      </span>
                    </button>
                  </td>
                  <td data-title="Phone">
                    <span className="cust-mono">{mask(c.phone)}</span>
                  </td>
                  <td data-title="Agreements">
                    <span className="cust-stack">
                      <span className="cust-primary-text">
                        {c.count} {c.count === 1 ? "agreement" : "agreements"}
                      </span>
                      <small className="cust-sub">{c.branchName || "—"}</small>
                    </span>
                  </td>
                  <td data-title="Balance">
                    <span className="cust-stack">
                      <strong className="cust-amount">{money(c.outstanding)}</strong>
                      <small className="cust-sub">{dueLabel}</small>
                    </span>
                  </td>
                  <td data-title="Status">
                    <span className="cust-status" data-status={status}>
                      <i aria-hidden="true" />
                      {status}
                    </span>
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
                        aria-label="Private documents"
                        title="Private documents"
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
        {!customerDirectory.items.length && (
          <p className="empty">No matching records</p>
        )}
      </div>
      {customerDirectory.footer}
    </section>
  );
}
