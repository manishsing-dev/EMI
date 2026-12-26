import { useId, type KeyboardEvent, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "../utilities/format";
import { Select } from "./FormControls";
import { Button } from "./Button";

export function Card({
  children,
  padding = "default",
  className,
}: {
  children: ReactNode;
  padding?: "none" | "sm" | "default";
  className?: string;
}) {
  return (
    <section
      className={cn(
        "ds-card",
        padding === "none" && "ds-card-pad-none",
        padding === "sm" && "ds-card-pad-sm",
        className,
      )}
    >
      {children}
    </section>
  );
}

export function PageShell({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return <div className={cn("ds-page-shell", className)}>{children}</div>;
}

export function FormSection({
  title,
  description,
  actions,
  children,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const titleId = useId();
  const descriptionId = description ? `${titleId}-description` : undefined;

  return (
    <section
      className={cn("ds-form-section", className)}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
    >
      <header className="ds-form-section-header">
        <div className="ds-form-section-intro">
          <h2 id={titleId} className="ds-form-section-title">
            {title}
          </h2>
          {description && (
            <p id={descriptionId} className="ds-description">
              {description}
            </p>
          )}
        </div>
        {actions && <div className="ds-form-section-actions">{actions}</div>}
      </header>
      <div className="ds-form-section-content">{children}</div>
    </section>
  );
}

export function Sidebar({
  children,
  label = "Primary navigation",
  className,
}: {
  children: ReactNode;
  label?: string;
  className?: string;
}) {
  return (
    <nav aria-label={label} className={cn("ds-sidebar", className)}>
      {children}
    </nav>
  );
}

export function MobileNav({
  children,
  label = "Mobile navigation",
  className,
}: {
  children: ReactNode;
  label?: string;
  className?: string;
}) {
  return (
    <nav aria-label={label} className={cn("ds-mobile-nav", className)}>
      {children}
    </nav>
  );
}

export function StatCard({
  label,
  value,
  subtext,
  icon,
  tone = "neutral",
  featured = false,
  onClick,
  className,
}: {
  label: string;
  value: ReactNode;
  subtext?: ReactNode;
  icon?: ReactNode;
  tone?: "neutral" | "success" | "warning" | "danger" | "info";
  featured?: boolean;
  onClick?: () => void;
  className?: string;
}) {
  const inner = (
    <>
      <div className="ds-stat-head">
        <span className="ds-stat-label">{label}</span>
        {icon && (
          <span
            className={cn("ds-stat-icon", `ds-tone-${tone}`)}
            aria-hidden="true"
          >
            {icon}
          </span>
        )}
      </div>
      <div className="ds-stat-value ds-numeric">{value}</div>
      {subtext && <div className="ds-stat-sub">{subtext}</div>}
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        data-tone={tone}
        className={cn(
          "ds-stat-card ds-stat-interactive",
          featured && "ds-stat-featured",
          className,
        )}
      >
        {inner}
      </button>
    );
  }
  return (
    <div
      data-tone={tone}
      className={cn("ds-stat-card", featured && "ds-stat-featured", className)}
    >
      {inner}
    </div>
  );
}

export function PageHeader({
  title,
  meta,
  breadcrumbs,
  actions,
  className,
}: {
  title: ReactNode;
  meta?: ReactNode;
  breadcrumbs?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("ds-page-header", className)}>
      <div className="ds-page-header-main">
        {breadcrumbs}
        <h1 className="ds-page-title">{title}</h1>
        {meta && <div className="ds-page-meta">{meta}</div>}
      </div>
      {actions && <div className="ds-page-actions">{actions}</div>}
    </div>
  );
}

export function SectionHeader({
  title,
  description,
  actions,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("ds-section-header", className)}>
      <div className="ds-section-header-main">
        <h2 className="ds-section-title">{title}</h2>
        {description && <p className="ds-description">{description}</p>}
      </div>
      {actions && <div className="ds-section-actions">{actions}</div>}
    </div>
  );
}

export interface BreadcrumbItem {
  label: string;
  onClick?: () => void;
}

export function Breadcrumb({
  items,
  className,
}: {
  items: BreadcrumbItem[];
  className?: string;
}) {
  return (
    <nav aria-label="Breadcrumb" className={cn("ds-breadcrumb", className)}>
      <ol>
        {items.map((item, idx) => {
          const isLast = idx === items.length - 1;
          return (
            <li key={`${item.label}-${idx}`}>
              {item.onClick && !isLast ? (
                <button
                  type="button"
                  className="ds-breadcrumb-link"
                  onClick={item.onClick}
                >
                  {item.label}
                </button>
              ) : (
                <span aria-current={isLast ? "page" : undefined}>
                  {item.label}
                </span>
              )}
              {!isLast && <ChevronRight size={12} aria-hidden="true" />}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

export interface TabOption<K extends string = string> {
  key: K;
  label: string;
  count?: number;
  icon?: ReactNode;
}

export function Tabs<K extends string = string>({
  items,
  active,
  onChange,
  label,
  variant = "segmented",
  id,
  className,
}: {
  items: TabOption<K>[];
  active: K;
  onChange: (key: K) => void;
  label: string;
  variant?: "segmented" | "underline" | "pills";
  id?: string;
  className?: string;
}) {
  function handleTabKeyDown(
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) {
    if (!items.length) return;
    let nextIndex: number | undefined;
    if (event.key === "ArrowRight") nextIndex = (index + 1) % items.length;
    if (event.key === "ArrowLeft")
      nextIndex = (index - 1 + items.length) % items.length;
    if (event.key === "Home") nextIndex = 0;
    if (event.key === "End") nextIndex = items.length - 1;
    if (nextIndex === undefined) return;
    event.preventDefault();
    const tabs =
      event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>(
        '[role="tab"]',
      );
    const nextTab = tabs?.[nextIndex];
    if (nextTab) {
      onChange(items[nextIndex].key);
      nextTab.focus();
      nextTab.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  }

  return (
    <div
      role="tablist"
      id={id}
      aria-label={label}
      className={cn("ds-tabs", `ds-tabs-${variant}`, className)}
    >
      {items.map((item, index) => {
        const selected = active === item.key;
        const suffix = encodeURIComponent(item.key);
        return (
          <button
            key={item.key}
            id={id ? `${id}-tab-${suffix}` : undefined}
            type="button"
            role="tab"
            aria-label={typeof item.label === "string" ? item.label : undefined}
            aria-description={item.count !== undefined ? `Count: ${item.count}` : undefined}
            aria-selected={selected}
            aria-controls={id ? `${id}-panel-${suffix}` : undefined}
            tabIndex={selected ? 0 : -1}
            className={cn("ds-tab", selected && "is-active")}
            onClick={() => onChange(item.key)}
            onKeyDown={(event) => handleTabKeyDown(event, index)}
          >
            {item.icon}
            <span>{item.label}</span>
            {item.count !== undefined && (
              <span className="ds-tab-count ds-numeric">{item.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function TabPanel({
  tabsId,
  tabKey,
  active,
  children,
  className,
}: {
  tabsId: string;
  tabKey: string;
  active: boolean;
  children: ReactNode;
  className?: string;
}) {
  const suffix = encodeURIComponent(tabKey);
  return (
    <div
      id={`${tabsId}-panel-${suffix}`}
      role="tabpanel"
      aria-labelledby={`${tabsId}-tab-${suffix}`}
      hidden={!active}
      tabIndex={0}
      className={cn("ds-tab-panel", className)}
    >
      {children}
    </div>
  );
}

export function FilterBar({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return <div className={cn("ds-filter-bar", className)}>{children}</div>;
}

export function Pagination({
  page,
  totalPages,
  totalItems,
  pageSize,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = [10, 25, 50, 100],
  className,
}: {
  page: number;
  totalPages: number;
  totalItems: number;
  pageSize?: number;
  onPageChange: (next: number) => void;
  onPageSizeChange?: (size: number) => void;
  pageSizeOptions?: number[];
  className?: string;
}) {
  const safeTotal = Math.max(1, totalPages);
  const current = Math.min(Math.max(0, page), safeTotal - 1);
  const rangeStart =
    totalItems > 0 && pageSize ? current * pageSize + 1 : 0;
  const rangeEnd =
    totalItems > 0 && pageSize
      ? Math.min((current + 1) * pageSize, totalItems)
      : totalItems;

  return (
    <div className={cn("ds-pagination", className)}>
      <span className="ds-caption ds-numeric">
        {totalItems > 0 && pageSize
          ? `Showing ${rangeStart.toLocaleString("en-IN")}–${rangeEnd.toLocaleString("en-IN")} of ${totalItems.toLocaleString("en-IN")}`
          : `${totalItems.toLocaleString("en-IN")} records`}
        {" · "}Page {current + 1} of {safeTotal}
      </span>
      <div className="ds-pagination-controls">
        {onPageSizeChange && pageSize !== undefined && (
          <Select
            aria-label="Rows per page"
            className="ds-select-sm"
            value={pageSize}
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
          >
            {pageSizeOptions.map((n) => (
              <option key={n} value={n}>
                {n} / page
              </option>
            ))}
          </Select>
        )}
        <Button
          variant="outline"
          size="sm"
          disabled={current <= 0}
          leftIcon={<ChevronLeft size={14} />}
          onClick={() => onPageChange(current - 1)}
        >
          Previous
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={current >= safeTotal - 1}
          rightIcon={<ChevronRight size={14} />}
          onClick={() => onPageChange(current + 1)}
        >
          Next
        </Button>
      </div>
    </div>
  );
}