import type { ReactNode } from "react";
import { MapPin, Smartphone } from "lucide-react";
import { EmptyState, EntityCard, StatusBadge } from "../../../design-system";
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
  renderTable,
}: InventoryPageProps) {
  return (
    <section className="directory devices">
      {inventoryDirectory.controls}
      {owner && workspace.archive && (
        <Archive kind="device" records={archivableDevices} save={workspace.archive} reload={onReload} />
      )}
      {owner && workspace.lookupEnrollment && (
        <div className="row pad">
          <h2>Device inventory</h2>
          <button className="outline" onClick={onOpenRegistration}>
            Open Android registration
          </button>
        </div>
      )}
      {inventoryDirectory.view === "grid" ? (
        inventoryDirectory.items.length === 0 ? (
          <EmptyState title="No phones found" description="Try another filter or add a new phone to stock." />
        ) : (
          <div className="ds-entity-grid">
            {inventoryDirectory.items.map((d) => {
              const specs = [
                d.ram_gb ? `${d.ram_gb} GB` : "",
                d.storage_gb ? `${d.storage_gb} GB` : "",
                d.color || "",
              ]
                .filter(Boolean)
                .join(" · ");
              return (
              <div key={d.id} className="ds-entity-grid-item">
                <EntityCard
                  title={d.model}
                  subtitle={[d.brand || "Mobile device", specs].filter(Boolean).join(" · ")}
                  avatar={<Smartphone size={18} aria-hidden="true" />}
                  status={d.tags[0] === "Available" ? "Active" : "Archived"}
                  statusLabel={String(d.lifecycle_status || d.tags[0])}
                  stats={[
                    { icon: <Smartphone size={14} />, label: "Serial", value: mask(d.serial) },
                    { icon: <MapPin size={14} />, label: "Branch", value: d.branch },
                  ]}
                />
              </div>
              );
            })}
          </div>
        )
      ) : (
        renderTable(
          ["Model", "Serial", "Branch", "Status"],
          inventoryDirectory.items.map((d) => (
            <tr key={d.id}>
              <td><strong>{d.model}</strong></td>
              <td data-title="Serial" className="ds-mono">{mask(d.serial)}</td>
              <td data-title="Branch">{d.branch}</td>
              <td data-title="Status">
                <StatusBadge
                  status={d.tags[0] === "Available" ? "Active" : "Archived"}
                  label={d.tags[0]}
                />
              </td>
            </tr>
          )),
        )
      )}
      {inventoryDirectory.footer}
    </section>
  );
}
