import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { bootstrap, seed, session, shop } from "../admin-web/src/modules/data/lib/demo.ts";
const sql = (file: string) =>
  readFileSync("supabase/migrations/" + file + ".sql", "utf8");
test("hosted migration with simulated auth claims", async (t) => {
  const db = new PGlite();
  try {
    await db.exec(
      bootstrap +
        `
create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,phone text,phone_confirmed_at timestamptz);
insert into auth.users(id,email,email_confirmed_at) values('${shop}','admin@example.invalid',now()),('00000000-0000-4000-8000-000000000002','clerk@example.invalid',now());
create function auth.jwt() returns jsonb language sql stable as $$ select jsonb_build_object('aal',current_setting('test.aal')) $$;
set test.aal='aal1';` +
        sql("20261220160209_core") +
        seed +
        sql("20261220160211_staff_access") +
        sql("20261220160214_staff_management") +
        sql("20261220160346_verified_onboarding") +
        session,
    );
    const q = async (sql: string) => (await db.query<any>(sql)).rows;
    const read = async () =>
      (await q(`select retail_snapshot('${shop}') as data`))[0].data;
    const forbidden = { code: "42501" };
    await t.test("password-only and anonymous sessions", async () => {
      assert.equal((await q("select * from members")).length, 0);
      await assert.rejects(read(), forbidden);
      await assert.rejects(q("select claim_owner()"), forbidden);
      await db.exec("set role anon");
      await assert.rejects(read(), forbidden);
      await db.exec("set role authenticated;set test.aal='aal2'");
    });
    await t.test(
      "private owner invitation is bound to verified email and can be used only once",
      async () => {
        await db.exec(`reset role;
       insert into shops(name) values('Second shop');
       insert into emilock_private.pending_owners(shop,email) select id,'clerk@example.invalid' from shops where name='Second shop';
       set role authenticated;`);
        const claim = async () =>
          (await q("select claim_owner() as accepted"))[0].accepted;
        assert.equal(await claim(), false);
        await assert.rejects(
          q("select * from emilock_private.pending_owners"),
          forbidden,
        );
        await db.exec("set demo.uid='00000000-0000-4000-8000-000000000002'");
        assert.equal(await claim(), true);
        assert.equal(await claim(), false);
        await assert.rejects(read(), forbidden);
        await db.exec(`set demo.uid='${shop}'`);
      },
    );
    const staff = (role: string) =>
      q(
        `select set_staff('${shop}','00000000-0000-4000-8000-000000000002','${role}')`,
      );
    const snapshot = await read();
    const loan = snapshot.loans.find(
      (l: any) =>
        snapshot.payments.filter((p: any) => p.loan === l.id).length === 3,
    ).id;
    const post = (ref: string) =>
      q(
        `insert into entries(shop,loan,amount,ref) values('${shop}','${loan}',1,'${ref}') returning id`,
      );
    await t.test("masked fields, writes and owner audit", async () => {
      assert.equal(snapshot.customers[0].phone.length, 4);
      assert.equal(snapshot.devices.filter((d: any) => d.sold).length, 96);
      await assert.rejects(q("select phone from customers"), forbidden);
      await assert.rejects(q("select serial from devices"), forbidden);
      await q(
        `insert into customers(shop,name,phone) values('${shop}','Test','1234567890')`,
      );
      const c = (await read()).customers.find((c: any) => c.name === "Test");
      const d = snapshot.devices.find((d: any) => !d.sold);
      await q(
        `insert into agreements(shop,customer,device,price,deposit,fee,bps,months,method,first_due,signer) values('${shop}','${c.id}','${d.id}',2000000,500000,0,1200,6,'Flat',current_date+1,'Test') returning id`,
      );
      await post("cash");
      await assert.rejects(post(" CASH "), { code: "23505" });
      await q(
        `insert into cases(shop,loan,reason) values('${shop}','${loan}','Check')`,
      );
      await q("update cases set resolution='Fixed' returning id");
      assert.equal((await q("select * from audit_events")).length, 6);
      await assert.rejects(q("delete from audit_events"), forbidden);
    });
    await t.test(
      "owner can grant, change and revoke verified staff but cannot promote owners",
      async () => {
        await staff("clerk");
        await staff("cashier");
        assert.equal(
          (
            await q(
              `select * from staff_list('${shop}') where staff_role='cashier'`,
            )
          ).length,
          1,
        );
        await assert.rejects(staff("owner"), forbidden);
        await staff("remove");
        assert.equal(
          (await q(`select * from staff_list('${shop}')`)).length,
          1,
        );
      },
    );
    const role = async (r: string) =>
      db.exec(
        `reset role; update members set role='${r}';set role authenticated`,
      );
    await t.test(
      "cashier can collect but cannot reverse or grant permissions",
      async () => {
        await role("cashier");
        await assert.rejects(staff("clerk"), forbidden);
        const [{ id }] = await post("cashier");
        await assert.rejects(
          q(
            `insert into entries(shop,loan,amount,ref,undo,reason) values('${shop}','${loan}',-1,'rev','${id}','test')`,
          ),
          forbidden,
        );
        await assert.rejects(q("update members set role='owner'"), forbidden);
        assert.equal((await q("select * from audit_events")).length, 0);
      },
    );
    await t.test(
      "inventory only, cross-shop and immediate revocation",
      async () => {
        await role("clerk");
        const d = await read();
        assert.equal(
          d.customers.length + d.loans.length + d.payments.length,
          0,
        );
        assert.ok(d.devices.length);
        await assert.rejects(post("clerk"), forbidden);
        await db.exec("reset role;delete from members;set role authenticated");
        await assert.rejects(read(), forbidden);
        await assert.rejects(post("former"), forbidden);
      },
    );
  } finally {
    await db.close();
  }
});
