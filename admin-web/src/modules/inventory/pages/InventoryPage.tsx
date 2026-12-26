import { useMemo, useState, type ReactNode } from "react";
import { FilterX, LayoutGrid, List, Search, Smartphone } from "lucide-react";
import { EmptyState, StatusBadge } from "../../../design-system";
import { Archive } from "../../data/pages/archive";
import type { Row, Workspace } from "../../../shared/types/model";
import { mask } from "../../../shell/constants";

type InventoryPageProps = {
  inventoryDirectory: {
    view: string;
    items: Row[];
    controls: ReactNode;
    footer: ReactNode;
  };
  owner: boolean;
  workspace: Workspace;
  archivableDevices: Row[];
  onReload: () => Promise<void>;
  onOpenRegistration: () => void;
  renderTable: (head: string[], rows: ReactNode[]) => ReactNode;
};

export function InventoryPage({
  inventoryDirectory,
  owner,
  workspace,
  archivableDevices,
  onReload,
  onOpenRegistration,
}: InventoryPageProps) {
  const [keyword, setKeyword] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "available" | "sold">("all");
  const [branchFilter, setBranchFilter] = useState("all");
  const [viewMode, setViewMode] = useState<"table" | "grid">("table");

  const allItems = inventoryDirectory.items;
  const branches = useMemo(
    () => Array.from(new Set(allItems.map((d) => String(d.branch || "")).filter(Boolean))).sort(),
    [allItems],
  );

  const filtered = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    return allItems.filter((d) => {
      const isAvail = d.tags[0] === "Available";
      if (statusFilter === "available" && !isAvail) return false;
      if (statusFilter === "sold" && isAvail) return false;
      if (branchFilter !== "all" && String(d.branch || "") !== branchFilter) return false;
      if (!q) return true;
      const hay = [d.model, d.brand, d.serial, d.imei1, d.imei1_tail, d.branch, d.condition, d.lifecycle_status]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [allItems, keyword, statusFilter, branchFilter]);

  const availableCount = allItems.filter((d) => d.tags[0] === "Available").length;
  const soldCount = allItems.length - availableCount;
  const hasFilters = keyword.trim() !== "" || statusFilter !== "all" || branchFilter !== "all";

  const clearFilters = () => {
    setKeyword("");
    setStatusFilter("all");
    setBranchFilter("all");
  };

  const formatSpecs = (d: Row) =>
    [
      d.brand || "Mobile device",
      d.ram_gb ? `${d.ram_gb} GB` : "",
      d.storage_gb ? `${d.storage_gb} GB` : "",
      d.color || "",
    ]
      .filter(Boolean)
      .join(" · ");

  const formatImei = (d: Row) =>
    d.imei1 ? mask(d.imei1) : d.imei1_tail ? `•••• ${d.imei1_tail}` : "—";

  const statusLabel = (d: Row) => {
    const raw = String(d.lifecycle_status || d.tags[0] || "Available");
    return raw.charAt(0).toUpperCase() + raw.slice(1).replaceAll("_", " ");
  };

  return (
    <section className="directory devices workers-shell inv-compact-shell">
      <div role="region" className="workers-kpi-strip" aria-label="Inventory summary">
        <div className="workers-kpi-card" data-tone="neutral">
          <span>Total devices</span>
          <strong className="ds-numeric">{allItems.length}</strong>
        </div>
        <div className="workers-kpi-card" data-tone="success">
          <span>Available</span>
          <strong className="ds-numeric">{availableCount}</strong>
        </div>
        <div className="workers-kpi-card" data-tone="info">
          <span>Sold / Assigned</span>
          <strong className="ds-numeric">{soldCount}</strong>
        </div>
        <div className="workers-kpi-card" data-tone="warning">
          <span>Branches</span>
          <strong className="ds-numeric">{branches.length}</strong>
        </div>
      </div>

      <div className="workers-main">
        <div className="workers-filter-bar inv-toolbar" role="region" aria-label="Inventory filters">
          <div className="row inv-toolbar-group">
            <button
              type="button"
              className="outline"
              disabled={!hasFilters}
              onClick={clearFilters}
            >
              <FilterX size={14} aria-hidden="true" /> Clear Filters
            </button>
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as "all" | "available" | "sold")}
            >
              <option value="all">All statuses ({allItems.length})</option>
              <option value="available">Available ({availableCount})</option>
              <option value="sold">Sold / Assigned ({soldCount})</option>
            </select>
            {branches.length > 1 && (
              <select
                aria-label="Filter by branch"
                value={branchFilter}
                onChange={(e) => setBranchFilter(e.target.value)}
              >
                <option value="all">All branches</option>
                {branches.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="row inv-toolbar-group">
            <label className="inv-search-wrap" aria-label="Keyword search">
              <Search size={14} aria-hidden="true" />
              <input
                type="search"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="Keyword Search"
              />
            </label>
            <button
              type="button"
              className={viewMode === "table" ? "primary" : "outline"}
              aria-label="Table view"
              title="Table view"
              onClick={() => setViewMode("table")}
            >
              <List size={14} />
            </button>
            <button
              type="button"
              className={viewMode === "grid" ? "primary" : "outline"}
              aria-label="Card grid view"
              title="Card grid view"
              onClick={() => setViewMode("grid")}
            >
              <LayoutGrid size={14} />
            </button>
            {owner && workspace.archive && (
              <Archive
                kind="device"
                records={archivableDevices}
                save={workspace.archive}
                reload={onReload}
              />
            )}
            {owner && workspace.lookupEnrollment && (
              <button type="button" className="outline" onClick={onOpenRegistration}>
                Open Android registration
              </button>
            )}
          </div>
        </div>

        {viewMode === "table" ? (
          <div className="scroll cust-table-wrap">
            <table className="cust-table">
              <thead>
                <tr>
                  <th>Device</th>
                  <th>Branch</th>
                  <th>Serial</th>
                  <th>IMEI</th>
                  <th>Condition</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((d) => {
                  const isAvailable = d.tags[0] === "Available";
                  return (
                    <tr key={d.id}>
                      <td className="cust-primary-cell">
                        <div className="cust-person">
                          <span aria-hidden="true" className="avatar a0">
                            <Smartphone size={15} />
                          </span>
                          <span className="cust-stack">
                            <strong className="cust-name">{d.model}</strong>
                            <small className="cust-sub">{formatSpecs(d)}</small>
                          </span>
                        </div>
                      </td>
                      <td data-title="Branch">{d.branch || "—"}</td>
                      <td data-title="Serial">
                        <span className="cust-mono">{mask(d.serial)}</span>
                      </td>
                      <td data-title="IMEI">
                        <span className="cust-mono">{formatImei(d)}</span>
                      </td>
                      <td data-title="Condition">
                        {d.condition ? String(d.condition).replaceAll("_", " ") : "Good"}
                      </td>
                      <td data-title="Status">
                        <StatusBadge
                          status={isAvailable ? "Active" : "Completed"}
                          label={statusLabel(d)}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {filtered.length === 0 && (
              <EmptyState
                title="No devices found"
                description={hasFilters ? "Try clearing your filters." : "Add a new device to stock."}
              />
            )}
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState
            title="No devices found"
            description={hasFilters ? "Try clearing your filters." : "Add a new device to stock."}
          />
        ) : (
          <div className="workers-card-grid">
            {filtered.map((d) => {
              const isAvailable = d.tags[0] === "Available";
              return (
                <article
                  key={d.id}
                  className="worker-card worker-card-rect"
                  data-status={isAvailable ? "Active" : "Completed"}
                >
                  <div className="worker-rect-main">
                    <div className="worker-rect-thumb">
                      <span aria-hidden="true" className="worker-rect-avatar a0">
                        <Smartphone size={18} />
                      </span>
                    </div>
                    <div className="worker-rect-body">
                      <div className="worker-rect-top">
                        <h3 className="worker-rect-name">{d.model}</h3>
                        <StatusBadge
                          status={isAvailable ? "Active" : "Completed"}
                          label={statusLabel(d)}
                        />
                      </div>
                      <p className="worker-rect-contact">{formatSpecs(d)}</p>
                    </div>
                  </div>
                  <div className="compact-status-grid">
                    <div>
                      <span>Serial</span>
                      <strong className="ds-mono">{mask(d.serial)}</strong>
                    </div>
                    <div>
                      <span>IMEI</span>
                      <strong className="ds-mono">{formatImei(d)}</strong>
                    </div>
                    <div>
                      <span>Branch</span>
                      <strong>{d.branch || "—"}</strong>
                    </div>
                    <div>
                      <span>Condition</span>
                      <strong>{d.condition ? String(d.condition).replaceAll("_", " ") : "Good"}</strong>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {inventoryDirectory.footer}
      </div>
    </section>
  );
}
