import { useEffect, useState, type FormEvent } from "react";
import { UserCheck, Plus, RefreshCw, Mail, Link2 } from "lucide-react";
import type { GuarantorRow, Row, Workspace } from "../../../shared/types/model";
import { date, money } from "../../../shared/components/charts";

export function Guarantors({
  workspace,
  loans,
  search,
  onOpenAgreement,
}: {
  workspace: Workspace;
  loans: Row[];
  search: string;
  onOpenAgreement: (loan: Row) => void;
}) {
  const api = workspace.guarantors;
  const owner = workspace.role === "owner";
  const [rows, setRows] = useState<GuarantorRow[]>([]);
  const [loading, setLoading] = useState(Boolean(api));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [filter, setFilter] = useState<"all" | "overdue" | "ontrack" | "completed" | "linked">("all");
  const [selectedId, setSelectedId] = useState("");
  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [relation, setRelation] = useState("Friend / Family");
  const [consent, setConsent] = useState(false);
  const [linkLoanId, setLinkLoanId] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");

  async function reload() {
    if (!api) {
      setRows([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      setRows(await api.overview());
    } catch (err) {
      setError(
        err && typeof err === "object" && "message" in err
          ? String((err as { message: unknown }).message)
          : "Unable to load guarantors.",
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void reload();
  }, [api, workspace.shop]);

  const query = search.trim().toLowerCase();
  const visible = rows.filter((g) => {
    if (filter === "overdue" && g.overdue_count === 0) return false;
    if (filter === "ontrack" && (g.linked_count === 0 || g.overdue_count > 0 || g.completed_count === g.linked_count)) return false;
    if (filter === "completed" && (g.linked_count === 0 || g.completed_count < g.linked_count)) return false;
    if (filter === "linked" && !g.account_linked) return false;
    if (!query) return true;
    const text = [
      g.name,
      g.phone_tail,
      g.relation,
      ...g.loans.flatMap((l) => [l.customer_name, l.model, l.serial_tail]),
    ]
      .join(" ")
      .toLowerCase();
    return text.includes(query);
  });

  const selected = rows.find((g) => g.id === selectedId) || null;
  const totalLinked = rows.reduce((sum, g) => sum + g.linked_count, 0);
  const overdueGuarantors = rows.filter((g) => g.overdue_count > 0).length;
  const portalLinked = rows.filter((g) => g.account_linked).length;

  async function addGuarantor(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!api) return;
    setBusy(true);
    setError("");
    setFeedback("");
    try {
      const id = await api.create({
        name: name.trim(),
        phone: phone.trim(),
        relation: relation.trim() || "Friend / Family",
        consent,
      });
      setName("");
      setPhone("");
      setRelation("Friend / Family");
      setConsent(false);
      setShowAdd(false);
      setSelectedId(id);
      setFeedback("Guarantor saved with consent recorded.");
      await reload();
    } catch (err) {
      setError(
        err && typeof err === "object" && "message" in err
          ? String((err as { message: unknown }).message)
          : "Could not save guarantor. Check for duplicate mobile number.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function linkLoan() {
    if (!api || !selected || !linkLoanId) return;
    setBusy(true);
    setError("");
    setFeedback("");
    try {
      await api.linkLoan(linkLoanId, selected.id);
      setLinkLoanId("");
      setFeedback("Device agreement linked to guarantor.");
      await reload();
    } catch (err) {
      setError(
        err && typeof err === "object" && "message" in err
          ? String((err as { message: unknown }).message)
          : "Could not link agreement.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function unlinkLoan(loanId: string) {
    if (!api) return;
    setBusy(true);
    setError("");
    setFeedback("");
    try {
      await api.unlinkLoan(loanId);
      setFeedback("Guarantor unlinked from agreement.");
      await reload();
    } catch (err) {
      setError(
        err && typeof err === "object" && "message" in err
          ? String((err as { message: unknown }).message)
          : "Could not unlink agreement.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function sendInvite(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!api || !selected || !inviteEmail.trim()) return;
    setBusy(true);
    setError("");
    setFeedback("");
    try {
      await api.invite(selected.id, inviteEmail.trim());
      setInviteEmail("");
      setFeedback(
        "Portal invite saved (valid 24 hours). Ask the guarantor to sign in with this verified email to view their Guarantor Dashboard.",
      );
      await reload();
    } catch (err) {
      setError(
        err && typeof err === "object" && "message" in err
          ? String((err as { message: unknown }).message)
          : "Could not send guarantor invite.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function removePortalAccess() {
    if (!api || !selected) return;
    setBusy(true);
    setError("");
    setFeedback("");
    try {
      await api.unlinkAccount(selected.id);
      setFeedback("Guarantor portal access removed.");
      await reload();
    } catch (err) {
      setError(
        err && typeof err === "object" && "message" in err
          ? String((err as { message: unknown }).message)
          : "Could not remove portal access.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="financing-center">
      <section className="financing-hero">
        <span className="financing-icon">
          <UserCheck />
        </span>
        <div>
          <h2>Guarantors</h2>
          <p>
            Track who vouched for each financed phone, inspect every linked device, and share a read-only Guarantor Dashboard.
          </p>
        </div>
        <div className="financing-hero-actions">
          {owner && api && (
            <button type="button" className="primary" onClick={() => setShowAdd((v) => !v)}>
              <Plus size={16} />
              Add guarantor
            </button>
          )}
          <button type="button" className="outline" disabled={loading || busy} onClick={() => void reload()}>
            <RefreshCw size={15} />
            Refresh
          </button>
        </div>
      </section>

      {!api && (
        <div className="financing-alert" role="status">
          Connect Supabase to create guarantors, link devices, and enable Guarantor Dashboard logins. No dummy guarantors are preloaded.
        </div>
      )}

      <div className="financing-kpis">
        <div><span>Total guarantors</span><strong>{rows.length}</strong></div>
        <div><span>Linked devices</span><strong>{totalLinked}</strong></div>
        <div>
          <span>With overdue loans</span>
          <strong className={overdueGuarantors ? "financing-breach" : ""}>{overdueGuarantors}</strong>
        </div>
        <div><span>Portal access active</span><strong>{portalLinked}</strong></div>
      </div>

      {error && <div className="financing-alert" role="alert">{error}</div>}
      {feedback && <div className="financing-notice" role="status">{feedback}</div>}

      {showAdd && owner && api && (
        <form className="panel financing-detail" onSubmit={(e) => void addGuarantor(e)}>
          <h3>Add consenting guarantor</h3>
          <div className="fields">
            <label>
              Full name
              <input required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            <label>
              Mobile number (10 digits)
              <input
                required
                pattern="[0-9]{10}"
                maxLength={10}
                inputMode="numeric"
                value={phone}
                onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))}
              />
            </label>
            <label>
              Relationship
              <input
                required
                maxLength={60}
                value={relation}
                onChange={(e) => setRelation(e.target.value)}
                placeholder="Brother, Parent, Friend, Shop reference"
              />
            </label>
          </div>
          <label className="check">
            <input type="checkbox" required checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            Guarantor explicitly consented to be recorded and to view repayment status of linked agreements.
          </label>
          <div className="financing-hero-actions">
            <button type="submit" className="primary" disabled={busy}>
              Save guarantor
            </button>
            <button type="button" className="outline" onClick={() => setShowAdd(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {selected && (
        <section className="panel financing-detail">
          <div className="row">
            <div>
              <h2>{selected.name} · •••• {selected.phone_tail}</h2>
              <small>
                {selected.relation} · {selected.linked_count} linked devices · Outstanding{" "}
                {money(selected.total_outstanding)}
              </small>
            </div>
            <button type="button" className="outline" onClick={() => setSelectedId("")}>
              Close details
            </button>
          </div>

          {owner && api && (
            <div className="financing-grid">
              <div className="financing-card">
                <h3><Link2 size={15} /> Link a device agreement</h3>
                <label>
                  Select agreement
                  <select value={linkLoanId} onChange={(e) => setLinkLoanId(e.target.value)}>
                    <option value="">Choose agreement…</option>
                    {loans.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name} · {l.model} · {money(l.balance)} ({l.status})
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  className="primary"
                  disabled={busy || !linkLoanId}
                  onClick={() => void linkLoan()}
                >
                  Link to {selected.name}
                </button>
              </div>

              <form className="financing-card" onSubmit={(e) => void sendInvite(e)}>
                <h3><Mail size={15} /> Guarantor Dashboard access</h3>
                <small>
                  Status:{" "}
                  {selected.account_linked
                    ? "Portal linked (active)"
                    : selected.invite_pending
                      ? "Invite pending (24 hrs)"
                      : "Not linked"}
                </small>
                {selected.account_linked ? (
                  <button
                    type="button"
                    className="outline"
                    disabled={busy}
                    onClick={() => void removePortalAccess()}
                  >
                    Remove portal access
                  </button>
                ) : (
                  <>
                    <label>
                      Guarantor verified email
                      <input
                        type="email"
                        required
                        value={inviteEmail}
                        onChange={(e) => setInviteEmail(e.target.value)}
                        placeholder="guarantor@example.com"
                      />
                    </label>
                    <button type="submit" className="outline" disabled={busy}>
                      Invite to dashboard
                    </button>
                  </>
                )}
              </form>
            </div>
          )}

          <div>
            <h3>Linked devices &amp; repayment tracking ({selected.loans.length})</h3>
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    <th>Customer</th>
                    <th>Device</th>
                    <th>Paid / Total</th>
                    <th>Balance</th>
                    <th>Next due</th>
                    <th>Last paid</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {selected.loans.map((l) => {
                    const pillClass =
                      l.status === "Completed"
                        ? "st-released"
                        : l.status === "Overdue"
                          ? "st-restricted"
                          : l.status === "Due today"
                            ? "st-reminder"
                            : "st-active";
                    return (
                      <tr key={l.loan}>
                        <td><strong>{l.customer_name}</strong></td>
                        <td>
                          <strong>{l.model}</strong>
                          <small>••••{l.serial_tail} · {l.branch}</small>
                        </td>
                        <td>{money(l.paid)} / {money(l.total)}</td>
                        <td>{money(l.balance)}</td>
                        <td>{l.next_due ? date(l.next_due, true) : "—"}</td>
                        <td>{l.last_payment_date ? date(l.last_payment_date, true) : "Never"}</td>
                        <td>
                          <span className={`financing-state-pill ${pillClass}`}>
                            {l.on_hold ? "Hold" : l.status}{l.dpd > 0 ? ` · ${l.dpd}d` : ""}
                          </span>
                        </td>
                        <td>
                          <div className="financing-row-actions">
                            {loans.find((x) => x.id === l.loan) && (
                              <button
                                type="button"
                                className="link"
                                onClick={() => onOpenAgreement(loans.find((x) => x.id === l.loan)!)}
                              >
                                View agreement
                              </button>
                            )}
                            {owner && api && (
                              <button
                                type="button"
                                className="link"
                                disabled={busy}
                                onClick={() => void unlinkLoan(l.loan)}
                              >
                                Unlink
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {!selected.loans.length && <p className="empty">No devices linked to this guarantor yet.</p>}
            </div>
          </div>
        </section>
      )}

      <section className="panel">
        <div className="row pad">
          <h2>All guarantors ({visible.length})</h2>
          <div className="filter-pills" role="group" aria-label="Guarantor filters">
            {(
              [
                ["all", "All"],
                ["overdue", "Has overdue"],
                ["ontrack", "All paying"],
                ["completed", "Completed"],
                ["linked", "Portal linked"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={filter === key ? "filter-pill active" : "filter-pill"}
                aria-pressed={filter === key}
                onClick={() => setFilter(key)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>Guarantor</th>
                <th>Relation</th>
                <th>Linked devices</th>
                <th>Overdue</th>
                <th>Completed</th>
                <th>Total outstanding</th>
                <th>Portal</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((g) => (
                <tr key={g.id} className={selectedId === g.id ? "financing-selected" : ""}>
                  <td>
                    <strong>{g.name}</strong>
                    <small>•••• {g.phone_tail}</small>
                  </td>
                  <td>{g.relation}</td>
                  <td>{g.linked_count}</td>
                  <td>
                    {g.overdue_count > 0 ? (
                      <span className="financing-breach">{g.overdue_count} overdue</span>
                    ) : (
                      "0"
                    )}
                  </td>
                  <td>{g.completed_count}</td>
                  <td>{money(g.total_outstanding)}</td>
                  <td>
                    <span className={`financing-state-pill ${g.account_linked ? "st-released" : ""}`}>
                      {g.account_linked ? "Linked" : g.invite_pending ? "Pending" : "None"}
                    </span>
                  </td>
                  <td>
                    <button
                      type="button"
                      className="link"
                      onClick={() => {
                        setSelectedId(g.id);
                        setError("");
                        setFeedback("");
                      }}
                    >
                      View devices
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!loading && !visible.length && (
            <p className="empty">No guarantors found. Add a guarantor to track linked devices.</p>
          )}
        </div>
      </section>
    </div>
  );
}
