import { useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { connect } from "../../../admin-web/src/shared/lib/hosted";
import { CompanySetup } from "../../../admin-web/src/modules/corporate/pages/corporate-setup";
import { DesignSystemProvider } from "../../../admin-web/src/design-system";
import "../../../admin-web/src/design-system/tokens.scss";
import "../../../admin-web/src/design-system/utilities/design-system.css";
import "../../../admin-web/src/design-system/utilities/shared-components.scss";
import "../../../admin-web/src/modules/corporate/corporate-mdm.css";
import "../../../admin-web/src/styles/style.css";
import "../../../admin-web/src/styles/retail.css";

function Fixture() {
  const [company,setCompany] = useState("10000000-0000-4000-8000-000000000001");
  const [canManage,setCanManage] = useState(true);
  const client = useMemo(() => connect()!, []);
  return <><button onClick={() => setCompany("10000000-0000-4000-8000-000000000001")}>Company A</button>
    <button onClick={() => setCompany("10000000-0000-4000-8000-000000000002")}>Company B</button>
    <button onClick={() => setCanManage(v => !v)}>Toggle manage role</button>
    <CompanySetup client={client} company={company} canManage={canManage} revision={0} />
  </>;
}
createRoot(document.getElementById("root")!).render(<DesignSystemProvider><Fixture /></DesignSystemProvider>);
