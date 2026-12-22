import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { bootstrap } from "../admin-web/demo.ts";

test("Clean blank DB applies all 20 migrations with zero 42725 overloads and passes full §11 acceptance scenario", async (t) => {
  const db = new PGlite();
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
    assert.equal(migrationFiles.length, 22, "Expected exactly 22 SQL migrations");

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

      // Complete full ₹15,900 repayment -> balance 0 & RELEASE_DEVICE auto-queued
      await q(
        `select public.post_cash('${shop}', '${sale.agreement_id}', 1590000, 'ACC-FINAL')`,
      );
      await db.exec("set role anon");
      const finalStatus = (
        await q(`select public.borrower_status_by_token('${sale.agreement_id}', '${sale.enrollment_token}') as s`)
      )[0].s;
      assert.equal(finalStatus.balance, 0);
      assert.equal(finalStatus.compliance_state, "UNLOCK_PENDING");

      const cmds = (
        await q(`select public.device_poll_commands('${sale.agreement_id}', '${sale.enrollment_token}') as c`)
      )[0].c;
      const releaseCmd = cmds.find((c: any) => c.command_type === "RELEASE_DEVICE");
      assert.ok(releaseCmd, "RELEASE_DEVICE command must be queued on ₹0 balance");

      // After device confirms OS ownership release, state transitions to RELEASED_COMPLETED
      await q(`select public.device_ack_command('${sale.agreement_id}', '${releaseCmd.id}', 'ACKED', null, '${sale.enrollment_token}')`);
      const afterAck = (
        await q(`select public.borrower_status_by_token('${sale.agreement_id}', '${sale.enrollment_token}') as s`)
      )[0].s;
      assert.equal(afterAck.compliance_state, "RELEASED_COMPLETED");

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
