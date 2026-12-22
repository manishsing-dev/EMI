import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { bootstrap } from "../admin-web/demo.ts";

test("Migration #21: manual control mode, owner AAL2 guard, unconfirmed admin closure & audit trail", async () => {
  const db = new PGlite();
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
    assert.equal(files.length, 22);
    for (const file of files) {
      await db.transaction((tx) => tx.exec(readFileSync("supabase/migrations/" + file, "utf8")));
    }

    const q = async (sql: string) => (await db.query<any>(sql)).rows;
    const [{ id: shop }] = await q(`insert into public.shops(name, branches) values ('Manual Shop', array['Main']) returning id`);
    const [{ id: otherShop }] = await q(`insert into public.shops(name, branches) values ('Other Shop', array['Main']) returning id`);
    await q(`insert into public.members(shop, actor, role) values ('${shop}','${ownerId}','owner'),('${shop}','${cashierId}','cashier'),('${otherShop}','${otherOwnerId}','owner')`);

    await db.exec("set role authenticated");

    // Default manual_control_mode is TRUE
    const defaultMode = (await q(`select public.get_shop_manual_control_mode('${shop}') as m`))[0].m;
    assert.equal(defaultMode, true);

    // Owner toggles manual mode and toggles back
    assert.equal((await q(`select public.set_shop_manual_control_mode('${shop}', false) as m`))[0].m, false);
    assert.equal((await q(`select public.set_shop_manual_control_mode('${shop}', true) as m`))[0].m, true);

    // Cashier CANNOT toggle manual mode (42501)
    await db.exec(`set demo.uid='${cashierId}'`);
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

    // Audit log recorded the unconfirmed closure & mode updates
    const audits = await q(`select event_type from public.compliance_audit_logs where shop='${shop}'`);
    assert.ok(audits.some((a: any) => a.event_type === "device_command.admin_closed_unconfirmed"));
    assert.ok(audits.some((a: any) => a.event_type === "device_control.manual_mode_updated"));
  } finally {
    await db.close();
  }
});
