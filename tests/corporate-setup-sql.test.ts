import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
import {PGlite} from "@electric-sql/pglite";
import {pgcrypto} from "@electric-sql/pglite/contrib/pgcrypto";
import {bootstrap} from "../admin-web/src/modules/data/lib/demo.ts";
import {parseSetupProgress,parseCompanyNotices,parseCompanyMembers} from "../admin-web/src/modules/corporate/lib/company-setup.ts";

test("existing setup, notices and bounded member-directory RPCs enforce company and MFA scope",async()=>{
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
  await query("insert into corporate_private.support_cases(company_id,created_by,subject) values($1,$2,'Fixture support case')",[a.id,owner]);
  await query("insert into auth.users(id,email,email_confirmed_at) select gen_random_uuid(),'fixture-'||g||'@example.invalid',now() from generate_series(1,103) g");
  await query("insert into corporate_private.memberships(company_id,actor_id,role) select $1,id,'viewer' from auth.users where email like 'fixture-%'",[a.id]);
  await db.exec(`set demo.uid='${owner}';set role authenticated`);
  const setup=(company:string)=>query("select public.corporate_onboarding($1) as data",[company]);
  const notices=(company:string)=>query("select * from public.corporate_workspace_notices($1)",[company]);
  const members=(company:string)=>query("select * from public.corporate_list_company_members($1)",[company]);
  const asWire=(x:unknown)=>JSON.parse(JSON.stringify(x,(_,v)=>typeof v==="bigint"?v.toString():v));
  assert.equal(parseSetupProgress((await setup(a.id))[0].data).membership_manage,true);
  assert.equal(parseCompanyNotices(asWire(await notices(a.id))).find(n=>n.kind==="support_open")?.item_count,1);
  assert.equal(parseCompanyMembers(await members(a.id)).length,100);
  await assert.rejects(setup(b.id),{code:"42501"});await assert.rejects(notices(b.id),{code:"42501"});await assert.rejects(members(b.id),{code:"42501"});
  await db.exec("set test.aal='aal1'");await assert.rejects(setup(a.id),{code:"42501"});await assert.rejects(notices(a.id),{code:"42501"});await assert.rejects(members(a.id),{code:"42501"});
  await db.exec(`set test.aal='aal2';set demo.uid='${other}'`);assert.deepEqual(parseCompanyNotices(asWire(await notices(b.id))),[]);
  await assert.rejects(members(a.id),{code:"42501"});
  await db.exec("reset role");const [viewer]=await query("select actor_id from corporate_private.memberships where company_id=$1 and role='viewer' limit 1",[a.id]);
  await db.exec(`set demo.uid='${viewer.actor_id}';set role authenticated`);
  assert.deepEqual(parseCompanyNotices(asWire(await notices(a.id))),[]);
  await assert.rejects(setup(a.id),{code:"42501"});await assert.rejects(members(a.id),{code:"42501"});
  await db.exec("reset role;set role anon");await assert.rejects(members(a.id),{code:"42501"});
 }finally{await db.close()}
});
