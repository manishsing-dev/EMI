import { useEffect, useState } from "react";
import { AlertBanner, Badge, Button, LoadingIndicator } from "../../../design-system";
import { formatDateTimeIST } from "../../../design-system/utilities/format";
import { CorporatePermissionCenter } from "./CorporatePermissionCenter";
import { fleetResetRecordSummary, recoveryEvidence } from "../lib/recovery-evidence";
import type { CorporatePermissionReview, LoadCorporatePermissionReview } from "../lib/fleet-permission-review";
import "../corporate-mdm.css";

const empty: CorporatePermissionReview = { capabilities: null, capError: false, recovery: null, recoveryError: false };

export function CorporateFleetPermissionReview({ shop, loan, released, load }: { shop: string; loan: string; released: boolean; load: LoadCorporatePermissionReview }) {
  // Reset all UI state when the selected company/asset changes, even if the caller reuses this component.
  return <ScopedReview key={JSON.stringify([shop, loan])} shop={shop} loan={loan} released={released} load={load} />;
}

function ScopedReview({ shop, loan, released, load }: { shop: string; loan: string; released: boolean; load: LoadCorporatePermissionReview }) {
  const [open, setOpen] = useState(false);
  const [revision, setRevision] = useState(0);
  const [review, setReview] = useState<CorporatePermissionReview>(empty);
  const [loading, setLoading] = useState(false);
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    let pending = false;
    async function refresh() {
      if (pending || controller.signal.aborted || document.visibilityState === "hidden") return;
      pending = true;
      setLoading(true);
      try {
        const result = await load(loan, controller.signal);
        if (controller.signal.aborted) return;
        setReview(result);
        setNow(Date.now());
      } catch {
        if (!controller.signal.aborted) setReview({...empty,capError:true,recoveryError:true});
      } finally {
        pending = false;
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void refresh();
    const timer = window.setInterval(() => { setNow(Date.now()); void refresh(); }, 30_000);
    document.addEventListener("visibilitychange", refresh);
    return () => { controller.abort(); window.clearInterval(timer); document.removeEventListener("visibilitychange", refresh); };
  }, [load, open, shop, loan, revision]);

  const options = {failed:review.recoveryError || loading, released, now};
  const status = recoveryEvidence(review.recovery, options);
  const resetRecord = fleetResetRecordSummary(review.recovery, options);
  const policyLabel = status.current && review.recovery?.frp_reported === true ? "Policy reported active" : status.label;
  return <section className="mdm-card" aria-label="Company device permission review">
    <div className="mdm-card-head">
      <div><h3>Permissions & reset readiness</h3><p className="mdm-muted">Review the selected company asset's reported evidence. No policy or permission is changed here.</p></div>
      <Button variant="secondary" onClick={() => {setOpen(!open);setReview(empty);setLoading(!open);setNow(Date.now());}} aria-expanded={open}>{open ? "Close review" : "Review permissions"}</Button>
    </div>
    {open && <>
      <Button variant="outline" size="sm" disabled={loading} loading={loading} onClick={() => {setReview(empty);setLoading(true);setRevision(r=>r+1);}}>Refresh permission report</Button>
      {loading ? <LoadingIndicator label="Checking permission evidence…" /> : <>
      <section aria-label="Reset recovery evidence">
        <h4>Enterprise reset recovery <Badge tone={status.current ? "info" : "warning"}>{policyLabel}</Badge></h4>
        {review.recoveryError && <AlertBanner tone="warning">Recovery evidence is unavailable. Verify authorized company access and try again.</AlertBanner>}
        {typeof review.recovery?.evidence_at === "string" && Number.isFinite(Date.parse(review.recovery.evidence_at)) && <p className="mdm-muted">Last recovery report: {formatDateTimeIST(review.recovery.evidence_at)}</p>}
        <p className="mdm-muted">A policy report is not proof that this model or firmware blocks reuse after a physical reset. Android 11+ and Google services are prerequisites; actual recovery must be tested on supported company-owned hardware.</p>
        <p>Latest recorded reset test: <Badge tone={resetRecord.tone}>{resetRecord.label}</Badge>
          {resetRecord.testedAt && <> · {formatDateTimeIST(resetRecord.testedAt)}</>}
        </p>
        <p className="mdm-muted">A recorded result is owner-entered historical evidence, not independent confirmation of this device's current reset protection.</p>
        {status.current && !status.supported && <p className="mdm-muted">Current prerequisites or assignment eligibility are not verified.</p>}
      </section>
      <CorporatePermissionCenter capabilities={review.capabilities} released={released} refreshFailed={review.capError} now={now}/>
      </>}
    </>}
  </section>;
}
