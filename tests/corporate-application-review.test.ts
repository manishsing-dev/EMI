import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

test("corporate review requires a separate stepped-up platform reviewer", async () => {
  const db = new PGlite();
  const applicant = "20000000-0000-4000-8000-000000000001";
  const reviewer = "20000000-0000-4000-8000-000000000002";
  const unrelated = "20000000-0000-4000-8000-000000000003";
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create schema auth;
      create schema storage;
      create schema emilock_private;
      create table auth.users(id uuid primary key, email_confirmed_at timestamptz);
      create table public.shops(id uuid primary key default gen_random_uuid(), name text, management_mode text);
      create table emilock_private.platform_admins(actor uuid primary key);
      create table storage.buckets(id text primary key,name text,public boolean);
      create table storage.objects(bucket_id text,name text);
      create function auth.uid() returns uuid language sql stable
        as $$ select nullif(current_setting('fixture.actor',true),'')::uuid $$;
      create function auth.jwt() returns jsonb language sql stable
        as $$ select jsonb_build_object('aal',current_setting('fixture.aal',true)) $$;
      insert into auth.users values ('${applicant}',now()), ('${reviewer}',now()), ('${unrelated}',now());
      insert into emilock_private.platform_admins values ('${reviewer}');
    `);
    for (const migration of [
      "20261224003000_corporate_tenant_foundation.sql",
      "20261224003100_corporate_application_review.sql",
      "20261224003200_corporate_license_allocations.sql",
      "20261224003300_corporate_assets_and_reservations.sql",
    ]) await db.transaction(tx => tx.exec(readFileSync(`supabase/migrations/${migration}`, "utf8")));
    await db.exec(`set role authenticated; set fixture.actor = '${applicant}'; set fixture.aal = 'aal1';`);
    const submit = "select public.corporate_submit_application('Company A Limited','Company A',20) as id";
    await assert.rejects(db.exec(submit), { code: "42501" });
    await db.exec("set fixture.aal = 'aal2'");
    const application = (await db.query<{id: string}>(submit)).rows[0].id;
    const review = (state: string) => db.query<{company: string}>(
      "select public.corporate_review_company_application($1,$2,'Staging review') as company",
      [application, state],
    );
    await assert.rejects(review("under_review"), { code: "42501" });
    await assert.rejects(db.exec("select * from public.corporate_list_applications(true)"), { code: "42501" });
    await db.exec(`set fixture.actor = '${unrelated}'`);
    assert.deepEqual((await db.query("select * from public.corporate_list_applications()")).rows, []);
    await db.exec(`reset role; insert into emilock_private.platform_admins values ('${applicant}');
      set role authenticated; set fixture.actor = '${applicant}'`);
    await assert.rejects(review("under_review"), { code: "42501" });
    await db.exec(`reset role; delete from emilock_private.platform_admins where actor = '${applicant}';
      set role authenticated`);
    await db.exec(`set fixture.actor = '${reviewer}'; set fixture.aal = 'aal1'`);
    await assert.rejects(review("under_review"), { code: "42501" });
    await db.exec("set fixture.aal = 'aal2'");
    await assert.rejects(review("approved"), { code: "22023" });
    await review("under_review");
    const { company } = (await review("approved")).rows[0];
    await assert.rejects(review("approved"), { code: "22023" });
    const allocate = () => db.query(
      "select public.corporate_allocate_licenses($1,1,now() + interval '30 days','Staging allocation')",
      [company],
    );
    await allocate();
    assert.deepEqual((await db.query("select * from public.corporate_list_workspaces()")).rows, []);
    await db.exec(`set fixture.actor = '${applicant}'`);
    await assert.rejects(allocate(), { code: "42501" });
    assert.equal(Number((await db.query<{allocated_seats: string}>(
      "select allocated_seats from public.corporate_license_totals($1)", [company],
    )).rows[0].allocated_seats), 1);
    const asset = async (tag: string) => (await db.query<{id: string}>(
      "select public.corporate_create_asset($1,$2,'Company phone') as id", [company, tag],
    )).rows[0].id;
    const firstAsset = await asset("SG-001");
    const secondAsset = await asset("SG-002");
    const reserve = (assetId: string) => db.query(
      "select public.corporate_reserve_asset_enrollment($1,$2)", [company, assetId],
    );
    assert.deepEqual((await reserve(firstAsset)).rows, (await reserve(firstAsset)).rows);
    await assert.rejects(reserve(secondAsset), { code: "22023" });
    await db.exec(`set fixture.actor = '${unrelated}'`);
    await assert.rejects(db.query("select * from public.corporate_license_totals($1)", [company]), { code: "42501" });
    await assert.rejects(reserve(firstAsset), { code: "42501" });
    await db.exec(`set fixture.actor = '${applicant}'`);
    assert.deepEqual((await db.query("select * from public.corporate_list_workspaces()")).rows,
      [{ company_id: company, company_name: "Company A" }]);
    await db.exec("reset role");
    assert.deepEqual((await db.query("select state from corporate_private.application_events order by recorded_at")).rows,
      [{ state: "submitted" }, { state: "under_review" }, { state: "approved" }]);
  } finally {
    await db.close();
  }
});
