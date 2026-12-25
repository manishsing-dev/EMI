import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { bootstrap } from "../admin-web/src/modules/data/lib/demo.ts";

const sha256 = (value: string) => createHash("sha256").update(value, "utf8").digest("hex");

test("Family Guard Phase 2 RPCs enforce invitation single-use, consent-gated location, adult policy separation & release token revocation", async () => {
  const db = new PGlite({ extensions: { pgcrypto } });
  const parentA = "80000000-0000-4000-8000-000000000001";
  const parentB = "80000000-0000-4000-8000-000000000002";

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
  ('${parentA}','parent-a@example.invalid',now()),
  ('${parentB}','parent-b@example.invalid',now());
create function auth.jwt() returns jsonb language sql stable as $$ select jsonb_build_object('aal','aal2') $$;
set demo.uid='${parentA}';`,
    );

    const files = readdirSync("supabase/migrations").filter((f) => f.endsWith(".sql")).sort();
    assert.ok(
      files.includes("20261224002400_family_guard_phase2_sync.sql"),
      "Phase 2 migration missing",
    );
    for (const file of files) {
      await db.transaction((tx) => tx.exec(readFileSync("supabase/migrations/" + file, "utf8")));
    }

    const q = async (sql: string) => (await db.query<any>(sql)).rows;

    // 1. Create two isolated families
    await db.exec("set role authenticated");
    const [{ res: famA }] = await q(`select public.fg_create_family('Phase2 Alpha','Parent A') as res`);
    await db.exec(`set demo.uid='${parentB}'`);
    const [{ res: famB }] = await q(`select public.fg_create_family('Phase2 Beta','Parent B') as res`);

    // Parent B cannot read Parent A's snapshot
    await assert.rejects(q(`select public.fg_family_snapshot('${famA.family_id}')`), { code: "42501" });

    // 2. Parent A issues child & adult invitations (storing SHA-256 hashes only)
    await db.exec(`set demo.uid='${parentA}'`);
    const childInviteToken = "fg_inv_child_secret_token_123456";
    const childDeviceToken = "fg_dev_child_token_abcdef_1234567890";
    const adultInviteToken = "fg_inv_adult_secret_token_654321";
    const adultDeviceToken = "fg_dev_adult_token_zyxwvu_0987654321";

    const [{ inv: childInv }] = await q(
      `select public.fg_issue_invitation('${famA.family_id}','Aarav','child','under_13','${sha256(childInviteToken)}',24) as inv`,
    );
    assert.ok(childInv.invitation_id);

    await q(
      `select public.fg_issue_invitation('${famA.family_id}','Neha','adult','adult','${sha256(adultInviteToken)}',24)`,
    );

    // 3. Companion app redeems child invitation as anon
    await db.exec("set role anon");
    const [{ red: childRed }] = await q(
      `select public.fg_redeem_invitation('${childInviteToken}','${sha256(childDeviceToken)}','Aarav Pixel','Google','Pixel 8a','15',35,'•••• 8821','{"usage_stats":true}'::jsonb) as red`,
    );
    assert.equal(childRed.enrollment_status, "awaiting_verification");
    assert.equal(childRed.role, "child");

    // Re-using single-use invitation MUST fail
    await assert.rejects(
      q(`select public.fg_redeem_invitation('${childInviteToken}','${sha256("fg_dev_replay_token_123456789012")}','Replay','X','Y','14',34,'••••','{}'::jsonb)`),
      { code: "42501" },
    );

    // Redeem adult invitation
    const [{ red: adultRed }] = await q(
      `select public.fg_redeem_invitation('${adultInviteToken}','${sha256(adultDeviceToken)}','Neha Phone','Samsung','Galaxy S24','15',35,'•••• 4401','{}'::jsonb) as red`,
    );
    assert.equal(adultRed.role, "adult");

    // 4. Health check-in promotes awaiting_verification -> enrolled_verified
    const [{ st }] = await q(
      `select public.fg_device_report_status('${childDeviceToken}',84,false,'online','2.0.0','{"location":true}'::jsonb) as st`,
    );
    assert.equal(st.ok, true);

    await db.exec("reset role");
    const [verifiedChild] = await q(`select enrollment_status, battery_pct, app_version from public.fg_devices where id='${childRed.device_id}'`);
    assert.equal(verifiedChild.enrollment_status, "enrolled_verified");
    assert.equal(verifiedChild.battery_pct, 84);
    assert.equal(verifiedChild.app_version, "2.0.0");

    // 5. Consent-gated location upload: blocked when paused, allowed on SOS, allowed when enabled
    await db.exec(`update public.fg_members set location_sharing_enabled = false where id='${childRed.member_id}'`);
    await db.exec("set role anon");
    await assert.rejects(
      q(`select public.fg_device_report_location('${childDeviceToken}',28.6139,77.2090,15,'Home','permission_granted')`),
      { code: "42501" },
    );
    const [{ sosloc }] = await q(
      `select public.fg_device_report_location('${childDeviceToken}',28.6139,77.2090,15,'SOS Fix','sos_share') as sosloc`,
    );
    assert.equal(sosloc.ok, true);

    await db.exec("reset role");
    await db.exec(`update public.fg_members set location_sharing_enabled = true where id='${childRed.member_id}'`);
    await db.exec("set role anon");
    const [{ okloc }] = await q(
      `select public.fg_device_report_location('${childDeviceToken}',28.6140,77.2091,12,'School','permission_granted') as okloc`,
    );
    assert.equal(okloc.ok, true);

    // 6. Poll commands: child gets policy, adult MUST get null policy
    const [{ poll: childPoll }] = await q(`select public.fg_device_poll_commands('${childDeviceToken}') as poll`);
    assert.ok(childPoll.policy, "Child device should receive its policy");
    const [{ poll: adultPoll }] = await q(`select public.fg_device_poll_commands('${adultDeviceToken}') as poll`);
    assert.equal(adultPoll.policy, null, "Adult device must never receive child policy");

    // 7. Time extension request & guardian approval increases policy daily limit
    const [{ req }] = await q(
      `select public.fg_device_request_time('${childDeviceToken}',30,'Khan Academy','Finishing homework') as req`,
    );
    await db.exec(`set role authenticated; set demo.uid='${parentA}'`);
    const [{ res: reqRes }] = await q(
      `select public.fg_resolve_time_request('${famA.family_id}','${req.request_id}','approved') as res`,
    );
    assert.equal(reqRes.status, "approved");

    // 8. Emergency SOS trigger & guardian resolve + retention update
    await db.exec("set role anon");
    const [{ sos }] = await q(
      `select public.fg_device_trigger_sos('${childDeviceToken}','Need pickup',28.6140,77.2091,10) as sos`,
    );
    await db.exec(`set role authenticated; set demo.uid='${parentA}'`);
    const [{ ressos }] = await q(`select public.fg_resolve_sos('${famA.family_id}','${sos.sos_id}') as ressos`);
    assert.equal(ressos.ok, true);

    const [{ ret }] = await q(`select public.fg_update_retention('${famA.family_id}',30,120) as ret`);
    assert.equal(ret.ok, true);

    // Snapshot returns all Phase 2 sections cleanly
    const [{ snap }] = await q(`select public.fg_family_snapshot('${famA.family_id}') as snap`);
    assert.equal(snap.family.location_retention_days, 30);
    assert.ok(snap.members.length >= 3);
    assert.equal(snap.devices.length, 2);
    assert.ok(snap.sos_events.length >= 1);
    assert.ok(snap.time_requests.length >= 1);
    assert.ok(snap.locations.length >= 1);
    assert.ok(snap.audit_logs.length >= 4);

    // 9. Release flow: status is release_pending until device ACKs applied; then token is revoked
    const [{ relcmd }] = await q(
      `select public.fg_issue_command('${famA.family_id}','${childRed.device_id}','release_device','Graduated') as relcmd`,
    );
    await db.exec("set role anon");
    const [{ ackres }] = await q(
      `select public.fg_device_ack_command('${childDeviceToken}','${relcmd.command_id}','applied','Uninstalled profile') as ackres`,
    );
    assert.equal(ackres.state, "applied");

    // Subsequent calls with revoked device token MUST fail with 42501
    await assert.rejects(
      q(`select public.fg_device_report_status('${childDeviceToken}',50,false,'online','2.0.0')`),
      { code: "42501" },
    );
    await assert.rejects(
      q(`select public.fg_device_poll_commands('${childDeviceToken}')`),
      { code: "42501" },
    );

    // Ensure Beta family data remains completely intact and isolated
    await db.exec(`set role authenticated; set demo.uid='${parentB}'`);
    const [{ betasnap }] = await q(`select public.fg_family_snapshot('${famB.family_id}') as betasnap`);
    assert.equal(betasnap.devices.length, 0);
  } finally {
    await db.close();
  }
});
