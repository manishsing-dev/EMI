import { soleOwner, TestDevice } from "../../devices/pages/test-device";
import { useEffect, useState, type FormEvent } from "react";
import { Shield, UserCog } from "lucide-react";
import { StatusBadge } from "../../../design-system";
import type { Workspace, Row } from "../../../shared/types/model";

export function Staff({
  workspace,
  revision,
  loans,
  reload,
  inventory,
}: {
  workspace: Workspace;
  revision: number;
  loans: Row[];
  reload: () => Promise<void>;
  inventory: () => void;
}) {
  const [people, show] = useState<Row[]>([]);
  const [error, fail] = useState("");
  const [busy, lock] = useState(false);
  const [account, select] = useState("");
  const [role, assign] = useState("cashier");
  const api = workspace.staff!;

  async function reloadStaff() {
    try {
      show(await api.list());
    } catch {
      fail("Unable to refresh staff. Check access and reload before making changes.");
    }
  }

  useEffect(() => {
    void reloadStaff();
  }, [revision, api]);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    lock(true);
    fail("");
    try {
      await api.set(account.trim(), role);
      select("");
      assign("cashier");
      await reloadStaff();
    } catch {
      fail(
        "Unable to confirm this change. Reload and check the account, shop and permissions.",
      );
    } finally {
      lock(false);
    }
  }

  return (
    <div className="admin-section-stack">
      {workspace.role === "owner" &&
        workspace.sales?.voidWrongSale &&
        workspace.deviceFinancing &&
        soleOwner(people, workspace.user) && (
          <TestDevice
            workspace={workspace}
            loans={loans}
            reload={reload}
            inventory={inventory}
          />
        )}
      <section className="panel admin-card-panel">
        <div className="admin-panel-head">
          <div>
            <h2>Shop staff</h2>
            <p className="location-empty-note u-m-0">
              Roles apply across all branches of {workspace.name}. Cashiers view accounts and collect cash; inventory clerks manage stock.
            </p>
          </div>
          <span className="admin-count-meta">
            <Shield size={14} aria-hidden="true" />
            {people.length} member{people.length === 1 ? "" : "s"}
          </span>
        </div>

        <div className="scroll">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Account email</th>
                <th>Role</th>
                <th className="u-text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {people.map((p) => (
                <tr key={p.account}>
                  <td className="u-wrap">{p.email}</td>
                  <td>
                    <StatusBadge
                      status={p.staff_role === "owner" ? "Active" : "Pending"}
                      label={p.staff_role}
                    />
                  </td>
                  <td className="u-text-right">
                    {p.staff_role !== "owner" ? (
                      <button
                        type="button"
                        className="outline"
                        onClick={() => {
                          select(p.account);
                          assign(p.staff_role);
                        }}
                      >
                        <UserCog size={14} aria-hidden="true" />
                        Manage
                      </button>
                    ) : (
                      <span className="location-empty-note">Owner</span>
                    )}
                  </td>
                </tr>
              ))}
              {people.length === 0 && (
                <tr>
                  <td colSpan={3} className="location-empty-note">
                    No staff members assigned yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <form className="admin-form-card" onSubmit={submit}>
          <h3>Update staff access</h3>
          <div className="fields">
            <label>
              Verified staff account ID
              <input
                required
                placeholder="Supabase user UUID"
                value={account}
                onChange={(e) => select(e.target.value)}
                pattern="[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}"
              />
            </label>
            <label>
              Access role
              <select value={role} onChange={(e) => assign(e.target.value)}>
                <option value="cashier">Cashier</option>
                <option value="clerk">Inventory clerk</option>
                <option value="remove">Remove access</option>
              </select>
            </label>
          </div>
          <label className="check">
            <input key={account + role} required type="checkbox" />
            I verified the account and confirm this access change.
          </label>
          <div className="admin-form-actions">
            <button type="submit" disabled={busy} className="primary">
              {busy ? "Saving…" : "Update access"}
            </button>
          </div>
          {error && <div role="alert">{error}</div>}
        </form>
      </section>
    </div>
  );
}
