import { FileText, ReceiptText, ShieldCheck, UserCheck } from "lucide-react";
import { Badge, Button, EmptyState } from "../../../design-system";
import type {
  Row,
  SaleGuarantorLink,
  Workspace,
} from "../../../shared/types/model";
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
  const guarantors = (
    (current.guarantors as SaleGuarantorLink[] | undefined) ?? []
  ).filter((g) => g.role_kind === "guarantor");

  return (
    <div className="sale-module-stack">
      {!isCash && workspace.documents && (
        <section className="agreement-card" aria-label="Financing agreement and KFS">
          <div className="agreement-card-head">
            <div className="agreement-card-title-group">
              <h3>
                <FileText size={16} aria-hidden="true" /> Financing agreement &amp; KFS
              </h3>
              <p className="ds-caption">
                Signed Key Fact Statement and customer financing terms.
              </p>
            </div>
          </div>
          <div className="agreement-document-content">
            <FinancialCopy api={workspace.documents} kind="agreement" source={current.id} />
          </div>
        </section>
      )}

      {isCash && (
        <section className="agreement-card" aria-label="Cash sale invoice">
          <div className="agreement-card-head">
            <div className="agreement-card-title-group">
              <h3>
                <FileText size={16} aria-hidden="true" /> Cash sale invoice
              </h3>
              <p className="ds-caption">
                Sale #{current.id.slice(0, 8)} · Customer: {current.name} ·{" "}
                {new Date(current.accepted_at).toLocaleDateString("en-IN")}
              </p>
            </div>
          </div>
        </section>
      )}

      <section className="agreement-card" aria-label="Payment receipts">
        <div className="agreement-card-head">
          <div className="agreement-card-title-group">
            <h3>
              <ReceiptText size={16} aria-hidden="true" /> Payment receipts (
              {current.entries.length})
            </h3>
          </div>
        </div>

        {current.entries.length === 0 ? (
          <EmptyState
            icon={<ReceiptText size={20} />}
            title="No payment receipts issued yet"
            description="Receipts generated from collected installments will appear here."
          />
        ) : (
          <div className="agreement-list">
            {(current.entries as Row[]).map((e) => (
              <div key={e.id} className="agreement-list-row">
                <div className="agreement-list-row-main">
                  <div className="agreement-list-row-title">
                    <span className="ds-mono">{e.ref}</span>
                    <Badge tone="neutral">{e.payment_mode || "cash"}</Badge>
                  </div>
                </div>
                <div className="agreement-list-row-end">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => onOpenReceipt(e.loan || current.id, e.id)}
                  >
                    View receipt
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {guarantors.length > 0 && (
        <section className="agreement-card" aria-label="Guarantor acceptance records">
          <div className="agreement-card-head">
            <div className="agreement-card-title-group">
              <h3>
                <ShieldCheck size={16} aria-hidden="true" /> Guarantor acceptance records
              </h3>
            </div>
          </div>
          <div className="agreement-list">
            {guarantors.map((g) => (
              <div key={g.id} className="agreement-list-row">
                <div className="agreement-list-row-main">
                  <div className="agreement-list-row-title">
                    <span>{g.guarantor_name}</span>
                    <Badge tone="success">{g.relationship_type}</Badge>
                  </div>
                  <div className="agreement-list-row-meta">
                    <span>
                      {g.acceptance_note || "Explicit guarantee acceptance recorded."}
                    </span>
                  </div>
                </div>
                <div className="agreement-list-row-end">
                  <span className="ds-caption ds-numeric">
                    {g.accepted_at
                      ? new Date(g.accepted_at).toLocaleDateString("en-IN")
                      : "Recorded"}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {owner && workspace.documents && (
        <section className="agreement-card" aria-label="Customer KYC files">
          <div className="agreement-card-head">
            <div className="agreement-card-title-group">
              <h3>
                <UserCheck size={16} aria-hidden="true" /> Customer photo, signature &amp; KYC
              </h3>
            </div>
          </div>
          <div className="agreement-document-content agreement-kyc-content">
            <KycFiles key={current.customer} customer={current.customer} api={workspace.documents} />
          </div>
        </section>
      )}
    </div>
  );
}