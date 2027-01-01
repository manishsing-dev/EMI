import { useEffect, useMemo, useState } from "react";
import type { connect } from "../../../shared/lib/hosted";
import {
  parsePlatformCompanies,
  parsePlatformMetrics,
  type PlatformCompany,
  type PlatformMetrics,
} from "./platform-overview";

type Client = NonNullable<ReturnType<typeof connect>>;
type State =
  | { status: "loading" | "error" }
  | { status: "ready"; totals: PlatformMetrics; companies: PlatformCompany[] };

export function usePlatformOverview(
  client: Client,
  revision: string,
  cursor: string | null,
  refresh: number,
): State {
  const scope = useMemo(
    () => ({ client, revision, cursor, refresh }),
    [client, revision, cursor, refresh],
  );
  const [state, setState] = useState<{ scope: typeof scope; data: State }>();
  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const [summary, rows] = await Promise.all([
          client
            .rpc("corporate_platform_overview")
            .abortSignal(controller.signal),
          client
            .rpc("corporate_platform_companies", { p_after: cursor })
            .abortSignal(controller.signal),
        ]);
        if (controller.signal.aborted) return;
        if (summary.error || rows.error)
          throw Error("Platform data unavailable");
        const data: State = {
          status: "ready",
          totals: parsePlatformMetrics(summary.data),
          companies: parsePlatformCompanies(rows.data, cursor),
        };
        setState({ scope, data });
      } catch {
        if (!controller.signal.aborted)
          setState({ scope, data: { status: "error" } });
      }
    })();
    return () => controller.abort();
  }, [scope, client, cursor]);
  return state?.scope === scope ? state.data : { status: "loading" };
}
