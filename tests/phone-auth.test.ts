import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { bootstrap } from "../admin-web/src/modules/data/lib/demo.ts";

test("Migration #20: phone-first customer auth (email optional, phone OTP, QR redemption & tenant isolation)", async () => {
  const db = new PGlite({ extensions: { pgcrypto } });
  const ownerId = "40000000-0000-4000-8000-000000000001";
  const buyerPhoneId = "40000000-0000-4000-8000-000000000002";
  const wrongPhoneId = "40000000-0000-4000-8000-000000000003";
  const emailBuyerId = "40000000-0000-4000-8000-000000000004";

  try {
    await db.exec(
      bootstrap +
        `
create schema if not exists storage;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text);
alter table storage.objects enable row level security;
create table auth.users(
  id uuid primary key,
  email text,
  email_confirmed_at timestamptz,
  phone text,
  phone_confirmed_at timestamptz
);
insert into auth.users values
  ('${ownerId}','owner@example.invalid',now(),null,null),
  ('${buyerPhoneId}',null,null,'+919822200001',now()),
  ('${wrongPhoneId}',null,null,'+919899999999',now()),
  ('${emailBuyerId}','emailbuyer@example.invalid',now(),null,null);
create function auth.jwt() returns jsonb language sql stable as $$ select jsonb_build_object('aal',current_setting('test.aal')) $$;
set test.aal='aal2';
set demo.uid='${ownerId}';`,
    );

    const files = readdirSync("supabase/migrations").filter((f) => f.endsWith(".sql")).sort();
    assert.ok(files.some((file) => file.endsWith("_phone_otp_customer_auth.sql")));
    for (const file of files) {
      await db.transaction((tx) => tx.exec(readFileSync("supabase/migrations/" + file, "utf8")));
    }

    const q = async (sql: string) => (await db.query<any>(sql)).rows;
    const routes = await q(readFileSync("supabase/customer-preflight.sql", "utf8"));
    for (const route of routes) {
      assert.equal(route.present, true, route.signature);
      assert.equal(route.anonymous_execute, false, route.signature);
      assert.equal(route.authenticated_execute, true, route.signature);
    }
    assert.equal(routes.find(r => r.signature === "emilock_private.redeem_customer_qr_link(text)")?.linked_account_fix, true);
    const [{ id: shop }] = await q(`insert into public.shops(name, branches) values ('OTP Shop', array['Main']) returning id`);
    await q(`insert into public.members(shop, actor, role) values ('${shop}','${ownerId}','owner')`);

    await db.exec("set role authenticated");
    const futureDue = (await q(`select (current_date + 30)::text as d`))[0].d;

    // 1. Create customer with NO email (null) + ₹20k / ₹5k / 12% flat / 6 mo agreement
    const sale = (
      await q(`select public.complete_new_sale(
        '${shop}', null, 'new', 'Phone Only Buyer', '9822200001',
        null, null, null,
        'ad_hoc_sale', null, 'Samsung', 'Galaxy A55', 'OTP-SN-001',
        null, null, 'Main', null,
        2000000, 500000, 0, 1200, 6, 'Flat', '${futureDue}'::date,
        'Phone Only Buyer', 'pending_scan', null, false, 'OTP-REF-01'
      ) as d`)
    )[0].d;

    // Record ₹100 partial payment -> ₹15,800; reverse -> ₹15,900
    const [{ id: payId }] = await q(
      `select public.post_cash('${shop}','${sale.agreement_id}',10000,'OTP-PAY-100') as id`,
    );
    let bal = (await q(`select sum(amount) as total from public.installments where loan='${sale.agreement_id}'`))[0].total;
    let paid = (await q(`select coalesce(sum(amount),0) as paid from public.entries where loan='${sale.agreement_id}'`))[0].paid;
    assert.equal(Number(bal) - Number(paid), 1580000);

    await q(`insert into public.entries(shop, loan, ref, amount, undo, reason) values ('${shop}','${sale.agreement_id}','OTP-REV-100',-10000,'${payId}','OTP test reversal')`);
    paid = (await q(`select coalesce(sum(amount),0) as paid from public.entries where loan='${sale.agreement_id}'`))[0].paid;
    assert.equal(Number(bal) - Number(paid), 1590000);

    // Owner issues single-use customer_link QR session
    const qr = (
      await q(`select public.issue_qr_session('${shop}','${sale.agreement_id}','customer_link',60) as s`)
    )[0].s;

    // 2. Staff account CANNOT redeem customer QR link
    await assert.rejects(
      q(`select public.redeem_customer_qr_link('${qr.code}')`),
      { code: "42501" },
    );

    // 3. Wrong phone OTP user CANNOT redeem another customer's QR
    await db.exec(`set demo.uid='${wrongPhoneId}'`);
    await assert.rejects(
      q(`select public.redeem_customer_qr_link('${qr.code}')`),
      { code: "42501" },
    );

    // 4. Intended phone-OTP user (NO email!) redeems QR, reads statement/document/policy!
    await db.exec(`set demo.uid='${buyerPhoneId}'`);
    // Simulate a no-op insert. A receipt must require a persisted matching owner.
    await db.exec(`reset role;
      create function public.skip_test_link() returns trigger language plpgsql as $$ begin return null; end $$;
      create trigger skip_test_link before insert on emilock_private.customer_accounts
      for each row execute function public.skip_test_link();
      set role authenticated;`);
    await assert.rejects(db.query("select public.redeem_customer_qr_link($1)", [qr.code]), { code: "23505" });
    await db.exec(`reset role; drop trigger skip_test_link on emilock_private.customer_accounts;
      drop function public.skip_test_link(); set role authenticated;`);
    const redeemed = (await q(`select public.redeem_customer_qr_link('${qr.code}') as r`))[0].r;
    assert.equal(redeemed.linked, true);
    assert.equal(redeemed.agreement_id, sale.agreement_id);
    assert.equal(redeemed.verified_via, "phone_otp");
    assert.equal(redeemed.management_verified, false);

    // Replay blocked (23505)
    await assert.rejects(
      q(`select public.redeem_customer_qr_link('${qr.code}')`),
      { code: "23505" },
    );

    await assert.rejects(q("select public.redeem_customer_qr_link('invalid')"), { code: "22023" });
    await db.query("select set_config('demo.uid', $1, false)", [ownerId]);
    const issue = async () => (await db.query<{ session: {session_id:string;code:string} }>(
      "select public.issue_qr_session($1,$2,'customer_link',15) as session", [shop, sale.agreement_id]
    )).rows[0].session;
    const revoked = await issue();
    const expired = await issue();
    await db.exec("reset role");
    await db.query("update emilock_private.enrollment_qr_sessions set expires_at=now()-interval '1 minute' where id=$1", [expired.session_id]);
    await db.exec("set role authenticated");
    await db.query("select set_config('demo.uid', $1, false)", [buyerPhoneId]);
    for (const [invitation, message] of [[revoked, /revoked/], [expired, /expired/]] as const) {
      await assert.rejects(db.query("select public.redeem_customer_qr_link($1)", [invitation.code]), message);
    }
    const stmt = (await q(`select public.customer_statement() as s`))[0].s;
    assert.equal(stmt.length, 1);
    assert.equal(stmt[0].id, sale.agreement_id);

    const doc = (await q(`select public.customer_document('${sale.agreement_id}', null) as d`))[0].d;
    assert.equal(doc.kind, "agreement");

    const pol = (await q(`select public.customer_device_policy() as p`))[0].p;
    assert.equal(pol.length, 1);
    assert.equal(Number(pol[0].balance), 1590000);

    // 5. Existing email-verified customer continues working seamlessly
    await db.exec(`set demo.uid='${ownerId}'`);
    const saleEmail = (
      await q(`select public.complete_new_sale(
        '${shop}', null, 'new', 'Email Buyer', '9833300002',
        null, null, null,
        'ad_hoc_sale', null, 'Pixel', 'Pixel 8', 'EMAIL-SN-002',
        null, null, 'Main', null,
        2000000, 500000, 0, 1200, 6, 'Flat', '${futureDue}'::date,
        'Email Buyer', 'pending_scan', null, false, 'EMAIL-REF-02'
      ) as d`)
    )[0].d;
    await q(`select public.invite_customer('${shop}','${saleEmail.customer_id}','emailbuyer@example.invalid')`);
    const emailQr = (await q(`select public.issue_qr_session('${shop}','${saleEmail.agreement_id}','customer_link',15) as qr`))[0].qr;
    await db.exec(`set demo.uid='${buyerPhoneId}'`);
    await assert.rejects(db.query("select public.redeem_customer_qr_link($1)", [emailQr.code]), { code: "42501" });
    await db.exec(`set demo.uid='${emailBuyerId}'`);
    await q(`select public.claim_customer_access()`);
    const emailStmt = (await q(`select public.customer_statement() as s`))[0].s;
    assert.equal(emailStmt.length, 1);
    assert.equal(emailStmt[0].id, saleEmail.agreement_id);
    const linked = (await q(`select public.redeem_customer_qr_link('${emailQr.code}') as r`))[0].r;
    assert.equal(linked.agreement_id, saleEmail.agreement_id);
    assert.equal(linked.verified_via, "linked_account");
    const refreshed = (await q("select public.customer_statement() as s"))[0].s;
    assert.deepEqual(refreshed.map((row: {id:string}) => row.id), [linked.agreement_id]);
    assert.equal(refreshed[0].schedule.length, 6);
    assert.equal(refreshed[0].schedule.reduce((total:number,row:{amount:number}) => total + Number(row.amount), 0), 1590000);
    assert.deepEqual(refreshed[0].entries, []);
    await assert.rejects(db.query("select public.redeem_customer_qr_link($1)", [emailQr.code]), {code:"23505"});
  } finally {
    await db.close();
  }
});
