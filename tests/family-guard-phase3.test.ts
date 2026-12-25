import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { bootstrap } from "../admin-web/src/modules/data/lib/demo.ts";

const sha256 = (value: string) => createHash("sha256").update(value, "utf8").digest("hex");

test("Family Guard Phase 3 full end-to-end flow: registration -> pairing -> consent -> safe zones/schedules/web rules -> expired commands -> release -> unlink", async () => {
  const db = new PGlite({ extensions: { pgcrypto } });
  const guardianId = "90000000-0000-4000-8000-000000000001";
  const adultActorId = "90000000-0000-4000-8000-000000000002";
  const outsiderId = "90000000-0000-4000-8000-000000000003";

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
  ('${guardianId}','guardian@example.invalid',now()),
  ('${adultActorId}','adult@example.invalid',now()),
  ('${outsiderId}','outsider@example.invalid',now());
create function auth.jwt() returns jsonb language sql stable as $$ select jsonb_build_object('aal','aal2') $$;
set demo.uid='${guardianId}';`,
    );

    const files = readdirSync("supabase/migrations").filter((f) => f.endsWith(".sql")).sort();
    assert.ok(
      files.includes("20261224002500_family_guard_phase3_live_ops.sql"),
      "Phase 3 migration missing",
    );
    for (const file of files) {
      await db.transaction((tx) => tx.exec(readFileSync("supabase/migrations/" + file, "utf8")));
    }

    const q = async (sql: string) => (await db.query<any>(sql)).rows;

    await db.exec("set role authenticated");
    const [{ res: fam }] = await q(`select public.fg_create_family('Phase3 Family','Primary Guardian') as res`);

    const childInv = "fg_p3_child_invite_0123456789abcdef";
    const childTok = "fg_p3_child_device_0123456789abcdef";
    const expiredInv = "fg_p3_expired_inv_0123456789abcdef";

    await q(`select public.fg_issue_invitation('${fam.family_id}','Riya','child','teen_13_17','${sha256(childInv)}',24)`);
    const [{ expinv }] = await q(
      `select public.fg_issue_invitation('${fam.family_id}','Revoked Guest','adult','adult','${sha256(expiredInv)}',24) as expinv`,
    );

    await q(`select public.fg_revoke_invitation('${fam.family_id}','${expinv.invitation_id}')`);
    await db.exec("set role anon");
    await assert.rejects(
      q(`select public.fg_redeem_invitation('${expiredInv}','${sha256("fg_p3_revoked_dev_0123456789")}','Ghost','X','Y','14',34,'••••','{}'::jsonb)`),
      { code: "42501" },
    );

    const [{ childred }] = await q(
      `select public.fg_redeem_invitation('${childInv}','${sha256(childTok)}','Riya Phone','Samsung','Galaxy A55','15',35,'•••• 1234','{"location":true,"screen_time":true}'::jsonb) as childred`,
    );
    await q(`select public.fg_device_report_status('${childTok}',90,true,'online','1.0.0','{"location":true}'::jsonb)`);

    await db.exec(`set role authenticated; set demo.uid='${guardianId}'`);
    const [{ sz }] = await q(
      `select public.fg_add_safe_zone('${fam.family_id}','Home','home',28.6139,77.2090,250,true,true) as sz`,
    );
    await q(`select public.fg_update_safe_zone('${fam.family_id}','${sz.id}','notify_departure',false)`);

    const [{ sch }] = await q(
      `select public.fg_add_schedule('${fam.family_id}','School Hours','school','08:00','14:30',80) as sch`,
    );
    await q(`select public.fg_toggle_schedule('${fam.family_id}','${sch.id}',false)`);

    const [{ wr }] = await q(
      `select public.fg_add_web_rule('${fam.family_id}','allow_domain','khanacademy.org') as wr`,
    );
    await q(`select public.fg_toggle_web_rule('${fam.family_id}','${wr.id}',false)`);

    await q(`select public.fg_set_member_location_sharing('${fam.family_id}','${childred.member_id}',true)`);
    await q(`select public.fg_record_manual_location('${fam.family_id}','${childred.member_id}',28.6139,77.2090,15,'Home')`);

    await db.exec("reset role");
    const [{ id: adultMemberId }] = await q(
      `insert into public.fg_members(family_id,actor,display_name,role,age_group,location_sharing_enabled) values ('${fam.family_id}','${adultActorId}','Partner Adult','adult','adult',false) returning id`,
    );
    await db.exec(`set role authenticated; set demo.uid='${guardianId}'`);
    await assert.rejects(
      q(`select public.fg_set_member_location_sharing('${fam.family_id}','${adultMemberId}',true)`),
      { code: "42501" },
    );

    await db.exec(`set demo.uid='${adultActorId}'`);
    await q(`select public.fg_set_member_location_sharing('${fam.family_id}','${adultMemberId}',true)`);

    await db.exec(`set demo.uid='${outsiderId}'`);
    await assert.rejects(q(`select public.fg_add_safe_zone('${fam.family_id}','Evil','custom',0,0,100,true,true)`), { code: "42501" });
    await assert.rejects(q(`select public.fg_guardian_trigger_sos('${fam.family_id}','${childred.member_id}','spoof')`), { code: "42501" });

    await db.exec("reset role");
    const [{ id: staleCmdId }] = await q(
      `insert into public.fg_device_commands(family_id,device_id,command_type,state,reason,idempotency_key,requested_at)
       values ('${fam.family_id}','${childred.device_id}','ring','pending','Old ring','stale-key-1',now() - interval '25 hours') returning id`,
    );
    await db.exec("set role anon");
    const [{ poll }] = await q(`select public.fg_device_poll_commands('${childTok}') as poll`);
    assert.equal(poll.commands.length, 0, "Stale command should have been expired before delivery");
    await db.exec("reset role");
    const [staleRow] = await q(`select state from public.fg_device_commands where id='${staleCmdId}'`);
    assert.equal(staleRow.state, "expired");

    await db.exec(`set role authenticated; set demo.uid='${guardianId}'`);
    await assert.rejects(q(`select public.fg_unlink_device('${fam.family_id}','${childred.device_id}')`), { code: "22023" });

    const [{ relcmd }] = await q(
      `select public.fg_issue_command('${fam.family_id}','${childred.device_id}','release_device','Graduated') as relcmd`,
    );
    await db.exec("set role anon");
    await q(`select public.fg_device_ack_command('${childTok}','${relcmd.command_id}','applied','Cleanly removed')`);

    await db.exec(`set role authenticated; set demo.uid='${guardianId}'`);
    await q(`select public.fg_unlink_device('${fam.family_id}','${childred.device_id}')`);

    const [{ snap }] = await q(`select public.fg_family_snapshot('${fam.family_id}') as snap`);
    assert.equal(snap.safe_zones.length, 1);
    assert.equal(snap.schedules.length, 1);
    assert.equal(snap.web_rules.length, 1);
    assert.equal(snap.devices[0].enrollment_status, "unlinked");
  } finally {
    await db.close();
  }
});
