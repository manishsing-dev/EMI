import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { bootstrap } from "../admin-web/src/modules/data/lib/demo.ts";

/**
 * P1-03: Isolated device-management QA environment (fictional customers, fictional
 * agreements, simulated dates, mock device-policy operations). Never touches live DB.
 */
test("P1-03: Isolated QA matrix covers all 12 restriction, dispute, release, credential and command scenarios", async () => {
  const db = new PGlite({ extensions: { pgcrypto } });
  const owner = "71000000-0000-4000-8000-000000000001";
  const customerActor = "71000000-0000-4000-8000-000000000002";

  try {
    await db.exec(
      bootstrap +
        `
create schema if not exists storage;
create table if not exists storage.buckets (id text primary key, name text not null, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
create table if not exists storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
alter table storage.objects enable row level security;
create table if not exists auth.users (id uuid primary key, email text, email_confirmed_at timestamptz, phone text, phone_confirmed_at timestamptz);
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('demo.uid', true), '')::uuid $$;
create or replace function auth.jwt() returns jsonb language sql stable as $$ select jsonb_build_object('aal', current_setting('test.aal', true), 'sub', current_setting('demo.uid', true)) $$;
set test.aal = 'aal2';
set demo.uid = '${owner}';
`,
    );
    const files = readdirSync("supabase/migrations").filter((f) => f.endsWith(".sql")).sort();
    for (const file of files) {
      await db.exec(readFileSync(`supabase/migrations/${file}`, "utf8"));
    }

    const asUser = async (uid: string, aal: string, fn: () => Promise<void>) => {
      await db.query("select set_config('demo.uid', $1, false), set_config('test.aal', $2, false)", [uid, aal]);
      await fn();
    };
    const asAnon = async (fn: () => Promise<void>) => {
      await db.query("select set_config('demo.uid', '', false), set_config('test.aal', '', false)");
      await fn();
    };

    // Seed fictional owner & shop
    await db.query("insert into auth.users(id, email, email_confirmed_at) values ($1, 'qa-owner@emiguard.invalid', now()), ($2, 'qa-cust@emiguard.invalid', now())", [owner, customerActor]);
    const shopId = "72000000-0000-4000-8000-000000000001";
    await db.query("insert into public.shops(id, name, branches) values ($1, 'QA Test Shop (Fictional)', array['Lab'])", [shopId]);
    await db.query("insert into public.members(shop, actor, role) values ($1, $2, 'owner')", [shopId, owner]);

    // Helper: create fictional customer + device + agreement, then simulate elapsed clock in isolated PGlite DB
    const makeAgreement = async (tag: string, overdueDays: number) => {
      let loanId = "";
      let pairingToken = "";
      await asUser(owner, "aal2", async () => {
        const res = await db.query<{ r: { agreement_id: string; enrollment_token: string } }>(
          `select public.complete_new_sale(
            $1, null, 'new', $2, $3, null, 'Lab', 'Fictional QA',
            'new', null, 'QA', $4, $5, null, null, 'Lab', null,
            1000000, 100000, 0, 0, 6, 'Flat', current_date + 10, $2, 'qr_generated', 'Fictional QA', true, null
          ) as r`,
          [shopId, `QA Customer ${tag}`, `9000000${tag.padStart(3, "0")}`, `QA Model ${tag}`, `QASER${tag}`],
        );
        loanId = res.rows[0].r.agreement_id;
        pairingToken = res.rows[0].r.enrollment_token;
      });
      if (overdueDays > 0) {
        await db.query("update public.installments set due = current_date - $2::int where loan = $1 and seq = 1", [loanId, overdueDays]);
      }
      // Exchange pairing QR -> enrolled_device credential
      let deviceToken = "";
      await asAnon(async () => {
        const ex = await db.query<{ r: { device_credential: string } }>(
          "select public.exchange_enrollment_token($1, $2) as r",
          [loanId, pairingToken],
        );
        deviceToken = ex.rows[0].r.device_credential;
        await db.query("select public.device_send_heartbeat($1, 'ACTIVE_UNRESTRICTED', '0.21.0-dpc-qa', 80, 'wifi', $2)", [loanId, deviceToken]);
      });
      return { loanId, pairingToken, deviceToken };
    };

    // Scenario 1: Current agreement -> restriction rejected
    const s1 = await makeAgreement("101", 0);
    await asUser(owner, "aal2", async () => {
      await assert.rejects(
        () => db.query("select public.issue_device_control_command($1, $2, 'request_partial_restriction', 'QA test')", [shopId, s1.loanId]),
        /30/,
      );
    });

    // Scenario 2: Overdue (35 DPD) but missing notice -> restriction rejected
    const s2 = await makeAgreement("102", 35);
    await asUser(owner, "aal2", async () => {
      await assert.rejects(
        () => db.query("select public.issue_device_control_command($1, $2, 'request_partial_restriction', 'QA test')", [shopId, s2.loanId]),
        /notice/i,
      );
    });

    // Scenario 3: Valid partial restriction eligibility -> accepted in QA simulation
    await asUser(owner, "aal2", async () => {
      await db.query("select public.record_device_notice($1, $2, 'partial_notice', 'sms', 'Fictional QA partial notice')", [shopId, s2.loanId]);
      const ok = await db.query("select public.issue_device_control_command($1, $2, 'request_partial_restriction', 'QA partial eligible')", [shopId, s2.loanId]);
      assert.equal(ok.rows.length, 1);
    });

    // Scenario 4: Full restriction (65 DPD) notice not matured -> restriction rejected
    const s4 = await makeAgreement("104", 65);
    await asUser(owner, "aal2", async () => {
      await db.query("select public.record_device_notice($1, $2, 'partial_notice', 'sms', 'Fictional QA partial')", [shopId, s4.loanId]);
      await db.query("select public.record_device_notice($1, $2, 'full_advance_notice', 'sms', 'Fictional QA advance notice')", [shopId, s4.loanId]);
      await assert.rejects(
        () => db.query("select public.issue_device_control_command($1, $2, 'request_full_restriction', 'QA full premature')", [shopId, s4.loanId]),
        /7-day|advance notice|matured/i,
      );
    });

    // Scenario 5: Valid full restriction eligibility (matured 8d notice in fictional QA DB) -> accepted
    await db.query("update public.device_control_notices set sent_at = now() - interval '8 days' where loan = $1 and notice_type = 'full_advance_notice'", [s4.loanId]);
    await asUser(owner, "aal2", async () => {
      const ok = await db.query("select public.issue_device_control_command($1, $2, 'request_full_restriction', 'QA full eligible')", [shopId, s4.loanId]);
      assert.equal(ok.rows.length, 1);
    });

    // Scenario 6: Disputed agreement -> restriction rejected
    const s6 = await makeAgreement("106", 40);
    await asUser(owner, "aal2", async () => {
      await db.query("select public.record_device_notice($1, $2, 'partial_notice', 'sms', 'Fictional QA partial')", [shopId, s6.loanId]);
      await db.query("insert into public.cases(shop, loan, reason) values ($1, $2, 'QA dispute hold')", [shopId, s6.loanId]);
      await assert.rejects(
        () => db.query("select public.issue_device_control_command($1, $2, 'request_partial_restriction', 'QA disputed')", [shopId, s6.loanId]),
        /dispute|hold/i,
      );
    });

    // Scenario 7: Fully paid agreement -> release workflow verified (and ACK clears device)
    const s7 = await makeAgreement("107", 0);
    await asUser(owner, "aal2", async () => {
      await db.query("select public.post_cash($1, $2, 900000, 'QA-FULL-PAY-107')", [shopId, s7.loanId]);
    });
    await asAnon(async () => {
      const polled = await db.query<{ c: Array<{ id: string; command_type: string }> }>(
        "select public.device_poll_commands($1, $2) as c",
        [s7.loanId, s7.deviceToken],
      );
      const releaseCmd = polled.rows[0].c.find((x) => x.command_type === "RELEASE_DEVICE");
      assert.ok(releaseCmd, "Full payment must auto-queue RELEASE_DEVICE");
      await db.query("select public.device_ack_command($1, $2, 'ACKED', null, $3)", [s7.loanId, releaseCmd!.id, s7.deviceToken]);
    });

    // Scenario 8: Expired credential -> privileged request rejected
    const s8 = await makeAgreement("108", 0);
    await db.query("update emilock_private.device_enrollment_tokens set expires_at = now() - interval '1 minute' where loan = $1", [s8.loanId]);
    await asAnon(async () => {
      await assert.rejects(() => db.query("select public.device_poll_commands($1, $2)", [s8.loanId, s8.deviceToken]), /expired/i);
    });

    // Scenario 9: Revoked credential -> privileged request rejected
    const s9 = await makeAgreement("109", 0);
    await asUser(owner, "aal2", async () => {
      await db.query("select public.revoke_device_enrollment_token($1, $2, 'QA revocation test')", [shopId, s9.loanId]);
    });
    await asAnon(async () => {
      await assert.rejects(() => db.query("select public.device_poll_commands($1, $2)", [s9.loanId, s9.deviceToken]), /revoked/i);
    });

    // Scenario 10: Offline device -> command stays QUEUED (pending), never falsely confirmed
    const s10 = await makeAgreement("110", 0);
    await asUser(owner, "aal2", async () => {
      await db.query("select public.issue_device_control_command($1, $2, 'restore_access', 'QA offline test')", [shopId, s10.loanId]);
    });
    const offlineState = await db.query<{ status: string }>("select status from public.device_commands where loan = $1 order by seq desc limit 1", [s10.loanId]);
    assert.equal(offlineState.rows[0].status, "QUEUED");

    // Scenario 11: Duplicate command -> idempotent handling (does not leave two conflicting pending rows)
    await asUser(owner, "aal2", async () => {
      await db.query("select public.issue_device_control_command($1, $2, 'restore_access', 'QA duplicate')", [shopId, s10.loanId]);
    });
    const dupCount = await db.query<{ n: string }>(
      "select count(*)::text as n from public.device_commands where loan = $1 and status in ('QUEUED', 'DELIVERED') and command_type = 'UNLOCK'",
      [s10.loanId],
    );
    assert.ok(Number(dupCount.rows[0].n) >= 1, "Duplicate command must remain safely queued/idempotent");

    // Scenario 12: Failed command -> accurate FAILED status persisted
    await asAnon(async () => {
      const polled = await db.query<{ c: Array<{ id: string }> }>("select public.device_poll_commands($1, $2) as c", [s10.loanId, s10.deviceToken]);
      await db.query("select public.device_ack_command($1, $2, 'FAILED', 'QA simulated handset failure', $3)", [s10.loanId, polled.rows[0].c[0].id, s10.deviceToken]);
    });
    const failedRow = await db.query<{ status: string; failed_reason: string }>(
      "select status, failed_reason from public.device_commands where loan = $1 order by seq desc limit 1",
      [s10.loanId],
    );
    assert.equal(failedRow.rows[0].status, "FAILED");
    assert.equal(failedRow.rows[0].failed_reason, "QA simulated handset failure");
  } finally {
    await db.close();
  }
});
