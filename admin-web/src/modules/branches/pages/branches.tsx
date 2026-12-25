import { useState, useEffect } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Grid } from "../../../shared/components/grid";
import { money } from "../../../shared/components/charts";
import { parseHundredths } from "../../../shared/lib/money-input";
import { watchShop } from "../../../shared/lib/realtime";
type Assignment = {
  actor: string;
  email: string;
  branch: string;
  job: string;
  permissions: string[];
  suspended: boolean;
};
type Access = { roles: Record<string, string[]>; people: Assignment[] };
export type BranchAdminApi = (
  action: string,
  args: Record<string, unknown>,
) => Promise<Access>;
export type BranchChoice = {
  shop: string;
  name: string;
  branch: string;
  job: string;
};
const title = (value: string) =>
  value.replaceAll("_", " ").replace(/^./, (s) => s.toUpperCase());

export function BranchAdmin({
  api,
  branches,
  revision,
}: {
  api: BranchAdminApi;
  branches: string[];
  revision: number;
}) {
  const [data, set] = useState<Access>();
  const [person, select] = useState<Assignment>();
  const [role, choose] = useState("salesperson");
  const [busy, lock] = useState(false);
  const [error, fail] = useState("");
  const [notice, show] = useState("");
  const [tick, retry] = useState(0);
  useEffect(() => {
    if (busy) return;
    let current = true;
    api("list", {}).then(
      (result) => {
        if (current) set(result);
      },
      () => {
        if (current) fail("Could not load branch roles.");
      },
    );
    return () => {
      current = false;
    };
  }, [api, revision, busy, tick]);
  async function save(action: string, form: HTMLFormElement) {
    if (busy) return;
    lock(true);
    fail("");
    show("");
    const fields = new FormData(form);
    try {
      const next = await api(action, {
        actor: fields.get("actor"),
        job: role,
        branch: fields.get("branch"),
        permissions: fields.getAll("permissions"),
        reason: fields.get("reason"),
      });
      set(next);
      form.reset();
      select(undefined);
      choose("salesperson");
      show("Branch permissions saved.");
    } catch (e) {
      fail(e instanceof Error ? e.message : "Check access before retrying.");
    } finally {
      lock(false);
    }
  }
  return (
    <section className="panel">
      <h2>Branch permissions</h2>
      <p>
        Choose a verified account without shop-wide access. Each branch role
        grants only the checked actions. Management, refunds and staff changes
        remain owner functions.
      </p>
      {error && (
        <p role="alert">
          {error}{" "}
          <button
            onClick={() => {
              fail("");
              retry((t) => t + 1);
            }}
          >
            Retry
          </button>
        </p>
      )}
      {!data && !error && <p role="status">Loading permissions…</p>}
      {data && (
        <>
          <div className="scroll">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Account</th>
                  <th>Branch</th>
                  <th>Role</th>
                  <th>Access</th>
                  <th className="u-text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {data.people.map((p) => (
                  <tr key={p.actor}>
                    <td>{p.email}</td>
                    <td>{p.branch}</td>
                    <td>{title(p.job)}</td>
                    <td>
                      {p.suspended ? (
                        <span className="branch-status-suspended">Suspended</span>
                      ) : (
                        p.permissions.join(", ")
                      )}
                    </td>
                    <td className="u-text-right">
                      <button
                        type="button"
                        className="outline"
                        disabled={busy}
                        onClick={() => {
                          select(p);
                          choose(p.job);
                          show("");
                        }}
                      >
                        Edit scope
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!data.people.length && <p>No branch assignments.</p>}
          <form
            key={person?.actor || "new"}
            onSubmit={(e) => {
              e.preventDefault();
              const action = (
                e.nativeEvent as SubmitEvent
              ).submitter?.getAttribute("value");
              if (action) void save(action, e.currentTarget);
            }}
          >
            <fieldset className="return-fields" disabled={busy}>
              <label>
                Staff account UUID
                <input
                  name="actor"
                  required
                  defaultValue={person?.actor}
                  readOnly={!!person}
                />
              </label>
              <label>
                Branch assignment
                <select name="branch" defaultValue={person?.branch}>
                  {branches.map((b) => (
                    <option key={b}>{b}</option>
                  ))}
                </select>
              </label>
              <label>
                Branch role
                <select value={role} onChange={(e) => choose(e.target.value)}>
                  {Object.keys(data.roles).map((r) => (
                    <option key={r} value={r}>
                      {title(r)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Reason for change
                <input required name="reason" minLength={5} maxLength={500} />
              </label>
            </fieldset>
            <fieldset disabled={busy} className="grid-tools" key={role}>
              {data.roles[role]?.map((p) => (
                <label className="check" key={p}>
                  <input
                    type="checkbox"
                    name="permissions"
                    value={p}
                    defaultChecked={
                      person?.job === role
                        ? person.permissions.includes(p)
                        : true
                    }
                  />
                  {title(p)}
                </label>
              ))}
            </fieldset>
            <p>
              Suspending or removing access stops new branch requests
              immediately. Existing financial records are retained.
            </p>
            <div className="grid-tools">
              <button className="primary" disabled={busy} value="assign">
                Save branch assignment
              </button>
              {person && (
                <>
                  <button
                    className="outline"
                    disabled={busy}
                    value={person.suspended ? "resume" : "suspend"}
                  >
                    {person.suspended ? "Resume" : "Suspend"}
                  </button>
                  <button disabled={busy} value="remove">
                    Remove branch access
                  </button>
                  <button
                    disabled={busy}
                    type="button"
                    onClick={() => {
                      select(undefined);
                      choose("salesperson");
                    }}
                  >
                    Cancel
                  </button>
                </>
              )}
            </div>
          </form>
          {notice && <p role="status">{notice}</p>}
        </>
      )}
    </section>
  );
}

type BranchData = {
  job: string;
  branch: string;
  permissions: string[];
  receipt: string | null;
  agreements:
    | {
        id: string;
        name: string;
        model: string;
        balance: number;
        dpd: number;
        on_hold: boolean;
        disputes: number | null;
      }[]
    | null;
  inventory:
    { id: string; model: string; serial_tail: string; sold: boolean }[] | null;
};
export function BranchWorkspace({
  client,
  choice,
  logout,
}: {
  client: SupabaseClient;
  choice: BranchChoice;
  logout: () => void;
}) {
  const [data, set] = useState<BranchData>();
  const [busy, lock] = useState(false);
  const [error, fail] = useState("");
  const [message, notify] = useState("");
  const [page, go] = useState(0);
  const [tick, reload] = useState(0);
  const [state, connection] = useState("");
  const shop = choice.shop;
  useEffect(
    () =>
      watchShop(client, shop)((topic) => {
        if (topic === "access" || topic === "all") {
          if (topic === "access") set(undefined);
          reload((n) => n + 1);
        }
      }, connection),
    [client, shop],
  );
  useEffect(() => {
    if (busy) return;
    const controller = new AbortController();
    client
      .rpc("branch_workspace", { p_shop: shop, p_data: { page } })
      .abortSignal(controller.signal)
      .then(async ({ data, error }) => {
        if (controller.signal.aborted) return;
        if (error) {
          set(undefined);
          if (error.code === "42501") {
            const { data: userData, error: authErr } = await client.auth.getUser();
            const status = (authErr as { status?: number } | null)?.status;
            if (authErr && !userData?.user && status === 401) logout();
            else fail("Permission denied for this branch workspace. Contact your shop owner or retry.");
          } else fail("Branch records unavailable. Retry the request.");
        } else set(data);
      });
    return () => controller.abort();
  }, [client, page, tick, busy, shop]);
  async function submit(action: string, form: HTMLFormElement) {
    if (busy) return;
    lock(true);
    fail("");
    notify("");
    try {
      const fields = Object.fromEntries(new FormData(form));
      const args =
        action === "collect"
          ? { ...fields, amount: parseHundredths(String(fields.amount)) }
          : fields;
      const { data: result, error } = await client.rpc("branch_workspace", {
        p_shop: shop,
        p_action: action,
        p_data: { ...args, page },
      });
      if (error) {
        if (error.code === "42501") {
          const { data: userData, error: authErr } = await client.auth.getUser();
          const status = (authErr as { status?: number } | null)?.status;
          if (authErr && !userData?.user && status === 401) logout();
          throw Error("Permission denied for this action. Your session is still active.");
        }
        throw Error(error.message);
      }
      set(result);
      form.reset();
      notify(
        result.receipt
          ? "Recorded · Receipt " + result.receipt
          : "Stock registered.",
      );
    } catch (e) {
      fail(e instanceof Error ? e.message : "Verify before retrying.");
    } finally {
      lock(false);
    }
  }
  const can = (p: string) => data?.permissions.includes(p);
  return (
    <div className="app branch-app">
      <article>
        <div className="row pad">
          <h1>
            {choice.name} · {data?.branch || choice.branch}
          </h1>
          <button onClick={logout}>Sign out</button>
        </div>
        <section className="panel">
          <div className="row">
            <strong>
              {title(data?.job || choice.job)} · {state}
            </strong>
            <button
              className="outline"
              disabled={busy}
              onClick={() => {
                fail("");
                reload((n) => n + 1);
              }}
            >
              Refresh records
            </button>
          </div>
          {error && <p role="alert">{error}</p>}
          <p role="status">{busy ? "Saving…" : message}</p>
          {!data && !error && <p role="status">Loading branch…</p>}
          {can("register") && (
            <form
              className="shift-form"
              onSubmit={(e) => {
                e.preventDefault();
                void submit("register", e.currentTarget);
              }}
            >
              <label>
                Device model
                <input required name="model" maxLength={120} />
              </label>
              <label>
                Serial number
                <input required name="serial" minLength={5} maxLength={100} />
              </label>
              <button className="primary" disabled={busy}>
                Register inventory
              </button>
            </form>
          )}
          {can("collect") && (
            <form
              className="shift-form"
              onSubmit={(e) => {
                e.preventDefault();
                void submit("collect", e.currentTarget);
              }}
            >
              <label>
                Agreement
                <select name="loan" required defaultValue="">
                  <option value="">Select account</option>
                  {data?.agreements
                    ?.slice(0, 50)
                    .filter((l) => !l.on_hold && l.balance > 0)
                    .map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name} · {l.id.slice(0, 8)} · {money(l.balance)}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                Cash received (₹)
                <input required name="amount" inputMode="decimal" />
              </label>
              <label>
                Receipt reference
                <input required name="ref" maxLength={100} />
              </label>
              <button className="primary" disabled={busy}>
                Record cash
              </button>
            </form>
          )}
        </section>
        {data?.agreements && (
          <section>
            <h2 className="pad">Agreements</h2>
            <Grid
              name="Branch agreements"
              allowExport={can("export")}
              items={data.agreements.slice(0, 50)}
              columns={[
                { label: "Customer", value: (r) => r.name },
                { label: "Device", value: (r) => r.model },
                {
                  label: "Outstanding (₹)",
                  value: (r) => r.balance / 100,
                  render: (r) => money(r.balance),
                },
                { label: "Days overdue", value: (r) => r.dpd },
                {
                  label: "Collection",
                  value: (r) =>
                    r.on_hold ? "Hold" : r.balance ? "Open" : "Paid",
                },
                { label: "Open disputes", value: (r) => r.disputes ?? "—" },
              ]}
            />
          </section>
        )}
        {data?.inventory && (
          <section>
            <h2 className="pad">Inventory</h2>
            <Grid
              name="Branch inventory"
              allowExport={can("export")}
              items={data.inventory.slice(0, 50)}
              columns={[
                { label: "Device", value: (r) => r.model },
                { label: "Serial ending", value: (r) => r.serial_tail },
                {
                  label: "Status",
                  value: (r) => (r.sold ? "Sold" : "Available"),
                },
              ]}
            />
          </section>
        )}
        <div className="grid-tools">
          <button disabled={busy || page === 0} onClick={() => go(page - 1)}>
            Previous batch
          </button>
          Batch {page + 1} · 50 records per module
          <button
            disabled={
              busy ||
              Math.max(
                data?.inventory?.length || 0,
                data?.agreements?.length || 0,
              ) <= 50
            }
            onClick={() => go(page + 1)}
          >
            Next batch
          </button>
        </div>
      </article>
    </div>
  );
}
