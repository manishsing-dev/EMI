import {
  LayoutGrid,
  Rows3,
  SlidersHorizontal,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import type { Row } from "../types/model";
import { useState } from "react";
export function useDirectory(
  records: Row[],
  customers: boolean,
  context: string,
) {
  const [view, viewAs] = useState<"grid" | "list">(customers ? "list" : "grid");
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
  return {
    items: filtered.slice(index * 12, index * 12 + 12),
    view,
    controls: (
      <div className="directory-tools">
        <div className="directory-title">
          <SlidersHorizontal />
          <strong>
            {filtered.length} {customers ? "customers" : "devices"}
          </strong>
        </div>
        <select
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
        </select>
        <select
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
        </select>
        <div className="view-switch">
          {(["grid", "list"] as const).map((mode) => (
            <button
              key={mode}
              aria-label={mode === "grid" ? "Grid view" : "List view"}
              aria-pressed={view === mode}
              onClick={() => viewAs(mode)}
            >
              {mode === "grid" ? <LayoutGrid /> : <Rows3 />}
            </button>
          ))}
        </div>
      </div>
    ),
    footer: pages > 1 && (
      <div className="directory-pages">
        <button
          aria-label="Previous page"
          disabled={!index}
          onClick={() => move(index - 1)}
        >
          <ChevronLeft />
        </button>
        {index + 1} / {pages}
        <button
          aria-label="Next page"
          disabled={index + 1 === pages}
          onClick={() => move(index + 1)}
        >
          <ChevronRight />
        </button>
      </div>
    ),
  };
}
