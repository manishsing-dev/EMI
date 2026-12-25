import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { bootstrap, seed, session, shop } from "../admin-web/src/modules/data/lib/demo.ts";

const sql = (file: string) =>
  readFileSync("supabase/migrations/" + file + ".sql", "utf8");

test("Phase 1 & 2 full platform compliance suite", async (t) => {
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
        sql("20261222080000_full_platform_phase1_phase2") +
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
    const [{ branch }] = await q(
      `select branches[1] as branch from shops where id='${shop}'`,
    );

    await t.test("GRO, UPI, late fee shop compliance settings", async () => {
      await q(
        `select update_shop_compliance('${shop}','Asha GRO','gro@shop.example','+91 9876543210','shop@upi',200)`,
      );
      await db.exec(`set demo.uid='${cashierId}'`);
      await assert.rejects(
        q(`select update_shop_compliance('${shop}','X','x@y.com','','',0)`),
        { code: "42501" },
      );
      await db.exec(`set demo.uid='${ownerId}'`);
    });

    await t.test("dual-IMEI inventory, masked tails, dedup and handover", async () => {
      const [{ id: deviceId }] = await q(
        `select register_device_inventory('${shop}','Samsung','Galaxy A55','INV-SN-001','123456789012345','123456789012346','${branch}',1800000,500000) as id`,
      );
      // Duplicate IMEI-1 rejected.
      await assert.rejects(
        q(
          `select register_device_inventory('${shop}','Samsung','Galaxy A55','INV-SN-002','123456789012345',null,'${branch}',null,null)`,
        ),
        { code: "23505" },
      );
      // Raw IMEI unreadable via Data API; tails readable.
      await assert.rejects(q(`select imei1 from devices`), { code: "42501" });
      const [{ imei1_tail, imei2_tail }] = await q(
        `select imei1_tail, imei2_tail from devices where id='${deviceId}'`,
      );
      assert.equal(imei1_tail, "2345");
      assert.equal(imei2_tail, "2346");

      await q(
        `insert into customers(shop,name,phone) values('${shop}','KFS Buyer','9876500099')`,
      );
      const [{ id: customerId }] = await q(
        `select id from customers where shop='${shop}' and name='KFS Buyer'`,
      );
      await q(
        `insert into agreements(shop,customer,device,price,deposit,fee,bps,months,method,first_due,signer)
         values('${shop}','${customerId}','${deviceId}',50000,10000,0,0,2,'Flat',(now() at time zone 'Asia/Kolkata')::date,'KFS Buyer')`,
      );
      const [{ id: loanId }] = await q(
        `select id from agreements where shop='${shop}' and device='${deviceId}'`,
      );

      // Return blocked while balance > 0.
      await assert.rejects(
        q(`select record_device_return('${shop}','${deviceId}','Changed mind')`),
        { code: "EM110" },
      );

      // Handover checklist requires all booleans true.
      await assert.rejects(
        q(`select record_device_handover('${shop}','${loanId}',true,true,false,true,'KFS Buyer')`),
        { code: "22023" },
      );
      const [{ id: handoverId }] = await q(
        `select record_device_handover('${shop}','${loanId}',true,true,true,true,'KFS Buyer') as id`,
      );
      assert.ok(handoverId);

      // Immutable financial document includes SHA-256 hash, GRO, and KFS timeline.
      const [doc] = await q(
        `select sha256_hex, payload from financial_documents where shop='${shop}' and kind='agreement' and source_id='${loanId}'`,
      );
      assert.match(doc.sha256_hex, /^[a-f0-9]{64}$/);
      assert.equal(doc.payload.kfs_version, "KFS-RBI-2026-v1");
      assert.equal(doc.payload.gro.name, "Asha GRO");
      await assert.rejects(
        q(`update financial_documents set sha256_hex='deadbeef'`),
        { code: "42501" },
      );
    });

    await t.test("KYC metadata & owner review workflow", async () => {
      const [{ id: customerId }] = await q(
        `select id from customers where shop='${shop}' and name='KFS Buyer'`,
      );
      const docPath = `${shop}/${customerId}/00000000-0000-4000-8000-000000000099.pdf`;
      const hash = "a".repeat(64);
      const [{ id: kycId }] = await q(
        `select record_kyc_document('${shop}','${customerId}','${docPath}','id_proof','application/pdf',2048,'${hash}') as id`,
      );
      await q(
        `select review_kyc_document('${shop}','${kycId}','verified','Looks clear')`,
      );
      const [row] = await q(
        `select status, sha256_hex from kyc_documents where id='${kycId}'`,
      );
      assert.equal(row.status, "verified");
      assert.equal(row.sha256_hex, hash);
      await db.exec(`set demo.uid='${cashierId}'`);
      assert.equal((await q(`select * from kyc_documents`)).length, 0);
      await db.exec(`set demo.uid='${ownerId}'`);
    });

    await t.test("8 AM-7 PM IST contact window check", async () => {
      const checks = await q(`
        select
          is_within_ist_contact_window('2026-12-22 07:59:00+05:30') as before_open,
          is_within_ist_contact_window('2026-12-22 08:00:00+05:30') as at_open,
          is_within_ist_contact_window('2026-12-22 18:59:00+05:30') as before_close,
          is_within_ist_contact_window('2026-12-22 19:00:00+05:30') as at_close
      `);
      assert.deepEqual(checks[0], {
        before_open: false,
        at_open: true,
        before_close: true,
        at_close: false,
      });
    });

    await t.test(
      "8-state machine, command queue, heartbeat, customer dispute, SLA breach cap & audit immutability",
      async () => {
        const [{ id: customerId }] = await q(
          `select id from customers where shop='${shop}' and name='KFS Buyer'`,
        );
        const [{ id: loanId }] = await q(
          `select id from agreements where shop='${shop}' and customer='${customerId}'`,
        );
        const overviewFor = async () =>
          (await q(`select device_control_overview('${shop}') as data`))[0].data.find(
            (r: any) => r.loan === loanId,
          );
        const setDueOffset = (daysAgo: number) =>
          db.exec(
            `reset role; update public.installments set due=(now() at time zone 'Asia/Kolkata')::date - ${daysAgo} where shop='${shop}' and loan='${loanId}' and seq=1; set role authenticated;`,
          );

        assert.equal((await overviewFor()).compliance_state, "ACTIVE_UNRESTRICTED");

        await setDueOffset(10);
        assert.equal((await overviewFor()).compliance_state, "REMINDER_ONLY");

        await setDueOffset(32);
        await q(
          `select record_device_notice('${shop}','${loanId}','partial_notice','written','Served 30+ notice')`,
        );
        assert.equal((await overviewFor()).compliance_state, "NOTICE_SENT_PARTIAL");

        await q(
          `select issue_device_control_command('${shop}','${loanId}','request_partial_restriction','Overdue 32 days')`,
        );
        assert.equal((await overviewFor()).compliance_state, "PARTIAL_RESTRICTED");

        await setDueOffset(65);
        const [{ id: nFull }] = await q(
          `select record_device_notice('${shop}','${loanId}','full_advance_notice','written','Served 7-day notice') as id`,
        );
        assert.equal((await overviewFor()).compliance_state, "PARTIAL_RESTRICTED");
        await db.exec(
          `reset role; update public.device_control_notices set sent_at=now()-interval '8 days' where id='${nFull}'; set role authenticated;`,
        );
        await q(
          `select issue_device_control_command('${shop}','${loanId}','request_full_restriction','Overdue 65 days')`,
        );
        assert.equal((await overviewFor()).compliance_state, "FULL_RESTRICTED");

        // Link customer & test enrollment token + heartbeat + poll/ACK + dispute trigger.
        await q(
          `select link_customer('${shop}','${customerId}','buyer@example.invalid','${customerAuthId}')`,
        );
        const [{ token }] = await q(
          `select issue_device_enrollment_token('${shop}','${loanId}') as token`,
        );
        assert.ok(token.length >= 32);

        await db.exec(`set demo.uid='${customerAuthId}'`);
        await q(
          `select device_send_heartbeat('${loanId}','FULL_RESTRICTED','0.9-staging',74,'wifi','${token}')`,
        );
        const polled = (
          await q(`select device_poll_commands('${loanId}','${token}') as data`)
        )[0].data;
        assert.ok(polled.length >= 1);
        for (const cmd of polled) {
          await q(
            `select device_ack_command('${loanId}','${cmd.id}','ACKED',null,'${token}')`,
          );
        }

        // Customer raises dispute -> auto-queues UNLOCK + UNLOCK_PENDING + SLA event.
        await q(
          `select customer_open_dispute('${loanId}','Receipt mismatch awaiting check')`,
        );
        const customerPolicies = (
          await q(`select customer_device_policy() as data`)
        )[0].data;
        assert.equal(customerPolicies[0].compliance_state, "UNLOCK_PENDING");
        assert.equal(customerPolicies[0].gro.name, "Asha GRO");

        // Simulate 3-hour SLA breach on the ₹400 principal (50000 - 10000 = 40000 paise = ₹400).
        // 2 hours late * ₹250 = ₹500 -> MUST be capped at ₹400 principal!
        await db.exec(
          `reset role; update public.device_sla_events set payment_realised_at=now()-interval '3 hours', unlock_queued_at=now()-interval '3 hours', unlock_acked_at=null where shop='${shop}' and loan='${loanId}'; set role authenticated;`,
        );
        await db.exec(`set demo.uid='${ownerId}'`);
        const slaList = (await q(`select device_sla_report('${shop}') as data`))[0].data;
        const sla = slaList.find((row: any) => row.loan === loanId);
        assert.equal(sla.sla_breached, true);
        assert.equal(sla.principal_inr, 400);
        assert.equal(sla.compensation_inr, 400);

        // Payment via UPI mode + audit export + immutability check.
        await q(`update cases set resolution='Resolved for payment' where loan='${loanId}' and resolution is null`);
        await q(`select post_payment('${shop}','${loanId}',40000,'UPI-TEST-1','upi')`);
        const [{ payment_mode }] = await q(
          `select payment_mode from entries where shop='${shop}' and ref='UPI-TEST-1'`,
        );
        assert.equal(payment_mode, "upi");

        const auditLogs = (
          await q(`select export_compliance_audit('${shop}') as data`)
        )[0].data;
        assert.ok(auditLogs.length >= 5);
        await assert.rejects(
          q(`delete from compliance_audit_logs`),
          { code: "42501" },
        );
      },
    );
  } finally {
    await db.close();
  }
});
