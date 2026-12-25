import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { bootstrap } from "../admin-web/src/modules/data/lib/demo.ts";

test("Migration #21: manual control mode, owner AAL2 guard, unconfirmed admin closure & audit trail", async () => {
  const db = new PGlite({ extensions: { pgcrypto } });
  const ownerId = "50000000-0000-4000-8000-000000000001";
  const cashierId = "50000000-0000-4000-8000-000000000002";
  const otherOwnerId = "50000000-0000-4000-8000-000000000003";

  try {
    await db.exec(
      bootstrap +
        `
create schema if not exists storage;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text);
alter table storage.objects enable row level security;
create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,phone text,phone_confirmed_at timestamptz);
insert into auth.users(id,email,email_confirmed_at) values
  ('${ownerId}','owner@example.invalid',now()),
  ('${cashierId}','cashier@example.invalid',now()),
  ('${otherOwnerId}','other@example.invalid',now());
create function auth.jwt() returns jsonb language sql stable as $$ select jsonb_build_object('aal',current_setting('test.aal')) $$;
set test.aal='aal2';
set demo.uid='${ownerId}';`,
    );

    const files = readdirSync("supabase/migrations").filter((f) => f.endsWith(".sql")).sort();
    assert.ok(files.some((file) => file.startsWith("20261222180000_")));
    for (const file of files) {
      await db.transaction((tx) => tx.exec(readFileSync("supabase/migrations/" + file, "utf8")));
    }

    const q = async (sql: string) => (await db.query<any>(sql)).rows;
    const [{ id: shop }] = await q(`insert into public.shops(name, branches) values ('Manual Shop', array['Main','North']) returning id`);
    const [{ id: otherShop }] = await q(`insert into public.shops(name, branches) values ('Other Shop', array['Main']) returning id`);
    await q(`insert into public.members(shop, actor, role) values ('${shop}','${ownerId}','owner'),('${shop}','${cashierId}','cashier'),('${otherShop}','${otherOwnerId}','owner')`);

    await db.exec("set role authenticated");

    const targets = (project:string) => db.query<any>("select public.integration_targets($1,$2,'acc_123456') as row",[shop,project]);
    assert.equal((await targets("shivam-test")).rows[0].row.firebase,"shivam-test");
    await assert.rejects(targets("https://bad.invalid"),{code:"23514"});
    // Default manual_control_mode is TRUE
    const defaultMode = (await q(`select public.get_shop_manual_control_mode('${shop}') as m`))[0].m;
    assert.equal(defaultMode, true);

    // Owner toggles manual mode and toggles back
    assert.equal((await q(`select public.set_shop_manual_control_mode('${shop}', false) as m`))[0].m, false);
    assert.equal((await q(`select public.set_shop_manual_control_mode('${shop}', true) as m`))[0].m, true);

    // Cashier CANNOT toggle manual mode (42501)
    await db.exec(`set demo.uid='${cashierId}'`);
    await assert.rejects(targets("other-test"),{code:"42501"});
    assert.equal((await q(`select public.get_shop_manual_control_mode('${shop}') as m`))[0].m, true);
    await assert.rejects(
      q(`select public.set_shop_manual_control_mode('${shop}', false)`),
      { code: "42501" },
    );

    // Cross-shop owner CANNOT read or change manual mode (42501)
    await db.exec(`set demo.uid='${otherOwnerId}'`);
    await assert.rejects(
      q(`select public.get_shop_manual_control_mode('${shop}')`),
      { code: "42501" },
    );
    await assert.rejects(
      q(`select public.set_shop_manual_control_mode('${shop}', false)`),
      { code: "42501" },
    );

    // Create agreement & issue restore_access request; admin closure MUST mark provider_confirmed = false
    await db.exec(`set demo.uid='${ownerId}'`);
    const futureDue = (await q(`select (current_date + 30)::text as d`))[0].d;
    const sale = (
      await q(`select public.complete_new_sale(
        '${shop}', null, 'new', 'Manual Buyer', '9844400001',
        null, null, null,
        'ad_hoc_sale', null, 'Samsung', 'Galaxy S24', 'MAN-SN-001',
        null, null, 'Main', null,
        2000000, 500000, 0, 1200, 6, 'Flat', '${futureDue}'::date,
        'Manual Buyer', 'pending_scan', null, false, 'MAN-REF-01'
      ) as d`)
    )[0].d;

    const cmdId = (
      await q(`select public.issue_device_control_command('${shop}','${sale.agreement_id}','restore_access','Owner manual restore check') as id`)
    )[0].id;

    // Cashier CANNOT close command (42501)
    await db.exec(`set demo.uid='${cashierId}'`);
    await assert.rejects(
      q(`select public.complete_device_control_command('${shop}','${cmdId}')`),
      { code: "42501" },
    );

    // Owner closes request -> provider_confirmed MUST be FALSE, completion_source = admin_closed_unconfirmed!
    await db.exec(`set demo.uid='${ownerId}'`);
    await q(`select public.complete_device_control_command('${shop}','${cmdId}')`);
    const [cmdRow] = await q(`select status, completion_source, provider_confirmed from public.device_control_commands where id='${cmdId}'`);
    assert.equal(cmdRow.status, "completed");
    assert.equal(cmdRow.completion_source, "admin_closed_unconfirmed");
    assert.equal(cmdRow.provider_confirmed, false);
    const [delivery] = await q(`select status from public.device_commands where idempotency_key='ctrl:${cmdId}'`);
    assert.equal(delivery.status, "FAILED");

    const [summary]=await q(`select public.operations_summary('${shop}','Main') as info`);
    assert.equal(summary.info.failed,1);
    assert.equal(summary.info.pending,0);
    assert.equal(summary.info.noSignal,1);
    await assert.rejects(q(`select public.operations_summary('${shop}','Other')`),{code:'22023'});
    const signals=await q("select * from public.workspace_signals");
    assert.ok(signals.some(r=>r.topic==='devices'));
    assert.ok(signals.every(r=>r.shop===shop));
    await assert.rejects(q("delete from public.workspace_signals"),{code:"42501"});
    await db.exec(`set demo.uid='${cashierId}'`);
    await assert.rejects(q(`select public.operations_summary('${shop}')`),{code:'42501'});
    assert.equal((await q("select * from public.workspace_signals where topic='staff'")).length,0);
    const before=(await q("select revision from public.access_signals"))[0].revision;
    await db.exec(`set demo.uid='${ownerId}'`);
    await q(`select public.set_staff('${shop}','${cashierId}','remove')`);
    await db.exec(`set demo.uid='${cashierId}'`);
    assert.notEqual((await q("select revision from public.access_signals"))[0].revision,before);
    assert.equal((await q("select * from public.workspace_signals")).length,0);
    await db.exec(`set demo.uid='${ownerId}'`);
    const assign=async(action:string,branch:string,job="collection_agent",permissions=["agreements","collect"])=>{
      const data={actor:cashierId,job,permissions,branch,reason:"Manager approval"};
      return db.query("select public.branch_admin($1,$2,$3)",[shop,action,JSON.stringify(data)]);
    };
    await assert.rejects(assign("assign","North","auditor"),{code:"22023"});
    await assign("assign","North");
    await db.exec(`set demo.uid='${cashierId}'`);
    const branchData=async(action="read",params={})=>(await db.query<any>("select public.branch_workspace($1,$2,$3) as data",[shop,action,JSON.stringify(params)])).rows[0].data;
    assert.equal((await branchData()).agreements.length,0);
    assert.equal((await q("select * from public.entries")).length,0);
    await assert.rejects(q(`select public.retail_snapshot('${shop}')`),{code:"42501"});
    const post=()=>branchData("collect",{loan:sale.agreement_id,amount:1000,ref:"BRANCH-1"});
    await assert.rejects(post(),{code:"42501"});
    await assert.rejects(branchData("register",{model:"Invalid",serial:"TEST-01"}),{code:"42501"});
    await db.exec(`set demo.uid='${ownerId}'`);
    await assign("assign","Main");
    await db.exec(`set demo.uid='${cashierId}'`);
    const paid=await post();
    assert.ok(paid.receipt);
    assert.equal((await post()).receipt,paid.receipt);
    assert.equal(paid.agreements.length,1);
    await db.exec(`set demo.uid='${ownerId}'`);
    await assign("suspend","Main");
    await db.exec(`set demo.uid='${cashierId}'`);
    await assert.rejects(branchData(),{code:"42501"});
    await db.exec(`set demo.uid='${ownerId}'`);
    // Audit log recorded the unconfirmed closure & mode updates
    const audits = await q(`select event_type from public.compliance_audit_logs where shop='${shop}'`);
    assert.ok(audits.some((a: any) => a.event_type === "device_command.admin_closed_unconfirmed"));
    assert.ok(audits.some((a: any) => a.event_type === "device_control.manual_mode_updated"));
  } finally {
    await db.close();
  }
});
