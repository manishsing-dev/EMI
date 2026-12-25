import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { bootstrap } from "../admin-web/src/modules/data/lib/demo.ts";

test("Migration #18 Device Compatibility Registry enforces evidence rules, pagination & RBAC", async () => {
  const db = new PGlite({ extensions: { pgcrypto } });
  const ownerId = "20000000-0000-4000-8000-000000000001";
  const cashierId = "20000000-0000-4000-8000-000000000002";
  const otherOwnerId = "20000000-0000-4000-8000-000000000003";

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
    assert.ok(files.some((file) => file.startsWith("20261222140000_")));
    for (const file of files) {
      await db.transaction((tx) => tx.exec(readFileSync("supabase/migrations/" + file, "utf8")));
    }

    const q = async (sql: string) => (await db.query<any>(sql)).rows;
    const [{ id: shop }] = await q(`insert into public.shops(name) values ('Compat Shop') returning id`);
    const [{ id: otherShop }] = await q(`insert into public.shops(name) values ('Other Compat') returning id`);
    await q(`insert into public.members(shop, actor, role) values ('${shop}','${ownerId}','owner'),('${shop}','${cashierId}','cashier'),('${otherShop}','${otherOwnerId}','owner')`);

    await db.exec("set role authenticated");

    // Untested device can never become fully_compatible
    const u1 = (
      await q(`select public.upsert_device_compatibility(
        '${shop}','Samsung','Galaxy A55','15','AP3A','0.9-staging','{}'::jsonb,
        'unverified_not_authorized','untested','untested','untested','untested','untested',
        'One UI battery optimization','',null
      ) as r`)
    )[0].r;
    assert.equal(u1.overall_status, "untested");

    // All 5 pass WITHOUT authorized_pilot or evidence -> stays 'partial', NOT 'fully_compatible'!
    const u2 = (
      await q(`select public.upsert_device_compatibility(
        '${shop}','Google Pixel','Pixel 9','16','BP1A','0.9-staging','{}'::jsonb,
        'unverified_not_authorized','pass','pass','pass','pass','pass',
        '','Lab test log','2026-12-22'::date
      ) as r`)
    )[0].r;
    assert.equal(u2.overall_status, "partial");

    // All 5 pass + authorized_pilot + evidence + date -> 'fully_compatible'
    const u3 = (
      await q(`select public.upsert_device_compatibility(
        '${shop}','Motorola','Edge 50','15','V1','0.9-staging','{}'::jsonb,
        'authorized_pilot','pass','pass','pass','pass','pass',
        '','QA-MOTO-01','2026-12-22'::date
      ) as r`)
    )[0].r;
    assert.equal(u3.overall_status, "fully_compatible");

    // Any fail forces 'unsupported'
    const u4 = (
      await q(`select public.upsert_device_compatibility(
        '${shop}','Xiaomi','14','15','OS2','0.9-staging','{}'::jsonb,
        'authorized_pilot','pass','fail','pass','pass','pass',
        'Emergency dialer blocked','QA-XIA-01','2026-12-22'::date
      ) as r`)
    )[0].r;
    assert.equal(u4.overall_status, "unsupported");

    // Pagination + filter
    const listAll = (await q(`select public.list_device_compatibility('${shop}','','','',2,0) as d`))[0].d;
    assert.equal(listAll.total, 4);
    assert.equal(listAll.items.length, 2);

    const listOnlyUnsupported = (await q(`select public.list_device_compatibility('${shop}','','unsupported','',12,0) as d`))[0].d;
    assert.equal(listOnlyUnsupported.total, 1);
    assert.equal(listOnlyUnsupported.items[0].manufacturer, "Xiaomi");

    // Cashier can read, cannot write
    await db.exec(`set demo.uid='${cashierId}'`);
    assert.equal((await q(`select public.list_device_compatibility('${shop}','','','',12,0) as d`))[0].d.total, 4);
    await assert.rejects(
      q(`select public.upsert_device_compatibility('${shop}','Vivo','V30','15')`),
      { code: "42501" },
    );

    // Cross-shop owner & anon blocked
    await db.exec(`set demo.uid='${otherOwnerId}'`);
    await assert.rejects(q(`select public.list_device_compatibility('${shop}','','','',12,0)`), { code: "42501" });
    await db.exec("set role anon");
    await assert.rejects(q(`select public.list_device_compatibility('${shop}','','','',12,0)`), { code: "42501" });
  } finally {
    await db.close();
  }
});
