import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
import {PGlite} from "@electric-sql/pglite";
import {pgcrypto} from "@electric-sql/pglite/contrib/pgcrypto";
import {bootstrap} from "../admin-web/src/modules/data/lib/demo.ts";
import {parseSupportCases,parseSupportMessages} from "../admin-web/src/modules/corporate/lib/support-inbox.ts";

test("existing support RPCs enforce MFA, company scope, platform role and bounded results on migrated SQL",async()=>{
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
  for(const [company,actor] of [[a.id,owner],[b.id,other]])await query(
   "insert into corporate_private.support_cases(company_id,created_by,subject,updated_at) select $1,$2,'Fixture case '||g,now()+g*interval '1 second' from generate_series(1,52) g",[company,actor]);
  const [ticket]=await query("select id from corporate_private.support_cases where company_id=$1 order by updated_at desc limit 1",[a.id]);
  await query("insert into corporate_private.support_case_messages(company_id,case_id,actor_id,author_scope,body,sent_at) select $1,$2,$3,'company','Fixture message '||g,now()+g*interval '1 second' from generate_series(1,103) g",[a.id,ticket.id,owner]);
  await db.exec(`set demo.uid='${owner}';set role authenticated`);
  const list=(company:string|null,global=false)=>query("select * from public.corporate_support_cases($1,$2)",[company,global]);
  const msgs=(company:string,caseId:string,global=false)=>query("select * from public.corporate_support_messages($1,$2,$3)",[company,caseId,global]);
  const asWire=(rows:unknown)=>JSON.parse(JSON.stringify(rows));
  const cases=parseSupportCases(asWire(await list(a.id)),a.id,false);
  assert.equal(cases.length,50);assert.equal(cases[0].subject,"Fixture case 52");assert.equal(cases.at(-1)?.subject,"Fixture case 3");
  const messages=parseSupportMessages(asWire(await msgs(a.id,ticket.id)));assert.equal(messages.length,100);assert.equal(messages[0].body,"Fixture message 103");assert.equal(messages.at(-1)?.body,"Fixture message 4");
  await assert.rejects(list(b.id),{code:"42501"});await assert.rejects(msgs(b.id,ticket.id),{code:"42501"});
  await assert.rejects(list(null,true),{code:"42501"});
  await db.exec("set test.aal='aal1'");await assert.rejects(list(a.id),{code:"42501"});
  await assert.rejects(msgs(a.id,ticket.id),{code:"42501"});
  await db.exec(`set test.aal='aal2';set demo.uid='${platform}'`);
  assert.equal(parseSupportCases(asWire(await list(null,true)),undefined,true).length,50);
  assert.equal(parseSupportMessages(asWire(await msgs(a.id,ticket.id,true))).length,100);
  await assert.rejects(list(a.id,false),{code:"42501"});
  await db.exec("set test.aal='aal1'");await assert.rejects(list(null,true),{code:"42501"});
  await db.exec("reset role;set role anon");await assert.rejects(list(a.id),{code:"42501"});
 }finally{await db.close()}
});
