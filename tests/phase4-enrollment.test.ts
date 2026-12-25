import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { bootstrap } from "../admin-web/src/modules/data/lib/demo.ts";

test("Migration #19 QR enrollment sessions, single-use validation & registered devices overview", async () => {
  const db = new PGlite({ extensions: { pgcrypto } });
  const ownerId = "30000000-0000-4000-8000-000000000001";
  const otherOwnerId = "30000000-0000-4000-8000-000000000002";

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

    const files = readdirSync("supabase/migrations").filter((f) => f.endsWith(".sql")).sort();
    assert.ok(files.some((file) => file.startsWith("20261222150000_phase4_qr_enrollment_validation.sql")));
    for (const file of files) {
      await db.transaction((tx) => tx.exec(readFileSync("supabase/migrations/" + file, "utf8")));
    }

    const q = async (sql: string) => (await db.query<any>(sql)).rows;
    const [{ id: shop }] = await q(`insert into public.shops(name, branches) values ('QR Shop', array['Main']) returning id`);
    const [{ id: otherShop }] = await q(`insert into public.shops(name, branches) values ('Other QR', array['Main']) returning id`);
    await q(`insert into public.members(shop, actor, role) values ('${shop}','${ownerId}','owner'),('${otherShop}','${otherOwnerId}','owner')`);

    await db.exec("set role authenticated");
    const futureDue = (await q(`select (current_date + 30)::text as d`))[0].d;

    const sale = (
      await q(`select public.complete_new_sale(
        '${shop}', null, 'new', 'QR Buyer', '9811199222',
        null, null, null,
        'ad_hoc_sale', null, 'Samsung', 'Galaxy A55', 'QR-P4-SN01',
        null, null, 'Main', null,
        2000000, 500000, 0, 1200, 6, 'Flat', '${futureDue}'::date,
        'QR Buyer', 'qr_generated', null, true, 'QR-P4-REF01'
      ) as d`)
    )[0].d;

    // Issue single-use QR session (commercial_authorized MUST be false!)
    const s1 = (
      await q(`select public.issue_qr_session('${shop}','${sale.agreement_id}','managed_test_enrollment',60) as s`)
    )[0].s;
    assert.equal(s1.commercial_authorized, false);
    assert.equal(s1.qr_kind, "managed_test_enrollment");

    // Re-issuing same kind revokes previous session s1
    const s2 = (
      await q(`select public.issue_qr_session('${shop}','${sale.agreement_id}','managed_test_enrollment',60) as s`)
    )[0].s;
    await assert.rejects(
      q(`select public.validate_and_consume_qr_session('${shop}','managed_test_enrollment','${s1.code}')`),
      /revoked/,
    );

    // Wrong kind rejected
    await assert.rejects(
      q(`select public.validate_and_consume_qr_session('${shop}','customer_link','${s2.code}')`),
      /mismatch/,
    );

    // Valid consume succeeds once; management_verified stays false until heartbeat ACK!
    const consumed = (
      await q(`select public.validate_and_consume_qr_session('${shop}','managed_test_enrollment','${s2.code}') as c`)
    )[0].c;
    assert.equal(consumed.management_verified, false);
    assert.equal(consumed.loan_id, sale.agreement_id);

    // Re-consuming same code rejected (23505)
    await assert.rejects(
      q(`select public.validate_and_consume_qr_session('${shop}','managed_test_enrollment','${s2.code}')`),
      { code: "23505" },
    );

    // Overview separates requested vs. verified device state
    const ov1 = (await q(`select public.list_registered_devices_overview('${shop}','','',12,0) as o`))[0].o;
    assert.equal(ov1.total, 1);
    assert.equal(ov1.items[0].requested_state, "ACTIVE_UNRESTRICTED");
    assert.equal(ov1.items[0].verified_device_state, null);

    // After token-backed heartbeat, verified_device_state populates
    await db.exec("set role anon");
    await q(`select public.device_send_heartbeat('${sale.agreement_id}','SIMULATED_UNRESTRICTED','0.9-staging',91,'wifi','${sale.enrollment_token}')`);
    await assert.rejects(q(`select public.list_registered_devices_overview('${shop}','','',12,0)`), { code: "42501" });

    await db.exec("set role authenticated");
    const ov2 = (await q(`select public.list_registered_devices_overview('${shop}','','',12,0) as o`))[0].o;
    assert.equal(ov2.items[0].verified_device_state, "SIMULATED_UNRESTRICTED");
    assert.ok(ov2.items[0].last_communication_at);

    // Cross-shop denied
    await db.exec(`set demo.uid='${otherOwnerId}'`);
    await assert.rejects(q(`select public.list_registered_devices_overview('${shop}','','',12,0)`), { code: "42501" });
    await assert.rejects(q(`select public.issue_qr_session('${shop}','${sale.agreement_id}','customer_link',60)`), { code: "42501" });
  } finally {
    await db.close();
  }
});
