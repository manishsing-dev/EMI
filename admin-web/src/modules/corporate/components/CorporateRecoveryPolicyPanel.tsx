import { useEffect, useMemo, useRef, useState } from "react";
import { recoveryEvidence } from "../lib/recovery-evidence";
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
  const [decisionRevision, setDecisionRevision] = useState<string | null>(null);
  const requestEpoch = useRef(0);
  const saving = useRef(false);
  const { current, supported, label } = recoveryEvidence(status, { failed: Boolean(error) || busy, released });
  const decisionConfirmed = Boolean(status?.revision && decisionRevision === status.revision);
  const validIds = [accountA, accountB].every((v) => /^[1-9][0-9]{9,29}$/.test(v.trim())) && accountA.trim() !== accountB.trim();

  useEffect(() => {
    if (!client) return;
    const controller = new AbortController();
    setStatus(null); setError(""); setNotice(""); setBusy(false); setAccountA(""); setAccountB("");
    setConfirmed(false); setDecisionRevision(null);
    const refresh = async () => {
      if (saving.current || controller.signal.aborted || document.visibilityState === "hidden") return;
      const epoch = ++requestEpoch.current;
      try {
        const result = await client.rpc("corporate_enterprise_recovery_status", { p_shop: shop, p_loan: loanId })
          .abortSignal(controller.signal);
        if (controller.signal.aborted || epoch !== requestEpoch.current) return;
        if (result.error || !result.data) throw new Error("Status unavailable");
        const next = result.data as RecoveryStatus;
        setStatus(next); setError("");
        if (!recoveryEvidence(next).supported) {
          setConfirmed(false); setDecisionRevision(null);
        }
        // Confirmation is bound to one revision, not a later replacement.
        setDecisionRevision(previous => previous === next.revision ? previous : null);
      } catch {
        if (controller.signal.aborted || epoch !== requestEpoch.current) return;
        setError("Recovery configuration unavailable. Verify migration and company owner MFA.");
        setConfirmed(false); setDecisionRevision(null);
      }
    };
    void refresh();
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") void refresh(); }, 30_000);
    document.addEventListener("visibilitychange", refresh);
    return () => { controller.abort(); ++requestEpoch.current; window.clearInterval(timer); document.removeEventListener("visibilitychange", refresh); };
  }, [client, shop, loanId]);

  async function save(approve?: boolean) {
    if (!client || saving.current || !status || (released && approve !== false)) return;
    if (approve !== false) {
      // Recheck at click time, including a report aging out since render.
      if (!recoveryEvidence(status, { failed: Boolean(error), released }).supported) return;
      if (approve === undefined && (!validIds || !confirmed || !["not_configured", "pending", "disabled"].includes(status.state))) return;
      if (approve === true && (status.can_approve !== true || !decisionConfirmed || status.state !== "pending")) return;
    } else if (!status.revision || status.state === "disabled") return;
    saving.current = true;
    const epoch = ++requestEpoch.current;
    setBusy(true); setError(""); setNotice("");
    try {
      const response = approve === undefined
        ? await client.rpc("corporate_prepare_enterprise_recovery", {
          p_shop: shop, p_loan: loanId, p_account_ids: [accountA.trim(), accountB.trim()], p_confirmed: confirmed,
        })
        : await client.rpc("corporate_decide_enterprise_recovery", {
          p_shop: shop, p_loan: loanId, p_revision: status.revision, p_approve: approve,
        });
      if (epoch !== requestEpoch.current) return;
      if (response.error) throw new Error(response.error.message);
      setAccountA(""); setAccountB(""); setConfirmed(false); setDecisionRevision(null);
      const refreshed = await client.rpc("corporate_enterprise_recovery_status", { p_shop: shop, p_loan: loanId });
      if (epoch !== requestEpoch.current) return;
      if (refreshed.error || !refreshed.data) throw new Error("Decision saved, but status refresh failed. Reopen the panel.");
      setStatus(refreshed.data as RecoveryStatus);
      setNotice(approve === undefined ? "Prepared for separate owner review. No policy has been applied."
        : approve ? "Approved. Waiting for eligible device and its actual OS evidence." : "Disabled. Verify removal on the device before handover.");
    } catch (err) {
      if (epoch === requestEpoch.current) {
        setError(err instanceof Error ? err.message : "Recovery policy could not be confirmed.");
        setConfirmed(false); setDecisionRevision(null);
      }
    } finally { saving.current = false; if (epoch === requestEpoch.current) setBusy(false); }
  }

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
        A reported policy is not proof of post-reset recovery. Custom ROMs or unlocked bootloaders are not accepted as hardware verification. Confirm company ownership, recovery-account access and employee notice.
        Preparation requires a different MFA-authenticated owner to approve. Development builds never activate it.
      </AlertBanner>
      {error && <AlertBanner tone="danger">{error}</AlertBanner>}
      {notice && <AlertBanner tone="success">{notice}</AlertBanner>}
      {status && <>
        <div className="mdm-card-meta-row">
          <span>Device evidence: <strong>{label}</strong></span>
          {status.evidence_at && <span>Last report: {formatDateTimeIST(status.evidence_at)}</span>}
        </div>
        {status.capability_inspector && <p className="mdm-muted">{status.capability_inspector.manufacturer} {status.capability_inspector.model} · SDK {status.capability_inspector.sdk_int ?? "Unknown"} · GMS {status.capability_inspector.gms_available ? "reported available" : "not reported"}</p>}
        {!supported && <AlertBanner tone="warning">FRP preparation requires recent Device Owner evidence, Android 11+ and Google services. Unsupported or unverified phones cannot opt in here.</AlertBanner>}
        {status.dynamic_policy && <div className="mdm-card-meta-row"><span>Dynamic policy: <strong>{current ? status.dynamic_policy.status?.replaceAll("_"," ").toLowerCase() || "Unverified" : "Stale / unverified"}</strong></span>
          {current && status.dynamic_policy.controls && Object.entries(status.dynamic_policy.controls).map(([key,value]) =>
            <span key={key}>{key.replaceAll("_"," ")}: <strong>{String(value).replaceAll("_"," ").toLowerCase()}</strong></span>)}</div>}
        {status.readiness && <p className="mdm-muted">{current ? "Readiness" : "Last reported readiness"}: {status.readiness.replaceAll("_", " ").toLowerCase()}</p>}
        {status.result && <p className="mdm-muted">Last reconciliation: {status.result.replaceAll("_", " ").toLowerCase()}</p>}
        {!status.assignment_eligible && <AlertBanner tone="warning">An active company assignment with the current employee notice accepted is required.</AlertBanner>}
        {!released && status.assignment_eligible && ["not_configured", "pending", "disabled"].includes(status.state) && (
          <div className="mdm-fields">
            <label className="mdm-field">Primary company Google account ID
              <input className="ds-input" type="password" inputMode="numeric" autoComplete="off"
                value={accountA} onChange={(e) => { setAccountA(e.target.value); setConfirmed(false); }} />
            </label>
            <label className="mdm-field">Backup company Google account ID
              <input className="ds-input" type="password" inputMode="numeric" autoComplete="off"
                value={accountB} onChange={(e) => { setAccountB(e.target.value); setConfirmed(false); }} />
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
              <input type="checkbox" checked={decisionConfirmed} onChange={(e) => setDecisionRevision(e.target.checked ? status.revision : null)} />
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
