import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";

type PlatformAdminRow = {
  actor: string;
  email: string | null;
  full_name: string | null;
  platform_role: "platform_owner" | "platform_admin";
  is_active: boolean;
  granted_at: string;
  revoked_at: string | null;
  note: string | null;
};

export function PlatformAdminsPanel({
  client,
  isPlatformOwner,
}: {
  client: SupabaseClient;
  isPlatformOwner: boolean;
}) {
  const [rows, setRows] = useState<PlatformAdminRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [targetUser, setTargetUser] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const res = await client.rpc("platform_list_admins");
    if (res.error) {
      setError(
        res.error.code === "PGRST202"
          ? "Unified platform admin directory is available after migration 010800."
          : res.error.message || "Unable to load platform administrators.",
      );
      setRows([]);
    } else {
      setRows(Array.isArray(res.data) ? (res.data as PlatformAdminRow[]) : []);
    }
    setLoading(false);
  }, [client]);

  useEffect(() => {
    void load();
  }, [load]);

  async function toggleAdmin(actor: string, nextActive: boolean, promptReason: string) {
    setBusy(true);
    setError("");
    setNotice("");
    const res = await client.rpc("platform_manage_admin", {
      p_target_user: actor,
      p_role: "platform_admin",
      p_active: nextActive,
      p_reason: promptReason,
    });
    setBusy(false);
    if (res.error) {
      setError(res.error.message || "Unable to update platform admin.");
      return;
    }
    setNotice(nextActive ? "Platform admin access granted." : "Platform admin access revoked.");
    setTargetUser("");
    setReason("");
    await load();
  }

  function handleGrant(e: FormEvent) {
    e.preventDefault();
    if (!targetUser.trim() || reason.trim().length < 5) {
      setError("Provide a target user UUID and reason (min 5 characters).");
      return;
    }
    void toggleAdmin(targetUser.trim(), true, reason.trim());
  }

  return (
    <section className="panel" aria-label="Platform administrators">
      <div className="panel-header">
        <div>
          <h3>Platform administrators</h3>
          <p>Centralized backend role registry (`platform_owner` and `platform_admin`).</p>
        </div>
      </div>

      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}

      {loading ? (
        <p className="empty">Loading platform administrators…</p>
      ) : rows.length === 0 ? (
        <p className="empty">No platform administrator records returned.</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Account</th>
                <th>User UUID</th>
                <th>Role</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.actor}>
                  <td>
                    <strong>{r.full_name || "Admin"}</strong>
                    <br />
                    <small>{r.email || "—"}</small>
                  </td>
                  <td>
                    <code>{r.actor}</code>
                  </td>
                  <td>{r.platform_role}</td>
                  <td>{r.is_active && !r.revoked_at ? "Active" : "Revoked"}</td>
                  <td>
                    {isPlatformOwner && r.platform_role !== "platform_owner" ? (
                      <button
                        type="button"
                        className="outline"
                        disabled={busy}
                        onClick={() =>
                          void toggleAdmin(
                            r.actor,
                            !(r.is_active && !r.revoked_at),
                            r.is_active && !r.revoked_at
                              ? "Revoked by platform owner"
                              : "Reactivated by platform owner",
                          )
                        }
                      >
                        {r.is_active && !r.revoked_at ? "Revoke" : "Reactivate"}
                      </button>
                    ) : (
                      <small>{r.platform_role === "platform_owner" ? "Owner" : "View only"}</small>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {isPlatformOwner && (
        <form onSubmit={handleGrant} className="u-mt-md" style={{ display: "grid", gap: 10, maxWidth: 460 }}>
          <h4>Delegate platform_admin role</h4>
          <label>
            Target user UUID
            <input
              value={targetUser}
              onChange={(e) => setTargetUser(e.target.value)}
              placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
              required
            />
          </label>
          <label>
            Audit reason
            <input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Authorized platform administrator appointment"
              minLength={5}
              required
            />
          </label>
          <button type="submit" className="primary" disabled={busy}>
            Grant platform_admin
          </button>
        </form>
      )}
    </section>
  );
}
