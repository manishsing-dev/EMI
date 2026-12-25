import { ShieldCheck, UserCheck, UserPlus } from "lucide-react";
import type { Row } from "../../../shared/types/model";
import { mask } from "../../../shell/constants";

export interface SaleGuarantorDraft {
  enabled: boolean;
  mode: "existing" | "new";
  customerId: string;
  name: string;
  phone: string;
  relationshipType: string;
  roleKind: "reference" | "guarantor";
  accepted: boolean;
  acceptanceNote: string;
}

export const INITIAL_GUARANTOR_DRAFT: SaleGuarantorDraft = {
  enabled: false,
  mode: "existing",
  customerId: "",
  name: "",
  phone: "",
  relationshipType: "Family",
  roleKind: "guarantor",
  accepted: false,
  acceptanceNote: "",
};

const RELATIONSHIPS = [
  "Family",
  "Parent",
  "Spouse",
  "Sibling",
  "Friend",
  "Colleague",
  "Business partner",
  "Other",
];

interface SaleGuarantorSectionProps {
  draft: SaleGuarantorDraft;
  onChange: (next: SaleGuarantorDraft) => void;
  customers: Row[];
  buyerCustomerId: string | null;
}

export function SaleGuarantorSection({
  draft,
  onChange,
  customers,
  buyerCustomerId,
}: SaleGuarantorSectionProps) {
  const candidates = customers.filter((c) => !c.archived_at && c.id !== buyerCustomerId);

  return (
    <div className="wizard-terms-box u-stack-sm">
      <div className="row">
        <div>
          <b>Optional reference or guarantor</b>
          <p className="location-empty-note u-m-0">
            Guarantors are canonical customers linked to this sale — no separate person database.
          </p>
        </div>
        <button
          type="button"
          className="outline"
          onClick={() => onChange({ ...draft, enabled: !draft.enabled })}
        >
          {draft.enabled ? "Remove guarantor" : "+ Add reference / guarantor"}
        </button>
      </div>

      {draft.enabled && (
        <div className="u-stack-sm">
          <div className="ds-tabs ds-tabs-segmented" role="group" aria-label="Guarantor source">
            <button
              type="button"
              className={draft.mode === "existing" ? "ds-tab is-active" : "ds-tab"}
              onClick={() => onChange({ ...draft, mode: "existing" })}
            >
              <UserCheck size={14} aria-hidden="true" /> Existing customer
            </button>
            <button
              type="button"
              className={draft.mode === "new" ? "ds-tab is-active" : "ds-tab"}
              onClick={() => onChange({ ...draft, mode: "new" })}
            >
              <UserPlus size={14} aria-hidden="true" /> Minimal customer profile
            </button>
          </div>

          {draft.mode === "existing" ? (
            <label>
              Select existing customer
              <select
                value={draft.customerId}
                onChange={(e) => onChange({ ...draft, customerId: e.target.value })}
              >
                <option value="">Choose customer</option>
                {candidates.slice(0, 80).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} · {mask(c.phone)}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <div className="fields">
              <label>
                Full name
                <input
                  value={draft.name}
                  onChange={(e) => onChange({ ...draft, name: e.target.value })}
                  placeholder="Guarantor full name"
                />
              </label>
              <label>
                10-digit mobile
                <input
                  value={draft.phone}
                  maxLength={10}
                  onChange={(e) => onChange({ ...draft, phone: e.target.value })}
                  placeholder="98XXXXXXXX"
                />
              </label>
            </div>
          )}

          <div className="fields">
            <label>
              Relationship type
              <select
                value={draft.relationshipType}
                onChange={(e) => onChange({ ...draft, relationshipType: e.target.value })}
              >
                {RELATIONSHIPS.map((rel) => (
                  <option key={rel} value={rel}>
                    {rel}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Role distinction
              <select
                value={draft.roleKind}
                onChange={(e) =>
                  onChange({
                    ...draft,
                    roleKind: e.target.value === "reference" ? "reference" : "guarantor",
                  })
                }
              >
                <option value="guarantor">Legal guarantor (accepted)</option>
                <option value="reference">Reference contact only</option>
              </select>
            </label>
          </div>

          {draft.roleKind === "guarantor" ? (
            <>
              <label>
                Acceptance note (optional)
                <input
                  value={draft.acceptanceNote}
                  onChange={(e) => onChange({ ...draft, acceptanceNote: e.target.value })}
                  placeholder="Verified ID and verbal/written consent"
                />
              </label>
              <label className="check">
                <input
                  type="checkbox"
                  checked={draft.accepted}
                  onChange={(e) => onChange({ ...draft, accepted: e.target.checked })}
                />
                <ShieldCheck size={14} aria-hidden="true" /> Guarantor explicitly accepts guarantee
                responsibility for this sale
              </label>
            </>
          ) : (
            <small className="wizard-hint">
              Reference contact only: recorded for reachability without imposing any financial
              guarantee obligation.
            </small>
          )}
        </div>
      )}
    </div>
  );
}
