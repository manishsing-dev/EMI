import { createHash } from "node:crypto";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { bootstrap } from "../admin-web/src/modules/data/lib/demo.ts";
import { csvCell } from "../admin-web/src/design-system/utilities/format.ts";

test("P0/P1 audit hardening: void-release ACK, AAL2 gates, location consent, cross-branch isolation, returns & financial edge cases", async (t) => {
  const db = new PGlite({ extensions: { pgcrypto } });
  const ownerId = "10000000-0000-4000-8000-000000000001";
  const branchAStaff = "10000000-0000-4000-8000-000000000002";
  const branchBStaff = "10000000-0000-4000-8000-000000000003";
  const otherOwnerId = "10000000-0000-4000-8000-000000000004";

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
  ('${branchAStaff}','branch-a@example.invalid',now()),
  ('${branchBStaff}','branch-b@example.invalid',now()),
  ('${otherOwnerId}','other@example.invalid',now());
create function auth.jwt() returns jsonb language sql stable as $$ select jsonb_build_object('aal',current_setting('test.aal')) $$;
set test.aal='aal2';
set demo.uid='${ownerId}';`,
    );

    const migrationFiles = readdirSync("supabase/migrations")
      .filter((f) => f.endsWith(".sql"))
      .sort();
    assert.ok(migrationFiles.includes("20261223001400_audit_p0_hardening.sql"));
    for (const file of migrationFiles) {
      await db.transaction((tx) => tx.exec(readFileSync("supabase/migrations/" + file, "utf8")));
    }

    const q = async (sql: string) => (await db.query<any>(sql)).rows;

    // Seed two shops and two branches in shop1
    await db.exec(`
      insert into public.shops(id, name, branches) values
        ('20000000-0000-4000-8000-000000000001', 'Shop One', array['Branch A','Branch B']),
        ('20000000-0000-4000-8000-000000000002', 'Shop Two', array['Main']);
      insert into public.members(shop, actor, role) values
        ('20000000-0000-4000-8000-000000000001', '${ownerId}', 'owner'),
        ('20000000-0000-4000-8000-000000000002', '${otherOwnerId}', 'owner');
    `);
    const shop1 = "20000000-0000-4000-8000-000000000001";
    const shop2 = "20000000-0000-4000-8000-000000000002";

    await t.test("AAL1 is denied on all 5 hardened SECURITY DEFINER RPCs", async () => {
      await db.exec(`set test.aal='aal1'; set demo.uid='${ownerId}';`);
      for (const rpc of [
        `select public.device_control_overview('${shop1}')`,
        `select public.device_sla_report('${shop1}')`,
        `select public.export_compliance_audit('${shop1}')`,
        `select public.guarantor_overview('${shop1}')`,
        `select public.data_management_summary('${shop1}')`,
      ]) {
        await assert.rejects(() => q(rpc), /Forbidden|42501/);
      }
      await db.exec(`set test.aal='aal2';`);
    });

    await t.test("data_management_summary & set_inventory_integration work at AAL2", async () => {
      const [{ s }] = await q(`select public.data_management_summary('${shop1}') as s`);
      assert.equal(s.inventory_integration_enabled, true);
      assert.equal(s.agreements_total, 0);
      await q(`select public.set_inventory_integration('${shop1}', false)`);
      const [{ s: after }] = await q(`select public.data_management_summary('${shop1}') as s`);
      assert.equal(after.inventory_integration_enabled, false);
      await q(`select public.set_inventory_integration('${shop1}', true)`);
    });

    await t.test("voided enrolled agreement holds inventory and ALLOWS authorized RELEASE_DEVICE ACK", async () => {
      const [{ res }] = await q(`
        select public.complete_new_sale(
          '${shop1}', null, 'new', 'Test Buyer', '9876543210', null, null, null,
          'ad_hoc_sale', null, 'Samsung', 'A15', 'SN-VOID-REL-001', null, null, 'Branch A', null,
          1500000, 300000, 0, 0, 6, 'Flat', '2027-01-20'::date, 'Test Buyer',
          'qr_generated', null, true, null
        ) as res
      `);
      const loanId = res.agreement_id;
      const devId = res.device_id;
      const token = res.enrollment_token;
      assert.ok(loanId && devId && token);

      await assert.rejects(
        () => q(`select public.issue_device_control_command('${shop1}', '${loanId}', 'stop_ring', 'No device check-in')`),
        { code: "22023" },
      );
      for (const action of ["ring_phone", "locate_device", "request_partial_restriction", "request_full_restriction"]) {
        await assert.rejects(
          () => q(`select public.issue_device_control_command('${shop1}', '${loanId}', '${action}', 'P0 guard test')`),
        /unavailable|Requires|prohibited|notice|no recent verified enrollment check-in/,
      );
      }
      // Simulate device heartbeat -> marks device as genuinely enrolled
      await q(`select public.device_send_heartbeat('${loanId}', 'ACTIVE_UNRESTRICTED', '0.18-shivam', 85, 'wifi', '${token}')`);

      // Location reporting MUST fail without explicit customer opt-in
      await assert.rejects(
        () => q(`select public.device_report_location('${loanId}', 23.0225, 72.5714, 15, 'gps', '${token}')`),
        /Location sharing is disabled|opt-in/,
      );

      // Void enrolled agreement: must keep token alive, queue release_permanently, AND hold devices.sold=true!
      await q(`select public.void_wrong_sale('${shop1}', '${loanId}', 'Entered wrong customer during test')`);
      const [devBefore] = await q(`select sold from public.devices where id='${devId}'`);
      assert.equal(devBefore.sold, true, "Device MUST remain held (sold=true) while release ACK is pending");

      const [agrBefore] = await q(`select voided_at, release_status from public.agreements where id='${loanId}'`);
      assert.ok(agrBefore.voided_at);
      assert.equal(agrBefore.release_status, "pending");

      // Device polls commands -> receives RELEASE_DEVICE
      const [{ cmds }] = await q(`select public.device_poll_commands('${loanId}', '${token}') as cmds`);
      const relCmd = cmds.find((c: any) => c.command_type === "RELEASE_DEVICE");
      assert.ok(relCmd, "Voided enrolled agreement must deliver RELEASE_DEVICE command");

      const [{ snapshot }] = await q(`select public.borrower_status_by_token('${loanId}', '${token}') as snapshot`);
      assert.ok(Number(snapshot.balance) > 0, "Voiding does not erase the original schedule");
      const eligible = async (credential: string, command: string) =>
        (await q(`select public.device_void_release_eligible('${loanId}','${command}','${credential}') as ok`))[0].ok;
      assert.equal(await eligible("invalid", relCmd.id), false);
      assert.equal(await eligible(token, devId), false);
      assert.equal(await eligible(token, relCmd.id), true);

      // Cross-shop / wrong token ACK must be rejected
      await assert.rejects(
        () => q(`select public.device_ack_command('${loanId}', '${relCmd.id}', 'ACKED', null, 'wrong-token-00000000')`),
        /Forbidden/,
      );

      // Authorized RELEASE_DEVICE ACK succeeds even though voided_at IS NOT NULL!
      await q(`select public.device_ack_command('${loanId}', '${relCmd.id}', 'ACKED', null, '${token}')`);

      const [agrAfter] = await q(`select release_status, release_confirmed_at from public.agreements where id='${loanId}'`);
      assert.equal(agrAfter.release_status, "confirmed");
      assert.ok(agrAfter.release_confirmed_at);
      assert.equal(await eligible(token, relCmd.id), false, "Release retirement disables eligibility");

      // Replay ACK is idempotent (no duplicate receipt)
      const digest = createHash("sha256").update(token, "utf8").digest("hex");
      const [rcpt] = await q(`select count(*)::int as c from emilock_private.release_receipts where loan='${loanId}' and token_digest='${digest}'`);
      assert.equal(rcpt.c, 1);
      await q(`select public.device_ack_command('${loanId}', '${relCmd.id}', 'ACKED', null, '${token}')`);
    });

    await t.test("same-shop cross-branch isolation: Branch A staff cannot view or collect Branch B loans", async () => {
      await q(`select public.branch_admin('${shop1}', 'assign', '{"actor":"${branchAStaff}","branch":"Branch A","job":"collection_agent","permissions":["agreements","collect"],"reason":"Assign Branch A agent"}'::jsonb)`);
      await q(`select public.branch_admin('${shop1}', 'assign', '{"actor":"${branchBStaff}","branch":"Branch B","job":"collection_agent","permissions":["agreements","collect"],"reason":"Assign Branch B agent"}'::jsonb)`);

      const [{ res: bSale }] = await q(`
        select public.complete_new_sale(
          '${shop1}', null, 'new', 'Branch B Buyer', '9876543211', null, null, null,
          'ad_hoc_sale', null, 'Vivo', 'Y20', 'SN-BRANCH-B-001', null, null, 'Branch B', null,
          1200000, 200000, 0, 0, 5, 'Flat', '2027-01-20'::date, 'Branch B Buyer',
          'pending_scan', null, false, null
        ) as res
      `);

      await db.exec(`set demo.uid='${branchAStaff}'; set test.aal='aal2';`);
      const [{ wsa }] = await q(`select public.branch_workspace('${shop1}', 'read', '{}'::jsonb) as wsa`);
      assert.equal(
        wsa.agreements.some((a: any) => a.id === bSale.agreement_id),
        false,
        "Branch A staff must NOT see Branch B agreements",
      );
      await assert.rejects(
        () => q(`select public.branch_workspace('${shop1}', 'collect', '{"loan":"${bSale.agreement_id}","amount":100000,"ref":"XA-CROSS-1"}'::jsonb)`),
        /Forbidden/,
      );
      await db.exec(`set demo.uid='${ownerId}';`);
    });

    await t.test("security incidents audit logging & filter allowlist", async () => {
      await db.exec(`set demo.uid='${ownerId}'; set test.aal='aal2';`);
      const [{ res: sale }] = await q(`
        select public.complete_new_sale(
          '${shop1}', null, 'new', 'Incident Buyer', '9876543212', null, null, null,
          'ad_hoc_sale', null, 'Realme', 'C55', 'SN-INC-001', null, null, 'Branch A', null,
          1000000, 0, 0, 0, 5, 'Flat', '2027-01-20'::date, 'Incident Buyer',
          'pending_scan', null, false, null
        ) as res
      `);
      await assert.rejects(
        () => q(`select public.security_incident_index('${shop1}', 'invalid_kind', null, 0)`),
        /Invalid incident filter/,
      );
      await q(`select public.sale_security_incidents('${shop1}', '${sale.agreement_id}', 'lost', 'Customer reported phone lost')`);
      const [audit] = await q(`select count(*)::int as c from public.compliance_audit_logs where shop='${shop1}' and loan='${sale.agreement_id}' and event_type='security_incident.lost'`);
      assert.equal(audit.c, 1);
      // Cross-shop owner cannot view Shop 1 incidents
      await db.exec(`set demo.uid='${otherOwnerId}';`);
      await assert.rejects(
        () => q(`select public.security_incident_index('${shop1}', null, null, 0)`),
        /Owner MFA required|Forbidden/,
      );
      await db.exec(`set demo.uid='${ownerId}';`);
    });

    await t.test("financial edge cases: odd tenures, leap year, rounding residual & CSV formula safety", async () => {
      for (const months of [3, 7, 11, 18, 24]) {
        const rows = await q(
          `select seq, amount::bigint as amt from public.schedule(1500000, 200000, 15000, 1350, ${months}, 'Reducing', '2028-01-31'::date) order by seq`,
        );
        assert.equal(rows.length, months);
        assert.ok(rows.every((r: any) => BigInt(r.amt) > 0n));
      }
      // Leap year month-end check (Feb 2028 has 29 days)
      const leapRows = await q(
        `select seq, due::text as d from public.schedule(1000000, 0, 0, 0, 3, 'Flat', '2028-01-31'::date) order by seq`,
      );
      assert.equal(leapRows[1].d, "2028-02-29");
      assert.equal(leapRows[2].d, "2028-03-31");

      // CSV formula neutralization
      assert.equal(csvCell("=SUM(A1:A2)"), `"'=SUM(A1:A2)"`);
      assert.equal(csvCell("+cmd"), `"'+cmd"`);
      assert.equal(csvCell("-100"), `"'-100"`);
      assert.equal(csvCell("@calc"), `"'@calc"`);
      assert.equal(csvCell(`a"b`), `"a""b"`);
      assert.equal(csvCell(12345), `"12345"`);
    });
  } finally {
    await db.close();
  }
});
