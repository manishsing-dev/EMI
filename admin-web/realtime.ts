import type { SupabaseClient } from "@supabase/supabase-js";
export type Topic =
  "portfolio" | "inventory" | "devices" | "cash" | "staff" | "access" | "all";
export type Connection = "Connecting" | "Live" | "Reconnecting" | "Offline" | "Periodic refresh";
export type Watch = (
  change: (topic: Topic) => void,
  status: (s: Connection) => void,
) => () => void;

export function revisionFilter() {
  const seen = new Set<string>();
  return (key: string) => {
    if (!key || seen.has(key)) return false;
    seen.add(key);
    if (seen.size > 512) seen.delete(seen.values().next().value!);
    return true;
  };
}

export function watchShop(client: SupabaseClient, shop: string): Watch {
  return (change, status) => {
    let stopped = false;
    let connected = false;
    const first = revisionFilter();
    const channel = client.channel(
      "retail-" + shop + "-" + crypto.randomUUID(),
    );
    for (const table of ["workspace_signals", "access_signals"]) {
      channel.on(
        "postgres_changes",
        { event: "*", schema: "public", table, filter: "shop=eq." + shop },
        (payload) => {
          if (stopped || payload.eventType === "DELETE") return;
          const item = payload.new;
          if (item.shop !== shop || !first(item.revision)) return;
          change(table === "access_signals" ? "access" : item.topic);
        },
      );
    }
    function offline() {
      connected = false;
      status("Offline");
    }
    function online() {
      status(connected ? "Live" : "Reconnecting");
      change("all");
    }
    function visible() {
      if (!document.hidden && navigator.onLine) change("all");
    }
    status(navigator.onLine ? "Connecting" : "Offline");
    // Keep the portfolio current during extended channel outages. Stop reads
    // as soon as the channel is subscribed or the tab is no longer visible.
    const fallback = window.setInterval(() => {
      if (stopped || connected || document.hidden || !navigator.onLine) return;
      status("Periodic refresh");
      change("all");
    }, 60000);
    channel.subscribe((state) => {
      if (stopped) return;
      connected = state === "SUBSCRIBED";
      status(
        !navigator.onLine ? "Offline" : connected ? "Live" : "Reconnecting",
      );
      if (connected) change("all");
    });
    window.addEventListener("offline", offline);
    window.addEventListener("online", online);
    document.addEventListener("visibilitychange", visible);
    return () => {
      stopped = true;
      window.clearInterval(fallback);
      window.removeEventListener("offline", offline);
      window.removeEventListener("online", online);
      document.removeEventListener("visibilitychange", visible);
      void client.removeChannel(channel);
    };
  };
}
