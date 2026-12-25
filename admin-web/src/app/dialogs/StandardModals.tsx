import type { ReactNode } from "react";
import { date, money } from "../../shared/components/charts";
import type { Row, Workspace } from "../../shared/types/model";
import { mask } from "../../shell/constants";
import { EnrollmentScan } from "../../modules/devices/pages/enrollment-scan";
import { FinancialCopy, KycFiles } from "../../modules/documents/pages/documents";
import { formCash, formConfirm, formField, submitButton } from "../lib/formHelpers";

interface StandardModalsProps {
  modal: string;
  id: string;
  receipt: string;
  busy: boolean;
  owner: boolean;
  branch: string;
  branches: string[];
  workspace: Workspace;
  customers: Row[];
  list: Row[];
  payments: Row[];
  alerts: Row[];
  current: Row | undefined;
  entry: Row | undefined;
  printButton: ReactNode;
  pick: (loanId: string) => void;
  show: (nextModal: string) => void;
  go: (pageIndex: number) => void;
  open: (loan: Row) => void;
}

export function StandardModals({
  modal,
  id,
  receipt,
  busy,
  owner,
  branch,
  branches,
  workspace,
  customers,
  list,
  payments,
  alerts,
  current,
  entry,
  printButton,
  pick,
  show,
  go,
  open,
}: StandardModalsProps) {
  const button = (label: string) => submitButton(label, busy);

  return (
    <>
      {modal === "Remove customer access" && workspace.unlinkCustomer && (
        <>
          <p>
            Remove online statement access for{" "}
            {customers.find((customer) => customer.id === id)?.name}.
          </p>
          {formConfirm("I confirm removal of this customer's online access")}
          {button("Remove access")}
        </>
      )}
      {modal === "Link customer account" && workspace.linkCustomer && (
        <>
          <p>
            Enable access for {customers.find((customer) => customer.id === id)?.name}.
            The customer must verify this email and sign in within 24 hours.
          </p>
          {formField("Verified email", "email", "", "email")}
          {formConfirm("I verified that this account belongs to this customer")}
          {button("Save invitation")}
        </>
      )}
      {modal === "Private documents" && owner && workspace.documents && (
        <KycFiles key={id} customer={id} api={workspace.documents} />
      )}
      {modal === "Add customer" && (
        <>
          <div className="fields">
            {formField("Full name", "name")}
            {formField("Mobile number", "phone", "", "tel", {
              pattern: "[0-9]{10}",
              maxLength: 10,
            })}
            {workspace.retail?.upsertCustomerProfile && (
              <>
                <label>
                  Alternative mobile (optional)
                  <input name="altPhone" type="tel" pattern="[0-9]{10}" maxLength={10} />
                </label>
                <label>
                  Email (optional)
                  <input name="email" type="email" maxLength={160} />
                </label>
                <label>
                  Occupation (optional)
                  <input name="occupation" maxLength={120} placeholder="e.g. Store supervisor" />
                </label>
                <label>
                  Address (optional)
                  <input name="address" maxLength={400} placeholder="House / street / city" />
                </label>
                <label>
                  Notes (optional)
                  <input name="notes" maxLength={500} placeholder="Internal note" />
                </label>
              </>
            )}
          </div>
          {formConfirm("Device User consented to contact data storage")}
          {button("Save Device User")}
        </>
      )}
      {modal === "Add device" && (
        <>
          <div className="fields">
            {(workspace.compliance || workspace.retail?.upsertDeviceMaster) && (
              <label>
                Brand (optional)
                <input name="brand" maxLength={60} placeholder="e.g. Samsung" />
              </label>
            )}
            {formField("Model", "model")}
            {formField("Serial number", "serial", "", "text", { minLength: 5 })}
            {(workspace.compliance || workspace.retail?.upsertDeviceMaster) && (
              <>
                <label>
                  IMEI-1 (15 digits, optional)
                  <input name="imei1" pattern="[0-9]{15}" maxLength={15} inputMode="numeric" />
                </label>
                <label>
                  IMEI-2 (15 digits, optional)
                  <input name="imei2" pattern="[0-9]{15}" maxLength={15} inputMode="numeric" />
                </label>
                {workspace.retail?.upsertDeviceMaster && (
                  <>
                    <label>
                      RAM (GB, optional)
                      <input name="ramGb" type="number" min="1" max="256" placeholder="8" />
                    </label>
                    <label>
                      Storage (GB, optional)
                      <input name="storageGb" type="number" min="8" max="4096" placeholder="128" />
                    </label>
                    <label>
                      Color (optional)
                      <input name="color" maxLength={60} placeholder="Midnight Blue" />
                    </label>
                    <label>
                      Condition
                      <select name="condition" defaultValue="new">
                        <option value="new">New</option>
                        <option value="open_box">Open box</option>
                        <option value="refurbished">Refurbished</option>
                        <option value="used">Used</option>
                      </select>
                    </label>
                    <label>
                      Warranty until (optional)
                      <input name="warrantyUntil" type="date" />
                    </label>
                  </>
                )}
                <label>
                  Purchase price (optional)
                  <input name="purchasePrice" type="number" min="0" step="0.01" />
                </label>
                <label>
                  Default down payment (optional)
                  <input name="downPayment" type="number" min="0" step="0.01" />
                </label>
              </>
            )}
            <label>
              Branch
              <select name="branch" defaultValue={branch || branches[0]}>
                {branches.map((b) => (
                  <option key={b}>{b}</option>
                ))}
              </select>
            </label>
          </div>
          {button("Add to inventory")}
        </>
      )}
      {modal === "Open Android registration" && owner && workspace.lookupEnrollment && (
        <>
          <EnrollmentScan busy={busy} />
          {button("Open registration")}
        </>
      )}
      {modal === "Collection alerts" &&
        alerts.map((l) => (
          <button type="button" className="row" key={l.id} onClick={() => open(l)}>
            {l.name}
            <b>
              {l.status} · {money(l.late + l.due)}
            </b>
          </button>
        ))}
      {modal === "Record payment" && (
        <>
          <label>
            Agreement
            <select required value={id} onChange={(e) => pick(e.target.value)}>
              <option value="">Select customer</option>
              {list
                .filter((l) => l.balance && !l.onHold)
                .map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name} · {l.model} · {money(l.balance)}
                  </option>
                ))}
            </select>
          </label>
          {current && (
            <div key={id}>
              {formCash(
                "Cash received",
                "amount",
                String((current.next ? current.next.remaining : current.balance) / 100),
                0.01,
                current.balance / 100,
              )}
            </div>
          )}
          {workspace.compliance && (
            <label>
              Payment mode
              <select name="paymentMode" defaultValue="cash">
                <option value="cash">Cash</option>
                <option value="upi">UPI</option>
                <option value="bank_transfer">Bank transfer</option>
              </select>
            </label>
          )}
          {formField("Unique payment reference", "ref")}
          {formConfirm("I confirm receipt of this payment")}
          {button("Post payment")}
        </>
      )}
      {modal === "Cash receipt" && entry && current && (
        <>
          <b>
            {current.name} · {current.model}
          </b>
          <div>
            {entry.ref} · {date(entry.day, true)}
          </div>
          <strong>{money(entry.amount)}</strong>
          {entry.reason}
          {owner && workspace.compliance && (
            <div className="financing-hero-actions">
              <button
                type="button"
                className="outline"
                onClick={() => show("Signed handover")}
              >
                Record signed handover
              </button>
              {current.balance === 0 && (
                <button
                  type="button"
                  className="outline"
                  onClick={() => (workspace.returns ? go(15) : show("Record device return"))}
                >
                  Record device return
                </button>
              )}
            </div>
          )}
          {printButton}
          {workspace.documents && (
            <FinancialCopy
              api={workspace.documents}
              kind={entry.undo ? "reversal" : "receipt"}
              source={entry.id}
            />
          )}
          {owner &&
            !entry.undo &&
            (payments.some((e) => e.undo === receipt) ? (
              "Reversed"
            ) : (
              <button type="button" onClick={() => show("Reverse payment")}>
                Reverse payment
              </button>
            ))}
        </>
      )}
      {["Reverse payment", "Open dispute", "Resolve dispute"].includes(modal) && (
        <>
          {modal === "Reverse payment" && entry && (
            <b>
              {entry.ref} · {money(entry.amount)}
            </b>
          )}
          {formField(modal === "Resolve dispute" ? "Resolution" : "Reason", "reason")}
          {formConfirm("Confirm this action")}
          {button(modal)}
        </>
      )}
      {modal === "Signed handover" && current && workspace.compliance && (
        <>
          <b>
            {current.name} · {current.model}
          </b>
          {formConfirm("Box seal verified intact at handover")}
          {formConfirm("Device IMEI-1/IMEI-2 matched box label")}
          {formConfirm("KFS, EMI schedule, and GRO details explained to customer")}
          {formConfirm("RBI-2026 Device Owner restriction & 1-hr unlock SLA disclosed")}
          {formField("Customer signer name", "signer", current.name)}
          {button("Save handover checklist")}
        </>
      )}
      {modal === "Record device return" && current && workspace.compliance && (
        <>
          <b>
            {current.model} · {mask(current.serial)}
          </b>
          {formField("Return reason", "reason")}
          {formConfirm("I confirm the device has zero remaining unpaid balance")}
          {button("Confirm return")}
        </>
      )}
    </>
  );
}
