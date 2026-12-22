import {createClient} from "@supabase/supabase-js";
const client=createClient(process.env.VITE_SUPABASE_URL,process.env.VITE_SUPABASE_PUBLISHABLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
const ch=client.channel("emi-readiness-"+crypto.randomUUID());
for(const table of ["workspace_signals","access_signals"]){
 ch.on("postgres_changes",{event:"*",schema:"public",table,filter:"shop=eq."+crypto.randomUUID()},()=>{});
}
try{
 await new Promise((resolve,reject)=>{
 const limit=setTimeout(()=>reject(Error("Realtime handshake timed out")),15000);
 ch.subscribe((state,err)=>{
 if(state==="SUBSCRIBED"){clearTimeout(limit);resolve()}
 if(state==="CHANNEL_ERROR"||state==="TIMED_OUT"){clearTimeout(limit);reject(Error("Subscription "+state+" "+(err?.name||"")))}
 });
 });
 console.log("Realtime accepted both filtered subscriptions. No customer data requested. Owner event delivery still requires a signed-in test.");
}finally{await client.removeChannel(ch);client.realtime.disconnect()}
