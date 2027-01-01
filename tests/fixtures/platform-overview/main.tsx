import { useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { connect } from "../../../admin-web/src/shared/lib/hosted";
import { CorporatePlatform } from "../../../admin-web/src/modules/corporate/pages/corporate-platform";
import { DesignSystemProvider } from "../../../admin-web/src/design-system";
import "../../../admin-web/src/design-system/tokens.scss";
import "../../../admin-web/src/design-system/utilities/design-system.css";
import "../../../admin-web/src/design-system/utilities/shared-components.scss";
import "../../../admin-web/src/modules/corporate/corporate-mdm.css";
import "../../../admin-web/src/styles/style.css";
function Fixture() {
  const client = useMemo(() => connect()!, []);
  const [revision, setRevision] = useState(0),
    [allowed, setAllowed] = useState(true);
  return (
    <>
      <button onClick={() => setRevision((v) => v + 1)}>
        New reviewer revision
      </button>
      <button onClick={() => setAllowed((v) => !v)}>Toggle access</button>
      {allowed && (
        <CorporatePlatform client={client} revision={String(revision)} />
      )}
    </>
  );
}
createRoot(document.getElementById("root")!).render(
  <DesignSystemProvider>
    <Fixture />
  </DesignSystemProvider>,
);
