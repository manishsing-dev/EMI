import { useMemo, useState } from "react";
import { connect } from "../../../admin-web/src/shared/lib/hosted";
import { loadCorporatePermissionReview } from "../../../admin-web/src/modules/corporate/lib/fleet-permission-review";
import { DeviceFinancing } from "../../../admin-web/src/modules/devices/pages/device-financing";
import type { Workspace, DeviceFinancingRow } from "../../../admin-web/src/shared/types/model";
const base = (shop: string, loan: string): DeviceFinancingRow => ({
  loan,device:`${shop}-device-${loan}`,model:"Synthetic Phone",serial_tail:"0000",customer_name:"Synthetic Employee",branch:"Fixture",
  balance:0,dpd:0,overdue_amount:0,on_hold:false,active_tier:"unrestricted",eligible_stage:"reminders",
  has_partial_notice:false,has_full_advance_notice:false,full_notice_ready_at:null,latest_heartbeat:null,latest_location:null,pending_command:null,dpc_status:null,notices:[],commands:[],
});
export function FleetFixture() {
  const [shop,setShop] = useState("fixture-company-A");
  const [role,setRole] = useState<Workspace["role"]>("owner");
  const client=useMemo(()=>connect()!,[]);
  const ws = useMemo(() => ({
    shop, role, user:"fixture-user", name:shop, branches:["Fixture"],
    deviceFinancing:{
      permissionReview: role==="owner" ? (loan:string,signal:AbortSignal)=>loadCorporatePermissionReview(client,shop,loan,signal) : undefined,
      overview: async()=>[base(shop,"fixture-loan-1"),base(shop,"fixture-loan-2")],
      slaReport:async()=>[],auditLogs:async()=>[],commandHistory:async()=>[],getManualControlMode:async()=>true,
    },
  } as unknown as Workspace),[shop,role,client]);
  return <><nav aria-label="Fixture scope">
    <button onClick={()=>setShop("fixture-company-A")}>Company A</button>
    <button onClick={()=>setShop("fixture-company-B")}>Company B</button>
    <button onClick={()=>setShop("fixture-retail")}>Retail</button>
    <button onClick={()=>setRole("cashier")}>Cashier</button>
    <button onClick={()=>setRole("owner")}>Owner</button>
  </nav>
  <DeviceFinancing initialLoan="fixture-loan-1" revision={0} workspace={ws} loans={[]} today="2026-12-30" branch="" search="" onOpenAgreement={()=>{}} />
  </>;
}
