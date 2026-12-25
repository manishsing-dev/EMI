import { useRef, useState } from "react";
import type { FormEvent } from "react";
import type { Row, Workspace } from "../../../shared/types/model";
import "../test-device.css";

export function soleOwner(people: Row[], email: string) {
  const owners = people.filter((p) => p.staff_role === "owner");
  return (
    owners.length === 1 &&
    !!email &&
    owners[0].email?.toLowerCase() === email.toLowerCase()
  );
}

export function TestDevice({
  workspace,
  loans,
  reload,
  inventory,
}: {
  workspace: Workspace;
  loans: Row[];
  reload: () => Promise<void>;
  inventory: () => void;
}) {
  const [query, search] = useState(""),
    [id, choose] = useState(""),
    [busy, lock] = useState(false),
    [error, fail] = useState(""),
    [done, complete] = useState("");
  const pending = useRef(false);
  const sales = loans.filter((l) => !l.return_closed_at && !l.voided_at);
  const results = sales.filter((l) =>
    [
      l.model,
      l.name,
      l.serial,
      l.imei1_tail,
      l.imei2_tail,
      l.branch,
      l.id,
    ].some(
      (v) => v && String(v).toLowerCase().includes(query.trim().toLowerCase()),
    ),
  );
  const selected = results.find((l) => l.id === id);
  const blocked = selected?.onHold
    ? "Resolve the open dispute before archiving."
    : selected?.paid !== 0
      ? "This sale has recorded payments. Use the return or correction workflow."
      : null;
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!selected || blocked || pending.current) return;
    const data = new FormData(e.currentTarget);
    const reason = String(data.get("reason") || "").trim();
    if (reason.length < 5 || data.get("confirm") !== "on") {
      fail(
        "Enter a reason of at least five characters and confirm this is your test phone.",
      );
      return;
    }
    pending.current = true;
    lock(true);
    fail("");
    complete("");
    try {
      const [people, states] = await Promise.all([
        workspace.staff!.list(),
        workspace.deviceFinancing!.overview(),
      ]);
      if (!soleOwner(people, workspace.user))
        throw Error("Only the shop’s sole owner can archive a test sale.");
      const state = states.find(
        (s) => s.loan === selected.id && s.device === selected.device,
      );
      if (!state)
        throw Error(
          "Cannot verify this agreement. Reload Settings and try again.",
        );
      if (
        state.on_hold ||
        state.pending_command ||
        ["partial", "full"].includes(state.active_tier) ||
        state.dpc_status?.enrollment_mode === "device_owner_dpc" ||
        ["partial", "full"].includes(state.dpc_status?.applied_tier || "") ||
        (state.latest_heartbeat &&
          !["SIMULATED_UNRESTRICTED", "UNRESTRICTED", "RELEASED"].includes(
            state.latest_heartbeat.applied_state,
          ))
      ) {
        throw Error(
          "Check Device Management first. Resolve holds, finish pending commands and confirm unrestricted access or release before reuse.",
        );
      }
      await workspace.sales!.voidWrongSale!(
        selected.id,
        "Test device: " + reason,
      );
      choose("");
      search("");
      complete(
        selected.model + " · " + selected.serial + " — test sale archived.",
      );
      try {
        await reload();
      } catch {
        fail("The sale was archived. Reload before starting another sale.");
      }
    } catch (err) {
      fail(
        err instanceof Error
          ? err.message
          : "Could not confirm the archive. Reload and check the sale before retrying.",
      );
    } finally {
      pending.current = false;
      lock(false);
    }
  }
  return (
    <section className="panel test-device">
      <small>Super admin · Shop owner</small>
      <h2>Reuse test device</h2>
      <p>
        Archive a test sale to make the same phone available for a new
        agreement. Its IMEI and serial stay in inventory.
      </p>
      {done && (
        <div role="status">
          <strong>{done}</strong>
          <p>
            Choose the existing phone from inventory for your next sale. Use a
            fresh enrollment QR.
          </p>
          <button type="button" className="outline" onClick={inventory}>
            View inventory
          </button>
        </div>
      )}
      {sales.length === 0 ? (
        <p>No sold devices in this branch.</p>
      ) : (
        <>
          <label>
            Find a sold device
            <input
              type="search"
              disabled={busy}
              placeholder="Model, customer, serial or IMEI ending"
              value={query}
              onChange={(e) => {
                search(e.target.value);
                choose("");
                fail("");
                complete("");
              }}
            />
          </label>
          <label>
            Test sale
            <select aria-label="Test sale"
              disabled={busy || !results.length}
              value={selected?.id || ""}
              onChange={(e) => {
                choose(e.target.value);
                fail("");
                complete("");
              }}
            >
              <option value="">
                {results.length ? "Choose a sold phone" : "No matching sales"}
              </option>
              {results.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.model} · {l.serial} · {l.name} · {l.branch} · #
                  {l.id.slice(0, 8)}
                </option>
              ))}
            </select>
          </label>
          {selected && (
            <form key={selected.id} onSubmit={submit}>
              <strong>
                {selected.model} · {selected.name} · #{selected.id.slice(0, 8)}
              </strong>
              {blocked ? (
                <p role="alert">{blocked}</p>
              ) : (
                <fieldset disabled={busy}>
                  <p>
                    This voids the agreement, cancels its pending enrollment QR
                    and revokes its device token. Audit and financial history
                    stay intact. This cannot remove management from a phone.
                  </p>
                  <label>
                    Archive reason
                    <textarea
                      name="reason"
                      required
                      minLength={5}
                      maxLength={480}
                      rows={2}
                    />
                  </label>
                  <label className="confirm-test">
                    <input type="checkbox" name="confirm" required />I confirm
                    this is my test device and the sale can be voided.
                  </label>
                  <button className="primary" disabled={busy}>
                    {busy
                      ? "Archiving…"
                      : "Archive test sale & return to inventory"}
                  </button>
                </fieldset>
              )}
            </form>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
