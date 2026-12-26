import { FileText, ShieldCheck, User, Users } from "lucide-react";
import { Button } from "../../../design-system";
import type { Row, Workspace } from "../../../shared/types/model";
import { mask } from "../../../shell/constants";
import { FinancialCopy, KycFiles } from "../../documents/pages/documents";

interface AgreementCustomerTabProps {
  current: Row;
  clerk: boolean;
  owner: boolean;
  workspace: Workspace;
  onManageGuarantor: () => void;
}

export function AgreementCustomerTab({
  current,
  clerk,
  owner,
  workspace,
  onManageGuarantor,
}: AgreementCustomerTabProps) {
  const guarantorCount = Array.isArray(current.guarantors)
    ? current.guarantors.length
    : 0;

  return (
    <div className="sale-module-stack">
      <section className="agreement-card agreement-customer-verification" aria-label="Device user verification">
        <div className="agreement-card-head">
          <div className="agreement-card-title-group">
            <h3>
              <User size={16} aria-hidden="true" /> Device User &amp; verification
            </h3>
            <p className="ds-caption">
              Customer and branch signatory recorded on this agreement.
            </p>
          </div>

        </div>

        <div className="agreement-user-identity">
          <span className="agreement-user-avatar" aria-hidden="true">
            {String(current.name || "").trim().split(/\s+/).slice(0, 2).map(part => part.charAt(0)).join("").toUpperCase() || "U"}
          </span>
          <div>
            <strong>{current.name}</strong>
            <span className="ds-caption">Mobile <span className="ds-mono">{mask(current.phone)}</span></span>
          </div>
        </div>
        <div className="terms-grid">
          <div>
            <small>Branch</small>
            <span>{current.branch}</span>
          </div>
          <div>
            <small>Signed by</small>
            <span>{current.signer}</span>
          </div>
        </div>
          {!clerk && (
            <div className="agreement-card-actions">
              <Button
                variant="outline"
                size="sm"
                leftIcon={<Users size={14} />}
                onClick={onManageGuarantor}
              >
                Guarantors &amp; references ({guarantorCount})
              </Button>
            </div>
          )}
      </section>

      {workspace.documents && (
        <section className="agreement-card" aria-label="Agreement copy">
          <div className="agreement-card-head">
            <div className="agreement-card-title-group">
              <h3>
                <FileText size={16} aria-hidden="true" /> Agreement copy
              </h3>
            </div>
          </div>
          <div className="agreement-document-content">
            <FinancialCopy api={workspace.documents} kind="agreement" source={current.id} />
          </div>
        </section>
      )}

      {owner && workspace.documents && (
        <section className="agreement-card" aria-label="KYC documents">
          <div className="agreement-card-head">
            <div className="agreement-card-title-group">
              <h3>
                <ShieldCheck size={16} aria-hidden="true" /> KYC documents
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