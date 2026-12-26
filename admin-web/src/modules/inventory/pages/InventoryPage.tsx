import { useMemo, useState, type ReactNode } from "react";
import { ChevronRight, ExternalLink, MapPin, Search, ShieldCheck, SlidersHorizontal, Smartphone } from "lucide-react";
import { useDirectory } from "../../../shared/hooks/directory";
import { BottomSheet, Button, Select, EmptyState, StatusBadge, ViewToggle } from "../../../design-system";
import { Archive } from "../../data/pages/archive";
import type { Row, Workspace } from "../../../shared/types/model";
import { isValidImeiLuhn } from "../../../shared/lib/sale-utils";
import { mask } from "../../../shell/constants";
import "./inventory-page.scss";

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

const KYM_URL = "https://ceir.sancharsaathi.gov.in/Device/SancharSaathiKym.jsp";

function formatIdentifier(value: unknown, tail?: unknown) {
  const text = String(value || tail || "").trim();
  return text ? mask(text) : "—";
}

function formatImei(d: Row, index: 1 | 2) {
  return formatIdentifier(d[`imei${index}`], d[`imei${index}_tail`]);
}

function formatSpecs(d: Row) {
  return [
    d.brand || "Mobile device",
    d.ram_gb ? `${d.ram_gb} GB RAM` : "",
    d.storage_gb ? `${d.storage_gb} GB storage` : "",
    d.color || "",
  ].filter(Boolean).join(" · ");
}

function conditionLabel(d: Row) {
  return d.condition ? String(d.condition).replaceAll("_", " ") : "Not recorded";
}

function statusLabel(d: Row) {
  const raw = String(d.lifecycle_status || d.tags[0] || "Available");
  return raw.charAt(0).toUpperCase() + raw.slice(1).replaceAll("_", " ");
}

function InventoryStatus({ device }: { device: Row }) {
  const available = device.tags[0] === "Available";
  return <StatusBadge status={available ? "Available" : "Assigned"} tone={available ? "success" : "neutral"} label={statusLabel(device)} />;
}

function imeiCheck(raw: unknown, tail: unknown) {
  const text = String(raw || "").trim();
  if (!text && !tail) return "Not recorded";
  // The hosted snapshot only exposes four-character tails. Never treat a tail
  // as a complete IMEI, or a correct checksum as proof of device authenticity.
  if (text.length <= 4 || /[•*]/.test(text)) return "Masked; checksum not checked";
  if (!/^[0-9]{15}$/.test(text)) return "Unexpected format";
  return isValidImeiLuhn(text) ? "Checksum passes, not independently verified" : "Checksum does not pass";
}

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
  const [selectedDeviceId, setSelectedDeviceId] = useState<string | null>(null);
  const selectedDevice = selectedDeviceId ? allItems.find((device) => device.id === selectedDeviceId) : undefined;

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
      const hay = [d.model, d.brand, d.serial, d.serial_tail, d.imei1, d.imei1_tail, d.imei2, d.imei2_tail, d.branch, d.condition, d.lifecycle_status]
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

  const empty = <EmptyState title="No devices found" description={hasFilters ? "Try clearing your filters." : "Add a new device to stock."} />;

  return (
    <section className="directory devices workers-shell inv-compact-shell inventory-page">
      <div role="region" className="inventory-metric-rail" aria-label="Inventory summary" tabIndex={0}>
        <div className="inventory-metric" data-tone="neutral">
          <span>Total devices</span><strong className="ds-numeric">{allItems.length}</strong>
        </div>
        <div className="inventory-metric" data-tone="success">
          <span>Available</span><strong className="ds-numeric">{availableCount}</strong>
        </div>
        <div className="inventory-metric" data-tone="info">
          <span>Sold / Assigned</span><strong className="ds-numeric">{soldCount}</strong>
        </div>
        <div className="inventory-metric" data-tone="warning">
          <span>Branches</span><strong className="ds-numeric">{branches.length}</strong>
        </div>
      </div>

      <div className="workers-main inventory-main">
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

        <div className="inventory-filter-row">
          <div className="inventory-chips" role="group" aria-label="Filter by status">
            {(["all", "available", "sold"] as const).map((key) => (
              <button type="button" key={key} aria-pressed={statusFilter === key}
                onClick={() => setStatusFilter(key)}>
                {{all: "All", available: "Available", sold: "Assigned"}[key]}
              </button>
            ))}
          </div>
          <ViewToggle value={view} onChange={viewAs} label="Inventory view mode" />
        </div>
        <div className="inventory-results">
          <output>{filtered.length} of {allItems.length} devices{branchFilter !== "all" && ` · ${branchFilter}`}</output>
          {hasFilters && <button type="button" className="outline" onClick={clearFilters}>Clear filters</button>}
        </div>
        <BottomSheet open={sheetOpen} title="Inventory filters" onClose={() => setSheetOpen(false)}
          className="inventory-filter-sheet"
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
                {items.map((d) => (
                  <tr key={d.id}>
                    <td className="cust-primary-cell">
                      <button type="button" className="cust-person inventory-table-detail" aria-label={`View device details for ${d.model}`} onClick={() => setSelectedDeviceId(d.id)}>
                        <span aria-hidden="true" className="avatar a0"><Smartphone size={15} /></span>
                        <span className="cust-stack">
                          <strong className="cust-name">{d.model}</strong>
                          <small className="cust-sub">{formatSpecs(d)}</small>
                        </span>
                        <ChevronRight size={14} aria-hidden="true" />
                      </button>
                    </td>
                    <td data-title="Branch">{d.branch || "—"}</td>
                    <td data-title="Serial"><span className="cust-mono">{formatIdentifier(d.serial, d.serial_tail)}</span></td>
                    <td data-title="IMEI">
                      <span className="inventory-table-imei">
                        <span className="cust-mono">1: {formatImei(d, 1)}</span>
                        {formatImei(d, 2) !== "—" && <span className="cust-mono">2: {formatImei(d, 2)}</span>}
                      </span>
                    </td>
                    <td data-title="Condition">{conditionLabel(d)}</td>
                    <td data-title="Status"><InventoryStatus device={d} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {filtered.length === 0 && empty}
          </div>
        ) : filtered.length === 0 ? empty : (
          <div className="workers-card-grid inventory-device-grid">
            {items.map((d) => (
              <article key={d.id} className="worker-card inventory-device-card"
                data-status={d.tags[0] === "Available" ? "Active" : "Completed"}>
                <button type="button" className="inventory-device-open" aria-label={`View device details for ${d.model}`} onClick={() => setSelectedDeviceId(d.id)}>
                  <span className="inventory-device-band">
                    <InventoryStatus device={d} />
                    <span className="inventory-device-branch"><MapPin size={14} aria-hidden="true" /> {d.branch || "Branch not recorded"}</span>
                  </span>
                  <span className="inventory-device-panel">
                    <span className="inventory-device-icon" aria-hidden="true"><Smartphone size={22} /></span>
                    <span className="inventory-device-identity">
                      <strong className="inventory-device-name">{d.model}</strong>
                      <span className="inventory-device-specs">{formatSpecs(d)}</span>
                    </span>
                    <ChevronRight className="inventory-device-arrow" size={16} aria-hidden="true" />
                    <span className="inventory-identifiers">
                      <span><span>Serial</span><strong className="ds-mono">{formatIdentifier(d.serial, d.serial_tail)}</strong></span>
                      <span><span>IMEI 1</span><strong className="ds-mono">{formatImei(d, 1)}</strong></span>
                      {formatImei(d, 2) !== "—" && <span><span>IMEI 2</span><strong className="ds-mono">{formatImei(d, 2)}</strong></span>}
                    </span>
                    {d.condition && <span className="inventory-device-condition">Condition · {conditionLabel(d)}</span>}
                  </span>
                </button>
              </article>
            ))}
          </div>
        )}

        {footer}
      </div>

      <BottomSheet open={Boolean(selectedDevice)} title="Device details" onClose={() => setSelectedDeviceId(null)}
        className="inventory-detail-sheet" footer={<Button variant="primary" onClick={() => setSelectedDeviceId(null)}>Done</Button>}>
        {selectedDevice && (
          <div className="inventory-detail">
            <div className="inventory-detail-hero">
              <InventoryStatus device={selectedDevice} />
              <div className="inventory-detail-heading">
                <span className="inventory-device-icon" aria-hidden="true"><Smartphone size={26} /></span>
                <span>
                  <h3>{selectedDevice.model}</h3>
                  <span>{formatSpecs(selectedDevice)}</span>
                </span>
              </div>
            </div>
            <dl className="inventory-detail-fields">
              <div><dt>Branch</dt><dd>{selectedDevice.branch || "—"}</dd></div>
              <div><dt>Condition</dt><dd>{conditionLabel(selectedDevice)}</dd></div>
              <div><dt>Serial</dt><dd className="ds-mono">{formatIdentifier(selectedDevice.serial, selectedDevice.serial_tail)}</dd></div>
              <div><dt>IMEI 1</dt><dd className="ds-mono">{formatImei(selectedDevice, 1)}</dd></div>
              <div><dt>IMEI 2</dt><dd className="ds-mono">{formatImei(selectedDevice, 2)}</dd></div>
              {selectedDevice.purchase_date && <div><dt>Purchase date</dt><dd>{selectedDevice.purchase_date}</dd></div>}
              {selectedDevice.warranty_until && <div><dt>Warranty until</dt><dd>{selectedDevice.warranty_until}</dd></div>}
            </dl>
            <section className="inventory-verification" aria-label="Identifier verification">
              <h3><ShieldCheck size={18} aria-hidden="true" /> Identifier verification</h3>
              <StatusBadge status="Not independently verified" tone="neutral" dot />
              <dl className="inventory-verification-results">
                <div><dt>IMEI 1 format</dt><dd>{imeiCheck(selectedDevice.imei1, selectedDevice.imei1_tail)}</dd></div>
                <div><dt>IMEI 2 format</dt><dd>{imeiCheck(selectedDevice.imei2, selectedDevice.imei2_tail)}</dd></div>
              </dl>
              <p>Only masked identifiers are displayed. Internal sale checks detect duplicate inventory identifiers and validate IMEI format; they do not certify handset genuineness, blacklist status, or manufacturer serials.</p>
              <p>With the physical handset and packaging, compare both IMEIs and the serial. Use the official DoT service to check handset status directly. No device identifiers are sent by EMIGuard.</p>
              <a className="inventory-verify-link" href={KYM_URL} target="_blank" rel="noopener noreferrer">Open Sanchar Saathi KYM <ExternalLink size={15} aria-hidden="true" /></a>
            </section>
          </div>
        )}
      </BottomSheet>
    </section>
  );
}
