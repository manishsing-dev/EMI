import { Suspense, lazy, useId } from "react";
import { LoadingIndicator, TabPanel, Tabs } from "../../../design-system";
import { connect as connectHosted } from "../../../shared/lib/hosted";

const CorporateSetupLazy = lazy(() =>
  import("../pages/corporate-setup").then((m) => ({ default: m.CompanySetup })),
);
const CorporateRecoverySetupLazy = lazy(() =>
  import("./CorporateRecoverySetupCard").then((m) => ({
    default: m.CorporateRecoverySetupCard,
  })),
);
const CorporateBrandingLazy = lazy(() =>
  import("../pages/corporate-branding").then((m) => ({
    default: m.CorporateBranding,
  })),
);
const CorporateManagementLazy = lazy(() =>
  import("../pages/corporate-management").then((m) => ({
    default: m.CorporateManagement,
  })),
);
const CorporateComplianceReportLazy = lazy(() =>
  import("../pages/corporate-reports").then((m) => ({
    default: m.ComplianceReport,
  })),
);
const CorporateSupportCasesLazy = lazy(() =>
  import("../pages/corporate-support-cases").then((m) => ({
    default: m.CorporateSupportCases,
  })),
);

export type CorpTab = "branding" | "setup" | "team" | "reports" | "support";

const CORP_TABS: { key: CorpTab; label: string }[] = [
  { key: "branding", label: "Branding" },
  { key: "setup", label: "Company Setup" },
  { key: "team", label: "Team & Org" },
  { key: "reports", label: "Compliance Reports" },
  { key: "support", label: "Support Cases" },
];

type CorporateWorkspaceSectionProps = {
  company: string;
  owner: boolean;
  corpTab: CorpTab;
  setCorpTab: (tab: CorpTab) => void;
  singleSection?: CorpTab;
};

export function CorporateWorkspaceSection({
  company,
  owner,
  corpTab,
  setCorpTab,
  singleSection,
}: CorporateWorkspaceSectionProps) {
  const tabsId = useId();
  const sb = connectHosted();
  const activeTab = singleSection ?? corpTab;
  if (!sb) {
    if (!singleSection || singleSection === "setup") return null;
    return (
      <section className="panel settings-card" aria-label={CORP_TABS.find(t => t.key === activeTab)?.label}>
        <h2>{CORP_TABS.find(t => t.key === activeTab)?.label}</h2>
        <p className="ds-caption">This section requires a connected company workspace. No live records are available in local simulation.</p>
      </section>
    );
  }

  const content = (
    <>
      {activeTab === "branding" && (
        <CorporateBrandingLazy client={sb} company={company} canManage={owner} />
      )}
      {activeTab === "setup" && (
        <>
          <CorporateSetupLazy
            client={sb}
            company={company}
            revision={0}
            canManage={owner}
          />
          <CorporateRecoverySetupLazy
            client={sb}
            company={company}
            canManage={owner}
          />
        </>
      )}
      {activeTab === "team" && (
        <CorporateManagementLazy client={sb} company={company} />
      )}
      {activeTab === "reports" && (
        <CorporateComplianceReportLazy
          client={sb}
          company={company}
          revision={0}
        />
      )}
      {activeTab === "support" && (
        <CorporateSupportCasesLazy
          client={sb}
          company={company}
          platform={false}
        />
      )}
    </>
  );

  if (singleSection) {
    return (
      <Suspense fallback={<LoadingIndicator label="Loading workspace section…" />}>
        {content}
      </Suspense>
    );
  }

  return (
    <Suspense fallback={<LoadingIndicator label="Loading corporate modules…" />}>
      <section className="panel corporate-workspace-section">
        <div className="corporate-workspace-section-head">
          <h2>Corporate Workspace</h2>
        </div>

        <Tabs<CorpTab>
          id={tabsId}
          label="Corporate workspace sections"
          variant="underline"
          active={corpTab}
          onChange={setCorpTab}
          items={CORP_TABS}
        />

        <TabPanel tabsId={tabsId} tabKey={corpTab} active className="u-stack-md">
          {content}
        </TabPanel>
      </section>
    </Suspense>
  );
}