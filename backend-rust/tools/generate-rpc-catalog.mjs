import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { bootstrap } from "../../admin-web/src/modules/data/lib/demo.ts";

// The catalog derives from the checked-in SQL lineage applied to an empty,
// disposable PostgreSQL-compatible test database. No production records.
const db = new PGlite({ extensions: { pgcrypto } });
const domain = (name) => {
  if (/^(corporate_|enterprise_)/.test(name)) return "corporate";
  if (/^(fg_|family_guard|family_)/.test(name)) return "family";
  if (/^(platform_|super_admin|review_company|company_application|register_company|approve_company)/.test(name)) return "platform";
  if (/device|enrollment|pairing|recover|restore|heartbeat|push|command|capabilit|ring_phone|locat/i.test(name)) return "devices";
  if (/payment|post_cash|receipt|reversal|refund|ledger|cash_close|collection|deposit/i.test(name)) return "payments";
  if (/inventory|stock|imei|serial|register_unit|item_|catalog|compatibility/i.test(name)) return "inventory";
  if (/borrower|customer|guarantor|portal|phone_auth|customer_link/i.test(name)) return "customers";
  if (/sale|agreement|installment|schedule|finance|quote|return_/i.test(name)) return "sales";
  if (/staff|member|role|branch|owner|invitation/i.test(name)) return "staff";
  if (/dispute|case_|support|audit|compliance|incident|consent/i.test(name)) return "compliance";
  if (/shop|settings|integration|report|dashboard|snapshot|export|overview/i.test(name)) return "workspace";
  return "shared";
};
const supportedTypes = new Set([
  "uuid","text","character varying","character","integer","bigint","smallint","numeric",
  "real","double precision","boolean","date","timestamp with time zone",
  "timestamp without time zone","jsonb","json","bytea","uuid[]","text[]","integer[]","bigint[]",
  "boolean[]","numeric[]","jsonb[]","character varying[]"
]);
try {
 await db.exec(bootstrap+`
create role service_role bypassrls;
create schema storage;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text);
alter table storage.objects enable row level security;
create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,phone text,phone_confirmed_at timestamptz);
create function auth.jwt() returns jsonb language sql stable as $$ select '{}'::jsonb $$;
`);
 const files=readdirSync("supabase/migrations").filter(f=>f.endsWith(".sql")).sort();
 for (const file of files) await db.transaction(tx=>tx.exec(readFileSync("supabase/migrations/"+file,"utf8")));
 const result=await db.query(`
 select p.proname as name, p.pronargs::int as arg_count,p.pronargdefaults::int as default_count,
 p.proretset as returns_set, pg_catalog.format_type(p.prorettype,null) as return_type,
 t.typtype as return_type_kind,
 coalesce((select jsonb_agg(jsonb_build_object('name',p.proargnames[a.pos], 'type',pg_catalog.format_type(a.typ,null)) order by a.pos)
   from unnest(p.proargtypes::oid[]) with ordinality a(typ,pos)), '[]'::jsonb) as args,
 coalesce((select jsonb_agg(distinct r.rolname order by r.rolname)
   from aclexplode(coalesce(p.proacl,'{}'::aclitem[])) x join pg_roles r on r.oid=x.grantee
   where x.privilege_type='EXECUTE' and r.rolname in ('anon','authenticated','service_role')), '[]'::jsonb) as roles
 from pg_proc p join pg_namespace n on n.oid=p.pronamespace join pg_type t on t.oid=p.prorettype
 where n.nspname='public' and p.prokind='f' order by p.proname,p.oid
 `);
 const entries=result.rows.filter(r=>r.roles.length>0).map(r=>{
   const args=r.args.map((a,i)=>({...a,optional:i>=r.arg_count-r.default_count}));
   const supported= r.roles.some(r=>r!=="service_role") && /^[a-z_][a-z0-9_]*$/.test(r.name) &&
      args.every(a=>typeof a.name==="string"&&/^[a-z_][a-z0-9_]*$/.test(a.name)&&supportedTypes.has(a.type));
   return {domain:domain(r.name),name:r.name,roles:r.roles,args,returns_set:r.returns_set,
     returns_record:r.return_type==="record"||r.return_type_kind==="c",
     return_type:r.return_type,native_candidate:supported};
 }).sort((a,b)=>a.domain.localeCompare(b.domain)||a.name.localeCompare(b.name)||JSON.stringify(a.args).localeCompare(JSON.stringify(b.args)));
 const catalog={schema:"emiguard-rpc-catalog-v1",source:"canonical SQL migration lineage",migration_count:files.length,entries};
 // Prepare every full and default-omitting SQL shape without invoking functions.
 const quoted = name => '"' + name + '"';
 function queryShape(e,args) {
   const cte=args.length ? `input as (select * from jsonb_to_record($1::text::jsonb) as v(${args.map(a=>quoted(a.name)+" "+a.type).join(",")}))` : "";
   const call=`public.${quoted(e.name)}(${args.map(a=>quoted(a.name)+" => input."+quoted(a.name)).join(",")})`;
   const from=args.length ? " from input" : "";
   const prefix=cte ? "with "+cte+" " : "";
   if(e.return_type==="void") return `with ${cte?cte+", ":""}invoked as materialized (select ${call}${from}) select 'null'::text from invoked`;
   if(e.returns_set){
     const lateral=args.length?" from input cross join lateral ":" from ";
     const alias=e.returns_record?" result":" result(value)";
     const value=e.returns_record?"to_jsonb(result)":"to_jsonb(result.value)";
     return prefix+`select coalesce(jsonb_agg(${value}),'[]'::jsonb)::text${lateral}${call}${alias}`;
   }
   return prefix+`select coalesce(to_jsonb(${call}),'null'::jsonb)::text${from}`;
 }
 let shapes=0;
 for (const entry of entries.filter(e=>e.native_candidate)) {
   const variants=[entry.args];
   if(entry.args.some(a=>a.optional)) variants.push(entry.args.filter(a=>!a.optional));
   for (const args of variants) {
     const sql=queryShape(entry,args);
     await db.exec(`prepare emi_catalog_check${args.length?" (text)":""} as ${sql}; deallocate emi_catalog_check;`);
     shapes++;
   }
 }
 console.log("Prepared",shapes,"native query shapes without executing any function");
 // One entry per line keeps review and transport compact; no source secrets.
 const json=`{\n  "schema": ${JSON.stringify(catalog.schema)},\n  "source": ${JSON.stringify(catalog.source)},\n  "migration_count": ${catalog.migration_count},\n  "entries": [\n`+entries.map(e=>"    "+JSON.stringify(e)).join(",\n")+"\n  ]\n}\n";
 if(process.argv.includes("--check")){
   const existing=readFileSync("backend-rust/contracts/rpc-catalog.json","utf8");
   if(existing!==json) throw Error("RPC catalog differs from current SQL migrations; regenerate before release");
 } else writeFileSync("backend-rust/contracts/rpc-catalog.json",json);
 // Generate real named Rust API functions grouped by domain. They all use the
 // same verified PostgreSQL dispatcher, rather than duplicate business logic.
 mkdirSync("backend-rust/src/modules",{recursive:true});
 const native=entries.filter(e=>e.native_candidate);
 const groups=[...new Set(native.map(e=>e.domain))].sort();
 const writeGenerated=(file,body)=>{
   if(process.argv.includes("--check")){
     if(readFileSync(file,"utf8")!==body)throw Error("Generated Rust API module stale: "+file);
   }else writeFileSync(file,body);
 };
 for(const group of groups){
   const items=native.filter(e=>e.domain===group);
   const body="// @generated from checked-in migration RPC contracts. Do not edit.\n"+
     "use crate::domain::{DomainError, NativeDomain, RpcOutput};\nuse crate::modules::RpcCredentials;\nuse serde_json::Value;\n\n"+
     items.map(e=>`#[rustfmt::skip]\npub async fn ${e.name}(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {\n    backend.call_rpc(Some("${e.domain}"), "${e.name}", credentials.api_key, credentials.bearer, input).await\n}\n`).join("\n")+
     `\n#[rustfmt::skip]\npub async fn dispatch(backend: &NativeDomain, name: &str, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {\n    match name {\n`+
     items.map(e=>`        "${e.name}" => ${e.name}(backend, credentials, input).await,\n`).join("")+
     '        _ => Err(DomainError::Plan(crate::rpc_catalog::PlanError::NotFound)),\n    }\n}\n';
   writeGenerated(`backend-rust/src/modules/${group}.rs`,body);
 }
 const index="// @generated from checked-in migration RPC contracts. Do not edit.\n"+
   "use crate::domain::{DomainError, NativeDomain, RpcOutput};\nuse serde_json::Value;\n\n"+
   groups.map(group=>`pub mod ${group};\n`).join("")+
   "\n#[derive(Clone, Copy)]\npub struct RpcCredentials<'a> {\n    pub api_key: Option<&'a str>,\n    pub bearer: Option<&'a str>,\n}\n\n"+
   `#[rustfmt::skip]\npub async fn dispatch(backend: &NativeDomain, domain: Option<&str>, name: &str, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {\n    let resolved = domain.or_else(|| crate::rpc_catalog::contracts().iter().find(|c| c.name == name && c.native_candidate).map(|c| c.domain.as_str()));\n    match resolved {\n`+
   groups.map(group=>`        Some("${group}") => ${group}::dispatch(backend, name, credentials, input).await,\n`).join("")+
   '        _ => Err(DomainError::Plan(crate::rpc_catalog::PlanError::NotFound)),\n    }\n}\n';
 writeGenerated("backend-rust/src/modules/mod.rs",index);
 // Native query inventory covers actual client-visible direct tables, not
 // storage buckets or private schemas. Preserve column-level grants and RLS.
 const tables=["agreements","cases","corporate_branches","corporate_company_settings","corporate_departments",
   "corporate_device_policies","corporate_recovery_incidents","customers","device_commands","device_heartbeats",
   "devices","entries","fg_families","financial_documents","kyc_documents","members","shops"];
 const tableResult=await db.query(`
   select c.relname as name, c.relrowsecurity as rls,
   coalesce((select jsonb_agg(jsonb_build_object('name',a.attname,'type',pg_catalog.format_type(a.atttypid,null),
      'read',has_column_privilege('authenticated',c.oid,a.attnum,'SELECT'),
      'insert',has_column_privilege('authenticated',c.oid,a.attnum,'INSERT'),
      'update',has_column_privilege('authenticated',c.oid,a.attnum,'UPDATE')) order by a.attnum)
      from pg_attribute a where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped),'[]'::jsonb) as columns,
   coalesce((select jsonb_agg(a.attname order by k.pos) from pg_index i
      cross join lateral unnest(i.indkey) with ordinality k(attnum,pos)
      join pg_attribute a on a.attrelid=c.oid and a.attnum=k.attnum
      where i.indrelid=c.oid and i.indisprimary),'[]'::jsonb) as primary_key
   from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public'
    and c.relkind='r' and c.relname=any($1::text[]) order by c.relname
 `,[tables]);
 if(tableResult.rows.length!==tables.length)throw Error("Direct client table catalog is incomplete");
 for(const row of tableResult.rows){
   if(!row.rls)throw Error("Native query table requires RLS: "+row.name);
   const columns=row.columns.filter(c=>c.read);
   if(!columns.length)throw Error("Native query table has no authenticated read columns: "+row.name);
   // Compile projection shape without fetching or mutating records.
   await db.exec(`prepare emi_table_check as select ${columns.map(c=>quoted(c.name)).join(",")} from public.${quoted(row.name)} limit 1; deallocate emi_table_check;`);
 }
 const tableJson=JSON.stringify({schema:"emiguard-native-table-catalog-v1",tables:tableResult.rows},null,2)+"\n";
 writeGenerated("backend-rust/contracts/table-catalog.json",tableJson);
 console.log("Verified RLS and authenticated column grants for",tableResult.rows.length,"direct client tables");
 console.log("Migrated",files.length,"files; explicit-grant functions",entries.length,"native candidates",entries.filter(e=>e.native_candidate).length);
 console.log("Unsupported/external-only:",entries.filter(e=>!e.native_candidate).map(e=>e.name).join(", "));
 console.log("Domains:",JSON.stringify(Object.fromEntries([...new Set(entries.map(e=>e.domain))].map(d=>[d,entries.filter(e=>e.domain===d).length]))));
} finally {await db.close();}
