import { DataGrid, type DataGridProps } from "../../design-system";

type GridProps<T extends { id: string }> = Pick<DataGridProps<T>,
  | "name" | "items" | "columns" | "allowExport" | "defaultView" | "className"
  | "renderCard" | "toolbarExtra" | "filterChoices" | "onClearFilters" | "totalBeforeFilters" | "emptyDescription"
>;

/** Shared configuration for Sales, Returns, Payments and Branch workspaces. */
export function Grid<T extends { id: string }>(props: GridProps<T>) {
  return <DataGrid<T> {...props} mobileCards />;
}
