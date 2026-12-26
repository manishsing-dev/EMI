import { useState } from "react";
import { createPortal } from "react-dom";
import { ArrowRight, Camera, FileText, Link2, Receipt, User, UserMinus, X } from "lucide-react";
import { StatusBadge } from "../../../design-system";
import { KycFiles } from "../../documents/pages/documents";
import { date, money } from "../../../shared/components/charts";
import type { Row, Workspace } from "../../../shared/types/model";
import { initials, mask } from "../../../shell/constants";

type ProfileTab = "details" | "photos" | "sales" | "payments";

type WorkerProfileDialogProps = {
  customer: Row;
  loans: Row[];
  ledger: Row[];
  owner: boolean;
  workspace: Workspace;
  onClose: () => void;
  onOpenLoan: (loan: Row) => void;
  onOpenSalesForCustomer: (name: string) => void;
  onOpenAction: (customerId: string, modal: string) => void;
  initialTab?: ProfileTab;
};

export function WorkerProfileDialog({
  customer,
  loans,
  ledger,
  owner,
  workspace,
  onClose,
  onOpenLoan,
  onOpenSalesForCustomer,
  onOpenAction,
  initialTab = "details",
}: WorkerProfileDialogProps) {
  const [tab, setTab] = useState<ProfileTab>(initialTab);
  const personLoans = loans.filter(
    (l) => l.customer === customer.id || l.customer_id === customer.id,
  );
  const loanIds = new Set(personLoans.map((l) => l.id));
  const personPayments = ledger.filter((p) => loanIds.has(p.loan || p.agreement || p.agreement_id));
  const status = String(
    customer.tags?.at?.(-1) || (personLoans.length ? "Active" : "No agreement"),
  );
  const avatarTone = Number(String(customer.phone || "").slice(-2)) % 5;
  const paidAmt = Number(customer.totalPaid || 0);
  const pendingAmt = Number(customer.outstanding || 0);

  return createPortal(
    <div
      className="worker-profile-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="worker-profile-sheet"
        aria-label={`${customer.name} profile`}
      >
        <div className="worker-profile-header">
          <div className="worker-profile-identity">
            <span aria-hidden="true" className={`avatar a${Number.isNaN(avatarTone) ? 0 : avatarTone}`}>
              {initials(customer.name)}
            </span>
            <span className="cust-stack">
              <strong className="cust-name">{customer.name}</strong>
              <small className="cust-sub">
                <span className="ds-mono">{mask(customer.phone)}</span>
                {customer.branchName ? ` · ${customer.branchName}` : ""}
                {customer.occupation ? ` · ${customer.occupation}` : ""}
              </small>
            </span>
          </div>
          <div className="worker-profile-actions">
            <StatusBadge status={status} />
            <button type="button" className="outline" aria-label="Close profile" onClick={onClose}>
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="workers-kpi-strip" role="region" aria-label="Device user summary">
          <div className="workers-kpi-card" data-tone="neutral">
            <span>Sales</span>
            <strong className="ds-numeric">{personLoans.length}</strong>
          </div>
          <div className="workers-kpi-card" data-tone="success">
            <span>Paid</span>
            <strong className="ds-numeric">{money(paidAmt)}</strong>
          </div>
          <div className="workers-kpi-card" data-tone={pendingAmt > 0 ? "danger" : "success"}>
            <span>Pending</span>
            <strong className="ds-numeric">{money(pendingAmt)}</strong>
          </div>
          <div className="workers-kpi-card" data-tone="info">
            <span>Guarantees</span>
            <strong className="ds-numeric">{Number(customer.guaranteeCount || 0)}</strong>
          </div>
        </div>

        <div className="sale-workspace-tabs" role="tablist" aria-label="Profile sections">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "details"}
            className={tab === "details" ? "primary" : "outline"}
            onClick={() => setTab("details")}
          >
            <User size={14} /> Personal details
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "photos"}
            className={tab === "photos" ? "primary" : "outline"}
            onClick={() => setTab("photos")}
          >
            <Camera size={14} /> Photos &amp; KYC
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "sales"}
            className={tab === "sales" ? "primary" : "outline"}
            onClick={() => setTab("sales")}
          >
            <FileText size={14} /> Sales &amp; EMI ({personLoans.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "payments"}
            className={tab === "payments" ? "primary" : "outline"}
            onClick={() => setTab("payments")}
          >
            <Receipt size={14} /> Payments ({personPayments.length})
          </button>
        </div>

        {tab === "details" && (
          <div className="card">
            <div className="compact-status-grid">
              <div>
                <span>Full name</span>
                <strong>{customer.name || "—"}</strong>
              </div>
              <div>
                <span>Mobile number</span>
                <strong className="ds-mono">{customer.phone || mask(customer.phone) || "—"}</strong>
              </div>
              <div>
                <span>Alternative mobile</span>
                <strong className="ds-mono">{customer.alt_phone || customer.altPhone || "—"}</strong>
              </div>
              <div>
                <span>Email</span>
                <strong>{customer.email || "—"}</strong>
              </div>
              <div>
                <span>Occupation</span>
                <strong>{customer.occupation || "—"}</strong>
              </div>
              <div>
                <span>Branch</span>
                <strong>{customer.branchName || customer.branch || "—"}</strong>
              </div>
              <div>
                <span>Address</span>
                <strong>{customer.address || "—"}</strong>
              </div>
              <div>
                <span>Contact consent</span>
                <strong>Recorded</strong>
              </div>
              {customer.notes ? (
                <div>
                  <span>Notes</span>
                  <strong>{customer.notes}</strong>
                </div>
              ) : null}
            </div>
          </div>
        )}

        {tab === "photos" && (
          <div className="card">
            {owner && workspace.documents ? (
              <KycFiles key={customer.id} customer={customer.id} api={workspace.documents} />
            ) : (
              <p className="empty">Owner access is required to view or upload private photos and KYC documents.</p>
            )}
          </div>
        )}

        {tab === "sales" && (
          <div className="card">
            {personLoans.length === 0 ? (
              <p className="empty">No sales recorded for this device user yet.</p>
            ) : (
              <div className="scroll">
                <table className="cust-table">
                  <thead>
                    <tr>
                      <th>Device</th>
                      <th>Next due</th>
                      <th className="ds-align-right">Balance</th>
                      <th>Status</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {personLoans.map((l) => (
                      <tr key={l.id}>
                        <td>
                          <span className="cust-stack">
                            <strong>{l.device?.model || l.model || "Device"}</strong>
                            <small className="cust-sub ds-mono">
                              #{String(l.id).slice(0, 8)}
                            </small>
                          </span>
                        </td>
                        <td>{l.nextDue ? date(l.nextDue, true) : "—"}</td>
                        <td className="ds-align-right ds-numeric">
                          <strong>{money(Number(l.outstanding ?? l.balance ?? 0))}</strong>
                        </td>
                        <td>
                          <StatusBadge status={String(l.status || "Active")} />
                        </td>
                        <td>
                          <button
                            type="button"
                            className="outline"
                            onClick={() => {
                              onClose();
                              onOpenLoan(l);
                            }}
                          >
                            Open <ArrowRight size={13} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {tab === "payments" && (
          <div className="card">
            {personPayments.length === 0 ? (
              <p className="empty">No payments recorded for this device user yet.</p>
            ) : (
              <div className="scroll">
                <table className="cust-table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Reference</th>
                      <th>Method</th>
                      <th className="ds-align-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {personPayments.map((p, idx) => (
                      <tr key={p.id || idx}>
                        <td>{p.posted || p.day || p.date ? date(p.posted || p.day || p.date, true) : "—"}</td>
                        <td className="ds-mono">{p.ref || p.reference || "—"}</td>
                        <td>{p.payment_mode || p.mode || p.method || "—"}</td>
                        <td className="ds-align-right ds-numeric">
                          <strong>{money(Math.abs(Number(p.amount || 0)))}</strong>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        <div className="worker-profile-footer">
          <div className="worker-profile-actions">
            {owner && workspace.linkCustomer && (
              <button
                type="button"
                className="outline"
                onClick={() => {
                  onClose();
                  onOpenAction(customer.id, "Link customer account");
                }}
              >
                <Link2 size={14} /> Link account
              </button>
            )}
            {owner && workspace.unlinkCustomer && (
              <button
                type="button"
                className="outline"
                onClick={() => {
                  onClose();
                  onOpenAction(customer.id, "Remove customer access");
                }}
              >
                <UserMinus size={14} /> Remove access
              </button>
            )}
          </div>
          <button
            type="button"
            className="primary"
            onClick={() => {
              onClose();
              onOpenSalesForCustomer(customer.name);
            }}
          >
            View all in Sales <ArrowRight size={14} />
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
