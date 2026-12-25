import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { bootstrap, seed, session, shop } from "../admin-web/src/modules/data/lib/demo.ts";

const sql = (file: string) =>
  readFileSync("supabase/migrations/" + file + ".sql", "utf8");

test("RBI-2026 device financing controls", async (t) => {
  const db = new PGlite();
  const ownerId = shop;
  const cashierId = "00000000-0000-4000-8000-000000000002";
  const customerAuthId = "00000000-0000-4000-8000-000000000003";
  const otherOwnerId = "00000000-0000-4000-8000-000000000004";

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
  ('${customerAuthId}','buyer@example.invalid',now()),
  ('${otherOwnerId}','other@example.invalid',now());
create function auth.jwt() returns jsonb language sql stable as $$ select jsonb_build_object('aal',current_setting('test.aal')) $$;
set test.aal='aal2';` +
        sql("20261220160209_core") +
        seed +
        sql("20261220160211_staff_access") +
        sql("20261220160214_staff_management") +
        sql("20261220160346_verified_onboarding") +
        sql("20261220161000_private_records") +
        sql("20261220161100_cash_payment_retry") +
        sql("20261220161200_dispute_collection_holds") +
        sql("20261220161300_customer_portal") +
        sql("20261220161400_retail_enrollment") +
        sql("20261220161500_customer_downloads") +
        sql("20261220161600_enrollment_lookup") +
        sql("20261222070000_device_financing_controls") +
        session,
    );

    const q = async (text: string) => (await db.query<any>(text)).rows;

    await db.exec(`
      reset role;
      insert into public.members(shop, actor, role) values ('${shop}', '${cashierId}', 'cashier');
      insert into public.shops(id, name) values ('${otherOwnerId}', 'Other Shop');
      insert into public.members(shop, actor, role) values ('${otherOwnerId}', '${otherOwnerId}', 'owner');
      set role authenticated;
    `);

    // Create a fresh customer, device, and agreement for deterministic DPD control.
    await q(
      `insert into customers(shop,name,phone) values('${shop}','RBI Test Buyer','9876500001')`,
    );
    const [{ id: customerId }] = await q(
      `select id from customers where shop='${shop}' and name='RBI Test Buyer'`,
    );
    const [{ branch: configuredBranch }] = await q(
      `select branches[1] as branch from shops where id='${shop}'`,
    );
    await q(
      `insert into devices(shop,model,serial,branch) values('${shop}','Test Phone','RBI-TEST-001','${configuredBranch}')`,
    );
    const [{ id: deviceId }] = await q(
      `select id from devices where shop='${shop}' and model='Test Phone'`,
    );
    await q(
      `insert into agreements(shop,customer,device,price,deposit,fee,bps,months,method,first_due,signer)
       values('${shop}','${customerId}','${deviceId}',100000,0,0,0,2,'Flat',(now() at time zone 'Asia/Kolkata')::date,'RBI Test Buyer')`,
    );
    const [{ id: loanId }] = await q(
      `select id from agreements where shop='${shop}' and device='${deviceId}'`,
    );

    const issue = (action: string, reason = "Compliance test") =>
      q(
        `select issue_device_control_command('${shop}','${loanId}','${action}','${reason}') as id`,
      );
    const notice = (type: string, note = "Notice logged") =>
      q(
        `select record_device_notice('${shop}','${loanId}','${type}','sms','${note}') as id`,
      );
    const setDueOffset = (daysAgo: number) =>
      db.exec(
        `reset role; update public.installments set due=(now() at time zone 'Asia/Kolkata')::date - ${daysAgo} where shop='${shop}' and loan='${loanId}' and seq=1; set role authenticated;`,
      );

    await t.test("blocks partial restriction before 30 DPD and without notice", async () => {
      await setDueOffset(29);
      await assert.rejects(issue("request_partial_restriction"), { code: "EM103" });

      await setDueOffset(30);
      await assert.rejects(issue("request_partial_restriction"), { code: "EM104" });

      await notice("partial_notice", "Formal 30 DPD notice sent");
      const [{ id }] = await issue("request_partial_restriction", "Overdue 30 days");
      assert.ok(id);
    });

    await t.test("blocks full restriction before 60 DPD and without matured 7-day advance notice", async () => {
      await setDueOffset(59);
      await assert.rejects(issue("request_full_restriction"), { code: "EM105" });

      await setDueOffset(60);
      await assert.rejects(issue("request_full_restriction"), { code: "EM106" });

      const [{ id: noticeId }] = await notice(
        "full_advance_notice",
        "7-day advance notice served",
      );
      // Fresh notice has not matured 7 days yet.
      await assert.rejects(issue("request_full_restriction"), { code: "EM106" });

      await db.exec(
        `reset role; update public.device_control_notices set sent_at=now()-interval '8 days' where id='${noticeId}'; set role authenticated;`,
      );
      const [{ id: cmdId }] = await issue("request_full_restriction", "60 DPD matured");
      assert.ok(cmdId);
    });

    await t.test("dispute hold auto-queues 1-hour restore and blocks new restrictions", async () => {
      const [{ id: caseId }] = await q(
        `insert into cases(shop,loan,reason) values('${shop}','${loanId}','Payment dispute') returning id`,
      );
      const [overview] = (
        await q(`select device_control_overview('${shop}') as data`)
      )[0].data.filter((row: any) => row.loan === loanId);
      assert.equal(overview.active_tier, "unrestricted");
      assert.equal(overview.pending_command.action, "restore_access");
      assert.ok(overview.pending_command.sla_due_at);

      await assert.rejects(issue("request_partial_restriction"), { code: "EM101" });
      await assert.rejects(issue("request_full_restriction"), { code: "EM101" });

      await q(`update cases set resolution='Resolved test' where id='${caseId}'`);
    });

    await t.test("release requires zero balance and full payment auto-queues permanent release", async () => {
      await assert.rejects(issue("release_permanently"), { code: "EM107" });

      // Re-apply full restriction first to verify payment restores/releases automatically.
      await issue("request_full_restriction", "Re-applied after resolution");
      await q(
        `select post_cash('${shop}','${loanId}',100000,'PAY-FULL-RBI')`,
      );
      const [overview] = (
        await q(`select device_control_overview('${shop}') as data`)
      )[0].data.filter((row: any) => row.loan === loanId);
      assert.equal(overview.balance, 0);
      assert.equal(overview.active_tier, "released");
      assert.equal(overview.pending_command.action, "release_permanently");
      assert.ok(overview.pending_command.sla_due_at);

      await assert.rejects(issue("request_partial_restriction"), { code: "EM108" });
    });

    await t.test("customer policy scoping and status reporting", async () => {
      await q(`select link_customer('${shop}','${customerId}','buyer@example.invalid','${customerAuthId}')`);
      const [{ data: beforeOverview }] = await q(
        `select device_control_overview('${shop}') as data`,
      );
      const pendingId = beforeOverview.find((r: any) => r.loan === loanId).pending_command.id;

      await db.exec(`set demo.uid='${customerAuthId}'`);
      const policies = (await q(`select customer_device_policy() as data`))[0].data;
      assert.equal(policies.length, 1);
      assert.equal(policies[0].agreement_id, loanId);
      assert.equal(policies[0].policy_tier, "released");
      assert.deepEqual(policies[0].emergency_numbers, ["112", "100", "108"]);
      assert.equal(policies[0].keep_incoming_calls_sms, true);

      // An unmanaged phone can report status, but cannot mark a release command completed.
      await q(
        `select report_device_dpc_status('${loanId}','unmanaged','released','0.9-staging','${pendingId}')`,
      );
      // A released Device Owner handset completes the pending command.
      await q(
        `select report_device_dpc_status('${loanId}','device_owner_dpc','released','0.9-staging','${pendingId}')`,
      );
      await db.exec(`set demo.uid='${ownerId}'`);
      const [overview] = (
        await q(`select device_control_overview('${shop}') as data`)
      )[0].data.filter((row: any) => row.loan === loanId);
      assert.equal(overview.pending_command, null);
      assert.equal(overview.dpc_status.enrollment_mode, "device_owner_dpc");
    });

    await t.test("role, AAL, and cross-shop isolation", async () => {
      await db.exec(`set demo.uid='${cashierId}'`);
      const cashierView = (
        await q(`select device_control_overview('${shop}') as data`)
      )[0].data;
      assert.ok(cashierView.length > 0);
      await assert.rejects(notice("reminder", "Cashier denied"), { code: "42501" });
      await assert.rejects(issue("restore_access", "Cashier denied"), { code: "42501" });

      await db.exec(`set demo.uid='${otherOwnerId}'`);
      await assert.rejects(
        q(`select device_control_overview('${shop}')`),
        { code: "42501" },
      );
      await assert.rejects(issue("restore_access", "Cross-shop denied"), { code: "42501" });

      await db.exec(`set demo.uid='${ownerId}'; set test.aal='aal1'`);
      await assert.rejects(notice("reminder", "No MFA denied"), { code: "42501" });
      await assert.rejects(issue("restore_access", "No MFA denied"), { code: "42501" });
    });
  } finally {
    await db.close();
  }
});
