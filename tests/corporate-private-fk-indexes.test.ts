import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { bootstrap } from "../admin-web/src/modules/data/lib/demo.ts";

const migration = "20270101091611_corporate_private_fk_indexes.sql";
const expected = [
  "enterprise_recovery_policies_assignment_id_fkey",
  "license_changes_actor_id_fkey",
  "memberships_company_id_directory_branch_fkey",
  "memberships_company_id_directory_department_fkey",
  "registration_acceptances_actor_id_fkey",
  "seat_requests_allocation_id_fkey",
  "seat_requests_requested_by_fkey",
  "seat_requests_reviewed_by_fkey",
  "support_cases_diagnostic_actor_fkey",
];

// This intentionally mirrors the advisor's leading-key coverage: it accepts
// partial indexes. Some partial indexes need a separate workload/constraint
// review before treating them as complete FK support.
const coverage = `
  select c.conname from pg_constraint c
  join pg_class t on t.oid=c.conrelid
  join pg_namespace n on n.oid=t.relnamespace
  where c.contype='f' and n.nspname='corporate_private' and not exists (
    select 1 from pg_index i
    join pg_class idx on idx.oid=i.indexrelid
    join pg_am am on am.oid=idx.relam
    where i.indrelid=c.conrelid and i.indisvalid and i.indisready
      and am.amname='btree' and i.indnkeyatts>=cardinality(c.conkey)
      and (array(select k from unnest(i.indkey) with ordinality x(k,ord)
          where ord<=cardinality(c.conkey) order by k))
      = (array(select k from unnest(c.conkey) x(k) order by k))
  ) order by c.conname
`;

test("corporate advisor FK indexes close nine leading-column gaps without altering authorization", async () => {
  const db = new PGlite({ extensions: { pgcrypto } });
  try {
    await db.exec(bootstrap + `
      create role service_role bypassrls;
      create schema storage;
      create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
      create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text);
      alter table storage.objects enable row level security;
      create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,phone text,phone_confirmed_at timestamptz);
      create function auth.jwt() returns jsonb language sql stable as $$ select '{}'::jsonb $$;
    `);
    const files = readdirSync("supabase/migrations")
      .filter((f) => f.endsWith(".sql") && f < migration).sort();
    for (const file of files) {
      await db.transaction((tx) => tx.exec(readFileSync("supabase/migrations/" + file, "utf8")));
    }
    assert.deepEqual((await db.query<{conname:string}>(coverage)).rows.map(r => r.conname), expected);
    const inventory = async () => ({
      functions: (await db.query(`
        select n.nspname,p.proname,pg_get_function_identity_arguments(p.oid) args,
          pg_get_functiondef(p.oid) definition,p.proacl::text acl,p.proconfig,p.prosecdef
        from pg_proc p join pg_namespace n on n.oid=p.pronamespace
        where p.prokind='f' and n.nspname in ('public','corporate_private','emilock_private','fg_private')
        order by n.nspname,p.proname,pg_get_function_identity_arguments(p.oid)
      `)).rows,
      policies: (await db.query(`
        select * from pg_policies where schemaname in
          ('public','corporate_private','emilock_private','fg_private','storage')
        order by schemaname,tablename,policyname
      `)).rows,
      tables: (await db.query(`
        select n.nspname,c.relname,c.relacl::text acl,c.relrowsecurity,c.relforcerowsecurity
        from pg_class c join pg_namespace n on n.oid=c.relnamespace
        where c.relkind='r' and n.nspname in ('public','corporate_private','emilock_private','fg_private','storage')
        order by n.nspname,c.relname
      `)).rows,
      columnGrants: (await db.query(`
        select n.nspname,c.relname,a.attname,a.attacl::text acl
        from pg_class c join pg_namespace n on n.oid=c.relnamespace
        join pg_attribute a on a.attrelid=c.oid
        where c.relkind='r' and a.attnum>0 and not a.attisdropped and a.attacl is not null
        and n.nspname in ('public','corporate_private','emilock_private','fg_private','storage')
        order by n.nspname,c.relname,a.attname
      `)).rows,
      constraints: (await db.query(`
        select n.nspname,c.relname,k.conname,pg_get_constraintdef(k.oid) definition
        from pg_constraint k join pg_class c on c.oid=k.conrelid
        join pg_namespace n on n.oid=c.relnamespace
        where n.nspname in ('public','corporate_private','emilock_private','fg_private','storage')
        order by n.nspname,c.relname,k.conname
      `)).rows,
    });
    const readIndexes = async () => (await db.query<{
      name:string,definition:string,full_nonunique_btree:boolean
    }>(`
      select c.relname name,pg_get_indexdef(c.oid) definition,
        (i.indisready and i.indisvalid and not i.indisunique and i.indpred is null
          and i.indexprs is null and am.amname='btree') full_nonunique_btree
      from pg_index i join pg_class c on c.oid=i.indexrelid
      join pg_namespace n on n.oid=c.relnamespace join pg_am am on am.oid=c.relam
      where n.nspname='corporate_private' order by c.relname
    `)).rows;
    const before = await inventory();
    const beforeIndexes = await readIndexes();
    await db.transaction((tx) => tx.exec(readFileSync("supabase/migrations/" + migration,"utf8")));
    assert.deepEqual((await db.query(coverage)).rows, []);
    assert.deepEqual(await inventory(), before);
    // All nine candidate indexes are regular valid btree indexes, not partial,
    // expressions or unique constraints; no existing index is changed.
    const afterIndexes = await readIndexes();
    const existing = new Set(beforeIndexes.map(i => i.name));
    assert.deepEqual(afterIndexes.filter(i => existing.has(i.name)), beforeIndexes);
    const added = afterIndexes.filter(i => !existing.has(i.name));
    assert.equal(added.length, 9);
    assert.ok(added.every(i => i.full_nonunique_btree));
  } finally {
    await db.close();
  }
});
