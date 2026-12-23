import "../tests/check-env.mjs";
const origin = new URL(process.env.VITE_SUPABASE_URL).origin;
if (origin !== "https://zemqoiraiiuchmfukirf.supabase.co") throw Error("Expected staging");
const nil = "00000000-0000-0000-0000-000000000000";
const headers = {apikey:process.env.VITE_SUPABASE_PUBLISHABLE_KEY,"Content-Type":"application/json"};
const settings = await fetch(origin+"/auth/v1/settings",{headers,redirect:"error",signal:AbortSignal.timeout(12000)});
const {external} = await settings.json();
console.log("Auth",settings.status,"phone",external?.phone,"email",external?.email);
if (!settings.ok) process.exitCode=1;
for (const [name,args] of Object.entries({
  issue_qr_session:{p_shop:nil,p_loan:nil,p_qr_kind:"customer_link",p_ttl_minutes:15},
  redeem_customer_qr_link:{p_code:"invalid"},
  claim_customer_access:{}, customer_statement:{}, customer_device_policy:{},
  security_incident_index:{p_shop:nil,p_kind:null,p_sale:null,p_offset:0},
  data_management_summary:{p_shop:nil},
  admin_device_release:{p_shop:nil,p_loan:nil,p_reason:null}
})) {
  const res=await fetch(origin+"/rest/v1/rpc/"+name,{method:"POST",headers,redirect:"error",body:JSON.stringify(args),signal:AbortSignal.timeout(12000)});
  const {code}=await res.json().catch(()=>({}));
  const protectedRoute=[401,403].includes(res.status)&&code==="42501";
  console.log(name,res.status,/^(PGRST\d{3}|[0-9A-Z]{5})$/.test(code ?? "")?code:"unknown",protectedRoute?"anonymous denied":"review");
  if(!protectedRoute) process.exitCode=1;
}
