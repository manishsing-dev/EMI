import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { bootstrap } from "../admin-web/src/modules/data/lib/demo.ts";
import {
  buildReleaseReference,
  canApplyChildControls,
  classifyLocationFreshness,
  createInitialStore,
  detectScheduleConflicts,
  filterFamilyDevices,
  prioritizeCommandQueue,
} from "../family-guard/state.ts";

test("Family Guard helpers enforce adult/child separation, location freshness, conflicts & command priority", () => {
  const store = createInitialStore();
  const child = store.members.find((m) => m.role === "child")!;
  const adult = store.members.find((m) => m.role === "adult")!;
  const guardian = store.members.find((m) => m.role === "primary_guardian")!;

  assert.equal(canApplyChildControls(child), true);
  assert.equal(canApplyChildControls(adult), false);
  assert.equal(canApplyChildControls(guardian), false);

  const liveSnap = store.locations.find((l) => l.memberId === child.id)!;
  assert.equal(classifyLocationFreshness(child, liveSnap).state, "live");

  const pausedAdult = store.members.find((m) => !m.locationSharingEnabled)!;
  assert.equal(classifyLocationFreshness(pausedAdult, undefined).state, "paused");

  const filtered = filterFamilyDevices(store.devices, store.members, {
    query: "pixel",
    status: "online",
    role: "child",
    enrollment: "enrolled_verified",
  });
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].model, "Pixel 8a");

  const overlaps = detectScheduleConflicts([
    { id: "1", familyId: "f", name: "A", type: "school", daysLabel: "Mon–Fri", startTime: "08:00", endTime: "14:00", priority: 80, enabled: true, targetMemberIds: [] },
    { id: "2", familyId: "f", name: "B", type: "custom", daysLabel: "Mon–Fri", startTime: "12:00", endTime: "16:00", priority: 50, enabled: true, targetMemberIds: [] },
  ]);
  assert.equal(overlaps.length, 1);
  assert.ok(overlaps[0].includes("A takes priority"));

  const prioritized = prioritizeCommandQueue(
    [
      { id: "c1", familyId: "f", deviceId: "d1", commandType: "sync_policy", label: "Sync", state: "pending", requestedAt: new Date().toISOString() },
    ],
    { id: "c2", familyId: "f", deviceId: "d1", commandType: "release_device", label: "Release", state: "requested", requestedAt: new Date().toISOString() },
  );
  assert.equal(prioritized[0].commandType, "release_device");
  assert.equal(prioritized[1].state, "cancelled");
  assert.ok(buildReleaseReference("dev-ananya").startsWith("FG-REL-"));
});

test("Family Guard SQL migration enforces multi-family isolation & blocks child controls on adults", async () => {
  const db = new PGlite({ extensions: { pgcrypto } });
  const parentA = "70000000-0000-4000-8000-000000000001";
  const parentB = "70000000-0000-4000-8000-000000000002";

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
  ('${parentA}','a@example.invalid',now()),
  ('${parentB}','b@example.invalid',now());
create function auth.jwt() returns jsonb language sql stable as $$ select jsonb_build_object('aal','aal2') $$;
set demo.uid='${parentA}';`,
    );

    const files = readdirSync("supabase/migrations").filter((f) => f.endsWith(".sql")).sort();
    assert.ok(files.includes("20261224002300_family_guard_platform.sql"), "Family Guard migration missing");
    assert.ok(files.includes("20261224002600_family_guard_fk_indexes.sql"), "Family Guard FK indexes migration missing");
    for (const file of files) {
      await db.transaction((tx) => tx.exec(readFileSync("supabase/migrations/" + file, "utf8")));
    }

    const q = async (sql: string) => (await db.query<any>(sql)).rows;
    const familyGuardRls = await q(`
      select n.nspname as schema_name, c.relname as table_name, c.relrowsecurity as rls_enabled,
        exists (
          select 1 from information_schema.role_table_grants g
          where g.table_schema = n.nspname and g.table_name = c.relname
            and g.grantee in ('PUBLIC', 'anon', 'authenticated')
        ) as has_client_grants
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where c.relkind = 'r' and (n.nspname = 'fg_private' or (n.nspname = 'public' and c.relname like 'fg\\_%' escape '\\'))
      order by n.nspname, c.relname
    `);
    assert.ok(familyGuardRls.length > 0, "Family Guard tables must exist");
    for (const table of familyGuardRls) {
      assert.equal(table.rls_enabled, true, `${table.schema_name}.${table.table_name} must have RLS enabled`);
      if (table.schema_name === "fg_private") {
        assert.equal(table.has_client_grants, false, `${table.table_name} must not have direct client grants`);
      }
    }
    const unindexedForeignKeys = await q(`
      with fk_cols as (
        select c.conrelid, c.conkey, n.nspname as schema_name, t.relname as table_name, c.conname
        from pg_constraint c
        join pg_class t on t.oid = c.conrelid
        join pg_namespace n on n.oid = t.relnamespace
        where c.contype = 'f' and n.nspname in ('public', 'emilock_private', 'fg_private')
      )
      select schema_name, table_name, conname
      from fk_cols fk
      where not exists (
        select 1 from pg_index i
        where i.indrelid = fk.conrelid and i.indisvalid
          and (string_to_array(i.indkey::text, ' ')::int2[])[1:array_length(fk.conkey, 1)] = fk.conkey
      )
    `);
    assert.deepEqual(unindexedForeignKeys, [], "Every active-migration foreign key must have a covering index");

    await db.exec("set role authenticated");
    const [{ res: famA }] = await q(`select public.fg_create_family('Alpha Family','Parent A') as res`);
    await db.exec(`set demo.uid='${parentB}'`);
    const [{ res: famB }] = await q(`select public.fg_create_family('Beta Family','Parent B') as res`);

    // Family isolation: Parent B cannot see Family A
    const visibleToB = await q(`select id from public.fg_families`);
    assert.equal(visibleToB.length, 1);
    assert.equal(visibleToB[0].id, famB.family_id);

    // Seed adult & child devices for Family A as superuser
    await db.exec("reset role");
    const [{ id: childId }] = await q(
      `insert into public.fg_members(family_id,display_name,role,age_group) values ('${famA.family_id}','Kid A','child','under_13') returning id`,
    );
    const [{ id: childDev }] = await q(
      `insert into public.fg_devices(family_id,member_id,device_name,management_model) values ('${famA.family_id}','${childId}','Kid Tablet','supervised_child') returning id`,
    );
    const [{ id: adultDev }] = await q(
      `insert into public.fg_devices(family_id,member_id,device_name,management_model) values ('${famA.family_id}','${famA.member_id}','Parent Phone','voluntary_companion') returning id`,
    );

    // Back to Parent A: child policy succeeds, adult policy MUST FAIL
    await db.exec(`set role authenticated; set demo.uid='${parentA}'`);
    const [{ pol }] = await q(
      `select public.fg_update_policy('${famA.family_id}','${childDev}',120,true,true,true,true) as pol`,
    );
    assert.equal(pol.sync_state, "pending");

    await assert.rejects(
      q(`select public.fg_update_policy('${famA.family_id}','${adultDev}',120,true,true,true,true)`),
      { code: "22023" },
    );

    // Parent B CANNOT issue commands against Family A
    await db.exec(`set demo.uid='${parentB}'`);
    await assert.rejects(
      q(`select public.fg_issue_command('${famA.family_id}','${childDev}','ring','Cross-family attempt')`),
      { code: "42501" },
    );

    // Parent A can issue release command and status flips to release_pending honestly
    await db.exec(`set demo.uid='${parentA}'`);
    await q(`select public.fg_issue_command('${famA.family_id}','${childDev}','release_device','Graduated')`);
    const [relDev] = await q(`select enrollment_status from public.fg_devices where id='${childDev}'`);
    assert.equal(relDev.enrollment_status, "release_pending");
  } finally {
    await db.close();
  }
});
