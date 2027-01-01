import { useState } from "react";
import { createRoot } from "react-dom/client";
import { connect } from "../../../admin-web/src/shared/lib/hosted";
import { CorporateWorkspaceSection } from "../../../admin-web/src/modules/corporate/components/CorporateWorkspaceSection";
import { PlatformSuperAdminPage } from "../../../admin-web/src/modules/corporate/pages/PlatformSuperAdminPage";
import { CorporateOnboardingWizard } from "../../../admin-web/src/modules/corporate/pages/corporate-onboarding-wizard";
import { DesignSystemProvider } from "../../../admin-web/src/design-system";
import type { Workspace } from "../../../admin-web/src/shared/types/model";
import "../../../admin-web/src/design-system/tokens.scss";
import "../../../admin-web/src/design-system/utilities/design-system.css";
import "../../../admin-web/src/design-system/utilities/shared-components.scss";
import "../../../admin-web/src/modules/corporate/corporate-mdm.css";
import "../../../admin-web/src/styles/style.css";

const first = connect();
const company = "10000000-0000-4000-8000-000000000001";
const workspace = { shop: company, branches: ["HQ"] } as Workspace;
function Fixture() {
  const [revision, setRevision] = useState(0);
  const [page, setPage] = useState<"wizard" | "company" | "platform">("wizard");
  // Same uncached call sites as the production components, not a mocked client.
  const current = connect();
  return <><button onClick={() => setRevision(v => v + 1)}>Re-render parent</button>
    <button onClick={() => setPage("wizard")}>Wizard</button>
    <button onClick={() => setPage("company")}>Company</button>
    <button onClick={() => setPage("platform")}>Platform</button>
    <output aria-label="Render and client identity">{revision}:{String(first !== null && first === current && first === connect())}</output>
    {page === "wizard" && <CorporateOnboardingWizard workspace={workspace} employees={[]} consentText="Fictional sample" onComplete={async () => { throw Error("Writes forbidden in fixture"); }} onClose={() => {}}/>}
    {page === "company" && <CorporateWorkspaceSection company={company} owner={false} corpTab="reports" setCorpTab={() => {}} singleSection="reports"/>}
    {page === "platform" && <PlatformSuperAdminPage platformTab="overview"/>}
  </>;
}
createRoot(document.getElementById("root")!).render(<DesignSystemProvider><Fixture /></DesignSystemProvider>);
