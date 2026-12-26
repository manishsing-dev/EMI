import type { ReactNode } from "react";
import { Smartphone } from "lucide-react";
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
  const items = inventoryDirectory.items;
  const availableCount = items.filter((d) => d.tags[0] === "Available").length;
  const soldCount = items.length - availableCount;
  const branchCount = new Set(items.map((d) => d.branch).filter(Boolean)).size;

  const formatSpecs = (d: Row) =>
    [
      d.brand || "Mobile device",
      d.ram_gb ? `${d.ram_gb} GB RAM` : "",
      d.storage_gb ? `${d.storage_gb} GB` : "",
      d.color || "",
    ]
      .filter(Boolean)
      .join(" · ");

  const statusLabel = (d: Row) => {
    const raw = String(d.lifecycle_status || d.tags[0] || "Available");
    return raw.charAt(0).toUpperCase() + raw.slice(1).replaceAll("_", " ");
  };

  return (
    <section className="directory devices workers-shell">
      <div className="workers-main">
        <div className="workers-filter-bar" role="region" aria-label="Inventory filters">
          {inventoryDirectory.controls}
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

        {inventoryDirectory.view === "grid" ? (
          items.length === 0 ? (
            <EmptyState
              title="No devices found"
              description="Adjust filters or add a new device to stock."
            />
          ) : (
            <div className="workers-card-grid">
              {items.map((d) => {
                const isAvailable = d.tags[0] === "Available";
                const label = statusLabel(d);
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
                            label={label}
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
                        <strong className="ds-mono">
                          {d.imei1 ? mask(d.imei1) : d.imei1_tail ? `•••• ${d.imei1_tail}` : "—"}
                        </strong>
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
          )
        ) : (
          <div className="scroll cust-table-wrap">
            <table className="cust-table">
              <thead>
                <tr>
                  <th>Device</th>
                  <th>Serial</th>
                  <th>IMEI</th>
                  <th>Branch</th>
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
                            <Smartphone size={16} />
                          </span>
                          <span className="cust-stack">
                            <span className="cust-name">{d.model}</span>
                            <small className="cust-sub">{formatSpecs(d)}</small>
                          </span>
                        </div>
                      </td>
                      <td data-title="Serial">
                        <span className="cust-mono">{mask(d.serial)}</span>
                      </td>
                      <td data-title="IMEI">
                        <span className="cust-mono">
                          {d.imei1 ? mask(d.imei1) : d.imei1_tail ? `•••• ${d.imei1_tail}` : "—"}
                        </span>
                      </td>
                      <td data-title="Branch">{d.branch || "—"}</td>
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
            {!items.length && <p className="empty">No matching devices</p>}
          </div>
        )}

        {inventoryDirectory.footer}
      </div>

      <div role="region" className="workers-kpi-strip" aria-label="Inventory summary">
        <div className="workers-kpi-card" data-tone="neutral">
          <span>Total devices</span>
          <strong className="ds-numeric">{items.length}</strong>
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
          <strong className="ds-numeric">{branchCount}</strong>
        </div>
      </div>
    </section>
  );
}
