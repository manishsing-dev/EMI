import { useEffect, useState } from "react";
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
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

const noticeLabels: Record<string, string> = {
  licenses_expiring: "License allocations expiring in 30 days",
  credential_attention: "Device credentials expired or due in 7 days",
  reservations: "Active enrollment reservations",
  support_open: "Open support cases",
};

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

type Step = (typeof steps)[number]["id"];
type Progress = Record<Step, boolean> & {
  step: Step | "review";
  completed_at: string | null;
  membership_manage: boolean;
};

const roles = [
  ["company_admin", "Company administrator"],
  ["it_admin", "IT administrator"],
  ["hr_manager", "HR manager"],
  ["asset_manager", "Asset manager"],
  ["auditor", "Auditor"],
  ["viewer", "Viewer"],
];

type Member = {
  actor_id: string;
  email: string;
  role: string;
  revoked: boolean;
};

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

export function CompanySetup({
  client,
  company,
  revision,
  canManage,
}: {
  client: NonNullable<ReturnType<typeof connect>>;
  company: string;
  revision: number;
  canManage: boolean;
}) {
  const [progress, setProgress] = useState<Progress | null>(null);
  const [notices, setNotices] = useState<
    { kind: string; item_count: number; earliest: string }[]
  >([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [inviteLink, setInviteLink] = useState("");
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [members, setMembers] = useState<Member[]>([]);

  useEffect(() => {
    let current = true;
    void (async () => {
      const [setup, alerts] = await Promise.all([
        canManage
          ? client.rpc("corporate_onboarding", { p_company: company })
          : { error: null, data: null },
        client.rpc("corporate_workspace_notices", { p_company: company }),
      ]);
      if (!current) return;
      if (!setup.error) setProgress(setup.data);
      if (!alerts.error) setNotices(alerts.data);
    })();
    return () => {
      current = false;
    };
  }, [client, company, revision, canManage]);

  useEffect(() => {
    if (!progress?.membership_manage) return;
    let current = true;
    void (async () => {
      const result = await client.rpc("corporate_list_company_members", {
        p_company: company,
      });
      if (current && !result.error) setMembers(result.data);
    })();
    return () => {
      current = false;
    };
  }, [client, company, progress?.membership_manage]);

  async function perform(operation: () => Promise<void>, failure: string) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await operation();
    } catch {
      setError(failure);
    } finally {
      setBusy(false);
    }
  }

  function saveStep(step: Step | "review", complete = false) {
    return perform(async () => {
      const result = await client.rpc("corporate_save_onboarding", {
        p_company: company,
        p_step: step,
        p_complete: complete,
      });
      if (result.error) throw result.error;
      setProgress(result.data);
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
      const rows = [
        ["Asset tag", "Device", "Branch", "Assigned", "Enrollment"],
        ...result.data.map(
          (asset: {
            asset_tag: string;
            device_name: string;
            branch_name: string;
            assigned: boolean;
            enrollment_state: string;
          }) => [
              asset.asset_tag,
              asset.device_name,
              asset.branch_name,
              asset.assigned,
              asset.enrollment_state,
            ],
        ),
      ];
      downloadCorporateCsv(rows, "safety-guard-device-inventory.csv");
    }, "Could not export the asset report. Check your permissions.");
  }

  async function copyInvite() {
    if (!inviteLink) return;
    try {
      await navigator.clipboard.writeText(inviteLink);
      setCopiedInvite(true);
      setMessage("Invitation link copied to clipboard.");
      window.setTimeout(() => setCopiedInvite(false), 1800);
    } catch {
      setMessage("Select and copy the invitation link manually.");
    }
  }

  if (!canManage && !notices.length) return null;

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
        {canManage && (
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            leftIcon={<Download size={14} />}
            onClick={() => void downloadReport()}
          >
            Export inventory CSV
          </Button>
        )}
      </div>

      {error && <AlertBanner tone="danger">{error}</AlertBanner>}
      {message && <AlertBanner tone="success">{message}</AlertBanner>}

      {notices.length > 0 && (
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

      {progress?.membership_manage && (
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
                          setMembers((prev) =>
                            prev.map((item) =>
                              item.actor_id === member.actor_id
                                ? {
                                  ...item,
                                  role: revoke
                                    ? item.role
                                    : String(fields.get("role")),
                                  revoked: revoke,
                                }
                                : item,
                            ),
                          );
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