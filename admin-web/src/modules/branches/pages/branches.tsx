import { useEffect, useId, useMemo, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  Building2,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  LogOut,
  Moon,
  Package,
  PackagePlus,
  RefreshCw,
  Shield,
  ShieldAlert,
  Sun,
  UserCog,
  Users,
} from "lucide-react";
import {
  AlertBanner,
  Badge,
  Button,
  EmptyState,
  ErrorState,
  IconButton,
  LoadingIndicator,
  StatCard,
  StatusBadge,
  TabPanel,
  Tabs,
  useDesignSystem,
} from "../../../design-system";
import { money } from "../../../shared/components/charts";
import { Grid } from "../../../shared/components/grid";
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

type Access = {
  roles: Record<string, string[]>;
  people: Assignment[];
};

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
      show(
        action === "suspend"
          ? "Branch access suspended."
          : action === "resume"
            ? "Branch access resumed."
            : action === "remove"
              ? "Branch assignment removed."
              : "Branch permissions saved.",
      );
    } catch (e) {
      fail(e instanceof Error ? e.message : "Check access before retrying.");
    } finally {
      lock(false);
    }
  }

  return (
    <section className="panel admin-card-panel branch-admin-panel">
      <div className="admin-panel-head">
        <div>
          <h2>Branch permissions</h2>
          <p className="ds-description u-m-0">
            Assign verified accounts without shop-wide access. Each branch role
            grants only the checked actions—management, refunds, and staff
            changes remain owner functions.
          </p>
        </div>
        {data && (
          <span className="admin-count-meta">
            <Users size={14} aria-hidden="true" />
            {data.people.length} assigned
          </span>
        )}
      </div>

      {error && (
        <ErrorState
          title="Could not load branch roles"
          description={error}
          onRetry={() => {
            fail("");
            retry((t) => t + 1);
          }}
        />
      )}

      {!data && !error && (
        <LoadingIndicator label="Loading branch permissions…" />
      )}

      {data && (
        <>
          {data.people.length === 0 ? (
            <EmptyState
              icon={<UserCog size={20} />}
              title="No branch assignments yet"
              description="Use the form below to grant branch-scoped access to a verified staff account."
            />
          ) : (
            <div className="scroll">
              <table className="admin-table settings-branches-table">
                <thead>
                  <tr>
                    <th>Account</th>
                    <th>Branch</th>
                    <th>Role</th>
                    <th>Permissions</th>
                    <th className="u-text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {data.people.map((p) => {
                    const isEditing = person?.actor === p.actor;
                    return (
                      <tr
                        key={p.actor}
                        className={isEditing ? "is-selected" : undefined}
                      >
                        <td data-label="Account">
                          <strong>{p.email}</strong>
                        </td>
                        <td data-label="Branch">{p.branch}</td>
                        <td data-label="Role">
                          <Badge tone="info">{title(p.job)}</Badge>
                        </td>
                        <td data-label="Permissions">
                          {p.suspended ? (
                            <StatusBadge status="Suspended" label="Suspended" />
                          ) : (
                            <div className="branch-perm-chips">
                              {p.permissions.map((perm) => (
                                <Badge key={perm} tone="neutral">
                                  {title(perm)}
                                </Badge>
                              ))}
                            </div>
                          )}
                        </td>
                        <td data-label="Action" className="u-text-right">
                          <Button
                            variant={isEditing ? "primary" : "outline"}
                            size="sm"
                            disabled={busy}
                            onClick={() => {
                              select(p);
                              choose(p.job);
                              show("");
                            }}
                          >
                            {isEditing ? "Editing" : "Edit scope"}
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <form
            key={person?.actor || "new"}
            className="admin-form-card branch-admin-form"
            onSubmit={(e) => {
              e.preventDefault();
              const action = (
                e.nativeEvent as SubmitEvent
              ).submitter?.getAttribute("value");
              if (action) void save(action, e.currentTarget);
            }}
          >
            <div className="u-flex-between">
              <h3>
                {person
                  ? `Edit branch scope · ${person.email}`
                  : "Assign staff member to branch"}
              </h3>
              {person && (
                <StatusBadge
                  status={person.suspended ? "Suspended" : "Active"}
                  label={person.suspended ? "Suspended" : "Active"}
                />
              )}
            </div>

            <fieldset className="ds-form-grid branch-fieldset" disabled={busy}>
              <label className="ds-field">
                <span className="ds-label">Staff account UUID</span>
                <input
                  className="ds-input ds-mono"
                  name="actor"
                  required
                  placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                  defaultValue={person?.actor}
                  readOnly={!!person}
                />
              </label>

              <label className="ds-field">
                <span className="ds-label">Branch assignment</span>
                <select
                  className="ds-select"
                  name="branch"
                  defaultValue={person?.branch ?? branches[0] ?? ""}
                >
                  {branches.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </label>

              <label className="ds-field">
                <span className="ds-label">Branch role</span>
                <select
                  className="ds-select"
                  value={role}
                  onChange={(e) => choose(e.target.value)}
                >
                  {Object.keys(data.roles).map((r) => (
                    <option key={r} value={r}>
                      {title(r)}
                    </option>
                  ))}
                </select>
              </label>

              <label className="ds-field">
                <span className="ds-label">Reason for change</span>
                <input
                  className="ds-input"
                  required
                  name="reason"
                  minLength={5}
                  maxLength={500}
                  placeholder="Audit reason (min 5 characters)"
                />
              </label>
            </fieldset>

            <fieldset
              disabled={busy}
              className="branch-fieldset branch-perm-section"
              key={role}
            >
              <legend className="ds-label">Allowed actions for {title(role)}</legend>
              <div className="branch-perm-grid">
                {data.roles[role]?.map((p) => (
                  <label className="ds-chip-option branch-perm-option" key={p}>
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
                    <span>{title(p)}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            <p className="ds-caption u-m-0">
              Suspending or removing access stops new branch requests
              immediately. Existing financial ledgers and receipts are retained.
            </p>

            <div className="admin-form-actions">
              <Button
                type="submit"
                variant="primary"
                size="sm"
                loading={busy}
                value="assign"
              >
                Save branch assignment
              </Button>

              {person && (
                <>
                  <Button
                    type="submit"
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    value={person.suspended ? "resume" : "suspend"}
                  >
                    {person.suspended ? "Resume access" : "Suspend access"}
                  </Button>
                  <Button
                    type="submit"
                    variant="danger"
                    size="sm"
                    disabled={busy}
                    value="remove"
                  >
                    Remove branch access
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={busy}
                    onClick={() => {
                      select(undefined);
                      choose("salesperson");
                    }}
                  >
                    Cancel
                  </Button>
                </>
              )}
            </div>
          </form>

          {notice && <AlertBanner tone="success">{notice}</AlertBanner>}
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
  | { id: string; model: string; serial_tail: string; sold: boolean }[]
  | null;
};

type BranchTab = "agreements" | "inventory";

export function BranchWorkspace({
  client,
  choice,
  logout,
}: {
  client: SupabaseClient;
  choice: BranchChoice;
  logout: () => void;
}) {
  const tabsId = useId();
  const { isDark, resolvedTheme, toggleTheme } = useDesignSystem();
  const [data, set] = useState<BranchData>();
  const [busy, lock] = useState(false);
  const [error, fail] = useState("");
  const [message, notify] = useState("");
  const [page, go] = useState(0);
  const [tick, reload] = useState(0);
  const [state, connection] = useState("");
  const [activeTab, setActiveTab] = useState<BranchTab>("agreements");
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
      .then(async ({ data: result, error: rpcErr }) => {
        if (controller.signal.aborted) return;
        if (rpcErr) {
          set(undefined);
          if (rpcErr.code === "42501") {
            const { data: userData, error: authErr } =
              await client.auth.getUser();
            const status = (authErr as { status?: number } | null)?.status;
            if (authErr && !userData?.user && status === 401) logout();
            else {
              fail(
                "Permission denied for this branch workspace. Contact your shop owner or retry.",
              );
            }
          } else {
            fail("Branch records unavailable. Retry the request.");
          }
        } else {
          set(result);
        }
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
      const { data: result, error: rpcErr } = await client.rpc(
        "branch_workspace",
        {
          p_shop: shop,
          p_action: action,
          p_data: { ...args, page },
        },
      );
      if (rpcErr) {
        if (rpcErr.code === "42501") {
          const { data: userData, error: authErr } =
            await client.auth.getUser();
          const status = (authErr as { status?: number } | null)?.status;
          if (authErr && !userData?.user && status === 401) logout();
          throw Error(
            "Permission denied for this action. Your session is still active.",
          );
        }
        throw Error(rpcErr.message);
      }
      set(result);
      form.reset();
      notify(
        result.receipt
          ? `Recorded · Receipt ${result.receipt}`
          : "Stock registered in branch inventory.",
      );
    } catch (e) {
      fail(e instanceof Error ? e.message : "Verify before retrying.");
    } finally {
      lock(false);
    }
  }

  const can = (p: string) => Boolean(data?.permissions.includes(p));

  const visibleAgreements = useMemo(
    () => (data?.agreements ? data.agreements.slice(0, 50) : []),
    [data?.agreements],
  );
  const visibleInventory = useMemo(
    () => (data?.inventory ? data.inventory.slice(0, 50) : []),
    [data?.inventory],
  );
  const collectibleAgreements = useMemo(
    () => visibleAgreements.filter((l) => !l.on_hold && l.balance > 0),
    [visibleAgreements],
  );

  const summary = useMemo(() => {
    const outstanding = visibleAgreements.reduce(
      (sum, r) => sum + Number(r.balance || 0),
      0,
    );
    const overdueCount = visibleAgreements.filter(
      (r) => r.dpd > 0 && r.balance > 0,
    ).length;
    const availableStock = visibleInventory.filter((r) => !r.sold).length;
    return {
      agreementsCount: visibleAgreements.length,
      outstanding,
      overdueCount,
      availableStock,
      inventoryCount: visibleInventory.length,
    };
  }, [visibleAgreements, visibleInventory]);

  const hasAgreementsSection = Boolean(data?.agreements || can("collect"));
  const hasInventorySection = Boolean(data?.inventory || can("register"));
  const effectiveTab: BranchTab =
    activeTab === "agreements" && !hasAgreementsSection && hasInventorySection
      ? "inventory"
      : activeTab === "inventory" && !hasInventorySection && hasAgreementsSection
        ? "agreements"
        : activeTab;

  const hasNextBatch =
    Math.max(data?.inventory?.length || 0, data?.agreements?.length || 0) > 50;

  const isLive = /live|connected|subscribed/i.test(state);

  const workspaceTabs = useMemo(() => {
    const list: { key: BranchTab; label: string; count?: number }[] = [];
    if (hasAgreementsSection) {
      list.push({
        key: "agreements",
        label: "Agreements & Collections",
        count: data?.agreements ? visibleAgreements.length : undefined,
      });
    }
    if (hasInventorySection) {
      list.push({
        key: "inventory",
        label: "Branch Inventory",
        count: data?.inventory ? visibleInventory.length : undefined,
      });
    }
    return list;
  }, [
    hasAgreementsSection,
    hasInventorySection,
    data?.agreements,
    data?.inventory,
    visibleAgreements.length,
    visibleInventory.length,
  ]);

  return (
    <div
      className={`app branch-app${isDark ? " dark" : ""}`}
      data-theme={resolvedTheme}
    >
      <header className="branch-topbar">
        <div className="branch-topbar-brand">
          <span className="branch-topbar-mark" aria-hidden="true">
            <Building2 size={18} />
          </span>
          <div className="branch-topbar-copy">
            <h1>
              {choice.name} · {data?.branch || choice.branch}
            </h1>
            <div className="branch-topbar-meta">
              <Badge tone="info" icon={<Shield size={11} aria-hidden="true" />}>
                {title(data?.job || choice.job)}
              </Badge>
              {state && (
                <Badge tone={isLive ? "success" : "neutral"} dot>
                  {state}
                </Badge>
              )}
            </div>
          </div>
        </div>

        <div className="branch-topbar-actions">
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            leftIcon={<RefreshCw size={14} />}
            onClick={() => {
              fail("");
              reload((n) => n + 1);
            }}
          >
            Refresh
          </Button>
          <IconButton
            label={isDark ? "Switch to light mode" : "Switch to dark mode"}
            variant="outline"
            size="sm"
            onClick={toggleTheme}
          >
            {isDark ? <Sun size={15} /> : <Moon size={15} />}
          </IconButton>
          <Button
            variant="outline"
            size="sm"
            leftIcon={<LogOut size={14} />}
            onClick={logout}
          >
            Sign out
          </Button>
        </div>
      </header>

      <main className="ds-page-shell branch-main">
        {error && (
          <AlertBanner tone="danger" title="Workspace error">
            {error}
          </AlertBanner>
        )}

        {message && <AlertBanner tone="success">{message}</AlertBanner>}

        {!data && !error ? (
          <section className="panel branch-loading-card">
            <LoadingIndicator label="Loading branch workspace records…" />
          </section>
        ) : data ? (
          <>
            {/* ---- Batch KPI Summary Strip ---- */}
            <section className="branch-kpi-strip" aria-label="Branch batch summary">
              {data.agreements && (
                <>
                  <StatCard
                    label="Batch outstanding"
                    value={money(summary.outstanding)}
                    subtext={`${summary.agreementsCount} agreements in batch ${page + 1}`}
                    tone="info"
                    featured
                    icon={<CreditCard size={16} />}
                  />
                  <StatCard
                    label="Overdue accounts"
                    value={summary.overdueCount}
                    subtext={
                      summary.overdueCount > 0
                        ? "Follow-up required"
                        : "All accounts on track"
                    }
                    tone={summary.overdueCount > 0 ? "danger" : "success"}
                    icon={<ShieldAlert size={16} />}
                  />
                </>
              )}
              {data.inventory && (
                <>
                  <StatCard
                    label="Available stock"
                    value={summary.availableStock}
                    subtext={`of ${summary.inventoryCount} handsets in batch`}
                    tone="success"
                    icon={<Package size={16} />}
                  />
                  <StatCard
                    label="Sold handsets"
                    value={summary.inventoryCount - summary.availableStock}
                    subtext="Assigned to agreements"
                    tone="neutral"
                    icon={<Building2 size={16} />}
                  />
                </>
              )}
            </section>

            {/* ---- Tabbed Workspace ---- */}
            {workspaceTabs.length > 0 && (
              <Tabs<BranchTab>
                id={tabsId}
                label="Branch workspace sections"
                variant="underline"
                active={effectiveTab}
                onChange={setActiveTab}
                items={workspaceTabs}
              />
            )}

            {hasAgreementsSection && (
              <TabPanel
                tabsId={tabsId}
                tabKey="agreements"
                active={effectiveTab === "agreements"}
                className="branch-tab-stack"
              >
                {can("collect") && (
                  <section className="panel branch-action-card">
                    <div className="admin-panel-head">
                      <div>
                        <h2>Record cash collection</h2>
                        <p className="ds-description u-m-0">
                          Post a branch cash receipt directly against an open
                          agreement.
                        </p>
                      </div>
                    </div>
                    <form
                      className="shift-form"
                      onSubmit={(e) => {
                        e.preventDefault();
                        void submit("collect", e.currentTarget);
                      }}
                    >
                      <label className="ds-field">
                        <span className="ds-label">Agreement</span>
                        <select
                          className="ds-select"
                          name="loan"
                          required
                          defaultValue=""
                          disabled={busy || collectibleAgreements.length === 0}
                        >
                          <option value="">
                            {collectibleAgreements.length === 0
                              ? "No open agreements in this batch"
                              : "Select account"}
                          </option>
                          {collectibleAgreements.map((l) => (
                            <option key={l.id} value={l.id}>
                              {l.name} · #{l.id.slice(0, 8)} ·{" "}
                              {money(l.balance)}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="ds-field">
                        <span className="ds-label">Cash received (₹)</span>
                        <input
                          className="ds-input ds-numeric"
                          required
                          name="amount"
                          inputMode="decimal"
                          placeholder="0.00"
                        />
                      </label>

                      <label className="ds-field">
                        <span className="ds-label">Receipt reference</span>
                        <input
                          className="ds-input"
                          required
                          name="ref"
                          maxLength={100}
                          placeholder="RCPT-001"
                        />
                      </label>

                      <Button
                        type="submit"
                        variant="primary"
                        loading={busy}
                        disabled={collectibleAgreements.length === 0}
                        leftIcon={<CreditCard size={15} />}
                      >
                        Record cash
                      </Button>
                    </form>
                  </section>
                )}

                {data.agreements && (
                  <Grid
                    name="Branch agreements"
                    allowExport={can("export")}
                    items={visibleAgreements}
                    columns={[
                      { label: "Customer", value: (r) => r.name, priority: 1 },
                      { label: "Device", value: (r) => r.model, priority: 1 },
                      {
                        label: "Outstanding",
                        value: (r) => r.balance / 100,
                        render: (r) => (
                          <strong className="ds-numeric">
                            {money(r.balance)}
                          </strong>
                        ),
                        numeric: true,
                        priority: 1,
                      },
                      {
                        label: "Days overdue",
                        value: (r) => r.dpd,
                        render: (r) =>
                          r.dpd > 0 ? (
                            <Badge tone="danger">{r.dpd}d overdue</Badge>
                          ) : (
                            <span className="ds-caption">0d</span>
                          ),
                        numeric: true,
                        priority: 2,
                      },
                      {
                        label: "Status",
                        value: (r) =>
                          r.on_hold ? "Hold" : r.balance ? "Active" : "Paid",
                        render: (r) => (
                          <StatusBadge
                            status={
                              r.on_hold ? "Hold" : r.balance ? "Active" : "Paid"
                            }
                            label={
                              r.on_hold ? "Hold" : r.balance ? "Open" : "Paid"
                            }
                          />
                        ),
                        priority: 1,
                      },
                      {
                        label: "Disputes",
                        value: (r) => r.disputes ?? 0,
                        render: (r) =>
                          r.disputes ? (
                            <Badge tone="warning">{r.disputes}</Badge>
                          ) : (
                            "—"
                          ),
                        numeric: true,
                        priority: 3,
                      },
                    ]}
                  />
                )}
              </TabPanel>
            )}

            {hasInventorySection && (
              <TabPanel
                tabsId={tabsId}
                tabKey="inventory"
                active={effectiveTab === "inventory"}
                className="branch-tab-stack"
              >
                {can("register") && (
                  <section className="panel branch-action-card">
                    <div className="admin-panel-head">
                      <div>
                        <h2>Register inventory</h2>
                        <p className="ds-description u-m-0">
                          Add a new handset to this branch’s serialized stock.
                        </p>
                      </div>
                    </div>
                    <form
                      className="shift-form"
                      onSubmit={(e) => {
                        e.preventDefault();
                        void submit("register", e.currentTarget);
                      }}
                    >
                      <label className="ds-field">
                        <span className="ds-label">Device model</span>
                        <input
                          className="ds-input"
                          required
                          name="model"
                          maxLength={120}
                          placeholder="e.g., Redmi Note 14 5G"
                        />
                      </label>
                      <label className="ds-field">
                        <span className="ds-label">Serial / IMEI number</span>
                        <input
                          className="ds-input ds-mono"
                          required
                          name="serial"
                          minLength={5}
                          maxLength={100}
                          placeholder="Enter serial or IMEI"
                        />
                      </label>
                      <Button
                        type="submit"
                        variant="primary"
                        loading={busy}
                        leftIcon={<PackagePlus size={15} />}
                      >
                        Register inventory
                      </Button>
                    </form>
                  </section>
                )}

                {data.inventory && (
                  <Grid
                    name="Branch inventory"
                    allowExport={can("export")}
                    items={visibleInventory}
                    columns={[
                      { label: "Device", value: (r) => r.model, priority: 1 },
                      {
                        label: "Serial ending",
                        value: (r) => r.serial_tail,
                        render: (r) => (
                          <span className="ds-mono">•••• {r.serial_tail}</span>
                        ),
                        priority: 1,
                      },
                      {
                        label: "Status",
                        value: (r) => (r.sold ? "Sold" : "Available"),
                        render: (r) => (
                          <StatusBadge
                            status={r.sold ? "Completed" : "Available"}
                            label={r.sold ? "Sold" : "Available"}
                          />
                        ),
                        priority: 1,
                      },
                    ]}
                  />
                )}
              </TabPanel>
            )}

            {/* ---- Batch Pager ---- */}
            <footer className="branch-batch-bar">
              <Button
                variant="outline"
                size="sm"
                disabled={busy || page === 0}
                leftIcon={<ChevronLeft size={14} />}
                onClick={() => go(page - 1)}
              >
                Previous batch
              </Button>
              <span className="ds-caption ds-numeric">
                Batch {page + 1} · Up to 50 records per module
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={busy || !hasNextBatch}
                rightIcon={<ChevronRight size={14} />}
                onClick={() => go(page + 1)}
              >
                Next batch
              </Button>
            </footer>
          </>
        ) : null}
      </main>
    </div>
  );
}