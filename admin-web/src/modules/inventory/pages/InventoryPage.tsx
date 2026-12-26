import { useMemo, useState, type ReactNode } from "react";
import { SlidersHorizontal, Search, Smartphone } from "lucide-react";
import { useDirectory } from "../../../shared/hooks/directory";
import { BottomSheet, Select, EmptyState, StatusBadge, ViewToggle } from "../../../design-system";
import { Archive } from "../../data/pages/archive";
import type { Row, Workspace } from "../../../shared/types/model";
import { mask } from "../../../shell/constants";

type InventoryPageProps = {
  allItems: Row[];
  context: string;
  owner: boolean;
  workspace: Workspace;
  archivableDevices: Row[];
  onReload: () => Promise<void>;
  onOpenRegistration: () => void;
  renderTable: (head: string[], rows: ReactNode[]) => ReactNode;
};

export function InventoryPage({
  allItems,
  context,
  owner,
  workspace,
  archivableDevices,
  onReload,
  onOpenRegistration,
}: InventoryPageProps) {
  const [keyword, setKeyword] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "available" | "sold">("all");
  const [branchFilter, setBranchFilter] = useState("all");
  const [sheetOpen, setSheetOpen] = useState(false);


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

  const { items, footer, view, viewAs, order, setOrder } = useDirectory(
    filtered, false, JSON.stringify([context, keyword, statusFilter, branchFilter]),
  );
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

  const filters = (
    <div className="inventory-options">
      <label>Branch
        <Select value={branchFilter} onChange={(e) => setBranchFilter(e.target.value)}>
          <option value="all">All branches</option>
          {branches.map((branch) => <option key={branch}>{branch}</option>)}
        </Select>
      </label>
      <label>Sort devices
        <Select value={order} onChange={(e) => setOrder(e.target.value)}>
          <option value="default">Available first</option>
          <option value="az">Model A–Z</option>
          <option value="za">Model Z–A</option>
        </Select>
      </label>
    </div>
  );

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
          <label className="inv-search-wrap">
            <Search size={16} aria-hidden="true" />
            <input type="search" aria-label="Search inventory" value={keyword}
              onChange={(e) => setKeyword(e.target.value)} placeholder="Find a device" />
          </label>
          <button type="button" className="outline inv-filter-trigger"
            aria-haspopup="dialog" aria-expanded={sheetOpen} onClick={() => setSheetOpen(true)}>
            <SlidersHorizontal size={16} aria-hidden="true" /> Filters
          </button>
          {filters}
          <div className="row inv-toolbar-group">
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

        <div className="inventory-chips" role="group" aria-label="Filter by status">
          {(["all", "available", "sold"] as const).map((key) => (
            <button type="button" key={key} aria-pressed={statusFilter === key}
              onClick={() => setStatusFilter(key)}>
              {{all: "All", available: "Available", sold: "Assigned"}[key]}
            </button>
          ))}
        </div>
        <div className="inventory-results">
          <output>{filtered.length} of {allItems.length} devices{branchFilter !== "all" && ` · ${branchFilter}`}</output>
          {hasFilters && <button type="button" className="outline" onClick={clearFilters}>Clear filters</button>}
          <ViewToggle value={view} onChange={viewAs} label="Inventory view mode" />
        </div>
        <BottomSheet open={sheetOpen} title="Inventory filters" onClose={() => setSheetOpen(false)}
          footer={<>
            <button className="outline" type="button" onClick={clearFilters}>Clear filters</button>
            <button className="primary" type="button" onClick={() => setSheetOpen(false)}>Show {filtered.length} devices</button>
          </>}>
          {filters}
        </BottomSheet>
        {view === "list" ? (
          <div className="scroll cust-table-wrap" role="region" aria-label="Device inventory" tabIndex={0}>
            <table className="cust-table" aria-label="Devices in inventory">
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
                {items.map((d) => {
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
            {items.map((d) => {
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

        {footer}
      </div>
    </section>
  );
}
