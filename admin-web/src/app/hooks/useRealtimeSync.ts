import { useEffect, useRef, useState } from "react";
import type { Connection, Topic } from "../../shared/lib/realtime";
import type { Workspace, derive } from "../../shared/types/model";

type Data = ReturnType<typeof derive>;

export function useRealtimeSync(
  workspace: Workspace,
  refresh: (next: Data) => void,
  hold: boolean,
  modal: string,
  working: boolean,
) {
  const { snapshot, signOut } = workspace;
  const [syncError, setSyncError] = useState(false);
  const [connection, setConnection] = useState<Connection>("Connecting");
  const [deviceRevision, deviceChanged] = useState(0);
  const [staffRevision, staffChanged] = useState(0);
  const [cashRevision, cashChanged] = useState(0);
  const holdRefresh = useRef(false);
  holdRefresh.current = hold;
  const resync = useRef<() => void>(() => {});

  useEffect(() => {
    if (!workspace.watch) return;
    const pending = new Set<Topic>();
    let active = true, fetching = false, attempts = 0;
    let timer: number | undefined;
    function schedule(delay = 200) {
      if (!active || fetching || timer !== undefined || !pending.size) return;
      timer = window.setTimeout(() => { timer = undefined; void flush(); }, delay);
    }
    async function flush() {
      if (!active || fetching || !navigator.onLine || !pending.size) return;
      if ((document.hidden || holdRefresh.current) && !pending.has("access")) return;
      const batch = new Set(pending);
      pending.clear();
      const has = (topic: Topic) => batch.has("all") || batch.has(topic);
      fetching = true;
      try {
        if (has("access") || has("portfolio") || has("inventory")) {
          const next = await snapshot();
          if (!active) return;
          if (holdRefresh.current && !batch.has("access")) pending.add("portfolio");
          else refresh(next);
          setSyncError(false);
        }
        if (has("devices") || has("inventory") || has("portfolio")) deviceChanged((v) => v + 1);
        if (has("staff")) staffChanged((v) => v + 1);
        if (has("cash") || has("portfolio")) cashChanged((v) => v + 1);
        attempts = 0;
      } catch (err) {
        if (!active) return;
        const code = (err as { code?: string })?.code;
        if (code === "42501") {
          // Only sign out if the Auth session itself is genuinely revoked; ordinary RPC/RLS errors keep the session alive.
          const revoked = workspace.isSessionRevoked
            ? await workspace.isSessionRevoked().catch(() => false)
            : false;
          if (!active) return;
          if (revoked) { signOut?.(); return; }
          setSyncError(true);
          attempts++;
          return;
        }
        setSyncError(true);
        batch.forEach((topic) => pending.add(topic));
        attempts++;
      } finally {
        fetching = false;
        schedule(attempts ? Math.min(30000, 500 * 2 ** Math.min(6, attempts)) : 200);
      }
    }
    resync.current = () => schedule();
    const unsubscribe = workspace.watch((topic) => {
      pending.add(topic);
      if (topic === "access") { clearTimeout(timer); timer = undefined; }
      schedule(topic === "access" ? 0 : 200);
    }, setConnection);
    return () => { active = false; clearTimeout(timer); unsubscribe(); resync.current = () => {}; };
  }, [workspace, snapshot, signOut, refresh]);

  useEffect(() => {
    if (!modal && !working) resync.current();
  }, [modal, working]);

  return {
    syncError,
    connection,
    deviceRevision,
    deviceChanged,
    staffRevision,
    cashRevision,
  };
}
