import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useId,
  type ReactNode,
} from "react";
import { BottomSheet } from "./Overlay";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Download,
  Columns3,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { cn, csvCell } from "../utilities/format";
import { Button } from "./Button";
import { EmptyState, ErrorState, Skeleton } from "./Feedback";
import { Pagination } from "./Layout";
import { SearchInput, Select } from "./FormControls";
import { ViewToggle, type DataViewMode } from "./DataView";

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
  filterChoices?: ReactNode;
  /** Provide only when a parent filter is active. */
  onClearFilters?: () => void;
  totalBeforeFilters?: number;
  mobileCards?: boolean;
  defaultView?: DataViewMode;
  defaultPageSize?: number;
  onRowClick?: (item: T) => void;
  /** Optional compact card template; the table and its column preferences remain unchanged. */
  renderCard?: (item: T) => ReactNode;
  className?: string;
}

function getIsMobile(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia("(max-width: 768px)").matches
    : false;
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
  filterChoices,
  onClearFilters,
  totalBeforeFilters = items.length,
  mobileCards = true,
  defaultView,
  defaultPageSize = 25,
  onRowClick,
  renderCard,
  className,
}: DataGridProps<T>) {
  const baseStorageKey = `grid-${name.toLowerCase().replace(/\s+/g, "-")}`;
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(getIsMobile);

  const [filtersOpen, setFiltersOpen] = useState(false);
  const viewStorageKey = isMobileViewport
    ? `emiguard-view-mobile:${baseStorageKey}`
    : `emiguard-view:${baseStorageKey}`;

  const readView = useCallback(
    (mobile: boolean): DataViewMode => {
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

  const [view, setViewState] = useState<DataViewMode>(() =>
    readView(isMobileViewport),
  );

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(max-width: 768px)");
    const onChange = (event: MediaQueryListEvent) =>
      setIsMobileViewport(event.matches);
    if (typeof mq.addEventListener === "function") {
      mq.addEventListener("change", onChange);
      return () => mq.removeEventListener("change", onChange);
    }
    mq.addListener(onChange);
    return () => mq.removeListener(onChange);
  }, []);

  useEffect(() => {
    if (!isMobileViewport) setFiltersOpen(false);
    setViewState(readView(isMobileViewport));
  }, [isMobileViewport, readView]);

  const setView = useCallback(
    (next: DataViewMode) => {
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
  const [sort, setSort] = useState<{ index: number; direction: 1 | -1 }>({
    index: -1,
    direction: 1,
  });
  const [page, setPage] = useState(0);
  const [limit, setLimit] = useState(defaultPageSize);
  const [widths, setWidths] = useState<Record<number, number>>({});
  const [hidden, setHidden] = useState<number[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [compactSelecting, setCompactSelecting] = useState(false);
  const columnPickerId = useId();
  const selectAllRef = useRef<HTMLInputElement>(null);

  const toggleableColsCount = useMemo(
    () => columns.filter((c) => !c.action).length,
    [columns],
  );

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
  const pageSlice = useMemo(
    () => sortedRows.slice(currentPage * limit, (currentPage + 1) * limit),
    [sortedRows, currentPage, limit],
  );

  const showSelection = allowExport || Boolean(bulkActions);

  // Filter out stale IDs if items were removed or filtered out
  const selectedSet = useMemo(() => new Set(selected), [selected]);
  const selectedItems = useMemo(
    () => sortedRows.filter((item) => selectedSet.has(item.id)),
    [sortedRows, selectedSet],
  );

  const pageSelectedCount = useMemo(
    () => pageSlice.filter((r) => selectedSet.has(r.id)).length,
    [pageSlice, selectedSet],
  );
  const allPageSelected =
    pageSlice.length > 0 && pageSelectedCount === pageSlice.length;
  const somePageSelected = pageSelectedCount > 0 && !allPageSelected;

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = somePageSelected;
    }
  }, [somePageSelected]);

  const toggleRowSelection = useCallback((id: string, checked: boolean) => {
    setSelected((prev) =>
      checked
        ? prev.includes(id)
          ? prev
          : [...prev, id]
        : prev.filter((itemId) => itemId !== id),
    );
  }, []);

  function clearFilters() {
    onClearFilters?.();
    setQuery("");
    setFilterCol(-1);
    setPage(0);
    setSelected([]);
  }

  function exportCsv() {
    const exportCols = visibleColumns.filter((c) => !c.action);
    const rowsToExport = selectedItems.length ? selectedItems : sortedRows;
    const body = [
      exportCols.map((c) => c.label),
      ...rowsToExport.map((item) => exportCols.map((c) => c.value(item))),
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

  const hasActiveFilter = query.trim().length > 0 || filterCol >= 0 || Boolean(onClearFilters);
  const fieldPicker = (
    <Select
      className="ds-datagrid-field"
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
    </Select>
  );

  return (
    <div
      className={cn(
        "records-grid ds-datagrid",
        mobileCards && "ds-datagrid-responsive",
        view === "grid" ? "ds-datagrid-grid-view" : "ds-datagrid-list-view",
        className,
      )}
      data-view={view}
    >
      {!isMobileViewport && filterChoices}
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

        {isMobileViewport ? (
          <>
            <Button
              variant="outline"
              aria-haspopup="dialog"
              aria-expanded={filtersOpen}
              leftIcon={<SlidersHorizontal size={16} />}
              onClick={() => setFiltersOpen(true)}
            >
              Filters
            </Button>
            <BottomSheet
              title={`${name} filters`}
              open={filtersOpen}
              onClose={() => setFiltersOpen(false)}
              footer={
                <>
                  {hasActiveFilter && <Button variant="ghost" onClick={clearFilters}>Clear filters</Button>}
                  <Button variant="primary" onClick={() => setFiltersOpen(false)}>
                    Show {sortedRows.length} {sortedRows.length === 1 ? "result" : "results"}
                  </Button>
                </>
              }
            >
              <div className="ds-datagrid-filters">
                <label>Search field{fieldPicker}</label>
                {toolbarExtra}
                {filterChoices}
              </div>
            </BottomSheet>
          </>
        ) : (
          <>
            {fieldPicker}
            {toolbarExtra}
          </>
        )}

        <div className="ds-datagrid-actions">
          <div className="ds-col-picker">
            <Button
              variant="outline"
              size="sm"
              popoverTarget={columnPickerId}
              leftIcon={<Columns3 size={14} />}
            >
              Columns
              {hidden.length > 0
                ? ` (${toggleableColsCount - hidden.length}/${toggleableColsCount})`
                : ""}
            </Button>

            <div
              id={columnPickerId}
              popover="auto"
              className="ds-col-picker-panel"
              role="group"
              aria-label={`Visible columns for ${name}`}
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
            </div>
          </div>

          {allowExport && (
            <Button
              variant="outline"
              size="sm"
              disabled={!sortedRows.length}
              leftIcon={<Download size={14} />}
              onClick={exportCsv}
            >
              Export ({selectedItems.length || sortedRows.length})
            </Button>
          )}

          {renderCard && view === "grid" && showSelection && (
            <Button variant="ghost" size="sm" aria-pressed={compactSelecting || selected.length > 0}
              onClick={() => {
                if (compactSelecting || selected.length > 0) { setCompactSelecting(false); setSelected([]); }
                else setCompactSelecting(true);
              }}>{compactSelecting || selected.length > 0 ? "Done" : "Select"}</Button>
          )}
          <ViewToggle
            value={view}
            onChange={setView}
            label={`Layout for ${name}`}
            className="ds-view-switch"
          />
        </div>
      </div>

      {/* ---- Contextual Filter Status & Bulk Bar ---- */}
      {hasActiveFilter && sortedRows.length > 0 && (
        <div className="ds-datagrid-filter-bar" role="status">
          <span className="ds-caption ds-numeric">
            Showing <strong>{sortedRows.length}</strong> of {totalBeforeFilters} records
          </span>
          <button
            type="button"
            className="ds-datagrid-clear-btn"
            onClick={clearFilters}
          >
            <X size={13} aria-hidden="true" />
            <span>Clear filters</span>
          </button>
        </div>
      )}

      {selectedItems.length > 0 && bulkActions && (
        <div className="ds-bulk-bar" role="status">
          <div className="ds-bulk-meta">
            <span className="ds-bulk-count ds-numeric">
              {selectedItems.length} selected
            </span>
            <button
              type="button"
              className="ds-col-picker-reset"
              onClick={() => setSelected([])}
            >
              Clear
            </button>
          </div>
          <div className="ds-bulk-actions">
            {bulkActions(selectedItems, () => setSelected([]))}
          </div>
        </div>
      )}

      {/* ---- Main Content: Error | Loading | Grid Cards | Data Table ---- */}
      {error ? (
        <ErrorState description={error} onRetry={onRetry} />
      ) : loading ? (
        <div
          className="ds-datagrid-skeleton"
          role="status"
          aria-label={`Loading ${name}`}
        >
          {Array.from({ length: 6 }, (_, idx) => (
            <Skeleton key={idx} height={view === "grid" ? 168 : 40} width="100%" />
          ))}
        </div>
      ) : !sortedRows.length ? (
        <EmptyState
          title={emptyTitle}
          description={hasActiveFilter
            ? "Try another search or clear your filters."
            : emptyDescription ?? `There are no ${name.toLowerCase()} to show yet.`}
          action={hasActiveFilter && (
            <Button variant="outline" size="sm" onClick={clearFilters}>Clear filters</Button>
          )}
        />
      ) : view === "grid" ? (
        <div className="ds-card-grid" aria-label={name}>
          {pageSlice.map((item) => {
            const isSelected = selectedSet.has(item.id);
            if (renderCard) return (
              <article key={item.id} className={cn("ds-record-card compact-record-card", isSelected && "is-selected")}>
                {showSelection && (compactSelecting || selected.length > 0) && (
                  <input type="checkbox" className="ds-record-check" aria-label={`Select ${item.id}`}
                    checked={isSelected} onChange={(e) => toggleRowSelection(item.id, e.target.checked)} />
                )}
                {renderCard(item)}
              </article>
            );
            return (
              <article
                key={item.id}
                className={cn(
                  "ds-record-card",
                  isSelected && "is-selected",
                  onRowClick && "is-interactive",
                )}
                data-selected={isSelected ? "true" : undefined}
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
                          toggleRowSelection(item.id, e.target.checked)
                        }
                      />
                    )}
                    {primaryCol && (
                      <div className="ds-record-card-id">
                        <span className="ds-record-label sr-only">
                          {primaryCol.label}
                        </span>
                        <div className="ds-record-val ds-record-card-val">
                          {primaryCol.render
                            ? primaryCol.render(item)
                            : primaryCol.value(item)}
                        </div>
                      </div>
                    )}
                  </div>
                  {statusCol && (
                    <div className="ds-record-card-status">
                      {statusCol.render
                        ? statusCol.render(item)
                        : statusCol.value(item)}
                    </div>
                  )}
                </div>

                {secondaryCol && (
                  <div className="ds-record-card-subject">
                    {secondaryCol.render
                      ? secondaryCol.render(item)
                      : secondaryCol.value(item)}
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
              </article>
            );
          })}
        </div>
      ) : (
        <div
          className="scroll ds-datagrid-scroll"
          tabIndex={0}
          aria-label={name}
        >
          <table className="ds-table">
            <thead>
              <tr>
                {showSelection && (
                  <th className="ds-th-check">
                    <input
                      ref={selectAllRef}
                      type="checkbox"
                      aria-label="Select page"
                      checked={allPageSelected}
                      onChange={(e) =>
                        setSelected(
                          e.target.checked
                            ? [...new Set([...selected, ...pageSlice.map((r) => r.id)])]
                            : selected.filter(
                              (id) => !pageSlice.some((r) => r.id === id),
                            ),
                        )
                      }
                    />
                  </th>
                )}
                {visibleColumns.map((c) => {
                  const isSorted = sort.index === c.i;
                  const alignClass =
                    c.align === "right" || c.numeric
                      ? "ds-align-right"
                      : c.align === "center"
                        ? "ds-align-center"
                        : undefined;
                  const colWidth = widths[c.i] ?? c.width;

                  return (
                    <th
                      key={c.label}
                      data-priority={c.priority ?? 1}
                      style={
                        colWidth
                          ? { width: colWidth, minWidth: colWidth }
                          : undefined
                      }
                      className={cn(
                        alignClass,
                        c.pinned && "ds-col-pinned",
                        c.action && "ds-th-actions",
                        isSorted && "is-sorted",
                      )}
                      aria-sort={
                        isSorted
                          ? sort.direction === 1
                            ? "ascending"
                            : "descending"
                          : undefined
                      }
                    >
                      {c.action ? (
                        <span className="ds-th-label">{c.label}</span>
                      ) : (
                        <button
                          type="button"
                          className={cn("ds-sort-btn", isSorted && "is-active")}
                          onClick={() => {
                            setSort({
                              index: c.i,
                              direction:
                                isSorted && sort.direction === 1 ? -1 : 1,
                            });
                            setPage(0);
                          }}
                        >
                          <span>{c.label}</span>
                          {isSorted ? (
                            sort.direction === 1 ? (
                              <ArrowUp size={13} aria-hidden="true" />
                            ) : (
                              <ArrowDown size={13} aria-hidden="true" />
                            )
                          ) : (
                            <ArrowUpDown
                              size={13}
                              aria-hidden="true"
                              className="ds-sort-idle"
                            />
                          )}
                        </button>
                      )}
                      {!c.action && (
                        <span
                          className="column-resize"
                          aria-hidden="true"
                          onPointerDown={(e) => {
                            const el = e.currentTarget;
                            el.setPointerCapture(e.pointerId);
                            const start = e.clientX;
                            const startWidth = el.parentElement!.clientWidth;
                            el.dataset.resizing = "true";
                            el.onpointermove = (ev) =>
                              setWidths((w) => ({
                                ...w,
                                [c.i]: Math.max(
                                  88,
                                  Math.min(640, startWidth + ev.clientX - start),
                                ),
                              }));
                            el.onlostpointercapture = () => {
                              delete el.dataset.resizing;
                              el.onpointermove = null;
                            };
                          }}
                        />
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {pageSlice.map((item) => {
                const isSelected = selectedSet.has(item.id);
                return (
                  <tr
                    key={item.id}
                    className={cn(
                      isSelected && "is-selected",
                      onRowClick && "is-clickable",
                    )}
                    onClick={
                      onRowClick
                        ? (e) => {
                          if (
                            (e.target as HTMLElement).closest(
                              "button, a, input, select, label",
                            )
                          ) {
                            return;
                          }
                          onRowClick(item);
                        }
                        : undefined
                    }
                  >
                    {showSelection && (
                      <td className="ds-td-check" data-label="Select">
                        <input
                          type="checkbox"
                          aria-label={`Select ${item.id}`}
                          checked={isSelected}
                          onChange={(e) =>
                            toggleRowSelection(item.id, e.target.checked)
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
        </div>
      )}

      {/* ---- Pagination Footer ---- */}
      {sortedRows.length > 0 && (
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
      )}
    </div>
  );
}