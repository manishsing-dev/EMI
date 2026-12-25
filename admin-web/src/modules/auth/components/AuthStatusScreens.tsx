import { ArrowRight, Ban, Clock3, LogOut, RefreshCw, ShieldAlert, Store } from "lucide-react";
import type { BranchChoice } from "../../branches/pages/branches";
import type { AccessContext, OrganizationSummary } from "../types";

export function AccessDeniedView({
  message,
  reason,
  actionLabel,
  onAction,
  onSignOut,
}: {
  message: string;
  reason?: string | null;
  actionLabel?: string;
  onAction?: () => void;
  onSignOut: () => void;
}) {
  return (
    <>
      <p role="alert">
        <Ban size={16} aria-hidden="true" style={{ verticalAlign: "middle", marginRight: 6 }} />
        {message}
      </p>
      {reason && (
        <p>
          <strong>Reason:</strong> {reason}
        </p>
      )}
      {actionLabel && onAction && (
        <button type="button" className="primary" onClick={onAction}>
          {actionLabel}
        </button>
      )}
      <button type="button" className="outline" onClick={onSignOut}>
        <LogOut size={15} aria-hidden="true" /> Sign out
      </button>
    </>
  );
}

export function PendingApprovalView({
  context,
  onRefresh,
  onOpenApply,
  onSignOut,
}: {
  context: AccessContext;
  onRefresh: () => void;
  onOpenApply: () => void;
  onSignOut: () => void;
}) {
  const app = context.pending_application;
  return (
    <>
      <p role="status">
        <Clock3 size={16} aria-hidden="true" style={{ verticalAlign: "middle", marginRight: 6 }} />
        Your company application{" "}
        {app ? <strong>{app.display_name}</strong> : null} is currently{" "}
        <strong>{app?.state?.replace(/_/g, " ") || "pending review"}</strong>.
      </p>
      <p>
        Workspace access activates automatically once a Platform Administrator approves your
        application and assigns your company license.
      </p>
      <button type="button" className="primary" onClick={onRefresh}>
        <RefreshCw size={15} aria-hidden="true" /> Check approval status
      </button>
      <button type="button" className="outline" onClick={onOpenApply}>
        View application
      </button>
      <button type="button" className="outline" onClick={onSignOut}>
        Sign out
      </button>
    </>
  );
}

export function OnboardingView({
  email,
  userId,
  onRegisterCompany,
  onRefresh,
  onSignOut,
}: {
  email: string;
  userId: string;
  onRegisterCompany: () => void;
  onRefresh: () => void;
  onSignOut: () => void;
}) {
  return (
    <>
      <p>
        No active organization membership is linked to <strong>{email}</strong> yet. Submit a
        company registration application or ask a company administrator to invite your user ID:{" "}
        <code className="u-wrap">{userId}</code>.
      </p>
      <button type="button" className="primary" onClick={onRegisterCompany}>
        Register your company
      </button>
      <button type="button" className="outline" onClick={onRefresh}>
        <RefreshCw size={15} aria-hidden="true" /> Refresh access
      </button>
      <button type="button" className="outline" onClick={onSignOut}>
        Sign out
      </button>
    </>
  );
}

export function SelectOrganizationView({
  isSuperAdmin,
  organizations,
  branches,
  onOpenSuperAdmin,
  onSelectOrganization,
  onSelectBranch,
  onSignOut,
}: {
  isSuperAdmin: boolean;
  organizations: OrganizationSummary[];
  branches: BranchChoice[];
  onOpenSuperAdmin: () => void;
  onSelectOrganization: (org: OrganizationSummary) => void;
  onSelectBranch: (branch: BranchChoice) => void;
  onSignOut: () => void;
}) {
  return (
    <>
      {isSuperAdmin && (
        <button type="button" className="primary" onClick={onOpenSuperAdmin}>
          Super Admin Console
        </button>
      )}
      {branches.map((b) => (
        <button key={`${b.shop}-${b.branch}`} type="button" className="outline" onClick={() => onSelectBranch(b)}>
          {b.name} · {b.branch} · {b.job}
        </button>
      ))}
      {organizations.map((org) => (
        <button
          key={org.organization_id}
          type="button"
          className="outline"
          onClick={() => onSelectOrganization(org)}
        >
          <Store />
          {org.organization_name} · {org.role.replace(/_/g, " ")}
          <ArrowRight />
        </button>
      ))}
      <button type="button" className="link" onClick={onSignOut}>
        Sign out
      </button>
    </>
  );
}

export function ErrorView({
  message,
  onRetry,
  onSignOut,
}: {
  message: string;
  onRetry: () => void;
  onSignOut: () => void;
}) {
  return (
    <>
      <p role="alert">
        <ShieldAlert size={16} aria-hidden="true" style={{ verticalAlign: "middle", marginRight: 6 }} />
        {message}
      </p>
      <button type="button" className="primary" onClick={onRetry}>
        Retry
      </button>
      <button type="button" className="outline" onClick={onSignOut}>
        Sign out
      </button>
    </>
  );
}
