import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync,readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { bootstrap } from '../admin-web/src/modules/data/lib/demo.ts';

test('bounded inventory candidates preserve pagination, filtering, and tenant/role isolation',async()=>{
 const db=new PGlite({extensions:{pgcrypto}});
 const owner='30000000-0000-4000-8000-000000000021';
 const platform='30000000-0000-4000-8000-000000000023';
 const other='30000000-0000-4000-8000-000000000022';
 const migration='20261230050000_corporate_inventory_bounded_page.sql';
 type Page={assets:{id:string;asset_tag:string;employee_code:string|null;assigned:boolean;enrollment:string}[];usage:unknown};
 const query=async(sql:string,params:unknown[]=[]) => (await db.query<any>(sql,params)).rows;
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
  for(const file of readdirSync('supabase/migrations').filter(f=>f.endsWith('.sql')&&f!==migration).sort())
   await db.transaction(tx=>tx.exec(readFileSync('supabase/migrations/'+file,'utf8')));
  await query("insert into emilock_private.platform_admins(actor,note) values($1,'fixture')",[platform]);
  await db.exec(`set demo.uid='${platform}'`);
  const [a,b]=await query("insert into public.shops(name,branches,management_mode) values('Synthetic A',array['HQ'],'corporate_mdm'),('Synthetic B',array['HQ'],'corporate_mdm') returning id");
  await query("insert into corporate_private.companies(company_id,state) values($1,'active'),($2,'active')",[a.id,b.id]);
  await query("insert into corporate_private.memberships(company_id,actor_id,role) values($1,$2,'company_owner'),($3,$4,'company_owner')",[a.id,owner,b.id,other]);
  for(const company of [a.id,b.id])await query("insert into public.corporate_assets(company_id,asset_tag,display_name) select $1,'TAG-'||lpad(g::text,5,'0'),'Synthetic '||g from generate_series(1,5000) g",[company]);
  const [employee]=await query("insert into public.corporate_employees(shop,name,employee_code) values($1,'Synthetic Employee','PRIVATE-CODE') returning id",[a.id]);
  await query("insert into public.corporate_asset_assignments(company_id,asset_id,employee_id,assigned_by) select company_id,id,$2,$3 from public.corporate_assets where company_id=$1 and asset_tag in ('TAG-00002','TAG-04999')",[a.id,employee.id,owner]);
  await query("insert into corporate_private.enrollment_reservations(company_id,asset_id,requested_by,expires_at) select company_id,id,$2,now()+interval '1 hour' from public.corporate_assets where company_id=$1 and asset_tag='TAG-05000'",[a.id,owner]);
  await query("insert into corporate_private.device_identities(company_id,asset_id,credential_digest,provider_device_reference,issued_at,expires_at,revoked_at) select company_id,id,decode(md5(asset_tag),'hex'),'fixture-'||asset_tag,now()-interval '2 days',case when asset_tag='TAG-04998' then now()-interval '1 day' else now()+interval '1 day' end,case when asset_tag='TAG-04997' then now() else null end from public.corporate_assets where company_id=$1 and asset_tag in ('TAG-04996','TAG-04997','TAG-04998')",[a.id]);
  await db.exec(`set demo.uid='${owner}'`);
  await db.exec('analyze public.corporate_assets; analyze public.corporate_asset_assignments; analyze corporate_private.enrollment_reservations; set role authenticated;');
  const page=async(company:string,q='',state='all',after:string|null=null):Promise<Page> => (await query('select public.corporate_inventory_page($1,$2,$3,$4) as page',[company,q,state,after]))[0].page;
  const patterns:[string,string,string|null][]=[['','all',null],['','all','TAG-00025'],['','all','TAG-04990'],['TAG-04999','all',null],['','assigned',null],['','reserved',null],['PRIVATE-CODE','all',null],['%','all',null],['','bound',null],['','expired',null],['','available','TAG-04995']];
  const baseline:Page[]=[];
  for(const [q,state,after] of patterns)baseline.push(await page(a.id,q,state,after));
  assert.equal(baseline[0].assets.length,26);
  assert.equal(baseline[1].assets[0].asset_tag,'TAG-00026');
  assert.equal(baseline[2].assets.length,10);
  assert.equal(baseline[3].assets[0].asset_tag,'TAG-04999');
  assert.equal(baseline[4].assets.length,2);
  assert.equal(baseline[5].assets[0].asset_tag,'TAG-05000');
  assert.equal(baseline[6].assets.length,2);
  assert.equal(baseline[7].assets.length,0);
  assert.deepEqual(baseline[8].assets.map(r=>r.asset_tag),['TAG-04996']);
  assert.deepEqual(baseline[9].assets.map(r=>r.asset_tag),['TAG-04998']);
  assert.deepEqual(baseline[10].assets.map(r=>r.asset_tag),['TAG-04996','TAG-04997','TAG-04998','TAG-05000']);
  const oldStart=performance.now();for(let i=0;i<20;i++)await page(a.id,'','all','TAG-02500');const oldMs=performance.now()-oldStart;
  await db.exec('reset role');
  await db.exec(readFileSync('supabase/migrations/'+migration,'utf8'));
  await db.exec('set role authenticated');
  for(let i=0;i<patterns.length;i++) assert.deepEqual(await page(a.id,...patterns[i]),baseline[i],JSON.stringify(patterns[i]));
  const newStart=performance.now();for(let i=0;i<20;i++)await page(a.id,'','all','TAG-02500');const newMs=performance.now()-newStart;
  console.log(`Synthetic inventory 10,000 total assets; 20 mid-page reads baseline ${oldMs.toFixed(1)}ms, bounded ${newMs.toFixed(1)}ms (PGlite, not production SLA)`);
  // The existing compliance RPC is the only authority for page and filter scope.
  const report=(company:string,after:string|null=null,exceptions=false)=>query(
   'select * from public.corporate_compliance_page($1,$2,$3)',[company,after,exceptions]);
  const report1=await report(a.id);
  assert.equal(report1.length,51);
  assert.equal(report1[0].asset_tag,'TAG-00001');
  assert.equal(report1[49].asset_tag,'TAG-00050');
  assert.equal((await report(a.id,report1[49].asset_tag))[0].asset_tag,'TAG-00051');
  assert.equal((await report(a.id,'TAG-04990')).length,10);
  assert.equal((await report(a.id,'TAG-05000')).length,0);
  assert.equal((await report(a.id,null,true)).length,51);
  assert.equal(report1.some(r=>'employee_code' in r),false);
  await assert.rejects(report(b.id),{code:'42501'});
  await assert.rejects(page(b.id),{code:'42501'});
  await assert.rejects(page(a.id,'','all','x'.repeat(101)),{code:'22023'});
  await db.exec("set test.aal='aal1'");await assert.rejects(page(a.id),{code:'42501'});await assert.rejects(report(a.id),{code:'42501'});
  await db.exec("reset role; set test.aal='aal2'");
  await query("update corporate_private.memberships set role='it_admin' where company_id=$1 and actor_id=$2",[a.id,owner]);
  await db.exec('set role authenticated');
  await assert.rejects(report(a.id),{code:'42501'});
  const redacted=await page(a.id);
  assert.equal(redacted.assets[1].assigned,true);assert.equal(redacted.assets[1].employee_code,null);
  assert.equal((await page(a.id,'PRIVATE-CODE')).assets.length,0);
  await db.exec("reset role; set role anon");await assert.rejects(page(a.id),{code:'42501'});await assert.rejects(report(a.id),{code:'42501'});
 }finally{await db.close()}
});
