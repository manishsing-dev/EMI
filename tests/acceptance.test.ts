import {createHmac,createHash} from "node:crypto";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { bootstrap } from "../admin-web/src/modules/data/lib/demo.ts";

test("Clean blank DB applies all migrations with zero 42725 overloads and passes full §11 acceptance scenario", async (t) => {
  const db = new PGlite({ extensions: { pgcrypto } });
  const ownerId = "10000000-0000-4000-8000-000000000001";
  const otherOwnerId = "10000000-0000-4000-8000-000000000002";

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
  ('${otherOwnerId}','other@example.invalid',now());
create function auth.jwt() returns jsonb language sql stable as $$ select jsonb_build_object('aal',current_setting('test.aal')) $$;
set test.aal='aal2';
set demo.uid='${ownerId}';`,
    );

    const migrationFiles = readdirSync("supabase/migrations")
      .filter((f) => f.endsWith(".sql"))
      .sort();
    assert.ok(migrationFiles.includes("20261223001200_void_inventory_and_data_management.sql"));

    for (const file of migrationFiles) {
      await db.transaction((tx) =>
        tx.exec(readFileSync("supabase/migrations/" + file, "utf8")),
      );
    }

    const q = async (sql: string) => (await db.query<any>(sql)).rows;

    await t.test("zero complete_new_sale overload ambiguity (42725 regression guard)", async () => {
      const overloads = await q(`
        select n.nspname, p.proname, p.pronargs
        from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where p.proname = 'complete_new_sale'
        order by n.nspname
      `);
      assert.deepEqual(overloads, [
        { nspname: "emilock_private", proname: "complete_new_sale", pronargs: 29 },
        { nspname: "public", proname: "complete_new_sale", pronargs: 29 },
      ]);
    });

    await t.test("financial precision: flat 12%, reducing, zero-interest & rounding adjustment", async () => {
      const flat = await q(
        `select seq, amount::int from public.schedule(2000000, 500000, 0, 1200, 6, 'Flat', '2027-01-21'::date) order by seq`,
      );
      assert.equal(flat.length, 6);
      assert.equal(flat.reduce((s, r) => s + r.amount, 0), 1590000);
      assert.ok(flat.every((r) => r.amount === 265000));

      const zero = await q(
        `select seq, amount::int from public.schedule(1000000, 0, 0, 0, 3, 'Flat', '2027-01-21'::date) order by seq`,
      );
      assert.equal(zero.reduce((s, r) => s + r.amount, 0), 1000000);

      const reducing = await q(
        `select seq, amount::int from public.schedule(2000000, 500000, 25000, 1200, 6, 'Reducing', '2027-01-21'::date) order by seq`,
      );
      assert.equal(reducing.length, 6);
      assert.ok(reducing.reduce((s, r) => s + r.amount, 0) > 1525000);
    });

    await t.test("full §11 end-to-end sale, ₹100 partial payment, reversal, completion & release", async () => {
      const [{ id: shop }] = await q(
        `insert into public.shops(name, branches) values ('Acceptance Shop', array['Main']) returning id`,
      );
      await q(
        `insert into public.members(shop, actor, role) values ('${shop}', '${ownerId}', 'owner')`,
      );
      const [{ id: otherShop }] = await q(
        `insert into public.shops(name, branches) values ('Other Tenant', array['Main']) returning id`,
      );
      await q(
        `insert into public.members(shop, actor, role) values ('${otherShop}', '${otherOwnerId}', 'owner')`,
      );

      await db.exec("set role authenticated");

      const [{ id: deviceId }] = await q(
        `insert into public.devices(shop, model, serial, branch) values ('${shop}', 'QA Phone X', 'ACCEPT-SN-001', 'Main') returning id`,
      );
      const futureDue = (await q(`select (current_date + 30)::text as d`))[0].d;

      const sale = (
        await q(`select public.complete_new_sale(
          '${shop}', null, 'new', 'Acceptance Buyer', '9998887776',
          null, '1 Test St', 'Fictional §11 QA',
          'inventory', '${deviceId}', null, 'QA Phone X', 'ACCEPT-SN-001',
          null, null, 'Main', null,
          2000000, 500000, 0, 1200, 6, 'Flat', '${futureDue}'::date,
          'Acceptance Buyer', 'qr_generated', null, true, 'ACCEPT-REF-01'
        ) as data`)
      )[0].data;

      assert.ok(sale.agreement_id);
      assert.ok(sale.enrollment_token);
      const push = (token:string) => q(`select public.device_push('${sale.agreement_id}','${token}','fixture-registration-12345678')`);
      await assert.rejects(push("wrong"),{code:"42501"});
      await push(sale.enrollment_token);
      const [diagnostic] = await q(`select public.push_console('${shop}','${sale.agreement_id}') as result`);
      assert.equal(diagnostic.result.registered[0],sale.agreement_id);
      assert.ok(!JSON.stringify(diagnostic).includes("fixture-registration"));
      await assert.rejects(q("select public.claim_push()"),{code:"42501"});
      await db.exec("reset role");
      const [{job}]=await q("select public.claim_push() as job");
      assert.equal(job.token,"fixture-registration-12345678");
      assert.equal((await q("select public.claim_push() as job"))[0].job,null);
      await q(`select public.finish_push('${job.id}','${job.claim}','ACCEPTED')`);
      await db.exec("set role anon");
      await q(`select public.device_push('${sale.agreement_id}','${sale.enrollment_token}',null,'${job.id}')`);
      await db.exec("set role authenticated");
      assert.equal((await q(`select public.push_console('${shop}') as result`))[0].result.deliveries[0].state,"synced");

      const restore=()=>q(`select public.restoration_console('${shop}','${sale.agreement_id}','Customer requested access') as result`);
      await assert.rejects(restore(),/check-in/);
      await q(`select public.device_send_heartbeat('${sale.agreement_id}','SIMULATED_UNRESTRICTED','test',90,'wifi','${sale.enrollment_token}')`);
      const [{result:ticket}]=await restore();
      const key=createHash('sha256').update(sale.enrollment_token).digest();
      const mac=createHmac('sha256',key).update('EMIGUARD-RESTORE-1:'+sale.agreement_id+':'+ticket.expires).digest("hex");
      assert.equal(ticket.ticket,(ticket.expires.toString(16)+mac.slice(0,16)).toUpperCase());
      await assert.rejects(restore(),/30 seconds/);
      await db.exec("set role anon");
      await assert.rejects(restore(),{code:"42501"});
      const report=(credential:string)=>q(`select public.report_restoration('${sale.agreement_id}','${credential}',${ticket.expires})`);
      await assert.rejects(report("invalid"),{code:"42501"});
      await report(sale.enrollment_token);
      await report(sale.enrollment_token);
      await db.exec("set role authenticated");
      const [history]=await q(`select public.restoration_console('${shop}','${sale.agreement_id}') as r`);
      assert.ok(history.r.history[0].redeemed_at);
      assert.equal(history.r.ticket,null);
      // Double-selling the same inventory device is blocked
      await assert.rejects(
        q(`select public.complete_new_sale(
          '${shop}', '${sale.customer_id}', 'existing', 'Acceptance Buyer', '9998887776',
          null, null, null,
          'inventory', '${deviceId}', null, 'QA Phone X', 'ACCEPT-SN-001',
          null, null, 'Main', null,
          2000000, 500000, 0, 1200, 6, 'Flat', '${futureDue}'::date,
          'Acceptance Buyer', 'pending_scan', null, false, 'ACCEPT-REF-02'
        )`),
        { code: "23505" },
      );

      // Exercise service-only settlement in an isolated transaction.
      await db.exec("begin");
      const orderId = crypto.randomUUID();
      const reserve=()=>q(`select public.payment_link_console('${shop}','${sale.agreement_id}',12000,'${orderId}') as result`);
      assert.equal((await reserve())[0].result.fresh,true);
      assert.equal((await reserve())[0].result.fresh,false);
      const attach=()=>q(`select public.attach_payment_link('${shop}','${orderId}','plink_TEST','https://rzp.io/test')`);
      await assert.rejects(attach(),{code:"42501"}).catch(()=>{throw Error("unexpected privilege")});
      await db.exec("rollback");
      await db.exec("begin");
      await reserve();
      await db.exec("reset role");
      await attach();
      const settle=()=>q(`select public.reconcile_payment_link('${shop}','${orderId}','plink_TEST','event1','paid',12000,'pay_TEST') as status`);
      assert.equal((await settle())[0].status,"paid");
      assert.equal((await settle())[0].status,"paid");
      assert.equal((await q("select count(*)::int as n from public.entries where payment_mode='razorpay'"))[0].n,1);
      await db.exec("rollback");
      // Post ₹100 partial payment -> ₹15,800 remaining
      const [{ id: payId }] = await q(
        `select public.post_cash('${shop}', '${sale.agreement_id}', 10000, 'ACC-PAY-1') as id`,
      );
      const snap1 = (await q(`select public.retail_snapshot('${shop}') as s`))[0].s;
      const paid1 = snap1.payments.reduce((a: number, e: any) => a + Number(e.amount), 0);
      assert.equal(paid1, 10000);
      assert.equal(1590000 - paid1, 1580000);

      // Duplicate payment ref is idempotent via post_cash (returns same id, balance unchanged)
      const [{ id: dupPayId }] = await q(
        `select public.post_cash('${shop}', '${sale.agreement_id}', 10000, 'ACC-PAY-1') as id`,
      );
      assert.equal(dupPayId, payId);
      await assert.rejects(q(`select public.post_payment('${shop}','${sale.agreement_id}',10000,'ACC-PAY-1','upi')`),{code:"23505"});

      // Overpayment rejected
      await assert.rejects(
        q(`select public.post_cash('${shop}', '${sale.agreement_id}', 9999999, 'ACC-OVERPAY')`),
      );

      // Reversal without reason rejected
      await assert.rejects(
        q(`insert into public.entries(shop, loan, ref, amount, undo, reason) values ('${shop}', '${sale.agreement_id}', 'ACC-REV-BAD', -10000, '${payId}', '')`),
      );

      // Reverse ₹100 with reason -> ₹15,900 remaining; both entries remain
      await q(
        `insert into public.entries(shop, loan, ref, amount, undo, reason) values ('${shop}', '${sale.agreement_id}', 'ACC-REV-1', -10000, '${payId}', 'QA reversal check')`,
      );
      const snap2 = (await q(`select public.retail_snapshot('${shop}') as s`))[0].s;
      const paid2 = snap2.payments.reduce((a: number, e: any) => a + Number(e.amount), 0);
      assert.equal(snap2.payments.length, 2);
      assert.equal(paid2, 0);
      assert.equal(1590000 - paid2, 1590000);

      const [settled]=await q(`select public.post_cash('${shop}','${sale.agreement_id}',1590000,'ACC-TEMP') as id`);
      await q(`insert into public.entries(shop,loan,ref,amount,undo,reason)
        values ('${shop}','${sale.agreement_id}','ACC-TEMP-REV',-1590000,'${settled.id}','Settlement reversed')`);
      const [queue]=await q(`select count(*)::int as n from public.device_commands where loan='${sale.agreement_id}' and command_type='RELEASE_DEVICE' and status='QUEUED'`);
      assert.equal(queue.n,0);
      await assert.rejects(q(
        `select public.admin_device_release('${shop}', '${sale.agreement_id}', 'Before settlement')`
      ), {code:"22023"});
      // Complete full ₹15,900 repayment -> balance 0 & RELEASE_DEVICE auto-queued
      await q(
        `select public.post_cash('${shop}', '${sale.agreement_id}', 1590000, 'ACC-FINAL')`,
      );
      const [asset]=await q(`select device from public.agreements where id='${sale.agreement_id}'`);
      const recordReturn=()=>q(`select public.record_device_return('${shop}','${asset.device}','Customer returned handset')`);
      await assert.rejects(recordReturn(),/Confirm management release/);
      const link = (await q(`select public.manage_borrower_link('${shop}','${sale.agreement_id}',false) as code`))[0].code;
      await db.exec("set role anon");
      await assert.rejects(q(`select public.device_poll_commands('${sale.agreement_id}','${link}')`),{code:"42501"});
      await assert.rejects(q(`select public.read_borrower_link('${sale.agreement_id}','${sale.enrollment_token}')`),{code:"42501"});
      const finalStatus = (
        await q(`select public.borrower_status_by_token('${sale.agreement_id}', '${sale.enrollment_token}') as s`)
      )[0].s;
      assert.equal(finalStatus.balance, 0);
      assert.equal(finalStatus.compliance_state, "UNLOCK_PENDING");

      await assert.rejects(q(`select public.device_poll_commands('${sale.agreement_id}', null)`), { code: "42501" });
      const cmds = (
        await q(`select public.device_poll_commands('${sale.agreement_id}', '${sale.enrollment_token}') as c`)
      )[0].c;
      const releaseCmd = cmds.find((c: any) => c.command_type === "RELEASE_DEVICE");
      assert.ok(releaseCmd, "RELEASE_DEVICE command must be queued on ₹0 balance");

      await assert.rejects(q(`select public.device_ack_command('${sale.agreement_id}', '${releaseCmd.id}', 'ACKED', null, 'invalid')`), {code:"42501"});
      const adminReleaseStatus = async () => (await q(
        `select public.admin_device_release('${shop}', '${sale.agreement_id}') as state`
      ))[0].state;
      await assert.rejects(adminReleaseStatus(), {code:"42501"});
      await db.exec("set role authenticated");
      const pendingRelease = await adminReleaseStatus();
      assert.equal(pendingRelease.status, "delivered");
      assert.equal(pendingRelease.reference, releaseCmd.id);
      assert.equal(pendingRelease.eligible, false);
      const retryRelease = (await q(
        `select public.admin_device_release('${shop}', '${sale.agreement_id}', 'Retry after a lost response') as state`
      ))[0].state;
      assert.deepEqual(retryRelease, pendingRelease);
      await db.exec("set role anon");
      // After device confirms OS ownership release, state transitions to RELEASED_COMPLETED
      await q(`select public.device_ack_command('${sale.agreement_id}', '${releaseCmd.id}', 'ACKED', null, '${sale.enrollment_token}')`);
      // Lost responses can retry this exact confirmation, but the token cannot read data.
      await q(`select public.device_ack_command('${sale.agreement_id}', '${releaseCmd.id}', 'ACKED', null, '${sale.enrollment_token}')`);
      await assert.rejects(q(`select public.device_poll_commands('${sale.agreement_id}', '${sale.enrollment_token}')`), {code:"42501"});
      await db.exec("reset role");
      const [result] = await q(`select emilock_private.derive_compliance_state('${shop}','${sale.agreement_id}') as state`);
      assert.equal(result.state, "RELEASED_COMPLETED");

      await db.exec("set role anon");
      const readLink = () => q(`select public.read_borrower_link('${sale.agreement_id}','${link}') as info`);
      assert.equal((await readLink())[0].info.release_receipt.reference, releaseCmd.id);
      await db.exec("set role authenticated");
      const verifiedRelease = await adminReleaseStatus();
      assert.equal(verifiedRelease.status, "confirmed");
      assert.equal(verifiedRelease.reference, releaseCmd.id);
      await db.exec("set role authenticated");
      await recordReturn();
      await q(`select public.manage_borrower_link('${shop}','${sale.agreement_id}',true)`);
      await assert.rejects(readLink(),{code:"42501"});
      await db.exec(`reset role;insert into public.members(shop,actor,role) values('${shop}','${otherOwnerId}','cashier');set role authenticated;set demo.uid='${otherOwnerId}'`);
      const returns=async(action:string,data:object)=>(await db.query<any>("select public.return_console($1,$2,$3) as items",[shop,action,JSON.stringify(data)])).rows[0].items;
      const [request]=await returns("request",{loan:sale.agreement_id,device:deviceId,customer:sale.customer_id,condition:"resalable",refund:5000,reason:"Packaging error",verified:true});
      const approval={id:request.id,reason:"Checked handset"};
      await assert.rejects(returns("approve",approval),{code:"42501"});
      await db.exec(`set demo.uid='${ownerId}'`);
      assert.equal((await returns("approve",approval))[0].state,"approved");
      const paid={id:request.id,reference:"CASH-R-1234",mode:"cash"};
      await assert.rejects(returns("complete",paid),/Open your till/);
      await q(`select public.cash_shift('${shop}','Main','open','${shop}',0,10000)`);
      assert.equal((await returns("complete",paid))[0].state,"completed");
      await assert.rejects(returns("complete",paid));
      const [after]=await q(`select public.cash_shift('${shop}','Main','list') as shifts`);
      assert.equal(after.shifts[0].events[1].amount,-5000);
      assert.equal((await q(`select sold from public.devices where id='${deviceId}'`))[0].sold,false);
      await q(`select public.set_staff('${shop}','${otherOwnerId}','remove')`);
      // Cross-tenant owner isolation verified
      await db.exec(`set role authenticated; set demo.uid='${otherOwnerId}';`);
      await assert.rejects(q(`select public.retail_snapshot('${shop}')`), { code: "42501" });
      await db.exec(`reset role; set demo.uid='${ownerId}';`);
      const auditCount = (
        await q(`select count(*)::int as n from public.audit_events where shop='${shop}'`)
      )[0].n;
      assert.ok(auditCount >= 4, `Expected audit events >= 4, got ${auditCount}`);
    });
  } finally {
    await db.close();
  }
});
