import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { bootstrap, seed, session, shop } from "../admin-web/src/modules/data/lib/demo.ts";

const sql = (file: string) =>
  readFileSync("supabase/migrations/" + file + ".sql", "utf8");

test("Guarantors & read-only Guarantor Dashboard", async (t) => {
  const db = new PGlite();
  const ownerId = shop;
  const cashierId = "00000000-0000-4000-8000-000000000002";
  const guarantorAuthId = "00000000-0000-4000-8000-000000000005";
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
  ('${guarantorAuthId}','guarantor@example.invalid',now()),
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

    const loans = await q(
      `select id from agreements where shop='${shop}' order by accepted_at desc limit 2`,
    );
    assert.equal(loans.length, 2);

    await t.test("create guarantor enforces consent and masks raw phone", async () => {
      await assert.rejects(
        q(`select create_guarantor('${shop}','Ramesh Uncle','9898989898','Uncle',false)`),
        { code: "22023" },
      );
      const [{ id: guarantorId }] = await q(
        `select create_guarantor('${shop}','Ramesh Uncle','9898989898','Uncle',true) as id`,
      );
      assert.ok(guarantorId);

      // Duplicate mobile rejected.
      await assert.rejects(
        q(`select create_guarantor('${shop}','Other Name','9898989898','Friend',true)`),
        { code: "23505" },
      );

      // Raw phone unreadable; phone_tail readable.
      await assert.rejects(q(`select phone from guarantors`), { code: "42501" });
      const [{ phone_tail }] = await q(
        `select phone_tail from guarantors where id='${guarantorId}'`,
      );
      assert.equal(phone_tail, "9898");
    });

    await t.test("links multiple devices and serves read-only guarantor dashboard", async () => {
      const [{ id: guarantorId }] = await q(
        `select id from guarantors where shop='${shop}' and name='Ramesh Uncle'`,
      );
      await q(`select link_agreement_guarantor('${shop}','${loans[0].id}','${guarantorId}')`);
      await q(`select link_agreement_guarantor('${shop}','${loans[1].id}','${guarantorId}')`);

      const staffOverview = (
        await q(`select guarantor_overview('${shop}') as data`)
      )[0].data;
      assert.equal(staffOverview.length, 1);
      assert.equal(staffOverview[0].linked_count, 2);
      assert.equal(staffOverview[0].loans.length, 2);

      // Invite verified guarantor email & claim access.
      await q(
        `select invite_guarantor('${shop}','${guarantorId}','guarantor@example.invalid')`,
      );
      await db.exec(`set demo.uid='${guarantorAuthId}'`);
      await q(`select claim_guarantor_access()`);

      const dashboard = (await q(`select guarantor_dashboard() as data`))[0].data;
      assert.equal(dashboard.length, 1);
      assert.equal(dashboard[0].guarantor_name, "Ramesh Uncle");
      assert.equal(dashboard[0].loans.length, 2);
      // Verify zero raw phone/serial leakage in dashboard payload.
      assert.equal(dashboard[0].loans[0].phone, undefined);
      assert.equal(dashboard[0].loans[0].serial, undefined);

      // Guarantor cannot read staff tables or overview.
      await assert.rejects(q(`select guarantor_overview('${shop}')`), { code: "42501" });
      assert.equal((await q(`select id,name from customers`)).length, 0);
    });

    await t.test("role, cross-shop, and AAL enforcement + unlink", async () => {
      await db.exec(`reset role`);
      const [{ id: guarantorId }] = await q(
        `select id from public.guarantors where shop='${shop}' and name='Ramesh Uncle'`,
      );
      await db.exec(`set role authenticated; set demo.uid='${cashierId}'`);
      // Cashier can read overview, cannot create/link/invite.
      assert.equal(
        (await q(`select guarantor_overview('${shop}') as data`))[0].data.length,
        1,
      );
      await assert.rejects(
        q(`select create_guarantor('${shop}','X','9000000999','Friend',true)`),
        { code: "42501" },
      );

      await db.exec(`set demo.uid='${otherOwnerId}'`);
      await assert.rejects(q(`select guarantor_overview('${shop}')`), { code: "42501" });

      await db.exec(`set demo.uid='${ownerId}'; set test.aal='aal1'`);
      await assert.rejects(
        q(`select unlink_guarantor_account('${shop}','${guarantorId}')`),
        { code: "42501" },
      );

      await db.exec(`set test.aal='aal2'`);
      await q(`select unlink_guarantor_account('${shop}','${guarantorId}')`);
      await db.exec(`set demo.uid='${guarantorAuthId}'`);
      assert.equal((await q(`select guarantor_dashboard() as data`))[0].data.length, 0);
    });
  } finally {
    await db.close();
  }
});
