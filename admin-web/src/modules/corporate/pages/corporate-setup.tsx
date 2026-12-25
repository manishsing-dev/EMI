import { useEffect, useState } from "react";
import type { connect } from "../../../shared/lib/hosted";

const noticeLabels: Record<string,string> = {
  licenses_expiring: "License allocations expiring in 30 days",
  credential_attention: "Device credentials expired or due in 7 days",
  reservations: "Active enrollment reservations",
  support_open: "Open support cases",
};
const steps = [
  { id: "profile", label: "IT support profile", target: "#company-support" },
  { id: "organization", label: "Organization structure", target: "#company-organization" },
  { id: "people", label: "First employee", target: "#company-organization" },
  { id: "assets", label: "First asset", target: "#company-assets" },
  { id: "disclosure", label: "Device disclosure", target: "#company-organization" },
] as const;
type Step = typeof steps[number]["id"];
type Progress = Record<Step, boolean> & { step: Step | "review"; completed_at: string | null; membership_manage: boolean };
const roles = [
  ["company_admin", "Company administrator"], ["it_admin", "IT administrator"],
  ["hr_manager", "HR manager"], ["asset_manager", "Asset manager"],
  ["auditor", "Auditor"], ["viewer", "Viewer"],
];
type Member = { actor_id: string; email: string; role: string; revoked: boolean };

function csvCell(value: unknown) {
  const raw = String(value ?? "");
  const safe = /^\s*[=+\-@]|^[\t\r\n]/.test(raw) ? "'" + raw : raw;
  return '"' + safe.replaceAll('"', '""') + '"';
}

export function downloadCorporateCsv(rows: unknown[][], filename: string) {
  const url = URL.createObjectURL(new Blob([rows.map(row => row.map(csvCell).join(",")).join("\r\n")],
    { type: "text/csv;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function CompanySetup({ client, company, revision, canManage }: {
  client: NonNullable<ReturnType<typeof connect>>;
  company: string;
  revision: number;
  canManage: boolean;
}) {
  const [progress, setProgress] = useState<Progress | null>(null);
  const [notices, setNotices] = useState<{kind: string; item_count: number; earliest: string}[]>([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [inviteLink, setInviteLink] = useState("");
  const [members, setMembers] = useState<Member[]>([]);
  useEffect(() => {
    let current = true;
    void (async () => {
      const [setup, alerts] = await Promise.all([
        canManage ? client.rpc("corporate_onboarding", { p_company: company }) : { error: null, data: null },
        client.rpc("corporate_workspace_notices", { p_company: company }),
      ]);
      if (!current) return;
      if (!setup.error) setProgress(setup.data);
      if (!alerts.error) setNotices(alerts.data);
    })();
    return () => { current = false; };
  }, [client, company, revision, canManage]);

  useEffect(() => {
    if (!progress?.membership_manage) return;
    let current = true;
    void (async () => {
      const result = await client.rpc("corporate_list_company_members", { p_company: company });
      if (current && !result.error) setMembers(result.data);
    })();
    return () => { current = false; };
  }, [client, company, progress?.membership_manage]);

  async function perform(operation: () => Promise<void>, failure: string) {
    setBusy(true);
    setError("");
    setMessage("");
    try { await operation(); }
    catch { setError(failure); }
    finally { setBusy(false); }
  }

  function saveStep(step: Step | "review", complete = false) {
    return perform(async () => {
      const result = await client.rpc("corporate_save_onboarding", {
        p_company: company, p_step: step, p_complete: complete,
      });
      if (result.error) throw result.error;
      setProgress(result.data);
      if (complete) {
        setMessage("Company setup completed.");
      } else {
        const target = steps.find(item => item.id === step)?.target;
        if (target) document.querySelector(target)?.scrollIntoView({ block: "start" });
      }
    }, "Could not save setup progress.");
  }

  function downloadReport() {
    return perform(async () => {
      const result = await client.rpc("corporate_operations_report", { p_company: company });
      if (result.error) throw result.error;
      const rows = [["Asset tag", "Device", "Branch", "Assigned", "Enrollment"],
        ...result.data.map((asset: {asset_tag: string; device_name: string; branch_name: string; assigned: boolean; enrollment_state: string}) =>
          [asset.asset_tag, asset.device_name, asset.branch_name, asset.assigned, asset.enrollment_state])];
      downloadCorporateCsv(rows, "safety-guard-device-inventory.csv");
    }, "Could not export the asset report. Check your permissions.");
  }

  if (!canManage && !notices.length) return null;
  return <section className="panel">
    {error && <p role="alert">{error}</p>}
    {message && <p role="status">{message}</p>}
    {progress && !progress.completed_at && <>
      <h2>Company setup</h2>
      <ol>{steps.map(step => <li key={step.id}>
        <button type="button" disabled={busy} aria-current={progress.step === step.id ? "step" : undefined}
          onClick={() => void saveStep(step.id)}>{step.label}</button>{" "}
        <span>{progress[step.id] ? "Complete" : "Pending"}</span>
      </li>)}</ol>
      <button disabled={busy || !steps.every(step => progress[step.id])}
        onClick={() => void saveStep("review", true)}>Complete setup</button>
    </>}
    {notices.map(notice => <p key={notice.kind} role="status">
      {noticeLabels[notice.kind]} · {notice.item_count} · {notice.kind === "support_open" ? "Oldest update" : "Earliest expiry"} {new Date(notice.earliest).toLocaleString()}
    </p>)}
    {progress?.membership_manage && <>
    <form onSubmit={event => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      void perform(async () => {
        setInviteLink("");
        const result = await client.rpc("corporate_invite_member", {
          p_company: company, p_email: data.get("email"), p_role: data.get("role"),
        });
        if (result.error) throw result.error;
        const invitation = new URL(location.pathname, location.origin);
        invitation.searchParams.set("company", "workspace");
        invitation.searchParams.set("invite", result.data);
        setInviteLink(invitation.toString());
      }, "Could not create the invitation.");
    }}>
      <h2>Invite a company administrator</h2>
      <label>Work email <input type="email" name="email" maxLength={254} required /></label>
      <label>Role <select name="role">
        {roles.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></label>
      <button disabled={busy}>Create invitation link</button>
      {inviteLink && <label>Share with the invited person <input value={inviteLink} readOnly onFocus={event => event.target.select()} /></label>}
    </form>
    {!!members.length && <h2>Company administrators</h2>}
    {members.map(member => member.role === "company_owner" ? <p key={member.actor_id}>{member.email} · Company owner</p> :
      <form key={member.actor_id} onSubmit={event => {
        event.preventDefault();
        const fields = new FormData(event.currentTarget);
        const revoke = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "revoke";
        void perform(async () => {
          const result = await client.rpc("corporate_change_company_member", {
            p_company: company, p_member: member.actor_id, p_role: fields.get("role"), p_revoke: revoke,
          });
          if (result.error) throw result.error;
          setMembers(prev => prev.map(item => item.actor_id === member.actor_id
            ? { ...item, role: revoke ? item.role : String(fields.get("role")), revoked: revoke } : item));
          setMessage(revoke ? "Company access revoked." : "Company role saved.");
        }, "Could not update the company role.");
      }}>
        <label>{member.email}{member.revoked ? " (revoked)" : ""}
          <select name="role" defaultValue={member.role}>
            {roles.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <button value="save" disabled={busy}>{member.revoked ? "Restore company access" : "Save role"}</button>
        {!member.revoked && <button value="revoke" disabled={busy}>Revoke company access</button>}
      </form>)}
    </>}
    {canManage && <button disabled={busy} onClick={() => void downloadReport()}>Export inventory CSV (up to 1,000 assets)</button>}
  </section>;
}
