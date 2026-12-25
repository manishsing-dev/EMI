import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { bootstrap, seed, session, shop } from "../admin-web/src/modules/data/lib/demo.ts";

const sql = (file: string) =>
  readFileSync("supabase/migrations/" + file + ".sql", "utf8");

test("New Sale ad-hoc flow, returning customer lookup, duplicate IMEI & enrollment RPCs", async (t) => {
  const db = new PGlite();
  const ownerId = shop;
  const cashierId = "00000000-0000-4000-8000-000000000002";
  const clerkId = "00000000-0000-4000-8000-000000000003";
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
  ('${clerkId}','clerk@example.invalid',now()),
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
        sql("20261222103000_guarantors") +
        sql("20261222110000_new_sale_ad_hoc") +
        sql("20261222120000_enrollment_persistence_and_provisioning") +
        sql("20261222130000_shop_support_and_safety_audit") +
        session,
    );

    const q = async (text: string) => (await db.query<any>(text)).rows;
    const branches = (await q(`select branches from public.shops where id='${shop}'`))[0]
      .branches as string[];
    const branch = branches[0];
    const futureDue = (
      await q(`select (current_date + 30)::text as d`)
    )[0].d as string;

    await db.exec(`
      reset role;
      insert into public.members(shop, actor, role) values
        ('${shop}', '${cashierId}', 'cashier'),
        ('${shop}', '${clerkId}', 'clerk');
      insert into public.shops(id, name) values ('${otherOwnerId}', 'Other Shop');
      insert into public.members(shop, actor, role) values ('${otherOwnerId}', '${otherOwnerId}', 'owner');
      set role authenticated;
    `);

    await t.test("complete_new_sale creates new customer + ad-hoc dual-IMEI device + one-time token", async () => {
      const res = (
        await q(`select public.complete_new_sale(
          '${shop}', null, 'new', 'Kiran Patel', '+91 98250-11223',
          'kiran@example.invalid', 'CG Road, Ahmedabad', 'Walk-in sale',
          'ad_hoc_sale', null, 'Samsung', 'Galaxy A55', 'ADHOC-SN-001',
          '490154203237518', '356938035643809', '${branch}', 'Verified *#06#',
          2500000, 500000, 0, 1200, 6, 'Flat', '${futureDue}'::date,
          'Kiran Patel', 'qr_generated', null, true
        ) as data`)
      )[0].data;

      assert.ok(res.agreement_id);
      assert.ok(res.customer_id);
      assert.ok(res.device_id);
      assert.equal(res.device_source, "ad_hoc_sale");
      assert.equal(res.enrollment_status, "qr_generated");
      assert.equal(typeof res.enrollment_token, "string");
      assert.ok(res.enrollment_token.length >= 32);

      // Snapshot exposes additive device_source & masked IMEI tails
      const snap = (await q(`select public.retail_snapshot('${shop}') as s`))[0].s;
      const loanRow = snap.loans.find((l: any) => l.id === res.agreement_id);
      assert.equal(loanRow.device_source, "ad_hoc_sale");
      assert.equal(loanRow.imei1_tail, "7518");
      assert.equal(loanRow.imei2_tail, "3809");
      assert.equal(loanRow.enrollment_status, "qr_generated");
      assert.equal(loanRow.imei_override_reason, "Verified *#06#");

      // Duplicate sold IMEI is rejected in pre-check AND atomic sale
      const dup = (
        await q(`select public.check_device_identifiers('${shop}','DIFFERENT-SN','490154203237518',null) as r`)
      )[0].r;
      assert.equal(dup.match, "duplicate_sold");

      await assert.rejects(
        q(`select public.complete_new_sale(
          '${shop}', '${res.customer_id}', 'existing', 'Kiran Patel', '9825011223',
          null, null, null,
          'ad_hoc_sale', null, 'Samsung', 'Galaxy A55', 'DUP-SN-999',
          '490154203237518', null, '${branch}', null,
          2000000, 500000, 0, 1200, 6, 'Flat', '${futureDue}'::date,
          'Kiran Patel', 'qr_generated', null, false
        )`),
        { code: "23505" },
      );
    });

    await t.test("lookup_customer_by_phone normalizes +91 and protects history on update_profile", async () => {
      const lookup = (
        await q(`select public.lookup_customer_by_phone('${shop}', '0091 98250 11223') as r`)
      )[0].r;
      assert.equal(lookup.found, true);
      assert.equal(lookup.name, "Kiran Patel");
      assert.equal(lookup.phone_tail, "1223");
      assert.equal(lookup.total_loans, 1);
      assert.equal(lookup.active_loans, 1);

      const miss = (
        await q(`select public.lookup_customer_by_phone('${shop}', '9000099999') as r`)
      )[0].r;
      assert.equal(miss.found, false);
      assert.equal(miss.phone_tail, "9999");

      // Attaching a second ad-hoc sale to returning customer updates optional profile fields only
      const res2 = (
        await q(`select public.complete_new_sale(
          '${shop}', '${lookup.id}', 'update_profile', 'Tampered Name Attempt', '9825011223',
          'new@example.invalid', 'New Address', 'VIP repeat',
          'ad_hoc_sale', null, 'OnePlus', 'Nord 4', 'ADHOC-SN-002',
          null, null, '${branch}', null,
          3000000, 600000, 0, 1000, 6, 'Reducing', '${futureDue}'::date,
          'Kiran Patel', 'failed_or_skipped_with_reason', 'Customer phone arriving tomorrow', false
        ) as data`)
      )[0].data;
      assert.equal(res2.customer_id, lookup.id);
      assert.equal(res2.enrollment_status, "failed_or_skipped_with_reason");

      const after = (
        await q(`select public.lookup_customer_by_phone('${shop}', '9825011223') as r`)
      )[0].r;
      assert.equal(after.name, "Kiran Patel");
      assert.equal(after.email, "new@example.invalid");
      assert.equal(after.total_loans, 2);
    });

    await t.test("matches unsold inventory seamlessly and rejects skip without reason", async () => {
      await db.exec("reset role");
      const inv = (
        await q(`select id, serial from public.devices where shop='${shop}' and not sold limit 1`)
      )[0];
      await db.exec("set role authenticated");
      assert.ok(inv);
      const check = (
        await q(`select public.check_device_identifiers('${shop}','${inv.serial}',null,null) as r`)
      )[0].r;
      assert.equal(check.match, "available_inventory");
      assert.equal(check.device_id, inv.id);

      const lookup = (
        await q(`select public.lookup_customer_by_phone('${shop}', '9825011223') as r`)
      )[0].r;

      // Missing reason on failed_or_skipped_with_reason rejected
      await assert.rejects(
        q(`select public.complete_new_sale(
          '${shop}', '${lookup.id}', 'existing', 'Kiran Patel', '9825011223',
          null, null, null,
          'ad_hoc_sale', null, 'Test', 'Model', '${inv.serial}',
          null, null, '${branch}', null,
          2000000, 500000, 0, 1200, 6, 'Flat', '${futureDue}'::date,
          'Kiran Patel', 'failed_or_skipped_with_reason', '', false
        )`),
        { code: "22023" },
      );

      // Matching unsold inventory serial auto-attaches instead of duplicating
      const attached = (
        await q(`select public.complete_new_sale(
          '${shop}', '${lookup.id}', 'existing', 'Kiran Patel', '9825011223',
          null, null, null,
          'ad_hoc_sale', null, 'Test', 'Model', '${inv.serial}',
          null, null, '${branch}', null,
          2000000, 500000, 0, 1200, 6, 'Flat', '${futureDue}'::date,
          'Kiran Patel', 'pending_scan', null, false
        ) as data`)
      )[0].data;
      assert.equal(attached.device_id, inv.id);
      assert.equal(attached.device_source, "inventory");

      // Owner can update/retry enrollment status
      await q(`select public.update_agreement_enrollment_status('${shop}','${attached.agreement_id}','device_enrolled','Paired via lab adb')`);
      const [{ enrollment_status }] = await q(
        `select enrollment_status from public.agreements where id='${attached.agreement_id}'`,
      );
      assert.equal(enrollment_status, "device_enrolled");
    });

    await t.test("enforces AAL2, role boundaries, and shop isolation", async () => {
      await db.exec(`set test.aal='aal1'`);
      await assert.rejects(
        q(`select public.lookup_customer_by_phone('${shop}','9825011223')`),
        { code: "42501" },
      );
      await db.exec(`set test.aal='aal2'`);

      // Cashier can look up customer & check devices, cannot complete sale or update enrollment
      await db.exec(`set demo.uid='${cashierId}'`);
      const cLookup = (
        await q(`select public.lookup_customer_by_phone('${shop}','9825011223') as r`)
      )[0].r;
      assert.equal(cLookup.found, true);
      await assert.rejects(
        q(`select public.complete_new_sale(
          '${shop}', '${cLookup.id}', 'existing', 'Kiran Patel', '9825011223',
          null, null, null, 'ad_hoc_sale', null, 'X', 'Y', 'CASHIER-SN-1',
          null, null, '${branch}', null,
          1000000, 200000, 0, 0, 3, 'Flat', '${futureDue}'::date,
          'Kiran Patel', 'pending_scan', null, false
        )`),
        { code: "42501" },
      );

      // Cross-shop owner blocked
      await db.exec(`set demo.uid='${otherOwnerId}'`);
      await assert.rejects(
        q(`select public.lookup_customer_by_phone('${shop}','9825011223')`),
        { code: "42501" },
      );
      await db.exec(`set demo.uid='${ownerId}'`);
    });

    await t.test("shop provisioning defaults and anonymous token-backed DPC sync", async () => {
      await assert.rejects(
        q(`select public.update_shop_provisioning('${shop}','http://insecure/a.apk','bad','https://x.supabase.co')`),
        { code: "22023" },
      );
      await q(`select public.update_shop_provisioning('${shop}','https://downloads.example.com/EMIGuard.apk','c5L1YX_BBlMNYdYhTjp234OvLya4WqV40RCRwBec_7w','https://proj.supabase.co')`);
      const [shopRow] = await q(`select apk_download_url, apk_sha256, api_base_url from public.shops where id='${shop}'`);
      assert.equal(shopRow.apk_download_url, "https://downloads.example.com/EMIGuard.apk");
      assert.equal(shopRow.api_base_url, "https://proj.supabase.co");

      // Issue sale with persisted enrollment_reference and one-time token (zero email/auth.users!)
      const sale = (
        await q(`select public.complete_new_sale(
          '${shop}', null, 'new', 'Phone Only Buyer', '9870011223',
          null, null, null,
          'ad_hoc_sale', null, 'Vivo', 'V30', 'ANON-DPC-SN01',
          null, null, '${branch}', null,
          2000000, 400000, 0, 1200, 6, 'Flat', '${futureDue}'::date,
          'Phone Only Buyer', 'qr_generated', null, true, 'ENROLL-PERSIST-01'
        ) as data`)
      )[0].data;
      assert.equal(sale.enrollment_reference, "ENROLL-PERSIST-01");
      assert.ok(sale.enrollment_token);
      assert.ok(sale.enrollment_token_expires_at);

      const snap = (await q(`select public.retail_snapshot('${shop}') as s`))[0].s;
      const loanRow = snap.loans.find((l: any) => l.id === sale.agreement_id);
      assert.equal(loanRow.enrollment_reference, "ENROLL-PERSIST-01");
      assert.equal(loanRow.has_active_token, true);

      // Switch to anonymous caller (un-signed-in QR-provisioned Android phone!)
      await db.exec("set role anon");
      await assert.rejects(
        q(`select public.device_poll_commands('${sale.agreement_id}','wrong-token')`),
        { code: "42501" },
      );
      await q(`select public.device_send_heartbeat('${sale.agreement_id}','ACTIVE_UNRESTRICTED','0.9-staging',88,'wifi','${sale.enrollment_token}')`);
      const cmds = (
        await q(`select public.device_poll_commands('${sale.agreement_id}','${sale.enrollment_token}') as c`)
      )[0].c;
      assert.ok(Array.isArray(cmds));

      const status = (
        await q(`select public.borrower_status_by_token('${sale.agreement_id}','${sale.enrollment_token}') as s`)
      )[0].s;
      assert.equal(status.customer_name, "Phone Only Buyer");
      assert.equal(status.enrollment_reference, "ENROLL-PERSIST-01");
      assert.equal(status.serial_tail, "SN01");
      assert.equal(status.phone, undefined);

      // EMIA-022: anon cannot call staff RPCs or read private tables
      await assert.rejects(q(`select public.lookup_customer_by_phone('${shop}','9870011223')`), { code: "42501" });
      await assert.rejects(q(`select public.retail_snapshot('${shop}')`), { code: "42501" });
      await assert.rejects(q(`select public.update_shop_support('${shop}','addr','9999999999','https://maps.google.com/?q=1')`), { code: "42501" });
      await assert.rejects(q(`select * from emilock_private.device_enrollment_tokens`), { code: "42501" });
      await assert.rejects(q(`select * from public.agreements`), { code: "42501" });
      await db.exec("set role authenticated");

      // Migration #17: owner updates shop support info; borrower sees it via token
      await assert.rejects(
        q(`select public.update_shop_support('${shop}','x','9999999999','http://insecure.maps')`),
        { code: "22023" },
      );
      await q(`select public.update_shop_support('${shop}','12 CG Road, Ahmedabad','+91 98250 11111','https://maps.google.com/?q=23.03,72.56')`);
      await db.exec("set role anon");
      const status2 = (
        await q(`select public.borrower_status_by_token('${sale.agreement_id}','${sale.enrollment_token}') as s`)
      )[0].s;
      assert.equal(status2.shop_address, "12 CG Road, Ahmedabad");
      assert.equal(status2.shop_maps_url, "https://maps.google.com/?q=23.03,72.56");
      await db.exec("set role authenticated");
    });
  } finally {
    await db.close();
  }
});
