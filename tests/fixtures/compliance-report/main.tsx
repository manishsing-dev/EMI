import { useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { connect } from "../../../admin-web/src/shared/lib/hosted";
import { ComplianceReport } from "../../../admin-web/src/modules/corporate/pages/corporate-reports";
import { DesignSystemProvider } from "../../../admin-web/src/design-system";
import "../../../admin-web/src/design-system/tokens.scss";
import "../../../admin-web/src/design-system/utilities/design-system.css";
import "../../../admin-web/src/design-system/utilities/shared-components.scss";
import "../../../admin-web/src/modules/corporate/corporate-mdm.css";
import "../../../admin-web/src/styles/style.css";
import "../../../admin-web/src/styles/retail.css";

function Fixture() {
  const [company,setCompany] = useState("fixture-A");
  const [revision,setRevision] = useState(0);
  const client = useMemo(() => connect()!, []);
  return <><button onClick={() => setCompany("fixture-A")}>Company A</button>
    <button onClick={() => setCompany("fixture-B")}>Company B</button>
    <button onClick={() => setRevision(n => n + 1)}>New revision</button>
    <ComplianceReport client={client} company={company} revision={revision} />
  </>;
}
createRoot(document.getElementById("root")!).render(<DesignSystemProvider><Fixture /></DesignSystemProvider>);
