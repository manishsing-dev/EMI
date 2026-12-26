import {
  SlidersHorizontal,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { Select, ViewToggle, usePersistedViewMode } from "../../design-system";
import type { Row } from "../types/model";
import { useState } from "react";
export function useDirectory(
  records: Row[],
  customers: boolean,
  context: string,
) {
  const [view, viewAs] = usePersistedViewMode(
    customers ? "directory-customers" : "directory-inventory",
    customers ? "grid" : "list",
  );
  const [choice, filter] = useState("All");
  const [order, sort] = useState("default");
  const [position, jump] = useState({ context, index: 0 });
  const options = customers
    ? ["All", "Active", "Overdue", "Completed", "No agreement", "Disputed"]
    : ["All", "Available", "Sold"];
  const filtered = records.filter(
    (r) => choice === "All" || r.tags.includes(choice),
  );
  const label = customers ? "name" : "model";
  if (order !== "default")
    filtered.sort((a, b) =>
      order === "balance"
        ? b.outstanding - a.outstanding
        : a[label].localeCompare(b[label], "en", { numeric: true }) *
          (order === "az" ? 1 : -1),
    );
  const pages = Math.max(1, Math.ceil(filtered.length / 12));
  const index =
    position.context === context ? Math.min(pages - 1, position.index) : 0;
  const move = (index: number) => jump({ index, context });
  const unitLabel = customers
    ? filtered.length === 1 ? "Device User" : "Device Users"
    : filtered.length === 1 ? "device" : "devices";
  return {
    items: filtered.slice(index * 12, index * 12 + 12),
    summaryItems: records,
    itemCount: filtered.length,
    itemCountLabel: `${filtered.length} ${unitLabel}`,
    viewControl: <ViewToggle value={view} onChange={viewAs} label={customers ? "Customers view mode" : "Inventory view mode"} />,
    view,
    viewAs,
    order,
    setOrder: (value: string) => {
      sort(value);
      move(0);
    },
    controls: (
      <div className="directory-tools">
        {!customers && <div className="directory-title">
          <SlidersHorizontal size={15} aria-hidden="true" />
          <span>{filtered.length} {unitLabel}</span>
        </div>}
        <Select
          aria-label="Filter by status"
          value={choice}
          onChange={(e) => {
            filter(e.target.value);
            move(0);
          }}
        >
          {options.map((o) => (
            <option key={o} value={o}>
              {o === "All" ? "All statuses" : o}
            </option>
          ))}
        </Select>
        <Select
          aria-label="Sort records"
          value={order}
          onChange={(e) => {
            sort(e.target.value);
            move(0);
          }}
        >
          <option value="default">
            {customers ? "Default order" : "Available first"}
          </option>
          <option value="az">A to Z</option>
          <option value="za">Z to A</option>
          {customers && <option value="balance">Highest balance</option>}
        </Select>
        {!customers && <ViewToggle
          value={view} onChange={viewAs} label="Inventory view mode"
        />}
      </div>
    ),
    footer: pages > 1 && (
      <div className="directory-pages">
        <button
          className="outline"
          aria-label="Previous page"
          disabled={!index}
          onClick={() => move(index - 1)}
        >
          <ChevronLeft size={15} />
        </button>
        <span className="ds-numeric">{index + 1} / {pages}</span>
        <button
          className="outline"
          aria-label="Next page"
          disabled={index + 1 === pages}
          onClick={() => move(index + 1)}
        >
          <ChevronRight size={15} />
        </button>
      </div>
    ),
  };
}
