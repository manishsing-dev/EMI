import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { PGlite } from "@electric-sql/pglite";
import { bootstrap } from "../admin-web/src/modules/data/lib/demo.ts";

test("EMIGuard Ecosystem P0 Command Lifecycle, Capabilities & Recovery E2E (PGlite)", async (t) => {
  const db = new PGlite({ extensions: { pgcrypto } });
  const platformAdmin = "30000000-0000-4000-8000-000000000001";
  const corpOwnerA = "30000000-0000-4000-8000-000000000002";
  const corpOwnerB = "30000000-0000-4000-8000-000000000003";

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
  ('${platformAdmin}','super@emiguard.invalid',now()),
  ('${corpOwnerA}','corp-a@example.invalid',now()),
  ('${corpOwnerB}','corp-b@example.invalid',now());
create function auth.jwt() returns jsonb language sql stable as $$ select jsonb_build_object('aal',current_setting('test.aal')) $$;
set test.aal='aal2';
set demo.uid='${platformAdmin}';`,
    );

    const migrationFiles = readdirSync("supabase/migrations")
      .filter((f) => f.endsWith(".sql"))
      .sort();
    assert.ok(
      migrationFiles.includes("20261224010600_ecosystem_simplification_and_reliability.sql"),
    );

    for (const file of migrationFiles) {
      await db.transaction((tx) =>
        tx.exec(readFileSync("supabase/migrations/" + file, "utf8")),
      );
    }

    const q = async (sql: string, params: unknown[] = []) =>
      (await db.query<any>(sql, params)).rows;

    // Seed platform admin + two isolated companies (Corporate A & Corporate B)
    await q(
      `insert into emilock_private.platform_admins(actor, note) values ($1, 'super@emiguard.invalid')`,
      [platformAdmin],
    );

    const [{ id: shopA }] = await q(
      `insert into public.shops(name, branches, management_mode) values ('Corp Alpha', array['HQ'], 'corporate_mdm') returning id`,
    );
    const [{ id: shopB }] = await q(
      `insert into public.shops(name, branches, management_mode) values ('Corp Beta', array['HQ'], 'corporate_mdm') returning id`,
    );
    await q(
      `insert into corporate_private.companies(company_id, state) values ($1, 'active'), ($2, 'active')`,
      [shopA, shopB],
    );
    await q(
      `insert into public.members(shop, actor, role) values ($1, $2, 'owner'), ($3, $4, 'owner')`,
      [shopA, corpOwnerA, shopB, corpOwnerB],
    );

    await t.test("Corporate aggregate summary enforces enterprise membership, role, tenant and AAL", async () => {
      await q(`insert into corporate_private.memberships(company_id,actor_id,role)
        values ($1,$2,'company_owner'),($3,$4,'company_owner')`, [shopA, corpOwnerA, shopB, corpOwnerB]);
      await q(`insert into public.corporate_assets(company_id,asset_tag,display_name)
        values ($1,'TEST-A1','Synthetic A1'),($1,'TEST-A2','Synthetic A2'),($2,'TEST-B1','Synthetic B1')`, [shopA,shopB]);
      const overview = async (id: string) => (await q("select public.corporate_workspace_summary($1) as result",[id]))[0].result;
      try {
        await db.exec(`set demo.uid='${corpOwnerA}'; set role authenticated;`);
        const result = await overview(shopA);
        assert.equal(result.asset_read,true);
        assert.equal(result.assets,2);
        assert.equal(result.employees,0);
        await assert.rejects(overview(shopB), {code:"42501"});
        await db.exec("set test.aal='aal1'");
        await assert.rejects(overview(shopA), {code:"42501"});
        await db.exec("reset role; set test.aal='aal2'");
        await q("update corporate_private.memberships set role='viewer' where company_id=$1 and actor_id=$2",[shopA,corpOwnerA]);
        await db.exec("set role authenticated");
        const limited = await overview(shopA);
        assert.equal(limited.asset_read,false);
        assert.equal(limited.employee_read,false);
        assert.equal(Object.hasOwn(limited,"assets"),false);
        assert.equal(Object.hasOwn(limited,"employees"),false);
        await db.exec("reset role; set role anon");
        await assert.rejects(overview(shopA),{code:"42501"});
      } finally {
        await db.exec("reset role; set test.aal='aal2'");
        await q("update corporate_private.memberships set role='company_owner' where company_id=$1 and actor_id=$2",[shopA,corpOwnerA]);
      }
    });

    await t.test("1. Super Admin product entitlements keep Family Guard deferred and block non-admins", async () => {
      await db.exec(`set demo.uid='${corpOwnerA}'`);
      await assert.rejects(
        q(`select public.corporate_set_product_access($1, true, true, 'Unauthorized attempt')`, [shopA]),
        { code: "42501" },
      );

      await db.exec(`set demo.uid='${platformAdmin}'`);
      const [{ res }] = await q(
        `select public.corporate_set_product_access($1, true, true, 'Enable SalesTeam and Safety Guard') as res`,
        [shopA],
      );
      assert.equal(res.salesteam_enabled, true);
      assert.equal(res.safety_guard_enabled, true);
      assert.equal(res.family_guard_deferred, true);
      // Confirm legacy fg_* tables remain untouched
      const [{ count }] = await q(
        `select count(*)::int as count from information_schema.tables where table_schema='fg_private' or table_name like 'fg_%'`,
      );
      assert.ok(count >= 4);
    });

    await db.exec(`set demo.uid='${corpOwnerA}'`);
    const [{ sale }] = await q(
      `select public.complete_new_sale(
        $1, null, 'new', 'Rohan FieldRep', '9811122233', null, null, null,
        'ad_hoc_sale', null, 'Samsung', 'Galaxy A55', 'CORP-A55-01', null, null, 'HQ',
        null, 3000000, 0, 0, 0, 12, 'Flat', (current_date + 30), 'Rohan FieldRep',
        'qr_generated', 'Issued corporate enrollment QR', true, 'CORP-REF-01'
      ) as sale`,
      [shopA],
    );

    const loanId = sale.agreement_id;
    const rawToken = sale.enrollment_token;
    assert.ok(rawToken && rawToken.length >= 20);

    await t.test("2. Authoritative command lifecycle distinguishes DELIVERED -> EXECUTING -> VERIFIED and UNSUPPORTED", async (phase) => {
      // Exchange token + report capabilities + heartbeat
      const [{ ex }] = await q(
        `select public.exchange_enrollment_token($1, $2) as ex`,
        [loanId, rawToken],
      );
      const deviceToken = ex.device_credential;

      await q(
        `select public.device_send_heartbeat($1, 'ACTIVE_UNRESTRICTED', '0.25.0-corp', 84, 'wifi', $2)`,
        [loanId, deviceToken],
      );

      await q(
        `select public.device_report_capabilities_by_token($1, $2, $3::jsonb)`,
        [
          loanId,
          deviceToken,
          JSON.stringify({
            device_owner_active: true,
            lock_task_permitted: true,
            wipe_supported: true,
            ring_notifications_enabled: false,
            ring_alarm_channel_ready: false,
            location_permission_granted: true,
            location_gps_enabled: true,
            location_network_enabled: true,
            background_sync_ready: true,
            adb_blocked: false,
            safe_boot_blocked: false,
            factory_reset_blocked: false,
            frp_policy_active: false,
            corporate_recovery_readiness: "API_UNAVAILABLE",
            protection_probe_status: { adb_blocked: "INACTIVE", safe_boot_blocked: "INACTIVE", factory_reset_blocked: "INACTIVE", frp_policy_active: "UNAVAILABLE" },
          }),
        ],
      );

      // Read-only OS evidence uses the existing JSON matrix, without new actor privileges.
      const [{ capability_matrix: evidence }] = await q(
        `select capability_matrix from public.device_capabilities where loan = $1`, [loanId],
      );
      assert.equal(evidence.adb_blocked, false);
      assert.equal(evidence.safe_boot_blocked, false);
      assert.equal(evidence.factory_reset_blocked, false);
      assert.equal(evidence.frp_policy_active, false);
      assert.equal(evidence.corporate_recovery_readiness, "API_UNAVAILABLE");
      assert.equal(evidence.protection_probe_status.frp_policy_active, "UNAVAILABLE");

      await phase.test("Read-only permission review uses scoped authenticated capability and recovery evidence", async () => {
        const read = (shop: string) => q(
          "select shop,loan,verified_at,device_owner_active,ring_notifications_enabled,background_sync_ready from public.device_capabilities where shop=$1 and loan=$2",
          [shop, loanId],
        );
        const recoveryStatus = () => q(
          "select public.corporate_enterprise_recovery_status($1,$2) as result",
          [shopA, loanId],
        );
        try {
          await db.exec(`set demo.uid='${corpOwnerA}'; set test.aal='aal2'; set role authenticated`);
          const rows = await read(shopA);
          assert.equal(rows.length, 1);
          assert.equal(rows[0].device_owner_active, true);
          assert.equal(rows[0].ring_notifications_enabled, false);
          assert.ok(rows[0].verified_at);
          assert.deepEqual(await read(shopB), []);
          const [{result}] = await recoveryStatus();
          assert.equal(result.state, "not_configured");
          assert.equal("account_ids" in result, false);
          await db.exec("set test.aal='aal1'");
          await assert.rejects(recoveryStatus(), {code:"42501"});
          await db.exec(`set demo.uid='${corpOwnerB}'; set test.aal='aal2'`);
          assert.deepEqual(await read(shopA), []);
          await assert.rejects(recoveryStatus(), {code:"42501"});
          await db.exec("reset role; set role anon");
          await assert.rejects(read(shopA), {code:"42501"});
          await assert.rejects(recoveryStatus(), {code:"42501"});
        } finally {
          await db.exec(`reset role; set demo.uid='${corpOwnerA}'; set test.aal='aal2'`);
        }
      });

      await phase.test("Corporate enterprise recovery requires assignment, notice, separate owner approval and device credential", async () => {
        const recoveryIds = ["100000000000000000001", "200000000000000000002"];
        const secondOwner = "30000000-0000-4000-8000-000000000010";
        await q(`insert into auth.users(id,email,email_confirmed_at) values ($1,'reviewer@example.invalid',now())`, [secondOwner]);
        await q(`insert into public.members(shop,actor,role) values ($1,$2,'owner')`, [shopA,secondOwner]);
        const prepare = () => q(`select public.corporate_prepare_enterprise_recovery($1,$2,$3,true) as result`, [shopA,loanId,recoveryIds]);
        const devicePolicy = async (token=deviceToken) => (await q(`select public.corporate_enterprise_recovery_by_token($1,$2) as result`, [loanId,token]))[0].result;
        await assert.rejects(prepare(), {code: "42501"});
        await assert.rejects(devicePolicy(rawToken), {code: "42501"});
        const [{id: emp}] = await q(`insert into public.corporate_employees(shop,name,employee_code,department,phone) values($1,'Test Employee','TEST-RECOVERY','IT','') returning id`, [shopA]);
        await q(`select public.corporate_assign_device($1,$2,$3,'Corporate test assignment')`, [shopA,loanId,emp]);
        const [{notice}] = await q(`select public.corporate_publish_consent_version($1,'Recovery notice','Company-owned spare device recovery policy') as notice`, [shopA]);
        await q(`select public.corporate_accept_consent_by_token($1,$2,$3)`, [loanId,notice.version,deviceToken]);
        // Dynamic policy stays off until company owner explicitly opts in.
        const effective = async () => (await q(`select public.corporate_effective_policy_by_token($1,$2) as result`,[loanId,deviceToken]))[0].result;
        assert.equal((await effective()).enforce,false);
        await assert.rejects(q(`select public.corporate_set_offline_review_hours($1,1)`, [shopA]), {code:"22023"});
        const [{hours}] = await q(`select public.corporate_set_offline_review_hours($1,72) as hours`, [shopA]);
        assert.equal(hours,72);
        const saveManaged = (scope: string|null, policy: object, enabled: boolean, confirm: boolean) =>
          q(`select public.corporate_save_managed_policy($1,$2,$3::jsonb,$4,$5) as result`,[shopA,scope,JSON.stringify(policy),enabled,confirm]);
        await assert.rejects(saveManaged(null,{camera_disabled:true},true,false),{code:"22023"});
        await saveManaged(null,{camera_disabled:true},true,true);
        const companyPolicy=await effective();
        assert.equal(companyPolicy.enforce,true);
        assert.equal(companyPolicy.policies.camera_disabled,true);
        assert.equal(companyPolicy.policies.factory_reset_disabled,false);
        assert.equal("wifi_config_disabled" in companyPolicy.policies,false);
        await saveManaged(loanId,{camera_disabled:false,screenshots_disabled:true},true,true);
        const devicePolicyOverride=await effective();
        assert.equal(devicePolicyOverride.policies.camera_disabled,false);
        assert.equal(devicePolicyOverride.policies.screenshots_disabled,true);
        assert.notEqual(devicePolicyOverride.revision,companyPolicy.revision);
        await saveManaged(loanId,{},false,false);
        assert.equal((await effective()).enforce,false);
        assert.deepEqual((await effective()).policies,{});

        await assert.rejects(q(`select public.corporate_prepare_enterprise_recovery($1,$2,$3,false)`, [shopA,loanId,recoveryIds]), {code:"22023"});
        const [{result: prepared}] = await prepare();
        assert.equal(prepared.state,"pending");
        assert.deepEqual(await devicePolicy(), {action:"none"});
        const decide = (approve:boolean) => q(`select public.corporate_decide_enterprise_recovery($1,$2,$3,$4) as result`, [shopA,loanId,prepared.revision,approve]);
        await assert.rejects(decide(true), {code:"42501"});
        await db.exec(`set demo.uid='${corpOwnerB}'`);
        await assert.rejects(decide(true), {code:"42501"});
        await db.exec(`set demo.uid='${secondOwner}'; set test.aal='aal1'`);
        await assert.rejects(decide(true), {code:"42501"});
        await db.exec("set test.aal='aal2'");
        const [{result: approved}] = await decide(true);
        assert.equal(approved.state,"approved");
        const policy = await devicePolicy();
        assert.deepEqual(policy.account_ids,recoveryIds);
        const [{result: status}] = await q(`select public.corporate_enterprise_recovery_status($1,$2) as result`,[shopA,loanId]);
        assert.equal(status.state,"approved");
        assert.equal("account_ids" in status,false);
        assert.deepEqual(status.account_id_tails, ["0001","0002"]);
        await db.exec("set role authenticated");
        await assert.rejects(q(`select account_ids from corporate_private.enterprise_recovery_policies`), {code:"42501"});
        await db.exec("reset role");
        // A new notice invalidates previously approved assignment-policy authorization.
        await q(`select public.corporate_publish_consent_version($1,'New recovery notice','Review updated enterprise recovery policy')`,[shopA]);
        assert.equal((await devicePolicy()).action,"clear");
        const [{result: disabled}] = await decide(false);
        assert.equal(disabled.state,"disabled");
        assert.equal((await devicePolicy()).action,"clear");
        await db.exec(`set demo.uid='${corpOwnerA}'`);
      });

      await phase.test("Company recovery defaults mask IDs, prepare with email labels, and log reset tests", async () => {
        const secondOwner = "30000000-0000-4000-8000-000000000010";
        const pId = "300000000000000000111";
        const bId = "400000000000000000222";
        const saveDefaults = (pe = "frp-primary@example.invalid", pid = pId, be = "frp-backup@example.invalid", bid = bId, over72 = false, confirm = true) =>
          q(`select public.corporate_save_company_recovery_accounts($1,$2,$3,$4,$5,$6,$7) as result`, [shopA, pe, pid, be, bid, over72, confirm]);
        const getDefaults = () => q(`select public.corporate_get_company_recovery_accounts($1) as result`, [shopA]);
        await assert.rejects(saveDefaults("not-an-email"), { code: "22023" });
        await assert.rejects(saveDefaults("a@example.invalid", "abc"), { code: "22023" });
        await assert.rejects(saveDefaults("same@example.invalid", pId, "same@example.invalid", bId), { code: "22023" });
        await assert.rejects(saveDefaults("p@example.invalid", pId, "b@example.invalid", pId), { code: "22023" });
        await assert.rejects(saveDefaults("p@example.invalid", pId, "b@example.invalid", bId, true, false), { code: "22023" });
        const [{ result: saved72Pending }] = await saveDefaults();
        assert.equal(saved72Pending.configured, true);
        assert.equal(saved72Pending.primary_label, "frp-primary@example.invalid");
        assert.equal(saved72Pending.primary_id_tail, "0111");
        assert.equal(saved72Pending.backup_id_tail, "0222");
        assert.equal(saved72Pending.eligible_72h, false);
        assert.equal("primary_account_id" in saved72Pending, false);
        assert.equal("backup_account_id" in saved72Pending, false);
        const [{ result: savedReady }] = await saveDefaults("frp-primary@example.invalid", pId, "frp-backup@example.invalid", bId, true, true);
        assert.equal(savedReady.eligible_72h, true);
        await db.exec("set test.aal='aal1'");
        await assert.rejects(getDefaults(), { code: "42501" });
        await db.exec(`set demo.uid='${corpOwnerB}'; set test.aal='aal2'`);
        await assert.rejects(getDefaults(), { code: "42501" });
        await db.exec("set role authenticated");
        await assert.rejects(q(`select primary_account_id from corporate_private.company_recovery_accounts`), { code: "42501" });
        await assert.rejects(q(`select id from corporate_private.enterprise_recovery_reset_tests`), { code: "42501" });
        await db.exec("reset role; set role anon");
        await assert.rejects(getDefaults(), { code: "42501" });
        await db.exec(`reset role; set demo.uid='${corpOwnerA}'; set test.aal='aal2'`);
        // Latest notice acceptance and cleared device report before preparing a new revision.
        const [{ version: latestNotice }] = await q(`select version from public.corporate_consent_versions where shop=$1 order by version desc limit 1`, [shopA]);
        await q(`select public.corporate_accept_consent_by_token($1,$2,$3)`, [loanId, latestNotice, deviceToken]);
        await q(`update public.device_capabilities set verified_at = now() + interval '1 second', capability_matrix = coalesce(capability_matrix,'{}'::jsonb) || '{"corporate_recovery_result":"CLEARED","frp_policy_active":"false"}'::jsonb where shop=$1 and loan=$2`, [shopA, loanId]);
        const [{ result: prep }] = await q(`select public.corporate_prepare_enterprise_recovery_from_defaults($1,$2,true) as result`, [shopA, loanId]);
        assert.equal(prep.state, "pending");
        const [{ result: pendingStatus }] = await q(`select public.corporate_enterprise_recovery_status($1,$2) as result`, [shopA, loanId]);
        assert.deepEqual(pendingStatus.account_labels, ["frp-primary@example.invalid", "frp-backup@example.invalid"]);
        assert.deepEqual(pendingStatus.account_id_tails, ["0111", "0222"]);
        assert.equal(pendingStatus.company_defaults.configured, true);
        assert.equal("account_ids" in pendingStatus, false);
        assert.equal(pendingStatus.latest_reset_test, null);
        await db.exec(`set demo.uid='${secondOwner}'`);
        await q(`select public.corporate_decide_enterprise_recovery($1,$2,$3,true)`, [shopA, loanId, prep.revision]);
        await db.exec(`set demo.uid='${corpOwnerA}'`);
        await q(`select public.corporate_record_recovery_reset_test($1,$2,'passed','settings_reset','Android 14','Pixel 8','Settings reset check')`, [shopA, loanId]);
        const [{ result: settingsStatus }] = await q(`select public.corporate_enterprise_recovery_status($1,$2) as result`, [shopA, loanId]);
        assert.equal(settingsStatus.latest_reset_test.untrusted_reset, false);
        assert.equal(settingsStatus.latest_reset_test.matches_revision, true);
        await q(`select public.corporate_record_recovery_reset_test($1,$2,'passed','recovery_menu','Android 14','Pixel 8','Recovery wipe required primary Google account')`, [shopA, loanId]);
        const [{ result: verifiedStatus }] = await q(`select public.corporate_enterprise_recovery_status($1,$2) as result`, [shopA, loanId]);
        assert.equal(verifiedStatus.latest_reset_test.untrusted_reset, true);
        assert.equal(verifiedStatus.latest_reset_test.outcome, "passed");
        const [{ result: cleared }] = await q(`select public.corporate_clear_company_recovery_accounts($1) as result`, [shopA]);
        assert.equal(cleared.configured, false);
        const [{ result: afterClear }] = await q(`select public.corporate_enterprise_recovery_status($1,$2) as result`, [shopA, loanId]);
        assert.equal(afterClear.state, "approved");
        assert.equal(afterClear.company_defaults.configured, false);
      });

      // Queue FULL_RESTRICT & RING_PHONE commands as owner A
      const [{ cmd1 }] = await q(
        `select public.issue_device_control_command($1, $2, 'request_full_restriction', 'Lost field unit lock') as cmd1`,
        [shopA, loanId],
      );
      const [{ cmd2 }] = await q(
        `select public.issue_device_control_command($1, $2, 'ring_phone', 'Search ringing') as cmd2`,
        [shopA, loanId],
      );
      assert.ok(cmd1 && cmd2);

      // Device polls commands -> transitions QUEUED -> DELIVERED
      const [{ cmds }] = await q(
        `select public.device_poll_commands($1, $2) as cmds`,
        [loanId, deviceToken],
      );
      assert.equal(cmds.length, 2);
      assert.equal(cmds[0].lifecycle_state, "DELIVERED");

      // Device reports EXECUTING then VERIFIED on lock, UNSUPPORTED on blocked ring
      const fullCmdId = cmds.find((c: any) => c.command_type === "FULL_RESTRICT").id;
      const ringCmdId = cmds.find((c: any) => c.command_type === "RING_PHONE").id;

      await q(
        `select public.device_report_command_state($1, $2, 'EXECUTING', 'Applying lock task', $3)`,
        [loanId, fullCmdId, deviceToken],
      );
      await q(
        `select public.device_report_command_state($1, $2, 'VERIFIED', 'FULL_RESTRICTED confirmed', $3)`,
        [loanId, fullCmdId, deviceToken],
      );
      await q(`select public.device_report_command_state($1, $2, 'EXECUTED', 'Late execution receipt', $3)`, [loanId, fullCmdId, deviceToken]);
      await q(
        `select public.device_report_command_state($1, $2, 'UNSUPPORTED', 'Notifications disabled on device', $3)`,
        [loanId, ringCmdId, deviceToken],
      );

      // Open recovery incident & report recovery location
      const [{ incId }] = await q(
        `select public.corporate_report_recovery_incident($1, $2, 'lost', 'Missing from warehouse', 'Please call IT', '+919900001111') as "incId"`,
        [shopA, loanId],
      );
      assert.ok(incId);

      // Device checks borrower_status -> sees active recovery_active = true for TheftModeScreen
      const [{ status }] = await q(
        `select public.borrower_status_by_token($1, $2) as status`,
        [loanId, deviceToken],
      );
      assert.equal(status.recovery_active, true);
      assert.equal(status.recovery_incident.support_contact, "+919900001111");

      // An incident alone cannot authorize provider location uploads.
      await assert.rejects(q(
        `select public.device_report_location($1, 28.6139, 77.2090, 12.5, 'recovery', $2)`,
        [loanId, deviceToken],
      ), { code: "42501" });
      await q(`select public.issue_device_control_command($1, $2, 'locate_device', 'Recover field unit')`, [shopA, loanId]);
      const [{ locate }] = await q(`select public.device_poll_commands($1, $2) as locate`, [loanId, deviceToken]);
      const locateId = locate.find((c: any) => c.command_type === "LOCATE_DEVICE").id;
      await q(`select public.device_report_command_state($1, $2, 'EXECUTING', null, $3)`, [loanId, locateId, deviceToken]);
      await q(`select public.device_report_command_state($1, $2, 'USER_INTERACTION_REQUIRED', null, $3)`, [loanId, locateId, deviceToken]);
      const [{ waiting }] = await q(`select public.device_poll_commands($1, $2) as waiting`, [loanId, deviceToken]);
      assert.equal(waiting.some((c: any) => c.id === locateId), false);
      await assert.rejects(q(`select public.device_report_command_state($1, $2, 'VERIFIED', null, $3)`, [loanId, locateId, deviceToken]), { code: "22023" });
      await q(`select public.device_submit_recovery_location($1, $2, $3)`, [loanId, locateId, deviceToken]);
      const fix = `jsonb_build_object('lat',28.6139,'lng',77.2090,'accuracy_m',12.5,'source','gps','captured_at',now())`;
      await q(`select public.device_submit_recovery_location($1, $2, $3, ${fix})`, [loanId, locateId, deviceToken]);
      await q(`select public.device_submit_recovery_location($1, $2, $3, ${fix})`, [loanId, locateId, deviceToken]);
      const [{ count }] = await q(`select count(*)::int from public.device_locations where command_id=$1`, [locateId]);
      assert.equal(count, 1);

      await q(`select public.issue_device_control_command($1, $2, 'locate_device', 'Recover missing asset again')`, [shopA, loanId]);
      const [{ next }] = await q(`select public.device_poll_commands($1, $2) as next`, [loanId, deviceToken]);
      const expiresId = next.find((c: any) => c.command_type === "LOCATE_DEVICE").id;
      await q(`select public.device_report_command_state($1, $2, 'EXECUTING', null, $3)`, [loanId, expiresId, deviceToken]);
      await q(`select public.device_report_command_state($1, $2, 'USER_INTERACTION_REQUIRED', null, $3)`, [loanId, expiresId, deviceToken]);
      await q(`update public.device_commands set expires_at=now()-interval '1 minute' where id=$1`, [expiresId]);
      await assert.rejects(q(`select public.device_submit_recovery_location($1, $2, $3, ${fix})`, [loanId, expiresId, deviceToken]), { code: "22023" });

      // Unified asset details view returns online availability, capabilities, fresh location & command lifecycle
      const [{ details }] = await q(
        `select public.corporate_asset_details($1, $2) as details`,
        [shopA, loanId],
      );
      assert.equal(details.availability.status, "online");
      assert.equal(details.capabilities.device_owner_active, true);
      assert.equal(details.capabilities.ring_notifications_enabled, false);
      assert.equal(details.latest_location.is_fresh, true);
      assert.equal(details.latest_location.command_id, locateId);
      assert.equal(details.commands.find((c: any) => c.id === expiresId).lifecycle_state, "EXPIRED");
      await q(`select emilock_private.expire_corporate_commands()`);
      const [{ lifecycle_state }] = await q(`select lifecycle_state from public.device_commands where id=$1`, [expiresId]);
      assert.equal(lifecycle_state, "EXPIRED");
      assert.equal(details.recovery_incidents[0].status, "open");
      const ringRow = details.commands.find((c: any) => c.id === ringCmdId);
      const lockRow = details.commands.find((c: any) => c.id === fullCmdId);
      assert.equal(ringRow.lifecycle_state, "UNSUPPORTED");
      assert.equal(lockRow.lifecycle_state, "VERIFIED");
    });

    await t.test("3. Tenant B cannot read Corporate A asset details or capabilities", async () => {
      await db.exec(`set demo.uid='${corpOwnerB}'`);
      await assert.rejects(
        q(`select public.corporate_asset_details($1, $2)`, [shopA, loanId]),
        { code: "42501" },
      );
    });
  } finally {
    await db.close();
  }
});
