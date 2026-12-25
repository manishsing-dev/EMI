import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Download,
  LayoutGrid,
  Rows3,
  SlidersHorizontal,
} from "lucide-react";
import { cn, csvCell } from "../utilities/format";
import { Button } from "./Button";
import { EmptyState, ErrorState, Skeleton } from "./Feedback";
import { Pagination } from "./Layout";
import { SearchInput } from "./FormControls";

export type ColumnPriority = 1 | 2 | 3;

export interface DataGridColumn<T> {
  label: string;
  value: (item: T) => string | number;
  render?: (item: T) => ReactNode;
  action?: boolean;
  align?: "left" | "center" | "right";
  numeric?: boolean;
  /** 1 = essential (always shown on mobile card), 2 = tablet+, 3 = desktop only */
  priority?: ColumnPriority;
  pinned?: boolean;
  width?: number;
}

export interface DataGridProps<T extends { id: string }> {
  name: string;
  items: T[];
  columns: DataGridColumn<T>[];
  allowExport?: boolean;
  loading?: boolean;
  error?: string;
  onRetry?: () => void;
  bulkActions?: (selectedItems: T[], clearSelection: () => void) => ReactNode;
  emptyTitle?: string;
  emptyDescription?: string;
  toolbarExtra?: ReactNode;
  mobileCards?: boolean;
  defaultView?: "grid" | "list";
  defaultPageSize?: number;
  className?: string;
}

export function DataGrid<T extends { id: string }>({
  name,
  items,
  columns,
  allowExport = false,
  loading = false,
  error,
  onRetry,
  bulkActions,
  emptyTitle = "No matching records",
  emptyDescription,
  toolbarExtra,
  mobileCards = true,
  defaultView,
  defaultPageSize = 25,
  className,
}: DataGridProps<T>) {
  const baseStorageKey = `grid-${name.toLowerCase().replace(/\s+/g, "-")}`;
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(max-width: 768px)").matches
      : false,
  );
  const viewStorageKey = isMobileViewport
    ? `emiguard-view-mobile:${baseStorageKey}`
    : `emiguard-view:${baseStorageKey}`;
  const readView = useCallback(
    (mobile: boolean): "grid" | "list" => {
      const key = mobile
        ? `emiguard-view-mobile:${baseStorageKey}`
        : `emiguard-view:${baseStorageKey}`;
      if (typeof window !== "undefined") {
        try {
          const stored = window.localStorage.getItem(key);
          if (stored === "grid" || stored === "list") return stored;
        } catch {
          /* ignore storage errors */
        }
      }
      if (mobileCards && mobile) return "grid";
      return defaultView ?? "list";
    },
    [baseStorageKey, defaultView, mobileCards],
  );
  const [view, setViewState] = useState<"grid" | "list">(() => readView(isMobileViewport));
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(max-width: 768px)");
    const onChange = (event: MediaQueryListEvent) => setIsMobileViewport(event.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  useEffect(() => {
    setViewState(readView(isMobileViewport));
  }, [isMobileViewport, readView]);
  const setView = useCallback(
    (next: "grid" | "list") => {
      setViewState(next);
      try {
        window.localStorage.setItem(viewStorageKey, next);
      } catch {
        /* ignore storage errors */
      }
    },
    [viewStorageKey],
  );
  const [query, setQuery] = useState("");
  const [filterCol, setFilterCol] = useState(-1);
  const [sort, setSort] = useState({ index: -1, direction: 1 as 1 | -1 });
  const [page, setPage] = useState(0);
  const [limit, setLimit] = useState(defaultPageSize);
  const [widths, setWidths] = useState<Record<number, number>>({});
  const [hidden, setHidden] = useState<number[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [colOpen, setColOpen] = useState(false);
  const [colMenuStyle, setColMenuStyle] = useState<CSSProperties>({});
  const colBtnRef = useRef<HTMLButtonElement>(null);
  const colMenuRef = useRef<HTMLDivElement>(null);

  const updateColMenuPosition = useCallback(() => {
    const btn = colBtnRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const menuWidth = 228;
    const margin = 12;
    const estHeight = Math.min(360, window.innerHeight - margin * 2);
    const spaceBelow = window.innerHeight - rect.bottom - margin;
    const spaceAbove = rect.top - margin;
    const openUp = spaceBelow < 220 && spaceAbove > spaceBelow;
    const maxHeight = Math.max(160, Math.min(estHeight, openUp ? spaceAbove - 6 : spaceBelow - 6));
    const right = Math.max(margin, window.innerWidth - rect.right);
    const clampedLeft =
      window.innerWidth - right - menuWidth < margin
        ? { left: margin }
        : { right };
    setColMenuStyle({
      position: "fixed",
      ...clampedLeft,
      ...(openUp
        ? { bottom: window.innerHeight - rect.top + 6, top: "auto" }
        : { top: rect.bottom + 6, bottom: "auto" }),
      width: Math.min(menuWidth, window.innerWidth - margin * 2),
      maxHeight,
    });
  }, []);

  useEffect(() => {
    if (!colOpen) return;
    updateColMenuPosition();
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (colBtnRef.current?.contains(target) || colMenuRef.current?.contains(target)) return;
      setColOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setColOpen(false);
        colBtnRef.current?.focus();
      }
    };
    const onScroll = (e: Event) => {
      if (colMenuRef.current && e.target instanceof Node && colMenuRef.current.contains(e.target)) return;
      updateColMenuPosition();
    };
    const onResize = () => updateColMenuPosition();
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onResize);
    };
  }, [colOpen, updateColMenuPosition]);

  const visibleColumns = useMemo(
    () => columns.map((c, i) => ({ ...c, i })).filter((c) => !hidden.includes(c.i)),
    [columns, hidden],
  );

  const filteredRows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return items;
    return items.filter((item) =>
      columns.some(
        (c, i) =>
          !c.action &&
          (filterCol < 0 || filterCol === i) &&
          String(c.value(item)).toLowerCase().includes(needle),
      ),
    );
  }, [items, columns, query, filterCol]);

  const sortedRows = useMemo(() => {
    if (sort.index < 0) return filteredRows;
    const col = columns[sort.index];
    if (!col) return filteredRows;
    return [...filteredRows].sort((a, b) => {
      const x = col.value(a);
      const y = col.value(b);
      return (
        sort.direction *
        (typeof x === "number" && typeof y === "number"
          ? x - y
          : String(x).localeCompare(String(y), "en", { numeric: true }))
      );
    });
  }, [filteredRows, columns, sort]);

  const lastPage = Math.max(0, Math.ceil(sortedRows.length / limit) - 1);
  const currentPage = Math.min(page, lastPage);
  const pageSlice = sortedRows.slice(currentPage * limit, (currentPage + 1) * limit);
  const showSelection = allowExport || Boolean(bulkActions);
  const selectedItems = useMemo(
    () => sortedRows.filter((item) => selected.includes(item.id)),
    [sortedRows, selected],
  );

  function exportCsv() {
    const exportCols = visibleColumns.filter((c) => !c.action);
    const body = [
      exportCols.map((c) => c.label),
      ...(selectedItems.length ? selectedItems : sortedRows).map((item) =>
        exportCols.map((c) => c.value(item)),
      ),
    ];
    const url = URL.createObjectURL(
      new Blob([body.map((row) => row.map(csvCell).join(",")).join("\r\n")], {
        type: "text/csv;charset=utf-8",
      }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = `${name.toLowerCase().replace(/\s+/g, "-")}.csv`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  const dataCols = useMemo(
    () => visibleColumns.filter((c) => !c.action),
    [visibleColumns],
  );
  const actionCols = useMemo(
    () => visibleColumns.filter((c) => c.action),
    [visibleColumns],
  );
  const statusCol = useMemo(
    () =>
      dataCols.find((c) => /payment status|^status$/i.test(c.label)) ??
      dataCols.find((c) => /status|state/i.test(c.label)),
    [dataCols],
  );
  const primaryCol = dataCols[0];
  const secondaryCol = useMemo(
    () => dataCols.find((c) => c !== primaryCol && c !== statusCol),
    [dataCols, primaryCol, statusCol],
  );
  const detailCols = useMemo(
    () =>
      dataCols.filter(
        (c) => c !== primaryCol && c !== secondaryCol && c !== statusCol,
      ),
    [dataCols, primaryCol, secondaryCol, statusCol],
  );

  return (
    <div
      className={cn(
        "records-grid ds-datagrid",
        mobileCards && "ds-datagrid-responsive",
        view === "grid" ? "ds-datagrid-grid-view" : "ds-datagrid-list-view",
        className,
      )}
    >
      <div className="grid-tools ds-datagrid-toolbar">
        <SearchInput
          label={`Filter ${name}`}
          placeholder={`Search ${name.toLowerCase()}…`}
          value={query}
          onChange={(next) => {
            setQuery(next);
            setPage(0);
            setSelected([]);
          }}
          className="ds-datagrid-search"
        />

        <select
          className="ds-select ds-datagrid-field"
          value={filterCol}
          aria-label={`Search field for ${name}`}
          onChange={(e) => {
            setFilterCol(Number(e.target.value));
            setPage(0);
          }}
        >
          <option value={-1}>All fields</option>
          {columns.map(
            (c, i) =>
              !c.action && (
                <option key={c.label} value={i}>
                  {c.label}
                </option>
              ),
          )}
        </select>

        {toolbarExtra && <div className="ds-datagrid-extra">{toolbarExtra}</div>}

        <div className="ds-datagrid-actions">
          <div className="ds-col-picker">
            <button
              ref={colBtnRef}
              type="button"
              className="ds-btn ds-btn-outline ds-btn-sm"
              aria-haspopup="menu"
              aria-expanded={colOpen}
              onClick={() => setColOpen((v) => !v)}
            >
              <SlidersHorizontal size={14} aria-hidden="true" />
              <span>Columns{hidden.length > 0 ? ` (${columns.filter((c) => !c.action).length - hidden.length})` : ""}</span>
            </button>
            {colOpen &&
              typeof document !== "undefined" &&
              createPortal(
                <div
                  ref={colMenuRef}
                  className="ds-col-picker-panel ds-col-picker-portal"
                  role="menu"
                  aria-label={`Visible columns for ${name}`}
                  style={colMenuStyle}
                >
                  <div className="ds-col-picker-head">
                    <span>Visible columns</span>
                    {hidden.length > 0 && (
                      <button
                        type="button"
                        className="ds-col-picker-reset"
                        onClick={() => setHidden([])}
                      >
                        Reset
                      </button>
                    )}
                  </div>
                  <div className="ds-col-picker-list">
                    {columns.map(
                      (c, i) =>
                        !c.action && (
                          <label key={c.label} className="ds-check ds-col-picker-item">
                            <input
                              type="checkbox"
                              checked={!hidden.includes(i)}
                              disabled={
                                !hidden.includes(i) &&
                                visibleColumns.filter((v) => !v.action).length === 1
                              }
                              onChange={(e) =>
                                setHidden(
                                  e.target.checked
                                    ? hidden.filter((v) => v !== i)
                                    : [...hidden, i],
                                )
                              }
                            />
                            <span>{c.label}</span>
                          </label>
                        ),
                    )}
                  </div>
                </div>,
                document.body,
              )}
          </div>

          {allowExport && (
            <Button
              variant="outline"
              size="sm"
              disabled={!sortedRows.length}
              leftIcon={<Download size={14} />}
              onClick={exportCsv}
            >
              Export {selectedItems.length || sortedRows.length}
            </Button>
          )}

          <div className="view-switch ds-view-switch" role="group" aria-label={`Layout for ${name}`}>
            <button
              type="button"
              aria-label="Grid view"
              aria-pressed={view === "grid"}
              title="Grid view"
              onClick={() => setView("grid")}
            >
              <LayoutGrid size={15} aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label="List view"
              aria-pressed={view === "list"}
              title="List view"
              onClick={() => setView("list")}
            >
              <Rows3 size={15} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {selectedItems.length > 0 && bulkActions && (
        <div className="ds-bulk-bar" role="status">
          <span className="ds-caption ds-numeric">
            {selectedItems.length} selected
          </span>
          <div className="ds-bulk-actions">
            {bulkActions(selectedItems, () => setSelected([]))}
          </div>
        </div>
      )}

      {error ? (
        <ErrorState description={error} onRetry={onRetry} />
      ) : loading ? (
        <div className="ds-datagrid-skeleton" role="status" aria-label={`Loading ${name}`}>
          {Array.from({ length: 5 }, (_, idx) => (
            <Skeleton key={idx} height={36} width="100%" />
          ))}
        </div>
      ) : view === "grid" ? (
        <div className="ds-card-grid-wrap" aria-label={name}>
          {sortedRows.length === 0 ? (
            <EmptyState title={emptyTitle} description={emptyDescription} />
          ) : (
            <div className="ds-card-grid">
              {pageSlice.map((item) => {
                const isSelected = selected.includes(item.id);
                return (
                  <div
                    key={item.id}
                    className={cn("ds-record-card", isSelected && "is-selected")}
                  >
                    <div className="ds-record-card-head">
                      <div className="ds-record-card-title">
                        {showSelection && (
                          <input
                            type="checkbox"
                            className="ds-record-check"
                            aria-label={`Select ${item.id}`}
                            checked={isSelected}
                            onChange={(e) =>
                              setSelected(
                                e.target.checked
                                  ? [...selected, item.id]
                                  : selected.filter((id) => id !== item.id),
                              )
                            }
                          />
                        )}
                        {primaryCol && (
                          <div className="ds-record-card-id">
                            <span className="ds-record-label sr-only">{primaryCol.label}</span>
                            <div className="ds-record-val">
                              {primaryCol.render ? primaryCol.render(item) : primaryCol.value(item)}
                            </div>
                          </div>
                        )}
                      </div>
                      {statusCol && (
                        <div className="ds-record-card-status">
                          {statusCol.render ? statusCol.render(item) : statusCol.value(item)}
                        </div>
                      )}
                    </div>

                    {secondaryCol && (
                      <div className="ds-record-card-subject">
                        {secondaryCol.render ? secondaryCol.render(item) : secondaryCol.value(item)}
                      </div>
                    )}

                    {detailCols.length > 0 && (
                      <dl className="ds-record-card-fields">
                        {detailCols.map((c) => (
                          <div
                            key={c.label}
                            className={cn(
                              "ds-record-field",
                              c.numeric && "is-numeric",
                            )}
                            data-priority={c.priority ?? 1}
                          >
                            <dt>{c.label}</dt>
                            <dd className={c.numeric ? "ds-numeric" : undefined}>
                              {c.render ? c.render(item) : c.value(item)}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    )}

                    {actionCols.length > 0 && (
                      <div className="ds-record-card-actions">
                        {actionCols.map((c) => (
                          <div key={c.label} className="ds-record-action-slot">
                            {c.render ? c.render(item) : c.value(item)}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="scroll ds-datagrid-scroll" tabIndex={0} aria-label={name}>
          <table className="ds-table">
            <thead>
              <tr>
                {showSelection && (
                  <th className="ds-th-check">
                    <input
                      type="checkbox"
                      aria-label="Select page"
                      checked={
                        pageSlice.length > 0 &&
                        pageSlice.every((r) => selected.includes(r.id))
                      }
                      onChange={(e) =>
                        setSelected(
                          e.target.checked
                            ? [...new Set([...selected, ...pageSlice.map((r) => r.id)])]
                            : selected.filter((id) => !pageSlice.some((r) => r.id === id)),
                        )
                      }
                    />
                  </th>
                )}
                {visibleColumns.map((c) => {
                  const sorted = sort.index === c.i;
                  const alignClass =
                    c.align === "right" || c.numeric
                      ? "ds-align-right"
                      : c.align === "center"
                        ? "ds-align-center"
                        : undefined;
                  return (
                    <th
                      key={c.label}
                      data-priority={c.priority ?? 1}
                      style={
                        widths[c.i] || c.width
                          ? { minWidth: widths[c.i] ?? c.width }
                          : undefined
                      }
                      className={cn(alignClass, c.pinned && "ds-col-pinned")}
                      aria-sort={
                        sorted
                          ? sort.direction === 1
                            ? "ascending"
                            : "descending"
                          : undefined
                      }
                    >
                      {c.action ? (
                        c.label
                      ) : (
                        <button
                          type="button"
                          className="ds-sort-btn"
                          onClick={() => {
                            setSort({
                              index: c.i,
                              direction: sorted && sort.direction === 1 ? -1 : 1,
                            });
                            setPage(0);
                          }}
                        >
                          <span>{c.label}</span>
                          {sorted ? (
                            sort.direction === 1 ? (
                              <ArrowUp size={13} aria-hidden="true" />
                            ) : (
                              <ArrowDown size={13} aria-hidden="true" />
                            )
                          ) : (
                            <ArrowUpDown size={13} aria-hidden="true" className="ds-sort-idle" />
                          )}
                        </button>
                      )}
                      <span
                        className="column-resize"
                        aria-hidden="true"
                        onPointerDown={(e) => {
                          const el = e.currentTarget;
                          el.setPointerCapture(e.pointerId);
                          const start = e.clientX;
                          const width = el.parentElement!.clientWidth;
                          el.onpointermove = (ev) =>
                            setWidths((w) => ({
                              ...w,
                              [c.i]: Math.max(80, Math.min(680, width + ev.clientX - start)),
                            }));
                          el.onlostpointercapture = () => {
                            el.onpointermove = null;
                          };
                        }}
                      />
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {pageSlice.map((item) => {
                const isSelected = selected.includes(item.id);
                return (
                  <tr key={item.id} className={isSelected ? "is-selected" : undefined}>
                    {showSelection && (
                      <td className="ds-td-check" data-label="Select">
                        <input
                          type="checkbox"
                          aria-label={`Select ${item.id}`}
                          checked={isSelected}
                          onChange={(e) =>
                            setSelected(
                              e.target.checked
                                ? [...selected, item.id]
                                : selected.filter((id) => id !== item.id),
                            )
                          }
                        />
                      </td>
                    )}
                    {visibleColumns.map((c) => {
                      const alignClass =
                        c.align === "right" || c.numeric
                          ? "ds-align-right"
                          : c.align === "center"
                            ? "ds-align-center"
                            : undefined;
                      return (
                        <td
                          key={c.label}
                          data-label={c.label}
                          data-priority={c.priority ?? 1}
                          className={cn(
                            alignClass,
                            c.numeric && "ds-numeric",
                            c.pinned && "ds-col-pinned",
                            c.action && "ds-td-actions",
                          )}
                        >
                          {c.render ? c.render(item) : c.value(item)}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!sortedRows.length && (
            <EmptyState title={emptyTitle} description={emptyDescription} />
          )}
        </div>
      )}

      <Pagination
        page={currentPage}
        totalPages={lastPage + 1}
        totalItems={sortedRows.length}
        pageSize={limit}
        onPageChange={setPage}
        onPageSizeChange={(next) => {
          setLimit(next);
          setPage(0);
        }}
        className="ds-datagrid-footer"
      />
    </div>
  );
}
