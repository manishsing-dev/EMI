import { useEffect, useMemo, useState } from "react";
import { AlertBanner, Badge, Button } from "../../../design-system";
import { connect } from "../../../shared/lib/hosted";
import { formatDateTimeIST } from "../../../design-system/utilities/format";

type RecoveryStatus = {
  state: "not_configured" | "pending" | "approved" | "disabled";
  revision: string | null;
  can_approve: boolean;
  account_id_tails: string[];
  assignment_eligible: boolean;
  evidence_at: string | null;
  fresh: boolean;
  frp_reported: boolean;
  readiness: string | null;
  result: string | null;
  probe_status: Record<string, string> | null;
  capability_inspector?: { manufacturer?: string; model?: string; sdk_int?: number; gms_available?: boolean; efrp_prerequisites_present?: boolean } | null;
  dynamic_policy?: { status?: string; verified_revision?: string; controls?: Record<string, string> } | null;
};

export function CorporateRecoveryPolicyPanel({ shop, loanId, released }: {
  shop: string; loanId: string; released: boolean;
}) {
  const client = useMemo(() => connect(), []);
  const [status, setStatus] = useState<RecoveryStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [accountA, setAccountA] = useState("");
  const [accountB, setAccountB] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [decisionConfirmed, setDecisionConfirmed] = useState(false);

  useEffect(() => {
    if (!client) return;
    const controller = new AbortController();
    setStatus(null); setError(""); setNotice(""); setAccountA(""); setAccountB("");
    setConfirmed(false); setDecisionConfirmed(false);
    const refresh = async () => {
      const result = await client.rpc("corporate_enterprise_recovery_status", { p_shop: shop, p_loan: loanId })
        .abortSignal(controller.signal);
      if (controller.signal.aborted) return;
      if (result.error) setError("Recovery configuration unavailable. Verify migration and company owner MFA.");
      else { setStatus(result.data as RecoveryStatus); setError(""); }
    };
    void refresh();
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") void refresh(); }, 30_000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [client, shop, loanId]);

  async function save(approve?: boolean) {
    if (!client || busy || !status || (released && approve !== false)) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const response = approve === undefined
        ? await client.rpc("corporate_prepare_enterprise_recovery", {
          p_shop: shop, p_loan: loanId, p_account_ids: [accountA.trim(), accountB.trim()], p_confirmed: confirmed,
        })
        : await client.rpc("corporate_decide_enterprise_recovery", {
          p_shop: shop, p_loan: loanId, p_revision: status.revision, p_approve: approve,
        });
      if (response.error) throw new Error(response.error.message);
      setAccountA(""); setAccountB(""); setConfirmed(false); setDecisionConfirmed(false);
      const refreshed = await client.rpc("corporate_enterprise_recovery_status", { p_shop: shop, p_loan: loanId });
      if (refreshed.error) throw new Error("Decision saved, but status refresh failed. Reopen the panel.");
      setStatus(refreshed.data as RecoveryStatus);
      setNotice(approve === undefined ? "Prepared for separate owner review. No policy has been applied."
        : approve ? "Approved. Waiting for eligible device and its actual OS evidence." : "Disabled. Verify removal on the device before handover.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Recovery policy could not be confirmed.");
    } finally { setBusy(false); }
  }

  const supported = status?.fresh === true && status.capability_inspector?.efrp_prerequisites_present === true &&
    ["ACTIVE", "INACTIVE"].includes(status.probe_status?.frp_policy_active ?? "");
  const validIds = [accountA, accountB].every((v) => /^[1-9][0-9]{9,29}$/.test(v.trim())) &&
    accountA.trim() !== accountB.trim();
  return (
    <section className="mdm-card" aria-label="Corporate enterprise recovery policy">
      <div className="mdm-card-head">
        <div>
          <h3>Enterprise reset recovery</h3>
          <p className="mdm-muted">Company-owned devices only. Android 11+ on supported devices.</p>
        </div>
        <Badge tone={status?.state === "approved" ? "info" : "neutral"}>{status?.state.replaceAll("_", " ") ?? "Checking"}</Badge>
      </div>
      <AlertBanner tone="info">
        A recovery policy is not a hardware-reset guarantee. Confirm company ownership, recovery-account access and employee notice.
        Preparation requires a different MFA-authenticated owner to approve. Development builds never activate it.
      </AlertBanner>
      {error && <AlertBanner tone="danger">{error}</AlertBanner>}
      {notice && <AlertBanner tone="success">{notice}</AlertBanner>}
      {status && <>
        <div className="mdm-card-meta-row">
          <span>Device evidence: <strong>{!status.fresh ? "Stale / unverified" : status.frp_reported ? "Policy reported" : "Not reported active"}</strong></span>
          {status.evidence_at && <span>Last report: {formatDateTimeIST(status.evidence_at)}</span>}
        </div>
        {status.capability_inspector && <p className="mdm-muted">{status.capability_inspector.manufacturer} {status.capability_inspector.model} · SDK {status.capability_inspector.sdk_int ?? "Unknown"} · GMS {status.capability_inspector.gms_available ? "reported available" : "not reported"}</p>}
        {!supported && <AlertBanner tone="warning">FRP preparation requires recent Device Owner evidence, Android 11+ and Google services. Unsupported or unverified phones cannot opt in here.</AlertBanner>}
        {status.dynamic_policy && <div className="mdm-card-meta-row"><span>Dynamic policy: <strong>{status.fresh ? status.dynamic_policy.status?.replaceAll("_"," ").toLowerCase() || "Unverified" : "Stale / unverified"}</strong></span>
          {status.fresh && status.dynamic_policy.controls && Object.entries(status.dynamic_policy.controls).map(([key,value]) =>
            <span key={key}>{key.replaceAll("_"," ")}: <strong>{String(value).replaceAll("_"," ").toLowerCase()}</strong></span>)}</div>}
        {status.readiness && <p className="mdm-muted">Readiness: {status.readiness.replaceAll("_", " ").toLowerCase()}</p>}
        {status.result && <p className="mdm-muted">Last reconciliation: {status.result.replaceAll("_", " ").toLowerCase()}</p>}
        {!status.assignment_eligible && <AlertBanner tone="warning">An active company assignment with the current employee notice accepted is required.</AlertBanner>}
        {!released && status.assignment_eligible && ["not_configured", "pending", "disabled"].includes(status.state) && (
          <div className="mdm-fields">
            <label className="mdm-field">Primary company Google account ID
              <input className="ds-input" type="password" inputMode="numeric" autoComplete="off"
                value={accountA} onChange={(e) => setAccountA(e.target.value)} />
            </label>
            <label className="mdm-field">Backup company Google account ID
              <input className="ds-input" type="password" inputMode="numeric" autoComplete="off"
                value={accountB} onChange={(e) => setAccountB(e.target.value)} />
            </label>
            <label className="mdm-field">
              <span><input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} /> I confirm this is a company-owned asset, the two corporate recovery accounts are verified and accessible, and the employee notice covers recovery.</span>
            </label>
            <Button variant="primary" disabled={!supported || !validIds || !confirmed || busy} loading={busy} onClick={() => void save()}>
              Prepare for independent approval
            </Button>
          </div>
        )}
        {!released && status.can_approve && (
          <div className="mdm-fields">
            <p className="mdm-muted">Recovery account endings: {status.account_id_tails.map((tail) => "••••" + tail).join(", ")}. Verify the full identifiers independently before approval.</p>
            <label className="mdm-field"><span>
              <input type="checkbox" checked={decisionConfirmed} onChange={(e) => setDecisionConfirmed(e.target.checked)} />
              I independently verified corporate ownership and both recovery accounts, and approve only this assigned device.
            </span></label>
            <Button variant="primary" disabled={!supported || !decisionConfirmed || busy} onClick={() => void save(true)}>Approve per-device policy</Button>
          </div>
        )}
        {status.revision && status.state !== "disabled" && (
          <Button variant="secondary" disabled={busy} onClick={() => void save(false)}>Disable recovery policy</Button>
        )}
      </>}
    </section>
  );
}
