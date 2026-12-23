import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "../utilities/format";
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
          <span className={cn("ds-stat-icon", `ds-tone-${tone}`)} aria-hidden="true">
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
        className={cn("ds-stat-card ds-stat-interactive", featured && "ds-stat-featured", className)}
      >
        {inner}
      </button>
    );
  }
  return <div className={cn("ds-stat-card", featured && "ds-stat-featured", className)}>{inner}</div>;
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

export function Breadcrumb({ items, className }: { items: BreadcrumbItem[]; className?: string }) {
  return (
    <nav aria-label="Breadcrumb" className={cn("ds-breadcrumb", className)}>
      <ol>
        {items.map((item, idx) => {
          const isLast = idx === items.length - 1;
          return (
            <li key={`${item.label}-${idx}`}>
              {item.onClick && !isLast ? (
                <button type="button" className="ds-breadcrumb-link" onClick={item.onClick}>
                  {item.label}
                </button>
              ) : (
                <span aria-current={isLast ? "page" : undefined}>{item.label}</span>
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
  className,
}: {
  items: TabOption<K>[];
  active: K;
  onChange: (key: K) => void;
  label: string;
  variant?: "segmented" | "underline" | "pills";
  className?: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={label}
      className={cn("ds-tabs", `ds-tabs-${variant}`, className)}
    >
      {items.map((item) => {
        const selected = active === item.key;
        return (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={selected}
            className={cn("ds-tab", selected && "is-active")}
            onClick={() => onChange(item.key)}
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
  return (
    <div className={cn("ds-pagination", className)}>
      <span className="ds-caption ds-numeric">
        {totalItems.toLocaleString("en-IN")} records · Page {current + 1} of {safeTotal}
      </span>
      <div className="ds-pagination-controls">
        {onPageSizeChange && pageSize !== undefined && (
          <select
            aria-label="Rows per page"
            className="ds-select ds-select-sm"
            value={pageSize}
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
          >
            {pageSizeOptions.map((n) => (
              <option key={n} value={n}>
                {n} / page
              </option>
            ))}
          </select>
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
