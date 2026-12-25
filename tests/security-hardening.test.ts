import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { bootstrap } from "../admin-web/src/modules/data/lib/demo.ts";

test("security hardening audit: private RLS, 20 FK indexes, RPC revocation guards, multi-role isolation & payment integrity", async (t) => {
  const db = new PGlite({ extensions: { pgcrypto } });
  const ownerA = "10000000-0000-4000-8000-000000000101";
  const cashierA = "10000000-0000-4000-8000-000000000102";
  const branchSalesA = "10000000-0000-4000-8000-000000000103";
  const customerA = "10000000-0000-4000-8000-000000000104";
  const ownerB = "10000000-0000-4000-8000-000000000105";
  const revokedUser = "10000000-0000-4000-8000-000000000106";
  const shopA = "20000000-0000-4000-8000-000000000101";
  const shopB = "20000000-0000-4000-8000-000000000102";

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
  ('${ownerA}','owner-a@example.invalid',now()),
  ('${cashierA}','cashier-a@example.invalid',now()),
  ('${branchSalesA}','sales-a@example.invalid',now()),
  ('${customerA}','buyer-a@example.invalid',now()),
  ('${ownerB}','owner-b@example.invalid',now()),
  ('${revokedUser}','revoked@example.invalid',now());
create function auth.jwt() returns jsonb language sql stable as $$ select jsonb_build_object('aal',current_setting('test.aal', true)) $$;
set test.aal='aal2';
set demo.uid='${ownerA}';`,
    );

    const migrationFiles = readdirSync("supabase/migrations")
      .filter((f) => f.endsWith(".sql") && !f.includes("family_guard"))
      .sort();
    assert.ok(migrationFiles.includes("20261223002000_security_hardening_and_indexes.sql"));
    for (const file of migrationFiles) {
      await db.transaction((tx) => tx.exec(readFileSync("supabase/migrations/" + file, "utf8")));
    }

    const q = async (sql: string) => (await db.query<any>(sql)).rows;

    await db.exec(`
      insert into public.shops(id, name, branches) values
        ('${shopA}', 'Audit Shop A', array['Main','North']),
        ('${shopB}', 'Audit Shop B', array['Main']);
      insert into public.members(shop, actor, role) values
        ('${shopA}', '${ownerA}', 'owner'),
        ('${shopA}', '${cashierA}', 'cashier'),
        ('${shopB}', '${ownerB}', 'owner');
    `);

    await q(`select public.branch_admin('${shopA}', 'assign', '${JSON.stringify({
      actor: branchSalesA,
      branch: "Main",
      job: "salesperson",
      permissions: ["inventory", "register"],
      reason: "Seed salesperson role for audit",
    })}'::jsonb)`);

    const [{ saleA }] = await q(`
      select public.complete_new_sale(
        '${shopA}', null, 'new', 'Audit Buyer A', '9990000001', 'buyer-a@example.invalid', null, null,
        'ad_hoc_sale', null, 'Samsung', 'A55', 'SN-AUDIT-001', null, null, 'Main', null,
        2000000, 200000, 0, 0, 6, 'Flat', '2027-02-01'::date, 'Audit Buyer A',
        'qr_generated', null, true, null
      ) as "saleA"
    `);
    const loanA = saleA.agreement_id as string;
    const customerIdA = saleA.customer_id as string;
    const pairingA = saleA.enrollment_token as string;
    const deviceIdA = saleA.device_id as string;

    const [{ ex }] = await q(`select public.exchange_enrollment_token('${loanA}', '${pairingA}') as ex`);
    const credA = ex.device_credential as string;

    // Link customerA to loanA via verified email invitation
    await db.exec(`
      insert into emilock_private.customer_access_invites(shop, customer, email, expires_at)
      values ('${shopA}', '${customerIdA}', 'buyer-a@example.invalid', now() + interval '1 day');
      set test.aal='aal1'; set demo.uid='${customerA}';
    `);
    try {
      await q(`select public.claim_customer_access()`);
    } finally {
      await db.exec(`set test.aal='aal2'; set demo.uid='${ownerA}';`);
    }

    await t.test("all 22 emilock_private tables have RLS enabled and zero direct client grants", async () => {
      const rows = await q(`
        select t.tablename, t.rowsecurity,
          (select count(*)::int from information_schema.role_table_grants g
           where g.table_schema='emilock_private' and g.table_name=t.tablename
             and g.grantee in ('PUBLIC','anon','authenticated')) as grants
        from pg_tables t
        where t.schemaname='emilock_private'
        order by t.tablename;
      `);
      assert.equal(rows.length, 22);
      for (const r of rows) {
        assert.equal(r.rowsecurity, true, `${r.tablename} must have RLS enabled`);
        assert.equal(r.grants, 0, `${r.tablename} must have zero client grants`);
      }
    });

    await t.test("zero foreign keys remain without a covering leading-column index", async () => {
      const unindexed = await q(`
        with fk_cols as (
          select n.nspname as s, t.relname as tbl, c.conname, c.conrelid, c.conkey
          from pg_constraint c
          join pg_class t on t.oid=c.conrelid
          join pg_namespace n on n.oid=t.relnamespace
          where c.contype='f' and n.nspname in ('public','emilock_private')
        )
        select s, tbl, conname from fk_cols fk
        where not exists (
          select 1 from pg_index i
          where i.indrelid=fk.conrelid and i.indisvalid
            and (string_to_array(i.indkey::text, ' ')::int2[])[1:array_length(fk.conkey,1)] = fk.conkey
        );
      `);
      assert.equal(unindexed.length, 0, `Unindexed FKs remaining: ${JSON.stringify(unindexed)}`);
    });

    await t.test("device_locations RLS wraps auth.uid(), requires AAL2, and removes ON DELETE CASCADE", async () => {
      const [pol] = await q(`
        select qual from pg_policies
        where schemaname='public' and tablename='device_locations' and policyname='device_locations_read_staff'
      `);
      assert.ok(pol.qual.includes("aal2"), "device_locations_read_staff must explicitly require aal2");
      assert.ok(!/(?<!SELECT\s)auth\.uid\(\)/i.test(pol.qual), "auth.uid() must be wrapped in initplan (select auth.uid())");

      const fks = await q(`
        select conname, confdeltype from pg_constraint c
        join pg_class t on t.oid=c.conrelid
        join pg_namespace n on n.oid=t.relnamespace
        where n.nspname='public' and t.relname='device_locations' and c.contype='f';
      `);
      assert.equal(fks.length, 3);
      for (const fk of fks) assert.equal(fk.confdeltype, "a", `${fk.conname} must be NO ACTION, not CASCADE`);

      // Confirm incident guard blocks new background location inserts even for superuser
      await assert.rejects(
        () => q(`insert into public.device_locations(shop, loan, device, lat, lng, source) values ('${shopA}', '${loanA}', '${deviceIdA}', 23.0225, 72.5714, 'gps')`),
        /Background location sharing is disabled/,
      );

      // Seed one pre-incident historical location row strictly inside in-memory PGlite to test SELECT RLS
      await db.exec(`set session_replication_role = replica;`);
      try {
        await db.exec(`
          insert into public.device_locations(shop, loan, device, lat, lng, source)
          values ('${shopA}', '${loanA}', '${deviceIdA}', 23.0225, 72.5714, 'gps');
        `);
      } finally {
        await db.exec(`set session_replication_role = origin;`);
      }

      // Multi-role SELECT checks under real PostgreSQL role switching
      await db.exec(`set role authenticated; set test.aal='aal2'; set demo.uid='${ownerA}';`);
      try {
        assert.equal((await q(`select id from public.device_locations`)).length, 1);
        // Direct write must be denied
        await assert.rejects(
          () => q(`insert into public.device_locations(shop,loan,device,lat,lng) values('${shopA}','${loanA}','${deviceIdA}',1,1)`),
          /permission denied|42501/,
        );
        // AAL1 owner denied
        await db.exec(`set test.aal='aal1';`);
        assert.equal((await q(`select id from public.device_locations`)).length, 0);
        // Cashier AAL2 allowed
        await db.exec(`set test.aal='aal2'; set demo.uid='${cashierA}';`);
        assert.equal((await q(`select id from public.device_locations`)).length, 1);
        // Salesperson, customer, cross-shop owner, revoked user ALL denied
        for (const uid of [branchSalesA, customerA, ownerB, revokedUser]) {
          await db.exec(`set demo.uid='${uid}';`);
          assert.equal((await q(`select id from public.device_locations`)).length, 0);
        }
      } finally {
        await db.exec(`reset role; set test.aal='aal2'; set demo.uid='${ownerA}';`);
      }
    });

    await t.test("internal emilock_private helpers are revoked from anon & authenticated", async () => {
      const rows = await q(`
        select p.proname,
          has_function_privilege('anon', p.oid, 'EXECUTE') as anon_exec,
          has_function_privilege('authenticated', p.oid, 'EXECUTE') as auth_exec
        from pg_proc p
        join pg_namespace n on n.oid=p.pronamespace
        where n.nspname='emilock_private'
          and p.proname in ('branch_permissions','compute_compatibility_status','normalize_indian_mobile');
      `);
      assert.equal(rows.length, 3);
      for (const r of rows) {
        assert.equal(r.anon_exec, false, `${r.proname} must not be executable by anon`);
        assert.equal(r.auth_exec, false, `${r.proname} must not be executable by authenticated`);
      }
      // Service-only claim_push must remain uncallable by anon and authenticated
      const [cp] = await q(`
        select has_function_privilege('anon', 'public.claim_push()'::regprocedure, 'EXECUTE') as a,
               has_function_privilege('authenticated', 'public.claim_push()'::regprocedure, 'EXECUTE') as u,
               has_function_privilege('anon', 'emilock_private.device_ack_command(uuid,uuid,text,text,text)'::regprocedure, 'EXECUTE') as ack_a,
               has_function_privilege('authenticated', 'emilock_private.device_ack_command(uuid,uuid,text,text,text)'::regprocedure, 'EXECUTE') as ack_u,
               has_function_privilege('anon', 'emilock_private.guard_assistance_request()'::regprocedure, 'EXECUTE') as guard_a,
               has_function_privilege('authenticated', 'emilock_private.guard_assistance_request()'::regprocedure, 'EXECUTE') as guard_u
      `);
      assert.equal(cp.a, false);
      assert.equal(cp.u, false);
      assert.equal(cp.ack_a, true);
      assert.equal(cp.ack_u, true);
      assert.equal(cp.guard_a, false);
      assert.equal(cp.guard_u, false);
    });

    await t.test("Storage kyc-private bucket is private and enforces AAL2 owner-only path format", async () => {
      const [bucket] = await q(`select public, file_size_limit from storage.buckets where id='kyc-private'`);
      assert.equal(bucket.public, false);
      assert.ok(bucket.file_size_limit <= 5242880);

      const goodPath = `${shopA}/${customerIdA}/11111111-1111-4111-8111-111111111111.pdf`;
      const traversalPath = `${shopA}/../${customerIdA}/11111111-1111-4111-8111-111111111111.pdf`;
      await db.exec(`set role authenticated; set test.aal='aal2'; set demo.uid='${ownerA}';`);
      try {
        assert.equal((await q(`select public.can_access_kyc('${goodPath}') as ok`))[0].ok, true);
        assert.equal((await q(`select public.can_access_kyc('${traversalPath}') as ok`))[0].ok, false);
        assert.equal((await q(`select public.can_access_kyc('${shopA}/${customerIdA}/bad.exe') as ok`))[0].ok, false);

        // AAL1 owner, cashier, salesperson, customer, cross-shop owner all blocked
        await db.exec(`set test.aal='aal1';`);
        assert.equal((await q(`select public.can_access_kyc('${goodPath}') as ok`))[0].ok, false);
        await db.exec(`set test.aal='aal2';`);
        for (const uid of [cashierA, branchSalesA, customerA, ownerB, revokedUser]) {
          await db.exec(`set demo.uid='${uid}';`);
          assert.equal((await q(`select public.can_access_kyc('${goodPath}') as ok`))[0].ok, false);
        }
      } finally {
        await db.exec(`reset role; set test.aal='aal2'; set demo.uid='${ownerA}';`);
      }
    });

    await t.test("payment integrity: duplicate reference blocked, cashier reversal blocked, owner reversal works", async () => {
      const [{ id: payId }] = await q(`select public.post_payment('${shopA}', '${loanA}', 300000, 'AUDIT-PAY-1', 'cash') as id`);
      assert.ok(payId);
      // Duplicate ref with different amount fails with 23505
      await assert.rejects(
        () => q(`select public.post_payment('${shopA}', '${loanA}', 350000, 'AUDIT-PAY-1', 'cash')`),
        { code: "23505" },
      );
      // Cashier cannot reverse payments
      await db.exec(`set role authenticated; set test.aal='aal2'; set demo.uid='${cashierA}';`);
      try {
        await assert.rejects(
          () => q(`insert into public.entries(shop,loan,amount,ref,undo,reason) values('${shopA}','${loanA}',-300000,'REV-1','${payId}','Unauthorized')`),
          /Forbidden|permission denied|42501/,
        );
      } finally {
        await db.exec(`reset role; set test.aal='aal2'; set demo.uid='${ownerA}';`);
      }
      // Owner at AAL2 can post a reversal entry
      await db.exec(`set role authenticated; set test.aal='aal2'; set demo.uid='${ownerA}';`);
      try {
        const [{ id: revId }] = await q(`insert into public.entries(shop,loan,amount,ref,undo,reason) values('${shopA}','${loanA}',-300000,'REV-OWNER-1','${payId}','Owner verified reversal') returning id`);
        assert.ok(revId);
      } finally {
        await db.exec(`reset role; set test.aal='aal2'; set demo.uid='${ownerA}';`);
      }
      // Customer cannot post payment
      await db.exec(`set test.aal='aal1'; set demo.uid='${customerA}';`);
      try {
        await assert.rejects(
          () => q(`select public.post_payment('${shopA}', '${loanA}', 100000, 'CUST-PAY-1', 'cash')`),
          /Forbidden|42501/,
        );
      } finally {
        await db.exec(`reset role; set test.aal='aal2'; set demo.uid='${ownerA}';`);
      }
    });

    await t.test("device_push, report_restoration, push_console, restoration_console enforce revoked_at while customer sync survives", async () => {
      // Valid enrolled device can register FCM token and report heartbeat
      await q(`select public.device_push('${loanA}', '${credA}', 'fcm_valid_token_123456789012345', null)`);
      await q(`select public.device_send_heartbeat('${loanA}', 'ACTIVE_UNRESTRICTED', '0.19', 90, 'wifi', '${credA}')`);

      // Issue restoration ticket before revoking
      const [{ rc }] = await q(`select public.restoration_console('${shopA}', '${loanA}', 'Test offline restore ticket') as rc`);
      assert.ok(rc.expires);

      // Revoke credential as AAL2 owner
      await q(`select public.revoke_device_enrollment_token('${shopA}', '${loanA}', 'Security audit revocation')`);

      // Device RPCs MUST reject revoked credential
      await assert.rejects(
        () => q(`select public.device_push('${loanA}', '${credA}', 'fcm_new_token_12345678901234567', null)`),
        /Device credential revoked/,
      );
      await assert.rejects(
        () => q(`select public.report_restoration('${loanA}', '${credA}', ${rc.expires})`),
        /Device credential revoked/,
      );
      await assert.rejects(
        () => q(`select public.restoration_console('${shopA}', '${loanA}', 'Should fail after revoke')`),
        /An active credential/,
      );
      await assert.rejects(
        () => q(`select public.push_console('${shopA}', '${loanA}')`),
        /Active device registration required/,
      );

      // Even if someone manually pushed expires_at into the future while leaving revoked_at set,
      // our hardened RPCs STILL reject!
      await db.exec(`
        update emilock_private.device_enrollment_tokens
        set expires_at = now() + interval '30 days'
        where loan = '${loanA}';
      `);
      await assert.rejects(
        () => q(`select public.device_push('${loanA}', '${credA}', 'fcm_bypass_attempt_123456789012', null)`),
        /Device credential revoked/,
      );
      await assert.rejects(
        () => q(`select public.report_restoration('${loanA}', '${credA}', ${rc.expires})`),
        /Device credential revoked/,
      );
      await assert.rejects(
        () => q(`select public.restoration_console('${shopA}', '${loanA}', 'Bypass attempt')`),
        /An active credential/,
      );

      // Customer account synchronization STILL succeeds after device revocation!
      await db.exec(`set test.aal='aal1'; set demo.uid='${customerA}';`);
      try {
        const [{ stmts }] = await q(`select public.customer_statement() as stmts`);
        assert.equal(stmts.length, 1);
        assert.equal(stmts[0].id, loanA);
      } finally {
        await db.exec(`set test.aal='aal2'; set demo.uid='${ownerA}';`);
      }

      // Cross-shop owner & anonymous role denied on admin consoles
      await db.exec(`set demo.uid='${ownerB}';`);
      try {
        await assert.rejects(() => q(`select public.push_console('${shopA}', null)`), /Forbidden|42501/);
        await assert.rejects(() => q(`select public.restoration_console('${shopA}', '${loanA}', null)`), /Forbidden|42501/);
        await assert.rejects(() => q(`select public.admin_device_release('${shopA}', '${loanA}', null)`), /Forbidden|42501/);
      } finally {
        await db.exec(`set test.aal='aal2'; set demo.uid='${ownerA}';`);
      }
    });
  } finally {
    await db.close();
  }
});
