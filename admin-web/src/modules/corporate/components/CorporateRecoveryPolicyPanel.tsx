import { type FormEvent, useEffect, useId, useMemo, useRef, useState } from "react";
import { recoveryEvidence, resetVerificationSummary, type ResetTestRecord } from "../lib/recovery-evidence";
import { AlertBanner, Badge, Button } from "../../../design-system";
import { connect } from "../../../shared/lib/hosted";
import { formatDateTimeIST } from "../../../design-system/utilities/format";
import { CorporateRecoveryGuide } from "./CorporateRecoveryGuide";

type CompanyDefaultsSummary = {
  configured: boolean;
  primary_label?: string | null;
  primary_id_tail?: string | null;
  backup_label?: string | null;
  backup_id_tail?: string | null;
  eligible_72h?: boolean;
};

type RecoveryStatus = {
  state: "not_configured" | "pending" | "approved" | "disabled";
  revision: string | null;
  can_approve: boolean;
  account_id_tails: string[];
  account_labels?: string[];
  company_defaults?: CompanyDefaultsSummary | null;
  latest_reset_test?: ResetTestRecord | null;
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

const ACCOUNT_ID_RE = /^[1-9][0-9]{9,29}$/;

export function CorporateRecoveryPolicyPanel({ shop, loanId, released }: {
  shop: string; loanId: string; released: boolean;
}) {
  const formId = useId();
  const client = useMemo(() => connect(), []);
  const [status, setStatus] = useState<RecoveryStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [accountA, setAccountA] = useState("");
  const [accountB, setAccountB] = useState("");
  const [showIds, setShowIds] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [defaultsConfirmed, setDefaultsConfirmed] = useState(false);
  const [decisionRevision, setDecisionRevision] = useState<string | null>(null);
  const [testOutcome, setTestOutcome] = useState<"passed" | "failed">("passed");
  const [testMethod, setTestMethod] = useState<"recovery_menu" | "fastboot_wipe" | "settings_reset" | "other">("recovery_menu");
  const [testAndroidVer, setTestAndroidVer] = useState("");
  const [testModel, setTestModel] = useState("");
  const [testNotes, setTestNotes] = useState("");
  const requestEpoch = useRef(0);
  const saving = useRef(false);
  const { current, supported, label } = recoveryEvidence(status, { failed: Boolean(error) || busy, released });
  const resetSummary = resetVerificationSummary(status?.latest_reset_test, { released });
  const decisionConfirmed = Boolean(status?.revision && decisionRevision === status.revision);
  const defaultsConfigured = status?.company_defaults?.configured === true;
  const validIds = [accountA, accountB].every((v) => ACCOUNT_ID_RE.test(v.trim())) && accountA.trim() !== accountB.trim();
  const canPrepare = !released && Boolean(status?.assignment_eligible) && ["not_configured", "pending", "disabled"].includes(status?.state ?? "");

  useEffect(() => {
    if (!client) return;
    const controller = new AbortController();
    setStatus(null); setError(""); setNotice(""); setBusy(false); setAccountA(""); setAccountB("");
    setConfirmed(false); setDefaultsConfirmed(false); setDecisionRevision(null);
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
        if (next.capability_inspector?.sdk_int && !testAndroidVer) {
          setTestAndroidVer(`API ${next.capability_inspector.sdk_int}`);
        }
        if (next.capability_inspector?.model && !testModel) {
          setTestModel(`${next.capability_inspector.manufacturer ?? ""} ${next.capability_inspector.model}`.trim());
        }
        if (!recoveryEvidence(next).supported) {
          setConfirmed(false); setDefaultsConfirmed(false); setDecisionRevision(null);
        }
        // Confirmation is bound to one revision, not a later replacement.
        setDecisionRevision(previous => {
          if (previous !== next.revision) {
            setConfirmed(false);
            setDefaultsConfirmed(false);
            return null;
          }
          return previous;
        });
      } catch {
        if (controller.signal.aborted || epoch !== requestEpoch.current) return;
        setError("Recovery configuration unavailable. Verify migration and company owner MFA.");
        setConfirmed(false); setDefaultsConfirmed(false); setDecisionRevision(null);
      }
    };
    void refresh();
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") void refresh(); }, 30_000);
    document.addEventListener("visibilitychange", refresh);
    return () => { controller.abort(); ++requestEpoch.current; window.clearInterval(timer); document.removeEventListener("visibilitychange", refresh); };
  }, [client, shop, loanId]);

  async function save(mode: "manual" | "defaults" | "approve" | "disable") {
    if (!client || saving.current || !status || (released && mode !== "disable")) return;
    if (mode !== "disable") {
      // Recheck at click time, including a report aging out since render.
      if (!recoveryEvidence(status, { failed: Boolean(error), released }).supported) return;
      if (mode === "manual" && (!validIds || !confirmed || !["not_configured", "pending", "disabled"].includes(status.state))) return;
      if (mode === "defaults" && (!defaultsConfigured || !defaultsConfirmed || !["not_configured", "pending", "disabled"].includes(status.state))) return;
      if (mode === "approve" && (status.can_approve !== true || !decisionConfirmed || status.state !== "pending")) return;
    } else if (!status.revision || status.state === "disabled") return;
    saving.current = true;
    const epoch = ++requestEpoch.current;
    setBusy(true); setError(""); setNotice("");
    try {
      const response = mode === "manual"
        ? await client.rpc("corporate_prepare_enterprise_recovery", {
          p_shop: shop, p_loan: loanId, p_account_ids: [accountA.trim(), accountB.trim()], p_confirmed: confirmed,
        })
        : mode === "defaults"
          ? await client.rpc("corporate_prepare_enterprise_recovery_from_defaults", {
            p_shop: shop, p_loan: loanId, p_confirmed: defaultsConfirmed,
          })
          : await client.rpc("corporate_decide_enterprise_recovery", {
            p_shop: shop, p_loan: loanId, p_revision: status.revision, p_approve: mode === "approve",
          });
      if (epoch !== requestEpoch.current) return;
      if (response.error) throw new Error(response.error.message);
      setAccountA(""); setAccountB(""); setConfirmed(false); setDefaultsConfirmed(false); setDecisionRevision(null);
      const refreshed = await client.rpc("corporate_enterprise_recovery_status", { p_shop: shop, p_loan: loanId });
      if (epoch !== requestEpoch.current) return;
      if (refreshed.error || !refreshed.data) throw new Error("Decision saved, but status refresh failed. Reopen the panel.");
      setStatus(refreshed.data as RecoveryStatus);
      setNotice(
        mode === "manual" || mode === "defaults"
          ? "Prepared for separate owner review. No policy has been applied."
          : mode === "approve"
            ? "Approved. Waiting for eligible device and its actual OS evidence."
            : "Disabled. Verify removal on the device before handover.",
      );
    } catch (err) {
      if (epoch === requestEpoch.current) {
        setError(err instanceof Error ? err.message : "Recovery policy could not be confirmed.");
        setConfirmed(false); setDefaultsConfirmed(false); setDecisionRevision(null);
      }
    } finally { saving.current = false; if (epoch === requestEpoch.current) setBusy(false); }
  }

  async function recordResetTest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!client || saving.current || !status) return;
    if (!testAndroidVer.trim() || !testModel.trim()) {
      setError("Enter the Android version and device model used for the reset test.");
      return;
    }
    saving.current = true;
    const epoch = ++requestEpoch.current;
    setBusy(true); setError(""); setNotice("");
    try {
      const res = await client.rpc("corporate_record_recovery_reset_test", {
        p_shop: shop,
        p_loan: loanId,
        p_outcome: testOutcome,
        p_reset_method: testMethod,
        p_android_version: testAndroidVer.trim(),
        p_device_model: testModel.trim(),
        p_notes: testNotes.trim(),
      });
      if (epoch !== requestEpoch.current) return;
      if (res.error) throw new Error(res.error.message);
      setTestNotes("");
      const refreshed = await client.rpc("corporate_enterprise_recovery_status", { p_shop: shop, p_loan: loanId });
      if (epoch !== requestEpoch.current) return;
      if (refreshed.error || !refreshed.data) throw new Error("Test recorded, but status refresh failed. Reopen the panel.");
      setStatus(refreshed.data as RecoveryStatus);
      setNotice("Hardware reset verification recorded.");
    } catch (err) {
      if (epoch === requestEpoch.current) {
        setError(err instanceof Error ? err.message : "Could not record reset test.");
      }
    } finally { saving.current = false; if (epoch === requestEpoch.current) setBusy(false); }
  }

  const accountSummary = (status?.account_id_tails ?? []).map((tail, index) => {
    const emailLabel = status?.account_labels?.[index];
    return emailLabel ? `${emailLabel} (••••${tail})` : `••••${tail}`;
  }).join(", ");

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
      <div role="status" aria-live="polite" className="recovery-status-live">
        {error && <AlertBanner tone="danger">{error}</AlertBanner>}
        {notice && <AlertBanner tone="success">{notice}</AlertBanner>}
      </div>
      {status && <>
        <div className="mdm-card-meta-row">
          <span>Device evidence: <strong>{label}</strong></span>
          {status.evidence_at && <span>Last report: {formatDateTimeIST(status.evidence_at)}</span>}
          <Badge tone={resetSummary.tone}>{resetSummary.label}</Badge>
        </div>
        {status.capability_inspector && <p className="mdm-muted">{status.capability_inspector.manufacturer} {status.capability_inspector.model} · SDK {status.capability_inspector.sdk_int ?? "Unknown"} · GMS {status.capability_inspector.gms_available ? "reported available" : "not reported"}</p>}
        {!supported && <AlertBanner tone="warning">FRP preparation requires recent Device Owner evidence, Android 11+ and Google services. Unsupported or unverified phones cannot opt in here.</AlertBanner>}
        {status.dynamic_policy && <div className="mdm-card-meta-row"><span>Dynamic policy: <strong>{current ? status.dynamic_policy.status?.replaceAll("_"," ").toLowerCase() || "Unverified" : "Stale / unverified"}</strong></span>
          {current && status.dynamic_policy.controls && Object.entries(status.dynamic_policy.controls).map(([key,value]) =>
            <span key={key}>{key.replaceAll("_"," ")}: <strong>{String(value).replaceAll("_"," ").toLowerCase()}</strong></span>)}</div>}
        {status.readiness && <p className="mdm-muted">{current ? "Readiness" : "Last reported readiness"}: {status.readiness.replaceAll("_", " ").toLowerCase()}</p>}
        {status.result && <p className="mdm-muted">Last reconciliation: {status.result.replaceAll("_", " ").toLowerCase()}</p>}
        {status.state === "approved" && accountSummary && (
          <p className="mdm-muted">Authorized recovery accounts: {accountSummary}</p>
        )}
        {!status.assignment_eligible && <AlertBanner tone="warning">An active company assignment with the current employee notice accepted is required.</AlertBanner>}

        {canPrepare && defaultsConfigured && (
          <div className="recovery-defaults-summary">
            <p className="mdm-muted">
              <strong>Company defaults ready:</strong> {status.company_defaults?.primary_label} (••••{status.company_defaults?.primary_id_tail}) &amp;{" "}
              {status.company_defaults?.backup_label} (••••{status.company_defaults?.backup_id_tail}).
            </p>
            {status.company_defaults?.eligible_72h === false && (
              <AlertBanner tone="warning">
                These recovery accounts may still be inside Google&apos;s 72-hour cooldown window for newly created accounts.
              </AlertBanner>
            )}
            <label className="recovery-check">
              <input
                type="checkbox"
                checked={defaultsConfirmed}
                onChange={(e) => setDefaultsConfirmed(e.target.checked)}
              />
              <span>I confirm this is a company-owned asset, the saved recovery accounts are accessible in our password manager, and the employee notice covers recovery.</span>
            </label>
            <Button
              type="button"
              variant="primary"
              disabled={!supported || !defaultsConfirmed || busy}
              loading={busy}
              onClick={() => void save("defaults")}
            >
              Prepare from company defaults
            </Button>
          </div>
        )}

        {canPrepare && (
          defaultsConfigured ? (
            <details className="recovery-guide">
              <summary>Use different Google Account IDs for this device instead</summary>
              <div className="recovery-guide-body">
                <div className="mdm-fields">
                  <label className="mdm-field" htmlFor={`${formId}-a`}>Primary company Google account ID
                    <span className="recovery-hint">10–30 numeric digits from Google People API (never a password).</span>
                    <input id={`${formId}-a`} className="ds-input ds-mono" type={showIds ? "text" : "password"} inputMode="numeric" autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false}
                      value={accountA} onChange={(e) => { setAccountA(e.target.value); setConfirmed(false); }} />
                  </label>
                  <label className="mdm-field" htmlFor={`${formId}-b`}>Backup company Google account ID
                    <span className="recovery-hint">Must be distinct from the primary Google Account ID.</span>
                    <input id={`${formId}-b`} className="ds-input ds-mono" type={showIds ? "text" : "password"} inputMode="numeric" autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false}
                      value={accountB} onChange={(e) => { setAccountB(e.target.value); setConfirmed(false); }} />
                  </label>
                  <div className="mdm-row">
                    <Button type="button" variant="secondary" aria-pressed={showIds} onClick={() => setShowIds(prev => !prev)}>
                      {showIds ? "Hide account IDs" : "Show account IDs"}
                    </Button>
                  </div>
                  <label className="recovery-check">
                    <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
                    <span>I confirm this is a company-owned asset, the two corporate recovery accounts are verified and accessible, and the employee notice covers recovery.</span>
                  </label>
                  <Button type="button" variant="secondary" disabled={!supported || !validIds || !confirmed || busy} loading={busy} onClick={() => void save("manual")}>
                    Prepare for independent approval
                  </Button>
                </div>
              </div>
            </details>
          ) : (
            <div className="mdm-fields">
              <CorporateRecoveryGuide />
              <label className="mdm-field" htmlFor={`${formId}-a`}>Primary company Google account ID
                <span className="recovery-hint">10–30 numeric digits from Google People API (never a password). Save reusable defaults in Company Setup.</span>
                <input id={`${formId}-a`} className="ds-input ds-mono" type={showIds ? "text" : "password"} inputMode="numeric" autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false}
                  value={accountA} onChange={(e) => { setAccountA(e.target.value); setConfirmed(false); }} />
              </label>
              <label className="mdm-field" htmlFor={`${formId}-b`}>Backup company Google account ID
                <span className="recovery-hint">Must be distinct from the primary Google Account ID.</span>
                <input id={`${formId}-b`} className="ds-input ds-mono" type={showIds ? "text" : "password"} inputMode="numeric" autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false}
                  value={accountB} onChange={(e) => { setAccountB(e.target.value); setConfirmed(false); }} />
              </label>
              <div className="mdm-row">
                <Button type="button" variant="secondary" aria-pressed={showIds} onClick={() => setShowIds(prev => !prev)}>
                  {showIds ? "Hide account IDs" : "Show account IDs"}
                </Button>
              </div>
              <label className="recovery-check">
                <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
                <span>I confirm this is a company-owned asset, the two corporate recovery accounts are verified and accessible, and the employee notice covers recovery.</span>
              </label>
              <Button type="button" variant="primary" disabled={!supported || !validIds || !confirmed || busy} loading={busy} onClick={() => void save("manual")}>
                Prepare for independent approval
              </Button>
            </div>
          )
        )}

        {!released && status.can_approve && (
          <div className="mdm-fields">
            <p className="mdm-muted">Recovery account endings: {accountSummary}. Verify the full identifiers independently before approval.</p>
            <label className="recovery-check">
              <input type="checkbox" checked={decisionConfirmed} onChange={(e) => setDecisionRevision(e.target.checked ? status.revision : null)} />
              <span>I independently verified corporate ownership and both recovery accounts, and approve only this assigned device.</span>
            </label>
            <Button type="button" variant="primary" disabled={!supported || !decisionConfirmed || busy} onClick={() => void save("approve")}>Approve per-device policy</Button>
          </div>
        )}

        {status.revision && status.state !== "disabled" && (
          <Button type="button" variant="secondary" disabled={busy} onClick={() => void save("disable")}>Disable recovery policy</Button>
        )}

        {!released && (
          <details className="recovery-guide">
            <summary>Physical factory-reset test record ({resetSummary.label})</summary>
            <div className="recovery-guide-body">
              {status.latest_reset_test && (
                <p className="mdm-muted">
                  Last recorded test: <strong>{String(status.latest_reset_test.outcome ?? "").toUpperCase()}</strong> via{" "}
                  <strong>{String(status.latest_reset_test.reset_method ?? "").replaceAll("_", " ")}</strong> on{" "}
                  {String(status.latest_reset_test.device_model ?? "")} ({String(status.latest_reset_test.android_version ?? "")})
                  {status.latest_reset_test.tested_at ? ` · ${formatDateTimeIST(String(status.latest_reset_test.tested_at))}` : ""}
                  {status.latest_reset_test.notes ? ` — ${String(status.latest_reset_test.notes)}` : ""}
                </p>
              )}
              <form className="recovery-form" onSubmit={(e) => void recordResetTest(e)}>
                <fieldset className="recovery-fieldset">
                  <legend>Log spare-device reset test outcome</legend>
                  <div className="recovery-field-grid">
                    <label className="mdm-field" htmlFor={`${formId}-outcome`}>Result
                      <select id={`${formId}-outcome`} className="ds-input" value={testOutcome} onChange={(e) => setTestOutcome(e.target.value as "passed" | "failed")}>
                        <option value="passed">Passed — prompted for recovery Google account</option>
                        <option value="failed">Failed — bypassed or rejected authorized account</option>
                      </select>
                    </label>
                    <label className="mdm-field" htmlFor={`${formId}-method`}>Reset method
                      <select id={`${formId}-method`} className="ds-input" value={testMethod} onChange={(e) => setTestMethod(e.target.value as "recovery_menu" | "fastboot_wipe" | "settings_reset" | "other")}>
                        <option value="recovery_menu">Android Recovery Mode (hardware keys)</option>
                        <option value="fastboot_wipe">Fastboot / external wipe</option>
                        <option value="settings_reset">Settings reset (does not verify FRP)</option>
                        <option value="other">Other</option>
                      </select>
                    </label>
                    <label className="mdm-field" htmlFor={`${formId}-ver`}>Android version / SDK
                      <input id={`${formId}-ver`} className="ds-input" type="text" maxLength={40} required value={testAndroidVer} onChange={(e) => setTestAndroidVer(e.target.value)} />
                    </label>
                    <label className="mdm-field" htmlFor={`${formId}-model`}>Device manufacturer &amp; model
                      <input id={`${formId}-model`} className="ds-input" type="text" maxLength={120} required value={testModel} onChange={(e) => setTestModel(e.target.value)} />
                    </label>
                  </div>
                  <label className="mdm-field" htmlFor={`${formId}-notes`}>Notes (optional, no passwords or account IDs)
                    <textarea id={`${formId}-notes`} className="ds-input" rows={2} maxLength={500} value={testNotes} onChange={(e) => setTestNotes(e.target.value)} />
                  </label>
                  <Button type="submit" variant="secondary" disabled={busy} loading={busy}>
                    Save reset test result
                  </Button>
                </fieldset>
              </form>
            </div>
          </details>
        )}
      </>}
    </section>
  );
}

