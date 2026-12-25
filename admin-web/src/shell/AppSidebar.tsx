import { Fragment } from "react";
import { ChevronRight, ShieldCheck, Store, UserCheck } from "lucide-react";
import type { Workspace } from "../shared/types/model";
import { icons, initials, pages } from "./constants";

interface AppSidebarProps {
  menu: boolean;
  page: number;
  workspace: Workspace;
  owner: boolean;
  clerk: boolean;
  role: string;
  platformAdminChecked: boolean;
  isPlatformAdmin: boolean;
  go: (i: number) => void;
  onOpenStaffBranches: () => void;
  onCloseMenu: () => void;
}

export function AppSidebar({
  menu,
  page,
  workspace,
  owner,
  clerk,
  role,
  platformAdminChecked,
  isPlatformAdmin,
  go,
  onOpenStaffBranches,
  onCloseMenu,
}: AppSidebarProps) {
  const { signOut } = workspace;

  return (
    <>
      {menu && (
        <button className="shade" aria-label="Close navigation" onClick={onCloseMenu} />
      )}
      <aside className={menu ? "visible" : ""}>
        <div className="brand">
          <ShieldCheck />
          Safety<span>Guard</span>
        </div>
        <div className="shop">
          <Store />
          <div>
            {workspace.name}
            <small>{signOut ? "Staff workspace" : "Ahmedabad, IN"}</small>
          </div>
        </div>
        <nav>
          {([0, 3, 1, 2, 4, 12, 6, 7, 17, -1] as const).map((section) => {
            const secondary = [5, 8, 9, 10, 11, 13, 14, 16];
            const links = (section === -1 ? secondary : [section]).map((i) => {
              const p = pages[i];
              if (i === 16 && !import.meta.env.DEV) return null;
              if (i === 17 && (!platformAdminChecked || !isPlatformAdmin)) return null;
              if (i === 14 && (!owner || !workspace.compliance)) return null;
              if (i === 13 && !workspace.push) return null;
              if (i === 12 && !workspace.shift) return null;
              if (clerk && i !== 2 && i !== 7 && i !== 11) return null;
              const Icon = icons[i];
              const tourAttr =
                i === 0
                  ? "nav-dashboard"
                  : i === 10
                    ? "nav-compatibility"
                    : i === 11
                      ? "nav-learning"
                      : undefined;
              return (
                <div key={p}>
                  <button
                    data-tour={tourAttr}
                    aria-current={page === i ? "page" : undefined}
                    className={page === i ? "active" : ""}
                    onClick={() => go(i)}
                  >
                    <Icon />
                    {i === 0 ? "Overview" : i === 17 ? "Super Admin" : p}
                  </button>
                </div>
              );
            });
            return section === -1 ? (
              <Fragment key="staff-tools">
                {owner && (
                  <button type="button" onClick={onOpenStaffBranches}>
                    <UserCheck />
                    Staff &amp; Branches
                  </button>
                )}
                <details className="secondary-nav" open={secondary.includes(page) || undefined}>
                  <summary>More tools</summary>
                  {links}
                </details>
              </Fragment>
            ) : (
              links
            );
          })}
        </nav>
        {!signOut && <div className="simulation">Local demo workspace</div>}
        <button className="profile" onClick={() => go(7)}>
          <span className="avatar">{initials(workspace.user)}</span>
          <div title={workspace.user}>
            {workspace.user}
            <small>{role}</small>
          </div>
          <ChevronRight />
        </button>
        {signOut && (
          <button className="outline u-signout-btn" onClick={signOut}>
            Sign out
          </button>
        )}
      </aside>
    </>
  );
}
