import {useEffect,useState} from "react";
import {QrCodeSvg} from "./qr-code";
import type {Workspace} from "./model";
import {ownerUpiUri} from "./upi";

export function OwnerQr({vpa,shop}:{vpa:string;shop:string}) {
  const uri=ownerUpiUri(vpa,shop);
  if(!uri)return <p role="status">No valid owner UPI ID is configured.</p>;
  return <div style={{display:"grid",justifyItems:"center",gap:10,textAlign:"center",overflowWrap:"anywhere",maxWidth:"100%"}}>
    <QrCodeSvg value={uri} size={216} label="Owner UPI QR code"/>
    <strong>{shop}</strong>
    <code>{vpa.trim()}</code>
    <p>Check the recipient and enter the amount in your UPI app. Keep the reference for shop verification.</p>
  </div>
}
export function OwnerPayments({workspace,settings}:{workspace:Workspace;settings:()=>void}){
 const [vpa,set]=useState<string>(),[error,fail]=useState(false),[tick,retry]=useState(0);
 useEffect(()=>{
  let active=true;
  set(undefined);fail(false);
  workspace.compliance!.loadShop().then(data=>{if(active)set(data.upiVpa)},()=>{if(active)fail(true)});
  return ()=>{active=false};
 },[workspace,tick]);
 return <section className="panel">
  <h2>Owner UPI QR</h2>
  {error?<p role="alert">Could not load your UPI ID. <button onClick={()=>retry(tick+1)}>Retry</button></p>:vpa===undefined?<p role="status">Loading payment details…</p>:<OwnerQr shop={workspace.name} vpa={vpa}/>}
  <button className="outline" onClick={settings}>Manage owner UPI ID</button>
 </section>
}
