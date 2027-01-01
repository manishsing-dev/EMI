import "./data-admin-workspace.scss";
import { useEffect, useMemo, useState } from "react";
import {
  Archive,
  Database,
  Download,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Search,
} from "lucide-react";
import type { Row, Workspace } from "../../../shared/types/model";
import { date, money } from "../../../shared/components/charts";
import { downloadBlob } from "../../../shared/lib/pdf";
import {
  FINANCIAL_STATE_LABELS,
  deriveFinancialState,
} from "../../../shared/lib/sale-utils";

type Category =
  | "agreements"
  | "customers"
  | "inventory"
  | "enrollments"
  | "documents"
  | "archived"
  | "test_data";

const CATEGORIES: Array<{ key: Category; label: string }> = [
  { key: "agreements", label: "Agreements" },
  { key: "customers", label: "Customers" },
  { key: "inventory", label: "Inventory" },
  { key: "enrollments", label: "Enrollments" },
  { key: "documents", label: "Documents" },
  { key: "archived", label: "Archived" },
  { key: "test_data", label: "Test data" },
];

export function DataManagement({
  workspace,
  customers,
  devices,
  loans,
  inventoryIntegrationEnabled,
  onToggleInventoryIntegration,
  onOpenAgreement,
  onReload,
}: {
  workspace: Workspace;
  customers: Row[];
  devices: Row[];
  loans: Row[];
  inventoryIntegrationEnabled: boolean;
  onToggleInventoryIntegration: (enabled: boolean) => Promise<void> | void;
  onOpenAgreement: (loan: Row) => void;
  onReload: () => Promise<void>;
}) {
  const isOwner = workspace.role === "owner";
  const [category, setCategory] = useState<Category>("agreements");
  const [query, setQuery] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [reason, setReason] = useState("");
  const [confirmReauth, setConfirmReauth] = useState(false);
  const [serverSummary, setServerSummary] = useState<Awaited<
    ReturnType<NonNullable<Workspace["dataManagement"]>["summary"]>
  > | null>(null);
  const [summaryError, setSummaryError] = useState("");

  useEffect(() => {
    if (!isOwner || !workspace.dataManagement) return;
    let active = true;
    workspace.dataManagement.summary().then(
      (s) => {
        if (!active) return;
        setServerSummary(s);
        setSummaryError("");
      },
      (err) => {
        if (!active) return;
        setSummaryError(
          err instanceof Error
            ? err.message
            : "Data management summary RPC unavailable.",
        );
      },
    );
    return () => {
      active = false;
    };
  }, [isOwner, workspace.dataManagement, inventoryIntegrationEnabled]);

  const q = query.trim().toLowerCase();

  const items = useMemo<Row[]>(() => {
    const matchText = (parts: unknown[]) =>
      !q ||
      parts
        .map((p) => String(p ?? ""))
        .join(" ")
        .toLowerCase()
        .includes(q);

    switch (category) {
      case "agreements":
        return loans
          .filter(
            (l) =>
              !l.archived_at &&
              matchText([l.id, l.name, l.model, l.serial, l.branch]),
          )
          .map((l) => ({
            id: l.id,
            title: `${l.name} · ${l.model}`,
            subtitle: `#${String(l.id).slice(0, 8)} · ${FINANCIAL_STATE_LABELS[deriveFinancialState(l)]} · Balance ${money(Number(l.balance || 0))}`,
            protectedReason:
              Number(l.paid || 0) !== 0
                ? "Protected financial record (payments recorded)"
                : l.enrollment_status === "verified" ||
                    l.enrollment_status === "device_enrolled"
                  ? "Active device enrollment — release first"
                  : l.onHold
                    ? "Open dispute hold"
                    : "",
            raw: l,
          }));
      case "customers":
        return customers
          .filter((c) => !c.archived_at && matchText([c.id, c.name, c.phone]))
          .map((c) => {
            const linked = loans.filter((l) => l.customer === c.id).length;
            return {
              id: c.id,
              title: c.name,
              subtitle: `••••${String(c.phone || "").slice(-4)} · ${linked} linked agreement(s)`,
              protectedReason:
                linked > 0
                  ? `${linked} linked agreement(s) — archive instead`
                  : "",
              raw: c,
            };
          });
      case "inventory":
        return devices
          .filter(
            (d) =>
              !d.archived_at && matchText([d.id, d.model, d.serial, d.branch]),
          )
          .map((d) => {
            const linked = loans.filter(
              (l) => l.device === d.id && !l.voided_at,
            ).length;
            return {
              id: d.id,
              title: `${d.model} · ••••${String(d.serial || "").slice(-4)}`,
              subtitle: `${d.branch} · ${d.sold ? "Assigned" : "Available"}`,
              protectedReason:
                linked > 0 || d.sold ? "Assigned to agreement history" : "",
              raw: d,
            };
          });
      case "enrollments":
        return loans
          .filter(
            (l) =>
              l.enrollment_status &&
              l.enrollment_status !== "pending_scan" &&
              matchText([l.id, l.name, l.model, l.enrollment_status]),
          )
          .map((l) => ({
            id: l.id,
            title: `${l.model} · ${l.name}`,
            subtitle: `Enrollment: ${l.enrollment_status} · Release: ${l.release_status || "not_requested"}`,
            protectedReason:
              l.release_status !== "confirmed" &&
              (l.enrollment_status === "verified" ||
                l.enrollment_status === "device_enrolled")
                ? "Active enrollment — complete Release Wizard first"
                : "",
            raw: l,
          }));
      case "archived":
        return [
          ...customers
            .filter(
              (c) => Boolean(c.archived_at) && matchText([c.name, c.phone]),
            )
            .map((c) => ({
              id: c.id,
              kind: "customer",
              title: `Customer · ${c.name}`,
              subtitle: `Archived ${date(c.archived_at, true)}`,
              protectedReason: "",
              raw: c,
            })),
          ...devices
            .filter(
              (d) => Boolean(d.archived_at) && matchText([d.model, d.serial]),
            )
            .map((d) => ({
              id: d.id,
              kind: "device",
              title: `Device · ${d.model}`,
              subtitle: `Archived ${date(d.archived_at, true)}`,
              protectedReason: "",
              raw: d,
            })),
          ...loans
            .filter(
              (l) =>
                Boolean(l.archived_at) && matchText([l.name, l.model, l.id]),
            )
            .map((l) => ({
              id: l.id,
              kind: "agreement",
              title: `Agreement · ${l.name} (${l.model})`,
              subtitle: `Archived ${date(l.archived_at, true)}`,
              protectedReason: "Financial records retained",
              raw: l,
            })),
        ];
      case "test_data":
        return loans
          .filter(
            (l) =>
              matchText([l.name, l.model, l.id]) &&
              (String(l.name || "")
                .toLowerCase()
                .includes("test") ||
                String(l.name || "")
                  .toLowerCase()
                  .includes("qa ") ||
                Boolean(l.voided_at)),
          )
          .map((l) => ({
            id: l.id,
            title: `${l.name} · ${l.model}`,
            subtitle: `#${String(l.id).slice(0, 8)} · Paid ${money(Number(l.paid || 0))} · ${l.voided_at ? "Voided" : "Active"}`,
            protectedReason:
              Number(l.paid || 0) !== 0
                ? "Has payments — reverse/refund first"
                : l.enrollment_status === "verified" ||
                    l.enrollment_status === "device_enrolled"
                  ? "Enrolled device — release first"
                  : "",
            raw: l,
          }));
      default:
        return [];
    }
  }, [category, customers, devices, loans, q]);

  const isStagingOrDemo =
    !workspace.deviceFinancing || window.location.hostname.includes("ais-");

  function exportSelected() {
    const chosen = items.filter(
      (i) => !selectedIds.length || selectedIds.includes(i.id),
    );
    const payload = {
      exported_at: new Date().toISOString(),
      shop: workspace.name,
      category,
      count: chosen.length,
      records: chosen.map((c) => c.raw),
    };
    downloadBlob(
      new Blob([JSON.stringify(payload, null, 2)], {
        type: "application/json",
      }),
      `EMIGuard-${category}-backup-${new Date().toISOString().slice(0, 10)}.json`,
    );
    setStatus(
      `Exported ${chosen.length} ${category} record(s) to JSON backup.`,
    );
  }

  async function archiveOrRestore(archive: boolean) {
    if (!workspace.archive || !selectedIds.length) return;
    if (reason.trim().length < 5) {
      setError("Enter a reason (minimum 5 characters).");
      return;
    }
    const kind =
      category === "customers"
        ? "customer"
        : category === "inventory"
          ? "device"
          : null;
    if (!kind) {
      setError(
        "Use the agreement Action Centre to archive or void agreements safely.",
      );
      return;
    }
    setBusy(true);
    setError("");
    setStatus("");
    try {
      await workspace.archive(kind, selectedIds, archive, reason.trim());
      setSelectedIds([]);
      setReason("");
      setConfirmReauth(false);
      await onReload();
      setStatus(
        `${archive ? "Archived" : "Restored"} ${selectedIds.length} record(s) safely.`,
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not update records.",
      );
    } finally {
      setBusy(false);
    }
  }

  if (!isOwner) {
    return (
      <section className="panel settings-card">
        <div className="settings-card-head">
          <span className="settings-icon">
            <ShieldAlert size={18} />
          </span>
          <div>
            <h2>Data management</h2>
            <p>
              Only authorized shop owners can access administration and data
              retention controls.
            </p>
          </div>
        </div>
      </section>
    );
  }

  return (
    <div className="settings-stack data-admin-workspace">
      {summaryError && (
        <section className="panel settings-card" role="alert">
          <p className="u-m-0">
            <strong>Backend summary unavailable:</strong> {summaryError}
          </p>
        </section>
      )}
      {serverSummary && (
        <section
          className="data-summary-panel"
          aria-label="Server record summary"
        >
          <div className="dm-summary-grid">
            <div className="dm-summary-cell">
              <span>Customers</span>
              <strong>{serverSummary.customers_total}</strong>
            </div>
            <div className="dm-summary-cell">
              <span>Agreements</span>
              <strong>{serverSummary.agreements_total}</strong>
            </div>
            <div className="dm-summary-cell">
              <span>Voided</span>
              <strong>{serverSummary.agreements_voided}</strong>
            </div>
            <div className="dm-summary-cell">
              <span>Cancelled</span>
              <strong>{serverSummary.agreements_cancelled}</strong>
            </div>
            <div className="dm-summary-cell">
              <span>Archived</span>
              <strong>{serverSummary.agreements_archived}</strong>
            </div>
            <div className="dm-summary-cell">
              <span>Inventory</span>
              <strong>{serverSummary.inventory_total}</strong>
            </div>
            <div className="dm-summary-cell">
              <span>Active Enrollments</span>
              <strong>{serverSummary.enrollments_active}</strong>
            </div>
            {serverSummary.releases_pending !== undefined && (
              <div className="dm-summary-cell">
                <span>Pending Releases</span>
                <strong>{serverSummary.releases_pending}</strong>
              </div>
            )}
            {serverSummary.financial_documents_total !== undefined && (
              <div className="dm-summary-cell">
                <span>Documents</span>
                <strong>{serverSummary.financial_documents_total}</strong>
              </div>
            )}
            {serverSummary.audit_logs_total !== undefined && (
              <div className="dm-summary-cell">
                <span>Audit Logs</span>
                <strong>{serverSummary.audit_logs_total}</strong>
              </div>
            )}
          </div>
        </section>
      )}
      <section className="panel settings-card">
        <div className="settings-card-head">
          <span className="settings-icon">
            <Database size={18} />
          </span>
          <div>
            <h2>Enable Inventory Management</h2>
            <p>
              Run sales and device financing independently of mobile stock
              inventory. Disabling this hides Inventory navigation without
              deleting existing devices or historical records.
            </p>
          </div>
        </div>
        <div className="dm-toggle-row">
          <div className="u-stack-xs">
            <div className="dm-status-heading">
              <span>Status:</span>
              <span
                className={`lifecycle-pill ${inventoryIntegrationEnabled ? "tone-success" : "tone-neutral"}`}
              >
                {inventoryIntegrationEnabled ? "Enabled" : "Disabled"}
              </span>
            </div>
            <p className="location-empty-note u-m-0">
              {inventoryIntegrationEnabled
                ? "New agreements may link to inventory stock, and voiding returns linked stock to available."
                : "Agreements operate independently with manual device entry. Voiding never modifies stock counts."}
            </p>
          </div>
          <button
            type="button"
            className={inventoryIntegrationEnabled ? "outline" : "primary"}
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setError("");
              try {
                await onToggleInventoryIntegration(
                  !inventoryIntegrationEnabled,
                );
                setStatus(
                  !inventoryIntegrationEnabled
                    ? "Inventory integration enabled."
                    : "Inventory integration disabled. All existing inventory records remain safely preserved.",
                );
              } catch (err) {
                setError(
                  err instanceof Error
                    ? err.message
                    : "Could not update setting.",
                );
              } finally {
                setBusy(false);
              }
            }}
          >
            {inventoryIntegrationEnabled
              ? "Disable integration"
              : "Enable integration"}
          </button>
        </div>
      </section>

      <section className="panel settings-card">
        <div className="settings-card-head">
          <span className="settings-icon">
            <ShieldCheck size={18} />
          </span>
          <div>
            <h2>Data management centre</h2>
            <p>
              Archiving is the default non-destructive action. Financial records
              with payments and actively enrolled devices are strictly protected
              against accidental deletion.
            </p>
          </div>
        </div>

        <nav className="ds-tabs ds-tabs-underline" aria-label="Data categories">
          {CATEGORIES.map((c) => (
            <button
              key={c.key}
              type="button"
              className={category === c.key ? "ds-tab is-active" : "ds-tab"}
              onClick={() => {
                setCategory(c.key);
                setSelectedIds([]);
                setError("");
                setStatus("");
              }}
            >
              {c.label}
            </button>
          ))}
        </nav>

        <div className="dm-toolbar">
          <div className="ds-search">
            <Search className="ds-search-icon" size={15} aria-hidden="true" />
            <input
              type="search"
              aria-label={`Search ${category}`}
              placeholder={`Search ${category}…`}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <button
            type="button"
            className="outline dm-export-button"
            aria-label="Export backup JSON"
            onClick={exportSelected}
          >
            <Download size={14} aria-hidden="true" />
            <span>Export</span>
            <span className="dm-export-detail" aria-hidden="true">
              backup JSON
            </span>
          </button>
        </div>

        {status && (
          <p role="status" className="settings-alert ok u-m-0">
            {status}
          </p>
        )}
        {error && (
          <div className="financing-alert" role="alert">
            {error}
          </div>
        )}

        {category === "test_data" && (
          <div className="release-notice-box">
            <strong>
              {isStagingOrDemo
                ? "Staging / local environment"
                : "Production environment protection"}
            </strong>
            <p className="location-empty-note u-m-0">
              {isStagingOrDemo
                ? "Only records with ₹0 net paid and released/unenrolled devices are eligible. Export a backup before any cleanup."
                : "Automated test-data cleanup is disabled in production to protect live customer records."}
            </p>
          </div>
        )}

        {category === "documents" ? (
          <p className="location-empty-note u-m-0">
            Customer KYC and signed agreement PDFs are stored with immutable
            retention. Open any agreement → <strong>Customer</strong> tab to
            review or download individual documents.
          </p>
        ) : items.length === 0 ? (
          <p className="location-empty-note u-m-0">
            No matching records in {category}.
          </p>
        ) : (
          <ul className="dm-list">
            {items.slice(0, 50).map((item) => {
              const isSelected = selectedIds.includes(item.id);
              const blocked = Boolean(item.protectedReason);
              return (
                <li key={item.id} className="dm-row">
                  <label className="dm-row-check">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={(e) =>
                        setSelectedIds((prev) =>
                          e.target.checked
                            ? [...prev, item.id]
                            : prev.filter((id) => id !== item.id),
                        )
                      }
                    />
                    <div className="dm-row-content">
                      <span className="dm-row-title">{item.title}</span>
                      <span className="dm-row-subtitle">{item.subtitle}</span>
                      {blocked && (
                        <span className="dm-protected-tag">
                          {item.protectedReason}
                        </span>
                      )}
                    </div>
                  </label>
                  {(category === "agreements" ||
                    category === "enrollments" ||
                    category === "test_data") && (
                    <button
                      type="button"
                      className="outline"
                      onClick={() => onOpenAgreement(item.raw)}
                    >
                      Open
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {selectedIds.length > 0 &&
          (category === "customers" ||
            category === "inventory" ||
            category === "archived") && (
            <div className="agreement-void-panel">
              <div className="agreement-void-confirm">
                <strong>{selectedIds.length} record(s) selected</strong>
                <input
                  type="text"
                  minLength={5}
                  maxLength={500}
                  placeholder="Reason (required, min 5 characters)"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
                <label className="check">
                  <input
                    type="checkbox"
                    checked={confirmReauth}
                    onChange={(e) => setConfirmReauth(e.target.checked)}
                  />
                  I confirm authorized owner approval and understand
                  dependencies are verified before saving.
                </label>
                <div className="wizard-btn-row">
                  {category === "archived" ? (
                    <button
                      type="button"
                      className="primary"
                      disabled={
                        busy || !confirmReauth || reason.trim().length < 5
                      }
                      onClick={() => void archiveOrRestore(false)}
                    >
                      <RotateCcw size={14} /> Restore selected
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="outline"
                      disabled={
                        busy || !confirmReauth || reason.trim().length < 5
                      }
                      onClick={() => void archiveOrRestore(true)}
                    >
                      <Archive size={14} /> Archive selected (non-destructive)
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
      </section>
    </div>
  );
}
