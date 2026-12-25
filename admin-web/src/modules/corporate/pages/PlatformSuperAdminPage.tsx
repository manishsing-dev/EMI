import { Suspense, lazy, useState } from "react";
import { LogOut, ShieldCheck } from "lucide-react";
import { Button, PageHeader, Tabs, useDesignSystem } from "../../../design-system";
import { AppearanceSelect } from "../../auth/components/AccessLayout";
import { connect as connectHosted } from "../../../shared/lib/hosted";
import { SUPER_ADMIN_EMAIL } from "../../../shell/constants";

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

export type PlatformTab = "overview" | "applications" | "keys" | "support";

type PlatformSuperAdminPageProps = {
  platformTab?: PlatformTab;
  setPlatformTab?: (tab: PlatformTab) => void;
  onOpenCorporateWorkspace?: () => void;
  standalone?: boolean;
  userEmail?: string;
  onSignOut?: () => void;
};

export function PlatformSuperAdminPage({
  platformTab: controlledTab,
  setPlatformTab: setControlledTab,
  onOpenCorporateWorkspace,
  standalone = false,
  userEmail,
  onSignOut,
}: PlatformSuperAdminPageProps) {
  const [localTab, setLocalTab] = useState<PlatformTab>("overview");
  const { isDark } = useDesignSystem();
  const platformTab = controlledTab ?? localTab;
  const setPlatformTab = setControlledTab ?? setLocalTab;

  if (userEmail && userEmail.trim().toLowerCase() !== SUPER_ADMIN_EMAIL) {
    return (
      <section className="panel" role="alert">
        <h2>Access denied</h2>
        <p>Platform Super Admin is strictly restricted to the authorized platform administrator account.</p>
      </section>
    );
  }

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
    { key: "support" as const, label: "Platform Support" },
  ];

  const body = (
    <Suspense fallback={<p className="empty">Loading platform administration…</p>}>
      <section className="panel platform-admin-route">
        <div className="platform-admin-heading">
          <div>
            <span className="dashboard-eyebrow">
              <ShieldCheck size={13} aria-hidden="true" style={{ verticalAlign: "middle", marginRight: 4 }} />
              Platform administration
            </span>
            <h2>Super Admin Console</h2>
            <p>Review company registrations, assign license keys/seats, manage company access, and handle escalations.</p>
          </div>
          <div className="platform-admin-actions">
            {onOpenCorporateWorkspace && (
              <Button variant="outline" onClick={onOpenCorporateWorkspace}>
                Company SaaS Workspace
              </Button>
            )}
            {onSignOut && (
              <Button variant="outline" onClick={onSignOut}>
                <LogOut size={15} aria-hidden="true" /> Sign out
              </Button>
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
          {platformTab === "support" && <CorporateSupportCasesLazy client={sb} platform={true} />}
        </div>
      </section>
    </Suspense>
  );

  if (standalone) {
    return (
      <main className={isDark ? "app platform-shell dark" : "app platform-shell"}>
        <PageHeader title="EMIGuard" actions={<AppearanceSelect />} />
        {body}
      </main>
    );
  }
  return body;
}
