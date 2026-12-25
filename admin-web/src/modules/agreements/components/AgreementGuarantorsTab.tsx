import { useState, type FormEvent } from "react";
import { ShieldCheck, Trash2, UserCheck, UserPlus } from "lucide-react";
import type { Row, SaleGuarantorLink, Workspace } from "../../../shared/types/model";
import { mask } from "../../../shell/constants";

interface AgreementGuarantorsTabProps {
  current: Row;
  owner: boolean;
  clerk: boolean;
  customers: Row[];
  workspace: Workspace;
  onReload: () => Promise<void>;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}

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

export function AgreementGuarantorsTab({
  current,
  owner,
  clerk,
  customers,
  workspace,
  onReload,
  onNotice,
  onError,
}: AgreementGuarantorsTabProps) {
  const links = (current.guarantors as SaleGuarantorLink[] | undefined) ?? [];
  const [mode, setMode] = useState<"existing" | "new">("existing");
  const [search, setSearch] = useState("");
  const [selectedCustomerId, setSelectedCustomerId] = useState("");
  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [relationshipType, setRelationshipType] = useState("Family");
  const [roleKind, setRoleKind] = useState<"guarantor" | "reference">("guarantor");
  const [accepted, setAccepted] = useState(false);
  const [acceptanceNote, setAcceptanceNote] = useState("");
  const [busy, setBusy] = useState(false);

  const candidates = customers.filter(
    (c) =>
      c.id !== current.customer &&
      !c.archived_at &&
      (!search.trim() ||
        `${c.name} ${c.phone}`.toLowerCase().includes(search.trim().toLowerCase())),
  );

  async function handleAdd(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || !workspace.retail?.linkSaleGuarantor) return;
    if (roleKind === "guarantor" && !accepted) {
      onError("Legal guarantor requires explicit acceptance confirmation.");
      return;
    }
    setBusy(true);
    onError("");
    try {
      await workspace.retail.linkSaleGuarantor({
        saleId: current.id,
        guarantorCustomerId: mode === "existing" ? selectedCustomerId || null : null,
        name: mode === "new" ? newName.trim() : undefined,
        phone: mode === "new" ? newPhone.trim() : undefined,
        relationshipType,
        roleKind,
        accepted: roleKind === "guarantor" ? accepted : false,
        acceptanceNote: acceptanceNote.trim() || undefined,
      });
      setSelectedCustomerId("");
      setNewName("");
      setNewPhone("");
      setAccepted(false);
      setAcceptanceNote("");
      await onReload();
      onNotice(
        roleKind === "guarantor"
          ? "Legal guarantor linked with acceptance record."
          : "Reference contact linked (no financial guarantee).",
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : "Could not link guarantor.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRevoke(linkId: string) {
    if (busy || !workspace.retail?.revokeSaleGuarantor) return;
    setBusy(true);
    onError("");
    try {
      await workspace.retail.revokeSaleGuarantor(linkId);
      await onReload();
      onNotice("Guarantor link removed.");
    } catch (err) {
      onError(err instanceof Error ? err.message : "Could not revoke link.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="sale-module-stack">
      <div className="agreement-enroll-bar">
        <h3>Guarantors &amp; reference contacts ({links.length})</h3>
        <p className="location-empty-note u-m-0">
          Guarantors are canonical customers linked to this sale. Reference contacts carry zero
          financial obligation unless explicit legal guarantor acceptance is recorded.
        </p>

        {links.length === 0 ? (
          <p className="empty">No guarantors or references linked to this sale yet.</p>
        ) : (
          <div className="u-stack-sm">
            {links.map((link) => (
              <div key={link.id} className="agreement-case-row">
                <div>
                  <strong>{link.guarantor_name}</strong> ·{" "}
                  <span className="ds-mono">{mask(link.guarantor_phone || "")}</span> ·{" "}
                  <span>{link.relationship_type}</span>
                  <div>
                    <small>
                      {link.role_kind === "guarantor" ? (
                        <>
                          <ShieldCheck size={12} aria-hidden="true" /> Legal guarantor (accepted{" "}
                          {link.accepted_at ? new Date(link.accepted_at).toLocaleDateString("en-IN") : "—"})
                        </>
                      ) : (
                        <>
                          <UserCheck size={12} aria-hidden="true" /> Reference contact only (no
                          financial liability)
                        </>
                      )}
                    </small>
                  </div>
                </div>
                {owner && workspace.retail?.revokeSaleGuarantor && (
                  <button
                    type="button"
                    className="outline"
                    disabled={busy}
                    onClick={() => void handleRevoke(link.id)}
                  >
                    <Trash2 size={14} aria-hidden="true" /> Remove
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {!clerk && workspace.retail?.linkSaleGuarantor && (
        <form className="agreement-enroll-bar u-stack-sm" onSubmit={handleAdd}>
          <h3>Link customer as guarantor or reference</h3>
          <div className="ds-tabs ds-tabs-segmented" role="group" aria-label="Guarantor source">
            <button
              type="button"
              className={mode === "existing" ? "ds-tab is-active" : "ds-tab"}
              onClick={() => setMode("existing")}
            >
              <UserCheck size={14} aria-hidden="true" /> Existing customer
            </button>
            <button
              type="button"
              className={mode === "new" ? "ds-tab is-active" : "ds-tab"}
              onClick={() => setMode("new")}
            >
              <UserPlus size={14} aria-hidden="true" /> Create minimal customer
            </button>
          </div>

          {mode === "existing" ? (
            <>
              <label>
                Filter customers (name or mobile tail)
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search customer..."
                />
              </label>
              <label>
                Select customer
                <select
                  required
                  value={selectedCustomerId}
                  onChange={(e) => setSelectedCustomerId(e.target.value)}
                >
                  <option value="">Choose customer</option>
                  {candidates.slice(0, 60).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} · {mask(c.phone)}
                    </option>
                  ))}
                </select>
              </label>
            </>
          ) : (
            <div className="fields">
              <label>
                Full name
                <input
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Full legal name"
                />
              </label>
              <label>
                10-digit mobile number
                <input
                  required
                  pattern="[0-9]{10}"
                  maxLength={10}
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  placeholder="98XXXXXXXX"
                />
              </label>
            </div>
          )}

          <div className="fields">
            <label>
              Relationship type
              <select
                value={relationshipType}
                onChange={(e) => setRelationshipType(e.target.value)}
              >
                {RELATIONSHIPS.map((rel) => (
                  <option key={rel} value={rel}>
                    {rel}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Role kind
              <select
                value={roleKind}
                onChange={(e) =>
                  setRoleKind(e.target.value === "reference" ? "reference" : "guarantor")
                }
              >
                <option value="guarantor">Legal guarantor (requires acceptance)</option>
                <option value="reference">Reference contact only</option>
              </select>
            </label>
          </div>

          {roleKind === "guarantor" && (
            <>
              <label>
                Acceptance note (optional)
                <input
                  value={acceptanceNote}
                  onChange={(e) => setAcceptanceNote(e.target.value)}
                  maxLength={500}
                  placeholder="Consent & verification reference"
                />
              </label>
              <label className="check">
                <input
                  type="checkbox"
                  checked={accepted}
                  onChange={(e) => setAccepted(e.target.checked)}
                />
                Guarantor explicitly accepts financial guarantee responsibility for this sale
              </label>
            </>
          )}

          <button type="submit" className="primary" disabled={busy}>
            {busy
              ? "Saving…"
              : roleKind === "guarantor"
                ? "Link legal guarantor"
                : "Add reference contact"}
          </button>
        </form>
      )}
    </div>
  );
}
