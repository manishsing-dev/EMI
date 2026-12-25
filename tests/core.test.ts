import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { bootstrap, session, seed, shop } from "../admin-web/src/modules/data/lib/demo.ts";
test("retail database", async (t) => {
  const db = new PGlite();
  await db.exec(
    bootstrap +
      readFileSync("supabase/migrations/20261220160209_core.sql", "utf8") +
      seed +
      session,
  );
  const q = async (s: string) => (await db.query<any>(s)).rows;
  await t.test(
    "flat, reducing, zero, month-end and invalid tenure",
    async () => {
      const plan = await q(
        "select amount,due::text from schedule(2000000,500000,0,1200,6,'Flat','2026-01-31')",
      );
      assert.equal(plan.length, 6);
      assert.equal(plan[1].due, "2026-02-28");
      assert.ok(plan.every((x) => x.amount === 265000));
      assert.equal(
        (
          await q(
            "select sum(amount)::int s from schedule(10000,0,1,0,3,'Flat',current_date)",
          )
        )[0].s,
        10001,
      );
      assert.equal(
        (
          await q(
            "select amount from schedule(100000,0,0,1200,1,'Reducing',current_date)",
          )
        )[0].amount,
        101000,
      );
      await assert.rejects(
        q("select * from schedule(100,0,0,0,0,'Flat',current_date)"),
      );
    },
  );
  const loan = (
    await q("select loan from entries group by loan having count(*)=3 limit 1")
  )[0].loan;
  const post = (ref: string, amt: number) =>
    q(
      `insert into entries(shop,loan,ref,amount) values('${shop}','${loan}','${ref}',${amt}) returning id`,
    );
  await t.test(
    "partial, duplicate, overpayment, reversal, append only",
    async () => {
      const [{ id }] = await post("test", 123);
      await assert.rejects(post("test", 123));
      await assert.rejects(post("too much", 100000000));
      await assert.rejects(q("delete from entries"));
      const reverse = () =>
        q(
          `insert into entries(shop,loan,ref,amount,undo,reason) values('${shop}','${loan}',gen_random_uuid()::text,-123,'${id}','error')`,
        );
      await reverse();
      await assert.rejects(reverse());
      assert.equal(
        (
          await q(
            "select sum(amount)::int s from entries where ref='test' or undo is not null",
          )
        )[0].s,
        0,
      );
    },
  );
  await t.test(
    "device cannot be reassigned and agreement is immutable",
    async () => {
      await assert.rejects(
        q(
          "insert into agreements(shop,customer,device,price,deposit,fee,bps,months,method,first_due,signer) select shop,customer,device,price,deposit,fee,bps,months,method,first_due,signer from agreements limit 1",
        ),
        { code: "23505" },
      );
      await assert.rejects(q("update agreements set months=1"), {
        code: "42501",
      });
      assert.equal(
        (await q("select count(*)::int n from installments"))[0].n,
        576,
      );
    },
  );
  await t.test("full repayment rejects further collection", async () => {
    const [{ balance }] = await q(
      `select ((select sum(amount) from installments where loan='${loan}')-(select sum(amount) from entries where loan='${loan}'))::int balance`,
    );
    await post("remaining", balance);
    await assert.rejects(post("extra", 1));
  });
  await t.test("tenant isolation and cashier restrictions", async () => {
    await db.exec(
      `reset role;insert into shops values(gen_random_uuid(),'Other');insert into members select id,id,'cashier' from shops where name='Other';select set_config('demo.uid',id::text,false) from shops where name='Other';set role authenticated;`,
    );
    assert.equal((await q("select * from shops")).length, 1);
    assert.equal((await q("select * from customers")).length, 0);
    await assert.rejects(post("foreign", 1));
    await assert.rejects(
      q(
        "insert into devices(shop,model,serial,branch) values(auth.uid(),'Phone','12345','A')",
      ),
    );
  });
  await db.close();
});
