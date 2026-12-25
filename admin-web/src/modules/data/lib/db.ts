import { PGlite } from "@electric-sql/pglite";
import migration from "../../../../../supabase/migrations/20261220160209_core.sql?raw";
import { bootstrap, seed, session } from "./demo";
export const db = new PGlite("idb://emiguard-retail-v1");
export async function start() {
  if (
    !(await db.query("select 1 from pg_tables where tablename='shops'")).rows
      .length
  )
    await db.transaction(async (tx) => {
      await tx.exec(bootstrap + migration + seed);
    });
  await db.exec(
    "drop policy if exists resolve on cases; create policy resolve on cases for update to authenticated using(resolution is null and shop in(select shop from members where role='owner')) with check(shop in(select shop from members where role='owner'));",
  );
  await db.exec(session);
}
import { derive, type Row, type Workspace } from "../../../shared/types/model";
import { shop } from "./demo";
export async function query(sql: string, params: any[] = []) {
  return (await db.query<Row>(sql, params)).rows;
}
export async function snapshot() {
  const customers = await query(
    "select * from customers order by consent_at desc,name",
  );
  const devices = await query("select * from devices order by model");
  const loans = await query(
    "select a.*,first_due::text as start,c.name,c.phone,d.branch,d.model,d.serial from agreements a join customers c on c.id=a.customer join devices d on d.id=a.device order by accepted_at desc,c.name",
  );
  const plan = await query(
    "select *,due::text as day from installments order by seq",
  );
  const payments = await query(
    "select *,posted::date::text as day from entries order by posted desc",
  );
  const cases = await query("select * from cases order by opened desc");
  const today = (await query("select current_date::text as day"))[0].day;
  return derive({ customers, devices, loans, plan, payments, cases, today });
}
const commands = {
  customer: "insert into customers(shop,name,phone) values($1,$2,$3) returning id",
  device: "insert into devices(shop,model,serial,branch) values($1,$2,$3,$4) returning id",
  quote:
    "select seq,due::text as day,amount from schedule($1,$2,$3,$4,$5,$6,$7)",
  sale: "insert into agreements(shop,customer,device,price,deposit,fee,bps,months,method,first_due,signer) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning id",
  payment:
    "insert into entries(shop,loan,amount,ref) values($1,$2,$3,$4) returning id",
  reverse:
    "insert into entries(shop,loan,amount,ref,undo,reason) values($1,$2,$3,$4,$5,$6)",
  dispute: "insert into cases(shop,loan,reason) values($1,$2,$3)",
  resolve: "update cases set resolution=$1 where id=$2",
};
export async function demoWorkspace(): Promise<Workspace> {
  await start();
  return {
    shop,
    name: "Metro Mobiles",
    user: "Arjun Verma",
    role: "owner",
    branches: ["Navrangpura", "Satellite"],
    snapshot,
    execute: (op, args) => query(commands[op], args),
  };
}
