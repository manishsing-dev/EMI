import { useState, type FormEvent } from "react";
import { ShieldCheck, Trash2, UserCheck, UserPlus, Users } from "lucide-react";
import { Badge, Button, EmptyState, Tabs } from "../../../design-system";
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
      <section className="agreement-card" aria-label="Linked guarantors and references">
        <div className="agreement-card-head">
          <div className="agreement-card-title-group">
            <h3>
              <Users size={16} aria-hidden="true" />
              Guarantors &amp; references ({links.length})
            </h3>
            <p className="ds-caption">
              Guarantors are canonical customers linked to this sale. Reference contacts carry zero financial obligation unless explicit legal guarantor acceptance is recorded.
            </p>
          </div>
        </div>

        {links.length === 0 ? (
          <EmptyState
            icon={<Users size={20} />}
            title="No guarantors or references linked"
            description="Link an existing customer or create a minimal record below."
          />
        ) : (
          <div className="agreement-list">
            {links.map((link) => (
              <div key={link.id} className="agreement-list-row">
                <div className="agreement-list-row-main">
                  <div className="agreement-list-row-title">
                    <span>{link.guarantor_name}</span>
                    <Badge
                      tone={link.role_kind === "guarantor" ? "success" : "neutral"}
                      icon={
                        link.role_kind === "guarantor" ? (
                          <ShieldCheck size={12} aria-hidden="true" />
                        ) : (
                          <UserCheck size={12} aria-hidden="true" />
                        )
                      }
                    >
                      {link.role_kind === "guarantor"
                        ? "Legal guarantor"
                        : "Reference only"}
                    </Badge>
                  </div>
                  <div className="agreement-list-row-meta">
                    <span className="ds-mono">{mask(link.guarantor_phone || "")}</span>
                    <span>·</span>
                    <span>{link.relationship_type}</span>
                    <span>·</span>
                    <span>
                      {link.role_kind === "guarantor"
                        ? `Accepted ${link.accepted_at ? new Date(link.accepted_at).toLocaleDateString("en-IN") : "—"}`
                        : "No financial liability"}
                    </span>
                  </div>
                </div>
                {owner && workspace.retail?.revokeSaleGuarantor && (
                  <div className="agreement-list-row-end">
                    <Button
                      variant="danger"
                      size="sm"
                      disabled={busy}
                      leftIcon={<Trash2 size={14} />}
                      onClick={() => void handleRevoke(link.id)}
                    >
                      Remove
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {!clerk && workspace.retail?.linkSaleGuarantor && (
        <form className="agreement-card" onSubmit={handleAdd}>
          <div className="agreement-card-head">
            <div className="agreement-card-title-group">
              <h3>Link customer as guarantor or reference</h3>
              <p className="ds-caption">
                Choose an existing customer record or register a minimal contact profile.
              </p>
            </div>
          </div>

          <Tabs<"existing" | "new">
            label="Guarantor source"
            variant="segmented"
            active={mode}
            onChange={setMode}
            items={[
              {
                key: "existing",
                label: "Existing customer",
                icon: <UserCheck size={14} aria-hidden="true" />,
              },
              {
                key: "new",
                label: "Create minimal customer",
                icon: <UserPlus size={14} aria-hidden="true" />,
              },
            ]}
          />

          {mode === "existing" ? (
            <div className="ds-form-grid">
              <label className="ds-field">
                <span className="ds-label">Filter customers (name or mobile tail)</span>
                <input
                  className="ds-input"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search customer..."
                />
              </label>
              <label className="ds-field">
                <span className="ds-label">Select customer</span>
                <select
                  className="ds-select"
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
            </div>
          ) : (
            <div className="ds-form-grid">
              <label className="ds-field">
                <span className="ds-label">Full name</span>
                <input
                  className="ds-input"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Full legal name"
                />
              </label>
              <label className="ds-field">
                <span className="ds-label">10-digit mobile number</span>
                <input
                  className="ds-input ds-numeric"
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

          <div className="ds-form-grid">
            <label className="ds-field">
              <span className="ds-label">Relationship type</span>
              <select
                className="ds-select"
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
            <label className="ds-field">
              <span className="ds-label">Role kind</span>
              <select
                className="ds-select"
                value={roleKind}
                onChange={(e) =>
                  setRoleKind(
                    e.target.value === "reference" ? "reference" : "guarantor",
                  )
                }
              >
                <option value="guarantor">Legal guarantor (requires acceptance)</option>
                <option value="reference">Reference contact only</option>
              </select>
            </label>
          </div>

          {roleKind === "guarantor" && (
            <div className="u-stack-md">
              <label className="ds-field">
                <span className="ds-label">Acceptance note (optional)</span>
                <input
                  className="ds-input"
                  value={acceptanceNote}
                  onChange={(e) => setAcceptanceNote(e.target.value)}
                  maxLength={500}
                  placeholder="Consent & verification reference"
                />
              </label>
              <label className="ds-check">
                <input
                  type="checkbox"
                  checked={accepted}
                  onChange={(e) => setAccepted(e.target.checked)}
                />
                <span>
                  Guarantor explicitly accepts financial guarantee responsibility for this sale
                </span>
              </label>
            </div>
          )}

          <div className="ds-form-actions">
            <Button type="submit" variant="primary" loading={busy}>
              {roleKind === "guarantor"
                ? "Link legal guarantor"
                : "Add reference contact"}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}