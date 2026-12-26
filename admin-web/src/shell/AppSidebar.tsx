import { ChevronRight, ShieldCheck, Store, UserCheck, X } from "lucide-react";
import { useEffect, useRef } from "react";
import type { Workspace } from "../shared/types/model";
import { formatDisplayName, formatTitleCase, icons, initials, pages } from "./constants";

interface AppSidebarProps {
  menu: boolean;
  page: number;
  workspace: Workspace;
  owner: boolean;
  clerk: boolean;
  role: string;
  inventoryIntegrationEnabled: boolean;
  platformAdminChecked: boolean;
  isPlatformAdmin: boolean;
  go: (i: number) => void;
  onOpenStaffBranches: () => void;
  onCloseMenu: () => void;
}

const CORE_INDICES = [0, 3, 1, 2, 8] as const;
const OPERATIONS_INDICES = [4, 12, 6] as const;
const ADMIN_INDICES = [7, 17] as const;
// Standalone Guarantors module (index 9) removed — guarantors live inside Sales & Customers
const SECONDARY_INDICES = [5, 10, 11, 13, 14, 16] as const;

export function AppSidebar({
  menu,
  page,
  workspace,
  owner,
  clerk,
  role,
  inventoryIntegrationEnabled,
  platformAdminChecked,
  isPlatformAdmin,
  go,
  onOpenStaffBranches,
  onCloseMenu,
}: AppSidebarProps) {
  const { signOut } = workspace;
  const displayName = formatDisplayName(workspace.user);
  const workspaceLabel = formatTitleCase(workspace.name);
  const roleLabel = formatTitleCase(role);
  const closeButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!menu) return;
    const trigger = document.activeElement;
    closeButton.current?.focus();
    return () => {
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus();
    };
  }, [menu]);

  const canShow = (i: number) => {
    if (i === 2 && !inventoryIntegrationEnabled) return false;
    if (i === 16 && !import.meta.env.DEV) return false;
    if (i === 17 && (!platformAdminChecked || !isPlatformAdmin)) return false;
    if (i === 14 && (!owner || !workspace.compliance)) return false;
    if (i === 13 && !workspace.push) return false;
    if (i === 12 && !workspace.shift) return false;
    if (clerk && i !== 2 && i !== 7 && i !== 11) return false;
    return true;
  };

  const renderLink = (i: number) => {
    if (!canShow(i)) return null;
    const Icon = icons[i];
    const label =
      i === 0 ? "Overview" : i === 17 ? "Super Admin" : pages[i];
    const tourAttr =
      i === 0
        ? "nav-dashboard"
        : i === 10
          ? "nav-compatibility"
          : i === 11
            ? "nav-learning"
            : undefined;
    return (
      <button
        key={pages[i]}
        type="button"
        data-tour={tourAttr}
        aria-current={page === i ? "page" : undefined}
        className={page === i ? "active" : ""}
        onClick={() => go(i)}
      >
        <Icon aria-hidden="true" />
        <span>{label}</span>
      </button>
    );
  };

  const coreLinks = CORE_INDICES.map(renderLink).filter(Boolean);
  const opsLinks = OPERATIONS_INDICES.map(renderLink).filter(Boolean);
  const adminLinks = ADMIN_INDICES.map(renderLink).filter(Boolean);
  const secondaryLinks = SECONDARY_INDICES.map(renderLink).filter(Boolean);

  return (
    <>
      {menu && (
        <button
          type="button"
          className="shade"
          aria-label="Close navigation"
          tabIndex={-1}
          onClick={onCloseMenu}
        />
      )}
      <aside className={menu ? "visible" : ""} id="workspace-sidebar" aria-label="Workspace sidebar">
        <div className="brand">
          <ShieldCheck aria-hidden="true" />
          <span>EMIGuard</span>
          {menu && <button ref={closeButton} className="workspace-menu-close" type="button" aria-label="Close workspace menu" onClick={onCloseMenu}><X size={18} aria-hidden="true" /></button>}
        </div>
        <div className="shop">
          <Store aria-hidden="true" />
          <div>
            {workspaceLabel}
            <small>{signOut ? "Staff workspace" : "Ahmedabad, IN"}</small>
          </div>
        </div>
        <nav aria-label="Primary navigation">
          {coreLinks.length > 0 && (
            <div className="sidebar-nav-group">
              <span className="sidebar-nav-label">Workspace</span>
              {coreLinks}
            </div>
          )}
          {opsLinks.length > 0 && (
            <div className="sidebar-nav-group">
              <span className="sidebar-nav-label">Finance</span>
              {opsLinks}
            </div>
          )}
          {(adminLinks.length > 0 || owner) && (
            <div className="sidebar-nav-group">
              <span className="sidebar-nav-label">Administration</span>
              {adminLinks}
              {owner && (
                <button type="button" onClick={onOpenStaffBranches}>
                  <UserCheck aria-hidden="true" />
                  <span>Staff &amp; Branches</span>
                </button>
              )}
            </div>
          )}
          {secondaryLinks.length > 0 && (
            <details
              className="secondary-nav"
              open={SECONDARY_INDICES.includes(page as (typeof SECONDARY_INDICES)[number]) || undefined}
            >
              <summary>More tools</summary>
              <div className="sidebar-nav-group">{secondaryLinks}</div>
            </details>
          )}
        </nav>
        {!signOut && <div className="simulation">Local demo workspace</div>}
        <button type="button" className="profile" onClick={() => go(7)}>
          <span className="avatar" aria-hidden="true">
            {initials(workspace.user)}
          </span>
          <div title={workspace.user}>
            {displayName}
            <small>{roleLabel}</small>
          </div>
          <ChevronRight aria-hidden="true" />
        </button>
        {signOut && (
          <button type="button" className="outline u-signout-btn" onClick={signOut}>
            Sign out
          </button>
        )}
      </aside>
    </>
  );
}
