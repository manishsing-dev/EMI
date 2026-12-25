import { Suspense, lazy, useState } from "react";
import { LogOut, ShieldCheck } from "lucide-react";
import { Tabs } from "../../../design-system";
import { connect as connectHosted } from "../../../shared/lib/hosted";
import { PlatformRoute, useAuth } from "../../auth/AuthContext";
import { PlatformAdminsPanel } from "../components/PlatformAdminsPanel";

const CorporatePlatformLazy = lazy(() =>
  import("./corporate-platform").then((m) => ({ default: m.CorporatePlatform })),
);
const CorporateApplicationsLazy = lazy(() =>
  import("./corporate-applications").then((m) => ({ default: m.CorporateApplications })),
);
const SeatRequestsLazy = lazy(() =>
  import("./corporate-reports").then((m) => ({ default: m.SeatRequests })),
);
const CorporateSupportCasesLazy = lazy(() =>
  import("./corporate-support-cases").then((m) => ({ default: m.CorporateSupportCases })),
);

export type PlatformTab = "overview" | "applications" | "keys" | "admins" | "support";

type PlatformSuperAdminPageProps = {
  platformTab?: PlatformTab;
  setPlatformTab?: (tab: PlatformTab) => void;
  onOpenCorporateWorkspace?: () => void;
  standalone?: boolean;
  onSignOut?: () => void;
};

export function PlatformSuperAdminPage({
  platformTab: controlledTab,
  setPlatformTab: setControlledTab,
  onOpenCorporateWorkspace,
  standalone = false,
  onSignOut,
}: PlatformSuperAdminPageProps) {
  const [localTab, setLocalTab] = useState<PlatformTab>("overview");
  const { accessContext } = useAuth();
  const platformTab = controlledTab ?? localTab;
  const setPlatformTab = setControlledTab ?? setLocalTab;

  const sb = connectHosted();
  if (!sb) {
    return (
      <section className="panel" role="alert">
        Platform administration is unavailable while offline.
      </section>
    );
  }

  const platformTabs = [
    { key: "overview" as const, label: "Overview & Companies" },
    { key: "applications" as const, label: "Registration Requests" },
    { key: "keys" as const, label: "Key & Seat Requests" },
    { key: "admins" as const, label: "Platform Admins" },
    { key: "support" as const, label: "Platform Support" },
  ];

  const roleBadge = accessContext?.is_platform_owner
    ? "PLATFORM OWNER"
    : "PLATFORM ADMIN";

  const body = (
    <PlatformRoute>
      <Suspense fallback={<p className="empty">Loading platform administration…</p>}>
        <section className="panel platform-admin-route">
          <div className="platform-admin-heading">
            <div>
              <span className="dashboard-eyebrow">
                <ShieldCheck
                  size={13}
                  aria-hidden="true"
                  style={{ verticalAlign: "middle", marginRight: 4 }}
                />
                {roleBadge}
                {accessContext?.email ? ` · ${accessContext.email}` : ""}
              </span>
              <h2>Super Admin Console</h2>
              <p>
                Review company registrations, assign license keys/seats, manage company access,
                delegate platform admins, and handle escalations.
              </p>
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              {onOpenCorporateWorkspace && (
                <button type="button" className="outline" onClick={onOpenCorporateWorkspace}>
                  Company SaaS Workspace
                </button>
              )}
              {onSignOut && (
                <button type="button" className="outline" onClick={onSignOut}>
                  <LogOut size={15} aria-hidden="true" /> Sign out
                </button>
              )}
            </div>
          </div>
          <Tabs
            id="platform-admin-sections"
            label="Platform administration sections"
            variant="underline"
            active={platformTab}
            onChange={setPlatformTab}
            className="platform-admin-tabs"
            items={platformTabs}
          />
          <div
            id={`platform-admin-sections-panel-${encodeURIComponent(platformTab)}`}
            role="tabpanel"
            aria-labelledby={`platform-admin-sections-tab-${encodeURIComponent(platformTab)}`}
            tabIndex={0}
            className="platform-admin-panel"
          >
            {platformTab === "overview" && <CorporatePlatformLazy client={sb} revision="0" />}
            {platformTab === "applications" && (
              <CorporateApplicationsLazy review={true} workspace={false} embedded={true} />
            )}
            {platformTab === "keys" && <SeatRequestsLazy client={sb} />}
            {platformTab === "admins" && (
              <PlatformAdminsPanel
                client={sb}
                isPlatformOwner={Boolean(accessContext?.is_platform_owner)}
              />
            )}
            {platformTab === "support" && <CorporateSupportCasesLazy client={sb} platform={true} />}
          </div>
        </section>
      </Suspense>
    </PlatformRoute>
  );

  if (standalone) {
    return (
      <main className="app" style={{ maxWidth: 1280, margin: "0 auto", padding: "24px 16px" }}>
        {body}
      </main>
    );
  }
  return body;
}
