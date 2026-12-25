import { Suspense, lazy } from "react";
import { connect as connectHosted } from "../../../shared/lib/hosted";

const CorporateSetupLazy = lazy(() =>
  import("../pages/corporate-setup").then((m) => ({ default: m.CompanySetup })),
);
const CorporateBrandingLazy = lazy(() =>
  import("../pages/corporate-branding").then((m) => ({ default: m.CorporateBranding })),
);
const CorporateManagementLazy = lazy(() =>
  import("../pages/corporate-management").then((m) => ({ default: m.CorporateManagement })),
);
const CorporateComplianceReportLazy = lazy(() =>
  import("../pages/corporate-reports").then((m) => ({ default: m.ComplianceReport })),
);
const CorporateSupportCasesLazy = lazy(() =>
  import("../pages/corporate-support-cases").then((m) => ({ default: m.CorporateSupportCases })),
);

export type CorpTab = "branding" | "setup" | "team" | "reports" | "support";

const CORP_TABS: ReadonlyArray<readonly [CorpTab, string]> = [
  ["branding", "Branding"],
  ["setup", "Company Setup"],
  ["team", "Team & Org"],
  ["reports", "Compliance Reports"],
  ["support", "Support Cases"],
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
  const sb = connectHosted();
  if (!sb) return null;
  const activeTab = singleSection ?? corpTab;

  const content = (
    <>
      {activeTab === "branding" && <CorporateBrandingLazy client={sb} company={company} canManage={owner} />}
      {activeTab === "setup" && <CorporateSetupLazy client={sb} company={company} revision={0} canManage={owner} />}
      {activeTab === "team" && <CorporateManagementLazy client={sb} company={company} />}
      {activeTab === "reports" && <CorporateComplianceReportLazy client={sb} company={company} revision={0} />}
      {activeTab === "support" && <CorporateSupportCasesLazy client={sb} company={company} platform={false} />}
    </>
  );

  if (singleSection) {
    return (
      <Suspense fallback={<p className="empty">Loading workspace section…</p>}>
        {content}
      </Suspense>
    );
  }

  return (
    <Suspense fallback={<p className="empty">Loading SaaS modules…</p>}>
      <section className="panel">
        <h2>Corporate Workspace</h2>
        <div className="ds-tabs ds-tabs-underline" role="tablist" aria-label="Corporate workspace sections">
          {CORP_TABS.map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={corpTab === key}
              className={corpTab === key ? "ds-tab is-active" : "ds-tab"}
              onClick={() => setCorpTab(key)}
            >
              {label}
            </button>
          ))}
        </div>
        {content}
      </section>
    </Suspense>
  );
}
