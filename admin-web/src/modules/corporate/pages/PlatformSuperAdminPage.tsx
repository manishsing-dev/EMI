import { Suspense, lazy, useId, useState } from "react";
import { Building2, LogOut, ShieldCheck } from "lucide-react";
import {
  AlertBanner,
  Button,
  LoadingIndicator,
  PageHeader,
  TabPanel,
  Tabs,
  useDesignSystem,
} from "../../../design-system";
import { connect as connectHosted } from "../../../shared/lib/hosted";
import { SUPER_ADMIN_EMAIL } from "../../../shell/constants";
import { AppearanceSelect } from "../../auth/components/AccessLayout";

const CorporatePlatformLazy = lazy(() =>
  import("./corporate-platform").then((m) => ({ default: m.CorporatePlatform })),
);
const CorporateApplicationsLazy = lazy(() =>
  import("./corporate-applications").then((m) => ({
    default: m.CorporateApplications,
  })),
);
const SeatRequestsLazy = lazy(() =>
  import("./corporate-reports").then((m) => ({ default: m.SeatRequests })),
);
const CorporateSupportCasesLazy = lazy(() =>
  import("./corporate-support-cases").then((m) => ({
    default: m.CorporateSupportCases,
  })),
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

const PLATFORM_TABS: { key: PlatformTab; label: string }[] = [
  { key: "overview", label: "Overview & Companies" },
  { key: "applications", label: "Registration Requests" },
  { key: "keys", label: "Key & Seat Requests" },
  { key: "support", label: "Platform Support" },
];

export function PlatformSuperAdminPage({
  platformTab: controlledTab,
  setPlatformTab: setControlledTab,
  onOpenCorporateWorkspace,
  standalone = false,
  userEmail,
  onSignOut,
}: PlatformSuperAdminPageProps) {
  const tabsId = useId();
  const [localTab, setLocalTab] = useState<PlatformTab>("overview");
  const { isDark, resolvedTheme } = useDesignSystem();
  const platformTab = controlledTab ?? localTab;
  const setPlatformTab = setControlledTab ?? setLocalTab;

  if (userEmail && userEmail.trim().toLowerCase() !== SUPER_ADMIN_EMAIL) {
    return (
      <section className="panel">
        <AlertBanner tone="danger" title="Access denied">
          Platform Super Admin is strictly restricted to the authorized platform
          administrator account.
        </AlertBanner>
      </section>
    );
  }

  const sb = connectHosted();
  if (!sb) {
    return (
      <section className="panel">
        <AlertBanner tone="warning" title="Offline mode">
          Platform administration is unavailable while offline.
        </AlertBanner>
      </section>
    );
  }

  const body = (
    <Suspense
      fallback={
        <section className="panel">
          <LoadingIndicator label="Loading platform administration…" />
        </section>
      }
    >
      <section className="panel platform-admin-route">
        <div className="platform-admin-heading">
          <div>
            <span className="platform-admin-eyebrow">
              <ShieldCheck size={14} aria-hidden="true" />
              Platform administration
            </span>
            <h2>Super Admin Console</h2>
            <p>
              Review company registrations, allocate license seats, manage
              tenant access, and handle support escalations.
            </p>
          </div>
          <div className="platform-admin-actions">
            {onOpenCorporateWorkspace && (
              <Button
                variant="outline"
                size="sm"
                leftIcon={<Building2 size={14} />}
                onClick={onOpenCorporateWorkspace}
              >
                Company SaaS Workspace
              </Button>
            )}
            {onSignOut && (
              <Button
                variant="outline"
                size="sm"
                leftIcon={<LogOut size={14} />}
                onClick={onSignOut}
              >
                Sign out
              </Button>
            )}
          </div>
        </div>

        <Tabs<PlatformTab>
          id={tabsId}
          label="Platform administration sections"
          variant="underline"
          active={platformTab}
          onChange={setPlatformTab}
          className="platform-admin-tabs"
          items={PLATFORM_TABS}
        />

        <TabPanel
          tabsId={tabsId}
          tabKey={platformTab}
          active
          className="platform-admin-panel"
        >
          {platformTab === "overview" && (
            <CorporatePlatformLazy client={sb} revision="0" />
          )}
          {platformTab === "applications" && (
            <CorporateApplicationsLazy
              review={true}
              workspace={false}
              embedded={true}
            />
          )}
          {platformTab === "keys" && <SeatRequestsLazy client={sb} />}
          {platformTab === "support" && (
            <CorporateSupportCasesLazy client={sb} platform={true} />
          )}
        </TabPanel>
      </section>
    </Suspense>
  );

  if (standalone) {
    return (
      <main
        className={isDark ? "app platform-shell dark" : "app platform-shell"}
        data-theme={resolvedTheme}
      >
        <PageHeader
          title="EMIGuard"
          meta={userEmail ? <span>Signed in as {userEmail}</span> : undefined}
          actions={<AppearanceSelect />}
        />
        {body}
      </main>
    );
  }

  return body;
}