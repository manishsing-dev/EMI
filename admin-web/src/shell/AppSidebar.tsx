import { useMemo } from "react";
import { ChevronRight, ShieldCheck, Store, UserCheck } from "lucide-react";
import { useAuth } from "../modules/auth/AuthContext";
import { isNavItemAllowed, NAV_ITEMS } from "../modules/auth/routeResolver";
import type { AccessContext, CanonicalOrgRole, NavItemSpec } from "../modules/auth/types";
import type { Workspace } from "../shared/types/model";
import { formatDisplayName, icons, initials } from "./constants";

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

function buildDemoContext(workspace: Workspace): AccessContext {
  const canonicalRole: CanonicalOrgRole =
    workspace.role === "owner"
      ? "company_owner"
      : workspace.role === "cashier"
        ? "accountant"
        : "asset_manager";
  return {
    user_id: "demo-user",
    email: workspace.user || "demo@emiguard.local",
    full_name: workspace.user || "Demo Owner",
    account_status: "active",
    platform_role: null,
    is_platform_owner: false,
    is_super_admin: false,
    organization_id: workspace.shop,
    organization_role: canonicalRole,
    legacy_role: workspace.role,
    organizations: [
      {
        organization_id: workspace.shop,
        organization_name: workspace.name,
        branches: workspace.branches,
        management_mode: "corporate_mdm",
        role: canonicalRole,
        legacy_role: workspace.role,
        status: "active",
        product_entitlements: {
          salesteam_enabled: true,
          safety_guard_enabled: Boolean(workspace.compliance),
          family_guard_deferred: true,
        },
      },
    ],
    permissions: [],
    pending_application: null,
    requires_mfa: false,
    mfa_verified: true,
    default_route: "/dashboard",
  };
}

export function AppSidebar({
  menu,
  page,
  workspace,
  owner,
  role,
  inventoryIntegrationEnabled,
  go,
  onOpenStaffBranches,
  onCloseMenu,
}: AppSidebarProps) {
  const { signOut } = workspace;
  const auth = useAuth();
  const displayName = formatDisplayName(workspace.user);

  const effectiveCtx = useMemo(() => {
    if (import.meta.env.MODE === "demo" && !signOut) {
      return buildDemoContext(workspace);
    }
    return auth.accessContext;
  }, [auth.accessContext, signOut, workspace]);

  const filterOpts = {
    inventoryIntegrationEnabled,
    hasCompliance: Boolean(owner && workspace.compliance),
    hasPush: Boolean(workspace.push),
    hasShift: Boolean(workspace.shift),
    isDev: import.meta.env.DEV,
  };

  const renderNavItem = (item: NavItemSpec) => {
    if (!isNavItemAllowed(item, effectiveCtx, filterOpts)) return null;
    const Icon = icons[item.pageIndex];
    const tourAttr =
      item.pageIndex === 0
        ? "nav-dashboard"
        : item.pageIndex === 10
          ? "nav-compatibility"
          : item.pageIndex === 11
            ? "nav-learning"
            : undefined;
    return (
      <button
        key={`${item.pageIndex}-${item.label}`}
        type="button"
        data-tour={tourAttr}
        aria-current={page === item.pageIndex ? "page" : undefined}
        className={page === item.pageIndex ? "active" : ""}
        onClick={() => go(item.pageIndex)}
      >
        <Icon aria-hidden="true" />
        <span>{item.label}</span>
      </button>
    );
  };

  const coreLinks = NAV_ITEMS.filter((i) => i.group === "workspace").map(renderNavItem).filter(Boolean);
  const opsLinks = NAV_ITEMS.filter((i) => i.group === "finance").map(renderNavItem).filter(Boolean);
  const adminLinks = NAV_ITEMS.filter((i) => i.group === "administration").map(renderNavItem).filter(Boolean);
  const secondaryItems = NAV_ITEMS.filter((i) => i.group === "secondary");
  const secondaryLinks = secondaryItems.map(renderNavItem).filter(Boolean);
  const openSecondary = secondaryItems.some((i) => i.pageIndex === page);

  return (
    <>
      {menu && (
        <button
          type="button"
          className="shade"
          aria-label="Close navigation"
          onClick={onCloseMenu}
        />
      )}
      <aside className={menu ? "visible" : ""}>
        <div className="brand">
          <ShieldCheck aria-hidden="true" />
          Safety<span>Guard</span>
        </div>
        <div className="shop">
          <Store aria-hidden="true" />
          <div>
            {workspace.name}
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
            <details className="secondary-nav" open={openSecondary || undefined}>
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
            <small>{role}</small>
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
