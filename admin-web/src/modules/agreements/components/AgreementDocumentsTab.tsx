import { FileText, ShieldCheck } from "lucide-react";
import type { Row, SaleGuarantorLink, Workspace } from "../../../shared/types/model";
import { FinancialCopy, KycFiles } from "../../documents/pages/documents";

interface AgreementDocumentsTabProps {
  current: Row;
  owner: boolean;
  workspace: Workspace;
  onOpenReceipt: (loanId: string, receiptId: string) => void;
}

export function AgreementDocumentsTab({
  current,
  owner,
  workspace,
  onOpenReceipt,
}: AgreementDocumentsTabProps) {
  const isCash = current.sale_type === "cash";
  const guarantors = ((current.guarantors as SaleGuarantorLink[] | undefined) ?? []).filter(
    (g) => g.role_kind === "guarantor",
  );

  return (
    <div className="sale-module-stack">
      {!isCash && workspace.documents && (
        <div className="agreement-enroll-bar">
          <h3>
            <FileText size={16} aria-hidden="true" /> Financing agreement &amp; KFS
          </h3>
          <FinancialCopy api={workspace.documents} kind="agreement" source={current.id} />
        </div>
      )}

      {isCash && (
        <div className="agreement-enroll-bar">
          <h3>Cash sale invoice</h3>
          <p className="location-empty-note u-m-0">
            Sale #{current.id.slice(0, 8)} · Customer: {current.name} ·{" "}
            {new Date(current.accepted_at).toLocaleDateString("en-IN")}
          </p>
        </div>
      )}

      <div className="agreement-enroll-bar">
        <h3>Payment receipts ({current.entries.length})</h3>
        {current.entries.length === 0 ? (
          <p className="location-empty-note u-m-0">No payment receipts issued yet.</p>
        ) : (
          <div className="u-stack-xs">
            {(current.entries as Row[]).map((e) => (
              <div key={e.id} className="agreement-case-row">
                <span>
                  {e.ref} · {e.payment_mode || "cash"}
                </span>
                <button
                  type="button"
                  className="outline"
                  onClick={() => onOpenReceipt(e.loan || current.id, e.id)}
                >
                  View receipt
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {guarantors.length > 0 && (
        <div className="agreement-enroll-bar">
          <h3>
            <ShieldCheck size={16} aria-hidden="true" /> Guarantor acceptance records
          </h3>
          <div className="u-stack-xs">
            {guarantors.map((g) => (
              <div key={g.id} className="agreement-case-row">
                <div>
                  <strong>{g.guarantor_name}</strong> ({g.relationship_type})
                  <div>
                    <small>{g.acceptance_note || "Explicit guarantee acceptance recorded."}</small>
                  </div>
                </div>
                <small>
                  {g.accepted_at ? new Date(g.accepted_at).toLocaleDateString("en-IN") : "Recorded"}
                </small>
              </div>
            ))}
          </div>
        </div>
      )}

      {owner && workspace.documents && (
        <div className="agreement-enroll-bar">
          <h3>Customer photo, signature &amp; KYC</h3>
          <KycFiles key={current.customer} customer={current.customer} api={workspace.documents} />
        </div>
      )}
    </div>
  );
}
