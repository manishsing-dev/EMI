import { FleetFixture } from "./fleet";
import { createRoot } from "react-dom/client";
import { DesignSystemProvider } from "../../../admin-web/src/design-system";
import { CorporateRecoveryPolicyPanel } from "../../../admin-web/src/modules/corporate/components/CorporateRecoveryPolicyPanel";
import { CorporateAssetDetailsPanel } from "../../../admin-web/src/modules/corporate/components/CorporateAssetDetailsPanel";
import "../../../admin-web/src/design-system/tokens.scss";
import "../../../admin-web/src/design-system/utilities/design-system.css";
import "../../../admin-web/src/design-system/utilities/shared-components.scss";
import "../../../admin-web/src/modules/corporate/corporate-mdm.css";
import "@fontsource-variable/inter";
import "../../../admin-web/src/styles/style.css";
import "../../../admin-web/src/styles/retail.css";
createRoot(document.getElementById("root")!).render(
  <DesignSystemProvider>{new URLSearchParams(window.location.search).has("fleet") ? <FleetFixture /> : new URLSearchParams(window.location.search).has("recovery") ? <CorporateRecoveryPolicyPanel shop="fixture-company" loanId="fixture-asset" released={false} /> : <CorporateAssetDetailsPanel shop="fixture-company" loanId="fixture-asset" owner={false} />}</DesignSystemProvider>,
);
