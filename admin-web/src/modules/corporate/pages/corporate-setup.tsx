import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  RefreshCw,
  UserPlus,
  Users,
} from "lucide-react";
import {
  AlertBanner,
  Badge,
  Button,
  StatusBadge,
} from "../../../design-system";
import type { connect } from "../../../shared/lib/hosted";

import { COMPANY_ROLES as roles, NOTICE_LABELS as noticeLabels, parseCompanyMembers, parseCompanyNotices,
  parseSetupProgress, parseInventoryExport, type SetupStep as Step, type SetupProgress as Progress, type CompanyNotice, type CompanyMember as Member } from "../lib/company-setup";

const steps = [
  { id: "profile", label: "IT support profile", target: "#company-support" },
  {
    id: "organization",
    label: "Organization structure",
    target: "#company-organization",
  },
  { id: "people", label: "First employee", target: "#company-organization" },
  { id: "assets", label: "First asset", target: "#company-assets" },
  {
    id: "disclosure",
    label: "Device disclosure",
    target: "#company-organization",
  },
] as const;

function csvCell(value: unknown) {
  const raw = String(value ?? "");
  const safe = /^\s*[=+\-@]|^[\t\r\n]/.test(raw) ? "'" + raw : raw;
  return '"' + safe.replaceAll('"', '""') + '"';
}

export function downloadCorporateCsv(rows: unknown[][], filename: string) {
  const url = URL.createObjectURL(
    new Blob([rows.map((row) => row.map(csvCell).join(",")).join("\r\n")], {
      type: "text/csv;charset=utf-8",
    }),
  );
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

type Props = {
  client: NonNullable<ReturnType<typeof connect>>;
  company: string;
  revision: number;
  canManage: boolean;
};

const setupClients = new WeakMap<object, number>();
let nextSetupClient = 0;
export function CompanySetup(props: Props) {
  const [refresh, setRefresh] = useState(0);
  let clientKey=setupClients.get(props.client);
  if(clientKey===undefined){clientKey=++nextSetupClient;setupClients.set(props.client,clientKey);}
  // All old invitations, drafts, directory entries and operation outcomes
  // belong to the old scope and are discarded on any scope/revision change.
  return <ScopedCompanySetup key={JSON.stringify([clientKey,props.company,props.canManage,props.revision,refresh])}
    {...props} refresh={()=>setRefresh(n=>n+1)}/>;
}

function ScopedCompanySetup({client,company,canManage,refresh}: Props & {refresh:()=>void}) {
  const active=useRef(false);
  const inFlight=useRef(false);
  useLayoutEffect(()=>{active.current=true;return()=>{active.current=false;}},[]);
  const [progress,setProgress]=useState<Progress|null>(null);
  const [notices,setNotices]=useState<CompanyNotice[]|null>(null);
  const [setupFailed,setSetupFailed]=useState(false);
  const [noticesFailed,setNoticesFailed]=useState(false);
  const [membersFailed,setMembersFailed]=useState(false);
  const [error,setError]=useState("");
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);
  const [inviteLink,setInviteLink]=useState("");
  const [copiedInvite,setCopiedInvite]=useState(false);
  const [members,setMembers]=useState<Member[]|null>(null);

  useEffect(()=>{
    const controller=new AbortController();
    let current=true;
    if(canManage)void(async()=>{
      try{
        const res=await client.rpc("corporate_onboarding",{p_company:company}).abortSignal(controller.signal);
        if(res.error)throw new Error("Unavailable");
        const data=parseSetupProgress(res.data);
        if(current)setProgress(data);
      }catch{if(current)setSetupFailed(true);}
    })();
    void(async()=>{
      try{
        const res=await client.rpc("corporate_workspace_notices",{p_company:company}).abortSignal(controller.signal);
        if(res.error)throw new Error("Unavailable");
        const data=parseCompanyNotices(res.data);
        if(current)setNotices(data);
      }catch{if(current)setNoticesFailed(true);}
    })();
    return()=>{current=false;controller.abort();};
  },[client,company,canManage]);

  useEffect(()=>{
    if(!progress?.membership_manage){setMembers(null);setInviteLink("");setMembersFailed(false);return;}
    const controller=new AbortController();
    let current=true;
    void(async()=>{
      try{
        const result=await client.rpc("corporate_list_company_members",{p_company:company}).abortSignal(controller.signal);
        if(result.error)throw new Error("Unavailable");
        const data=parseCompanyMembers(result.data);
        if(current)setMembers(data);
      }catch{if(current){setMembersFailed(true);setMembers(null);}}
    })();
    return()=>{current=false;controller.abort();};
  },[client,company,progress?.membership_manage]);

  async function perform(operation:()=>Promise<void>,failure:string){
    if(!active.current||inFlight.current||!canManage)return;
    inFlight.current=true;setBusy(true);setError("");setMessage("");
    try{await operation();}
    catch{if(active.current)setError(failure);}
    finally{inFlight.current=false;if(active.current)setBusy(false);}
  }

  function saveStep(step: Step | "review", complete = false) {
    return perform(async () => {
      const result = await client.rpc("corporate_save_onboarding", {
        p_company: company,
        p_step: step,
        p_complete: complete,
      });
      if (result.error) throw result.error;
      if(!active.current)return;
      setProgress(parseSetupProgress(result.data));
      if (complete) {
        setMessage("Company setup completed.");
      } else {
        const target = steps.find((item) => item.id === step)?.target;
        if (target) {
          document.querySelector(target)?.scrollIntoView({ block: "start" });
        }
      }
    }, "Could not save setup progress.");
  }

  function downloadReport() {
    return perform(async () => {
      const result = await client.rpc("corporate_operations_report", {
        p_company: company,
      });
      if (result.error) throw result.error;
      if (!active.current) return;
      const entries=parseInventoryExport(result.data);
      const rows = [
        ["Asset tag", "Device", "Branch", "Assigned", "Enrollment"],
        ...entries,
      ];
      downloadCorporateCsv(rows, "safety-guard-device-inventory.csv");
      if(entries.length===1000)setMessage("Export contains the first 1,000 assets; additional assets may exist.");
    }, "Could not export the asset report. Check your permissions.");
  }

  async function copyInvite() {
    if (!active.current || !progress?.membership_manage || !members || !inviteLink) return;
    try {
      await navigator.clipboard.writeText(inviteLink);
      if(!active.current)return;
      setCopiedInvite(true);
      setMessage("Invitation link copied to clipboard.");
      window.setTimeout(() => setCopiedInvite(false), 1800);
    } catch {
      setMessage("Select and copy the invitation link manually.");
    }
  }

  if (!canManage && notices?.length === 0) return null;

  const completedCount = progress
    ? steps.filter((s) => progress[s.id]).length
    : 0;

  return (
    <section className="panel corp-card">
      <div className="corp-card-head">
        <div>
          <h2>Company setup &amp; administration</h2>
          <p className="ds-caption">
            Onboarding checklist, operational alerts, administrator roles, and inventory exports.
          </p>
        </div>
        <Button variant="outline" size="sm" disabled={busy} leftIcon={<RefreshCw size={14} />} onClick={refresh}>Refresh setup</Button>
        {canManage && progress && (
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            leftIcon={<Download size={14} />}
            onClick={() => void downloadReport()}
          >
            Export inventory CSV (up to 1,000 assets)
          </Button>
        )}
      </div>

      {error && <AlertBanner tone="danger">{error}</AlertBanner>}
      {message && <AlertBanner tone="success">{message}</AlertBanner>}

      {noticesFailed ? <AlertBanner tone="danger">Operational notices unavailable. Refresh to retry.</AlertBanner> : notices===null ? <p role="status" className="ds-caption">Loading operational notices…</p> : notices.length===0 ? <p className="ds-caption">No current operational notices.</p> : null}
      {canManage && (setupFailed ? <AlertBanner tone="danger">Company setup unavailable. Refresh to retry.</AlertBanner> : progress===null ? <p role="status" className="ds-caption">Loading setup checklist…</p> : null)}
      {notices && notices.length > 0 && (
        <div className="u-stack-sm">
          {notices.map((notice) => (
            <AlertBanner
              key={notice.kind}
              tone={
                notice.kind === "credential_attention" ||
                  notice.kind === "licenses_expiring"
                  ? "warning"
                  : "info"
              }
              title={`${noticeLabels[notice.kind] ?? notice.kind} (${notice.item_count})`}
            >
              {notice.kind === "support_open"
                ? "Oldest update"
                : "Earliest expiry"}
              : {new Date(notice.earliest).toLocaleString("en-IN")}
            </AlertBanner>
          ))}
        </div>
      )}

      {progress && !progress.completed_at && (
        <div className="corp-subcard">
          <div className="u-flex-between">
            <h3>
              <CheckCircle2 size={15} aria-hidden="true" /> Onboarding checklist
            </h3>
            <Badge tone={completedCount === steps.length ? "success" : "info"}>
              {completedCount} of {steps.length} complete
            </Badge>
          </div>
          <ol className="corp-checklist">
            {steps.map((step) => {
              const done = progress[step.id];
              const isCurrent = progress.step === step.id;
              return (
                <li
                  key={step.id}
                  className={
                    done
                      ? "corp-checklist-item is-done"
                      : isCurrent
                        ? "corp-checklist-item is-current"
                        : "corp-checklist-item"
                  }
                >
                  <button
                    type="button"
                    className="corp-checklist-btn"
                    disabled={busy}
                    aria-current={isCurrent ? "step" : undefined}
                    onClick={() => void saveStep(step.id)}
                  >
                    <span className="corp-checklist-dot" aria-hidden="true">
                      {done && <Check size={12} />}
                    </span>
                    <span>{step.label}</span>
                  </button>
                  <Badge tone={done ? "success" : "neutral"}>
                    {done ? "Complete" : "Pending"}
                  </Badge>
                </li>
              );
            })}
          </ol>
          <div className="ds-form-actions">
            <Button
              variant="primary"
              size="sm"
              loading={busy}
              disabled={!steps.every((step) => progress[step.id])}
              onClick={() => void saveStep("review", true)}
            >
              Complete setup
            </Button>
          </div>
        </div>
      )}

      {progress?.membership_manage && membersFailed && <AlertBanner tone="danger">Company member directory unavailable. Refresh to retry.</AlertBanner>}
      {progress?.membership_manage && !membersFailed && members===null && <p role="status" className="ds-caption">Loading company administrators…</p>}
      {progress?.membership_manage && members!==null && (
        <>
          <form
            className="corp-subcard"
            onSubmit={(event) => {
              event.preventDefault();
              const data = new FormData(event.currentTarget);
              void perform(async () => {
                setInviteLink("");
                const result = await client.rpc("corporate_invite_member", {
                  p_company: company,
                  p_email: data.get("email"),
                  p_role: data.get("role"),
                });
                if (result.error) throw result.error;
                if (!active.current) return;
                if (typeof result.data !== "string" || !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(result.data)) throw new Error("Invalid invitation response");
                const invitation = new URL(location.pathname, location.origin);
                invitation.searchParams.set("company", "workspace");
                invitation.searchParams.set("invite", result.data);
                setInviteLink(invitation.toString());
              }, "Could not create the invitation.");
            }}
          >
            <h3>
              <UserPlus size={15} aria-hidden="true" /> Invite a company
              administrator
            </h3>
            <div className="sa-inline-form">
              <label className="sa-field-reason">
                Work email
                <input
                  className="ds-input"
                  type="email"
                  name="email"
                  maxLength={254}
                  placeholder="admin@company.com"
                  required
                />
              </label>
              <label className="sa-field-reason">
                Role
                <select className="ds-select" name="role">
                  {roles.map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <Button type="submit" variant="primary" size="sm" loading={busy}>
                Create invitation link
              </Button>
            </div>

            {inviteLink && (
              <div className="qr-credential-box">
                <div className="qr-credential-head">
                  <span>Share with the invited administrator</span>
                  <Button
                    variant="link"
                    size="sm"
                    leftIcon={
                      copiedInvite ? <Check size={13} /> : <Copy size={13} />
                    }
                    onClick={() => void copyInvite()}
                  >
                    {copiedInvite ? "Copied" : "Copy link"}
                  </Button>
                </div>
                <input
                  className="ds-input ds-mono"
                  value={inviteLink}
                  readOnly
                  onFocus={(event) => event.target.select()}
                />
              </div>
            )}
          </form>

          <p className="ds-caption">Showing up to 100 company administrators.</p>
          {members.length === 0 && <p className="ds-caption">No company administrators returned.</p>}
          {members.length > 0 && (
            <div className="corp-subcard">
              <h3>
                <Users size={15} aria-hidden="true" /> Company administrators (
                {members.length})
              </h3>
              <div className="u-stack-sm">
                {members.map((member) =>
                  member.role === "company_owner" ? (
                    <div key={member.actor_id} className="corp-member-row">
                      <strong>{member.email}</strong>
                      <Badge tone="info">Company owner</Badge>
                    </div>
                  ) : (
                    <form
                      key={member.actor_id}
                      className="corp-member-row"
                      onSubmit={(event) => {
                        event.preventDefault();
                        const fields = new FormData(event.currentTarget);
                        const revoke =
                          (
                            event.nativeEvent as SubmitEvent
                          ).submitter?.getAttribute("value") === "revoke";
                        void perform(async () => {
                          const result = await client.rpc(
                            "corporate_change_company_member",
                            {
                              p_company: company,
                              p_member: member.actor_id,
                              p_role: fields.get("role"),
                              p_revoke: revoke,
                            },
                          );
                          if (result.error) throw result.error;
                          if(!active.current)return;
                          // Confirm the authoritative directory rather than assuming a role change.
                          setMembers(null);setInviteLink("");setMembersFailed(false);
                          try{
                            const refreshed=await client.rpc("corporate_list_company_members",{p_company:company});
                            if(!active.current)return;
                            if(refreshed.error)throw refreshed.error;
                            setMembers(parseCompanyMembers(refreshed.data));
                          }catch{
                            if(active.current){setMembersFailed(true);setError("Role saved, but directory refresh failed. Refresh setup to verify.");}
                            return;
                          }
                          setMessage(
                            revoke
                              ? "Company access revoked."
                              : "Company role saved.",
                          );
                        }, "Could not update the company role.");
                      }}
                    >
                      <div className="corp-member-identity">
                        <strong>{member.email}</strong>
                        <StatusBadge
                          status={member.revoked ? "Suspended" : "Active"}
                          label={member.revoked ? "Revoked" : "Active"}
                        />
                      </div>
                      <div className="corp-member-controls">
                        <select
                          className="ds-select ds-select-sm"
                          aria-label={`Role for ${member.email}`}
                          name="role"
                          defaultValue={member.role}
                        >
                          {roles.map(([value, label]) => (
                            <option key={value} value={value}>
                              {label}
                            </option>
                          ))}
                        </select>
                        <Button
                          type="submit"
                          variant="outline"
                          size="sm"
                          value="save"
                          disabled={busy}
                        >
                          {member.revoked ? "Restore access" : "Save role"}
                        </Button>
                        {!member.revoked && (
                          <Button
                            type="submit"
                            variant="danger"
                            size="sm"
                            value="revoke"
                            disabled={busy}
                          >
                            Revoke
                          </Button>
                        )}
                      </div>
                    </form>
                  ),
                )}
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}