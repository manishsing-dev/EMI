import { useState, type ReactNode } from "react";

type Column<T> = {
  label: string;
  value: (item: T) => string | number;
  render?: (item: T) => ReactNode;
  action?: boolean;
};
function csvCell(value: string | number) {
  const text = String(value);
  return (
    '"' +
    (typeof value === "string" && /^\s*[=+@-]/.test(text) ? "'" : "") +
    text.replaceAll('"', '""') +
    '"'
  );
}
export function Grid<T extends { id: string }>({
  name,
  items,
  columns,
  allowExport = false,
}: {
  name: string;
  items: T[];
  columns: Column<T>[];
  allowExport?: boolean;
}) {
  const [query, search] = useState("");
  const [filter, select] = useState(-1);
  const [sort, order] = useState({ index: -1, direction: 1 });
  const [page, move] = useState(0);
  const [limit, resize] = useState(25);
  const [widths, setWidths] = useState<Record<number, number>>({});
  const [hidden, hide] = useState<number[]>([]);
  const [selected, mark] = useState<string[]>([]);
  const visible = columns
    .map((c, i) => ({ ...c, i }))
    .filter((c) => !hidden.includes(c.i));
  const needle = query.trim().toLowerCase();
  const rows = needle
    ? items.filter((item) =>
        columns.some(
          (c, i) =>
            !c.action &&
            (filter < 0 || filter === i) &&
            String(c.value(item)).toLowerCase().includes(needle),
        ),
      )
    : items;
  const sorted =
    sort.index < 0
      ? rows
      : [...rows].sort((a, b) => {
          const col = columns[sort.index];
          if (!col) return 0;
          const x = col.value(a),
            y = col.value(b);
          return (
            sort.direction *
            (typeof x === "number" && typeof y === "number"
              ? x - y
              : String(x).localeCompare(String(y), "en", { numeric: true }))
          );
        });
  const last = Math.max(0, Math.ceil(sorted.length / limit) - 1);
  const current = Math.min(page, last);
  const slice = sorted.slice(current * limit, (current + 1) * limit);
  const marked = sorted.filter((item) => selected.includes(item.id));
  function download() {
    const fields = visible.filter((c) => !c.action);
    const body = [
      fields.map((c) => c.label),
      ...(marked.length ? marked : sorted).map((item) =>
        fields.map((c) => c.value(item)),
      ),
    ];
    const url = URL.createObjectURL(
      new Blob([body.map((row) => row.map(csvCell).join(",")).join("\r\n")], {
        type: "text/csv;charset=utf-8",
      }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = name + ".csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }
  return (
    <div className="records-grid">
      <div className="grid-tools">
        <select
          value={filter}
          aria-label={"Search field for " + name}
          onChange={(e) => {
            select(+e.target.value);
            move(0);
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
        <input
          aria-label={"Filter " + name}
          placeholder="Filter records…"
          type="search"
          value={query}
          onChange={(e) => {
            search(e.target.value);
            move(0);
            mark([]);
          }}
        />
        <details>
          <summary>Columns</summary>
          <div>
            {columns.map(
              (c, i) =>
                !c.action && (
                  <label key={c.label}>
                    <input
                      type="checkbox"
                      checked={!hidden.includes(i)}
                      disabled={
                        !hidden.includes(i) &&
                        visible.filter((v) => !v.action).length === 1
                      }
                      onChange={(e) =>
                        hide(
                          e.target.checked
                            ? hidden.filter((v) => v !== i)
                            : [...hidden, i],
                        )
                      }
                    />
                    {c.label}
                  </label>
                ),
            )}
          </div>
        </details>
        {allowExport && (
          <button
            className="outline"
            disabled={!sorted.length}
            onClick={download}
          >
            Export {marked.length || sorted.length}
          </button>
        )}
      </div>
      <div className="scroll" tabIndex={0} aria-label={name}>
        <table>
          <thead>
            <tr>
              {allowExport && (
                <th>
                  <input
                    type="checkbox"
                    aria-label="Select page"
                    checked={
                      slice.length > 0 &&
                      slice.every((r) => selected.includes(r.id))
                    }
                    onChange={(e) =>
                      mark(
                        e.target.checked
                          ? [
                              ...new Set([
                                ...selected,
                                ...slice.map((r) => r.id),
                              ]),
                            ]
                          : selected.filter(
                              (id) => !slice.some((r) => r.id === id),
                            ),
                      )
                    }
                  />
                </th>
              )}
              {visible.map((c) => (
                <th
                  key={c.label}
                  style={{ minWidth: widths[c.i] }}
                  aria-sort={
                    sort.index === c.i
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
                      onClick={() => {
                        order({
                          index: c.i,
                          direction: sort.index === c.i ? -sort.direction : 1,
                        });
                        move(0);
                      }}
                    >
                      {c.label}{" "}
                      {sort.index === c.i
                        ? sort.direction === 1
                          ? "↑"
                          : "↓"
                        : "↕"}
                    </button>
                  )}
                  <span
                    className="column-resize"
                    onPointerDown={(e) => {
                      const el = e.currentTarget;
                      el.setPointerCapture(e.pointerId);
                      const start = e.clientX;
                      const width = el.parentElement!.clientWidth;
                      el.onpointermove = (ev) =>
                        setWidths((w) => ({
                          ...w,
                          [c.i]: Math.max(
                            80,
                            Math.min(680, width + ev.clientX - start),
                          ),
                        }));
                      el.onlostpointercapture = () => {
                        el.onpointermove = null;
                      };
                    }}
                  />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {slice.map((item) => (
              <tr key={item.id}>
                {allowExport && (
                  <td>
                    <input
                      type="checkbox"
                      aria-label={"Select " + item.id}
                      checked={selected.includes(item.id)}
                      onChange={(e) =>
                        mark(
                          e.target.checked
                            ? [...selected, item.id]
                            : selected.filter((id) => id !== item.id),
                        )
                      }
                    />
                  </td>
                )}
                {visible.map((c) => (
                  <td key={c.label}>
                    {c.render ? c.render(item) : c.value(item)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {!sorted.length && <p className="empty">No matching records</p>}
      </div>
      <div className="grid-tools">
        <small>
          {sorted.length} records · Page {current + 1} of {last + 1}
        </small>
        <select
          aria-label="Rows per page"
          value={limit}
          onChange={(e) => {
            resize(+e.target.value);
            move(0);
          }}
        >
          {[10, 25, 50, 100].map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
        <button disabled={!current} onClick={() => move(current - 1)}>
          Previous
        </button>
        <button disabled={current === last} onClick={() => move(current + 1)}>
          Next
        </button>
      </div>
    </div>
  );
}
