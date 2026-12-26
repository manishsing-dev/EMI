import { Camera, Check, ChevronRight, Download, FileText, Link2, UserMinus } from "lucide-react";
import { useEffect, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import { EmptyState, StatusBadge } from "../../../design-system";
import { Archive } from "../../data/pages/archive";
import { WorkerProfileDialog } from "../components/WorkerProfileDialog";
import type { Row, Workspace } from "../../../shared/types/model";
import { csvCell } from "../../../design-system/utilities/format";
import { date, money } from "../../../shared/components/charts";
import { initials, mask } from "../../../shell/constants";

type ProfilePhotoLoader = NonNullable<NonNullable<Workspace["documents"]>["profilePhoto"]>;

function UserAvatar({ customer, name, load }: { customer: string; name: string; load?: ProfilePhotoLoader }) {
  const target = useRef<HTMLSpanElement>(null);
  const [photo, setPhoto] = useState<{ customer: string; url: string; loader: ProfilePhotoLoader } | null>(null);
  useEffect(() => {
    if (!load) return;
    let active = true;
    let objectUrl: string | undefined;
    let started = false;
    const begin = () => {
      if (started) return;
      started = true;
      void load(customer).then((blob) => {
        if (!active || !blob) return;
        objectUrl = URL.createObjectURL(blob);
        setPhoto({ customer, url: objectUrl, loader: load });
      }).catch(() => {});
    };
    const observer = typeof IntersectionObserver === "undefined" ? null :
      new IntersectionObserver((entries) => {
        if (entries.some((entry) => entry.isIntersecting)) { observer?.disconnect(); begin(); }
      });
    if (observer && target.current) observer.observe(target.current);
    else begin();
    return () => {
      active = false;
      observer?.disconnect();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [customer, load]);
  const current = photo?.customer === customer && photo.loader === load ? photo.url : null;
  return (
    <span ref={target} className="worker-rect-avatar" aria-hidden="true">
      {initials(name)}
      {current && <img src={current} alt="" loading="lazy" onError={(event) => { event.currentTarget.hidden = true; }} />}
    </span>
  );
}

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
  loans?: Row[];
  ledger?: Row[];
  onReload: () => Promise<void>;
  onOpenLoan?: (loan: Row) => void;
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
  loans = [],
  ledger = [],
  onReload,
  onOpenLoan,
  onOpenSalesForCustomer,
  onOpenAction,
}: WorkersPageProps) {
  const [profileCustomer, setProfileCustomer] = useState<{ row: Row; tab: "details" | "photos" | "sales" | "payments" } | null>(null);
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

  const exportSelected = () => {
    if (!activeSelected.length) return;
    const lines = [
      ["Device User", "Phone", "Agreements", "Balance", "Status", "Contact consent"].map(csvCell).join(","),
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
    <section className="directory customers workers-shell workers-directory">
      <div role="region" className="workers-kpi-strip workers-directory-summary" aria-label="Workers summary" tabIndex={0}>
        <div className="workers-kpi-card" data-tone="neutral">
          <span>Total</span>
          <strong className="ds-numeric">{items.length}</strong>
        </div>
        <div className="workers-kpi-card" data-tone="warning">
          <span>Active</span>
          <strong className="ds-numeric">{activeCount}</strong>
        </div>
        <div className="workers-kpi-card" data-tone="success">
          <span>Completed</span>
          <strong className="ds-numeric">{completedCount}</strong>
        </div>
        <div className="workers-kpi-card" data-tone="danger">
          <span>Overdue</span>
          <strong className="ds-numeric">{overdueCount}</strong>
        </div>
        <div className="workers-kpi-card" data-tone={totalPending > 0 ? "danger" : "success"}>
          <span>Pending</span>
          <strong className="ds-numeric">{money(totalPending)}</strong>
        </div>
        <div className="workers-kpi-card" data-tone="info">
          <span>Collected</span>
          <strong className="ds-numeric">{totalRepayment > 0 ? `${collectionPct}%` : "—"}</strong>
        </div>
      </div>

      <div className="workers-main">
        <div className="workers-filter-bar" role="region" aria-label="Workers filters">
          {customerDirectory.controls}
          {owner && workspace.archive && (
            <Archive
              kind="customer"
              records={unlinkedCustomers}
              save={workspace.archive}
              reload={onReload}
            />
          )}
        </div>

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

        {customerDirectory.view === "grid" ? (
          items.length === 0 ? (
            <EmptyState
              title="No matching device users"
              description="Adjust status filters or add a new device user profile."
            />
          ) : (
            <div className="workers-card-grid">
              {items.map((c) => {
                const hasAgreement = Number(c.count || 0) > 0;
                const status = hasAgreement ? String(c.tags.at(-1) || "Active") : "No agreement";
                const checked = selectedCustomers.includes(c.id);
                const dueLabel = c.outstanding > 0
                  ? (c.nextDue ? `Due ${date(c.nextDue, true)}` : "Pending balance")
                  : c.count > 0
                    ? "Settled"
                    : "No sales yet";

                return (
                  <article
                    key={c.id}
                    className={`worker-card worker-card-rect${checked ? " is-selected" : ""}`}
                    data-status={status}
                  >
                    <div className="worker-rect-main">
                      <div className="worker-rect-thumb">
                        <UserAvatar customer={c.id} name={c.name}
                          load={owner ? workspace.documents?.profilePhoto : undefined} />
                      </div>

                      <div className="worker-rect-body">
                        <div className="worker-rect-top">
                          <h3 className="worker-rect-name">
                            <button
                              type="button"
                              className="cust-person"
                              onClick={() => setProfileCustomer({ row: c, tab: "details" })}
                            >
                              {c.name}
                            </button>
                          </h3>
                        </div>
                        <p className="worker-rect-contact">
                          <span className="ds-mono">{mask(c.phone)}</span>
                          <span aria-hidden="true">·</span>
                          <span className="ds-numeric">{c.count} {c.count === 1 ? "sale" : "sales"}</span>
                          {Number(c.guaranteeCount || 0) > 0 ? (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="ds-numeric">
                                {c.guaranteeCount} {c.guaranteeCount === 1 ? "guarantee" : "guarantees"}
                              </span>
                            </>
                          ) : null}
                          {c.branchName ? (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{c.branchName}</span>
                            </>
                          ) : null}
                        </p>
                        <div className="worker-rect-status">
                          <StatusBadge status={status} />
                          {hasAgreement && !c.nextDue && <span className="worker-rect-due">{dueLabel}</span>}
                        </div>
                      </div>
                      <label className="worker-rect-check" aria-label={`Select ${c.name}`}>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => toggleSelect(c.id, e.target.checked)}
                          />
                        </label>
                    </div>

                    {hasAgreement ? (
                      <div className="worker-rect-finance">
                        <div>
                          <span>Pending balance</span>
                          <strong className="ds-numeric" data-pending={c.outstanding > 0}>{money(c.outstanding)}</strong>
                        </div>
                        <div>
                          <span>Next EMI</span>
                          <strong className="ds-numeric">{c.nextDue && c.nextDueAmount != null ? money(c.nextDueAmount) : "—"}</strong>
                          {c.nextDue && <small>Due {date(c.nextDue, true)}</small>}
                        </div>
                      </div>
                    ) : null}
                    <div className="worker-card-footer">
                      <button
                        type="button"
                        className="worker-view-btn worker-profile-link"
                        onClick={() => setProfileCustomer({ row: c, tab: "details" })}
                      >
                        View profile <ChevronRight size={16} aria-hidden="true" />
                      </button>
                      {showActions && (
                        <button
                          type="button"
                          className="outline"
                          title="Customer photo & KYC documents"
                          onClick={() => setProfileCustomer({ row: c, tab: "photos" })}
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
                  const hasAgreement = Number(c.count || 0) > 0;
                  const status = hasAgreement ? String(c.tags.at(-1) || "Active") : "No agreement";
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
                          onClick={() => setProfileCustomer({ row: c, tab: "details" })}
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
                          <strong className="cust-amount ds-numeric">{hasAgreement ? money(c.outstanding) : "—"}</strong>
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
                            onClick={() => setProfileCustomer({ row: c, tab: "photos" })}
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



      {profileCustomer && (
        <WorkerProfileDialog
          customer={profileCustomer.row}
          initialTab={profileCustomer.tab}
          loans={loans}
          ledger={ledger}
          owner={owner}
          workspace={workspace}
          onClose={() => setProfileCustomer(null)}
          onOpenLoan={(loan) => {
            if (onOpenLoan) onOpenLoan(loan);
            else onOpenSalesForCustomer(profileCustomer.row.name);
          }}
          onOpenSalesForCustomer={onOpenSalesForCustomer}
          onOpenAction={onOpenAction}
        />
      )}
    </section>
  );
}
