import { useCallback, useEffect, useState, type ReactNode } from "react";
import { LayoutGrid, Rows3 } from "lucide-react";
import { cn } from "../utilities/format";
import { EmptyState, Skeleton, StatusBadge } from "./Feedback";

export type DataViewMode = "grid" | "list";

function isMobileViewport(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia("(max-width: 768px)").matches
    : false;
}

function getScopedStorageKey(
  storageKey: string | undefined,
  mobile: boolean,
): string | undefined {
  if (!storageKey) return undefined;
  return mobile ? `emiguard-view-mobile:${storageKey}` : `emiguard-view:${storageKey}`;
}

function readStoredView(
  storageKey: string | undefined,
  fallback: DataViewMode,
  mobile: boolean,
): DataViewMode {
  const effectiveFallback: DataViewMode = mobile ? "grid" : fallback;
  const scopedKey = getScopedStorageKey(storageKey, mobile);
  if (!scopedKey || typeof window === "undefined") return effectiveFallback;
  try {
    const raw = window.localStorage.getItem(scopedKey);
    return raw === "grid" || raw === "list" ? raw : effectiveFallback;
  } catch {
    return effectiveFallback;
  }
}

export function usePersistedViewMode(
  storageKey: string | undefined,
  fallback: DataViewMode = "list",
) {
  const [isMobile, setIsMobile] = useState<boolean>(isMobileViewport);
  const [mode, setMode] = useState<DataViewMode>(() =>
    readStoredView(storageKey, fallback, isMobileViewport()),
  );

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(max-width: 768px)");
    const onChange = (event: MediaQueryListEvent) => setIsMobile(event.matches);
    if (typeof mq.addEventListener === "function") {
      mq.addEventListener("change", onChange);
      return () => mq.removeEventListener("change", onChange);
    }
    mq.addListener(onChange);
    return () => mq.removeListener(onChange);
  }, []);

  useEffect(() => {
    setMode(readStoredView(storageKey, fallback, isMobile));
  }, [storageKey, fallback, isMobile]);

  const updateMode = useCallback(
    (next: DataViewMode) => {
      setMode(next);
      const scopedKey = getScopedStorageKey(storageKey, isMobile);
      if (!scopedKey || typeof window === "undefined") return;
      try {
        window.localStorage.setItem(scopedKey, next);
      } catch {
        /* ignore storage errors */
      }
    },
    [storageKey, isMobile],
  );

  return [mode, updateMode] as const;
}

export interface ViewToggleProps {
  value: DataViewMode;
  onChange: (mode: DataViewMode) => void;
  label?: string;
  className?: string;
}

export function ViewToggle({
  value,
  onChange,
  label = "Switch view",
  className,
}: ViewToggleProps) {
  return (
    <div
      className={cn("view-switch ds-view-toggle", className)}
      role="group"
      aria-label={label}
    >
      <button
        type="button"
        aria-label="Card view"
        aria-pressed={value === "grid"}
        title="Card view"
        className={value === "grid" ? "is-active" : undefined}
        onClick={() => onChange("grid")}
      >
        <LayoutGrid size={15} aria-hidden="true" />
      </button>
      <button
        type="button"
        aria-label="Table view"
        aria-pressed={value === "list"}
        title="Table view"
        className={value === "list" ? "is-active" : undefined}
        onClick={() => onChange("list")}
      >
        <Rows3 size={15} aria-hidden="true" />
      </button>
    </div>
  );
}

export interface ToolbarProps {
  children: ReactNode;
  className?: string;
  label?: string;
}

export function Toolbar({ children, className, label }: ToolbarProps) {
  return (
    <div
      className={cn("ds-toolbar", className)}
      role={label ? "region" : undefined}
      aria-label={label}
    >
      {children}
    </div>
  );
}

export interface EntityCardStat {
  icon?: ReactNode;
  label: string;
  value: ReactNode;
  tone?: "default" | "success" | "warning" | "danger" | "info";
}

export interface EntityCardProps {
  title: ReactNode;
  subtitle?: ReactNode;
  avatar?: ReactNode;
  status?: string;
  statusLabel?: string;
  statusNode?: ReactNode;
  headerAction?: ReactNode;
  stats?: EntityCardStat[];
  body?: ReactNode;
  primaryAction?: ReactNode;
  secondaryAction?: ReactNode;
  selected?: boolean;
  selector?: ReactNode;
  className?: string;
}

export function EntityCard({
  title,
  subtitle,
  avatar,
  status,
  statusLabel,
  statusNode,
  headerAction,
  stats,
  body,
  primaryAction,
  secondaryAction,
  selected = false,
  selector,
  className,
}: EntityCardProps) {
  const hasTopBar = Boolean(selector || statusNode || status);
  const hasActions = Boolean(primaryAction || secondaryAction);

  return (
    <article
      className={cn("ds-entity-card", selected && "is-selected", className)}
      data-selected={selected ? "true" : undefined}
    >
      {hasTopBar && (
        <div className="ds-entity-card-top">
          <div className="ds-entity-card-top-left">{selector}</div>
          <div className="ds-entity-card-top-right">
            {statusNode ? (
              <div className="ds-entity-card-chip-slot">{statusNode}</div>
            ) : status ? (
              <StatusBadge
                status={status}
                label={statusLabel}
                className="ds-entity-card-chip"
              />
            ) : null}
          </div>
        </div>
      )}

      <div className="ds-entity-card-body">
        <div className="ds-entity-card-head">
          {avatar && <div className="ds-entity-card-avatar">{avatar}</div>}
          <div className="ds-entity-card-meta">
            <h3 className="ds-entity-card-title">{title}</h3>
            {subtitle && <p className="ds-entity-card-subtitle">{subtitle}</p>}
          </div>
          {headerAction && (
            <div className="ds-entity-card-head-action">{headerAction}</div>
          )}
        </div>

        {stats && stats.length > 0 && (
          <div
            className="ds-entity-card-stats"
            data-count={Math.min(stats.length, 4)}
          >
            {stats.map((stat) => (
              <div
                key={stat.label}
                className="ds-entity-card-stat"
                data-tone={stat.tone}
              >
                <span className="ds-entity-card-stat-label">
                  {stat.icon && (
                    <span className="ds-entity-card-stat-icon" aria-hidden="true">
                      {stat.icon}
                    </span>
                  )}
                  <span>{stat.label}</span>
                </span>
                <strong className="ds-entity-card-stat-value ds-numeric">
                  {stat.value}
                </strong>
              </div>
            ))}
          </div>
        )}

        {body && <div className="ds-entity-card-extra">{body}</div>}
      </div>

      {hasActions && (
        <div className="ds-entity-card-actions">
          {primaryAction}
          {secondaryAction}
        </div>
      )}
    </article>
  );
}

export interface DataViewProps<T> {
  items: T[];
  storageKey?: string;
  view?: DataViewMode;
  onViewChange?: (mode: DataViewMode) => void;
  defaultView?: DataViewMode;
  showViewToggle?: boolean;
  toolbar?: ReactNode;
  renderTable: (items: T[]) => ReactNode;
  renderCard: (item: T) => ReactNode;
  keyExtractor: (item: T) => string;
  loading?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyState?: ReactNode;
  footer?: ReactNode;
  className?: string;
}

export function DataView<T>({
  items,
  storageKey,
  view: controlledView,
  onViewChange,
  defaultView = "grid",
  showViewToggle = true,
  toolbar,
  renderTable,
  renderCard,
  keyExtractor,
  loading = false,
  emptyTitle = "No matching records",
  emptyDescription,
  emptyState,
  footer,
  className,
}: DataViewProps<T>) {
  const [storedView, setStoredView] = usePersistedViewMode(storageKey, defaultView);
  const activeView = controlledView ?? storedView;
  const handleViewChange = onViewChange ?? setStoredView;
  const shouldRenderToolbar = Boolean(toolbar || showViewToggle);

  return (
    <div className={cn("ds-dataview", className)} data-view={activeView}>
      {shouldRenderToolbar && (
        <Toolbar className="ds-dataview-toolbar">
          <div className="ds-dataview-toolbar-main">{toolbar}</div>
          {showViewToggle && (
            <ViewToggle value={activeView} onChange={handleViewChange} />
          )}
        </Toolbar>
      )}

      {loading ? (
        activeView === "list" ? (
          <div
            className="ds-datagrid-skeleton"
            role="status"
            aria-label="Loading records"
          >
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} height={42} width="100%" />
            ))}
          </div>
        ) : (
          <div
            className="ds-entity-grid"
            role="status"
            aria-label="Loading records"
          >
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} height={192} width="100%" />
            ))}
          </div>
        )
      ) : items.length === 0 ? (
        emptyState ?? <EmptyState title={emptyTitle} description={emptyDescription} />
      ) : activeView === "grid" ? (
        <div className="ds-entity-grid">
          {items.map((item) => (
            <div key={keyExtractor(item)} className="ds-entity-grid-item">
              {renderCard(item)}
            </div>
          ))}
        </div>
      ) : (
        renderTable(items)
      )}

      {footer}
    </div>
  );
}