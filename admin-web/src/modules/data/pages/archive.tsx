import "./data-admin-workspace.scss";
import { useRef, useState } from "react";
import type { Row } from "../../../shared/types/model";
type Kind = "customer" | "device";
export type ArchiveApi = (
  kind: Kind,
  ids: string[],
  archive: boolean,
  reason: string,
) => Promise<void>;
export function Archive({
  kind,
  records,
  save,
  reload,
}: {
  kind: Kind;
  records: Row[];
  save: ArchiveApi;
  reload: () => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [restore, setRestore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [query, search] = useState("");
  const [ids, select] = useState<string[]>([]);
  const action = restore ? "Restore" : "Archive";
  const label = (r: Row) =>
    kind === "device"
      ? r.model + " · " + r.branch + " · ••••" + r.serial.slice(-4)
      : r.name + " · ••••" + r.phone.slice(-4);
  const options = records.filter(
    (r) =>
      Boolean(r.archived_at) === restore &&
      label(r).toLowerCase().includes(query.trim().toLowerCase()),
  );
  return (
    <div className="pad">
      <button
        className="outline"
        onClick={() => {
          setNotice("");
          setError("");
          select([]);
          search("");
          dialog.current?.showModal();
        }}
      >
        Archive or restore
      </button>
      {notice && <p role="status">{notice}</p>}
      <dialog
        className="data-archive-dialog"
        ref={dialog}
        aria-label={action + " records"}
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        <h2>
          {action} {kind} records
        </h2>
        <p>
          Archiving hides unused records and blocks new sales until restored.
          Any linked agreement prevents archiving. The entire selection must be
          eligible.
        </p>
        <form
          key={String(restore)}
          onSubmit={async (e) => {
            e.preventDefault();
            if (busy || !ids.length) return;
            const reason = String(
              new FormData(e.currentTarget).get("reason"),
            ).trim();
            setBusy(true);
            setError("");
            try {
              await save(kind, ids, !restore, reason);
              dialog.current?.close();
              try {
                await reload();
                setNotice(
                  action + " completed for " + ids.length + " record(s).",
                );
              } catch {
                setNotice("Change saved. Reload the page before continuing.");
              }
            } catch (e) {
              setError(
                e instanceof Error
                  ? e.message
                  : "Unable to confirm change. Refresh before retrying.",
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          <fieldset disabled={busy} className="archive-fields">
            <label>
              Action
              <select
                value={String(restore)}
                onChange={(e) => {
                  setRestore(e.target.value === "true");
                  select([]);
                  setError("");
                  search("");
                }}
              >
                <option value="false">Archive unused</option>
                <option value="true">Restore archived</option>
              </select>
            </label>
            <label>
              Find a record
              <input
                value={query}
                onChange={(e) => {
                  search(e.target.value);
                  select([]);
                }}
              />
            </label>
            <div className="archive-list">
              {options.length === 0 && <p>No matching records.</p>}
              {options.slice(0, 100).map((r) => (
                <label key={r.id} className="check">
                  <input
                    type="checkbox"
                    checked={ids.includes(r.id)}
                    onChange={(e) =>
                      select(
                        e.target.checked
                          ? [...ids, r.id]
                          : ids.filter((id) => id !== r.id),
                      )
                    }
                  />
                  {label(r)}
                </label>
              ))}
              {options.length > 100 && (
                <small>
                  Showing 100 matches. Narrow the search to see others.
                </small>
              )}
            </div>
            <label>
              Reason
              <input name="reason" minLength={5} maxLength={500} required />
            </label>
            {error && <p role="alert">{error}</p>}
            <div className="row">
              <button type="button" onClick={() => dialog.current?.close()}>
                Cancel
              </button>
              <button className="primary" disabled={!ids.length}>
                {busy ? "Saving…" : action + " selected (" + ids.length + ")"}
              </button>
            </div>
          </fieldset>
        </form>
      </dialog>
    </div>
  );
}
