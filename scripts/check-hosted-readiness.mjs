// Public, read-only staging probes. Never print response bodies or credentials.
const url = new URL(process.env.VITE_SUPABASE_URL || "");
const apikey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || "";
if (!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url.origin) || !apikey.startsWith("sb_publishable_"))
  throw Error("Expected a hosted Supabase project and publishable key");
async function probe(path) {
  return fetch(url.origin + path, {headers:{apikey},redirect:"error",signal:AbortSignal.timeout(8000)});
}
try {
  const settings = await probe("/auth/v1/settings");
  if (!settings.ok) throw Error();
  const { external } = await settings.json();
  console.log("Email enabled", external?.email, "Phone enabled", external?.phone);
  if(external?.email!==true||external?.phone!==true) process.exitCode=1;
  for (const table of ["workspace_signals","access_signals"]) {
    const res = await probe("/rest/v1/"+table+"?select=shop&limit=0");
    const code = res.ok ? "" : (await res.json().catch(()=>({}))).code;
    const denied = [401,403].includes(res.status) && code==="42501";
    console.log(table,res.status,denied?"Anonymous access denied":"Verify schema and grants");
    if (!denied) process.exitCode=1;
  }
  console.log("Owner login, message delivery and event subscriptions require separate verification.");
} catch {
  console.error("Read-only staging probe failed. Check project availability and publishable key.");
  process.exitCode=1;
}
