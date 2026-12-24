import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

const migration = readFileSync(
  "supabase/migrations/20261224003000_corporate_tenant_foundation.sql", "utf8",
);
const companyA = "10000000-0000-4000-8000-000000000001";
const companyB = "10000000-0000-4000-8000-000000000002";
const companyC = "10000000-0000-4000-8000-000000000003";
const actorA = "20000000-0000-4000-8000-000000000001";
const actorB = "20000000-0000-4000-8000-000000000002";

test("corporate foundation isolates organization, workspace RPC and private media", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create schema auth;
      create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable
        as $$ select nullif(current_setting('fixture.actor', true), '')::uuid $$;
      create function auth.jwt() returns jsonb language sql stable
        as $$ select jsonb_build_object('aal',current_setting('fixture.aal', true)) $$;
      create table public.shops(id uuid primary key, name text, management_mode text);
      create schema storage;
      create table storage.buckets(id text primary key, name text, public boolean);
      create table storage.objects(bucket_id text, name text);
      alter table storage.objects enable row level security;
      grant usage on schema storage to authenticated;
      grant select, insert, update, delete on storage.objects to authenticated;
    `);
    await db.transaction(tx => tx.exec(migration));
    await db.exec(`
      insert into auth.users values ('${actorA}'), ('${actorB}');
      insert into public.shops values
        ('${companyA}', 'Company A', 'corporate_mdm'),
        ('${companyB}', 'Company B', 'corporate_mdm'),
        ('${companyC}', 'Company C', 'corporate_mdm');
      insert into corporate_private.companies values
        ('${companyA}', 'active'), ('${companyB}', 'active'), ('${companyC}', 'pending');
      insert into corporate_private.memberships (company_id, actor_id, role) values
        ('${companyA}', '${actorA}', 'company_owner'),
        ('${companyB}', '${actorB}', 'viewer'),
        ('${companyC}', '${actorA}', 'company_owner');
      insert into public.corporate_branches select id, id, 'Main' from public.shops;
      insert into public.corporate_departments select id, id, id, 'Operations' from public.shops;
      insert into public.corporate_teams select id, id, id, 'Field' from public.shops;
      insert into storage.objects
        select 'corporate-private-media', id || '/logos/logo.png' from public.shops;
      insert into storage.objects values ('corporate-private-media', 'invalid-prefix/logo.png');
    `);
    await assert.rejects(
      db.exec(`insert into public.corporate_departments (company_id, branch_id, name)
        values ('${companyA}', '${companyB}', 'Invalid')`),
      { code: "23503" },
    );

    await db.exec(`set role authenticated; set fixture.actor = '${actorA}'; set fixture.aal = 'aal2'`);
    for (const table of ["corporate_branches", "corporate_departments", "corporate_teams"]) {
      const result = await db.query(`select company_id from public.${table}`);
      assert.deepEqual(result.rows, [{ company_id: companyA }]);
    }
    assert.deepEqual((await db.query("select * from public.corporate_list_workspaces()")).rows,
      [{ company_id: companyA, company_name: "Company A" }]);
    assert.deepEqual((await db.query("select name from storage.objects")).rows,
      [{ name: `${companyA}/logos/logo.png` }]);
    await assert.rejects(db.exec("delete from public.corporate_teams"), { code: "42501" });
    await assert.rejects(db.exec("update public.corporate_branches set name = 'Changed'"), { code: "42501" });
    await assert.rejects(db.exec("insert into public.corporate_branches default values"), { code: "42501" });
    await assert.rejects(db.exec("select * from corporate_private.memberships"), { code: "42501" });
    await assert.rejects(db.exec("update corporate_private.memberships set role = 'company_owner'"), { code: "42501" });
    await assert.rejects(db.exec(`insert into storage.objects values
      ('corporate-private-media', '${companyB}/foreign.png')`), { code: "42501" });
    assert.deepEqual((await db.query("delete from storage.objects returning name")).rows, []);
    assert.deepEqual((await db.query("update storage.objects set name = 'changed' returning name")).rows, []);

    await db.exec("set fixture.aal = 'aal1'");
    assert.deepEqual((await db.query("select * from public.corporate_list_workspaces()")).rows, []);
    await db.exec(`set fixture.actor = '${actorB}'; set fixture.aal = 'aal2'`);
    assert.deepEqual((await db.query("select company_id from public.corporate_teams")).rows,
      [{ company_id: companyB }]);
    assert.deepEqual((await db.query("select name from storage.objects")).rows, []);

    await db.exec(`reset role; update public.shops set management_mode = 'emi_financing'
      where id = '${companyB}'; set role authenticated`);
    assert.deepEqual((await db.query("select * from public.corporate_list_workspaces()")).rows, []);

    await db.exec(`reset role; update public.shops set management_mode = 'corporate_mdm'
      where id = '${companyB}'; update corporate_private.companies set state = 'suspended'
      where company_id = '${companyB}'; set role authenticated`);
    assert.deepEqual((await db.query("select company_id from public.corporate_teams")).rows, []);
    await db.exec(`reset role; update corporate_private.memberships set revoked_at = now()
      where actor_id = '${actorA}'; set role authenticated; set fixture.actor = '${actorA}'`);
    assert.deepEqual((await db.query("select * from public.corporate_list_workspaces()")).rows, []);
    await db.exec("reset role; set role anon");
    await assert.rejects(db.exec("select * from public.corporate_list_workspaces()"), { code: "42501" });
  } finally {
    await db.close();
  }
});
