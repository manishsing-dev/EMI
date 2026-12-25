import { soleOwner, TestDevice } from "./src/modules/devices/pages/test-device";
import { useEffect, useState, type FormEvent } from "react";
import type { Workspace, Row } from "./src/shared/types/model";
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
  const [people, show] = useState<Row[]>([]),
    [error, fail] = useState(""),
    [busy, lock] = useState(false);
  const [account, select] = useState(""),
    [role, assign] = useState("cashier");
  const api = workspace.staff!;
  async function reloadStaff() {
    try {
      show(await api.list());
    } catch {
      fail(
        "Unable to refresh staff. Check access and reload before making changes.",
      );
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
    <>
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
      <section className="panel">
        <h2>Shop staff</h2>
        <p>
          Roles apply to every branch of {workspace.name}. Cashiers can view
          accounts and collect cash. Inventory clerks can view and add stock.
        </p>
        {people.map((p) => (
          <p key={p.account} className="row">
            <span className="u-wrap">
              {p.email} · {p.staff_role}
            </span>
            {p.staff_role !== "owner" && (
              <button
                className="link"
                onClick={() => {
                  select(p.account);
                  assign(p.staff_role);
                }}
              >
                Manage
              </button>
            )}
          </p>
        ))}
        <form className="staff" onSubmit={submit}>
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
            Access
            <select value={role} onChange={(e) => assign(e.target.value)}>
              <option value="cashier">Cashier</option>
              <option value="clerk">Inventory clerk</option>
              <option value="remove">Remove access</option>
            </select>
          </label>
          <label className="check">
            <input key={account + role} required type="checkbox" />I verified
            the account and confirm this access change.
          </label>
          <button disabled={busy} className="primary">
            Update access
          </button>
          {error && <div role="alert">{error}</div>}
        </form>
      </section>
    </>
  );
}
