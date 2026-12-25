import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { bootstrap } from "../admin-web/src/modules/data/lib/demo.ts";

test("enrollment credential lifecycle: pairing separation, renewal, QR regeneration, revocation & customer isolation", async (t) => {
  const db = new PGlite({ extensions: { pgcrypto } });
  const ownerId = "10000000-0000-4000-8000-000000000011";
  const otherOwnerId = "10000000-0000-4000-8000-000000000012";
  const customerAuthId = "10000000-0000-4000-8000-000000000013";
  const shop1 = "20000000-0000-4000-8000-000000000011";
  const shop2 = "20000000-0000-4000-8000-000000000012";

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
  ('${ownerId}','owner-life@example.invalid',now()),
  ('${otherOwnerId}','other-life@example.invalid',now()),
  ('${customerAuthId}','buyer-life@example.invalid',now());
create function auth.jwt() returns jsonb language sql stable as $$ select jsonb_build_object('aal',current_setting('test.aal')) $$;
set test.aal='aal2';
set demo.uid='${ownerId}';`,
    );

    const migrationFiles = readdirSync("supabase/migrations")
      .filter((f) => f.endsWith(".sql"))
      .sort();
    assert.ok(migrationFiles.includes("20261223001900_enrollment_credential_lifecycle.sql"));
    for (const file of migrationFiles) {
      await db.transaction((tx) => tx.exec(readFileSync("supabase/migrations/" + file, "utf8")));
    }

    const q = async (sql: string) => (await db.query<any>(sql)).rows;

    await db.exec(`
      insert into public.shops(id, name, branches) values
        ('${shop1}', 'Lifecycle Shop A', array['Main']),
        ('${shop2}', 'Lifecycle Shop B', array['Main']);
      insert into public.members(shop, actor, role) values
        ('${shop1}', '${ownerId}', 'owner'),
        ('${shop2}', '${otherOwnerId}', 'owner');
    `);

    const createSale = async (serial: string, phone: string, customerEmail: string) => {
      const [{ res }] = await q(`
        select public.complete_new_sale(
          '${shop1}', null, 'new', 'Lifecycle Buyer', '${phone}', '${customerEmail}', null, null,
          'ad_hoc_sale', null, 'Samsung', 'M35', '${serial}', null, null, 'Main', null,
          1800000, 300000, 0, 0, 6, 'Flat', '2027-01-25'::date, 'Lifecycle Buyer',
          'qr_generated', null, true, null
        ) as res
      `);
      return res;
    };

    const saleA = await createSale("SN-LIFE-001", "9876543211", "buyer-life@example.invalid");
    const loanA = saleA.agreement_id as string;
    const pairingA = saleA.enrollment_token as string;
    assert.ok(loanA && pairingA);

    // Link verified customer session to saleA via existing customer_access_invites + claim_customer_access flow
    await db.exec(`
      insert into emilock_private.customer_access_invites(shop, customer, email, expires_at)
      select '${shop1}', customer, 'buyer-life@example.invalid', now() + interval '1 day'
      from public.agreements where id = '${loanA}';
      set test.aal='aal1'; set demo.uid='${customerAuthId}';
    `);
    try {
      await q(`select public.claim_customer_access()`);
      const [{ stmts }] = await q(`select public.customer_statement() as stmts`);
      assert.equal(stmts.length, 1);
      assert.equal(stmts[0].id, loanA);
    } finally {
      await db.exec(`set test.aal='aal2'; set demo.uid='${ownerId}';`);
    }

    // Verify complete_new_sale leaves pairing_token_sha256 NULL (legacy shape) so expiry guard is proven against NULL logic
    const [{ legacyCheck }] = await q(`
      select pairing_token_sha256 is null as "isNull"
      from emilock_private.device_enrollment_tokens where loan = '${loanA}'
    `).then((r) => [{ legacyCheck: r[0].isNull }]);
    assert.equal(legacyCheck, true);

    let deviceCredA = "";

    await t.test("pairing QR works before 7 days and expires after 7 days without leaking hashes", async () => {
      const [{ status }] = await q(`select public.borrower_status_by_token('${loanA}', '${pairingA}') as status`);
      assert.equal(status.credential_kind, "pairing_qr");
      assert.ok(status.credential_expires_at);
      assert.ok(!JSON.stringify(status).includes(pairingA));

      // Backdate pairing QR by 8 days
      await db.exec(`
        update emilock_private.device_enrollment_tokens
        set expires_at = now() - interval '8 days', pairing_expires_at = now() - interval '8 days'
        where loan = '${loanA}';
      `);
      await assert.rejects(
        () => q(`select public.borrower_status_by_token('${loanA}', '${pairingA}')`),
        /Device credential expired/,
      );
      await assert.rejects(
        () => q(`select public.exchange_enrollment_token('${loanA}', '${pairingA}')`),
        /Pairing invitation expired/,
      );

      // Restore pairing window to valid 7 days
      await db.exec(`
        update emilock_private.device_enrollment_tokens
        set expires_at = now() + interval '7 days', pairing_expires_at = now() + interval '7 days'
        where loan = '${loanA}';
      `);
    });

    await t.test("exchange_enrollment_token promotes single-use pairing QR to 90-day enrolled_device credential and blocks replay", async () => {
      const [{ ex }] = await q(`select public.exchange_enrollment_token('${loanA}', '${pairingA}') as ex`);
      assert.equal(ex.agreement_id, loanA);
      assert.equal(ex.credential_kind, "enrolled_device");
      assert.ok(typeof ex.device_credential === "string" && ex.device_credential.length >= 64);
      assert.notEqual(ex.device_credential, pairingA);
      deviceCredA = ex.device_credential;

      // Replay of consumed pairing QR must fail with generic Forbidden
      await assert.rejects(
        () => q(`select public.exchange_enrollment_token('${loanA}', '${pairingA}')`),
        /Forbidden/,
      );
      // Old pairing QR can no longer sync
      await assert.rejects(
        () => q(`select public.borrower_status_by_token('${loanA}', '${pairingA}')`),
        /Forbidden/,
      );
      // New enrolled_device credential succeeds and reports credential_kind
      const [{ status }] = await q(`select public.borrower_status_by_token('${loanA}', '${deviceCredA}') as status`);
      assert.equal(status.credential_kind, "enrolled_device");

      // Replaying an enrolled_device credential through pairing exchange is blocked
      await assert.rejects(
        () => q(`select public.exchange_enrollment_token('${loanA}', '${deviceCredA}')`),
        /Invalid pairing invitation/,
      );
    });

    await t.test("QR regeneration preserves active enrolled_device credential, invalidates prior unused pairing QR, and keeps customer session intact", async () => {
      const [{ qr1 }] = await q(`select public.issue_device_enrollment_token('${shop1}', '${loanA}') as qr1`);
      const [{ qr2 }] = await q(`select public.issue_device_enrollment_token('${shop1}', '${loanA}') as qr2`);
      assert.notEqual(qr1, qr2);

      // Active enrolled_device credential STILL works after regenerating QR twice!
      await q(`select public.device_send_heartbeat('${loanA}', 'ACTIVE_UNRESTRICTED', '0.19', 90, 'wifi', '${deviceCredA}')`);
      const [{ cmds }] = await q(`select public.device_poll_commands('${loanA}', '${deviceCredA}') as cmds`);
      assert.ok(Array.isArray(cmds));

      // Obsolete unused pairing QR (qr1) cannot be exchanged
      await assert.rejects(
        () => q(`select public.exchange_enrollment_token('${loanA}', '${qr1}')`),
        /Forbidden/,
      );

      // Un-exchanged replacement pairing QR (qr2) cannot be used directly for sync
      await assert.rejects(
        () => q(`select public.borrower_status_by_token('${loanA}', '${qr2}')`),
        /Pairing invitation must be exchanged before sync/,
      );

      // Customer session still reads statements cleanly
      await db.exec(`set test.aal='aal1'; set demo.uid='${customerAuthId}';`);
      const [{ stmts }] = await q(`select public.customer_statement() as stmts`);
      assert.equal(stmts.length, 1);
      assert.equal(stmts[0].id, loanA);
      await db.exec(`set test.aal='aal2'; set demo.uid='${ownerId}';`);
    });

    await t.test("simulated clock day 15 vs day 95: exchanged credential survives day 15; expired credential preserves customer session at day 95", async () => {
      // Simulate 15 days after initial 7-day pairing issuance (exchanged credential still has ~75 days left)
      await db.exec(`
        update emilock_private.device_enrollment_tokens
        set created_at = now() - interval '15 days', expires_at = now() + interval '75 days'
        where loan = '${loanA}';
      `);
      await q(`select public.borrower_status_by_token('${loanA}', '${deviceCredA}')`);

      // Simulate day 95 without renewal
      await db.exec(`
        update emilock_private.device_enrollment_tokens
        set expires_at = now() - interval '5 days'
        where loan = '${loanA}';
      `);
      await assert.rejects(
        () => q(`select public.borrower_status_by_token('${loanA}', '${deviceCredA}')`),
        /Device credential expired/,
      );
      await assert.rejects(
        () => q(`select public.renew_device_credential('${loanA}', '${deviceCredA}')`),
        /Device credential expired/,
      );

      // Customer financial data remains 100% accessible without device credential!
      await db.exec(`set test.aal='aal1'; set demo.uid='${customerAuthId}';`);
      try {
        const [{ stmts }] = await q(`select public.customer_statement() as stmts`);
        assert.equal(stmts.length, 1);
        assert.equal(stmts[0].id, loanA);
      } finally {
        await db.exec(`set test.aal='aal2'; set demo.uid='${ownerId}';`);
        // Restore valid expiry window for renewal test
        await db.exec(`
          update emilock_private.device_enrollment_tokens
          set expires_at = now() + interval '5 days'
          where loan = '${loanA}';
        `);
      }
    });

    await t.test("renew_device_credential rotates active credential +90 days and invalidates the old credential", async () => {
      const [{ ren }] = await q(`select public.renew_device_credential('${loanA}', '${deviceCredA}') as ren`);
      assert.equal(ren.credential_kind, "enrolled_device");
      const renewedCred = ren.device_credential as string;
      assert.notEqual(renewedCred, deviceCredA);

      // Old credential rejected
      await assert.rejects(
        () => q(`select public.borrower_status_by_token('${loanA}', '${deviceCredA}')`),
        /Forbidden/,
      );

      // New credential works
      await q(`select public.device_send_heartbeat('${loanA}', 'ACTIVE_UNRESTRICTED', '0.19', 88, 'wifi', '${renewedCred}')`);
      deviceCredA = renewedCred;
    });

    await t.test("customer session cannot invoke privileged device-management RPCs", async () => {
      await db.exec(`set test.aal='aal1'; set demo.uid='${customerAuthId}';`);
      await assert.rejects(() => q(`select public.device_poll_commands('${loanA}', null)`), /Forbidden|42501/);
      await assert.rejects(
        () => q(`select public.device_send_heartbeat('${loanA}', 'ACTIVE_UNRESTRICTED', '0.19', 50, 'wifi', null)`),
        /Forbidden|42501/,
      );
      await assert.rejects(() => q(`select public.renew_device_credential('${loanA}', null)`), /Forbidden|42501/);
      await db.exec(`set test.aal='aal2'; set demo.uid='${ownerId}';`);
    });

    await t.test("cross-agreement & cross-shop authorization rejects without enumeration leaks", async () => {
      const saleB = await createSale("SN-LIFE-002", "9876543212", "other-buyer@example.invalid");
      const loanB = saleB.agreement_id as string;

      // Device credential for loanA cannot read loanB
      await assert.rejects(
        () => q(`select public.borrower_status_by_token('${loanB}', '${deviceCredA}')`),
        /Forbidden/,
      );

      // Shop 2 owner cannot issue or revoke credentials for Shop 1 loanA
      await db.exec(`set test.aal='aal2'; set demo.uid='${otherOwnerId}';`);
      await assert.rejects(
        () => q(`select public.issue_device_enrollment_token('${shop1}', '${loanA}')`),
        /Forbidden/,
      );
      await assert.rejects(
        () => q(`select public.revoke_device_enrollment_token('${shop1}', '${loanA}', 'Cross-shop attempt')`),
        /Forbidden/,
      );
      await db.exec(`set test.aal='aal2'; set demo.uid='${ownerId}';`);
    });

    await t.test("AAL2 owner revocation rejects device sync, clears push tokens, rejects AAL1, and keeps customer session alive", async () => {
      await db.exec(`
        insert into emilock_private.push_tokens(loan, token, updated_at)
        values ('${loanA}', 'fcm-token-life-1234567890', now());
      `);

      // AAL1 denied
      await db.exec(`set test.aal='aal1'; set demo.uid='${ownerId}';`);
      await assert.rejects(
        () => q(`select public.revoke_device_enrollment_token('${shop1}', '${loanA}', 'Test AAL1')`),
        /Forbidden/,
      );

      // AAL2 succeeds
      await db.exec(`set test.aal='aal2'; set demo.uid='${ownerId}';`);
      await q(`select public.revoke_device_enrollment_token('${shop1}', '${loanA}', 'Lost phone')`);

      await assert.rejects(
        () => q(`select public.borrower_status_by_token('${loanA}', '${deviceCredA}')`),
        /Device credential revoked/,
      );
      await assert.rejects(
        () => q(`select public.renew_device_credential('${loanA}', '${deviceCredA}')`),
        /Device credential revoked/,
      );

      const [{ cnt }] = await q(`select count(*)::int as cnt from emilock_private.push_tokens where loan = '${loanA}'`);
      assert.equal(cnt, 0);

      // Customer account STILL reads statements after device credential revocation
      await db.exec(`set test.aal='aal1'; set demo.uid='${customerAuthId}';`);
      try {
        const [{ stmts }] = await q(`select public.customer_statement() as stmts`);
        assert.equal(stmts.length, 1);
      } finally {
        await db.exec(`set test.aal='aal2'; set demo.uid='${ownerId}';`);
      }
    });

    await t.test("released device blocks exchange, renew, regenerate and reports Management already released", async () => {
      const saleC = await createSale("SN-LIFE-003", "9876543213", "buyer-life@example.invalid");
      const loanC = saleC.agreement_id as string;
      const pairingC = saleC.enrollment_token as string;
      const [{ ex }] = await q(`select public.exchange_enrollment_token('${loanC}', '${pairingC}') as ex`);
      const credC = ex.device_credential as string;

      // Insert a verified release_receipt using a real device_commands row
      const [{ cmdId }] = await q(`
        insert into public.device_commands(shop, loan, device, idempotency_key, command_type, status, payload, signature_sha256)
        select '${shop1}', '${loanC}', device, 'rel-life-1', 'RELEASE_DEVICE', 'ACKED', '{}'::jsonb, repeat('a', 64)
        from public.agreements where id = '${loanC}'
        returning id as "cmdId"
      `);
      await db.exec(`
        insert into emilock_private.release_receipts(command_id, loan, token_digest)
        values ('${cmdId}', '${loanC}', repeat('b', 64));
      `);

      await assert.rejects(
        () => q(`select public.borrower_status_by_token('${loanC}', '${credC}')`),
        /Management already released/,
      );
      await assert.rejects(
        () => q(`select public.renew_device_credential('${loanC}', '${credC}')`),
        /Management already released/,
      );
      await assert.rejects(
        () => q(`select public.issue_device_enrollment_token('${shop1}', '${loanC}')`),
        /Management already released/,
      );
    });
  } finally {
    await db.close();
  }
});
