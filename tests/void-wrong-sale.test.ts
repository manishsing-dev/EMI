import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { bootstrap } from "../admin-web/src/modules/data/lib/demo.ts";

test("Migration #22: owner AAL2 safe void wrong sale frees device, preserves ledger & blocks paid/disputed sales", async () => {
  const db = new PGlite({ extensions: { pgcrypto } });
  const ownerId = "60000000-0000-4000-8000-000000000001";
  const cashierId = "60000000-0000-4000-8000-000000000002";
  const otherOwnerId = "60000000-0000-4000-8000-000000000003";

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
    assert.ok(files.length >= 34);
    for (const file of files) {
      await db.transaction((tx) => tx.exec(readFileSync("supabase/migrations/" + file, "utf8")));
    }

    const q = async (sql: string) => (await db.query<any>(sql)).rows;
    const [{ id: shop }] = await q(`insert into public.shops(name, branches) values ('Void Test Shop', array['Main']) returning id`);
    const [{ id: otherShop }] = await q(`insert into public.shops(name, branches) values ('Other Shop', array['Main']) returning id`);
    await q(`insert into public.members(shop, actor, role) values ('${shop}','${ownerId}','owner'),('${shop}','${cashierId}','cashier'),('${otherShop}','${otherOwnerId}','owner')`);

    await db.exec("set role authenticated");

    const [{id:unused}] = await q(`insert into public.customers(shop,name,phone) values ('${shop}','Unused','9000000001') returning id`);
    const [{id:stock}] = await q(`insert into public.devices(shop,model,serial,branch) values ('${shop}','Unused','TEST-STOCK','Main') returning id`);
    const archive=(kind:string,id:string,flag:boolean)=>q(`select public.archive_records('${shop}','${kind}',array['${id}'::uuid],${flag},'Wrong record')`);
    await db.exec(`set demo.uid='${cashierId}'`);
    await assert.rejects(archive('customer',unused,true),{code:'42501'});
    await db.exec(`set demo.uid='${ownerId}'`);
    await archive('customer',unused,true);
    await archive('device',stock,true);
    const [{data:archived}] = await q(`select public.retail_snapshot('${shop}') as data`);
    assert.ok(archived.customers[0].archived_at && archived.devices[0].archived_at);
    await archive('customer',unused,false);
    await archive('device',stock,false);
    const futureDue = (await q(`select (current_date + 30)::text as d`))[0].d;
    const sale = (
      await q(`select public.complete_new_sale(
        '${shop}', null, 'new', 'Test Buyer', '9855500001',
        null, null, null,
        'ad_hoc_sale', null, 'Samsung', 'Galaxy A55', 'VOID-SN-001',
        null, null, 'Main', null,
        2000000, 500000, 0, 1200, 6, 'Flat', '${futureDue}'::date,
        'Test Buyer', 'pending_scan', null, true, 'VOID-REF-01'
      ) as d`)
    )[0].d;

    const [{customer:linked}] = await q(`select customer from public.agreements where id='${sale.agreement_id}'`);
    await assert.rejects(archive('customer',linked,true),{code:'22023'});
    // Queue a pending device control command & QR session to confirm cleanup
    await q(`select public.issue_device_control_command('${shop}','${sale.agreement_id}','restore_access','Test restore')`);
    await q(`select public.issue_qr_session('${shop}','${sale.agreement_id}','customer_link',60)`);

    // Short reason rejected (22023)
    await assert.rejects(
      q(`select public.void_wrong_sale('${shop}','${sale.agreement_id}','no')`),
      { code: "22023" },
    );

    // Cashier & cross-shop owner rejected (42501)
    await db.exec(`set demo.uid='${cashierId}'`);
    await assert.rejects(
      q(`select public.void_wrong_sale('${shop}','${sale.agreement_id}','Entered wrong phone by mistake')`),
      { code: "42501" },
    );
    await db.exec(`set demo.uid='${otherOwnerId}'`);
    await assert.rejects(
      q(`select public.void_wrong_sale('${shop}','${sale.agreement_id}','Cross-shop attempt')`),
      { code: "42501" },
    );

    // Owner cannot void while net payment exists
    await db.exec(`set demo.uid='${ownerId}'`);
    const shift = (action:string, revision:number, amount=0, note="") => q(
      `select public.cash_shift('${shop}','Main','${action}','${shop}',${revision},${amount},'${note}') as result`,
    ).then(([row])=>row.result[0]);
    await db.exec(`set demo.uid='${cashierId}'`);
    await shift("open",0,500);
    const [{ id: payId }] = await q(`insert into public.entries(shop, loan, ref, amount) values ('${shop}','${sale.agreement_id}','PAY-VOID-1',100000) returning id`);
    assert.equal((await shift("list",0)).events[1].amount,100000);
    await assert.rejects(shift("expense",1,100,"travel"),/Shift changed/);
    await shift("expense",2,100,"travel");
    await shift("refund",3,400,"return 01");
    await assert.rejects(shift("submit",4,500),/variance/);
    await shift("submit",4,100000);
    await assert.rejects(shift("approve",5),{code:"42501"});
    await db.exec(`set demo.uid='${ownerId}'`);
    assert.equal((await shift("approve",5)).state,"approved");
    await assert.rejects(shift("reopen",6),/reason/);
    assert.equal((await shift("reopen",6,0,"Recount required")).state,"recount");
    await assert.rejects(
      q(`select public.void_wrong_sale('${shop}','${sale.agreement_id}','Entered wrong IMEI')`),
      { code: "22023" },
    );

    const close = (args = "'read'") => q(
      `select public.cash_close('${shop}', (now() at time zone 'Asia/Kolkata')::date, ${args}) as result`,
    ).then(([row]) => row.result);
    assert.equal((await close()).expected, 100000);
    await db.exec(`set demo.uid='${otherOwnerId}'`);
    await assert.rejects(close(), {code:"42501"});
    await db.exec(`set demo.uid='${cashierId}'`);
    await assert.rejects(close("'submit',null,0,'',1"), /variance/);
    const count = await close("'submit',null,100000,'',1");
    const approve = `'approve','${count.latest.id}',null,'',1`;
    await assert.rejects(close(approve), {code:"42501"});
    await assert.rejects(close("'submit',null,100000,'',1"), /changed/);
    await db.exec(`set demo.uid='${ownerId}'`);
    assert.ok((await close(approve)).latest.approved_at);
    await assert.rejects(close(approve), /pending/);
    // Reversing payment brings net back to 0; open dispute blocks voiding
    await q(`insert into public.entries(shop, loan, ref, amount, undo, reason) values ('${shop}','${sale.agreement_id}','REV-VOID-1',-100000,'${payId}','Reversing mistake')`);
    assert.equal((await close()).expected, 0);
    await assert.rejects(close(approve), /changed/);
    const revised = await close(`'submit','${count.latest.id}',0,'',2`);
    assert.equal(revised.latest.revision, 2);
    await assert.rejects(close(`'approve','${revised.latest.id}',null,'',2`), {code:"42501"});
    const [{ id: caseId }] = await q(`insert into public.cases(shop, loan, reason) values ('${shop}','${sale.agreement_id}','Test dispute') returning id`);
    await assert.rejects(
      q(`select public.void_wrong_sale('${shop}','${sale.agreement_id}','Entered wrong IMEI')`),
      { code: "22023" },
    );

    // Resolving dispute allows voiding
    await q(`update public.cases set resolution = 'Closed after review' where id = '${caseId}'`);
    await q(`select public.void_wrong_sale('${shop}','${sale.agreement_id}','Entered wrong IMEI — re-entering')`);

    // Agreement hidden from retail_snapshot; device released & re-sellable!
    const snap = (await q(`select public.retail_snapshot('${shop}') as s`))[0].s;
    assert.equal(snap.loans.length, 0);
    assert.equal(snap.plan.length, 0);
    const devCheck = (await q(`select public.check_device_identifiers('${shop}','VOID-SN-001') as d`))[0].d;
    assert.equal(devCheck.match, "available_inventory");

    // Audit record written & pending command cancelled
    const audits = await q(`select event_type from public.compliance_audit_logs where shop='${shop}'`);
    assert.ok(audits.some((a: any) => a.event_type === "agreement.voided"));
    const [cmd] = await q(`select status, completion_source from public.device_control_commands where loan='${sale.agreement_id}'`);
    assert.equal(cmd.status, "cancelled");
    assert.equal(cmd.completion_source, "cancelled");

    // Re-creating the corrected sale on the exact same phone SUCCEEDS!
    const resold = (
      await q(`select public.complete_new_sale(
        '${shop}', '${sale.customer_id}', 'existing', 'Test Buyer', '9855500001',
        null, null, null,
        'inventory', '${sale.device_id}', 'Samsung', 'Galaxy A55', 'VOID-SN-001',
        null, null, 'Main', null,
        2200000, 500000, 0, 1200, 6, 'Flat', '${futureDue}'::date,
        'Test Buyer', 'pending_scan', null, true, 'VOID-REF-02'
      ) as d`)
    )[0].d;
    assert.ok(resold.agreement_id);
    assert.notEqual(resold.agreement_id, sale.agreement_id);
  } finally {
    await db.close();
  }
});
