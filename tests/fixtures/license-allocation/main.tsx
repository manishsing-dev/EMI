import {useMemo,useState} from "react";
import {createRoot} from "react-dom/client";
import {connect} from "../../../admin-web/src/shared/lib/hosted";
import {AllocationEditor} from "../../../admin-web/src/modules/corporate/components/AllocationEditor";
import {DesignSystemProvider} from "../../../admin-web/src/design-system";
import "../../../admin-web/src/design-system/tokens.scss";
import "../../../admin-web/src/design-system/utilities/design-system.css";
import "../../../admin-web/src/design-system/utilities/shared-components.scss";
import "../../../admin-web/src/modules/corporate/corporate-mdm.css";
import "../../../admin-web/src/styles/style.css";
function Fixture(){
 const [company,setCompany]=useState("10000000-0000-4000-8000-000000000001"),[allowed,setAllowed]=useState(true);
 const client=useMemo(()=>connect()!,[]);
 return <><button onClick={()=>setCompany("10000000-0000-4000-8000-000000000002")}>Company B</button><button onClick={()=>setAllowed(v=>!v)}>Toggle reviewer access</button>{allowed&&<AllocationEditor client={client} company={company}/>}</>;
}
createRoot(document.getElementById("root")!).render(<DesignSystemProvider><Fixture/></DesignSystemProvider>);
