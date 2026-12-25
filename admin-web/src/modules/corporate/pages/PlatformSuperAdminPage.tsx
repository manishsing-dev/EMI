import { Suspense, lazy } from "react";
import { Tabs } from "../../../design-system";
import { connect as connectHosted } from "../../../shared/lib/hosted";

const CorporatePlatformLazy = lazy(() =>
  import("./corporate-platform").then((m) => ({ default: m.CorporatePlatform })),
);
const CorporateApplicationsLazy = lazy(() =>
  import("./corporate-applications").then((m) => ({ default: m.CorporateApplications })),
);

type PlatformTab = "overview" | "applications";

type PlatformSuperAdminPageProps = {
  platformTab: PlatformTab;
  setPlatformTab: (tab: PlatformTab) => void;
  onOpenCorporateWorkspace: () => void;
};

export function PlatformSuperAdminPage({
  platformTab,
  setPlatformTab,
  onOpenCorporateWorkspace,
}: PlatformSuperAdminPageProps) {
  const sb = connectHosted();
  if (!sb) {
    return (
      <section className="panel" role="alert">
        Platform administration is unavailable while offline.
      </section>
    );
  }
  const platformTabs = [
    { key: "overview" as const, label: "Overview & Keys" },
    { key: "applications" as const, label: "Company Applications" },
  ];
  return (
    <Suspense fallback={<p className="empty">Loading platform administration…</p>}>
      <section className="panel platform-admin-route">
        <div className="platform-admin-heading">
          <div>
            <span className="dashboard-eyebrow">PLATFORM ACCESS</span>
            <h2>Super Admin</h2>
            <p>Manage company access and review applications.</p>
          </div>
          <button type="button" className="outline" onClick={onOpenCorporateWorkspace}>
            Corporate workspace
          </button>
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
        </div>
      </section>
    </Suspense>
  );
}
