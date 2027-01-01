import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
import {PGlite} from "@electric-sql/pglite";
import {pgcrypto} from "@electric-sql/pglite/contrib/pgcrypto";
import {bootstrap} from "../admin-web/src/modules/data/lib/demo.ts";
import {parseCompanyBranding} from "../admin-web/src/modules/corporate/lib/company-branding.ts";

test("existing branding read RPC masks invalid media paths and enforces company permissions and MFA",async()=>{
 const db=new PGlite({extensions:{pgcrypto}});
 const owner="30000000-0000-4000-8000-000000000021",other="30000000-0000-4000-8000-000000000022",platform="30000000-0000-4000-8000-000000000023";
 const query=async(sql:string,args:unknown[]=[]) => (await db.query<any>(sql,args)).rows;
 try{
  await db.exec(bootstrap+`
create schema if not exists storage;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text);
alter table storage.objects enable row level security;
create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,phone text,phone_confirmed_at timestamptz);
insert into auth.users(id,email,email_confirmed_at) values ('${owner}','owner@fixture.invalid',now()),('${other}','other@fixture.invalid',now()),('${platform}','platform@fixture.invalid',now());
create function auth.jwt() returns jsonb language sql stable as $$ select jsonb_build_object('aal',current_setting('test.aal')) $$;
set test.aal='aal2'; set demo.uid='${owner}';`);
  for(const file of readdirSync("supabase/migrations").filter(f=>f.endsWith(".sql")).sort())await db.transaction(tx=>tx.exec(readFileSync("supabase/migrations/"+file,"utf8")));
  await query("insert into emilock_private.platform_admins(actor,note) values($1,'fixture')",[platform]);
  await db.exec(`set demo.uid='${platform}'`);
  const [a,b]=await query("insert into public.shops(name,branches,management_mode) values('Synthetic A',array['HQ'],'corporate_mdm'),('Synthetic B',array['HQ'],'corporate_mdm') returning id");
  await query("insert into corporate_private.companies(company_id,state) values($1,'active'),($2,'active')",[a.id,b.id]);
  await query("insert into corporate_private.memberships(company_id,actor_id,role) values($1,$2,'company_owner'),($3,$4,'company_owner')",[a.id,owner,b.id,other]);
  const aLogo=a.id+"/branding/logo.png", bLogo=b.id+"/branding/logo.webp";
  await query("insert into public.corporate_company_settings(shop,logo_path,accent_color) values($1,$2,'#123456'),($3,$4,'#654321')",[a.id,aLogo,b.id,bLogo]);
  await db.exec(`set demo.uid='${owner}';set role authenticated`);
  const branding=(company:string)=>query("select * from public.corporate_company_branding($1)",[company]);
  assert.deepEqual(parseCompanyBranding(a.id,await branding(a.id)),{logo_path:aLogo,accent_color:"#123456"});
  await assert.rejects(branding(b.id),{code:"42501"});
  await db.exec("set test.aal='aal1'");await assert.rejects(branding(a.id),{code:"42501"});
  await db.exec(`set test.aal='aal2';set demo.uid='${other}'`);
  assert.deepEqual(parseCompanyBranding(b.id,await branding(b.id)),{logo_path:bLogo,accent_color:"#654321"});
  await assert.rejects(branding(a.id),{code:"42501"});
  await db.exec(`reset role;set demo.uid='${platform}'`);
  await query("update public.corporate_company_settings set logo_path=$2 where shop=$1",[b.id,aLogo]);
  await db.exec(`set demo.uid='${other}';set role authenticated`);
  assert.deepEqual(parseCompanyBranding(b.id,await branding(b.id)),{logo_path:null,accent_color:"#654321"});
  await db.exec("reset role;set role anon");await assert.rejects(branding(a.id),{code:"42501"});
 }finally{await db.close()}
});
