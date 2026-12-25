import type { ReactNode } from "react";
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
    <section className={"directory devices " + inventoryDirectory.view}>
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
      {renderTable(
        ["Model", "Serial", "Branch", "Status"],
        inventoryDirectory.items.map((d) => (
          <tr key={d.id}>
            <td><strong>{d.model}</strong></td>
            <td data-title="Serial">{mask(d.serial)}</td>
            <td data-title="Branch">{d.branch}</td>
            <td data-title="Status">
              <span className="record-chip" data-status={d.tags[0]}>{d.tags[0]}</span>
            </td>
          </tr>
        )),
      )}
      {inventoryDirectory.footer}
    </section>
  );
}
