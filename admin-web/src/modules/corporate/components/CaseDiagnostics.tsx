import { useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { AlertBanner, Button } from "../../../design-system";
import type { connect } from "../../../shared/lib/hosted";
import type { SupportCase as Case } from "../lib/support-inbox";

export function CaseDiagnostics({
  client,
  ticket,
  platform,
  refresh,
}: {
  client: NonNullable<ReturnType<typeof connect>>;
  ticket: Case;
  platform: boolean;
  refresh: () => void;
}) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!message) return;
    const timeout = setTimeout(() => setMessage(""), 30000);
    return () => clearTimeout(timeout);
  }, [message]);

  async function run(action: "request" | "read" | "grant" | "revoke") {
    setBusy(true);
    setMessage("");
    try {
      const { data, error } = await client.rpc("corporate_case_diagnostics", {
        p_company: ticket.company_id,
        p_case: ticket.id,
        p_action: action,
      });
      if (error) throw error;
      setMessage(
        action === "read"
          ? `Assets: ${data.assets} · Assigned: ${data.assigned} · Expired device credentials: ${data.expired}`
          : "Diagnostic access updated. See the conversation for details.",
      );
      refresh();
    } catch {
      setMessage(
        "Action unavailable. Check for an open case, a pending request, or an unexpired approval.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="corp-subcard">
      <summary>
        <ShieldCheck size={14} aria-hidden="true" /> Time-limited fleet
        diagnostics
      </summary>
      <p className="ds-caption">
        The requesting platform reviewer can read asset, assignment, and expired
        credential counts for 15 minutes after company approval. Each read is
        logged and resolving the case revokes access immediately.
      </p>
      <div className="mdm-row">
        {platform ? (
          <>
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => void run("request")}
            >
              Request diagnostics
            </Button>
            <Button
              variant="primary"
              size="sm"
              disabled={busy}
              onClick={() => void run("read")}
            >
              View approved counts
            </Button>
          </>
        ) : (
          <>
            <Button
              variant="primary"
              size="sm"
              disabled={busy}
              onClick={() => void run("grant")}
            >
              Approve for 15 minutes
            </Button>
            <Button
              variant="danger"
              size="sm"
              disabled={busy}
              onClick={() => void run("revoke")}
            >
              Deny or revoke access
            </Button>
          </>
        )}
      </div>
      {message && <AlertBanner tone="info">{message}</AlertBanner>}
    </details>
  );
}
