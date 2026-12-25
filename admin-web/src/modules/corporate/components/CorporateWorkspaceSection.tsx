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
};

export function CorporateWorkspaceSection({
  company,
  owner,
  corpTab,
  setCorpTab,
}: CorporateWorkspaceSectionProps) {
  const sb = connectHosted();
  if (!sb) return null;
  return (
    <Suspense fallback={<p className="empty">Loading SaaS modules…</p>}>
      <section className="panel" style={{ marginTop: 12 }}>
        <h2>Corporate Workspace</h2>
        <div className="pills" style={{ marginTop: 8, marginBottom: 14 }}>
          {CORP_TABS.map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={corpTab === key ? "primary" : "outline"}
              onClick={() => setCorpTab(key)}
            >
              {label}
            </button>
          ))}
        </div>
        {corpTab === "branding" && <CorporateBrandingLazy client={sb} company={company} canManage={owner} />}
        {corpTab === "setup" && <CorporateSetupLazy client={sb} company={company} revision={0} canManage={owner} />}
        {corpTab === "team" && <CorporateManagementLazy client={sb} company={company} />}
        {corpTab === "reports" && <CorporateComplianceReportLazy client={sb} company={company} revision={0} />}
        {corpTab === "support" && <CorporateSupportCasesLazy client={sb} company={company} platform={false} />}
      </section>
    </Suspense>
  );
}
