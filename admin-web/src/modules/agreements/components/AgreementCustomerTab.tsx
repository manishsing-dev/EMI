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
  return (
    <div className="sale-module-stack">
      <div className="agreement-enroll-bar">
        <h3>Device User &amp; verification</h3>
        <div className="terms-grid">
          <div>
            <small>Name</small>
            <span>{current.name}</span>
          </div>
          <div>
            <small>Mobile</small>
            <span>{mask(current.phone)}</span>
          </div>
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
          <button type="button" className="outline" onClick={onManageGuarantor}>
            Manage guarantors &amp; references ({Array.isArray(current.guarantors) ? current.guarantors.length : 0})
          </button>
        )}
      </div>

      {workspace.documents && (
        <div className="agreement-enroll-bar">
          <h3>Agreement copy</h3>
          <FinancialCopy
            api={workspace.documents}
            kind="agreement"
            source={current.id}
          />
        </div>
      )}

      {owner && workspace.documents && (
        <div className="agreement-enroll-bar">
          <h3>KYC documents</h3>
          <KycFiles key={current.customer} customer={current.customer} api={workspace.documents} />
        </div>
      )}
    </div>
  );
}
