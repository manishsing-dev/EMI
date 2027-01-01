import { useMemo,useState } from "react";
import {createRoot} from "react-dom/client";
import {connect} from "../../../admin-web/src/shared/lib/hosted";
import {AssetHistory} from "../../../admin-web/src/modules/corporate/components/AssetHistory";
import {DesignSystemProvider} from "../../../admin-web/src/design-system";
import "../../../admin-web/src/design-system/tokens.scss";
import "../../../admin-web/src/design-system/utilities/design-system.css";
import "../../../admin-web/src/design-system/utilities/shared-components.scss";
import "../../../admin-web/src/modules/corporate/corporate-mdm.css";
import "../../../admin-web/src/styles/style.css";
function Fixture(){
 const [company,setCompany]=useState("10000000-0000-4000-8000-000000000001"),[asset,setAsset]=useState("20000000-0000-4000-8000-000000000001"),[revision,setRevision]=useState(0),[authorized,setAuthorized]=useState(true);
 const client=useMemo(()=>connect()!,[]);
 return <><button onClick={()=>setCompany("10000000-0000-4000-8000-000000000002")}>Company B</button><button onClick={()=>setAsset("20000000-0000-4000-8000-000000000002")}>Asset 2</button><button onClick={()=>setRevision(v=>v+1)}>Refresh revision</button><button onClick={()=>setAuthorized(v=>!v)}>Toggle authorization</button>{authorized&&<AssetHistory client={client} company={company} asset={asset} revision={revision}/>}</>;
}
createRoot(document.getElementById("root")!).render(<DesignSystemProvider><Fixture/></DesignSystemProvider>);
