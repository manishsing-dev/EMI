import { DataGrid, type DataGridColumn } from "../../design-system";
import type { ReactNode } from "react";

type Column<T> = DataGridColumn<T>;

/**
 * Standardized EMIGuard grid wrapper backed by the centralized design-system DataGrid.
 * Preserves the existing Grid API across Sales, Returns, Payments, and Branch workspaces.
 */
export function Grid<T extends { id: string }>({
  name,
  items,
  columns,
  allowExport = false,
  toolbarExtra,
  defaultView,
  className,
}: {
  name: string;
  items: T[];
  columns: Column<T>[];
  allowExport?: boolean;
  toolbarExtra?: ReactNode;
  defaultView?: "grid" | "list";
  className?: string;
}) {
  return (
    <DataGrid<T>
      name={name}
      items={items}
      columns={columns}
      allowExport={allowExport}
      toolbarExtra={toolbarExtra}
      defaultView={defaultView}
      className={className}
      mobileCards
    />
  );
}
